import { useTranslation } from '@/lib/i18n';
import { Lock } from 'lucide-react';
import type {
  BibleDesignQueueItemDto,
  BibleEntryDto,
  BibleEntryRevisionDto,
  BibleReviewStatus,
} from '@/services/bible.service';
import { cn } from '@/lib/utils';
import { Badge } from '@/shared/ui';
import type { SurfaceTone } from '@/shared/ui/Surface';

const statusTones = {
  Undefined: 'neutral',
  Draft: 'neutral',
  ConceptSubmitted: 'warning',
  ReworkRequired: 'danger',
  CanonLocked: 'success',
} satisfies Record<BibleReviewStatus | 'Undefined', SurfaceTone>;

export type OverviewStatus = keyof typeof statusTones;
export const overviewStatusOrder = Object.keys(statusTones) as OverviewStatus[];

/** Trạng thái cần xử lý được hiện trước; không có thì hiện trạng thái xa nhất mục đã đạt. */
const ACTIONABLE: readonly OverviewStatus[] = ['ReworkRequired', 'ConceptSubmitted', 'Undefined'];
export function pickActionableStatus(list?: readonly OverviewStatus[]): OverviewStatus[] {
  const hit = ACTIONABLE.find((status) => list?.includes(status));
  return hit ? [hit] : (list?.slice(-1) ?? []);
}

export function getBibleOverviewStatus(
  entry?: Pick<BibleEntryDto, 'isStub'>,
  revision?: BibleEntryRevisionDto | null,
): OverviewStatus {
  if (entry?.isStub) return 'Undefined';
  return revision?.isLocked ? 'CanonLocked' : (revision?.reviewStatus ?? 'Draft');
}

export function getBibleEntryOverviewStatuses(
  entry?: BibleEntryDto,
  queue?: readonly BibleDesignQueueItemDto[],
): OverviewStatus[] {
  if (entry?.isStub) return ['Undefined'];
  const found = new Set<OverviewStatus>();
  const revisions = [entry?.effectiveRevision, entry?.pendingReviewRevision];
  for (const revision of revisions) {
    if (revision) found.add(getBibleOverviewStatus(entry, revision));
  }
  for (const item of queue ?? []) {
    if (!item.isStub && !revisions.some((revision) => revision?.id === item.revisionId)) {
      found.add(item.reviewStatus);
    }
  }
  if (entry?.latestDraftVersionNumber != null) found.add('Draft');
  return found.size ? overviewStatusOrder.filter((status) => found.has(status)) : ['Draft'];
}

export function BibleOverviewStatusBadge({ status }: { status: OverviewStatus }) {
  const { t } = useTranslation();
  return (
    <Badge size='sm' tone={statusTones[status]}>
      {t(`bible.view.overviewStatuses.${status}`)}
    </Badge>
  );
}

const markTones: Record<OverviewStatus, string> = {
  Undefined: 'bg-studio-accent',
  Draft: 'bg-studio-line-control',
  ConceptSubmitted: 'bg-studio-accent',
  ReworkRequired: 'bg-studio-danger',
  CanonLocked: '',
};

/** Trạng thái dạng chữ gọn trên thẻ danh sách: cam là cần chú ý, đỏ là phải làm lại. */
export function BibleOverviewStatusMark({ status }: { status: OverviewStatus }) {
  const { t } = useTranslation();
  const quiet = status === 'CanonLocked' || status === 'Draft';
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-xs',
        quiet ? 'text-studio-ink-muted' : 'font-semibold text-studio-ink',
      )}
    >
      {status === 'CanonLocked' ? (
        <Lock className='size-3.5' aria-hidden='true' />
      ) : (
        <span className={cn('size-2', markTones[status])} aria-hidden='true' />
      )}
      {t(`bible.view.overviewStatuses.${status}`)}
    </span>
  );
}
