import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ChapterScrollReviewView } from './ChapterScrollReviewView';
import { assignmentService } from '@/services/assignment.service';
import { chapterService } from '@/services/chapter.service';
import { pageService } from '@/services/page.service';
import { pipelineService } from '@/services/pipeline.service';
import { workspaceService } from '@/services/workspace.service';

const mockArtworkCache = new Map<string, ReturnType<typeof buildMockArt>>();
const buildMockArt = (assignment: { id: string; targetEntityId: string } | null) => ({
  artworks: assignment ? [{ id: `art-${assignment.id}`, versionNumber: 1 }] : [],
  panels: assignment
    ? [
        {
          id: `panel-${assignment.targetEntityId}`,
          pageId: assignment.targetEntityId,
          panelNumber: 1,
          readingOrder: 1,
          boundingBox: '{"x":0,"y":0,"w":1,"h":1}',
          createdAt: '2026-11-28T00:00:00Z',
        },
      ]
    : [],
  pageId: assignment?.targetEntityId ?? null,
  orphans: [],
  currentId: assignment ? `art-${assignment.id}` : null,
  setCurrentId: vi.fn(),
  previousId: null,
  setPreviousId: vi.fn(),
  urls: assignment ? { [`art-${assignment.id}`]: `https://cdn.test/${assignment.id}.png` } : {},
  loading: false,
  loadError: null,
});

const emptyMockArt = buildMockArt(null);

vi.mock('../artwork-review/useSubmissionArtworks', () => ({
  useSubmissionArtworks: vi.fn((_chId, assignment) => {
    if (!assignment) return emptyMockArt;
    const cached = mockArtworkCache.get(assignment.id);
    if (cached) return cached;
    const created = buildMockArt(assignment);
    mockArtworkCache.set(assignment.id, created);
    return created;
  }),
}));

const renderScrollView = (
  initialUrl = '/workspaces/ws-1/series/ser-1/chapters/ch-3/review/scroll?stageId=stg-pencil',
) =>
  render(
    <MemoryRouter initialEntries={[initialUrl]}>
      <Routes>
        <Route
          path='/workspaces/:workspaceId/series/:seriesId/chapters/:chapterId/review/scroll'
          element={<ChapterScrollReviewView currentUserId='editor-1' onShowToast={vi.fn()} />}
        />
      </Routes>
    </MemoryRouter>,
  );

