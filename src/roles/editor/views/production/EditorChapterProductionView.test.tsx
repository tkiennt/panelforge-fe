import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EditorChapterProductionView } from './EditorChapterProductionView';
import { chapterService } from '@/services/chapter.service';
import { seriesService } from '@/services/series.service';
import { assignmentService } from '@/services/assignment.service';
import { pipelineService } from '@/services/pipeline.service';
import { aiAgentsService } from '@/services/aiAgents.service';
import * as editorQueueHook from '@/roles/editor/hooks/useEditorQueue';

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getChaptersBySeries: vi.fn(),
    getScriptWorkingCopy: vi.fn(),
  },
}));

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesById: vi.fn(),
    getSeriesProgress: vi.fn(),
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
  },
}));

vi.mock('@/services/aiAgents.service', () => ({
  aiAgentsService: {
    getProvenanceReport: vi.fn(),
  },
}));

vi.mock('@/roles/editor/hooks/useEditorQueue', () => ({
  useEditorQueue: vi.fn(),
}));

vi.mock('@/shared/features/provenance/PageHistoryPanel', () => ({
  PageHistoryPanel: ({ chapterId, initialPageId }: any) => (
    <div
      data-testid='page-history-panel'
      data-chapter-id={chapterId}
      data-initial-page-id={initialPageId}
    >
      Lịch sử trang mock {initialPageId}
    </div>
  ),
}));

vi.mock('@/shared/features/series-reader/useChapterPagesLoader', () => ({
  useChapterPagesLoader: () => ({
    chapterDataMap: {
      'ch-2': {
        pages: [
          {
            page: { id: 'p-1', pageNumber: 1 },
            imageUrl: 'https://cdn.example.com/ch2-page1.jpg',
            assetReferenceId: 'asset-1',
            artworkStageId: 'stage-1',
            currentStageName: 'Chữ',
            progressStageName: 'Chữ',
          },
          {
            page: { id: 'p-2', pageNumber: 2 },
            imageUrl: 'https://cdn.example.com/ch2-page2.jpg',
            assetReferenceId: 'asset-2',
            artworkStageId: 'stage-1',
            currentStageName: 'Chữ',
            progressStageName: 'Chữ',
          },
        ],
      },
    },
    loadChapter: vi.fn(),
  }),
}));

