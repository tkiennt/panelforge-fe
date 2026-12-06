import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, type Location } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EditorChapterProductionView } from './EditorChapterProductionView';
import { EditorBreadcrumb } from '@/app/editorBreadcrumb';
import { chapterService } from '@/services/chapter.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { panelService } from '@/services/panel.service';
import { seriesService } from '@/services/series.service';
import { assignmentService } from '@/services/assignment.service';
import { pipelineService } from '@/services/pipeline.service';
import { pageService } from '@/services/page.service';
import { artworkService } from '@/services/artwork.service';
import { aiAgentsService } from '@/services/aiAgents.service';
import { authService } from '@/services/auth.service';
import * as editorQueueHook from '@/roles/editor/hooks/useEditorQueue';
import { I18nProvider } from '@/lib/i18n';
import type { TaskGridDto } from '@/types';

vi.mock('@/services/auth.service', () => ({
  authService: {
    getMe: vi.fn().mockResolvedValue({
      id: 'user-editor',
      name: 'Editor User',
      email: 'editor@example.com',
      role: 'Editor',
    }),
  },
}));

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getChaptersBySeries: vi.fn(),
    getScriptWorkingCopy: vi.fn(),
  },
}));

vi.mock('@/services/chapter-edition.service', () => ({
  chapterEditionService: {
    fetchPageArtBlob: vi.fn(),
    getPageArtUrl: vi.fn(),
  },
}));

vi.mock('@/services/panel.service', () => ({
  panelService: {
    getPanelsByPage: vi.fn(),
    getPanelById: vi.fn(),
  },
}));

vi.mock('@/services/page.service', () => ({
  pageService: {
    getPagesByChapter: vi.fn(),
    fetchPagesByChapter: vi.fn(),
    getPageById: vi.fn(),
  },
}));

vi.mock('@/services/artwork.service', () => ({
  artworkService: {
    fetchPageArtUrl: vi.fn(),
    getArtworks: vi.fn(),
    getArtworkAccessLink: vi.fn(),
  },
  resolveArtworkUrl: (url: string) => url,
}));

vi.mock('@/services/series.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/series.service')>();
  return {
    ...actual,
    seriesService: {
      getSeriesById: vi.fn(),
      getSeriesProgress: vi.fn(),
    },
  };
});

vi.mock('@/services/pageComment.service', () => ({
  pageCommentService: {
    listBySeries: vi.fn().mockResolvedValue([]),
    create: vi.fn(),
    resolve: vi.fn(),
  },
}));

vi.mock('@/services/workspace.service', () => ({
  workspaceService: {
    getMembers: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('@/services/previewLink.service', () => ({
  previewLinkService: {
    getPreviewFeedback: vi.fn().mockResolvedValue([]),
    createPreviewLink: vi.fn(),
  },
}));

vi.mock('@/services/pipeline.service', () => ({
  pipelineService: {
    getSeriesPipeline: vi.fn(),
  },
}));

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    getTaskGrid: vi.fn(),
    getChangeRequests: vi.fn(),
    fetchChangeRequests: vi.fn(),
    openStageTaskReview: vi.fn().mockResolvedValue({}),
    releaseStageTaskReview: vi.fn().mockResolvedValue({}),
    getStageTaskSubmissions: vi.fn().mockResolvedValue([]),
    getTaskGridReviewQueue: vi.fn().mockResolvedValue([]),
    approveStageTask: vi.fn().mockResolvedValue({}),
    approveStageTasks: vi.fn().mockResolvedValue({}),
    requestStageTaskChanges: vi.fn().mockResolvedValue({}),
  },
}));

vi.mock('@/services/aiAgents.service', () => ({
  aiAgentsService: {
    getProvenanceReport: vi.fn(),
  },
}));

vi.mock('@/shared/features/task-board/TaskBoard', () => ({
  TaskBoard: (props: {
    viewerRole?: string;
    lockedChapter?: { id: string };
    headerActions?: React.ReactNode;
    columnActions?: Record<string, React.ReactNode>;
  }) => (
    <div
      data-testid='mock-task-board'
      data-role={props.viewerRole}
      data-chapter={props.lockedChapter?.id}
      data-has-actions={String(Boolean(props.headerActions || props.columnActions))}
    />
  ),
}));

vi.mock('@/roles/editor/hooks/useEditorQueue', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/roles/editor/hooks/useEditorQueue')>()),
  useEditorQueue: vi.fn(),
}));

