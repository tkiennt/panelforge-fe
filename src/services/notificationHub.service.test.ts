import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { HubConnectionBuilder, HubConnectionState } from '@microsoft/signalr';
import {
  CONNECTED_POLL_INTERVAL_MS,
  DISCONNECTED_POLL_INTERVAL_MS,
  NOTIFICATIONS_CHANGED_EVENT,
  notificationHubService,
} from './notificationHub.service';

type FakeHub = {
  state: HubConnectionState;
  on: ReturnType<typeof vi.fn>;
  onreconnecting: ReturnType<typeof vi.fn>;
  onreconnected: ReturnType<typeof vi.fn>;
  onclose: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  triggerEvent: (name: string) => void;
  triggerReconnecting: () => void;
  triggerReconnected: () => void;
  triggerClose: () => void;
};

function createFakeHub(): FakeHub {
  const listeners = new Map<string, () => void>();
  let reconnectingCb: (() => void) | null = null;
  let reconnectedCb: (() => void) | null = null;
  let closeCb: (() => void) | null = null;

  const hub: FakeHub = {
    state: HubConnectionState.Disconnected,
    on: vi.fn((eventName: string, cb: () => void) => {
      listeners.set(eventName, cb);
    }),
    onreconnecting: vi.fn((cb: () => void) => {
      reconnectingCb = cb;
    }),
    onreconnected: vi.fn((cb: () => void) => {
      reconnectedCb = cb;
    }),
    onclose: vi.fn((cb: () => void) => {
      closeCb = cb;
    }),
    start: vi.fn(async () => {
      hub.state = HubConnectionState.Connected;
    }),
    stop: vi.fn(async () => {
      hub.state = HubConnectionState.Disconnected;
    }),
    triggerEvent: (name: string) => listeners.get(name)?.(),
    triggerReconnecting: () => {
      hub.state = HubConnectionState.Reconnecting;
      reconnectingCb?.();
    },
    triggerReconnected: () => {
      hub.state = HubConnectionState.Connected;
      reconnectedCb?.();
    },
    triggerClose: () => {
      hub.state = HubConnectionState.Disconnected;
      closeCb?.();
    },
  };
  return hub;
}

describe('notificationHubService', () => {
  beforeEach(async () => {
    localStorage.clear();
    await notificationHubService.disconnect();
  });

  afterEach(async () => {
    await notificationHubService.disconnect();
    vi.restoreAllMocks();
  });

  it('kết nối đúng /hubs/notifications với accessTokenFactory, withAutomaticReconnect và nghe NotificationsChanged', async () => {
    localStorage.setItem('token', 'jwt-test-token');
    const fakeHub = createFakeHub();
    const withUrlSpy = vi.spyOn(HubConnectionBuilder.prototype, 'withUrl');
    const autoReconnectSpy = vi.spyOn(HubConnectionBuilder.prototype, 'withAutomaticReconnect');
    vi.spyOn(HubConnectionBuilder.prototype, 'build').mockReturnValue(fakeHub as never);

    const onChanged = vi.fn();
    const states: boolean[] = [];
    const unsub = notificationHubService.subscribe(onChanged, (c) => states.push(c), {
      autoConnect: true,
    });

    await vi.waitFor(() => expect(fakeHub.start).toHaveBeenCalledTimes(1));

    expect(withUrlSpy).toHaveBeenCalledWith(
      expect.stringMatching(/\/hubs\/notifications$/),
      expect.objectContaining({
        withCredentials: true,
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
        accessTokenFactory: expect.any(Function),
      }),
    );
    const urlOptions = withUrlSpy.mock.calls[0]?.[1] as { accessTokenFactory: () => string };
    expect(urlOptions.accessTokenFactory()).toBe('jwt-test-token');
    expect(autoReconnectSpy).toHaveBeenCalled();
    expect(fakeHub.on).toHaveBeenCalledWith(NOTIFICATIONS_CHANGED_EVENT, expect.any(Function));
    expect(states).toEqual([false, true]);
    expect(notificationHubService.isConnected()).toBe(true);

    fakeHub.triggerEvent(NOTIFICATIONS_CHANGED_EVENT);
    expect(onChanged).toHaveBeenCalledTimes(1);

    // Mất kết nối tạm thời → connected=false; nối lại → connected=true và gọi lại onChanged để đồng bộ
    fakeHub.triggerReconnecting();
    expect(notificationHubService.isConnected()).toBe(false);
    fakeHub.triggerReconnected();
    expect(notificationHubService.isConnected()).toBe(true);
    expect(onChanged).toHaveBeenCalledTimes(2);

    fakeHub.triggerClose();
    expect(notificationHubService.isConnected()).toBe(false);

    unsub();
    expect(fakeHub.stop).not.toHaveBeenCalled();
  });

  it('nhiều subscriber dùng chung một kết nối và chỉ đóng khi subscriber cuối gỡ bỏ', async () => {
    const fakeHub = createFakeHub();
    vi.spyOn(HubConnectionBuilder.prototype, 'build').mockReturnValue(fakeHub as never);

    const h1 = vi.fn();
    const h2 = vi.fn();
    const unsub1 = notificationHubService.subscribe(h1, undefined, { autoConnect: true });
    await vi.waitFor(() => expect(fakeHub.start).toHaveBeenCalledTimes(1));

    const unsub2 = notificationHubService.subscribe(h2, undefined, { autoConnect: true });
    expect(fakeHub.start).toHaveBeenCalledTimes(1);

    fakeHub.triggerEvent(NOTIFICATIONS_CHANGED_EVENT);
    expect(h1).toHaveBeenCalledTimes(1);
    expect(h2).toHaveBeenCalledTimes(1);

    unsub1();
    expect(fakeHub.stop).not.toHaveBeenCalled();

    unsub2();
    expect(fakeHub.stop).toHaveBeenCalledTimes(1);
  });

  it('rơi về trạng thái mất kết nối an toàn khi start() lỗi và giữ đúng hằng chu kỳ polling', async () => {
    const fakeHub = createFakeHub();
    fakeHub.start.mockRejectedValueOnce(new Error('network error'));
    vi.spyOn(HubConnectionBuilder.prototype, 'build').mockReturnValue(fakeHub as never);

    await expect(notificationHubService.connect()).resolves.toBeNull();
    expect(notificationHubService.isConnected()).toBe(false);
    expect(DISCONNECTED_POLL_INTERVAL_MS).toBe(30_000);
    expect(CONNECTED_POLL_INTERVAL_MS).toBeGreaterThanOrEqual(60_000);
    expect(CONNECTED_POLL_INTERVAL_MS).toBeLessThanOrEqual(120_000);
  });
});
