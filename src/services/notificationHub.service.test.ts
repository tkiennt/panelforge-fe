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

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
  }
}

describe('notificationHubService', () => {
  beforeEach(async () => {
    localStorage.clear();
    await notificationHubService.resetSession();
  });

  afterEach(async () => {
    await notificationHubService.resetSession();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('kết nối đúng /hubs/notifications bằng cookie và nghe NotificationsChanged', async () => {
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

    await vi.waitFor(() => expect(notificationHubService.isConnected()).toBe(true));

    expect(withUrlSpy).toHaveBeenCalledWith(expect.stringMatching(/\/hubs\/notifications$/), {
      withCredentials: true,
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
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
    await vi.waitFor(() => expect(notificationHubService.isConnected()).toBe(true));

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

  it('onclose khi còn người đăng ký -> tự nối lại ngay (0ms) và gọi onChanged sau khi nối lại thành công', async () => {
    vi.useFakeTimers();
    const hub1 = createFakeHub();
    const hub2 = createFakeHub();
    const buildSpy = vi
      .spyOn(HubConnectionBuilder.prototype, 'build')
      .mockReturnValueOnce(hub1 as never)
      .mockReturnValueOnce(hub2 as never);

    const onChanged = vi.fn();
    notificationHubService.subscribe(onChanged, undefined, { autoConnect: true });
    await flushMicrotasks();

    expect(notificationHubService.isConnected()).toBe(true);
    expect(onChanged).not.toHaveBeenCalled();

    hub1.triggerClose();
    expect(notificationHubService.isConnected()).toBe(false);

    await vi.advanceTimersByTimeAsync(0);

    expect(buildSpy).toHaveBeenCalledTimes(2);
    expect(hub2.start).toHaveBeenCalledTimes(1);
    expect(notificationHubService.isConnected()).toBe(true);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('lần kết nối đầu thất bại -> tự thử lại theo mốc 0, 2, 5, 10, 30 giây và gọi onChanged khi nối thành công', async () => {
    vi.useFakeTimers();
    let shouldFail = true;
    const buildSpy = vi.spyOn(HubConnectionBuilder.prototype, 'build').mockImplementation(() => {
      const hub = createFakeHub();
      hub.start.mockImplementation(async () => {
        if (shouldFail) throw new Error('network error');
        hub.state = HubConnectionState.Connected;
      });
      return hub as never;
    });

    const onChanged = vi.fn();
    notificationHubService.subscribe(onChanged, undefined, { autoConnect: true });
    await flushMicrotasks();
    expect(buildSpy).toHaveBeenCalledTimes(1);

    // Lần 1 thất bại -> chờ 0ms
    await vi.advanceTimersByTimeAsync(0);
    expect(buildSpy).toHaveBeenCalledTimes(2);

    // Lần 2 thất bại -> chờ 2000ms
    await vi.advanceTimersByTimeAsync(1999);
    expect(buildSpy).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(buildSpy).toHaveBeenCalledTimes(3);

    // Lần 3 thất bại -> chờ 5000ms
    await vi.advanceTimersByTimeAsync(4999);
    expect(buildSpy).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(buildSpy).toHaveBeenCalledTimes(4);

    // Lần 4 thất bại -> chờ 10000ms
    await vi.advanceTimersByTimeAsync(9999);
    expect(buildSpy).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(1);
    expect(buildSpy).toHaveBeenCalledTimes(5);

    // Lần 5 thất bại -> chờ 30000ms
    await vi.advanceTimersByTimeAsync(29999);
    expect(buildSpy).toHaveBeenCalledTimes(5);
    await vi.advanceTimersByTimeAsync(1);
    expect(buildSpy).toHaveBeenCalledTimes(6);

    // Lần 6 thất bại (quá mảng) -> vẫn giữ mốc 30000ms, lần 7 nối thành công
    shouldFail = false;
    await vi.advanceTimersByTimeAsync(29999);
    expect(buildSpy).toHaveBeenCalledTimes(6);
    await vi.advanceTimersByTimeAsync(1);
    expect(buildSpy).toHaveBeenCalledTimes(7);

    expect(notificationHubService.isConnected()).toBe(true);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('sau disconnect() -> huỷ lịch thử lại, dừng connect đang dở dang và không tự nối lại dù hết thời gian chờ', async () => {
    vi.useFakeTimers();
    const failHub1 = createFakeHub();
    failHub1.start.mockRejectedValue(new Error('offline'));
    const failHub2 = createFakeHub();
    failHub2.start.mockRejectedValue(new Error('offline'));
    const pendingHub = createFakeHub();
    let resolvePending!: () => void;
    pendingHub.start.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolvePending = resolve;
        }),
    );

    const buildSpy = vi
      .spyOn(HubConnectionBuilder.prototype, 'build')
      .mockReturnValueOnce(failHub1 as never)
      .mockReturnValueOnce(failHub2 as never)
      .mockReturnValueOnce(pendingHub as never);

    notificationHubService.subscribe(vi.fn(), undefined, { autoConnect: true });
    await flushMicrotasks();
    expect(buildSpy).toHaveBeenCalledTimes(1);

    // Cho phép retry lần đầu ở 0ms chạy để chứng minh có lịch retry (fail trên code cũ)
    await vi.advanceTimersByTimeAsync(0);
    expect(buildSpy).toHaveBeenCalledTimes(2);

    // Đang chờ mốc 2000ms: disconnect() phải huỷ timer retry
    await notificationHubService.disconnect();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(buildSpy).toHaveBeenCalledTimes(2);

    // Connect đang dở dang nếu hoàn thành sau disconnect() phải tự stop() và không mở kết nối mới
    const inFlight = notificationHubService.connect();
    await notificationHubService.disconnect();
    resolvePending();
    pendingHub.state = HubConnectionState.Connected;
    await expect(inFlight).resolves.toBeNull();
    expect(pendingHub.stop).toHaveBeenCalledTimes(2);
    expect(notificationHubService.isConnected()).toBe(false);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(buildSpy).toHaveBeenCalledTimes(3);
  });

  it('sau resetSession() -> huỷ lịch thử lại và bỏ qua connect đang dở dang bị lỗi sau khi reset', async () => {
    vi.useFakeTimers();
    const failHub = createFakeHub();
    failHub.start.mockRejectedValue(new Error('offline'));
    const pendingHub = createFakeHub();
    let rejectPending!: (err: Error) => void;
    pendingHub.start.mockImplementationOnce(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectPending = reject;
        }),
    );

    const buildSpy = vi
      .spyOn(HubConnectionBuilder.prototype, 'build')
      .mockReturnValueOnce(failHub as never)
      .mockReturnValueOnce(pendingHub as never);

    notificationHubService.subscribe(vi.fn(), undefined, { autoConnect: true });
    await flushMicrotasks();
    expect(buildSpy).toHaveBeenCalledTimes(1);

    // Retry 0ms chạy (fail trên code cũ) -> pendingHub.start() đang chờ
    await vi.advanceTimersByTimeAsync(0);
    expect(buildSpy).toHaveBeenCalledTimes(2);

    await notificationHubService.resetSession();
    rejectPending(new Error('aborted'));
    await flushMicrotasks();
    await vi.advanceTimersByTimeAsync(60_000);

    expect(buildSpy).toHaveBeenCalledTimes(2);
    expect(notificationHubService.isConnected()).toBe(false);
  });

  it('không tạo 2 kết nối cùng lúc khi ensureConnected() được gọi trùng lúc đang nối hoặc đang chờ retry', async () => {
    vi.useFakeTimers();
    const firstHub = createFakeHub();
    let resolveFirst!: () => void;
    firstHub.start.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveFirst = resolve;
        }),
    );
    const secondHub = createFakeHub();
    secondHub.start.mockRejectedValueOnce(new Error('offline'));
    const thirdHub = createFakeHub();

    const buildSpy = vi
      .spyOn(HubConnectionBuilder.prototype, 'build')
      .mockReturnValueOnce(firstHub as never)
      .mockReturnValueOnce(secondHub as never)
      .mockReturnValueOnce(thirdHub as never);

    const onChanged = vi.fn();
    notificationHubService.subscribe(onChanged, undefined, { autoConnect: true });

    // Đang nối dở: gọi ensureConnected() không được mở thêm kết nối thứ 2
    notificationHubService.ensureConnected({ autoConnect: true });
    expect(buildSpy).toHaveBeenCalledTimes(1);
    expect(firstHub.start).toHaveBeenCalledTimes(1);

    resolveFirst();
    firstHub.state = HubConnectionState.Connected;
    await flushMicrotasks();
    expect(notificationHubService.isConnected()).toBe(true);

    // Đứt kết nối -> retry 0ms thất bại -> đang chờ timer 2000ms
    firstHub.triggerClose();
    await vi.advanceTimersByTimeAsync(0);
    expect(buildSpy).toHaveBeenCalledTimes(2);

    // Gọi ensureConnected() hoặc subscribe() thêm lúc đang chờ retryTimer: không bỏ qua backoff hay mở kết nối song song
    notificationHubService.ensureConnected({ autoConnect: true });
    notificationHubService.subscribe(vi.fn(), undefined, { autoConnect: true });
    expect(buildSpy).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(2000);
    expect(buildSpy).toHaveBeenCalledTimes(3);
    expect(thirdHub.start).toHaveBeenCalledTimes(1);
    expect(notificationHubService.isConnected()).toBe(true);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });
});
