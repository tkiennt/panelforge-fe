import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ChapterReviewTab, type ChapterReviewTabProps } from './ChapterReviewTab';
import type { ArtworkCanvas as ArtworkCanvasComponent } from '@/roles/editor/views/artwork-review/ArtworkCanvas';
import { artworkService } from '@/services/artwork.service';
import { panelService } from '@/services/panel.service';
import { assignmentService } from '@/services/assignment.service';
import { workspaceService } from '@/services/workspace.service';
import { elementService } from '@/services/element.service';
import { pageService } from '@/services/page.service';
import type {
  PanelDto,
  StageTaskDto,
  StageTaskStatus,
  TaskGridDto,
  TaskGridStageDto,
} from '@/types';
import { makeChapter, renderWithProviders } from '@/roles/editor/test-utils';

type CanvasProps = React.ComponentProps<typeof ArtworkCanvasComponent>;

// Canvas thật vẽ bằng pointer trên ảnh; ở đây thay bằng nút gọi onDrawn để kiểm logic của tab.
vi.mock('@/roles/editor/views/artwork-review/ArtworkCanvas', () => ({
  ArtworkCanvas: (props: CanvasProps) => (
    <div
      data-testid='artwork-canvas'
      data-current={props.currentUrl ?? ''}
      data-previous={props.previousUrl ?? ''}
      data-can-draw={String(props.canDraw)}
      data-regions={props.regions.map((r) => r.label).join(',')}
    >
      {props.overlay}
      <button type='button' onClick={() => props.onDrawn({ x: 0.1, y: 0.1, w: 0.1, h: 0.1 })}>
        draw-inside
      </button>
      <button type='button' onClick={() => props.onDrawn({ x: 0.7, y: 0.7, w: 0.1, h: 0.1 })}>
        draw-outside
      </button>
    </div>
  ),
}));
vi.mock('@/services/artwork.service', () => ({
  artworkService: { fetchPageArtUrl: vi.fn() },
}));
vi.mock('@/services/chapter-edition.service', () => ({
  chapterEditionService: { fetchPageArtBlob: vi.fn().mockResolvedValue(null) },
}));
vi.mock('@/services/panel.service', () => ({
  panelService: { getPanelsByPage: vi.fn() },
}));
vi.mock('@/services/workspace.service', () => ({
  workspaceService: { getMembers: vi.fn() },
}));
vi.mock('@/services/assignment.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/assignment.service')>();
  return {
    ...actual,
    assignmentService: {
      getConsistencyFindings: vi.fn(),
      getStageTaskSubmissions: vi.fn(),
      getTaskGridReviewQueue: vi.fn(),
      openStageTaskReview: vi.fn(),
      releaseStageTaskReview: vi.fn(),
      approveStageTask: vi.fn(),
      approveStageTasks: vi.fn(),
      requestStageTaskChanges: vi.fn(),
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
vi.mock('@/services/element.service', () => ({
  elementService: { fetchPageSnapshot: vi.fn() },
}));
vi.mock('@/services/page.service', () => ({
  pageService: { getPageById: vi.fn() },
}));
vi.mock('@/shared/features/provenance/PageHistoryPanel', () => ({
  PageHistoryPanel: () => <div data-testid='page-history-panel' />,
}));

const gridStage = (
  id: string,
  name: string,
  stageOrder: number,
  allowedRole: string,
): TaskGridStageDto => ({
  id,
  name,
  stageOrder,
  allowedRole,
  isApprovalGate: id === 'sketch',
  granularity: 'Page',
  isEnabled: true,
  prerequisiteStageIds: [],
});

const task = (id: string, pipelineStageId: string, status: StageTaskStatus): StageTaskDto => ({
  id,
  pipelineStageId,
  pageId: 'p-1',
  status,
  assigneeUserId: 'artist-1',
  isInputOutdated: false,
  isStartable: true,
  rowVersion: 1,
});

const makeGrid = (opts: { lettering?: boolean; sketch?: StageTaskStatus } = {}): TaskGridDto => {
  const lettering = opts.lettering ?? true;
  return {
    chapterId: 'ch-12',
    stages: [
      gridStage('sketch', 'Phác thảo', 1, 'ARTIST'),
      gridStage('ink', 'Đi nét', 2, 'ARTIST'),
      ...(lettering ? [gridStage('letter', 'Chữ', 3, 'LETTERER')] : []),
    ],
    pages: [{ id: 'p-1', pageNumber: 1 }],
    lots: [],
    tasks: [
      task('t-sketch', 'sketch', opts.sketch ?? 'Approved'),
      task('t-ink', 'ink', 'Submitted'),
      ...(lettering ? [task('t-letter', 'letter', 'Assigned')] : []),
    ],
  };
};

const panel: PanelDto = {
  id: 'panel-1',
  pageId: 'p-1',
  panelNumber: 1,
  boundingBox: JSON.stringify({ normalized: { x: 0, y: 0, w: 0.5, h: 0.5 } }),
  readingOrder: 1,
  createdAt: '2026-11-01T00:00:00Z',
};

const renderTab = (
  overrides: Partial<ChapterReviewTabProps> = {},
  url = '/workspaces/ws-1/series/ser-ksg/production?chapter=ch-12&tab=review',
) => {
  const props: ChapterReviewTabProps = {
    chapter: makeChapter({ id: 'ch-12', seriesId: 'ser-ksg', chapterNumber: 12 }),
    taskGrid: makeGrid(),
    isTaskGridLoading: false,
    isTaskGridError: false,
    onRetryTaskGrid: vi.fn(),
    gate1StageId: 'sketch',
    changeRequests: [],
    isCrLoading: false,
    isCrError: false,
    onRetryCr: vi.fn(),
    scriptWorkingCopy: null,
    isScriptLoading: false,
    isScriptError: false,
    onRetryScript: vi.fn(),
    activePage: 1,
    onPageChange: vi.fn(),
    workspaceId: 'ws-1',
    seriesId: 'ser-ksg',
    currentUserId: 'editor-1',
    workspaceRole: 'EDITOR',
    ...overrides,
  };
  return renderWithProviders(<ChapterReviewTab {...props} />, {
    path: '/workspaces/:workspaceId/series/:seriesId/production',
    url,
  });
};

const viewChip = (name: string) => screen.getByRole('button', { name });

describe('Duyệt trang · chế độ xem và khoanh vùng (369a3efd)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    vi.mocked(artworkService.fetchPageArtUrl).mockImplementation(
      async (_chapterId, _pageId, stages) => `art:${stages.map((s) => s.id).join('+')}`,
    );
    vi.mocked(panelService.getPanelsByPage).mockResolvedValue([panel]);
    vi.mocked(workspaceService.getMembers).mockResolvedValue([]);
    vi.mocked(assignmentService.getConsistencyFindings).mockResolvedValue([]);
    vi.mocked(assignmentService.getStageTaskSubmissions).mockResolvedValue([
      {
        id: 'sub-1',
        attemptNumber: 1,
        status: 'Pending',
        submittedByUserId: 'artist-1',
        submittedAt: '2026-11-28T00:00:00Z',
        artworkReferenceIds: [],
      },
    ]);
    vi.mocked(assignmentService.getTaskGridReviewQueue).mockResolvedValue([]);
    vi.mocked(assignmentService.openStageTaskReview).mockResolvedValue(
      task('t-ink', 'ink', 'UnderReview'),
    );
    vi.mocked(assignmentService.releaseStageTaskReview).mockResolvedValue(
      task('t-ink', 'ink', 'Submitted'),
    );
  });

  it('mặc định “Tranh + chữ”: ảnh ghép đủ mọi công đoạn', async () => {
    renderTab();
    const canvas = await screen.findByTestId('artwork-canvas');
    expect(canvas).toHaveAttribute('data-current', 'art:sketch+ink+letter');
    expect(viewChip('Tranh + chữ')).toHaveAttribute('aria-pressed', 'true');
  });

  it.each([
    ['InProgress', 'Assigned', 'art:sketch'],
    ['Approved', 'InProgress', 'art:sketch+ink'],
    ['Approved', 'Submitted', 'art:sketch+ink+color'],
  ] as const)(
    'ghép Letter với nền đã sẵn sàng khi Ink %s và Color %s',
    async (inkStatus, colorStatus, url) => {
      const taskGrid = makeGrid();
      taskGrid.stages.find((stage) => stage.id === 'ink')!.slug = 'ink';
      taskGrid.stages.push({ ...gridStage('color', 'Màu', 4, 'ARTIST'), slug: 'color' });
      taskGrid.tasks = taskGrid.tasks.map((item) =>
        item.pipelineStageId === 'letter'
          ? { ...item, status: 'Submitted' }
          : item.pipelineStageId === 'ink'
            ? { ...item, status: inkStatus }
            : item,
      );
      taskGrid.tasks.push(task('t-color', 'color', colorStatus));

      renderTab({ taskGrid });

      expect(await screen.findByTestId('artwork-canvas')).toHaveAttribute('data-current', url);
      expect(artworkService.fetchPageArtUrl).toHaveBeenCalledWith(
        'ch-12',
        'p-1',
        expect.any(Array),
        { drawText: true },
      );
    },
  );

  it('“Chỉ tranh” bỏ công đoạn của Letterer và ghi ?view=art', async () => {
    renderTab();
    await screen.findByTestId('artwork-canvas');
    fireEvent.click(viewChip('Chỉ tranh'));
    await waitFor(() =>
      expect(screen.getByTestId('artwork-canvas')).toHaveAttribute(
        'data-current',
        'art:sketch+ink',
      ),
    );
    expect(screen.getByTestId('location')).toHaveTextContent('view=art');
  });

  it('“So với phác thảo” đặt ảnh phác thảo đã duyệt cạnh bản nộp, không cho khoanh', async () => {
    renderTab();
    await screen.findByTestId('artwork-canvas');
    fireEvent.click(viewChip('So với phác thảo'));
    await waitFor(() =>
      expect(screen.getByTestId('artwork-canvas')).toHaveAttribute('data-previous', 'art:sketch'),
    );
    const canvas = screen.getByTestId('artwork-canvas');
    expect(canvas).toHaveAttribute('data-can-draw', 'false');
    expect(canvas).toHaveAttribute('data-regions', '');
  });

  it('pipeline không có công đoạn chữ: “Chỉ tranh” bị khoá kèm lý do, ?view=art quay về đầy đủ', async () => {
    renderTab(
      { taskGrid: makeGrid({ lettering: false }) },
      '/workspaces/ws-1/series/ser-ksg/production?chapter=ch-12&tab=review&view=art',
    );
    const canvas = await screen.findByTestId('artwork-canvas');
    const chip = viewChip('Chỉ tranh');
    expect(chip).toBeDisabled();
    expect(chip).toHaveAttribute('title', 'Pipeline không có công đoạn chữ');
    expect(viewChip('Tranh + chữ')).toHaveAttribute('aria-pressed', 'true');
    expect(canvas).toHaveAttribute('data-current', 'art:sketch+ink');
  });

  it('đang duyệt phác thảo: chỉ xem bố cục, không có chế độ xem hay Chỉ SFX', async () => {
    renderTab({ taskGrid: makeGrid({ sketch: 'Submitted' }) });
    await screen.findByTestId('artwork-canvas');
    expect(screen.queryByRole('button', { name: 'So với phác thảo' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tranh + chữ' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /SFX/ })).not.toBeInTheDocument();
    expect(screen.getByText('Bấm khung hoặc kéo để khoanh vùng')).toBeInTheDocument();
  });

  it('đầu màn ghi rõ cổng duyệt: Pencil khi chờ duyệt phác thảo, Final khi chờ duyệt đi nét', async () => {
    const { unmount } = renderTab({ taskGrid: makeGrid({ sketch: 'Submitted' }) });
    const pencilHeader = await screen.findByTestId('review-gate-header');
    expect(pencilHeader).toHaveAttribute('data-gate', 'pencil');
    expect(pencilHeader).toHaveAttribute('data-gate-state', 'awaiting');
    unmount();

    renderTab();
    const finalHeader = await screen.findByTestId('review-gate-header');
    expect(finalHeader).toHaveAttribute('data-gate', 'final');
    expect(await screen.findByTestId('request-changes-section')).toBeInTheDocument();
  });

  it('trang chưa nộp bản hoàn thiện: chỉ xem, không có form yêu cầu sửa hay nút Duyệt', async () => {
    const grid = makeGrid();
    grid.tasks = grid.tasks.map((item) =>
      item.pipelineStageId === 'ink' ? { ...item, status: 'InProgress' } : item,
    );
    renderTab({ taskGrid: grid });
    const header = await screen.findByTestId('review-gate-header');
    expect(header).toHaveAttribute('data-gate', 'final');
    expect(header).toHaveAttribute('data-gate-state', 'notSubmitted');
    expect(screen.getByTestId('no-submission-notice')).toHaveTextContent(
      'Trang chưa nộp bản hoàn thiện. Chỉ xem.',
    );
    expect(screen.queryByTestId('request-changes-section')).not.toBeInTheDocument();
    expect(screen.queryByTestId('approve-section')).not.toBeInTheDocument();
  });

  it('khoanh vùng trong khung thì gắn vào khung đó; ngoài khung thì báo lỗi', async () => {
    renderTab();
    const canvas = await screen.findByTestId('artwork-canvas');
    await waitFor(() => expect(canvas).toHaveAttribute('data-can-draw', 'true'));

    fireEvent.click(screen.getByRole('button', { name: 'draw-outside' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Vùng khoanh phải nằm trong một khung');

    fireEvent.click(screen.getByRole('button', { name: 'draw-inside' }));
    expect(await screen.findByRole('button', { name: 'Xoá vùng ở khung 1' })).toBeInTheDocument();
    expect(screen.getByTestId('artwork-canvas')).toHaveAttribute('data-regions', 'K1');
    expect(screen.queryByText('Vùng khoanh phải nằm trong một khung')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Xoá vùng ở khung 1' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Xoá vùng ở khung 1' })).not.toBeInTheDocument(),
    );
  });

  it('Ink còn đang làm, Letter đã nộp: trả sửa lớp Chữ bằng cách bấm đúng bóng thoại', async () => {
    const grid = makeGrid();
    grid.tasks = grid.tasks.map((item) =>
      item.pipelineStageId === 'ink'
        ? { ...item, status: 'InProgress' }
        : item.pipelineStageId === 'letter'
          ? { ...item, status: 'Submitted', assigneeUserId: 'letterer-1' }
          : item,
    );
    vi.mocked(elementService.fetchPageSnapshot).mockResolvedValue({
      elements: [
        {
          elementId: 'el-1',
          elementType: 'SPEECH_BALLOON',
          zIndex: 1,
          x: 120,
          y: 180,
          width: 240,
          height: 90,
          isRemoved: false,
          content: 'Chào',
          readingOrder: 1,
          panelId: 'panel-1',
        },
      ],
    } as unknown as Awaited<ReturnType<typeof elementService.fetchPageSnapshot>>);
    vi.mocked(pageService.getPageById).mockResolvedValue({
      widthPx: 1200,
      heightPx: 1800,
    } as unknown as Awaited<ReturnType<typeof pageService.getPageById>>);
    vi.mocked(assignmentService.requestStageTaskChanges).mockResolvedValue(
      task('t-letter', 'letter', 'ReworkRequired'),
    );

    renderTab({ taskGrid: grid });
    const layers = await screen.findByTestId('layer-selection-container');
    fireEvent.click(within(layers).getByRole('tab', { name: 'Chữ thoại' }));
    expect(screen.getByTestId('balloon-pick-hint')).toBeInTheDocument();

    const balloon = await screen.findByRole('button', { name: 'Bóng 1: Chào' });
    fireEvent.click(balloon);
    await waitFor(() => expect(balloon).toHaveAttribute('aria-pressed', 'true'));

    fireEvent.change(screen.getByPlaceholderText('Cần sửa gì?'), {
      target: { value: 'Thoại tràn bóng' },
    });
    const send = within(screen.getByTestId('request-changes-section'))
      .getAllByRole('button')
      .at(-1)!;
    await waitFor(() => expect(send).toBeEnabled());
    fireEvent.click(send);

    await waitFor(() =>
      expect(assignmentService.requestStageTaskChanges).toHaveBeenCalledWith(
        'ch-12',
        't-letter',
        expect.objectContaining({
          items: [
            {
              panelId: 'panel-1',
              layer: 'Lettering',
              comment: 'Thoại tràn bóng',
              region: { x: 0.1, y: 0.1, w: 0.2, h: 0.05 },
            },
          ],
        }),
      ),
    );
  });

  it('Ink còn đang làm: nút Duyệt bóng thoại riêng khoá kèm tên công đoạn đang chờ (Q41)', async () => {
    const grid = makeGrid();
    grid.tasks = grid.tasks.map((item) =>
      item.pipelineStageId === 'ink'
        ? { ...item, status: 'InProgress' }
        : item.pipelineStageId === 'letter'
          ? { ...item, status: 'Submitted', assigneeUserId: 'letterer-1' }
          : item,
    );
    vi.mocked(assignmentService.getTaskGridReviewQueue).mockResolvedValue([
      { taskId: 't-letter', chapterId: 'ch-12', awaitingStageName: 'Đi nét' },
    ] as unknown as Awaited<ReturnType<typeof assignmentService.getTaskGridReviewQueue>>);

    renderTab({ taskGrid: grid });

    const approve = await screen.findByTestId('approve-lettering-btn');
    await waitFor(() => expect(approve).toBeDisabled());
    expect(screen.getByTestId('lettering-approval-block-reason')).toHaveTextContent('Đi nét');
  });

  it('chương Hậu kỳ: không có chip chế độ xem, không khoanh được', async () => {
    renderTab({
      chapter: makeChapter({
        id: 'ch-12',
        seriesId: 'ser-ksg',
        chapterNumber: 12,
        status: 'ChapterApproved',
      }),
    });
    expect(await screen.findByText('Chương đã qua duyệt — chờ Producer chốt.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Chỉ tranh' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'So với phác thảo' })).toBeNull();
  });
});
