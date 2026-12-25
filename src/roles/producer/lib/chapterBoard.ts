import type { StageBreakdownDto } from '@/services/series.service';
import { workDeadlineBucket } from '@/shared/lib/workDisplay';
import { normalizeText, stageKindOf } from '@/shared/features/pipeline-board/productionBoard.utils';
import type { ProducerChapterInfo } from './chapterProduction';
import { isChapterTrulyPublished } from './seriesOverview';

export const CHAPTER_COLUMNS = ['script', 'drawing', 'lettering', 'ready'] as const;
export type ChapterColumn = (typeof CHAPTER_COLUMNS)[number];

export interface ChapterBoardStatus {
  key:
    | 'drafting'
    | 'scriptReview'
    | 'scriptLocked'
    | 'rework'
    | 'waitingReview'
    | 'progress'
    | 'notStarted'
    | 'awaitingApproval'
    | 'approved'
    | 'handedOff';
  tone: 'neutral' | 'info' | 'warning' | 'danger' | 'success';
  params?: Record<string, number>;
}

const DRAWING_KINDS: readonly string[] = ['pencil', 'ink', 'color'];
const isDrawing = (stage: StageBreakdownDto) => DRAWING_KINDS.includes(stageKindOf(stage.name));

const totalOf = (s: StageBreakdownDto) =>
  s.notStarted + s.inProgress + s.submitted + s.inReview + s.changesRequested + s.approved;

/** Cột của chương; null = đã lên kệ cho độc giả nên không còn trên bảng sản xuất. */
export function chapterColumnOf(info: ProducerChapterInfo, now: Date): ChapterColumn | null {
  if (isChapterTrulyPublished(info.chapter, now)) return null;
  if (info.phase === 'preProduction') return 'script';
  if (info.phase === 'postProduction' || info.phase === 'published') return 'ready';
  const drawing = (info.progress?.stages ?? []).filter((s) => isDrawing(s) && totalOf(s) > 0);
  return drawing.length > 0 && drawing.every((s) => s.approved === totalOf(s))
    ? 'lettering'
    : 'drawing';
}

/** Điều đáng biết nhất về chương trong cột của nó: cần sửa, rồi chờ duyệt, rồi tiến độ. */
export function chapterBoardStatus(
  info: ProducerChapterInfo,
  column: ChapterColumn,
): ChapterBoardStatus {
  if (column === 'script') {
    if (info.chapter.isScriptFrozen || info.chapter.scriptStatus === 'Frozen')
      return { key: 'scriptLocked', tone: 'success' };
    return info.chapter.scriptStatus === 'InReview'
      ? { key: 'scriptReview', tone: 'info' }
      : { key: 'drafting', tone: 'warning' };
  }
  if (column === 'ready') {
    if (info.phase === 'published') return { key: 'handedOff', tone: 'success' };
    return info.locked
      ? { key: 'approved', tone: 'success' }
      : { key: 'awaitingApproval', tone: 'info' };
  }
  const stages = (info.progress?.stages ?? []).filter(
    (s) => isDrawing(s) === (column === 'drawing'),
  );
  const sum = (pick: (s: StageBreakdownDto) => number) => stages.reduce((n, s) => n + pick(s), 0);
  const rework = sum((s) => s.changesRequested);
  if (rework > 0) return { key: 'rework', tone: 'danger', params: { count: rework } };
  const waiting = sum((s) => s.submitted + s.inReview);
  if (waiting > 0) return { key: 'waitingReview', tone: 'warning', params: { count: waiting } };
  const done = sum((s) => s.approved);
  const total = sum(totalOf);
  return total > 0
    ? { key: 'progress', tone: 'info', params: { done, total } }
    : { key: 'notStarted', tone: 'neutral' };
}

/** Count matches before applying the step so the other filters remain informative. */
export function groupBoardChapters(
  series: { id: string; title: string; chapters: ProducerChapterInfo[] }[],
  now: Date,
  lang: string,
  find: string,
  step?: ChapterColumn,
) {
  const query = normalizeText(find);
  const number = query.match(/^(?:(?:ch|chuong|chapter)\.?\s*)?(\d+)$/)?.[1];
  const counts = { all: 0, script: 0, drawing: 0, lettering: 0, ready: 0 };
  let total = 0;
  const groups = series
    .map(({ id, title, chapters }) => {
      const rows = chapters.flatMap((info) => {
        const column = chapterColumnOf(info, now);
        if (!column) return [];
        total++;
        if (
          query &&
          String(info.chapter.chapterNumber) !== number &&
          !normalizeText(info.chapter.title ?? '').includes(query)
        )
          return [];
        counts.all++;
        counts[column]++;
        if (step && column !== step) return [];
        const bucket = workDeadlineBucket(info.targetReleaseDate, now);
        const { key } = chapterBoardStatus(info, column);
        const priority =
          bucket === 'overdue'
            ? 0
            : key === 'rework'
              ? 1
              : key === 'waitingReview' || key === 'scriptReview' || key === 'awaitingApproval'
                ? 2
                : bucket === 'soon'
                  ? 3
                  : 4;
        const due = bucket === 'undated' ? Infinity : Date.parse(info.targetReleaseDate!);
        return [{ info, column, priority, due }];
      });
      rows.sort(
        (a, b) =>
          a.priority - b.priority ||
          a.due - b.due ||
          a.info.chapter.chapterNumber - b.info.chapter.chapterNumber,
      );
      return { id, title, rows };
    })
    .filter((group) => group.rows.length > 0);
  groups.sort(
    (a, b) =>
      a.rows[0].priority - b.rows[0].priority ||
      a.rows[0].due - b.rows[0].due ||
      a.title.localeCompare(b.title, lang),
  );
  return { groups, counts, total };
}
