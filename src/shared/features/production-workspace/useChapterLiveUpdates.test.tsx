import { act, cleanup, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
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

  it('invalidates review-overlay, panels, pageComments, script/review keys and page-snapshot for the matching chapter without touching other chapters or immutable queries', async () => {
    vi.useFakeTimers();
    const hub = fakeSignalRHub();
    vi.spyOn(HubConnectionBuilder.prototype, 'build').mockReturnValue(hub as never);
    const client = new QueryClient();
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );

    client.setQueryData(['chapters', 'ch-1', 'pages', 'strict'], [{ id: 'page-1' }]);
    const matchingKeys = [
      ['pages', 'page-1', 'elements', 'review-overlay'],
      ['pages', 'page-1', 'panels'],
      ['page-snapshot', 'page-1'],
      ['series', 'ser-1', 'pageComments', 'ch-1'],
      ['consistency-findings', 'CH-1'],
      ['script-comments', 'ch-1'],
      ['chapter-script-versions', 'ch-1'],
      ['stage-task-submissions', 'ch-1', 'task-1', 1],
      ['member-script', 'ch-1', 'Frozen', true, 'ver-1'],
      ['chapter-storyboard', 'ch-1'],
      ['chapter-review', 'ch-1', 'finding-artworks', ['page-1']],
    ];
    const isolatedKeys = [
      ['chapters', 'other-ch', 'pages'],
      ['chapters', 'other-ch', 'pages', 'strict'],
      ['series', 'ser-1', 'pageComments', 'other-ch'],
      ['script-comments', 'other-ch'],
      ['consistency-findings', 'other-ch'],
      ['stage-task-submissions', 'other-ch', 'task-2', 0],
      ['member-script', 'other-ch', 'Draft', false, null],
      ['chapter-storyboard', 'other-ch'],
      ['chapter-review', 'other-ch', 'finding-artworks', ['other-page']],
      ['pages', 'other-page', 'elements', 'review-overlay'],
      ['pages', 'other-page', 'panels'],
      ['page-snapshot', 'other-page'],
      ['script-version', 'ch-1', 'ver-1'],
      ['page-ai-image-drafts', 'ch-1', 'page-1', 'stage-1'],
      ['vision-finding-artwork', 'ch-1', 'asset-1'],
      ['series', 'ser-1', 'chapters', 'ch-1', 'provenanceReport'],
    ];
    for (const key of [...matchingKeys, ...isolatedKeys]) {
      client.setQueryData(key, []);
    }

    renderHook(() => useChapterLiveUpdates('ch-1'), { wrapper });
    await flush();

    hub.emit('ChapterChanged', { chapterId: 'CH-1' });
    await flush(500);

    for (const key of matchingKeys) {
      expect(client.getQueryState(key)?.isInvalidated, JSON.stringify(key)).toBe(true);
    }
    for (const key of isolatedKeys) {
      expect(client.getQueryState(key)?.isInvalidated, JSON.stringify(key)).toBe(false);
    }
    client.clear();
  });

  it('invalidates chapter lists, series progress, review queue and task lots only for the chapter series', async () => {
    vi.useFakeTimers();
    const hub = fakeSignalRHub();
    vi.spyOn(HubConnectionBuilder.prototype, 'build').mockReturnValue(hub as never);
    const client = new QueryClient();
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );

    client.setQueryData(['chapters', 'ser-1'], [{ id: 'ch-1', seriesId: 'ser-1' }]);
    client.setQueryData(
      ['series', 'ser-1', 'chapters', 'all'],
      [{ id: 'ch-1', seriesId: 'ser-1' }],
    );
    client.setQueryData(['chapters', 'ser-2'], [{ id: 'ch-other', seriesId: 'ser-2' }]);
    client.setQueryData(
      ['series', 'ser-2', 'chapters', 'all'],
      [{ id: 'ch-other', seriesId: 'ser-2' }],
    );

    const ser1Keys = [
      ['chapters', 'ser-1'],
      ['series', 'ser-1', 'chapters', 'all'],
      ['series-progress', 'ser-1'],
      ['series', 'ser-1', 'progress'],
      ['series', 'ser-1', 'reviewStats'],
      ['task-grid-review-queue', 'ws-1', 'ser-1'],
      ['letterer-series-lots', 'ws-1', 'ser-1'],
      ['author-series-lots', 'ws-1', 'ser-1'],
    ];
    const untouchedKeys = [
      ['chapters', 'ser-2'],
      ['series', 'ser-2', 'chapters', 'all'],
      ['chapters', 'ch-other', 'pages'],
      ['series-progress', 'ser-2'],
      ['series', 'ser-2', 'progress'],
      ['series', 'ser-2', 'reviewStats'],
      ['task-grid-review-queue', 'ws-1', 'ser-2'],
      ['letterer-series-lots', 'ws-1', 'ser-2'],
      ['author-series-lots', 'ws-1', 'ser-2'],
      ['series', 'ser-1', 'bible'],
      ['series', 'ser-1', 'detail'],
    ];
    for (const key of [...ser1Keys.slice(2), ...untouchedKeys.slice(2)]) {
      client.setQueryData(key, []);
    }
    const editionTasksKey = ['letterer-edition-tasks'];
    client.setQueryData(editionTasksKey, [{ chapterId: 'ch-1', seriesId: 'ser-1' }]);

    renderHook(() => useChapterLiveUpdates('ch-1'), { wrapper });
    await flush();

    hub.emit('ChapterChanged', { chapterId: 'ch-1' });
    await flush(500);

    for (const key of [...ser1Keys, editionTasksKey]) {
      expect(client.getQueryState(key)?.isInvalidated, JSON.stringify(key)).toBe(true);
    }
    for (const key of untouchedKeys) {
      expect(client.getQueryState(key)?.isInvalidated, JSON.stringify(key)).toBe(false);
    }
    client.clear();
  });

  it('narrows unmapped pageId and seriesId queries to active observers when cache has no chapter mapping', async () => {
    vi.useFakeTimers();
    const hub = fakeSignalRHub();
    vi.spyOn(HubConnectionBuilder.prototype, 'build').mockReturnValue(hub as never);
    const client = new QueryClient();
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );

    const inactiveKeys = [
      ['pages', 'inactive-page', 'elements', 'review-overlay'],
      ['pages', 'inactive-page', 'panels'],
      ['page-snapshot', 'inactive-page'],
      ['chapters', 'inactive-series'],
      ['series', 'inactive-series', 'chapters', 'all'],
      ['letterer-edition-tasks'],
    ];
    for (const key of inactiveKeys) {
      client.setQueryData(key, []);
    }

    const activeOverlayFn = vi.fn(() => []);
    const activeChaptersFn = vi.fn(() => []);
    renderHook(
      () => {
        useChapterLiveUpdates('ch-1');
        useQuery({
          queryKey: ['pages', 'active-page', 'elements', 'review-overlay'],
          queryFn: activeOverlayFn,
        });
        useQuery({
          queryKey: ['chapters', 'active-series'],
          queryFn: activeChaptersFn,
        });
      },
      { wrapper },
    );
    await flush();
    expect(activeOverlayFn).toHaveBeenCalledTimes(1);
    expect(activeChaptersFn).toHaveBeenCalledTimes(1);

    hub.emit('ChapterChanged', { chapterId: 'ch-1' });
    await flush(500);

    expect(activeOverlayFn).toHaveBeenCalledTimes(2);
    expect(activeChaptersFn).toHaveBeenCalledTimes(2);
    for (const key of inactiveKeys) {
      expect(client.getQueryState(key)?.isInvalidated, JSON.stringify(key)).toBe(false);
    }
    client.clear();
  });
});
