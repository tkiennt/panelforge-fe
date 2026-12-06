import { chapterStatusToPhase, type ProductionPhaseKey } from '@/shared/ui/dashboard/statusTokens';
import type { ChapterProgressDto } from '@/services/series.service';

export function resolveChapterPhase(
  statusOrChapter?: string | { status?: string | null; isHandedOff?: boolean | null } | null,
): ProductionPhaseKey {
  if (typeof statusOrChapter === 'object' && statusOrChapter !== null) {
    if (statusOrChapter.isHandedOff) return 'published';
    return resolveChapterPhase(statusOrChapter.status);
  }
  if (statusOrChapter === 'Published' || statusOrChapter === 'HandedOffAndPublished') {
    return 'published';
  }
  if (statusOrChapter === 'ChapterApproved') return 'postProduction';
  if (statusOrChapter === 'InProduction') return 'production';
  return chapterStatusToPhase(statusOrChapter);
}

export function computePhaseProgress(
  phase: ProductionPhaseKey,
  progressItem?: ChapterProgressDto,
): [number, number, number] {
  if (phase === 'published') {
    return [100, 100, 100];
  }
  if (progressItem?.percentComplete !== undefined) {
    const pct = Math.min(100, Math.max(0, progressItem.percentComplete));
    if (phase === 'postProduction') return [100, 100, pct];
    if (phase === 'production') return [100, pct, 0];
    return [pct, 0, 0];
  }
  return [0, 0, 0];
}

/** Producer has signed the chapter off (approved or already handed off). */
export function isChapterLocked(status?: string | null): boolean {
  return status === 'ChapterApproved' || status === 'HandedOffAndPublished';
}
