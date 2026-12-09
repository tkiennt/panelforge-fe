import {
  HubConnection,
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
} from '@microsoft/signalr';
import { refreshAccessToken } from '@/api/axiosClient';

const RETRY_DELAYS_MS = [0, 2000, 5000, 10000, 30000];
const isUnauthorized = (error: unknown) =>
  error instanceof Error && /\b401\b|\bUnauthorized\b/i.test(error.message);

export function buildCookieHub(hubName: string): HubConnection {
  const apiBase =
    import.meta.env.VITE_API_URL ||
    import.meta.env.VITE_API_BASE_URL ||
    'http://localhost:5044/api';
  return new HubConnectionBuilder()
    .withUrl(`${apiBase.replace(/\/$/, '')}/hubs/${hubName}`, {
      withCredentials: true,
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    })
    .withAutomaticReconnect({
      nextRetryDelayInMilliseconds: ({ previousRetryCount, retryReason }) =>
        isUnauthorized(retryReason) ? null : (RETRY_DELAYS_MS[previousRetryCount] ?? null),
    })
    .configureLogging(LogLevel.Warning)
    .build();
}

export async function startCookieHub(hub: HubConnection, isCurrent: () => boolean): Promise<void> {
  try {
    await hub.start();
  } catch (error) {
    // SignalR wraps negotiate errors and keeps the HTTP status only in the message.
    if (!isUnauthorized(error)) throw error;
    if (!isCurrent() || !(await refreshAccessToken()) || !isCurrent()) throw error;
    await hub.start();
  }
}

/** Maintains cookie-authenticated subscriptions to SignalR groups over transient disconnects. */
export class CookieGroupHub {
  private connection: HubConnection | null = null;
  private connecting: Promise<void> | null = null;
  private readonly groups = new Map<string, number>();
  private readonly joined = new Map<string, symbol>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private failures = 0;
  private hasConnected = false;
  private readonly reconnectOnline = () => {
    if (this.groups.size) void this.connect();
  };

  constructor(
    private readonly hubName: string,
    private readonly groupName: string,
    private readonly listen: (hub: HubConnection, isCurrent: () => boolean) => void,
    private readonly onRestored: (groupId: string) => void,
  ) {}

  private async syncGroup(hub: HubConnection, id: string): Promise<boolean> {
    if (this.connection !== hub || hub.state !== HubConnectionState.Connected) return false;
    const wanted = this.groups.has(id);
    if (wanted === this.joined.has(id)) return wanted;
    const operation = Symbol();
    if (wanted) this.joined.set(id, operation);
    else this.joined.delete(id);
    try {
      await hub.invoke(`${wanted ? 'Join' : 'Leave'}${this.groupName}`, id);
      return wanted && this.connection === hub && this.joined.get(id) === operation;
    } catch {
      if (wanted && this.joined.get(id) === operation) this.joined.delete(id);
      return false;
    }
  }

  private async restoreGroups(hub: HubConnection) {
    const restored = this.hasConnected || this.failures > 0;
    this.hasConnected = true;
    this.failures = 0;
    await Promise.all(
      [...this.groups.keys()].map(async (id) => {
        const joined = await this.syncGroup(hub, id);
        if (joined && restored && this.connection === hub) this.onRestored(id);
      }),
    );
  }

  private scheduleRetry() {
    if (!this.groups.size || this.timer !== undefined) return;
    const delay = RETRY_DELAYS_MS[Math.min(this.failures, RETRY_DELAYS_MS.length - 1)];
    this.failures++;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.connect();
    }, delay);
  }

  public connect(): Promise<void> {
    if (this.connecting) return this.connecting;
    if (this.connection && this.connection.state !== HubConnectionState.Disconnected) {
      return Promise.resolve();
    }
    clearTimeout(this.timer);
    this.timer = undefined;

    const hub = buildCookieHub(this.hubName);
    this.connection = hub;
    const isCurrent = () => this.connection === hub;
    this.listen(hub, isCurrent);
    hub.onreconnecting(() => {
      if (isCurrent()) this.joined.clear();
    });
    hub.onreconnected(() => {
      if (isCurrent()) void this.restoreGroups(hub);
    });
    hub.onclose(() => {
      if (!isCurrent()) return;
      this.connection = null;
      this.joined.clear();
      this.scheduleRetry();
    });

    const connecting = startCookieHub(hub, isCurrent)
      .then(() => (isCurrent() ? this.restoreGroups(hub) : hub.stop().catch(() => undefined)))
      .catch(() => {
        if (!isCurrent()) return;
        this.connection = null;
        this.joined.clear();
        this.scheduleRetry();
      })
      .finally(() => {
        if (this.connecting === connecting) this.connecting = null;
      });
    this.connecting = connecting;
    return connecting;
  }

  public async join(id: string): Promise<void> {
    if (!id) return;
    if (!this.groups.size) globalThis.window?.addEventListener('online', this.reconnectOnline);
    this.groups.set(id, (this.groups.get(id) ?? 0) + 1);
    if (this.connection?.state === HubConnectionState.Connected) {
      await this.syncGroup(this.connection, id);
    } else {
      await this.connect();
    }
  }

  public async leave(id: string): Promise<void> {
    const count = this.groups.get(id);
    if (count === undefined) return;
    if (count > 1) {
      this.groups.set(id, count - 1);
      return;
    }
    this.groups.delete(id);
    if (this.connection) await this.syncGroup(this.connection, id);
    if (!this.groups.size) await this.disconnect();
  }

  public async disconnect(): Promise<void> {
    globalThis.window?.removeEventListener('online', this.reconnectOnline);
    const hub = this.connection;
    this.connection = null;
    this.connecting = null;
    this.groups.clear();
    this.joined.clear();
    this.hasConnected = false;
    this.failures = 0;
    clearTimeout(this.timer);
    this.timer = undefined;
    await hub?.stop().catch(() => undefined);
  }
}
