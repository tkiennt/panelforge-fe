import type { ChapterDto } from '@/services/chapter.service';
import type { StageCounts } from '@/shared/ui/dashboard/StageStackBar';
import { isMine, statusLaneOf, type BoardTask } from '@/shared/features/task-board/taskBoardModel';

/**
 * CTR-04 (plan 17 §3.4): số liệu Tổng quan series của Writer, Artist, Letterer.
 * Đọc chung ô việc với Bảng việc series (`useTaskBoardData`, Q4) nên phần của tôi, người đang giữ
 * và tiến độ khớp với bảng việc.
 */

/** Chương đã phát hành hoặc lưu trữ không còn việc sản xuất. */
const CLOSED_CHAPTERS = new Set(['HandedOffAndPublished', 'Archived']);
/** Q6: Artist, Letterer chỉ đọc chương đã duyệt. */
export const APPROVED_CHAPTER_STATUSES: ReadonlySet<string> = new Set([
  'ChapterApproved',
  'HandedOffAndPublished',
]);

export type ChapterWaiting =
  /** Chương còn ở Tiền SX: chờ kịch bản được duyệt. */
  | { kind: 'script' }
  /** Ô của tôi chờ công đoạn trước; `holders` là người đang giữ công đoạn đó. */
  | { kind: 'stage'; stage: string; holders: string[]; unassigned: boolean }
  /** Ô của tôi đã nộp, chờ duyệt. */
  | { kind: 'review'; reviewers: string[] }
  /** Có ô của tôi làm được ngay. */
  | { kind: 'mine' }
  | { kind: 'none' };

export interface ContributorChapterRow {
  chapterId: string;
  chapterNumber: number;
  title: string | null;
  status: string;
  pageCount: number;
  mine: StageCounts;
  myTotal: number;
  waiting: ChapterWaiting;
  dueDate: string | null;
  /** Hạn lấy từ ô của tôi (không thì là ngày phát hành dự kiến của chương). */
  dueIsMine: boolean;
  isOverdue: boolean;
}

export interface StageProgressRow {
  stageId: string;
  stageName: string;
  stageOrder: number;
  counts: StageCounts;
}

const isTranslation = (task: BoardTask) => Boolean(task.languageCode);
const isOpen = (task: BoardTask) => task.status !== 'Approved' && task.status !== 'Cancelled';

const emptyCounts = (): Required<StageCounts> => ({
  done: 0,
  review: 0,
  doing: 0,
  fix: 0,
  todo: 0,
});

const countLanes = (tasks: readonly BoardTask[]): Required<StageCounts> => {
  const counts = emptyCounts();
  for (const task of tasks) counts[statusLaneOf(task)] += 1;
  return counts;
};

const unique = (values: Array<string | null | undefined>): string[] =>
  Array.from(new Set(values.filter((v): v is string => Boolean(v && v.trim()))));

const earliest = (dates: Array<string | null | undefined>): string | null =>
  dates
    .filter((d): d is string => Boolean(d) && !Number.isNaN(new Date(d as string).getTime()))
    .sort((a, b) => new Date(a).getTime() - new Date(b).getTime())[0] ?? null;

function waitingOf(
  chapter: ChapterDto,
  chapterTasks: readonly BoardTask[],
  myTasks: readonly BoardTask[],
): ChapterWaiting {
  if (!chapter.status || chapter.status === 'PreProduction') return { kind: 'script' };
  const myOpen = myTasks.filter(isOpen);

  const blocked = myOpen.filter((t) => t.awaitingStageName);
  const actionable = myOpen.filter(
    (t) => !t.awaitingStageName && !['Submitted', 'UnderReview'].includes(String(t.status)),
  );
  if (actionable.length > 0) return { kind: 'mine' };

  if (blocked.length > 0) {
    const stage = blocked[0].awaitingStageName as string;
    const pages = new Set(blocked.map((t) => t.pageId).filter(Boolean));
    const upstream = chapterTasks.filter(
      (t) =>
        t.stageName === stage &&
        isOpen(t) &&
        (!t.pageId || pages.size === 0 || pages.has(t.pageId)),
    );
    return {
      kind: 'stage',
      stage,
      holders: unique(upstream.map((t) => t.assigneeName)),
      unassigned: upstream.some((t) => !t.assigneeUserId),
    };
  }

  if (myOpen.length > 0)
    return { kind: 'review', reviewers: unique(myOpen.map((t) => t.reviewerName)) };

  // Không còn ô mở của tôi: chương đang ở công đoạn sớm nhất còn việc mở (không tính việc dịch).
  const open = chapterTasks.filter((t) => isOpen(t) && !isTranslation(t));
  if (open.length === 0) return { kind: 'none' };
  const firstOrder = Math.min(...open.map((t) => t.stageOrder));
  const current = open.filter((t) => t.stageOrder === firstOrder);
  return {
    kind: 'stage',
    stage: current[0].stageName,
    holders: unique(current.map((t) => t.assigneeName)),
    unassigned: current.some((t) => !t.assigneeUserId),
  };
}

