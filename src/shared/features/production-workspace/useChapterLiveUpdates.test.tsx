import { act, cleanup, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HubConnectionBuilder } from '@microsoft/signalr';
import type { PropsWithChildren } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { refreshAccessToken } from '@/api/axiosClient';
import { productionHubService } from '@/services/productionHub.service';
import { fakeSignalRHub } from '@/test/fakeSignalRHub';
import { useChapterLiveUpdates } from './useChapterLiveUpdates';

vi.mock('@/api/axiosClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/axiosClient')>()),
  refreshAccessToken: vi.fn(),
}));

const flush = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

afterEach(async () => {
  cleanup();
  await productionHubService.disconnect();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('useChapterLiveUpdates', () => {
  it('invalidates only matching chapter queries, shares one connection and leaves the chapter on last unmount', async () => {
    vi.useFakeTimers();
    const hub = fakeSignalRHub();
    vi.spyOn(HubConnectionBuilder.prototype, 'build').mockReturnValue(hub as never);
    const client = new QueryClient();
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const grid = ['task-grid', 'AB-C'];
    const readiness = ['chapter-readiness', 'ab-c'];
    const changes = ['chapters', 'ab-c', 'changeRequests', 'strict'];
    const letterer = ['letterer-desk', 'artworks', 'AB-C', 'page-1'];
    const other = ['task-grid', 'different-chapter'];
    for (const key of [grid, readiness, changes, letterer, other]) client.setQueryData(key, []);
    const first = vi.fn();
    const second = vi.fn();
    const firstView = renderHook(() => useChapterLiveUpdates('AB-C', first), { wrapper });
    const secondView = renderHook(() => useChapterLiveUpdates('ab-c', second), { wrapper });
    await flush();
    expect(hub.start).toHaveBeenCalledOnce();
    expect(hub.invoke.mock.calls).toEqual([['JoinChapter', 'ab-c']]);

    hub.emit('ChapterChanged', { chapterId: 'different-chapter' });
    hub.emit('ChapterChanged', { chapterId: 'Ab-C' });
    await flush(500);
    for (const key of [grid, readiness, changes, letterer]) {
      expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    }
    expect(client.getQueryState(other)?.isInvalidated).toBe(false);
    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();

    firstView.unmount();
    hub.emit('ChapterChanged', { chapterId: 'AB-C' });
    await flush(500);
    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledTimes(2);
    expect(hub.invoke).not.toHaveBeenCalledWith('LeaveChapter', 'ab-c');

    secondView.unmount();
    hub.emit('ChapterChanged', { chapterId: 'AB-C' });
    await flush(500);
    expect(second).toHaveBeenCalledTimes(2);
    expect(hub.invoke).toHaveBeenCalledWith('LeaveChapter', 'ab-c');
    expect(hub.stop).toHaveBeenCalledOnce();
    client.clear();
  });

  it('resynchronizes after automatic reconnect and after a close that outlasts the default retry window', async () => {
    vi.useFakeTimers();
    let online = true;
    let cookieValid = false;
    const first = fakeSignalRHub();
    const recovered = fakeSignalRHub(async () => {
      if (!online) throw new Error('Network unavailable');
      if (!cookieValid) throw new Error('Failed to negotiate: Unauthorized (status 401)');
    });
    vi.spyOn(HubConnectionBuilder.prototype, 'build')
      .mockReturnValueOnce(first as never)
      .mockReturnValue(recovered as never);
    vi.mocked(refreshAccessToken).mockImplementationOnce(async () => {
      cookieValid = true;
      return 'ok';
    });
    const sync = vi.fn();
    renderHook(() => useChapterLiveUpdates('chapter-1', sync));
    await flush();

    first.reconnect();
    await flush(500);
    expect(first.invoke.mock.calls).toEqual([
      ['JoinChapter', 'chapter-1'],
      ['JoinChapter', 'chapter-1'],
    ]);
    expect(sync).toHaveBeenCalledOnce();

    online = false;
    first.close();
    await flush(70_000);
    expect(recovered.start.mock.calls.length).toBeGreaterThan(4);
    expect(sync).toHaveBeenCalledOnce();
    online = true;
    window.dispatchEvent(new Event('online'));
    await flush(500);
    expect(refreshAccessToken).toHaveBeenCalledOnce();
    expect(recovered.invoke).toHaveBeenCalledWith('JoinChapter', 'chapter-1');
    expect(sync).toHaveBeenCalledTimes(2);
  });
});
