import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SeriesOverviewView } from './SeriesOverviewView';
import { seriesService } from '@/services/series.service';
import { chapterService } from '@/services/chapter.service';
import { assignmentService } from '@/services/assignment.service';
import { paymentService } from '@/services/payment.service';
import { pipelineService } from '@/services/pipeline.service';
import { seriesOverviewPendingAdapter } from '@/services/pending/seriesOverviewPending.adapter';

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesById: vi.fn(),
    getSeriesProgress: vi.fn(),
  },
}));

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getChaptersBySeries: vi.fn(),
    getChapterReadiness: vi.fn(),
  },
}));

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    getSeriesReviewStats: vi.fn(),
    getTaskGrid: vi.fn(),
  },
}));

vi.mock('@/services/payment.service', () => ({
  paymentService: {
    getReaderStats: vi.fn(),
  },
}));

vi.mock('@/services/pipeline.service', () => ({
  pipelineService: {
    getPipelineStages: vi.fn(),
  },
}));

vi.mock('@/services/pending/seriesOverviewPending.adapter', () => ({
  seriesOverviewPendingAdapter: {
    getSeriesThroughput: vi.fn(),
    getChangeRequestReasons: vi.fn(),
    getSeriesDisputedCrCount: vi.fn(),
  },
}));

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

