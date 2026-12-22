import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation, type Location } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { seriesService } from '@/services/series.service';
import { assignmentService } from '@/services/assignment.service';
import { pipelineService } from '@/services/pipeline.service';
import { pageService } from '@/services/page.service';
import { panelService } from '@/services/panel.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { pageCommentService } from '@/services/pageComment.service';
import { ChapterProductionView } from './ChapterProductionView';
import { I18nProvider } from '@/lib/i18n';

// Mock services
vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getChaptersBySeries: vi.fn(),
    createChapter: vi.fn(),
    getScriptWorkingCopy: vi.fn(),
  },
}));

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesProgress: vi.fn(),
    getSeriesById: vi.fn(),
  },
}));

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    getSeriesReviewStats: vi.fn(),
    getTaskGrid: vi.fn(),
    generateTaskGrid: vi.fn(),
    getChangeRequests: vi.fn(),
    fetchChangeRequests: vi.fn(),
  },
}));

vi.mock('@/services/pipeline.service', () => ({
  pipelineService: {
    getPipelineStages: vi.fn(),
    fetchPipelineStages: vi.fn(),
  },
}));

vi.mock('@/services/page.service', () => ({
  pageService: {
    getPagesByChapter: vi.fn(),
    fetchPagesByChapter: vi.fn(),
  },
}));

vi.mock('@/services/panel.service', () => ({
  panelService: {
    getPanelsByPage: vi.fn(),
  },
}));

vi.mock('@/services/chapter-edition.service', () => ({
  chapterEditionService: {
    getPageArtUrl: vi.fn(),
    fetchPageArtBlob: vi.fn(),
  },
}));

vi.mock('@/services/pageComment.service', () => ({
  pageCommentService: {
    listBySeries: vi.fn(),
    create: vi.fn(),
  },
}));

vi.mock('@/shared/features/provenance/ChapterProvenanceModal', () => ({
  ChapterProvenanceModal: () => <div data-testid='mock-provenance-modal'>Provenance Modal</div>,
}));

vi.mock('@/shared/features/task-board/TaskBoard', () => ({
  TaskBoard: ({
    lockedChapter,
    headerActions,
  }: {
    lockedChapter?: { id: string };
    headerActions?: React.ReactNode;
  }) => (
    <div data-testid='mock-task-board' data-chapter={lockedChapter?.id}>
      {headerActions}
    </div>
  ),
}));

vi.mock('./chapter-production/GridTab', () => ({
  GridTab: () => <div data-testid='mock-task-grid'>Grid tab</div>,
}));

vi.mock('./chapter-production/ChapterHistoryDrawer', () => ({
  ChapterHistoryDrawer: ({ isOpen, onClose, onOpenFullProvenance, initialPageNumber }: any) =>
    isOpen ? (
      <div data-testid='mock-history-drawer' data-page={initialPageNumber ?? ''}>
        <span>History Drawer {initialPageNumber ? `Trang ${initialPageNumber}` : 'Cả chương'}</span>
        <button onClick={onOpenFullProvenance}>Truy vết đầy đủ</button>
        <button onClick={onClose}>Đóng lịch sử</button>
      </div>
    ) : null,
}));

vi.mock('@/shared/features/language-edition/ChapterLanguageEditions', () => ({
  ChapterLanguageEditions: () => <div data-testid='mock-language-editions'>Language Editions</div>,
}));

