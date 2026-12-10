import type {
  BibleWorkCellDto,
  MyScriptChapterDto,
  MyTaskLotDto,
  MyWorkStudioDto,
  TaskGridReviewItemDto,
} from '@/types/pipeline';
import type { EditionTaskDto } from '@/services/chapter-edition.service';
import { isOpenEditionTask, isOpenTaskLot, isOpenWorkCell } from '@/shared/lib/personalWork';
import { workDaysRemaining } from '@/shared/lib/workDisplay';
import { buildTranslationDeskUrl } from '@/shared/features/language-edition/editionFlow';
import {
  buildArtistDeskUrl,
  buildBibleUrl,
  buildChapterProductionUrl,
  buildLettererDeskUrl,
  buildScriptEditorUrl,
  buildSeriesWorkBoardUrl,
  buildTaskReviewUrl,
} from '@/app/routePaths';

/**
 * CTR-02 (plan 17 §2 nguyên tắc 3): một mô hình "việc của tôi" cho cả 4 cấp.
 * Mọi màn dựng danh sách việc từ các hàm `todosFrom*` rồi chỉ khác nhau ở `filterTodos`,
 * nên số việc giữa Bàn việc, Tổng quan studio, series và chương khớp nhau.
 */

export type MyTodoKind = 'lot' | 'script' | 'review' | 'edition' | 'bible';
export type WorkBucket = 'inProgress' | 'rework' | 'toReview';
export type MyTodoDueGroup = 'overdue' | 'today' | 'week' | 'later' | 'none';

export const MY_TODO_DUE_GROUPS: readonly MyTodoDueGroup[] = [
  'overdue',
  'today',
  'week',
  'later',
  'none',
];

export interface MyTodoPagesByState {
  rework: number[];
  inProgress: number[];
  ready: number[];
  review: number[];
}

export interface MyTodo {
  key: string;
  kind: MyTodoKind;
  bucket: WorkBucket;
  workspaceId: string;
  workspaceName: string;
  role: string;
  seriesId: string;
  seriesTitle: string;
  chapterId: string;
  chapterNumber: number;
  chapterTitle?: string | null;
  brief?: string | null;
  stageName: string;
  dueDate: string | null;
  dueGroup: MyTodoDueGroup;
  isOverdue: boolean;
  /** Trang còn mở của tôi trong việc này. */
  pages: number[];
  pagesByState: MyTodoPagesByState;
  /** Các Panel bị gắn cờ cần sửa (ReworkRequired / isInputOutdated) theo từng trang trong lô. */
  flaggedTargets: Array<{ pageId: string; panelIds: string[] }>;
  /** Đích mở bàn làm việc, đúng trang đầu tiên còn mở. */
  href: string;
  waitingReview?: boolean;
  waitingPrevStage?: boolean;
  awaitingStageName?: string | null;
  isInProgress?: boolean;
  isStartable?: boolean;
  reworkCount?: number;
  startableCount?: number;
  outdatedCount?: number;
  note?: string | null;
  lot?: MyTaskLotDto;
  edition?: EditionTaskDto;
  /** kind 'bible': ô việc Bible gốc (TASK-44). Không gắn chương: `chapterId` rỗng. */
  bibleCell?: BibleWorkCellDto;
}

export interface MyTodoFilter {
  workspaceId?: string;
  seriesId?: string;
  chapterId?: string;
  role?: string;
  kind?: MyTodoKind | readonly MyTodoKind[];
}

const roleKey = (role: unknown) => String(role ?? '').toUpperCase();
const emptyPages = (): MyTodoPagesByState => ({
  rework: [],
  inProgress: [],
  ready: [],
  review: [],
});

export const todoDueGroup = (dueDate?: string | null, now = new Date()): MyTodoDueGroup => {
  if (!dueDate) return 'none';
  const date = new Date(dueDate);
  if (Number.isNaN(date.getTime())) return 'none';
  const days = workDaysRemaining(date, now);
  if (days < 0) return 'overdue';
  if (days === 0) return 'today';
  return days <= 7 ? 'week' : 'later';
};