describe('SeriesOverviewView.test.tsx', () => {
  let queryClient: QueryClient;

  const mockSeries = {
    id: 'ser-1',
    workspaceId: 'ws-1',
    title: 'Thần Thoại Kiếm Khách',
    format: 'Manga',
    readingDirection: 'RightToLeft',
    genre: 'Action',
    chaptersCount: 3,
    createdAt: '2026-01-01T00:00:00Z',
  };

  const mockChapters = [
    {
      id: 'chap-1',
      workspaceId: 'ws-1',
      seriesId: 'ser-1',
      chapterNumber: 1,
      title: 'Khởi đầu',
      status: 'HandedOffAndPublished',
      isHandedOff: true,
      pagesCount: 20,
      createdAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 'chap-2',
      workspaceId: 'ws-1',
      seriesId: 'ser-1',
      chapterNumber: 2,
      title: 'Tập luyện',
      status: 'InProduction',
      pagesCount: 24,
      createdAt: '2026-01-02T00:00:00Z',
    },
  ];

  const mockProgress = {
    seriesId: 'ser-1',
    overallPercent: 50,
    chapters: [
      {
        chapterId: 'chap-2',
        chapterNumber: 2,
        status: 'InProduction',
        percentComplete: 60,
        pageCount: 24,
      },
    ],
  };

  const mockReviewStats = [
    {
      chapterId: 'chap-2',
      chapterNumber: 2,
      status: 'InProduction',
      scriptStatus: 'Approved',
      waitingReview: 3,
      inReview: 1,
      openChangeRequests: 4,
      resolvedChangeRequests: 1,
      verifiedChangeRequests: 0,
      overdueChangeRequests: 0,
      openFindings: 0,
      blockingFindings: 0,
      approved: 10,
      rejected: 0,
    },
  ];

  const mockReaderStats = {
    totalViews: 5000,
    totalUniqueReaders: 1200,
    series: [
      {
        seriesId: 'ser-1',
        title: 'Thần Thoại Kiếm Khách',
        views: 5000,
        uniqueReaders: 1200,
        chapters: [
          {
            chapterId: 'chap-1',
            chapterNumber: 1,
            isPublished: true,
            views: 4500,
            uniqueReaders: 1100,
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

    vi.mocked(seriesService.getSeriesById).mockResolvedValue(mockSeries as any);
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue(mockChapters as any);
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue(mockProgress as any);
    vi.mocked(assignmentService.getSeriesReviewStats).mockResolvedValue(mockReviewStats as any);
    vi.mocked(paymentService.getReaderStats).mockResolvedValue(mockReaderStats as any);
    vi.mocked(pipelineService.getPipelineStages).mockResolvedValue([]);
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'chap-2',
      stages: [],
      pages: [],
      tasks: [],
      lots: [],
    } as any);
    vi.mocked(seriesOverviewPendingAdapter.getSeriesThroughput).mockResolvedValue({
      points: [],
      goal: 0,
    });
    vi.mocked(seriesOverviewPendingAdapter.getChangeRequestReasons).mockResolvedValue([]);
    vi.mocked(seriesOverviewPendingAdapter.getSeriesDisputedCrCount).mockResolvedValue(null);
  });

  const renderView = () => {
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/overview']}>
          <Routes>
            <Route
              path='/workspaces/:workspaceId/series/:seriesId/overview'
              element={<SeriesOverviewView />}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it('API tiến độ lỗi: chỉ hiện lỗi ở đúng khối tiến độ và không hiện 0', async () => {
    vi.mocked(seriesService.getSeriesProgress).mockRejectedValue(new Error('Lỗi mạng API tiến độ'));
    vi.mocked(assignmentService.getSeriesReviewStats).mockRejectedValue(
      new Error('Lỗi mạng API tiến độ'),
    );

    renderView();

    await waitFor(() => {
      expect(screen.getByText('Thần Thoại Kiếm Khách')).toBeInTheDocument();
    });

    // KPI Chương đang làm hiển thị lỗi kèm nút thử lại
    const inProgressKpi = screen.getByTestId('kpi-in-progress');
    expect(inProgressKpi).toHaveTextContent('Thử lại');
    // Tuyệt đối không hiển thị 0
    expect(inProgressKpi.querySelector('.tabular-nums')).toBeNull();

    // KPI Yêu cầu sửa đang mở hiển thị lỗi
    const openCrKpi = screen.getByTestId('kpi-open-cr');
    expect(openCrKpi).toHaveTextContent('Thử lại');
    expect(openCrKpi.querySelector('.tabular-nums')).toBeNull();

    // Bảng tiến độ hiển thị thông báo lỗi
    const tablePanel = screen.getByTestId('panel-in-progress-chapters');
    expect(tablePanel).toHaveTextContent('Không thể tải tiến độ');

    // Trong khi đó, khối lượt đọc vẫn hiển thị đúng số liệu, không bị lỗi
    const readsKpi = screen.getByTestId('kpi-reads');
    expect(readsKpi).toHaveTextContent('4.500');
    expect(readsKpi).not.toHaveTextContent('Thử lại');
  });

  it('API lượt đọc lỗi: chỉ hiện lỗi ở đúng khối lượt đọc và không hiện 0', async () => {
    vi.mocked(paymentService.getReaderStats).mockRejectedValue(
      new Error('Lỗi tải số liệu độc giả'),
    );

    renderView();

    await waitFor(() => {
      expect(screen.getByText('Thần Thoại Kiếm Khách')).toBeInTheDocument();
    });

    // KPI Lượt đọc hiển thị lỗi kèm nút thử lại
    const readsError = await screen.findByTestId('kpi-reads-error');
    expect(readsError).toBeInTheDocument();
    expect(readsError).toHaveTextContent('Thử lại');

    const readsKpi = screen.getByTestId('kpi-reads');
    // Tuyệt đối không hiển thị 0
    expect(readsKpi.querySelector('.tabular-nums')).toBeNull();

    // Biểu đồ lượt đọc hiển thị lỗi
    const chartError = screen.getByTestId('reads-chart-error');
    expect(chartError).toHaveTextContent('Không thể tải số liệu độc giả');

    // Các khối khác vẫn hoạt động bình thường
    const inProgressKpi = screen.getByTestId('kpi-in-progress');
    expect(inProgressKpi).not.toHaveTextContent('Thử lại');
    expect(inProgressKpi).toHaveTextContent('1');
  });

  it('khối chưa có API hiện trống, không có số mẫu', async () => {
    // Adapter trả về mảng rỗng theo mặc định
    vi.mocked(seriesOverviewPendingAdapter.getSeriesThroughput).mockResolvedValue({
      points: [],
      goal: 0,
    });
    vi.mocked(seriesOverviewPendingAdapter.getChangeRequestReasons).mockResolvedValue([]);

    renderView();

    await waitFor(() => {
      expect(screen.getByText('Thần Thoại Kiếm Khách')).toBeInTheDocument();
    });

    // Khối Trang hoàn thành theo tuần hiện trạng thái trống, không có số mẫu bịa
    const weeklyPanel = screen.getByTestId('panel-weekly-throughput');
    expect(weeklyPanel).toHaveTextContent('Chưa có số liệu hoàn thành theo tuần.');

    // Khối Lý do yêu cầu sửa hiện trạng thái trống
    const crReasonsPanel = screen.getByTestId('panel-cr-reasons');
    expect(crReasonsPanel).toHaveTextContent('Chưa có yêu cầu sửa.');
  });

  it('bấm chương mở đúng URL', async () => {
    renderView();

    await waitFor(() => {
      expect(screen.getByTestId('chapter-row-chap-2')).toBeInTheDocument();
    });

    const row = screen.getByTestId('chapter-row-chap-2');
    fireEvent.click(row);

    expect(mockNavigate).toHaveBeenCalledWith(
      '/workspaces/ws-1/series/ser-1/production?chapter=chap-2',
    );
  });

  it('một chương Tiền SX tải điều kiện lỗi không bị báo "chưa đạt"', async () => {
    // Tạo series chỉ có chương Tiền SX để hiển thị panel "Sẵn sàng sản xuất"
    const preChapter = {
      id: 'chap-pre-1',
      workspaceId: 'ws-1',
      seriesId: 'ser-1',
      chapterNumber: 1,
      title: 'Mở đầu tiền kỳ',
      status: 'Draft',
      pagesCount: 16,
      createdAt: '2026-01-01T00:00:00Z',
    };

    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue([preChapter] as any);
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue({
      seriesId: 'ser-1',
      overallPercent: 0,
      chapters: [],
    } as any);
    vi.mocked(assignmentService.getSeriesReviewStats).mockResolvedValue({
      seriesId: 'ser-1',
      generatedAt: '2026-01-01T00:00:00Z',
      chapters: [],
      decisions: [],
    });
    // Mock getChapterReadiness reject lỗi
    vi.mocked(chapterService.getChapterReadiness).mockRejectedValue(new Error('Lỗi tải readiness'));

    renderView();

    await waitFor(() => {
      expect(screen.getByTestId('pre-row-error-chap-pre-1')).toBeInTheDocument();
    });

    const errorRow = screen.getByTestId('pre-row-error-chap-pre-1');
    expect(errorRow).toHaveTextContent('Lỗi tải điều kiện');
    // Tuyệt đối không được báo "chưa đạt" hay "đạt" khi bị lỗi tải
    expect(errorRow).not.toHaveTextContent('chưa đạt');
    expect(errorRow).not.toHaveTextContent('đạt');
  });
});
