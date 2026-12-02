import { chapterStatusToPhase, type ProductionPhaseKey } from '@/shared/ui/dashboard/statusTokens';
import type { ChapterProgressDto } from '@/services/series.service';

export function resolveChapterPhase(status?: string | null): ProductionPhaseKey {
  if (status === 'Published' || status === 'HandedOffAndPublished') return 'published';
  if (status === 'ChapterApproved') return 'postProduction';
  if (status === 'InProduction') return 'production';
  return chapterStatusToPhase(status);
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
