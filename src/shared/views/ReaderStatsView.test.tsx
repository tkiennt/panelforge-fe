import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ReaderStatsView } from './ReaderStatsView';
import { workspaceService, type ReadershipStatsDto } from '@/services/workspace.service';

vi.mock('@/services/workspace.service', () => ({
  workspaceService: { getReaderTimeseries: vi.fn(), getReadershipDashboard: vi.fn() },
}));

const stats = (views: number, extra: Partial<ReadershipStatsDto> = {}): ReadershipStatsDto => ({
  views,
  uniqueReaders: views,
  trackedSessions: 0,
  completedReads: 0,
  completionRate: 0,
  avgReadingTimeSeconds: 0,
  webSessions: 0,
  mobileSessions: 0,
  webShare: 0,
  mobileShare: 0,
  ratingAverage: 0,
  ratingCount: 0,
  unlocks: 0,
  revenueVnd: 0,
  rpm: 0,
  ...extra,
});

const dashboard = (
  series: {
    seriesId: string;
    title: string;
    stats: ReadershipStatsDto;
    chapters: ReturnType<typeof chapter>[];
  }[],
  totals = stats(30),
) => ({
  totals,
  byLanguage: [],
  series,
});

const emptyTrend = {
  granularity: 'Day' as const,
  from: '2026-10-30T00:00:00Z',
  to: '2026-11-29T00:00:00Z',
  points: [{ periodStart: '2026-11-28T00:00:00Z', views: 0, uniqueReaders: 0, revenueVnd: 0 }],
};

const chapter = (n: number, views: number) => ({
  chapterId: `c${n}`,
  chapterNumber: n,
  title: null,
  isPublished: true,
  stats: stats(views),
});

const renderAt = (route: string) =>
  render(
    <MemoryRouter initialEntries={[route]}>
      <Routes>
        <Route path='/w/:workspaceId' element={<ReaderStatsView />} />
        <Route path='/w/:workspaceId/s/:seriesId' element={<ReaderStatsView />} />
      </Routes>
    </MemoryRouter>,
  );

describe('ReaderStatsView charts (BR-32)', () => {
  beforeEach(() => {
    vi.mocked(workspaceService.getReaderTimeseries).mockReset();
    vi.mocked(workspaceService.getReaderTimeseries).mockResolvedValue(emptyTrend);
    vi.mocked(workspaceService.getReadershipDashboard).mockReset();
    vi.mocked(workspaceService.getReadershipDashboard).mockImplementation(async (_ws, params) =>
      dashboard(
        [
          {
            seriesId: 's1',
            title: 'Alpha',
            stats: stats(20),
            chapters: [chapter(1, 15), chapter(2, 5)],
          },
          { seriesId: 's2', title: 'Beta', stats: stats(10), chapters: [] },
        ].filter((x) => !params?.seriesId || x.seriesId === params.seriesId),
      ),
    );
  });

  it('ranks series by views when the Studio has several series', async () => {
    renderAt('/w/ws1');
    expect(
      await screen.findByRole('img', { name: /Lượt đọc theo Series|Reads by series/ }),
    ).toBeInTheDocument();
  });

  it('switches to a per-chapter chart when scoped to one series', async () => {
    renderAt('/w/ws1/s/s1');
    expect(await screen.findByRole('img', { name: /Alpha/ })).toBeInTheDocument();
  });

  it('hides the chart when every value is zero', async () => {
    vi.mocked(workspaceService.getReadershipDashboard).mockResolvedValue(
      dashboard([{ seriesId: 's1', title: 'Alpha', stats: stats(0), chapters: [] }], stats(0)),
    );
    renderAt('/w/ws1');
    expect(await screen.findByText('Alpha')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('loads the 30-day daily trend for the workspace and series by default', async () => {
    renderAt('/w/ws1/s/s1');
    await waitFor(() => expect(workspaceService.getReaderTimeseries).toHaveBeenCalled());
    expect(workspaceService.getReaderTimeseries).toHaveBeenLastCalledWith(
      'ws1',
      expect.objectContaining({ granularity: 'Day', seriesId: 's1' }),
    );
  });

  it('draws the trend line when a period has reads and switches to monthly for 12 months', async () => {
    vi.mocked(workspaceService.getReaderTimeseries).mockResolvedValue({
      ...emptyTrend,
      points: [{ periodStart: '2026-11-28T00:00:00Z', views: 7, uniqueReaders: 3, revenueVnd: 0 }],
    });
    renderAt('/w/ws1');
    expect(
      await screen.findByRole('img', { name: /Lượt đọc theo thời gian|Reads over time/ }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /12 tháng|12 months/ }));
    await waitFor(() =>
      expect(workspaceService.getReaderTimeseries).toHaveBeenLastCalledWith(
        'ws1',
        expect.objectContaining({ granularity: 'Month' }),
      ),
    );
  });

  it('shows 360° metrics from real data and refetches by language (RDR-06)', async () => {
    vi.mocked(workspaceService.getReadershipDashboard).mockResolvedValue(
      dashboard(
        [
          {
            seriesId: 's1',
            title: 'Alpha',
            stats: stats(4),
            chapters: [
              {
                ...chapter(1, 4),
                stats: stats(4, {
                  trackedSessions: 3,
                  completionRate: 66.67,
                  avgReadingTimeSeconds: 95,
                  ratingAverage: 4.5,
                  ratingCount: 7,
                }),
              },
            ],
          },
        ],
        stats(4, {
          trackedSessions: 3,
          completedReads: 2,
          completionRate: 66.67,
          avgReadingTimeSeconds: 90,
          webSessions: 1,
          mobileSessions: 2,
          webShare: 33.33,
          mobileShare: 66.67,
          unlocks: 1,
          revenueVnd: 10000,
          rpm: 2500000,
        }),
      ),
    );
    renderAt('/w/ws1');
    expect(await screen.findByText(/2\/3/)).toBeInTheDocument();
    expect(screen.getByText(/1 ph 30|1 min 30/)).toBeInTheDocument();

    expect(screen.getByText(/33[.,]3\s?% · 66[.,]7\s?%/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Đánh giá|Rating/ }));
    expect(screen.getByText(/4[.,]5\/5 \(7\)/)).toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'en' } });
    await waitFor(() =>
      expect(workspaceService.getReaderTimeseries).toHaveBeenLastCalledWith(
        'ws1',
        expect.objectContaining({ language: 'en' }),
      ),
    );
    await waitFor(() =>
      expect(workspaceService.getReadershipDashboard).toHaveBeenLastCalledWith(
        'ws1',
        expect.objectContaining({ language: 'en' }),
      ),
    );
  });

  it('leaves behaviour metrics empty when no session reported a heartbeat', async () => {
    renderAt('/w/ws1');
    expect(
      await screen.findByText(/Chưa có phiên đọc nào|No reading sessions/),
    ).toBeInTheDocument();
  });
});
