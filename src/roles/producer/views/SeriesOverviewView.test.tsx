import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SeriesOverviewView } from './SeriesOverviewView';
import { seriesService } from '@/services/series.service';
import { chapterService } from '@/services/chapter.service';
import { assignmentService } from '@/services/assignment.service';
import { monetizationService } from '@/services/payment.service';
import { pipelineService } from '@/services/pipeline.service';
import { storyService } from '@/services/story.service';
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
    archiveChapter: vi.fn(),
    restoreChapter: vi.fn(),
  },
}));

const mockConfirm = vi.fn();
vi.mock('@/shared/context/ConfirmContext', () => ({ useConfirm: () => mockConfirm }));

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

vi.mock('@/services/story.service', () => ({
  storyService: { outline: vi.fn(), assign: vi.fn() },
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
  let archivedItems: unknown[] = [];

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
    mockConfirm.mockResolvedValue(true);
    archivedItems = [];
    vi.mocked(chapterService.getChaptersBySeries).mockImplementation(
      async (_id, _page, _size, archived) =>
        (archived ? { items: archivedItems } : mockChapters) as any,
    );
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
    vi.mocked(storyService.outline).mockResolvedValue({
      seriesId: 'ser-1',
      arcs: [{ id: 'arc-1', title: 'Phần 1', chapterIds: ['chap-2'], status: 'Active' }],
      chapters: [],
    } as any);
  });

  function CurrentSearch() {
    return <span data-testid='current-search'>{useLocation().search}</span>;
  }
  const renderView = (search = '') => {
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/overview' + search]}>
          <CurrentSearch />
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

  it('đọc tab từ URL, giữ tham số khác và liên kết tab với nội dung', async () => {
    renderView('?source=list&detail=bible');
    const bible = await screen.findByTestId('series-detail-tab-bible');
    expect(bible).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveAttribute('id', bible.getAttribute('aria-controls'));
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', bible.id);
    fireEvent.click(screen.getByTestId('series-detail-tab-insights'));
    await waitFor(() =>
      expect(screen.getByTestId('current-search')).toHaveTextContent(
        '?source=list&detail=insights',
      ),
    );
    expect(screen.queryByTestId('panel-series-bible')).not.toBeInTheDocument();
  });
  it('hiện 8 chương mới nhất và mở rộng đủ các trang', async () => {
    const items = Array.from({ length: 9 }, (_, i) => ({
      ...mockChapters[0],
      id: 'chap-' + (i + 1),
      chapterNumber: i + 1,
    }));
    vi.mocked(chapterService.getChaptersBySeries).mockImplementation(
      async (_id, page, _size, archived) =>
        (archived
          ? { items: [] }
          : page === 2
            ? { items: items.slice(8) }
            : { items: items.slice(0, 8), totalPages: 2 }) as any,
    );
    renderView('?detail=wrong');
    const toggle = await screen.findByTestId('chapters-show-all');
    expect(screen.getByTestId('series-detail-tab-progress')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getAllByTestId(/^overview-row-/)).toHaveLength(8);
    expect(screen.queryByTestId('overview-row-chap-1')).not.toBeInTheDocument();
    fireEvent.click(toggle);
    expect(screen.getAllByTestId(/^overview-row-/)).toHaveLength(9);
    fireEvent.click(toggle);
    expect(screen.getAllByTestId(/^overview-row-/)).toHaveLength(8);
  });

  it('một chương có tải công đoạn vẫn cho chọn việc còn lại', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue([mockChapters[1]] as any);
    vi.mocked(assignmentService.getSeriesReviewStats).mockResolvedValue({
      ...mockReviewStats,
      stageLoads: [{ stage: 'Ink', active: 5, waiting: 2, rework: 1, overdue: 1 }],
    } as any);
    renderView();
    const select = await screen.findByTestId('stage-progress-chapter-select');
    expect(within(select).getAllByRole('option')).toHaveLength(2);
    fireEvent.change(select, { target: { value: 'remaining' } });
    expect(screen.getByTestId('stage-loads')).toBeInTheDocument();
    fireEvent.change(select, { target: { value: 'chap-2' } });
    expect(screen.queryByTestId('stage-loads')).not.toBeInTheDocument();
  });
  it('lượt đọc bị lỗi có thể tải lại bên dưới dải số', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue([mockChapters[0]] as any);
    vi.mocked(monetizationService.getReaderStats).mockRejectedValueOnce(new Error('offline'));
    renderView();
    const error = await screen.findByTestId('kpi-reads-error');
    const reads = screen.getByTestId('kpi-reads');
    expect(reads).toHaveTextContent('—');
    expect(within(reads).queryByRole('button')).not.toBeInTheDocument();
    fireEvent.click(within(error).getByRole('button'));
    await waitFor(() => expect(reads).toHaveTextContent('4.500'));
  });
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
    fireEvent.click(await screen.findByTestId('series-detail-tab-insights'));
    const insights = await screen.findByTestId('panel-series-insights');
    expect(insights).toHaveTextContent('Phát hành trễ');
    expect(screen.getByText('3 / 4')).toBeInTheDocument();
    expect(screen.getByText('Từ 7 ngày')).toBeInTheDocument();
    expect(screen.getByTestId('series-insights-weekly')).toBeInTheDocument();
    expect(insights).toHaveTextContent('75%');
    expect(insights).toHaveTextContent('Tiếng Anh');
    expect(screen.getByText('Chưa phân loại')).toBeInTheDocument();
    expect(screen.getByText('3/7')).toBeInTheDocument();

    expect(within(insights).queryByRole('tablist')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('series-detail-tab-bible'));
    const bible = screen.getByTestId('panel-series-bible');
    expect(bible).toHaveTextContent('2 trên 4 mục đã khoá Canon');
    expect(bible).toHaveTextContent('Editor đã trả lại');
    expect(within(bible).getByRole('link', { name: 'Mở Series Bible' })).toBeInTheDocument();
    expect(bible).not.toHaveTextContent('Thời niên thiếu');

    fireEvent.click(screen.getByTestId('series-detail-tab-progress'));
    fireEvent.change(await screen.findByTestId('stage-progress-chapter-select'), {
      target: { value: 'remaining' },
    });
    expect(screen.getByText(/Quá hạn · Ink 2/)).toBeInTheDocument();
  });

  it('REL-11: lưu trữ chương sau khi xác nhận, chương đã phát hành không có nút', async () => {
    vi.mocked(chapterService.archiveChapter).mockResolvedValue(undefined);
    renderView();
    fireEvent.click(await screen.findByRole('button', { name: 'Lưu trữ chương 2' }));

    await waitFor(() => expect(chapterService.archiveChapter).toHaveBeenCalledWith('chap-2'));
    expect(mockConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Lưu trữ chương 2?',
        description: expect.stringContaining('không sửa được nữa'),
      }),
    );
    expect(screen.queryByTestId('overview-archive-chap-1')).not.toBeInTheDocument();
  });

  it('REL-11: huỷ hộp xác nhận thì không lưu trữ', async () => {
    mockConfirm.mockResolvedValue(false);
    renderView();
    fireEvent.click(await screen.findByTestId('overview-archive-chap-2'));
    await waitFor(() => expect(mockConfirm).toHaveBeenCalled());
    expect(chapterService.archiveChapter).not.toHaveBeenCalled();
  });

  it('REL-11: xem chương đã lưu trữ và khôi phục', async () => {
    archivedItems = [{ ...mockChapters[1], id: 'chap-9', chapterNumber: 9, status: 'Archived' }];
    vi.mocked(chapterService.restoreChapter).mockResolvedValue(undefined);
    renderView();
    fireEvent.click(await screen.findByRole('button', { name: 'Đã lưu trữ (1)' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Khôi phục chương 9' }));
    await waitFor(() => expect(chapterService.restoreChapter).toHaveBeenCalledWith('chap-9'));
  });

  it('Producer tải ảnh bìa từ máy từ menu chương', async () => {
    vi.mocked(seriesService.setCover).mockResolvedValue('/api/series/ser-1/cover?v=new');
    renderView();
    fireEvent.click(await screen.findByTestId('series-chapter-menu'));
    fireEvent.click(await screen.findByTestId('btn-change-cover'));
    const file = new File(['img'], 'bia.png', { type: 'image/png' });
    await userEvent.upload(await screen.findByTestId('series-cover-upload-input'), file);

    await waitFor(() => expect(seriesService.setCover).toHaveBeenCalledWith('ser-1', file));
    await waitFor(() =>
      expect(screen.queryByTestId('series-cover-upload-input')).not.toBeInTheDocument(),
    );
  });

  it('có link "Bảng việc" trong menu chương', async () => {
    renderView();

    await waitFor(() => {
      expect(screen.getByTestId('kpi-overdue')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('series-chapter-menu'));
    const workBoardLink = await screen.findByTestId('link-work-board');
    expect(workBoardLink).toBeInTheDocument();
    expect(workBoardLink).toHaveAttribute('href', '/workspaces/ws-1/series/ser-1/work');
    expect(workBoardLink).toHaveTextContent('Bảng việc');
    // Tên series nằm trên SeriesHeader của route (RDS-V01), màn tổng quan không lặp lại.
    expect(screen.queryByTestId('series-header-cover')).not.toBeInTheDocument();
    expect(
      within(screen.getByTestId('panel-series-chapters')).getByTestId('btn-create-chapter'),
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

    const tab = await screen.findByTestId('series-detail-tab-bible');
    await waitFor(() => expect(tab).toHaveTextContent('2'));
    expect(screen.queryByTestId('panel-series-bible')).not.toBeInTheDocument();
    fireEvent.click(tab);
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
      expect(screen.getByTestId('kpi-overdue')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId('series-detail-tab-bible'));
    expect(await screen.findByRole('link', { name: 'Mở Series Bible' })).toHaveAttribute(
      'href',
      '/workspaces/ws-1/series/ser-1/bible',
    );
    expect(screen.queryByTestId('bible-gate-block')).not.toBeInTheDocument();
  });

  it('danh sách chương tải lỗi: hiện lỗi và không hiện 0 hay "Chưa phát hành chương nào"', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockRejectedValue(
      new Error('Lỗi tải danh sách chương'),
    );

    renderView();

    await waitFor(() => {
      expect(screen.getByTestId('kpi-overdue')).toBeInTheDocument();
    });

    // Nút tạo chương bị tắt
    const createBtn = screen.getByTestId('btn-create-chapter');
    expect(createBtn).toBeDisabled();

    // KPI Chương đang làm hiển thị lỗi kèm nút thử lại, không hiện 0
    const inProgressKpi = screen.getByTestId('kpi-in-progress');
    expect(await screen.findByTestId('kpi-chapters-error')).toHaveTextContent('Thử lại');
    expect(inProgressKpi).toHaveTextContent('—');
    expect(inProgressKpi.textContent).not.toMatch(/\d/);

    // Producer v2: không có dữ liệu chương thì ẩn hẳn biểu đồ lượt đọc, không hiện "Chưa phát hành chương nào"
    expect(screen.queryByTestId('panel-chapter-reads')).not.toBeInTheDocument();
    expect(screen.queryByText('Chưa phát hành chương nào.')).not.toBeInTheDocument();

    // Bảng chương hiện lỗi, không có hàng nào
    const table = screen.getByTestId('panel-series-chapters');
    expect(table).toHaveTextContent('Thử lại');
    expect(within(table).queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByTestId('panel-phase-counts')).not.toBeInTheDocument();
  });

  it('tiến độ lỗi nhưng KPI và bảng vẫn hiện', async () => {
    vi.mocked(seriesService.getSeriesProgress).mockRejectedValue(new Error('Lỗi tải progress'));

    renderView();

    await waitFor(() => {
      expect(screen.getByTestId('kpi-overdue')).toBeInTheDocument();
    });

    // KPI Chương đang làm vẫn hiển thị số lượng (2 chương đang làm: chap-2 sản xuất, chap-3 hậu kỳ)
    const inProgressKpi = screen.getByTestId('kpi-in-progress');
    expect(inProgressKpi).not.toHaveTextContent('Thử lại');
    expect(inProgressKpi).toHaveTextContent('2');

    // KPI dựa trên tiến độ báo lỗi riêng, KPI khác vẫn đọc được
    expect(await screen.findByTestId('kpi-progress-error')).toHaveTextContent('Thử lại');
    expect(screen.getByTestId('kpi-overdue')).toHaveTextContent('—');
    expect(screen.getByTestId('kpi-waiting-review')).toHaveTextContent('—');

    // Số trang xong lấy từ readiness nên không phụ thuộc tiến độ series
    const row = await screen.findByTestId('overview-row-chap-2');
    await waitFor(() => expect(row).toHaveTextContent('Xong hết 1/24 trang'));
    expect(screen.getByTestId('overview-row-chap-3')).toBeInTheDocument();
  });

  it('thống kê duyệt lỗi: KPI yêu cầu sửa hiện lỗi và không hiện "Chưa có chương đang sản xuất"', async () => {
    vi.mocked(assignmentService.getSeriesReviewStats).mockRejectedValue(
      new Error('Lỗi tải thống kê duyệt'),
    );

    renderView();

    await waitFor(() => {
      expect(screen.getByTestId('kpi-overdue')).toBeInTheDocument();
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
      expect(screen.getByTestId('kpi-overdue')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('series-detail-tab-insights'));
    expect(await screen.findByTestId('panel-series-insights')).toHaveTextContent('Chưa có số liệu');
    expect(screen.queryByTestId('series-insights-reasons')).not.toBeInTheDocument();
    expect(screen.queryByText('Chưa có yêu cầu sửa.')).not.toBeInTheDocument();
  });

  it('bảng liệt kê mọi chương với arc, kịch bản, trang và trạng thái', async () => {
    renderView();

    expect(await screen.findByTestId('overview-row-chap-3')).toHaveTextContent('Đã bàn giao');
    const published = screen.getByTestId('overview-row-chap-1');
    expect(published).toHaveTextContent('Đã phát hành');
    expect(published).toHaveTextContent('Phát hành 05/01');
    await waitFor(() =>
      expect(screen.getByTestId('overview-row-chap-2')).toHaveTextContent('Phần 1'),
    );
    expect(screen.queryByTestId('panel-phase-counts')).not.toBeInTheDocument();
  });

  it('series đã phát hành hết hiển thị lượt đọc và mở doanh thu', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue([mockChapters[0]] as any);
    renderView();

    const reads = await screen.findByTestId('kpi-reads');
    await waitFor(() => expect(reads).toHaveTextContent('4.500'));
    fireEvent.click(reads);
    expect(mockNavigate).toHaveBeenCalledWith('/workspaces/ws-1/series/ser-1/revenue');
    expect(screen.queryByTestId('kpi-in-progress')).not.toBeInTheDocument();
  });

  it('chương hẹn giờ ở Nghiệm thu và ghi Hẹn phát hành', async () => {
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

    const row = await screen.findByTestId('overview-row-chap-4');
    expect(row).toHaveTextContent('Nghiệm thu');
    expect(row).toHaveTextContent(/Hẹn phát hành/);
  });

  it('chương Tiền kỳ hiện số mục Bible còn phải chốt', async () => {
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

    const row = await screen.findByTestId('overview-row-chap-5');
    await waitFor(() => expect(row).toHaveTextContent('Bible: còn 2 mục cần chốt'));
  });

  it('KPI quá hạn và sắp đến hạn mở trang đã lọc theo series', async () => {
    renderView();

    await waitFor(() => {
      expect(screen.getByTestId('kpi-overdue')).toBeInTheDocument();
    });

    expect(within(screen.getByTestId('overview-kpi-scope')).getAllByRole('button')).toHaveLength(4);
    expect(monetizationService.getReaderStats).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('kpi-in-progress'));
    expect(mockNavigate).toHaveBeenCalledWith('/workspaces/ws-1/series/ser-1/work');
    fireEvent.click(screen.getByTestId('kpi-overdue'));
    expect(mockNavigate).toHaveBeenCalledWith('/workspaces/ws-1/series/ser-1/work?flags=overdue');

    fireEvent.click(screen.getByTestId('kpi-due-soon'));
    expect(mockNavigate).toHaveBeenCalledWith('/workspaces/ws-1/schedule?series=ser-1');
  });

  it('hàng chương mở màn chương ở tab theo giai đoạn', async () => {
    renderView();

    expect(await screen.findByTestId('overview-open-chap-2')).toHaveAttribute(
      'href',
      '/workspaces/ws-1/series/ser-1/production?chapter=chap-2&tab=grid',
    );
    expect(screen.getByTestId('overview-open-chap-3')).toHaveAttribute(
      'href',
      '/workspaces/ws-1/series/ser-1/production?chapter=chap-3&tab=postproduction',
    );
    expect(screen.getByTestId('overview-open-chap-1')).toHaveAttribute(
      'href',
      '/workspaces/ws-1/series/ser-1/production?chapter=chap-1',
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
      bySeries: [],
      byUser: [],
      byTool: [],
    });

    vi.mocked(seriesService.getSeriesById).mockResolvedValueOnce({
      ...mockSeries,
      aiImageLevel: 'DraftPerStep',
    } as any);
    const view = renderView();
    fireEvent.click(await screen.findByTestId('series-detail-tab-ai-image'));
    expect(await screen.findByTestId('ai-image-usage-panel-series')).toBeInTheDocument();
    expect(usageSpy).toHaveBeenCalledWith('ser-1', { from: undefined, to: undefined });

    view.unmount();
    queryClient.clear();
    usageSpy.mockClear();
    vi.mocked(seriesService.getSeriesById).mockResolvedValueOnce({
      ...mockSeries,
      aiImageLevel: 'Off',
    } as any);
    renderView('?detail=ai-image');
    expect(await screen.findByTestId('series-detail-tab-progress')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.queryByTestId('series-detail-tab-ai-image')).not.toBeInTheDocument();
    expect(usageSpy).not.toHaveBeenCalled();
  });
});
