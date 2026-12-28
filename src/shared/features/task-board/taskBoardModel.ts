import { stageKindOf } from '@/shared/features/pipeline-board/productionBoard.utils';
import type { TaskStatus } from '@/shared/ui/dashboard/statusTokens';
import type { BibleWorkCellDto, SeriesActiveTaskDto, StageTaskDto } from '@/types/pipeline';
import { buildBibleUrl, buildChapterProductionUrl } from '@/app/routePaths';
import { isMyBibleTodoCell } from '@/shared/lib/myTodos';

export type BoardScope = 'studio' | 'series';
/**
 * Cột bảng việc theo công đoạn. Trang đã nộp/đang duyệt dồn vào cột Duyệt trang; ô duyệt cả chương
 * (Review/Approved cấp chương) có cột riêng để Producer không lẫn hai cấp duyệt (Q42).
 */
export type BoardColumnId =
  | 'bible'
  | 'pencil'
  | 'ink'
  | 'color'
  | 'letter'
  | 'translate'
  | 'review'
  | 'chapterReview'
  | 'other';
export type QuickFlag = 'overdue' | 'dueWeek' | 'openCr' | 'outdated' | 'waiting';
export type BoardGroup = 'none' | 'series' | 'chapter' | 'assignee' | 'stage' | 'status';
/** Làn trạng thái của bảng việc vai sáng tác (Artist, Letterer, Editor, Writer). */
export type StatusLane = 'doing' | 'review' | 'fix' | 'done' | 'todo';
/** Lọc theo người: việc của tôi (làm hoặc duyệt), của người khác, hoặc tất cả. */
export type WhoFilter = 'all' | 'me' | 'others';
export type BoardView = 'board' | 'list';

export const BOARD_COLUMNS: readonly BoardColumnId[] = [
  'pencil',
  'ink',
  'color',
  'letter',
  'translate',
  'review',
  'chapterReview',
];
/** Công đoạn không thuộc 5 loại trên (kịch bản, tên tự đặt): chỉ hiện cột khi có việc. */
export const EXTRA_COLUMN: BoardColumnId = 'other';
/** TASK-44.4: cột Bible chỉ đọc, đứng đầu bảng và chỉ hiện khi có thẻ (thường trước Gate 1). */
export const BIBLE_COLUMN: BoardColumnId = 'bible';

const REVIEW_STATUSES: readonly string[] = ['Submitted', 'UnderReview'];
/** Công đoạn duyệt cả chương (Review, Approved) thuộc cột Duyệt cả chương dù chưa xác nhận. */
const REVIEW_STAGE = /review|kiểm duyệt|kiem duyet|approv|phê duyệt/i;

export const QUICK_FLAGS: readonly QuickFlag[] = ['overdue', 'dueWeek', 'openCr', 'outdated'];
/** Bảng vai sáng tác thêm cờ "Đang chờ công đoạn trước" (việc bị nhánh khác chặn). */
export const CREATOR_FLAGS: readonly QuickFlag[] = [...QUICK_FLAGS, 'waiting'];
export const STATUS_LANES: readonly StatusLane[] = ['doing', 'review', 'fix', 'done', 'todo'];
export const WHO_FILTERS: readonly WhoFilter[] = ['me', 'others', 'all'];
/** Làn trạng thái dùng màu ngữ nghĩa chung của bảng việc. */
export const STATUS_LANE_TONE: Record<StatusLane, TaskStatus> = {
  doing: 'doing',
  review: 'review',
  fix: 'fix',
  done: 'done',
  todo: 'todo',
};
export const BOARD_GROUPS: readonly BoardGroup[] = [
  'none',
  'series',
  'chapter',
  'assignee',
  'stage',
];

export interface BoardSeries {
  id: string;
  title: string;
  colorClass: string;
}

export interface BoardTask extends SeriesActiveTaskDto {
  seriesId: string;
  seriesTitle: string;
  seriesColorClass: string;
  columnId: BoardColumnId;
  /** Việc dịch một trang của ấn bản ngôn ngữ (không có trong lưới công đoạn). */
  languageCode?: string;
  /** Ô gốc trong lưới công đoạn của chương; có khi bảng nhúng trong tab Phân công, dùng để giao việc. */
  gridTask?: StageTaskDto;
  /** Plan 43 C2: số ngày trễ do khâu trước nộp muộn. */
  upstreamDelayDays?: number | null;
  /** TASK-44.4: thẻ Bible suy ra từ trạng thái Bible; chỉ đọc, bấm mở `href`. */
  bibleCell?: BibleWorkCellDto;
  href?: string;
}