/** Công đoạn Letter dùng bàn chữ, kể cả khi người được giao là Artist. */
export const isLettererLot = (lot: Pick<MyTaskLotDto, 'assignedRole' | 'stageName'>) => {
  const stage = (lot.stageName || '').toLowerCase();
  return (
    roleKey(lot.assignedRole) === 'LETTERER' || stage.includes('chữ') || stage.includes('letter')
  );
};

export const lotHref = (workspaceId: string, lot: MyTaskLotDto): string => {
  const role = roleKey(lot.assignedRole);
  if (role === 'WRITER')
    return buildScriptEditorUrl(workspaceId, lot.seriesId, { chapterId: lot.chapterId });
  // Việc Duyệt mở thẳng tab Duyệt trang của chương, không quay về hàng chờ cả series.
  if (role === 'EDITOR')
    return buildChapterProductionUrl(workspaceId, lot.seriesId, {
      chapterId: lot.chapterId,
      tab: 'review',
    });
  if (role === 'PRODUCER')
    return buildSeriesWorkBoardUrl(workspaceId, lot.seriesId, { chapterId: lot.chapterId });
  const cell = lot.tasks.find((c) => isOpenWorkCell(c) && c.pageNumber != null);
  const firstPage = cell?.pageNumber ?? undefined;
  if (isLettererLot(lot))
    return buildLettererDeskUrl(workspaceId, lot.seriesId, {
      chapterId: lot.chapterId,
      page: firstPage,
    });
  return buildArtistDeskUrl(workspaceId, lot.seriesId, {
    chapterId: lot.chapterId,
    page: firstPage,
    stageId: lot.pipelineStageId,
  });
};

const lotPagesByState = (lot: MyTaskLotDto): MyTodoPagesByState => {
  const pages = emptyPages();
  for (const cell of lot.tasks) {
    if (cell.pageNumber == null || cell.pageNumber <= 0) continue;
    if (cell.status === 'ReworkRequired') pages.rework.push(cell.pageNumber);
    else if (cell.status === 'InProgress') pages.inProgress.push(cell.pageNumber);
    else if (cell.status === 'Submitted' || cell.status === 'UnderReview')
      pages.review.push(cell.pageNumber);
    else if (cell.isStartable) pages.ready.push(cell.pageNumber);
  }
  return pages;
};

/** Lô lưới V3 còn mở của tôi trong một Studio. */
export const todosFromLots = (
  workspaceId: string,
  workspaceName: string,
  lots: readonly MyTaskLotDto[],
  now = new Date(),
): MyTodo[] =>
  lots.filter(isOpenTaskLot).map((lot) => {
    const open = lot.tasks.filter(isOpenWorkCell);
    const hasRework = lot.tasks.some((c) => c.status === 'ReworkRequired');
    const waitingReview = open.every((c) => ['Submitted', 'UnderReview'].includes(c.status));
    const isInProgress = lot.tasks.some((c) => c.status === 'InProgress');
    const isStartable = open.some((c) => c.isStartable);
    return {
      key: `lot-${lot.id}`,
      kind: 'lot',
      bucket: hasRework ? 'rework' : 'inProgress',
      workspaceId,
      workspaceName,
      role: roleKey(lot.assignedRole),
      seriesId: lot.seriesId,
      seriesTitle: lot.seriesTitle,
      chapterId: lot.chapterId,
      chapterNumber: lot.chapterNumber,
      chapterTitle: lot.chapterTitle,
      brief: lot.brief,
      stageName: lot.stageName,
      dueDate: lot.dueDate ?? null,
      dueGroup: todoDueGroup(lot.dueDate, now),
      isOverdue: lot.isOverdue,
      pages: open.map((c) => c.pageNumber).filter((n): n is number => n != null),
      pagesByState: lotPagesByState(lot),
      flaggedTargets: lot.tasks
        .filter(
          (c) =>
            (c.status === 'ReworkRequired' || c.isInputOutdated) &&
            Boolean(c.pageId) &&
            (c.flaggedPanelIds?.length ?? 0) > 0,
        )
        .map((c) => ({ pageId: c.pageId as string, panelIds: c.flaggedPanelIds ?? [] })),
      href: lotHref(workspaceId, lot),
      waitingReview,
      waitingPrevStage: !hasRework && !isInProgress && !waitingReview && !isStartable,
      isInProgress,
      isStartable,
      reworkCount: lot.tasks.filter((c) => c.status === 'ReworkRequired').length,
      startableCount: open.filter((c) => c.isStartable && c.status !== 'ReworkRequired').length,
      outdatedCount: open.filter((c) => c.isInputOutdated).length,
      note:
        open.find((c) => c.lastDecisionComment)?.lastDecisionComment ??
        open.find((c) => c.reopenReason)?.reopenReason,
      lot,
    };
  });

