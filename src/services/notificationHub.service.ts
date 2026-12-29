// src/services/notificationHub.service.ts
import { HubConnection, HubConnectionState } from '@microsoft/signalr';
import { buildCookieHub, startCookieHub } from './cookieHubConnection';

export const NOTIFICATIONS_CHANGED_EVENT = 'NotificationsChanged';
/** Chu kỳ polling dự phòng khi SignalR đang kết nối (60–120 giây). */
export const CONNECTED_POLL_INTERVAL_MS = 90_000;
/** Chu kỳ polling dự phòng khi SignalR mất kết nối. */
export const DISCONNECTED_POLL_INTERVAL_MS = 30_000;
const RETRY_DELAYS_MS = [0, 2000, 5000, 10000, 30000];

interface SubscribeOptions {
  /** Cho phép test ép bật/tắt tự động kết nối. Mặc định bật ở dev/prod, tắt trong Vitest để tránh gọi mạng thật. */
  autoConnect?: boolean;
}

class NotificationHubService {
  private connection: HubConnection | null = null;
  private changedHandlers = new Set<() => void>();
  private stateHandlers = new Set<(connected: boolean) => void>();
  private isConnecting = false;
  private connected = false;
  private hasConnected = false;
  private failures = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private sessionVersion = 0;

  private hasSubscribers(): boolean {
    return this.changedHandlers.size > 0 || this.stateHandlers.size > 0;
  }

  private clearRetryTimer(): void {
    if (this.retryTimer !== undefined) {
      clearTimeout(this.retryTimer);
      this.retryTimer = undefined;
    }
  }

  private scheduleRetry(version: number): void {
    if (
      version !== this.sessionVersion ||
      !this.hasSubscribers() ||
      this.retryTimer !== undefined
    ) {
      return;
    }
    const delay = RETRY_DELAYS_MS[Math.min(this.failures, RETRY_DELAYS_MS.length - 1)];
    this.failures++;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined;
      if (version !== this.sessionVersion || !this.hasSubscribers()) return;
      void this.connect();
    }, delay);
  }

  private setConnected(next: boolean): void {
    if (this.connected === next) return;
    this.connected = next;
    this.stateHandlers.forEach((handler) => handler(next));
  }

  private emitChanged(): void {
    this.changedHandlers.forEach((handler) => handler());
  }

  public isConnected(): boolean {
    return this.connected;
  }

  public async connect(): Promise<HubConnection | null> {
    if (this.connection && this.connection.state === HubConnectionState.Connected) {
      this.clearRetryTimer();
      this.failures = 0;
      this.setConnected(true);
      return this.connection;
    }

    if (this.isConnecting || this.connection?.state === HubConnectionState.Reconnecting)
      return null;
    this.clearRetryTimer();
    this.isConnecting = true;
    this.connection = null;

    const version = this.sessionVersion;
    let conn: HubConnection | null = null;
    try {
      conn = buildCookieHub('notifications');
      const isCurrent = () => this.connection === conn && this.sessionVersion === version;

      conn.on(NOTIFICATIONS_CHANGED_EVENT, () => {
        if (isCurrent()) this.emitChanged();
      });

      conn.onreconnecting(() => {
        if (isCurrent()) this.setConnected(false);
      });

      conn.onreconnected(() => {
        if (!isCurrent()) return;
        this.hasConnected = true;
        this.failures = 0;
        this.setConnected(true);
        // Đồng bộ lại danh sách ngay khi nối lại để không lỡ thông báo phát sinh trong lúc đứt kết nối.
        this.emitChanged();
      });

      conn.onclose(() => {
        if (!isCurrent()) return;
        this.connection = null;
        this.isConnecting = false;
        this.setConnected(false);
        this.scheduleRetry(version);
      });

      this.connection = conn;
      await startCookieHub(conn, isCurrent);

      // Nếu đã gọi disconnect() trong lúc đang start() → đóng ngay để không rò rỉ kết nối.
      if (!isCurrent()) {
        await conn.stop().catch(() => {});
        return null;
      }

      const restored = this.hasConnected || this.failures > 0;
      this.hasConnected = true;
      this.failures = 0;
      this.isConnecting = false;
      this.setConnected(true);
      if (restored) {
        this.emitChanged();
      }
      return conn;
    } catch (err) {
      if (this.sessionVersion !== version || this.connection !== conn) {
        return null;
      }
      this.isConnecting = false;
      this.setConnected(false);
      this.connection = null;
      if (import.meta.env.MODE !== 'test') {
        console.warn(
          '[NotificationHubService] Không thể kết nối SignalR Hub, dùng polling 30s dự phòng:',
          err,
        );
      }
      this.scheduleRetry(version);
      return null;
    }
  }

  /** Thử nối lại khi đang mất kết nối (gọi ở chu kỳ polling dự phòng phòng trường hợp server khởi động lại lâu hơn automatic reconnect). */
  public ensureConnected(options?: SubscribeOptions): void {
    const shouldAutoConnect = options?.autoConnect ?? import.meta.env.MODE !== 'test';
    if (!shouldAutoConnect) return;
    if (!this.hasSubscribers()) return;
    if (this.isConnecting || this.retryTimer !== undefined) return;
    if (!this.connection || this.connection.state === HubConnectionState.Disconnected) {
      void this.connect();
    }
  }

  /**
   * Đăng ký nhận tín hiệu `NotificationsChanged` và trạng thái kết nối.
   * Nhiều màn/component (`AppShell`, `NotificationBell`, `NotificationCenterView`) dùng chung 1 kết nối;
   * khi subscriber cuối cùng gỡ bỏ sẽ tự đóng kết nối.
   */
  public subscribe(
    onChanged: () => void,
    onConnectionChange?: (connected: boolean) => void,
    options?: SubscribeOptions,
  ): () => void {
    this.changedHandlers.add(onChanged);
    if (onConnectionChange) {
      this.stateHandlers.add(onConnectionChange);
      onConnectionChange(this.connected);
    }

    this.ensureConnected(options);

    return () => {
      this.changedHandlers.delete(onChanged);
      if (onConnectionChange) {
        this.stateHandlers.delete(onConnectionChange);
      }
      if (!this.hasSubscribers()) {
        void this.disconnect();
      }
    };
  }

  public async disconnect(): Promise<void> {
    this.sessionVersion++;
    this.clearRetryTimer();
    const conn = this.connection;
    this.connection = null;
    this.isConnecting = false;
    this.hasConnected = false;
    this.failures = 0;
    this.setConnected(false);
    if (conn) {
      try {
        await conn.stop();
      } catch {
        // ignore
      }
    }
  }

  public resetSession(): Promise<void> {
    this.changedHandlers.clear();
    this.stateHandlers.clear();
    return this.disconnect();
  }
}

export const notificationHubService = new NotificationHubService();
