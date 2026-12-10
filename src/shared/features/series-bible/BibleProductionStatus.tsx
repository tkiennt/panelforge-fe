import { useTranslation } from '@/lib/i18n';
import type { BibleDesignQueueItemDto } from '@/services/bible.service';
import { Badge } from '@/shared/ui/Badge';

const tones = {
  unassigned: 'neutral',
  ready: 'info',
  inProgress: 'brand',
  submitted: 'warning',
  rework: 'danger',
  completed: 'success',
} as const;

export function bibleProductionStatus(item: BibleDesignQueueItemDto) {
  if (item.reviewStatus === 'CanonLocked') return 'completed';
  if (item.reviewStatus === 'ConceptSubmitted') return 'submitted';
  if (!item.assignedArtistUserId) return 'unassigned';
  if (item.reviewStatus === 'ReworkRequired') return 'rework';
  return item.productionStarted ? 'inProgress' : 'ready';
}

export function BibleProductionStatus({ item }: { item: BibleDesignQueueItemDto }) {
  const { t } = useTranslation();
  const status = bibleProductionStatus(item);
  return (
    <Badge size='sm' tone={tones[status]}>
      {t(`bible.productionBoard.status.${status}`)}
    </Badge>
  );
}
