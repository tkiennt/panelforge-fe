import { bibleCell } from '@/test/bibleCells';
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { MyWorkView } from './MyWorkView';
import { assignmentService } from '@/services/assignment.service';
import { chapterService } from '@/services/chapter.service';
import { pipelineService } from '@/services/pipeline.service';
import { workspaceService } from '@/services/workspace.service';
import { scriptLineService } from '@/services/scriptLine.service';
import { pageService } from '@/services/page.service';
import { panelService } from '@/services/panel.service';
import { bibleService } from '@/services/bible.service';
import { seriesService } from '@/services/series.service';
import { chapterEditionService } from '@/services/chapter-edition.service';

vi.mock('@/services/assignment.service', async () => {
  const actual = await vi.importActual<typeof import('@/services/assignment.service')>(
    '@/services/assignment.service',
  );
  return {
    ...actual,
    assignmentService: {
      ...actual.assignmentService,
      getMyTaskLots: vi.fn(),
      getTaskGridReviewQueue: vi.fn(),
      getTaskGrid: vi.fn(),
      startStageTask: vi.fn(),
      submitStageTasks: vi.fn(),
      withdrawStageTask: vi.fn(),
      openStageTaskReview: vi.fn(),
      releaseStageTaskReview: vi.fn(),
      approveStageTask: vi.fn(),
      requestStageTaskChanges: vi.fn(),
      getStageTaskSubmissions: vi.fn(),
    },
  };
});

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getChaptersBySeries: vi.fn(),
  },
}));

vi.mock('@/services/pipeline.service', () => ({
  pipelineService: {
    getSeriesPipeline: vi.fn(),
  },
}));

vi.mock('@/services/workspace.service', () => ({
  workspaceService: {
    getMembers: vi.fn(),
  },
}));

