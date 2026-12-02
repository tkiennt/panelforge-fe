import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useReadHeartbeat, HEARTBEAT_INTERVAL_MS } from './useReadHeartbeat';
import { catalogService } from '@/services/catalog.service';

vi.mock('@/services/catalog.service', () => ({
  catalogService: { sendReadHeartbeat: vi.fn(() => Promise.resolve()) },
}));

const send = vi.mocked(catalogService.sendReadHeartbeat);

describe('useReadHeartbeat (RDR-03)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    send.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it('sends on open, every interval with cumulative dwell, once on reaching the last page, and keepalive on leave', () => {
    const { rerender, unmount } = renderHook((props) => useReadHeartbeat(props), {
      initialProps: { chapterId: 'c1', language: 'vi', pageIndex: 0, totalPages: 3, enabled: true },
    });
    expect(send).toHaveBeenCalledTimes(1);
    const sessionId = send.mock.calls[0][1].sessionId;

    vi.advanceTimersByTime(HEARTBEAT_INTERVAL_MS);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][1]).toMatchObject({
      sessionId,
      dwellSeconds: 15,
      completed: false,
      platform: 'web',
    });

    rerender({ chapterId: 'c1', language: 'vi', pageIndex: 2, totalPages: 3, enabled: true });
    expect(send).toHaveBeenCalledTimes(3);
    expect(send.mock.calls[2][1]).toMatchObject({ pageIndex: 2, completed: true });

    rerender({ chapterId: 'c1', language: 'vi', pageIndex: 1, totalPages: 3, enabled: true });
    expect(send).toHaveBeenCalledTimes(3);

    unmount();
    expect(send).toHaveBeenCalledTimes(4);
    expect(send.mock.calls[3][2]).toBe(true);
    expect(send.mock.calls[3][1]).toMatchObject({ sessionId, pageIndex: 2, completed: true });
  });

  it('does nothing while disabled', () => {
    renderHook(() =>
      useReadHeartbeat({
        chapterId: 'c1',
        language: 'vi',
        pageIndex: 0,
        totalPages: 3,
        enabled: false,
      }),
    );
    vi.advanceTimersByTime(HEARTBEAT_INTERVAL_MS * 2);
    expect(send).not.toHaveBeenCalled();
  });
});
