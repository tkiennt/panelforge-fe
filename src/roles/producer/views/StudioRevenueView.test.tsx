import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StudioRevenueView } from './StudioRevenueView';
import { seriesService, SeriesDto } from '@/services/series.service';
import { monetizationService, WorkspaceReaderStatsDto } from '@/services/payment.service';
import { revenuePendingAdapter } from '@/services/pending/revenuePending.adapter';

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesList: vi.fn(),
  },
}));

vi.mock('@/services/payment.service', () => ({
  monetizationService: {
    getReaderStats: vi.fn(),
  },
}));

vi.mock('@/services/pending/revenuePending.adapter', () => ({
  revenuePendingAdapter: {
    getStudioRevenueMonthly: vi.fn(),
    getStudioRevenueLanguages: vi.fn(),
  },
}));

describe('StudioRevenueView (P04)', () => {
  let queryClient: QueryClient;

  const mockSeries: SeriesDto[] = [
    {
      id: 's1',
      workspaceId: 'ws-1',
      title: 'Series One',
      genre: 'Action',
      format: 'Webtoon',
      readingDirection: 'RTL',
      chaptersCount: 1,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 's2',
      workspaceId: 'ws-1',
      title: 'Series Two',
      genre: 'Comedy',
      format: 'Webtoon',
      readingDirection: 'RTL',
      chaptersCount: 1,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
  ];

  const mockMonthlyData = {
    months: ['T6', 'T7', 'T8', 'T9', 'T10', 'T11'],
    seriesBreakdown: [
      {
        seriesId: 's1',
        seriesTitle: 'Series One',
        monthlyAmounts: [2000000, 2500000, 3000000, 3500000, 4000000, 5000000],
      },
      {
        seriesId: 's2',
        seriesTitle: 'Series Two',
        monthlyAmounts: [1000000, 1200000, 1500000, 1800000, 2000000, 2500000],
      },
    ],
  };

  const mockLanguageData = {
    workspaceId: 'ws-1',
    languages: [
      {
        code: 'vi',
        monthAmountVnd: 5000000,
        totalAmountVnd: 20000000,
        seriesTitles: ['Series One', 'Series Two'],
      },
      {
        code: 'en',
        monthAmountVnd: 2500000,
        totalAmountVnd: 10000000,
        seriesTitles: ['Series One'],
      },
    ],
  };

  const mockReaderStats: WorkspaceReaderStatsDto = {
    totalViews: 50000,
    totalUniqueReaders: 1200,
    series: [
      {
        seriesId: 's1',
        title: 'Series One',
        views: 35000,
        uniqueReaders: 800,
        chapters: [
          {
            chapterId: 'c1',
            chapterNumber: 1,
            title: 'Ch 1',
            isPublished: true,
            views: 35000,
            uniqueReaders: 800,
          },
        ],
      },
      {
        seriesId: 's2',
        title: 'Series Two',
        views: 15000,
        uniqueReaders: 400,
        chapters: [
          {
            chapterId: 'c2',
            chapterNumber: 1,
            title: 'Ch 1',
            isPublished: true,
            views: 15000,
            uniqueReaders: 400,
          },
        ],
      },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });

    vi.mocked(seriesService.getSeriesList).mockResolvedValue(mockSeries);
    vi.mocked(revenuePendingAdapter.getStudioRevenueMonthly).mockResolvedValue(mockMonthlyData);
    vi.mocked(revenuePendingAdapter.getStudioRevenueLanguages).mockResolvedValue(mockLanguageData);
    vi.mocked(monetizationService.getReaderStats).mockResolvedValue(mockReaderStats);
  });

  const renderComponent = (initialEntries = ['/workspaces/ws-1/revenue']) => {
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={initialEntries}>
          <Routes>
            <Route path='/workspaces/:workspaceId/revenue' element={<StudioRevenueView />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it('renders KPI cards and period select correctly when data loads', async () => {
    renderComponent();

    // Verify main container renders
    expect(await screen.findByTestId('studio-revenue-view')).toBeInTheDocument();

    // Verify period select is present
    const select = screen.getByLabelText(/Chọn kỳ doanh thu/i);
    expect(select).toBeInTheDocument();
    expect(select).toHaveValue('6');

    // Verify KPI cards content appears
    await waitFor(() => {
      // 5M + 2.5M = 7.5M
      expect(screen.getByText('7.5 tr')).toBeInTheDocument();
    });
  });

  it('allows changing period to 12 months', async () => {
    renderComponent();

    const select = await screen.findByLabelText(/Chọn kỳ doanh thu/i);
    fireEvent.change(select, { target: { value: '12' } });

    await waitFor(() => {
      expect(revenuePendingAdapter.getStudioRevenueMonthly).toHaveBeenCalledWith('ws-1', 12);
    });
  });

  it('displays error state and retries fetching on retry button click', async () => {
    vi.mocked(revenuePendingAdapter.getStudioRevenueMonthly).mockRejectedValueOnce(
      new Error('Network error'),
    );

    renderComponent();

    // Error alert shows up
    expect(await screen.findByText(/Không thể tải số liệu doanh thu/i)).toBeInTheDocument();

    const retryBtn = screen.getByRole('button', { name: /Thử lại/i });
    expect(retryBtn).toBeInTheDocument();

    // Now mock resolves next call
    vi.mocked(revenuePendingAdapter.getStudioRevenueMonthly).mockResolvedValue(mockMonthlyData);

    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(revenuePendingAdapter.getStudioRevenueMonthly).toHaveBeenCalledTimes(2);
    });
  });
});
