import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StudioRevenueView } from './StudioRevenueView';
import { seriesService, SeriesDto } from '@/services/series.service';
import { monetizationService, WorkspaceReaderStatsDto } from '@/services/payment.service';
import {
  revenuePendingAdapter,
  type StudioLanguageRevenueDto,
  type StudioMonthlyRevenueDto,
} from '@/services/pending/revenuePending.adapter';
import { workspaceService } from '@/services/workspace.service';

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

vi.mock('@/services/workspace.service', () => ({
  workspaceService: {
    getReaderTimeseries: vi.fn(),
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

  const mockMonthlyData: StudioMonthlyRevenueDto = {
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

  const mockLanguageData: StudioLanguageRevenueDto = {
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
    vi.mocked(workspaceService.getReaderTimeseries).mockResolvedValue({
      from: '2026-10-31',
      to: '2026-11-30',
      granularity: 'Day',
      points: [],
    });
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

    // Verify period tabs are present, 6 months selected
    expect(screen.getByRole('tablist', { name: /Chọn kỳ doanh thu/i })).toBeInTheDocument();
    expect(screen.getByTestId('revenue-period-6')).toHaveAttribute('aria-selected', 'true');

    // Verify KPI cards content appears
    // Tháng hiện tại = 5tr + 2,5tr (định dạng vi-VN dùng dấu phẩy thập phân)
    expect((await screen.findAllByText('7,5 tr')).length).toBeGreaterThan(0);
  });

  it('đổi kỳ sang "Năm hiện tại" gọi API với số tháng từ đầu năm', async () => {
    renderComponent();

    fireEvent.click(await screen.findByTestId('revenue-period-12'));

    await waitFor(() => {
      expect(revenuePendingAdapter.getStudioRevenueMonthly).toHaveBeenCalledWith(
        'ws-1',
        new Date().getMonth() + 1,
      );
    });
  });

  it('displays error state and retries fetching on retry button click', async () => {
    vi.mocked(revenuePendingAdapter.getStudioRevenueMonthly).mockRejectedValueOnce(
      new Error('Network error'),
    );

    renderComponent();

    // Error alert shows up
    // Lỗi monthly hiện ở cả panel "Theo tháng" và "Tỷ trọng theo series"
    expect((await screen.findAllByText(/Không thể tải số liệu doanh thu/i)).length).toBe(2);

    const retryBtn = screen.getAllByRole('button', { name: /Thử lại/i })[0];

    // Now mock resolves next call
    vi.mocked(revenuePendingAdapter.getStudioRevenueMonthly).mockResolvedValue(mockMonthlyData);

    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(revenuePendingAdapter.getStudioRevenueMonthly).toHaveBeenCalledTimes(2);
    });
  });

  it('lỗi riêng API ngôn ngữ chỉ làm hỏng panel "Theo ngôn ngữ", panel tháng vẫn hiện', async () => {
    vi.mocked(revenuePendingAdapter.getStudioRevenueLanguages).mockRejectedValue(
      new Error('Network error'),
    );

    renderComponent();

    // Đúng 1 thông báo lỗi (panel ngôn ngữ); KPI tháng vẫn có số
    expect((await screen.findAllByText(/Không thể tải số liệu doanh thu/i)).length).toBe(1);
    expect((await screen.findAllByText('7,5 tr')).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /Thử lại/i }));
    await waitFor(() => {
      expect(revenuePendingAdapter.getStudioRevenueLanguages).toHaveBeenCalledTimes(2);
    });
    expect(revenuePendingAdapter.getStudioRevenueMonthly).toHaveBeenCalledTimes(1);
  });

  it('giữ nguyên widget lỗi qua lần thử lại thất bại để đếm lùi gấp đôi', async () => {
    vi.mocked(revenuePendingAdapter.getStudioRevenueLanguages).mockRejectedValue(
      new Error('Network error'),
    );

    renderComponent();

    const widget = await screen.findByTestId('dashboard-error-state');
    fireEvent.click(screen.getByRole('button', { name: /Thử lại/i }));

    // Refetch without data goes back to pending; the same widget must stay mounted and record the failure.
    await waitFor(() => expect(widget.getAttribute('data-zap')).toBe('true'), { timeout: 3000 });
    expect(widget.isConnected).toBe(true);
    expect(screen.getByTestId('dashboard-error-status').textContent).toContain('10');
  });
});
