import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import {
  bibleService,
  type BibleDesignQueueItemDto,
  type BibleEntryDto,
} from '@/services/bible.service';
import { Alert, Badge, Button, Card, CardBody, DataTable, EmptyState, Skeleton } from '@/shared/ui';
import {
  BibleAssigneeRow,
  formatDueDate,
} from '@/shared/features/series-bible/BibleDesignAssignment';
import { useSeriesArtists } from '@/shared/features/series-bible/bibleDesignAssignee';
import {
  BibleProductionStatus,
  bibleProductionStatus,
} from '@/shared/features/series-bible/BibleProductionStatus';
import { indexBibleDesignQueue } from '@/shared/features/series-bible/BibleOverviewQuickFilters';

interface Props {
  seriesId: string;
  entries: BibleEntryDto[];
  onOpen: (entryId: string, revisionId?: string) => void;
}

export function BibleProductionTable({ seriesId, entries, onOpen }: Props) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { artists, nameOf, isLoading: loadingArtists } = useSeriesArtists(seriesId);
  const [open, setOpen] = useState(new Set<string>());
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ['bible-design-queue', seriesId, 'production'],
    queryFn: () => bibleService.getBibleDesignQueue(seriesId, { includeCompleted: true }),
    refetchInterval: 30_000,
  });

  async function save(
    entryId: string,
    revisionId: string | null,
    artistUserId: string | null,
    dueDate: string | null,
  ) {
    setError(null);
    try {
      await bibleService.assignDesign(seriesId, [{ entryId, revisionId, artistUserId, dueDate }]);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['bible', seriesId] }),
        queryClient.invalidateQueries({ queryKey: ['bible-design-queue', seriesId] }),
        queryClient.invalidateQueries({ queryKey: ['bible-entry-history', seriesId, entryId] }),
        queryClient.invalidateQueries({ queryKey: ['bible-work-cells', seriesId] }),
        queryClient.invalidateQueries({ queryKey: ['me', 'work'] }),
      ]);
      setEditing(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    }
  }

  if (query.isLoading) return <Skeleton className='h-48 w-full rounded-xl' />;
  if (query.isError)
    return (
      <Alert
        tone='danger'
        title={t('production.scriptBible.bibleError')}
        action={
          <Button size='sm' variant='secondary' onClick={() => void query.refetch()}>
            {t('production.retry')}
          </Button>
        }
      />
    );
  if (!entries.length) return <EmptyState title={t('production.seriesBible.emptyCategory')} />;

  const stagesByEntry = indexBibleDesignQueue(query.data ?? []);
  const label = 'bible.productionBoard';
  const visibleStages = entries.flatMap((entry) => stagesByEntry.get(entry.id) ?? []);

  function renderRow(
    entry: BibleEntryDto,
    stages: BibleDesignQueueItemDto[],
    stage?: BibleDesignQueueItemDto,
  ) {
    const rowId = stage?.revisionId ?? entry.id;
    const artistId = stage ? stage.assignedArtistUserId : entry.assignedArtistUserId;
    const due = stage ? stage.assignmentDueDate : entry.assignmentDueDate;
    const submitted = stages.filter((item) =>
      ['ConceptSubmitted', 'CanonLocked'].includes(item.reviewStatus),
    ).length;
    // Nhân vật đã có thời kỳ thì giao việc theo từng thời kỳ; dòng nhân vật chỉ tóm tắt,
    // nếu không phân công cấp nhân vật sẽ hiện lặp ở thời kỳ kế thừa nó.
    const isSummaryRow = !stage && stages.length > 0;
    const canAssign =
      !entry.isStub &&
      !isSummaryRow &&
      (!stage || ['Draft', 'ReworkRequired'].includes(stage.reviewStatus));
    const summaryArtists = isSummaryRow
      ? [...new Set(stages.map((item) => item.assignedArtistName).filter(Boolean))].join(', ')
      : '';
    const name = stage
      ? stage.variantLabel || stage.stageName || t(`${label}.defaultEra`)
      : entry.name;
    const hasCanon = stage
      ? stage.hasLockedCanon
      : entry.effectiveRevision?.isLocked || stages.some((item) => item.hasLockedCanon);

    return (
      <tr key={rowId}>
        <td>
          <div className={stage ? 'pl-8' : 'flex items-center gap-1'}>
            {!stage && stages.length > 0 && (
              <Button
                size='sm'
                variant='ghost'
                aria-expanded={open.has(entry.id)}
                aria-label={t(`${label}.toggleEras`, { name: entry.name })}
                onClick={() =>
                  setOpen((previous) => {
                    const next = new Set(previous);
                    if (next.has(entry.id)) next.delete(entry.id);
                    else next.add(entry.id);
                    return next;
                  })
                }
              >
                {open.has(entry.id) ? (
                  <ChevronDown className='size-4' />
                ) : (
                  <ChevronRight className='size-4' />
                )}
              </Button>
            )}
            <Button size='sm' variant='ghost' onClick={() => onOpen(entry.id, stage?.revisionId)}>
              {name}
            </Button>
          </div>
        </td>
        {editing === rowId ? (
          <td colSpan={2}>
            <BibleAssigneeRow
              key={rowId}
              label={name}
              artists={artists}
              disabled={loadingArtists}
              initialUserId={stage?.inheritsAssignment ? null : artistId}
              initialDueDate={stage?.inheritsAssignment ? null : due}
              testId={`production-assignee-${rowId}`}
              onSave={(id, date) => save(entry.id, stage?.revisionId ?? null, id, date)}
            />
          </td>
        ) : (
          <>
            <td>
              {isSummaryRow
                ? summaryArtists || '—'
                : stage?.assignedArtistName || nameOf(artistId) || '—'}
              {stage?.inheritsAssignment && (
                <span className='block text-studio-ink-subtle'>{t(`${label}.inherited`)}</span>
              )}
            </td>
            <td>{!isSummaryRow && due ? formatDueDate(due) : '—'}</td>
          </>
        )}
        <td>
          {stage ? (
            <BibleProductionStatus item={stage} />
          ) : stages.length ? (
            t(`${label}.progress`, { submitted, total: stages.length })
          ) : (
            <Badge size='sm'>
              {t(`${label}.status.${entry.isStub ? 'undefined' : 'unassigned'}`)}
            </Badge>
          )}
        </td>
        <td>
          {hasCanon ? (
            <Badge size='sm' tone='success'>
              {t(`${label}.locked`)}
            </Badge>
          ) : (
            '—'
          )}
        </td>
        <td>
          {canAssign && (
            <Button
              size='sm'
              variant='secondary'
              onClick={() => {
                setError(null);
                setEditing(editing === rowId ? null : rowId);
              }}
            >
              {t(`${label}.${editing === rowId ? 'cancel' : artistId ? 'edit' : 'assign'}`)}
            </Button>
          )}
        </td>
      </tr>
    );
  }

  return (
    <Card>
      {error && <Alert tone='danger'>{error}</Alert>}
      <CardBody className='flex flex-wrap gap-x-6 gap-y-2 text-sm text-studio-ink-muted'>
        <span>
          {t(`${label}.total`)} <strong className='text-studio-ink'>{visibleStages.length}</strong>
        </span>
        {(['unassigned', 'inProgress', 'submitted'] as const).map((status) => (
          <span key={status}>
            {t(`${label}.status.${status}`)}{' '}
            <strong className='text-studio-ink'>
              {visibleStages.filter((stage) => bibleProductionStatus(stage) === status).length}
            </strong>
          </span>
        ))}
      </CardBody>
      <DataTable density='compact' minWidth={700} aria-label={t(`${label}.title`)}>
        <thead>
          <tr>
            {['item', 'artist', 'deadline', 'progressColumn', 'canon', 'assignment'].map((key) => (
              <th key={key} scope='col'>
                {t(`${label}.${key}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => {
            const stages = stagesByEntry.get(entry.id) ?? [];
            return [
              renderRow(entry, stages),
              ...(open.has(entry.id) ? stages.map((stage) => renderRow(entry, stages, stage)) : []),
            ];
          })}
        </tbody>
      </DataTable>
    </Card>
  );
}