/** Chương kịch bản Writer đang giữ (không nằm trên lưới). */
export const todosFromScriptChapters = (
  workspaceId: string,
  workspaceName: string,
  chapters: readonly MyScriptChapterDto[],
  now = new Date(),
): MyTodo[] =>
  chapters.map((chapter) => {
    const dueGroup = todoDueGroup(chapter.dueDate, now);
    return {
      key: `script-${chapter.chapterId}`,
      kind: 'script',
      bucket: 'inProgress',
      workspaceId,
      workspaceName,
      role: 'WRITER',
      seriesId: chapter.seriesId,
      seriesTitle: chapter.seriesTitle,
      chapterId: chapter.chapterId,
      chapterNumber: chapter.chapterNumber,
      chapterTitle: chapter.chapterTitle,
      stageName: 'Script',
      dueDate: chapter.dueDate ?? null,
      dueGroup,
      isOverdue: dueGroup === 'overdue',
      pages: [],
      pagesByState: emptyPages(),
      flaggedTargets: [],
      href: buildScriptEditorUrl(workspaceId, chapter.seriesId, { chapterId: chapter.chapterId }),
      waitingReview: chapter.status === 'InReview',
      isInProgress: chapter.status === 'Draft',
      isStartable: chapter.status === 'Draft',
    };
  });

/** Ô chờ tôi duyệt (Editor). Hàng chờ duyệt không có hạn riêng. */
export const todosFromReviewQueue = (
  workspaceId: string,
  workspaceName: string,
  items: readonly TaskGridReviewItemDto[],
): MyTodo[] =>
  items.map((item) => ({
    key: `review-${item.taskId}`,
    kind: 'review',
    bucket: 'toReview',
    workspaceId,
    workspaceName,
    role: 'EDITOR',
    seriesId: item.seriesId,
    seriesTitle: item.seriesTitle,
    chapterId: item.chapterId,
    chapterNumber: item.chapterNumber,
    chapterTitle: item.chapterTitle,
    stageName: item.stageName,
    dueDate: null,
    dueGroup: 'none',
    isOverdue: false,
    pages: item.pageNumber != null ? [item.pageNumber] : [],
    pagesByState: { ...emptyPages(), review: item.pageNumber != null ? [item.pageNumber] : [] },
    flaggedTargets: [],
    href: buildTaskReviewUrl(workspaceId, item.seriesId, item.taskId, item.chapterId),
  }));

const BIBLE_ROLE: Record<string, string> = {
  ArtistDesign: 'ARTIST',
  EditorLock: 'EDITOR',
  WriterComplete: 'WRITER',
  GateBlock: 'PRODUCER',
};

/**
 * TASK-44.3 (plan 18 §5): ô việc Bible của tôi. Không có chương riêng (`chapterId` rỗng),
 * hạn = hạn Editor giao, nếu không có thì ngày phát hành sớm nhất của chương đang chờ (chỉ đọc).
 */
/**
 * Một ô Bible có tính là "việc của tôi" không. Dùng chung cho badge Bible ở sidebar,
 * Việc của tôi và bộ lọc "Của tôi" trên Bảng việc để số đếm khớp nhau (TASK-44.5).
 * GateBlock là chương đang chờ Bible, không phải việc của ai nên không đếm.
 */
export const isMyBibleTodoCell = (cell: BibleWorkCellDto): boolean =>
  cell.isMine && cell.kind !== 'GateBlock' && Boolean(cell.entryId);

