// src/services/notificationHub.service.ts
import {
  HubConnection,
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
} from '@microsoft/signalr';

export const NOTIFICATIONS_CHANGED_EVENT = 'NotificationsChanged';
/** Chu kỳ polling dự phòng khi SignalR đang kết nối (60–120 giây). */
export const CONNECTED_POLL_INTERVAL_MS = 90_000;
/** Chu kỳ polling dự phòng khi SignalR mất kết nối. */
export const DISCONNECTED_POLL_INTERVAL_MS = 30_000;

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

  private getHubUrl(): string {
    // Cùng base với axiosClient (đã gồm /api): BE map hub tại /api/hubs/notifications để cookie pf_access (Path=/api) đi kèm.
    const apiBase =
      import.meta.env.VITE_API_URL ||
      import.meta.env.VITE_API_BASE_URL ||
      'http://localhost:5044/api';
    return `${apiBase.replace(/\/$/, '')}/hubs/notifications`;
  }

  private getToken(): string {
    try {
      return localStorage.getItem('token') || localStorage.getItem('pf_token') || '';
    } catch {
      return '';
    }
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
      this.setConnected(true);
      return this.connection;
    }

    if (this.isConnecting) return null;
    this.isConnecting = true;

    let conn: HubConnection | null = null;
    try {
      conn = new HubConnectionBuilder()
        .withUrl(this.getHubUrl(), {
          accessTokenFactory: () => this.getToken(),
          withCredentials: true,
          // Hub bắt đăng nhập: negotiate là POST, BE chỉ nhận cookie pf_access cho POST khi có header chống CSRF.
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
        })
        .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
        .configureLogging(LogLevel.Warning)
        .build();

      conn.on(NOTIFICATIONS_CHANGED_EVENT, () => {
        this.emitChanged();
      });

      conn.onreconnecting(() => {
        this.setConnected(false);
      });

      conn.onreconnected(() => {
        this.setConnected(true);
        // Đồng bộ lại danh sách ngay khi nối lại để không lỡ thông báo phát sinh trong lúc đứt kết nối.
        this.emitChanged();
      });

      conn.onclose(() => {
        this.setConnected(false);
        if (this.connection === conn) {
          this.connection = null;
        }
      });

      this.connection = conn;
      await conn.start();

      // Nếu đã gọi disconnect() trong lúc đang start() → đóng ngay để không rò rỉ kết nối.
      if (this.connection !== conn) {
        this.isConnecting = false;
        await conn.stop().catch(() => {});
        return null;
      }

      this.isConnecting = false;
      this.setConnected(true);
      return conn;
    } catch (err) {
      this.isConnecting = false;
      this.setConnected(false);
      if (this.connection === conn) {
        this.connection = null;
      }
      if (import.meta.env.MODE !== 'test') {
        console.warn(
          '[NotificationHubService] Không thể kết nối SignalR Hub, dùng polling 30s dự phòng:',
          err,
        );
      }
      return null;
    }
  }

  /** Thử nối lại khi đang mất kết nối (gọi ở chu kỳ polling dự phòng phòng trường hợp server khởi động lại lâu hơn automatic reconnect). */
  public ensureConnected(): void {
    if (import.meta.env.MODE === 'test') return;
    if (this.changedHandlers.size === 0 && this.stateHandlers.size === 0) return;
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

    const shouldAutoConnect = options?.autoConnect ?? import.meta.env.MODE !== 'test';
    if (
      shouldAutoConnect &&
      (!this.connection || this.connection.state === HubConnectionState.Disconnected)
    ) {
      void this.connect();
    }

    return () => {
      this.changedHandlers.delete(onChanged);
      if (onConnectionChange) {
        this.stateHandlers.delete(onConnectionChange);
      }
      if (this.changedHandlers.size === 0 && this.stateHandlers.size === 0) {
        void this.disconnect();
      }
    };
  }

  public async disconnect(): Promise<void> {
    const conn = this.connection;
    this.connection = null;
    this.isConnecting = false;
    this.setConnected(false);
    if (conn) {
      try {
        await conn.stop();
      } catch {
        // ignore
      }
    }
  }
}

export const notificationHubService = new NotificationHubService();