/** Trạng thái Bible → trạng thái lưới để thẻ vào đúng làn (Draft → todo, Rework → fix, chờ khoá → review). */
const BIBLE_STATUS: Record<string, string> = {
  ArtistDesign: 'Unassigned',
  EditorLock: 'Submitted',
  WriterComplete: 'Unassigned',
  GateBlock: 'Unassigned',
};

export function boardTaskFromBibleCell(
  cell: BibleWorkCellDto,
  series: BoardSeries,
  now = Date.now(),
): BoardTask {
  const rework = cell.kind === 'ArtistDesign' && cell.status === 'ReworkRequired';
  const dueDate = cell.assignmentDueDate ?? cell.earliestWaitingDueDate ?? null;
  const chapterNumber = cell.chapterNumber ?? cell.waitingChapterNumbers[0] ?? 0;
  const href =
    cell.kind === 'GateBlock'
      ? buildChapterProductionUrl(cell.workspaceId, cell.seriesId, {
          chapterId: cell.chapterId ?? undefined,
          tab: 'pre',
        })
      : buildBibleUrl(cell.workspaceId, cell.seriesId, {
          workbench: cell.entryId,
          revisionId: cell.revisionId,
        });
  return {
    taskId: `bible:${cell.kind}:${cell.entryId ?? cell.chapterId}:${cell.revisionId ?? ''}`,
    chapterId: cell.kind === 'GateBlock' ? (cell.chapterId ?? '') : '',
    chapterNumber,
    chapterTitle: cell.chapterTitle,
    pipelineStageId: 'bible',
    stageName: 'Bible',
    stageOrder: -1,
    isApprovalGate: false,
    status: rework ? 'ReworkRequired' : BIBLE_STATUS[cell.kind],
    assigneeUserId: cell.kind === 'ArtistDesign' ? (cell.assignedArtistUserId ?? null) : null,
    assigneeName: cell.kind === 'ArtistDesign' ? (cell.assignedArtistName ?? null) : null,
    dueDate,
    isOverdue: Boolean(dueDate) && new Date(dueDate as string).getTime() < now - DAY_MS,
    openChangeRequests: 0,
    isInputOutdated: false,
    awaitingStageName: cell.kind === 'GateBlock' ? 'Bible' : null,
    seriesId: series.id,
    seriesTitle: series.title,
    seriesColorClass: series.colorClass,
    columnId: BIBLE_COLUMN,
    bibleCell: cell,
    href,
  };
}

export interface BoardFilters {
  seriesId: string | null;
  chapterId: string | null;
  stage: string | null;
  assigneeId: string | null;
  flags: QuickFlag[];
  query: string;
  /** Chỉ bảng vai sáng tác; Producer luôn 'all'. */
  who: WhoFilter;
  /** Làn trạng thái đang bật; rỗng = tất cả. */
  statuses: StatusLane[];
}