export const todosFromBibleCells = (
  workspaceName: string,
  cells: readonly BibleWorkCellDto[],
  now = new Date(),
): MyTodo[] =>
  cells.filter(isMyBibleTodoCell).map((cell) => {
    const dueDate = cell.assignmentDueDate ?? cell.earliestWaitingDueDate ?? null;
    const dueGroup = todoDueGroup(dueDate, now);
    const rework = cell.kind === 'ArtistDesign' && cell.status === 'ReworkRequired';
    return {
      key: `bible-${cell.kind}-${cell.entryId}-${cell.revisionId ?? 'stub'}`,
      kind: 'bible',
      bucket: rework ? 'rework' : cell.kind === 'EditorLock' ? 'toReview' : 'inProgress',
      workspaceId: cell.workspaceId,
      workspaceName,
      role: BIBLE_ROLE[cell.kind],
      seriesId: cell.seriesId,
      seriesTitle: cell.seriesTitle,
      chapterId: '',
      chapterNumber: cell.waitingChapterNumbers[0] ?? 0,
      stageName: 'Bible',
      dueDate,
      dueGroup,
      isOverdue: dueGroup === 'overdue',
      pages: [],
      pagesByState: emptyPages(),
      flaggedTargets: [],
      href: buildBibleUrl(cell.workspaceId, cell.seriesId, {
        workbench: cell.entryId,
        revisionId: cell.revisionId,
      }),
      isStartable: cell.kind !== 'EditorLock',
      reworkCount: rework ? 1 : 0,
      note: rework ? cell.reworkFeedback : null,
      bibleCell: cell,
    };
  });

/** Gom việc của mọi Studio từ `GET /api/me/work`. */
export const todosFromMyWork = (studios: readonly MyWorkStudioDto[], now = new Date()): MyTodo[] =>
  studios.flatMap((s) => [
    ...todosFromLots(s.workspaceId, s.workspaceName, s.lots, now),
    ...todosFromScriptChapters(s.workspaceId, s.workspaceName, s.scriptChapters ?? [], now),
    ...todosFromReviewQueue(s.workspaceId, s.workspaceName, s.reviewQueue),
    ...todosFromBibleCells(s.workspaceName, s.bibleCells ?? [], now),
  ]);

/**
 * Việc dịch ấn bản (BR-34). Hạn chỉ lấy từ API; không có hạn thì vào nhóm "Chưa có hạn".
 * `workspaceNames` cho tên studio khi màn có nhiều studio.
 */
export const todosFromEditions = (
  editions: readonly EditionTaskDto[],
  workspaceNames: Readonly<Record<string, string>> = {},
  now = new Date(),
): MyTodo[] =>
  editions.filter(isOpenEditionTask).map((ed) => {
    const dueGroup = todoDueGroup(ed.dueDate, now);
    const rework = ed.status === 'Draft' && Boolean(ed.lastReviewComment);
    return {
      key: `edition-${ed.editionId}`,
      kind: 'edition',
      bucket: rework ? 'rework' : ed.status === 'Draft' ? 'inProgress' : 'toReview',
      workspaceId: ed.workspaceId,
      workspaceName: workspaceNames[ed.workspaceId] ?? '',
      role: 'LETTERER',
      seriesId: ed.seriesId,
      seriesTitle: ed.seriesTitle,
      chapterId: ed.chapterId,
      chapterNumber: ed.chapterNumber,
      chapterTitle: ed.chapterTitle,
      stageName: 'Translate',
      dueDate: ed.dueDate ?? null,
      dueGroup,
      isOverdue: dueGroup === 'overdue',
      pages: ed.myPageNumbers,
      pagesByState: emptyPages(),
      flaggedTargets: [],
      href: buildTranslationDeskUrl(ed.workspaceId, ed.seriesId, ed.chapterId, ed.languageCode),
      waitingReview: ed.status !== 'Draft',
      isInProgress: ed.status === 'Draft',
      note: rework ? ed.lastReviewComment : null,
      edition: ed,
    };
  });

export const filterTodos = (todos: readonly MyTodo[], filter: MyTodoFilter = {}): MyTodo[] => {
  const kinds =
    filter.kind == null ? null : Array.isArray(filter.kind) ? filter.kind : [filter.kind];
  const role = filter.role ? roleKey(filter.role) : '';
  return todos.filter(
    (todo) =>
      (!filter.workspaceId || todo.workspaceId === filter.workspaceId) &&
      (!filter.seriesId || todo.seriesId === filter.seriesId) &&
      (!filter.chapterId || todo.chapterId === filter.chapterId) &&
      (!role || todo.role === role) &&
      (!kinds || kinds.includes(todo.kind)),
  );
};

