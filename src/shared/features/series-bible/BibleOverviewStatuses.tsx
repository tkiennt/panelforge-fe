import { useTranslation } from '@/lib/i18n';
import type {
  BibleDesignQueueItemDto,
  BibleEntryDto,
  BibleEntryRevisionDto,
  BibleReviewStatus,
} from '@/services/bible.service';
import { Badge } from '@/shared/ui';
import type { SurfaceTone } from '@/shared/ui/Surface';
import { SummaryBand } from '@/shared/ui/dashboard/SummaryBand';

const statusTones = {
  Undefined: 'neutral',
  Draft: 'neutral',
  ConceptSubmitted: 'warning',
  ReworkRequired: 'danger',
  CanonLocked: 'success',
} satisfies Record<BibleReviewStatus | 'Undefined', SurfaceTone>;

export type OverviewStatus = keyof typeof statusTones;
const statuses = Object.keys(statusTones) as OverviewStatus[];

/** Trạng thái người xem cần xử lý; các trạng thái còn lại không cần badge trên thẻ. */
const ACTIONABLE: readonly OverviewStatus[] = ['ReworkRequired', 'ConceptSubmitted', 'Undefined'];
export function pickActionableStatus(list?: readonly OverviewStatus[]): OverviewStatus[] {
  const hit = ACTIONABLE.find((status) => list?.includes(status));
  return hit ? [hit] : [];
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
    <div className='space-y-2.5'>
      <div className='flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1'>
        <h2 className='text-sm font-semibold text-studio-ink'>
          {t('bible.view.overviewStatuses.title')}
        </h2>
        <p className='text-xs text-studio-ink-muted'>
          {t('bible.view.overviewStatuses.countHint')}
        </p>
      </div>
      {/* Một dải số thay cho 6 thẻ: số 0 làm mờ để mắt dừng ở trạng thái còn việc. */}
      <SummaryBand
        aria-label={t('bible.view.overviewStatuses.title')}
        items={(
          ['total', 'ConceptSubmitted', 'ReworkRequired', 'Draft', 'CanonLocked'] as const
        ).map((status) => ({
          id: status,
          label: t(`bible.view.overviewStatuses.${status}`),
          value: loading ? '–' : <span className='tabular-nums'>{counts[status]}</span>,
          // Plan 27: dải tối đa 5 số; "Chưa định nghĩa" đi kèm tổng khi có.
          hint:
            status === 'total' && counts.Undefined > 0
              ? `${t('bible.view.overviewStatuses.Undefined')}: ${counts.Undefined}`
              : undefined,
          tone:
            status === 'ConceptSubmitted'
              ? 'warning'
              : status === 'ReworkRequired'
                ? 'danger'
                : 'default',
          muted: status !== 'total' && counts[status] === 0,
          testId: `bible-status-${status}`,
        }))}
      />
    </div>
  );
}