/** Chương còn đang làm, mỗi dòng có phần của tôi, đang chờ ai và hạn. */
export function buildChapterRows(
  chapters: readonly ChapterDto[],
  tasks: readonly BoardTask[],
  viewerId: string | null | undefined,
  now = Date.now(),
): ContributorChapterRow[] {
  return chapters
    .filter((c) => !CLOSED_CHAPTERS.has(String(c.status ?? '')))
    .sort((a, b) => a.chapterNumber - b.chapterNumber)
    .map((chapter) => {
      const chapterTasks = tasks.filter((t) => t.chapterId === chapter.id);
      const myTasks = chapterTasks.filter((t) => isMine(t, viewerId));
      const myDue = earliest(myTasks.filter(isOpen).map((t) => t.dueDate));
      const dueDate = myDue ?? chapter.targetReleaseDate ?? null;
      return {
        chapterId: chapter.id,
        chapterNumber: chapter.chapterNumber,
        title: chapter.title ?? null,
        status: String(chapter.status ?? 'PreProduction'),
        pageCount: chapter.pagesCount ?? 0,
        mine: countLanes(myTasks),
        myTotal: myTasks.length,
        waiting: waitingOf(chapter, chapterTasks, myTasks),
        dueDate,
        dueIsMine: Boolean(myDue),
        isOverdue: dueDate != null && new Date(dueDate).getTime() < now,
      };
    });
}

/** Tiến độ series theo công đoạn lưới (việc dịch không thuộc pipeline). */
export function buildStageProgress(tasks: readonly BoardTask[]): StageProgressRow[] {
  const byStage = new Map<string, StageProgressRow>();
  for (const task of tasks) {
    if (isTranslation(task) || task.status === 'Cancelled') continue;
    const row = byStage.get(task.pipelineStageId) ?? {
      stageId: task.pipelineStageId,
      stageName: task.stageName,
      stageOrder: task.stageOrder,
      counts: emptyCounts(),
    };
    (row.counts as Required<StageCounts>)[statusLaneOf(task)] += 1;
    byStage.set(task.pipelineStageId, row);
  }
  return [...byStage.values()].sort((a, b) => a.stageOrder - b.stageOrder);
}

/** Q4: việc người khác còn mở, chỉ xem. */
export const othersOpenTasks = (
  tasks: readonly BoardTask[],
  viewerId: string | null | undefined,
): BoardTask[] => tasks.filter((t) => isOpen(t) && !isMine(t, viewerId));

export interface LettererPageSummary {
  chapterId: string;
  chapterNumber: number;
  kind: 'letter' | 'translate';
  languageCode?: string;
  /** Trang làm được ngay. */
  ready: number[];
  /** Trang chờ công đoạn trước (BR-34: chờ Pencil / Letter gốc). */
  locked: Array<{ page: number; stage: string }>;
  rework: number;
}

/** Khối Letterer: trang cần chữ và trang cần dịch của tôi, gom theo chương (và ngôn ngữ). */
export function buildLettererPages(
  tasks: readonly BoardTask[],
  viewerId: string | null | undefined,
): LettererPageSummary[] {
  const groups = new Map<string, LettererPageSummary>();
  for (const task of tasks) {
    if (!isOpen(task) || task.assigneeUserId !== viewerId || task.pageNumber == null) continue;
    if (['Submitted', 'UnderReview'].includes(String(task.status))) continue;
    const translate = isTranslation(task);
    if (!translate && !/letter|chữ/i.test(task.stageName)) continue;
    const key = `${task.chapterId}:${translate ? task.languageCode : 'letter'}`;
    const group = groups.get(key) ?? {
      chapterId: task.chapterId,
      chapterNumber: task.chapterNumber,
      kind: translate ? 'translate' : 'letter',
      languageCode: task.languageCode,
      ready: [],
      locked: [],
      rework: 0,
    };
    if (task.awaitingStageName) {
      group.locked.push({ page: task.pageNumber, stage: task.awaitingStageName });
    } else {
      group.ready.push(task.pageNumber);
      if (task.status === 'ReworkRequired') group.rework += 1;
    }
    groups.set(key, group);
  }
  return [...groups.values()]
    .map((g) => ({
      ...g,
      ready: [...g.ready].sort((a, b) => a - b),
      locked: [...g.locked].sort((a, b) => a.page - b.page),
    }))
    .sort(
      (a, b) =>
        a.chapterNumber - b.chapterNumber ||
        (a.kind === b.kind ? 0 : a.kind === 'letter' ? -1 : 1) ||
        String(a.languageCode).localeCompare(String(b.languageCode)),
    );
}