describe('EditorChapterProductionView', () => {
  let queryClient: QueryClient;

  const mockChapters = [
    {
      id: 'ch-1',
      seriesId: 'ser-1',
      chapterNumber: 1,
      title: 'Khởi đầu',
      status: 'Draft', // Pre-production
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
      status: 'InProduction', // Production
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
      status: 'Published', // Published
      pagesCount: 22,
      publishedAt: '2026-11-20',
      targetReleaseDate: '2026-11-20',
      versionVector: 1,
      createdAt: '2026-10-01',
      scenesCount: 5,
    },
  ];

  beforeEach(() => {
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

    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'ch-2',
      pages: [
        { id: 'p-1', pageNumber: 1 },
        { id: 'p-2', pageNumber: 2 },
      ],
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
          panelId: 'panel-on-p2',
          pipelineStageId: 'stage-pencil',
          status: 'Submitted',
        },
      ],
      lots: [],
    } as any);

    vi.mocked(assignmentService.getChangeRequests).mockResolvedValue([
      {
        id: 'cr-1',
        chapterId: 'ch-2',
        stageTaskId: 'task-1',
        description: 'Phiếu sửa trang 1 đặc biệt',
        status: 'Open',
        createdAt: '2026-11-20',
      } as any,
      {
        id: 'cr-2',
        chapterId: 'ch-2',
        panelId: 'panel-on-p2',
        description: 'Phiếu sửa gắn khung trang 2',
        status: 'Open',
        createdAt: '2026-11-20',
      } as any,
    ]);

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

    vi.mocked(aiAgentsService.getProvenanceReport).mockResolvedValue({
      chapterId: 'ch-2',
      generatedAtUtc: '2026-11-21T10:00:00Z',
      stats: {} as any,
      timeline: [],
      nodes: [
        {
          id: 'node-1',
          nodeType: 'Step',
          timestamp: '2026-11-20T10:00:00Z',
          summary: 'Họa sĩ nộp bản vẽ trang 2',
          details: { summary: 'Họa sĩ nộp bản vẽ trang 2' },
          ...({
            eventType: 'WorkSubmitted',
            occurredAt: '2026-11-20T10:00:00Z',
            actorRole: 'Artist',
            actorUserId: 'u1',
          } as any),
        },
        {
          id: 'node-2',
          nodeType: 'Decision',
          timestamp: '2026-11-21T10:00:00Z',
          summary: 'Biên tập viên đã duyệt bố cục',
          details: { summary: 'Biên tập viên đã duyệt bố cục' },
          ...({
            eventType: 'ReviewDecided',
            occurredAt: '2026-11-21T10:00:00Z',
            actorRole: 'Editor',
            actorUserId: 'u2',
          } as any),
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
          kind: 'Layout',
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

  const renderView = (initialUrl = '/workspaces/ws-1/series/ser-1/production') => {
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[initialUrl]}>
          <Routes>
            <Route
              path='/workspaces/:workspaceId/series/:seriesId/production'
              element={<EditorChapterProductionView />}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it('ảnh trang, kịch bản và phiếu sửa hiển thị đúng với trang đang chọn; đổi trang thì nội dung đổi', async () => {
    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');

    await screen.findByText('Sản xuất chương');

    // 1. Kiểm tra Trang 1
    const img1 = await screen.findByRole('img', { name: 'Trang 1' });
    expect(img1).toHaveAttribute('src', 'https://cdn.example.com/ch2-page1.jpg');

    expect(screen.getByText('Lời thoại kịch bản trang 1')).toBeInTheDocument();
    expect(screen.getByText('Phiếu sửa trang 1 đặc biệt')).toBeInTheDocument();

    // 2. Chuyển sang Trang 2
    const nextBtn = screen.getByRole('button', { name: /Trang sau ›/i });
    fireEvent.click(nextBtn);

    // Kiểm tra Trang 2
    const img2 = await screen.findByRole('img', { name: 'Trang 2' });
    expect(img2).toHaveAttribute('src', 'https://cdn.example.com/ch2-page2.jpg');

    expect(screen.getByText('Lời thoại kịch bản trang 2')).toBeInTheDocument();
    expect(screen.getByText('Phiếu sửa gắn khung trang 2')).toBeInTheDocument();
  });

  it('tuyệt đối không còn dữ liệu giả: không có Kai, Linh, khu phố cổ, sự kiện Khởi tạo chương viết cứng', async () => {
    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');

    await screen.findByText('Sản xuất chương');

    expect(screen.queryByText(/khu phố cổ/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/\bKai\b/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/\bLinh\b/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Khởi tạo chương')).not.toBeInTheDocument();
  });

  it('phiếu chỉ gắn khung được tính đúng trang; số phiếu mở khớp danh sách', async () => {
    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=2');

    await screen.findByText('Sản xuất chương');

    // Trang 2 có cr-2 gắn qua panelId 'panel-on-p2' -> tính 1 đang mở
    expect(await screen.findByText('· 1 đang mở')).toBeInTheDocument();
    expect(screen.getByText('Phiếu sửa gắn khung trang 2')).toBeInTheDocument();
  });

  it('lỗi tải yêu cầu sửa hiện cảnh báo và nút thử lại, không hiện "không có yêu cầu sửa"', async () => {
    vi.mocked(assignmentService.getChangeRequests).mockRejectedValueOnce(
      new Error('Mạng bị gián đoạn'),
    );

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');

    await screen.findByText('Sản xuất chương');

    expect(await screen.findByTestId('cr-error')).toBeInTheDocument();
    expect(screen.getByText('Lỗi nạp yêu cầu sửa.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
    expect(screen.queryByText('Không có yêu cầu sửa cho trang này.')).not.toBeInTheDocument();
  });

  it('lịch sử chương nạp sự kiện thật, bộ lọc làm thay đổi danh sách và không có Khởi tạo chương', async () => {
    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=1');

    await screen.findByText('Sản xuất chương');

    // Bấm nút Lịch sử chương
    const historyBtn = screen.getByRole('button', { name: 'Lịch sử' });
    fireEvent.click(historyBtn);

    // Xuất hiện sự kiện thật
    expect(await screen.findByText('Họa sĩ nộp bản vẽ trang 2')).toBeInTheDocument();
    expect(screen.getByText('Biên tập viên đã duyệt bố cục')).toBeInTheDocument();

    // Lọc theo Nộp
    const submitChip = screen.getByRole('button', { name: 'Nộp' });
    fireEvent.click(submitChip);

    // Chỉ còn sự kiện nộp
    expect(screen.getByText('Họa sĩ nộp bản vẽ trang 2')).toBeInTheDocument();
    expect(screen.queryByText('Biên tập viên đã duyệt bố cục')).not.toBeInTheDocument();
  });

  it('nút Lịch sử trang N mở đúng trang ban đầu qua initialPageId', async () => {
    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review&page=2');

    await screen.findByText('Sản xuất chương');

    const pageHistoryBtn = await screen.findByRole('button', { name: 'Lịch sử trang 2' });
    fireEvent.click(pageHistoryBtn);

    const historyPanel = await screen.findByTestId('page-history-panel');
    expect(historyPanel).toHaveAttribute('data-initial-page-id', 'p-2');
  });

  it('xử lý chương 0 trang: hiển thị trạng thái trống phù hợp', async () => {
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValueOnce({
      chapterId: 'ch-empty',
      pages: [],
      stages: [],
      tasks: [],
      lots: [],
    } as any);

    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review');

    await screen.findByText('Sản xuất chương');

    expect(await screen.findByText('Chương chưa có trang nào')).toBeInTheDocument();
  });

  it('tự động chuẩn hoá page và tab không hợp lệ', async () => {
    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=invalid_tab&page=999');

    await screen.findByText('Sản xuất chương');

    // Tab review là defaultTab cho InProduction
    const reviewTab = screen.getByRole('tab', { name: 'Duyệt trang' });
    expect(reviewTab).toHaveAttribute('aria-selected', 'true');

    // Page 999 được clamp về totalPages (2 trang)
    expect(await screen.findByText('Trang 2')).toBeInTheDocument();
  });

  it('E10 không có nút duyệt hoặc form yêu cầu sửa', async () => {
    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review');

    await screen.findByText('Sản xuất chương');

    expect(await screen.findByText('Chế độ xem lại — chỉ xem.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Duyệt trang/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Cần sửa gì/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Yêu cầu sửa \d/i })).not.toBeInTheDocument();
  });
});
