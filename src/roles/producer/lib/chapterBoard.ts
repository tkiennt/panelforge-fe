import type { StageBreakdownDto } from '@/services/series.service';
import { stageKindOf } from '@/shared/features/pipeline-board/productionBoard.utils';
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