describe('ChapterScrollReviewView (TASK-387: stage tab filter & 4 page states)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(chapterService, 'getChapterById').mockResolvedValue({
      id: 'ch-3',
      seriesId: 'ser-1',
      chapterNumber: 3,
      title: 'Chương 3 mẫu',
      status: 'InProduction',
      createdAt: '2026-11-25T00:00:00Z',
    });
    vi.spyOn(pipelineService, 'getSeriesPipeline').mockResolvedValue({
      id: 'pipe-1',
      seriesId: 'ser-1',
      stages: [
        {
          id: 'stg-pencil',
          name: 'Pencil',
          slug: 'pencil',
          stageOrder: 1,
          allowedRole: 'Artist',
          isApprovalGate: true,
          isInitial: true,
          isTerminal: false,
          isEnabled: true,
        },
        {
          id: 'stg-ink',
          name: 'Ink',
          slug: 'ink',
          stageOrder: 2,
          allowedRole: 'Artist',
          isApprovalGate: false,
          isInitial: false,
          isTerminal: false,
          isEnabled: true,
        },
        {
          id: 'stg-letter',
          name: 'Letter',
          slug: 'letter',
          stageOrder: 3,
          allowedRole: 'Letterer',
          track: 'B',
          isApprovalGate: true,
          isInitial: false,
          isTerminal: false,
          isEnabled: true,
        },
      ],
    } as never);
    vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValue([
      {
        id: 'p1',
        chapterId: 'ch-3',
        pageNumber: 1,
        layoutFormat: 'Manga',
        widthPx: 1200,
        heightPx: 1800,
        dpi: 300,
        elementsCount: 0,
      },
      {
        id: 'p2',
        chapterId: 'ch-3',
        pageNumber: 2,
        layoutFormat: 'Manga',
        widthPx: 1200,
        heightPx: 1800,
        dpi: 300,
        elementsCount: 0,
      },
      {
        id: 'p3',
        chapterId: 'ch-3',
        pageNumber: 3,
        layoutFormat: 'Manga',
        widthPx: 1200,
        heightPx: 1800,
        dpi: 300,
        elementsCount: 0,
      },
      {
        id: 'p5',
        chapterId: 'ch-3',
        pageNumber: 5,
        layoutFormat: 'Manga',
        widthPx: 1200,
        heightPx: 1800,
        dpi: 300,
        elementsCount: 0,
      },
    ]);
    vi.spyOn(assignmentService, 'getTaskGrid').mockResolvedValue({
      chapterId: 'ch-3',
      stages: [],
      pages: [
        { id: 'p1', pageNumber: 1 },
        { id: 'p2', pageNumber: 2 },
        { id: 'p3', pageNumber: 3 },
        { id: 'p5', pageNumber: 5 },
      ],
      lots: [],
      tasks: [
        {
          id: 't-p1-pencil',
          pageId: 'p1',
          pipelineStageId: 'stg-pencil',
          status: 'Approved',
          assigneeUserId: 'artist-1',
          isInputOutdated: false,
          isStartable: true,
          rowVersion: 1,
        },
        {
          id: 't-p2-pencil',
          pageId: 'p2',
          pipelineStageId: 'stg-pencil',
          status: 'ReworkRequired',
          assigneeUserId: 'artist-1',
          lastDecisionComment: 'Chỉnh lại góc máy khung 1',
          isInputOutdated: false,
          isStartable: true,
          rowVersion: 1,
        },
        {
          id: 't-p3-pencil',
          pageId: 'p3',
          pipelineStageId: 'stg-pencil',
          status: 'Submitted',
          assigneeUserId: 'artist-1',
          isInputOutdated: false,
          isStartable: true,
          rowVersion: 1,
        },
        {
          id: 't-p5-pencil',
          pageId: 'p5',
          pipelineStageId: 'stg-pencil',
          status: 'InProgress',
          assigneeUserId: 'artist-1',
          isInputOutdated: false,
          isStartable: true,
          rowVersion: 1,
        },
        {
          id: 't-p1-letter',
          pageId: 'p1',
          pipelineStageId: 'stg-letter',
          status: 'Submitted',
          assigneeUserId: 'letterer-1',
          isInputOutdated: false,
          isStartable: true,
          rowVersion: 1,
        },
      ],
    });
    vi.spyOn(assignmentService, 'getChangeRequests').mockResolvedValue([
      {
        id: 'cr-p2',
        assignmentId: 't-p2-pencil',
        chapterId: 'ch-3',
        pageId: 'p2',
        pipelineStageId: 'stg-pencil',
        responsibleUserId: 'artist-1',
        createdByUserId: 'editor-1',
        description: 'Vẽ rõ biểu cảm nhân vật',
        status: 'Open',
        createdAt: '2026-11-28T00:00:00Z',
      },
    ]);
    vi.spyOn(assignmentService, 'getStageTaskSubmissions').mockResolvedValue([]);
    vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockResolvedValue([]);
    vi.spyOn(workspaceService, 'getMembers').mockResolvedValue([]);
  });

  it('renders approved, rework (+ feedback), pending (Approve + Comment), and not_submitted (empty, no buttons) states', async () => {
    const approveSpy = vi
      .spyOn(assignmentService, 'approveStageTask')
      .mockResolvedValue({ id: 't-p3-pencil', status: 'Approved' } as never);

    renderScrollView();

    // p1: Đã duyệt — không có nút Duyệt/Góp ý
    const p1 = await screen.findByTestId('scroll-page-card-1');
    expect(p1).toHaveAttribute('data-page-state', 'approved');
    expect(within(p1).getByText('Đã duyệt')).toBeInTheDocument();
    expect(within(p1).queryByTestId('scroll-page-approve-btn-1')).not.toBeInTheDocument();

    // p2: Đang sửa + danh sách góp ý — không có nút Duyệt/Góp ý
    const p2 = screen.getByTestId('scroll-page-card-2');
    expect(p2).toHaveAttribute('data-page-state', 'rework');
    expect(within(p2).getByText('Đang sửa')).toBeInTheDocument();
    expect(within(p2).getByTestId('rework-feedback-list-2')).toHaveTextContent(
      /Vẽ rõ biểu cảm nhân vật/,
    );
    expect(within(p2).queryByTestId('scroll-page-approve-btn-2')).not.toBeInTheDocument();

    // p3: Chờ duyệt — có 2 nút Duyệt và Góp ý; bấm Duyệt gọi approveStageTask
    const p3 = screen.getByTestId('scroll-page-card-3');
    expect(p3).toHaveAttribute('data-page-state', 'pending');
    expect(within(p3).getByTestId('scroll-page-comment-btn-3')).toBeInTheDocument();
    const approveBtn = within(p3).getByTestId('scroll-page-approve-btn-3');
    fireEvent.click(approveBtn);
    await waitFor(() => {
      expect(approveSpy).toHaveBeenCalledWith('ch-3', 't-p3-pencil');
    });

    // p5: Chưa nộp (InProgress) — khung trống có số trang + trạng thái, KHÔNG có nút nào
    const p5 = screen.getByTestId('scroll-page-card-5');
    expect(p5).toHaveAttribute('data-page-state', 'not_submitted');
    expect(within(p5).getByText('Đang làm')).toBeInTheDocument();
    expect(within(p5).queryAllByRole('button')).toHaveLength(0);
  });

  it('switches page filter dynamically when toggling from Pencil tab to Letter tab', async () => {
    renderScrollView();

    const p1Before = await screen.findByTestId('scroll-page-card-1');
    expect(p1Before).toHaveAttribute('data-page-state', 'approved');

    // Chuyển sang tab Duyệt Letter (cuối)
    fireEvent.click(screen.getByTestId('scroll-stage-tab-letter'));

    await waitFor(() => {
      expect(screen.getByTestId('scroll-page-card-1')).toHaveAttribute(
        'data-page-state',
        'pending',
      );
      expect(screen.getByTestId('scroll-page-card-3')).toHaveAttribute(
        'data-page-state',
        'not_submitted',
      );
    });
  });

  it('approves and advances to next pending page when clicking Approve & next pending (TASK-390)', async () => {
    // Cho cả p1 và p3 ở trạng thái Submitted để kiểm tra tự cuộn sang trang chờ tiếp
    vi.spyOn(assignmentService, 'getTaskGrid').mockResolvedValue({
      chapterId: 'ch-3',
      stages: [],
      pages: [
        { id: 'p1', pageNumber: 1 },
        { id: 'p2', pageNumber: 2 },
        { id: 'p3', pageNumber: 3 },
      ],
      lots: [],
      tasks: [
        {
          id: 't-p1-pencil',
          pageId: 'p1',
          pipelineStageId: 'stg-pencil',
          status: 'Submitted',
          assigneeUserId: 'artist-1',
          isInputOutdated: false,
          isStartable: true,
          rowVersion: 1,
        },
        {
          id: 't-p2-pencil',
          pageId: 'p2',
          pipelineStageId: 'stg-pencil',
          status: 'Approved',
          assigneeUserId: 'artist-1',
          isInputOutdated: false,
          isStartable: true,
          rowVersion: 1,
        },
        {
          id: 't-p3-pencil',
          pageId: 'p3',
          pipelineStageId: 'stg-pencil',
          status: 'Submitted',
          assigneeUserId: 'artist-1',
          isInputOutdated: false,
          isStartable: true,
          rowVersion: 1,
        },
      ],
    });
    const approveSpy = vi
      .spyOn(assignmentService, 'approveStageTask')
      .mockResolvedValue({ id: 't-p1-pencil', status: 'Approved' } as never);

    renderScrollView();

    const approveNextBtn = await screen.findByTestId('scroll-page-approve-next-btn-1');
    fireEvent.click(approveNextBtn);

    await waitFor(() => {
      expect(approveSpy).toHaveBeenCalledTimes(1);
      expect(approveSpy).toHaveBeenCalledWith('ch-3', 't-p1-pencil');
    });

    // Trang chờ kế tiếp (Trang 3) được kích hoạt trong cột phải
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Trang 3 · Pencil/i })).toBeInTheDocument();
    });
  });

  it('supports J/K/A/C keyboard shortcuts and ignores them while typing or IME composing (TASK-390)', async () => {
    const approveSpy = vi
      .spyOn(assignmentService, 'approveStageTask')
      .mockResolvedValue({ id: 't-p3-pencil', status: 'Approved' } as never);

    renderScrollView(
      '/workspaces/ws-1/series/ser-1/chapters/ch-3/review/scroll?stageId=stg-pencil&pageId=p1',
    );

    await screen.findByTestId('scroll-page-card-1');
    expect(screen.getByRole('heading', { name: /Trang 1 · Pencil/i })).toBeInTheDocument();

    // J → Trang 2, J → Trang 3, K → Trang 2, J → Trang 3
    fireEvent.keyDown(window, { key: 'j' });
    expect(screen.getByRole('heading', { name: /Trang 2 · Pencil/i })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'j' });
    expect(screen.getByRole('heading', { name: /Trang 3 · Pencil/i })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'k' });
    expect(screen.getByRole('heading', { name: /Trang 2 · Pencil/i })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'j' });
    expect(screen.getByRole('heading', { name: /Trang 3 · Pencil/i })).toBeInTheDocument();

    // Bỏ qua khi IME tiếng Việt đang gõ (isComposing = true)
    const imeEvent = new KeyboardEvent('keydown', { key: 'a', bubbles: true });
    Object.defineProperty(imeEvent, 'isComposing', { value: true });
    window.dispatchEvent(imeEvent);
    expect(approveSpy).not.toHaveBeenCalled();

    // Bỏ qua khi đang gõ trong textarea
    const summaryTextarea = screen.getByRole('textbox');
    summaryTextarea.focus();
    fireEvent.keyDown(summaryTextarea, { key: 'a' });
    expect(approveSpy).not.toHaveBeenCalled();
    summaryTextarea.blur();

    // C → bật chế độ góp ý trên Trang 3 (đang pending)
    fireEvent.keyDown(window, { key: 'c' });
    expect(screen.getByTestId('scroll-page-comment-btn-3')).toHaveClass('bg-orange-50');

    // A → duyệt Trang 3 đang chờ duyệt
    fireEvent.keyDown(window, { key: 'a' });
    await waitFor(() => {
      expect(approveSpy).toHaveBeenCalledWith('ch-3', 't-p3-pencil');
    });
  });
});