describe('EditorChapterProductionView', () => {
  let queryClient: QueryClient;

  const mockChapters = [
    {
      id: 'ch-1',
      seriesId: 'ser-1',
      chapterNumber: 1,
      title: 'Khởi đầu',
      status: 'Draft',
      pagesCount: 20,
      targetReleaseDate: '2026-12-01',
      versionVector: 1,
      createdAt: '2026-11-01',
      scenesCount: 3,
    },
    {
      id: 'ch-2',
      seriesId: 'ser-1',
      chapterNumber: 2,
      title: 'Cơn bão',
      status: 'InProduction',
      pagesCount: 2,
      targetReleaseDate: '2026-12-15',
      versionVector: 1,
      createdAt: '2026-11-05',
      scenesCount: 4,
    },
    {
      id: 'ch-3',
      seriesId: 'ser-1',
      chapterNumber: 3,
      title: 'Đã xuất bản',
      status: 'Published',
      pagesCount: 22,
      publishedAt: '2026-11-20',
      targetReleaseDate: '2026-11-20',
      versionVector: 1,
      createdAt: '2026-10-01',
      scenesCount: 5,
    },
  ];

  const mockPages = [
    { id: 'p-1', chapterId: 'ch-2', pageNumber: 1 },
    { id: 'p-2', chapterId: 'ch-2', pageNumber: 2 },
  ];

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0 },
      },
    });

    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: mockChapters,
      pageIndex: 1,
      pageSize: 20,
      totalCount: 3,
      totalPages: 1,
    } as any);

    vi.mocked(seriesService.getSeriesById).mockResolvedValue({
      id: 'ser-1',
      title: 'Kiếm Sĩ Gió',
    } as any);

    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue({
      seriesId: 'ser-1',
      chapters: [
        { chapterId: 'ch-1', percentComplete: 20 },
        { chapterId: 'ch-2', percentComplete: 50 },
        { chapterId: 'ch-3', percentComplete: 100 },
      ],
    } as any);

    vi.mocked(pipelineService.getSeriesPipeline).mockResolvedValue({
      seriesId: 'ser-1',
      stages: [
        {
          id: 'stage-pencil',
          name: 'Phác thảo',
          stageOrder: 1,
          isApprovalGate: true,
          isEnabled: true,
        },
        { id: 'stage-ink', name: 'Đi nét', stageOrder: 2, isApprovalGate: false, isEnabled: true },
      ],
    } as any);

    vi.mocked(pageService.fetchPagesByChapter).mockResolvedValue(mockPages as any);

    vi.mocked(assignmentService.getStageTaskSubmissions).mockResolvedValue([
      {
        id: 'sub-1',
        stageTaskId: 'task-1',
        status: 'Pending',
        attemptNumber: 1,
      } as any,
      {
        id: 'sub-2',
        stageTaskId: 'task-2',
        status: 'Pending',
        attemptNumber: 1,
      } as any,
    ]);

    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'ch-2',
      pages: mockPages,
      stages: [
        {
          id: 'stage-pencil',
          name: 'Phác thảo',
          stageOrder: 1,
          isApprovalGate: true,
          isEnabled: true,
        },
      ],
      tasks: [
        { id: 'task-1', pageId: 'p-1', pipelineStageId: 'stage-pencil', status: 'Approved' },
        {
          id: 'task-2',
          pageId: 'p-2',
          flaggedPanelIds: ['panel-on-p2'],
          pipelineStageId: 'stage-pencil',
          status: 'Submitted',
        },
      ],
      lots: [],
    } as any);

    vi.mocked(assignmentService.fetchChangeRequests).mockResolvedValue([
      {
        id: 'cr-1',
        chapterId: 'ch-2',
        pageId: 'p-1',
        description: 'Phiếu sửa trang 1 đặc biệt',
        status: 'Open',
        createdAt: '2026-11-20',
      } as any,
      {
        id: 'cr-2',
        chapterId: 'ch-2',
        panelId: 'panel-on-p2',
        panelNumber: 2,
        description: 'Phiếu sửa gắn khung trang 2',
        status: 'Open',
        createdAt: '2026-11-20',
      } as any,
    ]);

    vi.mocked(panelService.getPanelsByPage).mockResolvedValue([
      { id: 'panel-on-p2', pageId: 'p-2', panelNumber: 2 } as any,
    ]);

    vi.mocked(chapterEditionService.fetchPageArtBlob).mockResolvedValue(
      new Blob(['fake-edition-art-bytes']),
    );

    vi.mocked(artworkService.fetchPageArtUrl).mockImplementation(async (_cid, pageId) => {
      if (pageId === 'p-1') return 'https://cdn.example.com/ch2-page1.jpg';
      if (pageId === 'p-2') return 'https://cdn.example.com/ch2-page2.jpg';
      return null;
    });

    vi.mocked(chapterService.getScriptWorkingCopy).mockResolvedValue({
      contentHash: 'hash-abc',
      lineCount: 2,
      rows: [
        {
          key: 'r1',
          page: 1,
          panel: 1,
          type: 'Dialogue',
          label: 'Nhân vật A',
          text: 'Lời thoại kịch bản trang 1',
        },
        {
          key: 'r2',
          page: 2,
          panel: 2,
          type: 'Dialogue',
          label: 'Nhân vật B',
          text: 'Lời thoại kịch bản trang 2',
        },
      ],
    });

    // Cấu trúc Provenance report đúng backend: timeline + nodes
    vi.mocked(aiAgentsService.getProvenanceReport).mockResolvedValue({
      chapterId: 'ch-2',
      generatedAtUtc: '2026-11-21T10:00:00Z',
      stats: {} as any,
      timeline: [
        {
          timestamp: '2026-11-20T10:00:00Z',
          eventType: 'WorkSubmitted',
          summary: 'Họa sĩ A (Artist): Nộp lần 1 — việc: chờ duyệt',
          entityId: 'rev-sub-1',
        },
        {
          timestamp: '2026-11-20T11:00:00Z',
          eventType: 'ReviewDecided',
          summary: 'BTV B (Editor): Nộp lần 1 — đã duyệt',
          entityId: 'rev-dec-1',
        },
        {
          timestamp: '2026-11-20T12:00:00Z',
          eventType: 'ReviewDecided',
          summary: 'BTV B (Editor): Nộp lần 2 — trả về — "Sửa lại mắt"',
          entityId: 'rev-dec-2',
        },
        {
          timestamp: '2026-11-20T13:00:00Z',
          eventType: 'StepCompleted',
          summary: 'Agent Continuity (Gemini 2.5, prompt v1) — Hoàn thành',
          entityId: 'step-1',
        },
        {
          timestamp: '2026-11-20T14:00:00Z',
          eventType: 'SnapshotCreated',
          summary: 'Producer C duyệt chương, tạo bản #1',
          entityId: 'snap-1',
        },
      ],
      nodes: [
        {
          id: 'rev-sub-1',
          nodeType: 'Revision',
          timestamp: '2026-11-20T10:00:00Z',
          summary: 'v1 [Review] Nộp lần 1',
          details: {
            kind: 'Review',
            role: 'Artist',
            createdBy: 'Họa sĩ A',
            production: { status: 'UnderReview', role: 'Artist' },
          },
        },
        {
          id: 'rev-dec-1',
          nodeType: 'Revision',
          timestamp: '2026-11-20T11:00:00Z',
          summary: 'v1 [Review] Duyệt',
          details: {
            kind: 'Review',
            role: 'Editor',
            createdBy: 'BTV B',
            production: { status: 'Approved', role: 'Editor' },
          },
        },
        {
          id: 'rev-dec-2',
          nodeType: 'Revision',
          timestamp: '2026-11-20T12:00:00Z',
          summary: 'v2 [Review] Trả về',
          details: {
            kind: 'Review',
            role: 'Editor',
            createdBy: 'BTV B',
            production: { status: 'Rejected', role: 'Editor' },
          },
        },
        {
          id: 'step-1',
          nodeType: 'Step',
          timestamp: '2026-11-20T13:00:00Z',
          summary: 'Step Continuity',
          details: { agent: 'Continuity' },
        },
        {
          id: 'snap-1',
          nodeType: 'Snapshot',
          timestamp: '2026-11-20T14:00:00Z',
          summary: 'Bản duyệt #1',
          details: { approvedBy: 'Producer C', snapshotNumber: 1 },
        },
      ],
      edges: [],
    } as any);

    vi.mocked(editorQueueHook.useEditorQueue).mockReturnValue({
      countsByChapter: { 'ch-2': 1 },
      queue: [
        {
          id: 'q-1',
          chapterId: 'ch-2',
          title: 'Bài nộp phác thảo',
          kind: 'Pencil',
          target: { taskId: 'task-2' },
        } as any,
      ],
      waitingOnOthers: [],
      countsByKind: {} as any,
      countsBySeries: {},
      queueCountsBySeries: [],
      queueCountsByChapter: [],
      openChangeRequests: 0,
      resubmittedCount: 0,
      disputedCount: null,
      avgReviewHours: null,
      avgReviewHoursPrevWeek: null,
      processedByDay: [],
      errors: {},
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });
  });

  let currentLocation: Location;
  const LocationTracker = () => {
    const loc = useLocation();
    currentLocation = loc;
    return null;
  };

  const renderView = (
    initialUrl = '/workspaces/ws-1/series/ser-1/production',
    props?: Partial<React.ComponentProps<typeof EditorChapterProductionView>>,
  ) => {
    return render(
      <QueryClientProvider client={queryClient}>
        <I18nProvider>
          <MemoryRouter initialEntries={[initialUrl]}>
            <LocationTracker />
            <Routes>
              <Route
                path='/workspaces/:workspaceId/series/:seriesId/production'
                element={<EditorChapterProductionView workspaceRole='Editor' {...props} />}
              />
            </Routes>
          </MemoryRouter>
        </I18nProvider>
      </QueryClientProvider>,
    );
  };

  it('ảnh trang, kịch bản và phiếu sửa hiển thị đúng với trang đang chọn; đổi trang thì nội dung đổi', async () => {
    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');

    await screen.findByText('Sản xuất chương');

    // 1. Kiểm tra Trang 1
    const img1 = await screen.findByRole('img', { name: 'Bản vẽ trang 1' });
    expect(img1).toHaveAttribute('src', 'https://cdn.example.com/ch2-page1.jpg');

    expect(screen.getByText('Lời thoại kịch bản trang 1')).toBeInTheDocument();
    expect(screen.getByText('Phiếu sửa trang 1 đặc biệt')).toBeInTheDocument();

    // 2. Chuyển sang Trang 2
    const nextBtn = screen.getByRole('button', { name: /^Trang sau$/i });
    fireEvent.click(nextBtn);

    // Kiểm tra Trang 2
    const img2 = await screen.findByRole('img', { name: 'Bản vẽ trang 2' });
    expect(img2).toHaveAttribute('src', 'https://cdn.example.com/ch2-page2.jpg');

    expect(screen.getByText('Lời thoại kịch bản trang 2')).toBeInTheDocument();
    expect(screen.getByText('Phiếu sửa gắn khung trang 2')).toBeInTheDocument();
  });

  it('lịch sử chương nạp đúng cấu trúc timeline + Revision node: kiểm tra Nộp, Duyệt, Yêu cầu sửa, AI, Giai đoạn', async () => {
    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');

    await screen.findByText('Sản xuất chương');

    const historyBtn = screen.getByRole('button', { name: 'Lịch sử' });
    fireEvent.click(historyBtn);

    // Cả 5 sự kiện xuất hiện
    expect(await screen.findByText(/Họa sĩ A \(Artist\): Nộp lần 1/)).toBeInTheDocument();
    expect(screen.getByText(/BTV B \(Editor\): Nộp lần 1 — đã duyệt/)).toBeInTheDocument();
    expect(screen.getByText(/BTV B \(Editor\): Nộp lần 2 — trả về/)).toBeInTheDocument();
    expect(screen.getByText(/Agent Continuity/)).toBeInTheDocument();
    expect(screen.getByText(/Producer C duyệt chương, tạo bản #1/)).toBeInTheDocument();

    // Lọc theo "Nộp"
    const submitChip = screen.getByRole('button', { name: 'Nộp' });
    fireEvent.click(submitChip);
    expect(screen.getByText(/Họa sĩ A \(Artist\): Nộp lần 1/)).toBeInTheDocument();
    expect(screen.queryByText(/BTV B \(Editor\): Nộp lần 1 — đã duyệt/)).not.toBeInTheDocument();

    // Lọc theo "Duyệt"
    const approveChip = screen.getByRole('button', { name: 'Duyệt' });
    fireEvent.click(approveChip);
    expect(screen.getByText(/BTV B \(Editor\): Nộp lần 1 — đã duyệt/)).toBeInTheDocument();
    expect(screen.queryByText(/Họa sĩ A \(Artist\): Nộp lần 1/)).not.toBeInTheDocument();

    // Lọc theo "Yêu cầu sửa"
    const crChip = screen.getByRole('button', { name: 'Yêu cầu sửa' });
    fireEvent.click(crChip);
    expect(screen.getByText(/BTV B \(Editor\): Nộp lần 2 — trả về/)).toBeInTheDocument();
    expect(screen.queryByText(/BTV B \(Editor\): Nộp lần 1 — đã duyệt/)).not.toBeInTheDocument();

    // Lọc theo "AI"
    const aiChip = screen.getByRole('button', { name: 'AI' });
    fireEvent.click(aiChip);
    expect(screen.getByText(/Agent Continuity/)).toBeInTheDocument();
    expect(screen.queryByText(/Producer C duyệt chương/)).not.toBeInTheDocument();

    // Lọc theo "Giai đoạn"
    const phaseChip = screen.getByRole('button', { name: 'Giai đoạn' });
    fireEvent.click(phaseChip);
    expect(screen.getByText(/Producer C duyệt chương, tạo bản #1/)).toBeInTheDocument();
    expect(screen.queryByText(/Agent Continuity/)).not.toBeInTheDocument();
  });

  // 6 API lỗi riêng biệt
  it('lỗi API trang: hiện cảnh báo lỗi và nút thử lại, không hiện trạng thái trống hay MOCK_PAGES', async () => {
    vi.mocked(pageService.fetchPagesByChapter).mockRejectedValueOnce(
      new Error('Lỗi máy chủ nạp trang'),
    );

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');

    await screen.findByText('Sản xuất chương');

    expect(await screen.findByTestId('pages-error')).toBeInTheDocument();
    expect(screen.getByText('Lỗi máy chủ nạp trang')).toBeInTheDocument();
    expect(screen.queryByTestId('empty-pages')).not.toBeInTheDocument();
  });

  it('một nguồn lỗi nhưng nguồn kia có công đoạn thì vẫn hiện ảnh', async () => {
    vi.mocked(assignmentService.getTaskGrid).mockRejectedValueOnce(
      new Error('Lỗi nạp lưới sản xuất'),
    );
    // pipelineService.getSeriesPipeline vẫn trả về công đoạn hợp lệ từ beforeEach

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');

    await screen.findByText('Sản xuất chương');

    const img = await screen.findByRole('img', { name: 'Bản vẽ trang 1' });
    expect(img).toHaveAttribute('src', 'https://cdn.example.com/ch2-page1.jpg');
    expect(screen.queryByTestId('page-artwork-error')).not.toBeInTheDocument();
  });

  it('lưới lỗi thì không hiện "Chưa làm" hoặc "không có yêu cầu sửa" và có nút thử lại', async () => {
    vi.mocked(assignmentService.getTaskGrid).mockRejectedValueOnce(
      new Error('Lỗi nạp lưới sản xuất'),
    );

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');

    await screen.findByText('Sản xuất chương');

    // Cảnh báo lỗi lưới hiển thị kèm nút thử lại
    const alertBox = await screen.findByTestId('taskgrid-error');
    expect(alertBox).toBeInTheDocument();
    expect(within(alertBox).getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();

    // Không hiện "Chưa làm"
    expect(screen.queryByText('Chưa làm')).not.toBeInTheDocument();

    // Không hiện "không có yêu cầu sửa"
    expect(screen.queryByTestId('no-crs')).not.toBeInTheDocument();
    expect(screen.queryByText('Không có yêu cầu sửa cho trang này.')).not.toBeInTheDocument();

    // Chip trạng thái hiển thị "Chưa rõ"
    expect(screen.getAllByText('Chưa rõ').length).toBeGreaterThan(0);
  });

  it('lưới về trễ thì hàm lấy ảnh chưa được gọi; khi lưới về, hàm nhận đúng stageOrder và ảnh hiện ra', async () => {
    // Pipeline không có công đoạn nào
    vi.mocked(pipelineService.getSeriesPipeline).mockResolvedValueOnce({
      id: 'pipe-1',
      seriesId: 'ser-1',
      name: 'Default Pipeline',
      stages: [],
      transitions: [],
    });

    let resolveTaskGrid!: (val: TaskGridDto) => void;
    const delayedTaskGridPromise = new Promise<TaskGridDto>((resolve) => {
      resolveTaskGrid = resolve;
    });
    vi.mocked(assignmentService.getTaskGrid).mockReturnValueOnce(delayedTaskGridPromise);

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');

    await screen.findByText('Sản xuất chương');

    // Khung ảnh hiện trạng thái đang tải
    expect(await screen.findByTestId('page-artwork-loading')).toBeInTheDocument();
    // Hàm lấy ảnh chưa được gọi
    expect(artworkService.fetchPageArtUrl).not.toHaveBeenCalled();

    // Lưới về với công đoạn có stageOrder
    const realTaskGrid: TaskGridDto = {
      chapterId: 'ch-2',
      pages: mockPages,
      stages: [
        {
          id: 'stage-sketch',
          name: 'Phác thảo',
          stageOrder: 1,
          track: null,
          allowedRole: null,
          isApprovalGate: true,
          granularity: 'Page',
          isEnabled: true,
          prerequisiteStageIds: [],
        },
        {
          id: 'stage-ink',
          name: 'Đi nét',
          stageOrder: 2,
          track: null,
          allowedRole: null,
          isApprovalGate: false,
          granularity: 'Page',
          isEnabled: true,
          prerequisiteStageIds: ['stage-sketch'],
        },
      ],
      tasks: [
        {
          id: 'task-1',
          pageId: 'p-1',
          pipelineStageId: 'stage-sketch',
          status: 'Approved',
          isInputOutdated: false,
          isStartable: true,
          rowVersion: 1,
        },
      ],
      lots: [],
    };

    resolveTaskGrid(realTaskGrid);

    // Khi lưới về, hàm nhận đúng stageOrder và ảnh hiện ra
    const img = await screen.findByRole('img', { name: 'Bản vẽ trang 1' });
    expect(img).toHaveAttribute('src', 'https://cdn.example.com/ch2-page1.jpg');
    expect(artworkService.fetchPageArtUrl).toHaveBeenCalledWith(
      'ch-2',
      'p-1',
      expect.arrayContaining([
        expect.objectContaining({ id: 'stage-sketch', stageOrder: 1 }),
        expect.objectContaining({ id: 'stage-ink', stageOrder: 2 }),
      ]),
    );
  });

  it('lưới và pipeline cùng lỗi thì khung ảnh hiện lỗi, không hiện "Chưa có ảnh"', async () => {
    vi.mocked(assignmentService.getTaskGrid).mockRejectedValueOnce(
      new Error('Lỗi máy chủ khi nạp lưới'),
    );
    vi.mocked(pipelineService.getSeriesPipeline).mockRejectedValueOnce(
      new Error('Lỗi máy chủ khi nạp pipeline'),
    );

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');

    await screen.findByText('Sản xuất chương');

    // Khung ảnh hiện lỗi
    expect(await screen.findByTestId('page-artwork-error')).toBeInTheDocument();
    // Không hiện "Chưa có ảnh"
    expect(screen.queryByTestId('page-artwork-empty')).not.toBeInTheDocument();
  });

  it('lỗi API phiếu: hiện cảnh báo lỗi và nút thử lại, không hiện không có yêu cầu sửa', async () => {
    vi.mocked(assignmentService.fetchChangeRequests).mockRejectedValueOnce(
      new Error('Lỗi nạp danh sách phiếu'),
    );

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');

    await screen.findByText('Sản xuất chương');

    expect(await screen.findByTestId('cr-error')).toBeInTheDocument();
    expect(screen.getByText('Lỗi nạp yêu cầu sửa.')).toBeInTheDocument();
    expect(screen.queryByTestId('no-crs')).not.toBeInTheDocument();
  });

  it('lỗi API kịch bản: hiện cảnh báo lỗi và nút thử lại', async () => {
    vi.mocked(chapterService.getScriptWorkingCopy).mockRejectedValueOnce(
      new Error('Lỗi nạp kịch bản sao chép'),
    );

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');

    await screen.findByText('Sản xuất chương');

    expect(await screen.findByTestId('script-error')).toBeInTheDocument();
    expect(screen.getByText('Lỗi nạp kịch bản sao chép')).toBeInTheDocument();
    expect(screen.queryByTestId('no-script-rows')).not.toBeInTheDocument();
  });

  it('lỗi API ảnh trang: hiện cảnh báo lỗi và nút thử lại, không hiện trạng thái chưa có ảnh', async () => {
    vi.mocked(artworkService.fetchPageArtUrl).mockRejectedValueOnce(new Error('Lỗi nạp link ảnh'));

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');

    await screen.findByText('Sản xuất chương');

    expect(await screen.findByTestId('page-artwork-error')).toBeInTheDocument();
    expect(screen.getByText('Lỗi nạp link ảnh')).toBeInTheDocument();
    expect(screen.queryByTestId('page-artwork-empty')).not.toBeInTheDocument();
  });

  it('lỗi API lịch sử: hiện cảnh báo lỗi và nút thử lại trong Drawer', async () => {
    vi.mocked(aiAgentsService.getProvenanceReport).mockRejectedValueOnce(
      new Error('Lỗi nạp báo cáo lịch sử'),
    );

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');

    await screen.findByText('Sản xuất chương');

    const historyBtn = screen.getByRole('button', { name: 'Lịch sử' });
    fireEvent.click(historyBtn);

    expect(await screen.findByText('Không thể tải lịch sử')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Thử lại/i })).toBeInTheDocument();
  });

  it('phiếu: ưu tiên pageId, phiếu không rõ trang, số phiếu mở không tính Resolved, không hiện UUID', async () => {
    vi.mocked(panelService.getPanelsByPage).mockImplementation(async (pid: string) => {
      if (pid === 'p-2') {
        return [{ id: 'uuid-panel-999', pageId: 'p-2', panelNumber: 3 } as any];
      }
      return [];
    });

    vi.mocked(assignmentService.fetchChangeRequests).mockResolvedValueOnce([
      {
        id: 'cr-p1',
        chapterId: 'ch-2',
        pageId: 'p-1',
        description: 'Phiếu gắn thẳng pageId',
        status: 'Open',
      } as any,
      {
        id: 'cr-resolved',
        chapterId: 'ch-2',
        pageId: 'p-1',
        description: 'Phiếu đã xử lý không được tính đang mở',
        status: 'Resolved',
      } as any,
      {
        id: 'cr-unassigned',
        chapterId: 'ch-2',
        description: 'Phiếu không rõ trang',
        status: 'Open',
      } as any,
      {
        id: 'cr-p2-frame',
        chapterId: 'ch-2',
        stageTaskId: 'task-2',
        panelId: 'uuid-panel-999',
        description: 'Phiếu gắn khung K3',
        status: 'Open',
      } as any,
    ]);

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');

    await screen.findByText('Sản xuất chương');

    // Trang 1: chỉ có cr-p1 là Open, cr-resolved là Resolved -> số phiếu mở là 1
    expect(await screen.findByText('· 1 đang mở')).toBeInTheDocument();
    expect(screen.getByText('Phiếu gắn thẳng pageId')).toBeInTheDocument();
    expect(screen.getByText('Phiếu đã xử lý không được tính đang mở')).toBeInTheDocument();

    // Phiếu không rõ trang không xuất hiện trên trang 1
    expect(screen.queryByText('Phiếu không rõ trang')).not.toBeInTheDocument();

    // Chuyển sang Trang 2
    const nextBtn = screen.getByRole('button', { name: /^Trang sau$/i });
    fireEvent.click(nextBtn);

    // Trang 2 hiện K3 chứ không hiện uuid-panel-999
    expect((await screen.findAllByText('K3')).length).toBeGreaterThan(0);
    expect(screen.queryByText(/uuid-panel-999/)).not.toBeInTheDocument();
    expect(screen.queryByText('Phiếu không rõ trang')).not.toBeInTheDocument();
  });

  it('khi phiếu đang tải: trang đã duyệt xong không hiện "Chờ duyệt", không có nút "Trang chờ duyệt tiếp"', async () => {
    vi.mocked(assignmentService.fetchChangeRequests).mockReturnValue(new Promise(() => {}));

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');
    await screen.findByText('Sản xuất chương');
    await screen.findByText('Trang 1');

    // Trang 1 đã duyệt xong (task-1 Approved). Khi phiếu đang tải, không hiện "Chờ duyệt" và không có nút Trang chờ duyệt tiếp
    expect(screen.queryByText('Chờ duyệt')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Trang chờ duyệt tiếp/i })).not.toBeInTheDocument();
    expect(screen.queryByText('Duyệt bố cục (phác thảo)')).not.toBeInTheDocument();
  });

  it('khi phiếu lỗi: chip hiện "Chưa rõ", không hiện "Chờ duyệt", không có nút "Trang chờ duyệt tiếp"', async () => {
    vi.mocked(assignmentService.fetchChangeRequests).mockRejectedValueOnce(new Error('Lỗi CR'));

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');
    await screen.findByText('Sản xuất chương');
    await screen.findByText('Trang 1');

    // Chip hiển thị Chưa rõ, không hiện Chờ duyệt, không có nút Trang chờ duyệt tiếp, không có khối duyệt bố cục
    expect(await screen.findByText('Chưa rõ')).toBeInTheDocument();
    expect(screen.queryByText('Chờ duyệt')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Trang chờ duyệt tiếp/i })).not.toBeInTheDocument();
    expect(screen.queryByText('Duyệt bố cục (phác thảo)')).not.toBeInTheDocument();
  });

  it('API danh sách trang lỗi: page=5 vẫn giữ trên URL; bấm thử lại thành công thì hiện trang 5', async () => {
    vi.mocked(pageService.fetchPagesByChapter).mockRejectedValueOnce(
      new Error('Lỗi tải danh sách trang'),
    );

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=5');
    await screen.findByText('Sản xuất chương');

    expect(await screen.findByTestId('pages-error')).toBeInTheDocument();
    expect(screen.getByText('Lỗi tải danh sách trang')).toBeInTheDocument();
    // URL vẫn giữ page=5
    expect(currentLocation.search).toContain('page=5');

    // Khi bấm thử lại, mock trả về danh sách trang có trang 5
    const pagesWith5 = [
      { id: 'p-1', chapterId: 'ch-2', pageNumber: 1 },
      { id: 'p-2', chapterId: 'ch-2', pageNumber: 2 },
      { id: 'p-3', chapterId: 'ch-2', pageNumber: 3 },
      { id: 'p-4', chapterId: 'ch-2', pageNumber: 4 },
      { id: 'p-5', chapterId: 'ch-2', pageNumber: 5 },
    ];
    vi.mocked(pageService.fetchPagesByChapter).mockResolvedValueOnce(pagesWith5 as any);

    const retryBtn = screen.getByRole('button', { name: /Thử lại/i });
    fireEvent.click(retryBtn);

    // Sau khi thử lại thành công thì hiện trang 5 và URL vẫn là page=5
    expect(await screen.findByText('Trang 5')).toBeInTheDocument();
    expect(currentLocation.search).toContain('page=5');
  });

  it('mở thẳng link có UUID chương khi cache trống: breadcrumb hiện số chương sau khi dữ liệu về', async () => {
    queryClient.clear();

    render(
      <QueryClientProvider client={queryClient}>
        <I18nProvider>
          <MemoryRouter
            initialEntries={['/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review']}
          >
            <EditorBreadcrumb
              workspaceId='ws-1'
              seriesId='ser-1'
              location={{
                pathname: '/workspaces/ws-1/series/ser-1/production',
                search: '?chapter=ch-2&tab=review',
                state: null,
                key: 'k',
                hash: '',
              }}
            />
          </MemoryRouter>
        </I18nProvider>
      </QueryClientProvider>,
    );

    // Sau khi tải xong dữ liệu chương, breadcrumb hiện Ch.2
    const crumb = await screen.findByTestId('header-chapter-breadcrumb');
    await waitFor(() => {
      expect(crumb).toHaveTextContent('Ch.2 · Duyệt trang');
    });
    expect(crumb).not.toHaveTextContent('ch-2');
  });

  it('chương đã phát hành dùng edition-art, không dùng ảnh phác thảo', async () => {
    vi.mocked(chapterEditionService.fetchPageArtBlob).mockResolvedValueOnce(
      new Blob(['fake-image-bytes'], { type: 'image/jpeg' }),
    );

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-3&tab=review&page=1');
    await screen.findByText('Sản xuất chương');

    await waitFor(() => {
      expect(chapterEditionService.fetchPageArtBlob).toHaveBeenCalledWith(
        'ch-3',
        expect.any(String),
      );
    });
    expect(artworkService.fetchPageArtUrl).not.toHaveBeenCalledWith(
      'ch-3',
      expect.any(String),
      expect.anything(),
    );
  });

  it('lưới đang tải: panel không hiện "0 đang mở" hoặc "Không có yêu cầu sửa", dải trang dùng skeleton/trung tính', async () => {
    let resolveGrid: (val: any) => void;
    vi.mocked(assignmentService.getTaskGrid).mockReturnValue(
      new Promise((res) => {
        resolveGrid = res;
      }),
    );
    vi.mocked(assignmentService.fetchChangeRequests).mockResolvedValueOnce([]);

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');
    await screen.findByText('Sản xuất chương');

    // Khi lưới đang tải
    expect(screen.queryByText(/0 đang mở/)).not.toBeInTheDocument();
    expect(screen.queryByText('Không có yêu cầu sửa cho trang này.')).not.toBeInTheDocument();
    expect(screen.queryByText('Duyệt bố cục (phác thảo)')).not.toBeInTheDocument();

    // Hoàn thành nạp lưới
    resolveGrid!({
      chapterId: 'ch-2',
      pages: mockPages,
      stages: [],
      tasks: [],
      lots: [],
    });

    await waitFor(() => {
      expect(screen.getByText('Không có yêu cầu sửa cho trang này.')).toBeInTheDocument();
    });
  });

  it('cr.pageId không thuộc danh sách trang thì phiếu không hiện ở trang nào', async () => {
    vi.mocked(assignmentService.fetchChangeRequests).mockResolvedValueOnce([
      {
        id: 'cr-wrong-page',
        chapterId: 'ch-2',
        pageId: 'non-existent-page-uuid',
        stageTaskId: 'task-1',
        panelId: 'panel-on-p2',
        description: 'Phiếu mang pageId không tồn tại',
        status: 'Open',
      } as any,
    ]);

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');
    await screen.findByText('Sản xuất chương');
    await screen.findByText('Trang 1');

    // Không hiện ở Trang 1
    expect(screen.queryByText('Phiếu mang pageId không tồn tại')).not.toBeInTheDocument();

    // Chuyển sang Trang 2
    const nextBtn = await screen.findByRole('button', { name: /Trang sau/i });
    fireEvent.click(nextBtn);

    // Không hiện ở Trang 2
    expect(screen.queryByText('Phiếu mang pageId không tồn tại')).not.toBeInTheDocument();
  });

  it('phiếu hiện đúng số khung, và không hiện UUID khi không tải được khung', async () => {
    // 1. Khi tải khung thành công
    vi.mocked(panelService.getPanelsByPage).mockResolvedValueOnce([
      { id: 'panel-target-uuid', pageId: 'p-1', panelNumber: 4 } as any,
    ]);
    vi.mocked(assignmentService.fetchChangeRequests).mockResolvedValueOnce([
      {
        id: 'cr-panel-4',
        chapterId: 'ch-2',
        pageId: 'p-1',
        panelId: 'panel-target-uuid',
        description: 'Phiếu gắn khung 4',
        status: 'Open',
      } as any,
    ]);

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');
    await screen.findByText('Sản xuất chương');

    expect((await screen.findAllByText('K4')).length).toBeGreaterThan(0);
    expect(screen.getByText('Phiếu gắn khung 4')).toBeInTheDocument();

    // 2. Khi tải khung thất bại -> hiện Khung, không hiện UUID
    vi.mocked(panelService.getPanelsByPage).mockRejectedValueOnce(new Error('Lỗi tải khung'));
    vi.mocked(assignmentService.fetchChangeRequests).mockResolvedValueOnce([
      {
        id: 'cr-panel-failed',
        chapterId: 'ch-2',
        pageId: 'p-1',
        panelId: 'uuid-panel-failed-load',
        description: 'Phiếu khi khung lỗi tải',
        status: 'Open',
      } as any,
    ]);

    queryClient.clear();
    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');
    await screen.findByText('Sản xuất chương');

    expect(await screen.findByText('Khung')).toBeInTheDocument();
    expect(screen.queryByText(/uuid-panel-failed-load/)).not.toBeInTheDocument();
  });

  it('xử lý trang 1, 3, 5; page ngoài phạm vi; breadcrumb hiện số chương thật', async () => {
    const pagesOdd = [
      { id: 'p-1', chapterId: 'ch-2', pageNumber: 1 },
      { id: 'p-3', chapterId: 'ch-2', pageNumber: 3 },
      { id: 'p-5', chapterId: 'ch-2', pageNumber: 5 },
    ];
    vi.mocked(pageService.fetchPagesByChapter).mockResolvedValue(pagesOdd as any);

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=3');

    await screen.findByText('Sản xuất chương');

    // Trang hiện tại là Trang 3
    expect(await screen.findByText('Trang 3')).toBeInTheDocument();

    // Kiểm tra nút Trước dẫn về 1, Sau dẫn về 5
    const prevBtn = screen.getByRole('button', { name: /Trang trước/i });
    expect(prevBtn).not.toBeDisabled();
    const nextBtn = screen.getByRole('button', { name: /Trang sau/i });
    expect(nextBtn).not.toBeDisabled();

    // Bấm nút trước -> Trang 1
    fireEvent.click(prevBtn);
    expect(await screen.findByText('Trang 1')).toBeInTheDocument();

    // Breadcrumb với URL chapter=ch-2
    queryClient.setQueryData(['chapters', 'ser-1'], mockChapters);
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter
          initialEntries={['/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review']}
        >
          <EditorBreadcrumb
            workspaceId='ws-1'
            seriesId='ser-1'
            location={{
              pathname: '/workspaces/ws-1/series/ser-1/production',
              search: '?chapter=ch-2&tab=review',
              state: null,
              key: 'k',
              hash: '',
            }}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const crumb = screen.getByTestId('header-chapter-breadcrumb');
    expect(crumb).toHaveTextContent('Ch.2 · Duyệt trang');
    expect(crumb).not.toHaveTextContent('ch-2');
  });

  it('gửi 2 khung thì payload có đúng 2 mục, đúng panelId và layer', async () => {
    vi.mocked(panelService.getPanelsByPage).mockResolvedValue([
      {
        id: 'pnl-1',
        pageId: 'p-1',
        panelNumber: 1,
        boundingBox: '{"x":0,"y":0,"width":50,"height":50}',
      } as any,
      {
        id: 'pnl-2',
        pageId: 'p-1',
        panelNumber: 2,
        boundingBox: '{"x":50,"y":0,"width":50,"height":50}',
      } as any,
    ]);
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'ch-2',
      pages: mockPages,
      stages: [
        {
          id: 'stage-pencil',
          name: 'Phác thảo',
          stageOrder: 1,
          isApprovalGate: true,
          isEnabled: true,
        },
      ],
      tasks: [
        { id: 'task-1', pageId: 'p-1', pipelineStageId: 'stage-pencil', status: 'Submitted' },
      ],
      lots: [],
    } as any);
    vi.mocked(assignmentService.fetchChangeRequests).mockResolvedValue([]);
    vi.mocked(assignmentService.requestStageTaskChanges).mockResolvedValue({} as any);

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');
    await screen.findByText('Sản xuất chương');

    // Chọn khung 1 và khung 2
    const btnK1 = await screen.findByRole('button', { name: 'K1' });
    const btnK2 = await screen.findByRole('button', { name: 'K2' });
    fireEvent.click(btnK1);
    fireEvent.click(btnK2);

    // Nhập nhận xét
    const textarea = screen.getByPlaceholderText('Cần sửa gì?');
    fireEvent.change(textarea, { target: { value: 'Sửa cả 2 khung này' } });

    // Bấm Gửi yêu cầu sửa
    const submitBtn = screen.getByRole('button', { name: /Yêu cầu sửa 2 khung/i });
    expect(submitBtn).not.toBeDisabled();
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(assignmentService.requestStageTaskChanges).toHaveBeenCalledWith(
        'ch-2',
        expect.any(String),
        expect.objectContaining({
          comment: 'Sửa cả 2 khung này',
          items: expect.arrayContaining([
            expect.objectContaining({ panelId: 'pnl-1' }),
            expect.objectContaining({ panelId: 'pnl-2' }),
          ]),
        }),
      );
    });
  });

  it('chưa chọn khung thì không gọi API', async () => {
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'ch-2',
      pages: mockPages,
      stages: [
        {
          id: 'stage-pencil',
          name: 'Phác thảo',
          stageOrder: 1,
          isApprovalGate: true,
          isEnabled: true,
        },
      ],
      tasks: [
        { id: 'task-1', pageId: 'p-1', pipelineStageId: 'stage-pencil', status: 'Submitted' },
      ],
      lots: [],
    } as any);
    vi.mocked(assignmentService.fetchChangeRequests).mockResolvedValue([]);

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');
    await screen.findByText('Sản xuất chương');

    // Nhập nhận xét nhưng không chọn khung nào
    const textarea = await screen.findByPlaceholderText('Cần sửa gì?');
    fireEvent.change(textarea, { target: { value: 'Nội dung nhận xét không có khung' } });

    // Nút bị disabled
    const submitBtn = screen.getByRole('button', { name: /Yêu cầu sửa 0 khung/i });
    expect(submitBtn).toBeDisabled();

    fireEvent.click(submitBtn);
    expect(assignmentService.requestStageTaskChanges).not.toHaveBeenCalled();
  });

  it('bấm duyệt hai lần chỉ gọi API một lần', async () => {
    let resolveApprove: (val?: any) => void;
    const approvePromise = new Promise((resolve) => {
      resolveApprove = resolve;
    });
    vi.mocked(assignmentService.approveStageTask).mockReturnValue(approvePromise as any);

    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'ch-2',
      pages: mockPages,
      stages: [
        {
          id: 'stage-pencil',
          name: 'Phác thảo',
          stageOrder: 1,
          isApprovalGate: true,
          isEnabled: true,
        },
      ],
      tasks: [
        { id: 'task-1', pageId: 'p-1', pipelineStageId: 'stage-pencil', status: 'Submitted' },
      ],
      lots: [],
    } as any);
    vi.mocked(assignmentService.fetchChangeRequests).mockResolvedValue([]);

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');
    await screen.findByText('Sản xuất chương');

    // Chờ nút duyệt xuất hiện và enabled sau khi nạp dữ liệu xong
    const approveSection = await screen.findByTestId('approve-section');
    await waitFor(() => {
      expect(within(approveSection).getByRole('button')).not.toBeDisabled();
    });
    const approveBtn = within(approveSection).getByRole('button');

    // Bấm hai lần
    fireEvent.click(approveBtn);
    fireEvent.click(approveBtn);

    expect(assignmentService.approveStageTask).toHaveBeenCalledTimes(1);

    resolveApprove!({});
  });

  it('Chương chưa có việc sản xuất khi ở Sản xuất nhưng không có ô', async () => {
    vi.mocked(editorQueueHook.useEditorQueue).mockReturnValue({
      countsByChapter: {},
      queue: [],
      waitingOnOthers: [],
      countsByKind: {} as any,
      countsBySeries: {},
      queueCountsBySeries: [],
      queueCountsByChapter: [],
      openChangeRequests: 0,
      resubmittedCount: 0,
      disputedCount: null,
      avgReviewHours: null,
      avgReviewHoursPrevWeek: null,
      processedByDay: [],
      errors: {},
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'ch-2',
      pages: mockPages,
      stages: [],
      tasks: [],
      lots: [],
    } as any);

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');
    await screen.findByText('Sản xuất chương');

    expect(await screen.findByTestId('no-production-tasks-notice')).toBeInTheDocument();
    expect(screen.getByText('Chương chưa có việc sản xuất')).toBeInTheDocument();
    expect(screen.queryByTestId('v2-chapter-notice')).not.toBeInTheDocument();
    expect(screen.queryByTestId('selected-panels-container')).not.toBeInTheDocument();
  });

  it('Chương Tiền SX không có thông báo V2', async () => {
    // ch-1 là ScriptDraft (Tiền SX)
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'ch-1',
      pages: mockPages,
      stages: [],
      tasks: [],
      lots: [],
    } as any);

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-1&tab=review&page=1');
    await screen.findByText('Sản xuất chương');

    expect(screen.queryByTestId('v2-chapter-notice')).not.toBeInTheDocument();
  });

  it('Thiếu vai trò thì chỉ xem, không có form và không nhận ô', async () => {
    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1', {
      workspaceRole: null,
    });
    await screen.findByText('Sản xuất chương');

    // Không có form chọn khung hay nút duyệt
    expect(screen.queryByTestId('selected-panels-container')).not.toBeInTheDocument();
    expect(screen.queryByTestId('approve-section')).not.toBeInTheDocument();
  });

  it('Chương Đã xuất bản ở chế độ chỉ xem, không có hành động duyệt', async () => {
    // Chuyển sang chương 3 (Published)
    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-3&tab=review&page=1');
    await screen.findByText('Sản xuất chương');

    // Không có form chọn khung hay nút duyệt
    expect(screen.queryByTestId('selected-panels-container')).not.toBeInTheDocument();
    expect(screen.queryByTestId('approve-section')).not.toBeInTheDocument();
  });

  it('Người khác đang duyệt hiển thị thông báo và khoá thao tác duyệt', async () => {
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'ch-2',
      pages: mockPages,
      stages: [
        {
          id: 'stage-pencil',
          name: 'Phác thảo',
          stageOrder: 1,
          isApprovalGate: true,
          isEnabled: true,
        },
      ],
      tasks: [
        {
          id: 'task-1',
          pageId: 'p-1',
          pipelineStageId: 'stage-pencil',
          status: 'UnderReview',
          reviewerUserId: 'user-other',
        },
      ],
      lots: [],
    } as any);

    vi.mocked(assignmentService.getTaskGridReviewQueue).mockResolvedValue([
      {
        taskId: 'task-1',
        reviewerUserId: 'user-other',
        reviewerName: 'BTV Minh',
      } as any,
    ]);

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');
    await screen.findByText('Sản xuất chương');

    // Hiển thị thông báo người khác đang duyệt
    const notice = await screen.findByTestId('reviewer-notice');
    expect(notice).toHaveTextContent(/BTV Minh đang duyệt trang này/i);

    // Không hiện form duyệt
    expect(screen.queryByTestId('selected-panels-container')).not.toBeInTheDocument();
  });

  it('tab Phân công là bảng việc của Producer ở chế độ chỉ xem của Editor', async () => {
    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=grid');

    const board = await screen.findByTestId('mock-task-board');
    expect(board).toHaveAttribute('data-role', 'EDITOR');
    expect(board).toHaveAttribute('data-chapter', 'ch-2');
    expect(board).toHaveAttribute('data-has-actions', 'false');
    expect(screen.getByRole('tab', { name: 'Phân công' })).toHaveAttribute('aria-selected', 'true');
  });

  it('link cũ tab=pipeline mở tab Phân công', async () => {
    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=pipeline');

    expect(await screen.findByTestId('mock-task-board')).toBeInTheDocument();
  });

  it('hiển thị chương hậu kỳ trong ChapterFrame cùng nút phản hồi xem trước', async () => {
    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-3&tab=review&page=1');

    const frame = await screen.findByTestId('chapter-frame');
    expect(within(frame).getByTestId('chapter-frame-title')).toHaveTextContent(/3.*Đã xuất bản/);
    expect(within(frame).getByTestId('preview-feedback-button')).toBeInTheDocument();
  });

  it('nút lịch sử trên ChapterFrame mở được drawer lịch sử của Editor', async () => {
    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');

    fireEvent.click(await screen.findByTestId('chapter-frame-history'));

    expect(await screen.findByText(/Họa sĩ A \(Artist\): Nộp lần 1/)).toBeInTheDocument();
  });

  it('Pencil đã nộp lại kèm phiếu Resolved vẫn mở nút Duyệt bố cục · mở Đi nét', async () => {
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'ch-2',
      pages: mockPages,
      stages: [
        {
          id: 'stage-pencil',
          name: 'Phác thảo',
          stageOrder: 1,
          isApprovalGate: true,
          isEnabled: true,
        },
      ],
      tasks: [
        {
          id: 'task-1',
          pageId: 'p-1',
          pipelineStageId: 'stage-pencil',
          status: 'Submitted',
          attemptCount: 2,
          assigneeUserId: 'user-artist',
        },
      ],
      lots: [],
    } as any);

    vi.mocked(assignmentService.fetchChangeRequests).mockResolvedValue([
      {
        id: 'cr-resolved-1',
        chapterId: 'ch-2',
        pageId: 'p-1',
        stageTaskId: 'task-1',
        assignmentId: 'task-1',
        responsibleUserId: 'user-artist',
        createdByUserId: 'user-editor',
        layer: 'Artwork',
        description: 'Lệch',
        resolutionNote: 'Đã sửa trong lần nộp lại.',
        status: 'Resolved',
        createdAt: '2026-12-06T00:00:00Z',
      } as any,
    ]);

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');
    await screen.findByText('Sản xuất chương');

    const approveBtn = await screen.findByRole('button', { name: 'Duyệt bố cục · mở Đi nét' });
    expect(approveBtn).not.toBeDisabled();
    expect(screen.queryByTestId('approval-block-reason')).not.toBeInTheDocument();
  });
});
