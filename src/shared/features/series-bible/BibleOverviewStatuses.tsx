import { BookOpen, CircleHelp, Clock3, FilePenLine, LockKeyhole, RotateCcw } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type {
  BibleDesignQueueItemDto,
  BibleEntryDto,
  BibleEntryRevisionDto,
  BibleReviewStatus,
} from '@/services/bible.service';
import { Badge } from '@/shared/ui';
import type { SurfaceTone } from '@/shared/ui/Surface';
import { KpiCard } from '@/shared/ui/dashboard/KpiCard';
import { KpiRow } from '@/shared/ui/dashboard/KpiRow';
import { surfaceToneTokens } from '@/shared/ui/dashboard/statusTokens';

const statusTones = {
  Undefined: 'neutral',
  Draft: 'neutral',
  ConceptSubmitted: 'warning',
  ReworkRequired: 'danger',
  CanonLocked: 'success',
} satisfies Record<BibleReviewStatus | 'Undefined', SurfaceTone>;

export type OverviewStatus = keyof typeof statusTones;
const statuses = Object.keys(statusTones) as OverviewStatus[];
const metricIcons = {
  total: BookOpen,
  Undefined: CircleHelp,
  Draft: FilePenLine,
  ConceptSubmitted: Clock3,
  ReworkRequired: RotateCcw,
  CanonLocked: LockKeyhole,
};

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
  loading = false,
}: {
  entries: ReadonlyMap<string, readonly OverviewStatus[]>;
  loading?: boolean;
}) {
  const { t } = useTranslation();
  const counts = {
    total: entries.size,
    Undefined: 0,
    Draft: 0,
    ConceptSubmitted: 0,
    ReworkRequired: 0,
    CanonLocked: 0,
  };
  for (const entry of entries.values()) {
    for (const status of entry) counts[status]++;
  }

  return (
    <section aria-label={t('bible.view.overviewStatuses.title')} className='space-y-2.5'>
      <div className='flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1'>
        <h2 className='text-sm font-semibold text-studio-ink'>
          {t('bible.view.overviewStatuses.title')}
        </h2>
        <p className='text-xs text-studio-ink-muted'>
          {t('bible.view.overviewStatuses.countHint')}
        </p>
      </div>
      <KpiRow role='list' className='grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2 sm:gap-3'>
        {(['total', ...statuses] as const).map((status) => {
          const Icon = metricIcons[status];
          const tone = status === 'total' ? 'brand' : statusTones[status];
          return (
            <KpiCard
              key={status}
              role='listitem'
              className={
                status === 'total'
                  ? 'border-studio-accent-border bg-studio-accent-soft/40'
                  : undefined
              }
              label={t(`bible.view.overviewStatuses.${status}`)}
              value={<span className='tabular-nums'>{counts[status]}</span>}
              loading={loading}
              visual={
                <span
                  className={`grid size-8 shrink-0 place-items-center rounded-lg border ${surfaceToneTokens[tone].soft}`}
                  aria-hidden='true'
                >
                  <Icon className='size-4' />
                </span>
              }
            />
          );
        })}
      </KpiRow>
    </section>
  );
}
