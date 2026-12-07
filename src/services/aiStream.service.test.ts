import { afterEach, describe, expect, it, vi } from 'vitest';
import { HubConnectionBuilder } from '@microsoft/signalr';
import { refreshAccessToken } from '@/api/axiosClient';
import { fakeSignalRHub } from '@/test/fakeSignalRHub';
import { aiStreamService } from './aiStream.service';

vi.mock('@/api/axiosClient', () => ({ refreshAccessToken: vi.fn() }));

afterEach(async () => {
  await aiStreamService.disconnect();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('aiStreamService', () => {
  it('joins one cookie-authenticated group for two viewers and leaves when the last one closes', async () => {
    localStorage.setItem('jwt_token', 'obsolete-token');
    const hub = fakeSignalRHub();
    const withUrl = vi.spyOn(HubConnectionBuilder.prototype, 'withUrl');
    vi.spyOn(HubConnectionBuilder.prototype, 'build').mockReturnValue(hub as never);
    const first = vi.fn();
    const second = vi.fn();
    const unsubscribeFirst = aiStreamService.onStepRecorded(first);
    const unsubscribeSecond = aiStreamService.onStepRecorded(second);

    await Promise.all([aiStreamService.joinRun('RUN-1'), aiStreamService.joinRun('run-1')]);
    expect(withUrl.mock.calls[0][1]).toEqual({
      withCredentials: true,
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    expect(hub.on.mock.calls.map(([name]) => name)).toEqual(['StepRecorded', 'RunStatusChanged']);
    expect(hub.start).toHaveBeenCalledOnce();
    expect(hub.invoke.mock.calls).toEqual([['JoinRun', 'run-1']]);

    unsubscribeFirst();
    await aiStreamService.leaveRun('run-1');
    const change = { runId: 'RUN-1', stepIndex: 2, succeeded: true, runStatus: 'Running' };
    hub.emit('StepRecorded', change);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith(change);
    expect(hub.invoke).not.toHaveBeenCalledWith('LeaveRun', 'run-1');

    unsubscribeSecond();
    await aiStreamService.leaveRun('RUN-1');
    expect(hub.invoke).toHaveBeenCalledWith('LeaveRun', 'run-1');
    expect(hub.stop).toHaveBeenCalledOnce();
    localStorage.removeItem('jwt_token');
  });

  it('rejoins and refreshes active runs after automatic reconnect and after a prolonged outage', async () => {
    vi.useFakeTimers();
    let online = true;
    const oldHub = fakeSignalRHub();
    const nextHub = fakeSignalRHub(async () => {
      if (!online) throw new Error('Network unavailable');
    });
    vi.spyOn(HubConnectionBuilder.prototype, 'build')
      .mockReturnValueOnce(oldHub as never)
      .mockReturnValue(nextHub as never);
    const restored = vi.fn();
    aiStreamService.onRunResynchronized(restored);
    await aiStreamService.joinRun('run-1');
    oldHub.reconnect();
    await vi.advanceTimersByTimeAsync(0);
    expect(oldHub.invoke.mock.calls).toEqual([
      ['JoinRun', 'run-1'],
      ['JoinRun', 'run-1'],
    ]);
    expect(restored.mock.calls).toEqual([['run-1']]);

    online = false;
    oldHub.close();
    await vi.advanceTimersByTimeAsync(70_000);
    expect(nextHub.start.mock.calls.length).toBeGreaterThan(4);
    expect(restored).toHaveBeenCalledTimes(1);
    online = true;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(nextHub.invoke.mock.calls).toEqual([['JoinRun', 'run-1']]);
    expect(restored).toHaveBeenCalledTimes(2);
  });

  it('renews a rejected access cookie before restoring the run after a close', async () => {
    vi.useFakeTimers();
    const expiring = fakeSignalRHub();
    let accessValid = false;
    const renewed = fakeSignalRHub(async () => {
      if (!accessValid) throw new Error('Failed to negotiate: Unauthorized (status 401)');
    });
    vi.spyOn(HubConnectionBuilder.prototype, 'build')
      .mockReturnValueOnce(expiring as never)
      .mockReturnValueOnce(renewed as never);
    vi.mocked(refreshAccessToken).mockImplementationOnce(async () => {
      accessValid = true;
      return 'ok';
    });
    const restored = vi.fn();
    aiStreamService.onRunResynchronized(restored);
    await aiStreamService.joinRun('run-1');
    expiring.close();
    await vi.advanceTimersByTimeAsync(0);

    expect(refreshAccessToken).toHaveBeenCalledOnce();
    expect(renewed.start).toHaveBeenCalledTimes(2);
    expect(renewed.invoke).toHaveBeenCalledWith('JoinRun', 'run-1');
    expect(restored).toHaveBeenCalledOnce();
  });
});