describe('ChapterProductionView (§3.11.1 & prod-02)', () => {
  const mockChapters: ChapterDto[] = [
    {
      id: 'chap-13',
      seriesId: 'ser-1',
      chapterNumber: 13,
      title: 'Hồi kết mở đầu',
      status: 'PreProduction',
      versionVector: 1,
      createdAt: '2026-11-20T00:00:00Z',
      pagesCount: 18,
      targetReleaseDate: '2026-12-25',
    },
    {
      id: 'chap-12',
      seriesId: 'ser-1',
      chapterNumber: 12,
      title: 'Trận chiến thành phố ngầm',
      status: 'InProduction',
      versionVector: 2,
      createdAt: '2026-11-10T00:00:00Z',
      pagesCount: 24,
      targetReleaseDate: '2026-12-15',
    },
    {
      id: 'chap-11',
      seriesId: 'ser-1',
      chapterNumber: 11,
      title: 'Bí mật lộ tẩy',
      status: 'ChapterApproved',
      versionVector: 3,
      createdAt: '2026-10-25T00:00:00Z',
      pagesCount: 22,
      targetReleaseDate: '2026-12-01',
    },
    {
      id: 'chap-10',
      seriesId: 'ser-1',
      chapterNumber: 10,
      title: 'Khởi đầu mới',
      status: 'HandedOffAndPublished',
      versionVector: 4,
      createdAt: '2026-10-01T00:00:00Z',
      pagesCount: 20,
      publishedAt: '2026-11-01',
      targetReleaseDate: '2026-11-01',
    },
  ];

  const mockPagesChap12 = Array.from({ length: 24 }, (_, i) => ({
    id: `page-${i + 1}`,
    chapterId: 'chap-12',
    pageNumber: i + 1,
    widthPx: 300,
    heightPx: 420,
  }));

  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(seriesService.getSeriesById).mockResolvedValue({
      id: 'ser-1',
      title: 'Cyberpunk Red',
      originalLanguage: 'vi',
      releaseLanguages: ['vi', 'en'],
    } as any);

    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: mockChapters,
      totalCount: mockChapters.length,
    } as any);

    vi.mocked(chapterService.getScriptWorkingCopy).mockResolvedValue({
      contentHash: 'hash-1',
      lineCount: 0,
      rows: [],
    } as any);

    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue({
      seriesId: 'ser-1',
      generatedAt: '2026-11-29T00:00:00Z',
      chapters: [
        {
          chapterId: 'chap-12',
          chapterNumber: 12,
          title: 'Trận chiến thành phố ngầm',
          status: 'InProduction',
          targetReleaseDate: '2026-12-15',
          pageCount: 24,
          panelCount: 96,
          percentComplete: 62,
          stages: [],
          assignmentsByStatus: {},
          overdueAssignments: 0,
        },
      ],
      workload: [],
      overdue: [],
      burndown: [],
    } as any);

    vi.mocked(assignmentService.getSeriesReviewStats).mockResolvedValue({
      seriesId: 'ser-1',
      generatedAt: '2026-11-29T00:00:00Z',
      chapters: [],
      decisions: [],
    } as any);

    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'chap-12',
      stages: [],
      pages: [],
      tasks: [],
      lots: [],
    });

    vi.mocked(assignmentService.fetchChangeRequests).mockResolvedValue([]);
    vi.mocked(assignmentService.getChangeRequests).mockResolvedValue([]);

    vi.mocked(pipelineService.getPipelineStages).mockResolvedValue([
      {
        id: 'stg-1',
        name: 'Phác thảo',
        slug: 'sketch',
        stageOrder: 1,
        isApprovalGate: false,
        isInitial: true,
        isTerminal: false,
      },
      {
        id: 'stg-2',
        name: 'Đi nét',
        slug: 'ink',
        stageOrder: 2,
        isApprovalGate: false,
        isInitial: false,
        isTerminal: false,
      },
      {
        id: 'stg-3',
        name: 'Tô màu',
        slug: 'color',
        stageOrder: 3,
        isApprovalGate: false,
        isInitial: false,
        isTerminal: false,
      },
      {
        id: 'stg-4',
        name: 'Chữ',
        slug: 'letter',
        stageOrder: 4,
        isApprovalGate: false,
        isInitial: false,
        isTerminal: true,
      },
    ]);
    vi.mocked(pipelineService.fetchPipelineStages).mockResolvedValue([]);

    vi.mocked(pageService.getPagesByChapter).mockResolvedValue(mockPagesChap12 as any);
    vi.mocked(pageService.fetchPagesByChapter).mockResolvedValue(mockPagesChap12 as any);
    vi.mocked(panelService.getPanelsByPage).mockResolvedValue([]);
    vi.mocked(chapterEditionService.getPageArtUrl).mockResolvedValue('https://example.com/art.png');
    vi.mocked(chapterEditionService.fetchPageArtBlob).mockResolvedValue(
      new Blob(['mock-art'], { type: 'image/png' }),
    );
    vi.mocked(pageCommentService.listBySeries).mockResolvedValue([]);
  });

  let currentLocation: Location;
  const LocationTracker = () => {
    currentLocation = useLocation();
    return null;
  };

  const renderComponent = (initialRoute = '/workspaces/ws-1/series/ser-1/production') => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    return render(
      <QueryClientProvider client={queryClient}>
        <I18nProvider>
          <MemoryRouter initialEntries={[initialRoute]}>
            <LocationTracker />
            <Routes>
              <Route
                path='/workspaces/:workspaceId/series/:seriesId/production'
                element={<ChapterProductionView />}
              />
            </Routes>
          </MemoryRouter>
        </I18nProvider>
      </QueryClientProvider>,
    );
  };

  it('hiển thị trạng thái rỗng khi series chưa có chương nào', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValueOnce({
      items: [],
      totalCount: 0,
    } as any);

    renderComponent();

    expect(await screen.findByText('Series chưa có chương nào.')).toBeInTheDocument();
    expect(screen.getAllByText('Chương mới').length).toBeGreaterThanOrEqual(1);
  });

  it('render hàng thẻ chương, cả 5 tab luôn hiện và bước công đoạn của khung chương', async () => {
    renderComponent();

    // 1. Cột chương: chương chưa phát hành (Ch.13, Ch.12, Ch.11) và nhóm Đã phát hành (Ch.10)
    const ch13 = await screen.findByTestId('chapter-rail-chap-13');
    expect(ch13).toHaveTextContent('Ch.13Hồi kết mở đầu');
    expect(screen.getByTestId('chapter-rail-chap-12')).toHaveTextContent(
      'Trận chiến thành phố ngầm',
    );
    expect(screen.getByTestId('chapter-rail-chap-12')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('chapter-rail-chap-11')).toHaveTextContent('Bí mật lộ tẩy');
    expect(screen.getByTestId('chapter-rail-chap-10')).toBeInTheDocument();
    expect(
      within(screen.getByTestId('chapter-rail')).getByText('Đã phát hành'),
    ).toBeInTheDocument();

    // 2. Cả 5 tab luôn có mặt trong SegTabs; tab Pipeline và Đa ngôn ngữ đã gộp vào Phân công
    expect(screen.getByRole('tab', { name: 'Tiền sản xuất' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Kịch bản' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Pipeline' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Phân công' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Đọc chương' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Bàn giao' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Bản dịch' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Đa ngôn ngữ' })).not.toBeInTheDocument();

    // 3. Mặc định chọn chương Sản xuất (Ch.12) và tab mặc định theo giai đoạn (Phân công)
    const gridTab = screen.getByRole('tab', { name: 'Phân công' });
    expect(gridTab).toHaveAttribute('aria-selected', 'true');

    // 4. Bước công đoạn dùng chung với ba vai sáng tác: lưới chưa có công đoạn thì lấy pipeline,
    // bỏ công đoạn cuối (Chữ).
    const stepper = await screen.findByLabelText('Công đoạn của chương');
    expect(within(stepper).getByText('Phác thảo')).toBeInTheDocument();
    expect(within(stepper).getByText('Đi nét')).toBeInTheDocument();
    expect(within(stepper).getByText('Tô màu')).toBeInTheDocument();
    expect(within(stepper).queryByText('Chữ')).not.toBeInTheDocument();
  });

  it('link cũ tab=pipeline mở tab Phân công', async () => {
    renderComponent('/workspaces/ws-1/series/ser-1/production?chapter=chap-12&tab=pipeline');

    expect(await screen.findByTestId('mock-task-board')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Phân công' })).toHaveAttribute('aria-selected', 'true');
  });

  it('tab Phân công ở chương Ch.12 (Sản xuất) chỉ hiển thị bảng việc của chương và không có nút mở lưới ô việc', async () => {
    renderComponent('/workspaces/ws-1/series/ser-1/production?chapter=chap-12&tab=grid');

    expect(await screen.findByTestId('mock-task-board')).toHaveAttribute('data-chapter', 'chap-12');
    expect(screen.queryByTestId('mock-task-grid')).not.toBeInTheDocument();
    expect(screen.queryByTestId('open-task-grid')).not.toBeInTheDocument();
  });

  const emptyGrid = {
    chapterId: 'chap-12',
    stages: [],
    pages: [{ id: 'page-1', pageNumber: 1 }],
    tasks: [],
    lots: [],
  } as any;
  const filledGrid = { ...emptyGrid, tasks: [{ id: 't-1', status: 'Unassigned' }] } as any;

  it('chương đang sản xuất chưa có lưới: Producer tạo lưới, xong thì tải lại và ẩn nhắc', async () => {
    vi.mocked(assignmentService.getTaskGrid)
      .mockResolvedValueOnce(emptyGrid)
      .mockResolvedValue(filledGrid);
    vi.mocked(assignmentService.generateTaskGrid).mockResolvedValue({
      created: 1,
      cancelled: 0,
      total: 1,
    });
    renderComponent('/workspaces/ws-1/series/ser-1/production?chapter=chap-12&tab=grid');

    fireEvent.click(await screen.findByTestId('generate-task-grid'));

    await waitFor(() => expect(screen.queryByTestId('missing-task-grid')).not.toBeInTheDocument());
    expect(assignmentService.generateTaskGrid).toHaveBeenCalledOnce();
    expect(assignmentService.generateTaskGrid).toHaveBeenCalledWith('chap-12');
  });

  it('tạo lưới lỗi thì hiện lý do và vẫn bấm lại được', async () => {
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue(emptyGrid);
    vi.mocked(assignmentService.generateTaskGrid).mockRejectedValue(
      new Error('Series chưa có công đoạn nào đang bật.'),
    );
    renderComponent('/workspaces/ws-1/series/ser-1/production?chapter=chap-12&tab=grid');

    fireEvent.click(await screen.findByTestId('generate-task-grid'));

    expect(await screen.findByText('Series chưa có công đoạn nào đang bật.')).toBeInTheDocument();
    expect(screen.getByTestId('generate-task-grid')).toBeEnabled();
  });

  it('chương đã có lưới hoặc còn tiền sản xuất thì không có nút tạo lưới', async () => {
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue(filledGrid);
    const { unmount } = renderComponent(
      '/workspaces/ws-1/series/ser-1/production?chapter=chap-12&tab=grid',
    );
    await screen.findByTestId('mock-task-board');
    await waitFor(() => expect(assignmentService.getTaskGrid).toHaveBeenCalled());
    expect(screen.queryByTestId('generate-task-grid')).not.toBeInTheDocument();
    unmount();

    renderComponent('/workspaces/ws-1/series/ser-1/production?chapter=chap-13&tab=grid');
    await screen.findByTestId('mock-task-grid');
    expect(screen.queryByTestId('generate-task-grid')).not.toBeInTheDocument();
  });

  it('nút "Lịch sử" mở drawer cả chương, và "Truy vết đầy đủ" mở modal Provenance', async () => {
    renderComponent('/workspaces/ws-1/series/ser-1/production?chapter=chap-12&tab=pipeline');

    const historyBtn = await screen.findByRole('button', { name: /Lịch sử/i });
    fireEvent.click(historyBtn);

    const drawer = await screen.findByTestId('mock-history-drawer');
    expect(drawer).toBeInTheDocument();
    expect(screen.getByText('History Drawer Cả chương')).toBeInTheDocument();

    const fullBtn = screen.getByRole('button', { name: /Truy vết đầy đủ/i });
    fireEvent.click(fullBtn);

    expect(await screen.findByTestId('mock-provenance-modal')).toBeInTheDocument();
  });

  it('xử lý page ngoài phạm vi: ReadTab thật đưa về trang hợp lệ 24', async () => {
    renderComponent('/workspaces/ws-1/series/ser-1/production?chapter=chap-12&tab=read&page=999');

    expect(await screen.findByText('Trang 24')).toBeInTheDocument();
  });

  it('xử lý page <= 0: đưa về trang 1', async () => {
    renderComponent('/workspaces/ws-1/series/ser-1/production?chapter=chap-12&tab=read&page=-5');

    expect(await screen.findByText('Trang 1')).toBeInTheDocument();
  });

  it('mở URL có page=5 khi dữ liệu tải chậm thì giữ đúng trang 5 không bị đưa về trang 1', async () => {
    let resolvePages: (data: any) => void;
    vi.mocked(pageService.fetchPagesByChapter).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePages = resolve;
        }),
    );

    renderComponent('/workspaces/ws-1/series/ser-1/production?chapter=chap-12&tab=read&page=5');

    // Chờ component mount
    await waitFor(() => {
      expect(screen.getAllByText(/Trận chiến thành phố ngầm/i).length).toBeGreaterThanOrEqual(1);
    });

    // Dữ liệu trang về
    resolvePages!(mockPagesChap12);

    expect(await screen.findByText('Trang 5')).toBeInTheDocument();
  });

  it('hiển thị chương đang chọn trong ChapterFrame cùng tiêu đề và nút ẩn/hiện cột chương', async () => {
    renderComponent('/workspaces/ws-1/series/ser-1/production?chapter=chap-12&tab=grid');

    const frame = await screen.findByTestId('chapter-frame');
    expect(within(frame).getByTestId('chapter-frame-title')).toHaveTextContent(
      /12.*Trận chiến thành phố ngầm/,
    );
    expect(within(frame).getByTestId('chapter-rail-toggle')).toBeInTheDocument();
  });

  it('nút lịch sử trên ChapterFrame mở và đóng được drawer lịch sử của Producer', async () => {
    renderComponent('/workspaces/ws-1/series/ser-1/production?chapter=chap-12&tab=pipeline');

    fireEvent.click(await screen.findByTestId('chapter-frame-history'));

    const drawer = await screen.findByTestId('mock-history-drawer');
    expect(drawer).toBeInTheDocument();
    expect(screen.getByText('History Drawer Cả chương')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Đóng lịch sử' }));
    expect(screen.queryByTestId('mock-history-drawer')).not.toBeInTheDocument();
  });

  it('giữ nguyên tham số URL tab=read và page=2 khi render trong ChapterFrame', async () => {
    renderComponent('/workspaces/ws-1/series/ser-1/production?chapter=chap-12&tab=read&page=2');

    expect(await screen.findByText('Trang 2')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Đọc chương' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    const params = new URLSearchParams(currentLocation.search);
    expect(params.get('tab')).toBe('read');
    expect(params.get('page')).toBe('2');
  });
});
