import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SeriesOverviewView } from './SeriesOverviewView';
import { seriesService } from '@/services/series.service';
import { chapterService } from '@/services/chapter.service';
import { assignmentService } from '@/services/assignment.service';
import { monetizationService } from '@/services/payment.service';
import { pipelineService } from '@/services/pipeline.service';
import { bibleService } from '@/services/bible.service';
import { aiImageDraftsService } from '@/services/aiImageDrafts.service';
import { bibleCell } from '@/test/bibleCells';

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesById: vi.fn(),
    getSeriesProgress: vi.fn(),
    setCover: vi.fn(),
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

vi.mock('@/services/bible.service', () => ({
  bibleService: {
    getBibleWorkCells: vi.fn(),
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
    vi.mocked(chapterService.getChapterReadiness).mockImplementation(
      async (chapterId: string) =>
        ({
          chapterId,
          checks: [],
          blockers: [],
          warnings: [],
          summary: { required: 0, passed: 0, remaining: 0 },
          script: { scriptStatus: 'InReview', isScriptFrozen: false },
          bible: { requiredTotal: 5, readyCount: 3 },
          production: {
            totalPages: 24,
            completedPages: 1,
            stages: [
              { stageId: 'st-ink', stageName: 'Ink', stageOrder: 2, approvedTasks: 1 },
              { stageId: 'st-pencil', stageName: 'Pencil', stageOrder: 1, approvedTasks: 3 },
            ],
          },
        }) as any,
    );
    vi.mocked(bibleService.getBibleWorkCells).mockResolvedValue([]);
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

  it('hiển thị sản lượng, Canon, tải công đoạn và trạng thái bản dịch từ review-stats', async () => {
    vi.mocked(assignmentService.getSeriesReviewStats).mockResolvedValue({
      ...mockReviewStats,
      quality: {
        firstPass: 3,
        firstDecisions: 4,
        underDay: 1,
        oneToThree: 0,
        threeToSeven: 0,
        sevenPlus: 2,
        unknownAge: 0,
      },
      schedule: { onTime: 2, late: 1, upcoming: 0, overdue: 1 },
      eras: [{ era: 'Thời niên thiếu', locked: 1, total: 4 }],
      weeklyPages: [{ start: '2026-11-30', count: 3 }],
      reasons: [{ reason: 'None', count: 2 }],
      bible: { entries: 4, draft: 0, conceptSubmitted: 1, reworkRequired: 1, canonLocked: 2 },
      stageLoads: [{ stage: 'Ink', active: 5, waiting: 2, rework: 1, overdue: 2 }],
      editionProgress: [
        {
          chapterId: 'chap-2',
          language: 'en',
          status: 'InReview',
          approved: 3,
          total: 7,
          waiting: 1,
          rework: 0,
        },
      ],
    } as unknown as Awaited<ReturnType<typeof assignmentService.getSeriesReviewStats>>);
    renderView();
    // Số liệu phụ nằm chung một panel có tab; tab đầu là lịch phát hành.
    const insights = await screen.findByTestId('panel-series-insights');
    expect(insights).toHaveTextContent('Phát hành trễ');
    fireEvent.click(screen.getByTestId('series-insights-tab-firstPass'));
    expect(screen.getByText('3 / 4')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('series-insights-tab-aging'));
    expect(screen.getByText('Từ 7 ngày')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('series-insights-tab-weekly'));
    expect(screen.getByTestId('series-insights-weekly')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('series-insights-tab-reasons'));
    expect(screen.getByText('Chưa phân loại')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('series-insights-tab-translation'));
    expect(screen.getByText('3/7')).toBeInTheDocument();

    // Bible gộp trạng thái mục và Canon theo Era vào một panel.
    const bible = screen.getByTestId('panel-series-bible');
    expect(bible).toHaveTextContent('2/4 mục đã khóa Canon');
    expect(bible).toHaveTextContent('Thời niên thiếu');

    fireEvent.click(await screen.findByTestId('stage-tab-remaining'));
    expect(screen.getByText(/Quá hạn · Ink 2/)).toBeInTheDocument();
  });

  it('Producer tải ảnh bìa từ máy ngay trên header series', async () => {
    vi.mocked(seriesService.setCover).mockResolvedValue('/api/series/ser-1/cover?v=new');
    renderView();
    fireEvent.click(await screen.findByTestId('btn-change-cover'));
    const file = new File(['img'], 'bia.png', { type: 'image/png' });
    await userEvent.upload(await screen.findByTestId('series-cover-upload-input'), file);

    await waitFor(() => expect(seriesService.setCover).toHaveBeenCalledWith('ser-1', file));
    await waitFor(() =>
      expect(screen.queryByTestId('series-cover-upload-input')).not.toBeInTheDocument(),
    );
  });

  it('có link "Bảng việc" ở header', async () => {
    renderView();

    await waitFor(() => {
      expect(screen.getByText('Thần Thoại Kiếm Khách')).toBeInTheDocument();
    });

    const workBoardLink = screen.getByTestId('link-work-board');
    expect(workBoardLink).toBeInTheDocument();
    expect(workBoardLink).toHaveAttribute('href', '/workspaces/ws-1/series/ser-1/work');
    expect(workBoardLink).toHaveTextContent('Bảng việc');
    // Không còn header bìa + dòng định dạng; tên series chỉ giữ ở h1 ẩn cho trình đọc màn hình.
    expect(screen.queryByTestId('series-header-cover')).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Thần Thoại Kiếm Khách' }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('panel-series-todos')).getByTestId('btn-create-chapter'),
    ).toBeInTheDocument();
  });

  it('TASK-44.9: liệt kê chương bị Bible chặn Gate 1 theo số chương và mở Tiền sản xuất', async () => {
    const gateBlock = (chapterId: string, chapterNumber: number, blockerCount: number) =>
      bibleCell({
        kind: 'GateBlock',
        isMine: false,
        seriesId: 'ser-1',
        entryId: null,
        revisionId: null,
        chapterId,
        chapterNumber,
        chapterTitle: `Chương ${chapterNumber}`,
        blockerCount,
      });
    vi.mocked(bibleService.getBibleWorkCells).mockResolvedValue([
      gateBlock('chap-7', 7, 1),
      bibleCell({ seriesId: 'ser-1' }),
      gateBlock('chap-5', 5, 3),
    ]);

    renderView();

    const panel = await screen.findByTestId('bible-gate-block');
    expect(bibleService.getBibleWorkCells).toHaveBeenCalledWith('ser-1', false);
    expect(screen.getByTestId('gate-block-count')).toHaveTextContent('(2)');
    const rows = panel.querySelectorAll('[data-testid^="bible-gate-block-"]');
    expect([...rows].map((row) => row.textContent)).toEqual([
      'Ch.5 · Chương 53 mục đang chặn',
      'Ch.7 · Chương 71 mục đang chặn',
    ]);
    fireEvent.click(screen.getByTestId('bible-gate-block-chap-5'));
    expect(mockNavigate).toHaveBeenCalledWith(
      '/workspaces/ws-1/series/ser-1/production?chapter=chap-5&tab=pre',
    );
  });

  it('TASK-44.9: ẩn khối Bible chặn Gate 1 khi không có chương bị chặn', async () => {
    vi.mocked(bibleService.getBibleWorkCells).mockResolvedValue([bibleCell({ seriesId: 'ser-1' })]);

    renderView();

    await waitFor(() => expect(bibleService.getBibleWorkCells).toHaveBeenCalled());
    await waitFor(() => {
      expect(screen.getByText('Thần Thoại Kiếm Khách')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('bible-gate-block')).not.toBeInTheDocument();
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
    expect(inProgressKpi.textContent).not.toMatch(/\d/);

    // Producer v2: không có dữ liệu chương thì ẩn hẳn biểu đồ lượt đọc, không hiện "Chưa phát hành chương nào"
    expect(screen.queryByTestId('panel-chapter-reads')).not.toBeInTheDocument();
    expect(screen.queryByText('Chưa phát hành chương nào.')).not.toBeInTheDocument();

    // Bảng các chương đang làm hiển thị lỗi
    const inProgressPanel = screen.getByTestId('panel-in-progress-chapters');
    expect(inProgressPanel).toHaveTextContent('Không thể tải tiến độ');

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

    // KPI dựa trên tiến độ báo lỗi riêng, KPI khác vẫn đọc được
    expect(screen.getByTestId('kpi-overdue')).toHaveTextContent('Thử lại');
    expect(screen.getByTestId('kpi-waiting-review')).toHaveTextContent('—');

    // Tab Sản xuất mở sẵn, số trang lấy từ readiness nên không phụ thuộc tiến độ series
    expect(await screen.findByTestId('overview-row-chap-2')).toHaveTextContent(
      'Trang xong Pencil 3/24',
    );
    fireEvent.click(screen.getByTestId('overview-tab-acceptance'));
    expect(screen.getByTestId('overview-row-chap-3')).toBeInTheDocument();
  });

  it('thống kê duyệt lỗi: KPI yêu cầu sửa hiện lỗi và không hiện "Chưa có chương đang sản xuất"', async () => {
    vi.mocked(assignmentService.getSeriesReviewStats).mockRejectedValue(
      new Error('Lỗi tải thống kê duyệt'),
    );

    renderView();

    await waitFor(() => {
      expect(screen.getByText('Thần Thoại Kiếm Khách')).toBeInTheDocument();
    });

    // KPI việc trễ/chờ duyệt lấy từ tiến độ nên không bị lỗi thống kê duyệt kéo theo
    expect(screen.getByTestId('kpi-overdue')).not.toHaveTextContent('Thử lại');
    expect(screen.getByTestId('kpi-waiting-review')).not.toHaveTextContent('—');

    // Bảng có nút thử lại
    expect(screen.getByTestId('table-review-stats-error')).toBeInTheDocument();
  });

  it('ẩn lý do khi phản hồi cũ chưa có trường reasons', async () => {
    renderView();

    await waitFor(() => {
      expect(screen.getByText('Thần Thoại Kiếm Khách')).toBeInTheDocument();
    });

    expect(screen.queryByTestId('series-insights-tab-reasons')).not.toBeInTheDocument();
    expect(screen.queryByText('Chưa có yêu cầu sửa.')).not.toBeInTheDocument();
  });

  it('chương đã bàn giao nằm ở tab Nghiệm thu và ngày phát hành lấy từ publishedAt', async () => {
    renderView();

    fireEvent.click(await screen.findByTestId('overview-tab-acceptance'));
    expect(screen.getByTestId('overview-row-chap-3')).toHaveTextContent('Đã bàn giao');

    // Mục gập "Chương đã phát hành" chỉ có chap-1
    const publishedDetails = screen.getByTestId('details-published-summary');
    expect(publishedDetails).toHaveTextContent('1 chương đã phát hành');
    expect(screen.getByText(/Phát hành 05\/01/)).toBeInTheDocument();
  });

  it('series không còn chương đang làm: số liệu chương đã phát hành, danh sách mở sẵn', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue([mockChapters[0]] as any);
    renderView();

    expect(await screen.findByTestId('kpi-published')).toHaveTextContent('1');
    expect(screen.getByTestId('kpi-published')).toHaveTextContent('Mới nhất 05/01');
    expect(screen.queryByTestId('kpi-in-progress')).not.toBeInTheDocument();
    expect(screen.getByTestId('details-published-summary').closest('details')).toHaveAttribute(
      'open',
    );
  });

  it('chương hẹn giờ nằm ở tab Nghiệm thu và ghi Hẹn phát hành', async () => {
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
        versionVector: 1,
        createdAt: '2026-01-04T00:00:00Z',
      },
    ];
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue(chaptersWithScheduled as any);

    renderView();

    fireEvent.click(await screen.findByTestId('overview-tab-acceptance'));
    expect(screen.getByTestId('overview-row-chap-4')).toHaveTextContent(/Hẹn phát hành/);
  });

  it('tab Tiền kỳ hiện số mục Bible còn phải chốt và không hiện badge trạng thái kịch bản', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue([
      ...mockChapters,
      {
        id: 'chap-5',
        seriesId: 'ser-1',
        chapterNumber: 5,
        title: 'Kịch bản mới',
        status: 'PreProduction',
        isHandedOff: false,
        publishedAt: null,
        pagesCount: 0,
        versionVector: 1,
        createdAt: '2026-01-05T00:00:00Z',
      },
    ] as any);

    renderView();

    fireEvent.click(await screen.findByTestId('overview-tab-preprod'));
    const row = await screen.findByTestId('overview-row-chap-5');
    await waitFor(() => expect(row).toHaveTextContent('Còn 2 cần chốt'));
    expect(row).not.toHaveTextContent('Đã nộp, chờ duyệt');
  });

  it('KPI quá hạn và sắp đến hạn mở trang đã lọc theo series', async () => {
    renderView();

    await waitFor(() => {
      expect(screen.getByText('Thần Thoại Kiếm Khách')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('kpi-overdue'));
    expect(mockNavigate).toHaveBeenCalledWith('/workspaces/ws-1/series/ser-1/work?flags=overdue');

    fireEvent.click(screen.getByTestId('kpi-due-soon'));
    expect(mockNavigate).toHaveBeenCalledWith('/workspaces/ws-1/schedule?series=ser-1');
  });

  it('nút Mở bảng duyệt mở màn chương ở tab theo giai đoạn', async () => {
    renderView();

    const row = await screen.findByTestId('overview-row-chap-2');
    expect(row).toHaveTextContent('Trang xong hết 1/24');
    fireEvent.click(screen.getByTestId('open-review-board-chap-2'));
    expect(mockNavigate).toHaveBeenCalledWith(
      '/workspaces/ws-1/series/ser-1/production?chapter=chap-2&tab=grid',
    );

    fireEvent.click(screen.getByTestId('overview-tab-acceptance'));
    fireEvent.click(screen.getByTestId('open-review-board-chap-3'));
    expect(mockNavigate).toHaveBeenCalledWith(
      '/workspaces/ws-1/series/ser-1/production?chapter=chap-3&tab=postproduction',
    );
  });

  it('hiển thị AiImageUsagePanel khi bộ truyện bật AI vẽ ảnh và ẩn khi tắt (TASK-456.17)', async () => {
    const usageSpy = vi.spyOn(aiImageDraftsService, 'getSeriesUsage').mockResolvedValue({
      from: '2026-12-01',
      to: '2026-12-18',
      requested: 3,
      generated: 3,
      used: 1,
      discarded: 0,
      failed: 0,
      pending: 0,
      regenerations: 0,
      thumbnailsGenerated: 0,
      useRate: 0.33,
      returnedAiSubmissions: 0,
      usersReusingAcrossChapters: 1,
      estimatedCostUsd: 0.12,
      monthlyImageQuota: 100,
      usedImagesCurrentMonth: 3,
      dailyImageQuota: 20,
      usedImagesToday: 1,
      imageQuotaWarning: false,
      bySeries: [],
      byUser: [],
      byTool: [],
    });

    vi.mocked(seriesService.getSeriesById).mockResolvedValueOnce({
      ...mockSeries,
      aiImageLevel: 'DraftPerStep',
    } as any);
    renderView();

    expect(await screen.findByTestId('ai-image-usage-panel-series')).toBeInTheDocument();
    expect(usageSpy).toHaveBeenCalledWith('ser-1', { from: undefined, to: undefined });

    queryClient.clear();
    usageSpy.mockClear();
    vi.mocked(seriesService.getSeriesById).mockResolvedValueOnce({
      ...mockSeries,
      aiImageLevel: 'Off',
    } as any);
    renderView();

    await waitFor(() => expect(screen.getAllByTestId('series-overview-view').length).toBe(2));
    expect(usageSpy).not.toHaveBeenCalled();
  });
});