const bucketOrder: Record<WorkBucket, number> = { rework: 0, inProgress: 1, toReview: 2 };

/** Nhóm theo hạn theo thứ tự cố định, chỉ trả nhóm có việc; trong nhóm: hạn sớm trước, cần sửa trước. */
export const groupTodosByDue = (
  todos: readonly MyTodo[],
): Array<{ group: MyTodoDueGroup; items: MyTodo[] }> =>
  MY_TODO_DUE_GROUPS.map((group) => ({
    group,
    items: todos
      .filter((todo) => todo.dueGroup === group)
      .sort(
        (a, b) =>
          (a.dueDate ?? '').localeCompare(b.dueDate ?? '') ||
          bucketOrder[a.bucket] - bucketOrder[b.bucket] ||
          a.chapterNumber - b.chapterNumber,
      ),
  })).filter((entry) => entry.items.length > 0);

/** KPI chung của Bàn việc và Tổng quan studio (plan 17 §3.2 ②). Một việc có thể thuộc nhiều ô. */
export type MyTodoKpi = 'rework' | 'inProgress' | 'startable' | 'overdue';
export const MY_TODO_KPIS: readonly MyTodoKpi[] = ['rework', 'inProgress', 'startable', 'overdue'];

export const matchesTodoKpi = (todo: MyTodo, kpi: MyTodoKpi): boolean => {
  switch (kpi) {
    case 'rework':
      return todo.bucket === 'rework';
    case 'inProgress':
      return todo.bucket !== 'rework' && Boolean(todo.isInProgress);
    case 'startable':
      return todo.bucket !== 'rework' && !todo.isInProgress && Boolean(todo.isStartable);
    case 'overdue':
      return todo.isOverdue;
  }
};

export const countTodoKpis = (todos: readonly MyTodo[]): Record<MyTodoKpi, number> => ({
  rework: todos.filter((t) => matchesTodoKpi(t, 'rework')).length,
  inProgress: todos.filter((t) => matchesTodoKpi(t, 'inProgress')).length,
  startable: todos.filter((t) => matchesTodoKpi(t, 'startable')).length,
  overdue: todos.filter((t) => matchesTodoKpi(t, 'overdue')).length,
});

/**
 * Trạng thái của một việc ở Bàn việc. Mỗi việc thuộc đúng một trạng thái nên tổng các tab
 * bằng tổng việc; "quá hạn" là nhóm theo hạn, không phải trạng thái.
 */
export type MyTodoState = 'rework' | 'inProgress' | 'ready' | 'waiting';
export const MY_TODO_STATES: readonly MyTodoState[] = ['rework', 'inProgress', 'ready', 'waiting'];

export const todoState = (todo: MyTodo): MyTodoState => {
  if (todo.bucket === 'rework') return 'rework';
  if (todo.isInProgress) return 'inProgress';
  if (todo.waitingPrevStage || todo.waitingReview) return 'waiting';
  return 'ready';
};

export const countTodoStates = (todos: readonly MyTodo[]): Record<MyTodoState, number> => {
  const counts: Record<MyTodoState, number> = { rework: 0, inProgress: 0, ready: 0, waiting: 0 };
  for (const todo of todos) counts[todoState(todo)] += 1;
  return counts;
};

/** Việc có hạn từ hôm nay tới `days` ngày tới (không gồm quá hạn), hạn sớm trước. */
export const upcomingTodos = (todos: readonly MyTodo[], days = 14, now = new Date()): MyTodo[] =>
  todos
    .filter((todo) => {
      if (!todo.dueDate || todo.isOverdue) return false;
      const date = new Date(todo.dueDate);
      if (Number.isNaN(date.getTime())) return false;
      const left = workDaysRemaining(date, now);
      return left >= 0 && left <= days;
    })
    .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''));

/** Thứ tự hiển thị của MyTodoList (nhóm theo hạn), dùng khi cần cắt N dòng đầu. */
export const sortTodosForList = (todos: readonly MyTodo[]): MyTodo[] =>
  groupTodosByDue(todos).flatMap((g) => g.items);
