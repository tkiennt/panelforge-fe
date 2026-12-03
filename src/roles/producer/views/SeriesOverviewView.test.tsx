import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SeriesOverviewView } from './SeriesOverviewView';
import { seriesService } from '@/services/series.service';
import { chapterService } from '@/services/chapter.service';
import { assignmentService } from '@/services/assignment.service';
import { monetizationService } from '@/services/payment.service';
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
  monetizationService: {
    getReaderStats: vi.fn(),
  },
}));

vi.mock('@/services/pipeline.service', () => ({
  pipelineService: {
    fetchPipelineStages: vi.fn(),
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
      seriesId: 'ser-1',
      chapterNumber: 1,
      title: 'Khởi đầu',
      status: 'HandedOffAndPublished',
      isHandedOff: true,
      publishedAt: '2026-01-05T00:00:00Z',
      pagesCount: 20,
      scenesCount: 0,
      versionVector: 1,
      createdAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 'chap-2',
      seriesId: 'ser-1',
      chapterNumber: 2,
      title: 'Tập luyện',
      status: 'InProduction',
      isHandedOff: false,
      publishedAt: null,
      pagesCount: 24,
      scenesCount: 0,
      versionVector: 1,
      createdAt: '2026-01-02T00:00:00Z',
    },
    {
      id: 'chap-3',
      seriesId: 'ser-1',
      chapterNumber: 3,
      title: 'Chờ phát hành',
      status: 'ChapterApproved',
      isHandedOff: true,
      publishedAt: null,
      pagesCount: 22,
      scenesCount: 0,
      versionVector: 1,
      createdAt: '2026-01-03T00:00:00Z',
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
        overdueAssignments: 0,
      },
    ],
  };

  const mockReviewStats = {
    seriesId: 'ser-1',
    generatedAt: '2026-01-01T00:00:00Z',
    chapters: [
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
        firstPassApproved: 0,
      },
    ],
    decisions: [],
  };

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
    vi.mocked(monetizationService.getReaderStats).mockResolvedValue(mockReaderStats as any);
    vi.mocked(pipelineService.fetchPipelineStages).mockResolvedValue([]);
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'chap-2',
      stages: [],
      pages: [],
      tasks: [],
      lots: [],
    } as any);
    vi.mocked(seriesOverviewPendingAdapter.getSeriesThroughput).mockResolvedValue(null);
    vi.mocked(seriesOverviewPendingAdapter.getChangeRequestReasons).mockResolvedValue(null);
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

  it('có link "Bảng việc" ở header', async () => {
    renderView();

    await waitFor(() => {
      expect(screen.getByText('Thần Thoại Kiếm Khách')).toBeInTheDocument();
    });

    const workBoardLink = screen.getByTestId('link-work-board');
    expect(workBoardLink).toBeInTheDocument();
    expect(workBoardLink).toHaveAttribute('href', '/workspaces/ws-1/series/ser-1/work');
    expect(workBoardLink).toHaveTextContent('Bảng việc');
    // Header có bìa series (chưa có ảnh → bìa screentone) và thông tin dạng chip
    expect(screen.getByTestId('series-header-cover')).toBeInTheDocument();
    expect(screen.getByText('Manga').className).toContain('rounded-full');
  });

  it('danh sách chương tải lỗi: hiện lỗi và không hiện 0 hay "Chưa phát hành chương nào"', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockRejectedValue(
      new Error('Lỗi tải danh sách chương'),
    );

    renderView();

    await waitFor(() => {
      expect(screen.getByText('Thần Thoại Kiếm Khách')).toBeInTheDocument();
    });

    // Nút tạo chương bị tắt
    const createBtn = screen.getByTestId('btn-create-chapter');
    expect(createBtn).toBeDisabled();

    // KPI Chương đang làm hiển thị lỗi kèm nút thử lại, không hiện 0
    const inProgressKpi = screen.getByTestId('kpi-in-progress');
    expect(inProgressKpi).toHaveTextContent('Thử lại');
    expect(inProgressKpi.querySelector('.tabular-nums')).toBeNull();

    // Producer v2: không có dữ liệu chương thì ẩn hẳn biểu đồ lượt đọc, không hiện "Chưa phát hành chương nào"
    expect(screen.queryByTestId('panel-chapter-reads')).not.toBeInTheDocument();
    expect(screen.queryByText('Chưa phát hành chương nào.')).not.toBeInTheDocument();

    // Bảng các chương đang làm hiển thị lỗi
    const inProgressPanel = screen.getByTestId('panel-in-progress-chapters');
    expect(inProgressPanel).toHaveTextContent('Không thể tải tiến độ');

    // Phụ đề không chứa số chương đã phát hành hay số đang làm
    const headerDesc = screen.getByText(/Manga/);
    expect(headerDesc.textContent).not.toContain('chương đã phát hành');
    expect(headerDesc.textContent).not.toContain('đang làm');

    // Mục gập không hiện "0 chương đã phát hành"
    const publishedDetails = screen.getByTestId('details-published-summary');
    expect(publishedDetails.textContent).not.toContain('0 chương đã phát hành');
  });

  it('tiến độ lỗi nhưng KPI và bảng vẫn hiện', async () => {
    vi.mocked(seriesService.getSeriesProgress).mockRejectedValue(new Error('Lỗi tải progress'));

    renderView();

    await waitFor(() => {
      expect(screen.getByText('Thần Thoại Kiếm Khách')).toBeInTheDocument();
    });

    // KPI Chương đang làm vẫn hiển thị số lượng (2 chương đang làm: chap-2 sản xuất, chap-3 hậu kỳ)
    const inProgressKpi = screen.getByTestId('kpi-in-progress');
    expect(inProgressKpi).not.toHaveTextContent('Thử lại');
    expect(inProgressKpi).toHaveTextContent('2');

    // KPI Yêu cầu sửa đang mở vẫn hiển thị đúng số liệu từ reviewStats
    const openCrKpi = screen.getByTestId('kpi-open-cr');
    expect(openCrKpi).not.toHaveTextContent('Thử lại');
    expect(openCrKpi).toHaveTextContent('4');

    // Bảng Các chương đang làm vẫn hiển thị các hàng chương
    expect(screen.getByTestId('chapter-row-chap-2')).toBeInTheDocument();
    expect(screen.getByTestId('chapter-row-chap-3')).toBeInTheDocument();

    // Chỉ ô tiến độ của chương đang sản xuất hiện lỗi hoặc "—" kèm nút thử lại
    const chap2Row = screen.getByTestId('chapter-row-chap-2');
    expect(chap2Row).toHaveTextContent('Thử lại');
  });

  it('thống kê duyệt lỗi: KPI yêu cầu sửa hiện lỗi và không hiện "Chưa có chương đang sản xuất"', async () => {
    vi.mocked(assignmentService.getSeriesReviewStats).mockRejectedValue(
      new Error('Lỗi tải thống kê duyệt'),
    );

    renderView();

    await waitFor(() => {
      expect(screen.getByText('Thần Thoại Kiếm Khách')).toBeInTheDocument();
    });

    // KPI Yêu cầu sửa đang mở hiển thị lỗi kèm nút thử lại
    const openCrKpi = screen.getByTestId('kpi-open-cr');
    expect(openCrKpi).toHaveTextContent('Thử lại');
    expect(openCrKpi.querySelector('.tabular-nums')).toBeNull();

    // KPI Trang xong không hiện "Chưa có chương đang sản xuất"
    const pagesDoneKpi = screen.getByTestId('kpi-pages-done');
    expect(pagesDoneKpi.textContent).not.toContain('Chưa có chương đang sản xuất');
    expect(pagesDoneKpi).toHaveTextContent('Thử lại');

    // Bảng có nút thử lại
    expect(screen.getByTestId('table-review-stats-error')).toBeInTheDocument();
  });

  it('chưa có API lý do: ẩn panel lý do yêu cầu sửa', async () => {
    // Adapter trả về null khi chưa có API
    vi.mocked(seriesOverviewPendingAdapter.getChangeRequestReasons).mockResolvedValue(null);

    renderView();

    await waitFor(() => {
      expect(screen.getByText('Thần Thoại Kiếm Khách')).toBeInTheDocument();
    });

    expect(screen.queryByTestId('panel-cr-reasons')).not.toBeInTheDocument();
    expect(screen.queryByText('Chưa có yêu cầu sửa.')).not.toBeInTheDocument();
  });

  it('chương đã bàn giao nằm trong bảng và ngày phát hành lấy từ publishedAt', async () => {
    renderView();

    await waitFor(() => {
      expect(screen.getByText('Thần Thoại Kiếm Khách')).toBeInTheDocument();
    });

    // Chương 3 (đã bàn giao nhưng chưa phát hành) nằm trong bảng Các chương đang làm
    const chap3Row = screen.getByTestId('chapter-row-chap-3');
    expect(chap3Row).toBeInTheDocument();
    // Cột "Đang chờ" ghi "Đã bàn giao · chờ phát hành"
    expect(chap3Row).toHaveTextContent('Đã bàn giao · chờ phát hành');

    // Mục gập "Chương đã phát hành" mở ra chỉ có chap-1
    const publishedDetails = screen.getByTestId('details-published-summary');
    expect(publishedDetails).toHaveTextContent('1 chương đã phát hành');

    // Ngày phát hành lấy từ publishedAt: '2026-01-05T00:00:00Z'
    expect(screen.getByText(/Phát hành 05\/01/)).toBeInTheDocument();
  });

  it('series không còn chương đang làm: số liệu chương đã phát hành, tổng lượt đọc, danh sách mở sẵn', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue([mockChapters[0]] as any);
    renderView();

    expect(await screen.findByTestId('kpi-published')).toHaveTextContent('1');
    expect(screen.getByTestId('kpi-published')).toHaveTextContent('Mới nhất 05/01');
    expect(screen.queryByTestId('kpi-in-progress')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('kpi-total-reads')).toBeInTheDocument());
    expect(screen.queryByTestId('kpi-open-cr')).not.toBeInTheDocument();
    // Danh sách chương đã phát hành mở sẵn và có nút tạo chương ngay chỗ trống
    expect(screen.getByTestId('details-published-summary').closest('details')).toHaveAttribute(
      'open',
    );
    expect(screen.getByTestId('btn-create-chapter-empty')).toBeInTheDocument();
  });

  it('chương hẹn giờ nằm trong bảng ở nhóm Hậu kỳ và ghi Hẹn phát hành {date}', async () => {
    const chaptersWithScheduled = [
      ...mockChapters,
      {
        id: 'chap-4',
        seriesId: 'ser-1',
        chapterNumber: 4,
        title: 'Trận chiến tương lai',
        status: 'HandedOffAndPublished',
        isHandedOff: true,
        publishedAt: '2099-12-31T00:00:00Z',
        pagesCount: 30,
        scenesCount: 0,
        versionVector: 1,
        createdAt: '2026-01-04T00:00:00Z',
      },
    ];
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue(chaptersWithScheduled as any);

    renderView();

    await waitFor(() => {
      expect(screen.getByText('Thần Thoại Kiếm Khách')).toBeInTheDocument();
    });

    const chap4Row = screen.getByTestId('chapter-row-chap-4');
    expect(chap4Row).toBeInTheDocument();
    expect(chap4Row).toHaveTextContent(/Hẹn phát hành/);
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
});