vi.mock('@/services/scriptLine.service', () => ({
  scriptLineService: {
    getChapterScriptLines: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('@/services/page.service', () => ({
  pageService: {
    getPagesByChapter: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('@/services/panel.service', () => ({
  panelService: {
    getPanelsByPage: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('@/services/bible.service', () => ({
  bibleService: {
    getSeriesBible: vi.fn(),
    getBibleDesignQueue: vi.fn(),
    getBibleWorkCells: vi.fn(),
  },
}));

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesById: vi.fn(),
  },
}));

vi.mock('@/services/chapter-edition.service', () => ({
  chapterEditionService: {
    getMyEditionTasks: vi.fn(),
  },
}));

describe('MyWorkView – Lát cắt 4 (Clean Cutover)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [{ id: 'chap-1', chapterNumber: 1, title: 'Chương mở đầu' }],
      totalCount: 1,
      page: 1,
      pageSize: 50,
    } as any);
    vi.mocked(pipelineService.getSeriesPipeline).mockResolvedValue({
      id: 'pipe-1',
      seriesId: 'se-1',
      stages: [{ id: 'stg-pencil', name: 'Pencil', stageOrder: 1 }],
      transitions: [],
    } as any);
    vi.mocked(workspaceService.getMembers).mockResolvedValue([
      { userId: 'u-artist', fullName: 'Minh Artist', email: 'artist@test.com', role: 'Artist' },
    ] as any);
    vi.mocked(pageService.getPagesByChapter).mockResolvedValue([]);
    vi.mocked(seriesService.getSeriesById).mockResolvedValue({
      id: 'se-1',
      title: 'Dragonball',
      format: 'Manga',
    } as any);
    vi.mocked(bibleService.getSeriesBible).mockResolvedValue({
      id: 'bible-1',
      seriesId: 'se-1',
      workspaceId: 'ws-1',
      name: 'Dragonball Bible',
      version: 1,
      entries: [],
    });
    vi.mocked(bibleService.getBibleDesignQueue).mockResolvedValue([]);
    vi.mocked(bibleService.getBibleWorkCells).mockResolvedValue([]);
    vi.mocked(chapterEditionService.getMyEditionTasks).mockResolvedValue([]);
  });

  const renderMyWork = (
    props: Partial<React.ComponentProps<typeof MyWorkView>> = {},
    url = '/workspaces/ws-1/series/se-1/my-work',
  ) =>
    render(
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/my-work'
            element={<MyWorkView currentUserId='u-artist' workspaceRole='ARTIST' {...props} />}
          />
        </Routes>
      </MemoryRouter>,
    );

  it('Writer Overview dùng dữ liệu thật, tiếp tục chương đến hạn gần nhất và tổng hợp Bible collaboration', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [
        {
          id: 'chap-old',
          seriesId: 'se-1',
          chapterNumber: 1,
          title: 'Khởi đầu',
          versionVector: 1,
          createdAt: '2026-11-01T08:00:00Z',
          updatedAt: '2026-11-10T08:00:00Z',
          pagesCount: 3,
          scriptStatus: 'Draft',
          isScriptFrozen: false,
        },
        {
          id: 'chap-latest',
          seriesId: 'se-1',
          chapterNumber: 2,
          title: 'Hành trình mở ra',
          versionVector: 3,
          createdAt: '2026-11-02T08:00:00Z',
          updatedAt: '2026-11-25T09:30:00Z',
          targetReleaseDate: '2026-12-31',
          pagesCount: 13,
          outline: 'Goku cùng Bulma lên đường vào Thành phố.',
          scriptStatus: 'Draft',
          isScriptFrozen: false,
        },
      ],
      totalCount: 2,
      pageIndex: 1,
      pageSize: 50,
      totalPages: 1,
    });
    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([
      {
        id: 'lot-writer',
        seriesId: 'se-1',
        seriesTitle: 'Dragonball',
        chapterId: 'chap-latest',
        chapterNumber: 2,
        chapterTitle: 'Hành trình mở ra',
        pipelineStageId: 'script-stage',
        stageName: 'Script',
        stageOrder: 1,
        assignedRole: 'Writer',
        status: 'Active',
        isOverdue: false,
        tasks: [],
      },
    ]);
    vi.mocked(bibleService.getSeriesBible).mockResolvedValue({
      id: 'bible-1',
      seriesId: 'se-1',
      workspaceId: 'ws-1',
      name: 'Dragonball Bible',
      version: 1,
      entries: [
        {
          id: 'bulma',
          seriesBibleId: 'bible-1',
          category: 'Character',
          code: 'CHAR-BULMA',
          name: 'Bulma',
          description: '',
          detailsJson: '{}',
          createdAt: '2026-11-01T00:00:00Z',
          isStub: true,
        },
      ],
    });
    vi.mocked(bibleService.getBibleDesignQueue).mockResolvedValue([
      {
        entryId: 'yamcha',
        code: 'CHAR-YAMCHA',
        name: 'Yamcha',
        category: 'Character',
        revisionId: 'rev-yamcha',
        reviewStatus: 'Draft',
        variantLabel: 'Mặc định',
        versionNumber: 2,
        updatedAt: '2026-11-26T00:00:00Z',
      },
    ]);

    renderMyWork(
      { currentUserId: 'u-writer', workspaceRole: 'WRITER' },
      '/workspaces/ws-1/series/se-1/my-work',
    );

    expect(await screen.findByTestId('writer-workspace-overview')).toBeInTheDocument();
    // Cùng tiêu đề với mục sidebar và màn của Artist/Letterer.
    expect(screen.getByRole('heading', { level: 1, name: 'Việc của tôi' })).toBeInTheDocument();
    expect(screen.getAllByText('Chương 2: Hành trình mở ra').length).toBeGreaterThan(0);
    expect(screen.getByText('Goku cùng Bulma lên đường vào Thành phố.')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByTestId('writer-metric-writing')).toHaveTextContent('2');
      expect(screen.getByTestId('writer-metric-collaborating')).toHaveTextContent('0');
      expect(screen.getByText('1 nhân vật cần bổ sung brief thiết kế')).toBeInTheDocument();
      expect(screen.getByText('Yamcha')).toBeInTheDocument();
    });
    expect(
      document.querySelector('a[href*="script/editor?chapterId=chap-latest"]'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Model Sheet')).not.toBeInTheDocument();
  });

  it('opens the Writer revision view with a clear empty state', async () => {
    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([]);
    renderMyWork(
      { currentUserId: 'u-writer', workspaceRole: 'WRITER' },
      '/workspaces/ws-1/series/se-1/my-work?view=feedback',
    );
    expect(await screen.findByText('Bạn không có yêu cầu chỉnh sửa đang mở.')).toBeVisible();
    expect(screen.queryByTestId('writer-workspace-overview')).not.toBeInTheDocument();
  });

  it('Artist xuyên chương mở Artist Desk thay vì hiện nút Bắt đầu thừa, và vẫn nộp ô đang làm', async () => {
    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([
      {
        id: 'lot-1',
        seriesId: 'se-1',
        seriesTitle: 'Đốm Lửa Trường Sinh',
        chapterId: 'chap-1',
        chapterNumber: 1,
        chapterTitle: 'Chương mở đầu',
        pipelineStageId: 'stg-pencil',
        stageName: 'Pencil',
        stageOrder: 1,
        assignedRole: 'Artist',
        brief: 'Vẽ chì trang 1-2',
        status: 'Active',
        isOverdue: false,
        tasks: [
          {
            id: 'cell-start',
            pageId: 'p-1',
            pageNumber: 1,
            status: 'Assigned',
            isStartable: true,
            isInputOutdated: false,
          },
          {
            id: 'cell-submit',
            pageId: 'p-2',
            pageNumber: 2,
            status: 'InProgress',
            isStartable: true,
            isInputOutdated: false,
          },
        ],
      },
    ]);
    vi.mocked(assignmentService.startStageTask).mockResolvedValue({} as any);
    vi.mocked(assignmentService.submitStageTasks).mockResolvedValue([] as any);

    renderMyWork();

    expect((await screen.findAllByText('Vẽ chì trang 1-2')).length).toBeGreaterThan(0);
    expect(assignmentService.getTaskGridReviewQueue).not.toHaveBeenCalled();

    // Việc của chính mình không lặp lại dòng "Người nhận".
    expect(screen.getByTestId('grid-lots-list')).not.toHaveTextContent('Người nhận');
    expect(screen.getByTestId('lot-open-artist-desk')).toBeInTheDocument();
    expect(screen.queryByTestId('start-lot-cell-cell-start')).not.toBeInTheDocument();
    expect(document.querySelector('a[href*="/artist/desk?chapterId=chap-1"]')).toBeInTheDocument();
    expect(assignmentService.startStageTask).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('submit-lot-cell-cell-submit'));
    await waitFor(() => {
      expect(assignmentService.submitStageTasks).toHaveBeenCalledWith('chap-1', ['cell-submit']);
    });
  });

  it('Artist Overview dùng cùng bố cục studio với Writer: số liệu, thẻ tiếp tục, panel chỉnh sửa & thiết kế', async () => {
    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([
      {
        id: 'lot-1',
        seriesId: 'se-1',
        seriesTitle: 'Dragonball',
        chapterId: 'chap-1',
        chapterNumber: 1,
        chapterTitle: 'Khởi đầu',
        pipelineStageId: 'stg-pencil',
        stageName: 'Pencil',
        stageOrder: 1,
        assignedRole: 'Artist',
        status: 'Active',
        isOverdue: false,
        tasks: [
          {
            id: 'cell-rework',
            pageId: 'p-3',
            pageNumber: 3,
            status: 'ReworkRequired',
            isStartable: true,
            isInputOutdated: false,
            lastDecisionComment: 'Sửa phối cảnh khung 2',
          },
        ],
      },
    ]);
    vi.mocked(bibleService.getBibleDesignQueue).mockResolvedValue([
      {
        entryId: 'goku',
        code: 'CHAR-GOKU',
        name: 'Goku',
        category: 'Character',
        revisionId: 'rev-goku',
        reviewStatus: 'Draft',
        assignedArtistUserId: 'u-artist',
        updatedAt: '2026-11-26T00:00:00Z',
        waitingChapterNumbers: [1],
      },
    ]);

    renderMyWork();

    expect(await screen.findByTestId('artist-continue-production')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByTestId('artist-metric-revisions')).toHaveTextContent('1');
      expect(screen.getByTestId('artist-metric-design')).toHaveTextContent('1');
    });
    expect(screen.getByTestId('artist-continue-production')).toHaveTextContent(
      'Chương 1: Khởi đầu',
    );
    expect(screen.getByTestId('lot-cell-rework-comment-cell-rework')).toHaveTextContent(
      'Sửa phối cảnh khung 2',
    );
    expect(document.querySelector('a[href*="taskId=cell-rework"]')).toBeInTheDocument();
    expect(document.querySelector('a[href*="bible?workbench=goku"]')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Công việc' })).toBeInTheDocument();
  });

  it('tab Series Bible chỉ hiện việc được giao và mở thẳng thời kỳ đang chờ duyệt', async () => {
    const assigned = {
      entryId: 'goku',
      code: 'CHAR-GOKU',
      name: 'Goku',
      category: 'Character',
      revisionId: 'rev-goku-2',
      stageName: 'Thời kỳ 2',
      reviewStatus: 'ConceptSubmitted',
      assignedArtistUserId: 'u-artist',
      updatedAt: '2026-11-26T00:00:00Z',
    } as const;
    vi.mocked(bibleService.getBibleDesignQueue).mockResolvedValue([
      assigned,
      {
        ...assigned,
        revisionId: 'rev-goku-1',
        stageName: 'Thời kỳ 1',
        assignedArtistUserId: 'u-other',
      },
    ]);
    renderMyWork();
    fireEvent.click(await screen.findByRole('button', { name: /Series Bible/ }));
    expect(await screen.findByRole('heading', { name: 'Goku · Thời kỳ 2' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Goku · Thời kỳ 1' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xem bản đã nộp' })).toHaveAttribute(
      'href',
      '/workspaces/ws-1/series/se-1/bible?workbench=goku&revisionId=rev-goku-2',
    );
    expect(bibleService.getBibleDesignQueue).toHaveBeenCalledWith('se-1', {
      assignedToMe: true,
      includeCompleted: true,
    });
  });

  it('Editor đọc hàng chờ duyệt từ getTaskGridReviewQueue và khoá tự duyệt theo BR-06', async () => {
    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([]);
    vi.mocked(assignmentService.getTaskGridReviewQueue).mockResolvedValue([
      {
        taskId: 'cell-rev-1',
        currentSubmissionId: 'sub-1',
        seriesId: 'se-1',
        seriesTitle: 'Đốm Lửa Trường Sinh',
        chapterId: 'chap-1',
        chapterNumber: 1,
        pipelineStageId: 'stg-pencil',
        stageName: 'Pencil',
        pageId: 'p-1',
        pageNumber: 1,
        status: 'Submitted',
        assigneeUserId: 'u-artist',
        attemptNumber: 1,
        submittedAt: '2026-11-14T09:00:00Z',
      },
      {
        taskId: 'cell-rev-self',
        seriesId: 'se-1',
        seriesTitle: 'Đốm Lửa Trường Sinh',
        chapterId: 'chap-1',
        chapterNumber: 1,
        pipelineStageId: 'stg-ink',
        stageName: 'Ink',
        pageId: 'p-2',
        pageNumber: 2,
        status: 'Submitted',
        assigneeUserId: 'u-editor',
        attemptNumber: 1,
        submittedAt: '2026-11-14T09:30:00Z',
      },
    ]);
    vi.mocked(assignmentService.approveStageTask).mockResolvedValue({} as any);

    renderMyWork({ currentUserId: 'u-editor', workspaceRole: 'EDITOR' });

    expect(await screen.findByTestId('grid-review-card-cell-rev-1')).toBeInTheDocument();
    expect(screen.getByTestId('self-review-locked-cell-rev-self')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('approve-grid-task-cell-rev-1'));
    await waitFor(() => {
      expect(assignmentService.approveStageTask).toHaveBeenCalledWith(
        'chap-1',
        'cell-rev-1',
        'sub-1',
      );
    });
  });

  it('TASK-44.3: Editor thấy khối Chờ khoá Canon từ ô việc Bible của series', async () => {
    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([]);
    vi.mocked(assignmentService.getTaskGridReviewQueue).mockResolvedValue([]);
    vi.mocked(bibleService.getBibleWorkCells).mockResolvedValue([
      bibleCell({
        kind: 'EditorLock',
        seriesId: 'se-1',
        workspaceId: 'ws-1',
        entryId: 'e2',
        revisionId: 'r2',
        entryName: 'GOKU',
        stageName: 'Thiếu niên',
        status: 'ConceptSubmitted',
        waitingChapterNumbers: [3],
      }),
      bibleCell({ seriesId: 'se-1' }),
    ]);

    renderMyWork({ currentUserId: 'u-editor', workspaceRole: 'EDITOR' });

    const panel = await screen.findByRole('region', { name: 'Chờ khoá Canon' });
    expect(bibleService.getBibleWorkCells).toHaveBeenCalledWith('se-1', true);
    expect(panel).toHaveTextContent('GOKU · Thiếu niên');
    expect(panel).toHaveTextContent('Chương đang chờ: 3');
    expect(panel).not.toHaveTextContent('Goku');
    expect(within(panel).getByRole('link')).toHaveAttribute(
      'href',
      '/workspaces/ws-1/series/se-1/bible?workbench=e2&revisionId=r2',
    );
  });

  it('Q35 / BR-39: thẻ duyệt chỉ gửi trả sửa khi đã chọn khung và nhận xét từng khung', async () => {
    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([]);
    vi.mocked(assignmentService.getTaskGridReviewQueue).mockResolvedValue([
      {
        taskId: 'cell-rev-1',
        seriesId: 'se-1',
        seriesTitle: 'Đốm Lửa Trường Sinh',
        chapterId: 'chap-1',
        chapterNumber: 1,
        pipelineStageId: 'stg-pencil',
        stageName: 'Pencil',
        pageId: 'p-1',
        pageNumber: 1,
        status: 'Submitted',
        assigneeUserId: 'u-artist',
        attemptNumber: 1,
        submittedAt: '2026-11-14T09:00:00Z',
      },
    ]);
    vi.mocked(panelService.getPanelsByPage).mockResolvedValue([
      { id: 'panel-1', pageId: 'p-1', panelNumber: 1, readingOrder: 1 },
      { id: 'panel-2', pageId: 'p-1', panelNumber: 2, readingOrder: 2 },
    ] as any);
    vi.mocked(assignmentService.requestStageTaskChanges).mockResolvedValue({} as any);

    renderMyWork({ currentUserId: 'u-editor', workspaceRole: 'EDITOR' });

    fireEvent.click(await screen.findByTestId('reject-grid-task-toggle-cell-rev-1'));
    const confirmBtn = screen.getByTestId('confirm-reject-grid-task-cell-rev-1');
    expect(
      await screen.findByTestId('work-card-change-items-cell-rev-1-blocker'),
    ).toHaveTextContent('Chọn ít nhất một khung cần sửa.');
    expect(confirmBtn).toBeDisabled();

    fireEvent.click(await screen.findByRole('checkbox', { name: 'Khung 1' }));
    expect(confirmBtn).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Nhận xét khung 1'), {
      target: { value: 'Tay nhân vật bị lệch' },
    });
    expect(confirmBtn).toBeEnabled();
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(assignmentService.requestStageTaskChanges).toHaveBeenCalledWith(
        'chap-1',
        'cell-rev-1',
        {
          items: [{ panelId: 'panel-1', layer: 'Artwork', comment: 'Tay nhân vật bị lệch' }],
          comment: null,
          reworkDueDate: expect.any(String),
        },
      );
    });
  });

  it('Chương chưa có ô lưới V3 thì hiện trạng thái trống', async () => {
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'chap-1',
      stages: [],
      pages: [],
      tasks: [],
      lots: [],
    });

    renderMyWork({}, '/workspaces/ws-1/series/se-1/my-work?chapterId=chap-1');

    await waitFor(() => expect(assignmentService.getTaskGrid).toHaveBeenCalledWith('chap-1'));
    expect(await screen.findByTestId('my-work-empty')).toBeInTheDocument();
  });

  it('Hiện lastDecisionComment trên ô ReworkRequired, "Lần nộp #N" khi attemptCount > 0, và nút Rút bài cho ô Submitted kèm refetch / xử lý 409', async () => {
    const onShowToast = vi.fn();
    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([
      {
        id: 'lot-rework-withdraw',
        seriesId: 'se-1',
        seriesTitle: 'Đốm Lửa Trường Sinh',
        chapterId: 'chap-1',
        chapterNumber: 1,
        chapterTitle: 'Chương mở đầu',
        pipelineStageId: 'stg-pencil',
        stageName: 'Pencil',
        stageOrder: 1,
        assignedRole: 'Artist',
        brief: 'Vẽ chì lô 1',
        status: 'Active',
        isOverdue: false,
        tasks: [
          {
            id: 'cell-rework',
            pageId: 'p-1',
            pageNumber: 1,
            status: 'ReworkRequired',
            isStartable: true,
            isInputOutdated: false,
            lastDecisionComment: 'Cần chỉnh lại tỷ lệ đầu nhân vật ở khung 2',
            attemptCount: 2,
          },
          {
            id: 'cell-submitted',
            pageId: 'p-2',
            pageNumber: 2,
            status: 'Submitted',
            isStartable: false,
            isInputOutdated: false,
            attemptCount: 1,
          },
        ],
      },
    ]);

    const conflictErr: any = new Error(
      'Editor đang mở duyệt ô này nên không rút được; nhờ Editor trả bài hoặc nhả khoá duyệt.',
    );
    conflictErr.status = 409;
    vi.mocked(assignmentService.withdrawStageTask)
      .mockRejectedValueOnce(conflictErr)
      .mockResolvedValueOnce({ id: 'cell-submitted', status: 'InProgress' } as any);

    renderMyWork({ onShowToast });

    expect(await screen.findByTestId('lot-cell-rework-comment-cell-rework')).toHaveTextContent(
      'Cần chỉnh lại tỷ lệ đầu nhân vật ở khung 2',
    );
    expect(screen.getByTestId('lot-cell-attempt-cell-rework')).toHaveTextContent('Lần nộp #2');
    expect(screen.getByTestId('lot-cell-attempt-cell-submitted')).toHaveTextContent('Lần nộp #1');

    // Lần 1: BE trả 409 -> hiện đúng message BE, không báo thành công giả, vẫn refetch danh sách
    fireEvent.click(screen.getByTestId('withdraw-lot-cell-cell-submitted'));
    await waitFor(() => {
      expect(assignmentService.withdrawStageTask).toHaveBeenCalledWith('chap-1', 'cell-submitted');
      expect(onShowToast).toHaveBeenCalledWith(
        'Không thể rút bài',
        'Editor đang mở duyệt ô này nên không rút được; nhờ Editor trả bài hoặc nhả khoá duyệt.',
      );
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Editor đang mở duyệt ô này nên không rút được; nhờ Editor trả bài hoặc nhả khoá duyệt.',
    );
    expect(assignmentService.getMyTaskLots).toHaveBeenCalledTimes(2);

    // Lần 2: BE trả 200 OK -> báo Đã rút bài và cập nhật ô trực tiếp từ DTO trả về
    fireEvent.click(screen.getByTestId('withdraw-lot-cell-cell-submitted'));
    await waitFor(() => {
      expect(onShowToast).toHaveBeenCalledWith('Đã rút bài', 'Phác thảo · Trang 2');
      expect(screen.queryByTestId('withdraw-lot-cell-cell-submitted')).not.toBeInTheDocument();
    });
    expect(assignmentService.getMyTaskLots).toHaveBeenCalledTimes(2);
  });

  it('Khoá nút trên thẻ review đang UnderReview bởi người khác và cho Producer bấm Gỡ khoá duyệt', async () => {
    vi.mocked(workspaceService.getMembers).mockResolvedValue([
      { userId: 'u-artist', fullName: 'Minh Artist', email: 'artist@test.com', role: 'Artist' },
      { userId: 'u-editor-other', fullName: 'Lan Editor', email: 'lan@test.com', role: 'Editor' },
    ] as any);
    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([]);
    vi.mocked(assignmentService.getTaskGridReviewQueue).mockResolvedValue([
      {
        taskId: 'cell-locked',
        seriesId: 'se-1',
        seriesTitle: 'Đốm Lửa Trường Sinh',
        chapterId: 'chap-1',
        chapterNumber: 1,
        pipelineStageId: 'stg-pencil',
        stageName: 'Pencil',
        pageId: 'p-1',
        pageNumber: 1,
        status: 'UnderReview',
        assigneeUserId: 'u-artist',
        reviewerUserId: 'u-editor-other',
        attemptNumber: 1,
        submittedAt: '2026-11-15T10:00:00Z',
      },
    ]);
    vi.mocked(assignmentService.releaseStageTaskReview).mockResolvedValue({
      id: 'cell-locked',
      status: 'Submitted',
    } as any);

    renderMyWork({ currentUserId: 'u-producer', workspaceRole: 'PRODUCER' });

    expect(await screen.findByTestId('locked-by-reviewer-cell-locked')).toHaveTextContent(
      'Lan Editor đang duyệt',
    );
    expect(screen.getByTestId('approve-grid-task-cell-locked')).toBeDisabled();
    expect(screen.getByTestId('reject-grid-task-toggle-cell-locked')).toBeDisabled();

    fireEvent.click(screen.getByTestId('force-release-review-cell-locked'));
    fireEvent.change(await screen.findByTestId('release-review-reason'), {
      target: { value: 'Lan nghỉ ốm hôm nay' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Thu hồi khoá' }));
    await waitFor(() => {
      expect(assignmentService.releaseStageTaskReview).toHaveBeenCalledWith(
        'chap-1',
        'cell-locked',
        'Lan nghỉ ốm hôm nay',
      );
      expect(assignmentService.getTaskGridReviewQueue).toHaveBeenCalledTimes(2);
    });
  });

  it('TASK-381.4: hiển thị số Panel cần sửa (Panel 2, 4) trên thẻ ô ReworkRequired có flaggedPanelIds và giữ nguyên khi rỗng', async () => {
    vi.mocked(panelService.getPanelsByPage).mockResolvedValue([
      { id: 'panel-1', pageId: 'p-1', panelNumber: 1, readingOrder: 1 },
      { id: 'panel-2', pageId: 'p-1', panelNumber: 2, readingOrder: 2 },
      { id: 'panel-4', pageId: 'p-1', panelNumber: 4, readingOrder: 4 },
    ] as any);
    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([
      {
        id: 'lot-rework',
        seriesId: 'se-1',
        seriesTitle: 'Đốm Lửa Trường Sinh',
        chapterId: 'chap-1',
        chapterNumber: 1,
        chapterTitle: 'Chương mở đầu',
        pipelineStageId: 'stg-pencil',
        stageName: 'Pencil',
        stageOrder: 1,
        assignedRole: 'Artist',
        status: 'Active',
        isOverdue: false,
        tasks: [
          {
            id: 'cell-flagged',
            pageId: 'p-1',
            pageNumber: 1,
            status: 'ReworkRequired',
            isStartable: true,
            isInputOutdated: false,
            flaggedPanelIds: ['panel-4', 'panel-2'],
          },
          {
            id: 'cell-whole-page',
            pageId: 'p-2',
            pageNumber: 2,
            status: 'ReworkRequired',
            isStartable: true,
            isInputOutdated: false,
            flaggedPanelIds: [],
          },
        ],
      },
    ]);

    renderMyWork();

    await waitFor(() => {
      expect(screen.getByTestId('lot-cell-flagged-panels-cell-flagged')).toHaveTextContent(
        'Panel 2, 4',
      );
    });
    expect(screen.queryByTestId('lot-cell-flagged-panels-cell-whole-page')).not.toBeInTheDocument();
  });

  it('Plan 16 LTD-12: việc Dịch của Letterer hiện ngay sau thẻ Đặt chữ cùng chương và mở bàn ở chế độ dịch', async () => {
    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([
      {
        id: 'lot-letter',
        seriesId: 'se-1',
        seriesTitle: 'Dragonball',
        chapterId: 'chap-1',
        chapterNumber: 1,
        chapterTitle: null,
        pipelineStageId: 'stg-letter',
        stageName: 'Letter',
        stageOrder: 6,
        assignedRole: 'Letterer',
        status: 'Active',
        isOverdue: false,
        tasks: [
          {
            id: 'cell-1',
            pageId: 'p-1',
            pageNumber: 1,
            status: 'Assigned',
            isStartable: true,
            isInputOutdated: false,
          },
        ],
      },
    ] as any);
    const edition = (over: Record<string, unknown>) => ({
      editionId: 'ed-1',
      chapterId: 'chap-1',
      chapterNumber: 1,
      seriesId: 'se-1',
      seriesTitle: 'Dragonball',
      workspaceId: 'ws-1',
      languageCode: 'en',
      originalLanguage: 'vi',
      status: 'Draft',
      isSourceOutdated: false,
      pageCount: 3,
      isLead: true,
      myPageNumbers: [2, 3],
      ...over,
    });
    vi.mocked(chapterEditionService.getMyEditionTasks).mockResolvedValue([
      edition({}),
      edition({ editionId: 'ed-other-ws', workspaceId: 'ws-2' }),
      edition({ editionId: 'ed-done', chapterId: 'chap-9', chapterNumber: 9, status: 'Approved' }),
    ] as any);

    renderMyWork({ workspaceRole: 'LETTERER', currentUserId: 'u-letterer' });

    const card = await screen.findByTestId('edition-task-card-ed-1');
    expect(card).toHaveTextContent('Dịch · EN');
    expect(card).toHaveTextContent('Đang dịch');
    expect(screen.getByTestId('task-lot-card-lot-letter').nextElementSibling).toBe(card);
    expect(screen.getByTestId('edition-task-open-ed-1').getAttribute('href')).toContain(
      'chapter=chap-1&page=2&lang=en',
    );
    expect(screen.queryByTestId('edition-task-card-ed-other-ws')).not.toBeInTheDocument();
    expect(screen.queryByTestId('edition-task-card-ed-done')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Của tôi\s*2/ })).toBeInTheDocument();
  });
});