export interface BoardParams {
  filters: BoardFilters;
  view: BoardView;
  group: BoardGroup;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * `reviewByStatus` (mặc định, bảng Producer): việc đã nộp/đang duyệt dồn vào cột Kiểm duyệt. Bảng vai
 * sáng tác tắt nó vì trạng thái đã có làn riêng, thẻ ở lại cột công đoạn của mình.
 */
export function columnOf(
  task: { status: string; stageName: string; languageCode?: string },
  { reviewByStatus = true }: { reviewByStatus?: boolean } = {},
): BoardColumnId {
  if (!task.languageCode && REVIEW_STAGE.test(task.stageName)) return 'chapterReview';
  if (reviewByStatus && REVIEW_STATUSES.includes(task.status)) return 'review';
  if (task.languageCode) return 'translate';
  const kind = stageKindOf(task.stageName);
  return kind === 'script' || kind === 'other' ? 'other' : kind;
}

const ASSIGNABLE_STATUSES: readonly string[] = [
  'Unassigned',
  'Assigned',
  'InProgress',
  'ReworkRequired',
];

/**
 * Ô lưới còn giao lại được: chưa nộp, chưa duyệt. Bài đã nộp phải chờ duyệt xong. Ô lỗi thời phải
 * qua Impact Review trước, backend từ chối cả lô nếu có một ô như vậy.
 */
export function isAssignable(task: BoardTask): boolean {
  if (task.bibleCell) return false;
  return (
    Boolean(task.gridTask) &&
    !task.gridTask?.isInputOutdated &&
    ASSIGNABLE_STATUSES.includes(task.status)
  );
}

/** Thẻ đã tích còn hiện sau bộ lọc và còn giao được; thẻ bị lọc ẩn không bao giờ được giao. */
export function selectedVisibleTasks(
  visible: BoardTask[],
  selectedIds: ReadonlySet<string>,
): BoardTask[] {
  return visible.filter((task) => selectedIds.has(task.taskId) && isAssignable(task));
}

/** Làn trạng thái của một việc. Việc còn yêu cầu sửa mở mà chưa nộp lại cũng tính là Cần sửa. */
export function statusLaneOf(task: Pick<BoardTask, 'status' | 'openChangeRequests'>): StatusLane {
  switch (task.status) {
    case 'Approved':
      return 'done';
    case 'Submitted':
    case 'UnderReview':
      return 'review';
    case 'ReworkRequired':
      return 'fix';
    case 'Assigned':
    case 'InProgress':
      return task.openChangeRequests > 0 ? 'fix' : 'doing';
    default:
      return 'todo';
  }
}

/** Việc "của tôi": tôi làm, hoặc tôi là người duyệt (Editor). */
export function isMine(task: BoardTask, viewerId: string | null | undefined): boolean {
  // Thẻ Bible: backend đã tính "của tôi" theo vai Series (TASK-44.1), không theo người được giao.
  if (task.bibleCell) return isMyBibleTodoCell(task.bibleCell);
  return (
    Boolean(viewerId) && (task.assigneeUserId === viewerId || task.reviewerUserId === viewerId)
  );
}

export function boardGroupsFor(scope: BoardScope, creator: boolean): BoardGroup[] {
  return [...(creator ? (['status'] as BoardGroup[]) : []), ...BOARD_GROUPS].filter(
    (g) => scope === 'studio' || g !== 'series',
  );
}

export interface CreatorBoardOptions {
  /** Mặc định thấy việc của mình (Artist, Letterer) hay mọi việc (Editor, Writer). */
  defaultWho: WhoFilter;
}

export function readBoardParams(
  params: URLSearchParams,
  scope: BoardScope,
  lockedSeriesId?: string,
  creator?: CreatorBoardOptions,
  defaultView: BoardView = 'board',
): BoardParams {
  const knownFlags = creator ? CREATOR_FLAGS : QUICK_FLAGS;
  const flags = (params.get('flags') ?? '')
    .split(',')
    .filter((f): f is QuickFlag => (knownFlags as readonly string[]).includes(f));
  const groupParam = params.get('group');
  const allowed = boardGroupsFor(scope, Boolean(creator));
  const group = (allowed as readonly string[]).includes(groupParam ?? '')
    ? (groupParam as BoardGroup)
    : creator
      ? 'status'
      : scope === 'studio'
        ? 'series'
        : 'chapter';
  const whoParam = params.get('who');
  const who: WhoFilter = !creator
    ? 'all'
    : (WHO_FILTERS as readonly string[]).includes(whoParam ?? '')
      ? (whoParam as WhoFilter)
      : creator.defaultWho;
  const statuses = (params.get('st') ?? '')
    .split(',')
    .filter((v): v is StatusLane => (STATUS_LANES as readonly string[]).includes(v));
  const viewParam = params.get('view');
  return {
    filters: {
      seriesId: scope === 'series' ? (lockedSeriesId ?? null) : params.get('series'),
      chapterId: params.get('chapter'),
      stage: params.get('stage'),
      assigneeId: params.get('assignee'),
      flags,
      query: params.get('q') ?? '',
      who,
      statuses,
    },
    view: viewParam === 'list' ? 'list' : viewParam === 'board' ? 'board' : defaultView,
    group,
  };
}

function dueTime(task: SeriesActiveTaskDto): number | null {
  if (!task.dueDate) return null;
  const time = new Date(task.dueDate).getTime();
  return Number.isNaN(time) ? null : time;
}

export function isDueSoon(task: SeriesActiveTaskDto, now: number): boolean {
  const due = dueTime(task);
  return !task.isOverdue && due !== null && due - now <= 2 * DAY_MS;
}

function isDueThisWeek(task: SeriesActiveTaskDto, now: number): boolean {
  const due = dueTime(task);
  return due !== null && due >= now && due - now <= 7 * DAY_MS;
}

export function matchesFlag(task: SeriesActiveTaskDto, flag: QuickFlag, now: number): boolean {
  switch (flag) {
    case 'overdue':
      return task.isOverdue;
    case 'dueWeek':
      return isDueThisWeek(task, now);
    case 'openCr':
      return task.openChangeRequests > 0;
    case 'outdated':
      return task.isInputOutdated;
    case 'waiting':
      return Boolean(task.awaitingStageName) && task.status !== 'Approved';
  }
}

/** "Ch.3 tr.5", "chương 3 trang 5", "ch3 p5" → số chương/trang; phần còn lại khớp theo chữ. */
export function parseTaskQuery(query: string): {
  chapter: number | null;
  page: number | null;
  text: string;
} {
  let rest = query.trim().toLowerCase();
  const take = (pattern: RegExp): number | null => {
    const match = rest.match(pattern);
    if (!match) return null;
    rest = rest.replace(match[0], ' ');
    return Number(match[1]);
  };
  const chapter = take(/(?<![\p{L}\d])(?:chương|chapter|ch)\.?\s*(\d+)/u);
  const page = take(/(?<![\p{L}\d])(?:trang|page|tr|p)\.?\s*(\d+)/u);
  return { chapter, page, text: rest.replace(/[·,]/g, ' ').trim() };
}

export function applySelectFilters(
  tasks: BoardTask[],
  filters: BoardFilters,
  viewerId?: string | null,
): BoardTask[] {
  const { chapter, page, text } = parseTaskQuery(filters.query);
  return tasks.filter((task) => {
    if (filters.who !== 'all' && isMine(task, viewerId) !== (filters.who === 'me')) return false;
    if (filters.seriesId && task.seriesId !== filters.seriesId) return false;
    if (filters.chapterId && task.chapterId !== filters.chapterId) return false;
    if (filters.stage && task.stageName !== filters.stage) return false;
    if (filters.assigneeId && task.assigneeUserId !== filters.assigneeId) return false;
    if (chapter !== null && task.chapterNumber !== chapter) return false;
    if (page !== null && task.pageNumber !== page) return false;
    if (text) {
      const haystack = [
        task.chapterTitle,
        task.stageName,
        task.assigneeName,
        task.seriesTitle,
        task.bibleCell?.entryName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(text)) return false;
    }
    return true;
  });
}

export function applyStatusLanes(tasks: BoardTask[], statuses: StatusLane[]): BoardTask[] {
  if (statuses.length === 0) return tasks;
  return tasks.filter((task) => statuses.includes(statusLaneOf(task)));
}

export function applyFlags(tasks: BoardTask[], flags: QuickFlag[], now: number): BoardTask[] {
  if (flags.length === 0) return tasks;
  return tasks.filter((task) => flags.every((flag) => matchesFlag(task, flag, now)));
}

export function hasActiveFilters(filters: BoardFilters, scope: BoardScope): boolean {
  return Boolean(
    (scope === 'studio' && filters.seriesId) ||
    filters.chapterId ||
    filters.stage ||
    filters.assigneeId ||
    filters.flags.length > 0 ||
    filters.statuses.length > 0 ||
    filters.query.trim(),
  );
}

export function sortByDue(tasks: BoardTask[]): BoardTask[] {
  return [...tasks].sort((a, b) => {
    const da = dueTime(a);
    const db = dueTime(b);
    if (da !== db) {
      if (da === null) return 1;
      if (db === null) return -1;
      return da - db;
    }
    return compareCell(a, b);
  });
}

export function compareCell(a: BoardTask, b: BoardTask): number {
  return (
    a.seriesTitle.localeCompare(b.seriesTitle) ||
    a.chapterNumber - b.chapterNumber ||
    (a.pageNumber ?? 0) - (b.pageNumber ?? 0) ||
    a.stageOrder - b.stageOrder
  );
}

export interface BoardLane {
  key: string;
  task: BoardTask;
  tasks: BoardTask[];
}

function laneKey(task: BoardTask, group: BoardGroup): string {
  switch (group) {
    case 'none':
      return 'all';
    case 'series':
      return task.seriesId;
    case 'chapter':
      return task.chapterId;
    case 'assignee':
      return task.assigneeUserId ?? '';
    case 'stage':
      return task.stageName;
    case 'status':
      return statusLaneOf(task);
  }
}

function compareLanes(a: BoardTask, b: BoardTask, group: BoardGroup): number {
  switch (group) {
    case 'series':
      return a.seriesTitle.localeCompare(b.seriesTitle);
    case 'chapter':
      return a.seriesTitle.localeCompare(b.seriesTitle) || a.chapterNumber - b.chapterNumber;
    case 'assignee':
      if (!a.assigneeUserId || !b.assigneeUserId) {
        return Number(!a.assigneeUserId) - Number(!b.assigneeUserId);
      }
      return (a.assigneeName ?? '').localeCompare(b.assigneeName ?? '');
    case 'stage':
      return a.stageOrder - b.stageOrder || a.stageName.localeCompare(b.stageName);
    case 'status':
      return STATUS_LANES.indexOf(statusLaneOf(a)) - STATUS_LANES.indexOf(statusLaneOf(b));
    case 'none':
      return 0;
  }
}

/** Mỗi làn giữ một ô đại diện (`task`) để dựng nhãn làn. */
export function groupTasks(tasks: BoardTask[], group: BoardGroup): BoardLane[] {
  const lanes = new Map<string, BoardLane>();
  for (const task of tasks) {
    const key = laneKey(task, group);
    const lane = lanes.get(key);
    if (lane) lane.tasks.push(task);
    else lanes.set(key, { key, task, tasks: [task] });
  }
  return [...lanes.values()].sort((a, b) => compareLanes(a.task, b.task, group));
}

export interface SelectOption {
  value: string;
  label: string;
}

export function uniqueOptions<T>(
  items: T[],
  value: (item: T) => string | null | undefined,
  label: (item: T) => string,
  order: (a: T, b: T) => number,
): SelectOption[] {
  const seen = new Map<string, T>();
  for (const item of items) {
    const v = value(item);
    if (v && !seen.has(v)) seen.set(v, item);
  }
  return [...seen.entries()]
    .sort(([, a], [, b]) => order(a, b))
    .map(([v, item]) => ({ value: v, label: label(item) }));
}

const ACTION_ORDER = ['assign', 'fix', 'review', 'doing', 'done'] as const;

export function chapterWorkGroups(tasks: BoardTask[], group: 'need' | 'stage' | 'assignee') {
  const lanes = new Map<string, BoardLane>();
  for (const task of tasks) {
    const status = statusLaneOf(task);
    const action =
      !task.assigneeUserId && isAssignable(task) ? 'assign' : status === 'todo' ? 'doing' : status;
    const key =
      action === 'done' || group === 'need'
        ? action
        : group === 'stage'
          ? 'stage:' + task.pipelineStageId
          : 'assignee:' + (task.assigneeUserId ?? '');
    const lane = lanes.get(key);
    if (lane) lane.tasks.push(task);
    else lanes.set(key, { key, task, tasks: [task] });
  }
  return [...lanes.values()].sort((a, b) => {
    if (a.key === 'done' || b.key === 'done')
      return Number(a.key === 'done') - Number(b.key === 'done');
    if (group !== 'need') return compareLanes(a.task, b.task, group);
    return ACTION_ORDER.findIndex((k) => k === a.key) - ACTION_ORDER.findIndex((k) => k === b.key);
  });
}

/** Keep different deadlines, blockers and selection permissions visible even after merging. */
export function chapterWorkRows(tasks: BoardTask[]) {
  const rows = new Map<string, BoardTask[]>();
  for (const task of tasks) {
    const key =
      task.pageNumber == null || task.bibleCell
        ? task.taskId
        : JSON.stringify([
            task.pipelineStageId,
            task.stageName,
            task.languageCode,
            task.assigneeUserId,
            task.status,
            task.dueDate,
            task.isOverdue,
            task.reworkRound,
            task.reworkDueDate,
            task.awaitingStageName,
            task.isInputOutdated,
            task.gridTask?.isInputOutdated,
            isAssignable(task),
          ]);
    const row = rows.get(key);
    if (row) row.push(task);
    else rows.set(key, [task]);
  }
  return [...rows.values()];
}
