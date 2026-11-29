import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ChapterScrollReviewView } from './ChapterScrollReviewView';
import { assignmentService } from '@/services/assignment.service';
import { bibleService } from '@/services/bible.service';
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
          id: `panel-${assignment.targetEntityId}-1`,
          pageId: assignment.targetEntityId,
          panelNumber: 1,
          readingOrder: 1,
          boundingBox: '{"x":0,"y":0,"w":1,"h":0.48}',
          createdAt: '2026-11-28T00:00:00Z',
        },
        {
          id: `panel-${assignment.targetEntityId}-2`,
          pageId: assignment.targetEntityId,
          panelNumber: 2,
          readingOrder: 2,
          boundingBox: '{"x":0,"y":0.52,"w":1,"h":0.48}',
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
    vi.spyOn(chapterService, 'getChapterReadiness').mockResolvedValue({
      chapterId: 'ch-3',
      seriesId: 'ser-1',
      chapterNumber: 3,
      chapterTitle: 'Chương 3 mẫu',
      chapterStatus: 'InProduction',
      isHandedOff: false,
      status: 'STARTED',
      canStartProduction: false,
      checks: [],
      blockers: [],
      warnings: [],
      summary: { required: 1, passed: 1, remaining: 0 },
      script: {
        productionVersionId: 'sv-prod-1',
        productionVersionNumber: 3,
        scriptStatus: 'Frozen',
        isScriptFrozen: true,
        hasUnpushedDraftChanges: false,
        sceneCount: 1,
        pageCount: 4,
        panelCount: 4,
        lineCount: 4,
        unresolvedCommentsCount: 0,
        openFindingsCount: 0,
      },
      bible: {
        requiredTotal: 2,
        readyCount: 2,
        missingDefinitionCount: 0,
        missingArtCount: 0,
        pendingApprovalCount: 0,
        reworkCount: 0,
        crowdOptionalCount: 0,
        nonVisualReadyCount: 0,
        byCategory: [],
      },
      production: {
        totalTasks: 4,
        approvedTasks: 1,
        submittedTasks: 1,
        inProgressTasks: 1,
        reworkTasks: 1,
        unassignedTasks: 0,
        overdueTasks: 0,
        taskProgressPercent: 25,
        totalPages: 4,
        completedPages: 0,
        pageProgressPercent: 0,
        totalPanels: 4,
        approvedPanels: 0,
        panelProgressPercent: 0,
        stages: [],
      },
      evaluatedAt: '2026-11-29T00:00:00Z',
    });
    vi.spyOn(chapterService, 'getScriptVersion').mockResolvedValue({
      version: {
        id: 'sv-prod-1',
        versionNumber: 3,
        message: 'Bản sản xuất',
        authorUserId: 'writer-1',
        createdAt: '2026-11-25T00:00:00Z',
        lineCount: 3,
        contentHash: 'abc123',
      },
      rows: [
        { key: 'page:1', type: 'page', page: 1, panel: 0, text: '', entityId: 'p1' },
        {
          key: 'panel:1.1',
          type: 'panel',
          page: 1,
          panel: 1,
          text: 'Mở cảnh sân thượng',
          entityId: 'panel-p1-1',
        },
        {
          key: 'line:1',
          type: 'Dialogue',
          page: 1,
          panel: 1,
          label: 'Kai',
          text: 'Bắt đầu thôi!',
          refs: [{ entryId: 'entry-kai', surfaceText: 'Kai' }],
        },
        {
          key: 'panel:1.2',
          type: 'panel',
          page: 1,
          panel: 2,
          text: 'Cận cảnh thanh kiếm',
          entityId: 'panel-p1-2',
        },
        { key: 'page:2', type: 'page', page: 2, panel: 0, text: '', entityId: 'p2' },
        {
          key: 'panel:2.1',
          type: 'panel',
          page: 2,
          panel: 1,
          text: 'Con hẻm tối',
          entityId: 'panel-p2-1',
          castRevisions: [{ entryId: 'entry-alley', revisionId: 'rev-alley' }],
        },
        {
          key: 'line:2',
          type: 'Dialogue',
          page: 2,
          panel: 1,
          label: 'Lina',
          text: 'Cẩn thận phía sau!',
          refs: [{ entryId: 'entry-lina', surfaceText: 'Lina' }],
        },
      ],
    });
    vi.spyOn(bibleService, 'getBibleAtChapter').mockResolvedValue([
      {
        id: 'entry-kai',
        seriesBibleId: 'bible-1',
        category: 'Character',
        code: 'CHR-01',
        name: 'Kai',
        description: 'Kiếm sĩ trẻ',
        detailsJson: '{}',
        createdAt: '2026-11-20T00:00:00Z',
      },
      {
        id: 'entry-lina',
        seriesBibleId: 'bible-1',
        category: 'Character',
        code: 'CHR-02',
        name: 'Lina',
        description: 'Trinh sát',
        detailsJson: '{}',
        createdAt: '2026-11-20T00:00:00Z',
      },
      {
        id: 'entry-alley',
        seriesBibleId: 'bible-1',
        category: 'Location',
        code: 'LOC-01',
        name: 'Hẻm sương mù',
        description: 'Khu phố cũ',
        detailsJson: '{}',
        createdAt: '2026-11-20T00:00:00Z',
      },
    ]);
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

  it('renders 3 columns (Kịch bản | Bản vẽ | Series Bible & Nhận xét), syncs active page across columns, and highlights clicked panel via PanelFrameOverlay (TASK-394)', async () => {
    const getScriptSpy = vi.spyOn(chapterService, 'getScriptVersion');
    const getBibleSpy = vi.spyOn(bibleService, 'getBibleAtChapter');

    renderScrollView(
      '/workspaces/ws-1/series/ser-1/chapters/ch-3/review/scroll?stageId=stg-pencil&pageId=p1',
    );

    // 3 cột cùng hiện diện và tải đúng productionVersionId + bible/at-chapter/3
    const scriptCol = await screen.findByTestId('scroll-script-column');
    expect(screen.getByTestId('scroll-artwork-column')).toBeInTheDocument();
    expect(screen.getByTestId('scroll-inspector-column')).toBeInTheDocument();

    await waitFor(() => {
      expect(getScriptSpy).toHaveBeenCalledWith('ch-3', 'sv-prod-1');
      expect(getBibleSpy).toHaveBeenCalledWith('ser-1', 3);
    });

    // Cột Kịch bản dựng cây Trang → Panel → 'NHÂN VẬT: thoại' và tô sáng Trang 1
    expect(within(scriptCol).getByTestId('script-tree-page-1')).toHaveAttribute(
      'data-active',
      'true',
    );
    expect(within(scriptCol).getByText(/Bắt đầu thôi!/i)).toBeInTheDocument();

    // Bấm tab 'Series Bible' ở cột phải → chỉ hiện thực thể gắn ở Trang 1 (Kai), KHÔNG hiện Lina/Hẻm sương mù
    fireEvent.click(screen.getByTestId('scroll-right-tab-bible'));
    expect(screen.getByTestId('scroll-bible-entry-entry-kai')).toBeInTheDocument();
    expect(screen.queryByTestId('scroll-bible-entry-entry-lina')).not.toBeInTheDocument();

    // Bấm Panel 2 ở cột Kịch bản → tô viền panel bằng PanelFrameOverlay trên Trang 1
    fireEvent.click(within(scriptCol).getByTestId('script-tree-panel-1-2'));
    const p1Card = screen.getByTestId('scroll-page-card-1');
    expect(within(p1Card).getByTestId('canvas-panel-frame-2')).toHaveAttribute(
      'data-panel-selected',
      'true',
    );

    // Chuyển sang Trang 2 (phím J) → cột Kịch bản tô sáng Trang 2 & tab Series Bible đổi sang Lina + Hẻm sương mù
    fireEvent.keyDown(window, { key: 'j' });
    expect(within(scriptCol).getByTestId('script-tree-page-2')).toHaveAttribute(
      'data-active',
      'true',
    );
    expect(screen.queryByTestId('scroll-bible-entry-entry-kai')).not.toBeInTheDocument();
    expect(screen.getByTestId('scroll-bible-entry-entry-lina')).toBeInTheDocument();
    expect(screen.getByTestId('scroll-bible-entry-entry-alley')).toBeInTheDocument();

    // Bấm nút mở ngăn kéo (dưới 1280px / 768px) mở được Drawer
    fireEvent.click(screen.getByTestId('open-script-drawer-btn'));
    expect(screen.getByTestId('scroll-script-drawer')).toBeInTheDocument();
  });
});
