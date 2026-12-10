import type { ChapterProgressDto } from '@/services/series.service';
import type { StageCounts } from '@/shared/ui/dashboard';
import { chapterStatusToPhase } from '@/shared/lib/productionPhase';

export const isUnpublished = (chapter: ChapterProgressDto): boolean =>
  chapterStatusToPhase(chapter.status) !== 'published';

/** Chương đang sản xuất đầu tiên; không có thì chương chưa phát hành đầu tiên. */
export function pickCurrentChapter(
  chapters: ChapterProgressDto[] | undefined,
): ChapterProgressDto | undefined {
  const sorted = [...(chapters ?? [])].sort((a, b) => a.chapterNumber - b.chapterNumber);
  return (
    sorted.find((c) => chapterStatusToPhase(c.status) === 'production') ??
    sorted.find(isUnpublished)
  );
}

/** Đếm ô trang × công đoạn theo 5 trạng thái việc. */
export function stageCountsOf(chapter: ChapterProgressDto | undefined): StageCounts {
  const counts = { done: 0, review: 0, doing: 0, fix: 0, todo: 0 };
  for (const st of chapter?.stages ?? []) {
    counts.done += st.approved;
    counts.review += st.submitted + st.inReview;
    counts.doing += st.inProgress;
    counts.fix += st.changesRequested;
    counts.todo += st.notStarted;
  }
  return counts;
}

/**
 * Độ dài 3 đoạn của thanh giai đoạn (0..100 mỗi đoạn): giai đoạn đã qua = 100,
 * giai đoạn hiện tại = percentComplete, giai đoạn sau = 0.
 */
export function phasePercents(chapter: ChapterProgressDto): [number, number, number] {
  const pct = Math.max(0, Math.min(100, chapter.percentComplete ?? 0));
  switch (chapterStatusToPhase(chapter.status)) {
    case 'preProduction':
      return [pct, 0, 0];
    case 'production':
      return [100, pct, 0];
    case 'postProduction':
      return [100, 100, pct];
    default:
      return [100, 100, 100];
  }
}
