import { useTranslation } from '@/lib/i18n';
import type {
  BibleDesignQueueItemDto,
  BibleEntryDto,
  BibleEntryRevisionDto,
  BibleReviewStatus,
} from '@/services/bible.service';
import { Badge, Card } from '@/shared/ui';
import type { SurfaceTone } from '@/shared/ui/Surface';

const statusTones = {
  Undefined: 'neutral',
  Draft: 'neutral',
  ConceptSubmitted: 'warning',
  ReworkRequired: 'danger',
  CanonLocked: 'success',
} satisfies Record<BibleReviewStatus | 'Undefined', SurfaceTone>;

export type OverviewStatus = keyof typeof statusTones;
const statuses = Object.keys(statusTones) as OverviewStatus[];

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
  return found.size ? statuses.filter((status) => found.has(status)) : ['Draft'];
}

export function BibleOverviewStatusBadge({ status }: { status: OverviewStatus }) {
  const { t } = useTranslation();
  return (
    <Badge size='sm' tone={statusTones[status]}>
      {t(`bible.view.overviewStatuses.${status}`)}
    </Badge>
  );
}

export function BibleOverviewStatusSummary({
  entries,
}: {
  entries: Iterable<readonly OverviewStatus[]>;
}) {
  const { t } = useTranslation();
  const counts = { Undefined: 0, Draft: 0, ConceptSubmitted: 0, ReworkRequired: 0, CanonLocked: 0 };
  for (const entry of entries) {
    for (const status of entry) counts[status]++;
  }

  return (
    <Card as='section' aria-label={t('bible.view.overviewStatuses.title')} padding='sm'>
      <div className='flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1'>
        <h2 className='text-sm font-semibold text-studio-ink'>
          {t('bible.view.overviewStatuses.title')}
        </h2>
        <p className='text-xs text-studio-ink-muted'>
          {t('bible.view.overviewStatuses.countHint')}
        </p>
      </div>
      <ul className='mt-2 flex flex-wrap gap-2'>
        {statuses.map((status) => (
          <li key={status}>
            <Badge tone={counts[status] ? statusTones[status] : 'neutral'} className='gap-2'>
              {t(`bible.view.overviewStatuses.${status}`)}
              <span className='font-bold tabular-nums'>{counts[status]}</span>
            </Badge>
          </li>
        ))}
      </ul>
    </Card>
  );
}
