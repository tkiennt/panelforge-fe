import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown } from 'lucide-react';
import { StatusText } from '@/shared/ui/dashboard/StatusText';
import { useTranslation } from '@/lib/i18n';
import {
  bibleService,
  type BibleDesignQueueItemDto,
  type BibleEntryDto,
} from '@/services/bible.service';
import {
  Alert,
  Button,
  Card,
  CardBody,
  DataTable,
  EmptyState,
  SearchInput,
  Skeleton,
} from '@/shared/ui';
import {
  BibleAssigneeRow,
  formatDueDate,
} from '@/shared/features/series-bible/BibleDesignAssignment';
import { useSeriesArtists } from '@/shared/features/series-bible/bibleDesignAssignee';
import { bibleProductionStatus } from '@/shared/features/series-bible/BibleProductionStatus';
import { indexBibleDesignQueue } from '@/shared/features/series-bible/BibleOverviewQuickFilters';

interface Props {
  seriesId: string;
  entries: BibleEntryDto[];
  onOpen: (entryId: string, revisionId?: string) => void;
}

type StatusFilter = 'all' | 'unassigned' | 'inProgress' | 'submitted';

const canAssignStage = (stage: BibleDesignQueueItemDto) =>
  stage.reviewStatus === 'Draft' || stage.reviewStatus === 'ReworkRequired';

export function BibleProductionTable({ seriesId, entries, onOpen }: Props) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { artists, nameOf, isLoading: loadingArtists } = useSeriesArtists(seriesId);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const saving = useRef(false);
  const [savingRow, setSavingRow] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const query = useQuery({
    queryKey: ['bible-design-queue', seriesId, 'production'],
    queryFn: () => bibleService.getBibleDesignQueue(seriesId, { includeCompleted: true }),
    refetchInterval: 30_000,
  });

  const stagesByEntry = useMemo(() => indexBibleDesignQueue(query.data ?? []), [query.data]);

  const visibleStages = useMemo(
    () => entries.flatMap((entry) => stagesByEntry.get(entry.id) ?? []),
    [entries, stagesByEntry],
  );

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (q && !entry.name.toLowerCase().includes(q)) return false;
      if (statusFilter === 'all') return true;
      const stages = stagesByEntry.get(entry.id) ?? [];
      if (stages.length > 0) {
        return stages.some((stage) => bibleProductionStatus(stage) === statusFilter);
      }
      if (statusFilter === 'unassigned') return !entry.assignedArtistUserId && !entry.isStub;
      return false;
    });
  }, [entries, search, statusFilter, stagesByEntry]);

  async function save(
    entryId: string,
    revisionId: string | null,
    artistUserId: string | null,
    dueDate: string | null,
  ) {
    if (saving.current) return;
    saving.current = true;
    setSavingRow(revisionId ?? entryId);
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
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      saving.current = false;
      setSavingRow(null);
    }
  }

  if (query.isLoading) return <Skeleton className='h-48 w-full rounded-none' />;
  if (query.isError)
    return (
      <Alert
        tone='danger'
        title={t('production.scriptBible.bibleError')}
        action={
          <Button
            size='sm'
            className='max-sm:min-h-10'
            variant='secondary'
            onClick={() => void query.refetch()}
          >
            {t('production.retry')}
          </Button>
        }
      />
    );
  if (!entries.length) return <EmptyState title={t('production.seriesBible.emptyCategory')} />;

  const label = 'bible.productionBoard';
  const entriesWithStages = filteredEntries.filter(
    (entry) => (stagesByEntry.get(entry.id) ?? []).length > 0,
  );
  const isExpanded = (entry: BibleEntryDto) =>
    expanded[entry.id] ??
    (statusFilter !== 'all' ||
      (!entry.isStub && (stagesByEntry.get(entry.id) ?? []).some(canAssignStage)));
  const allExpanded = entriesWithStages.length > 0 && entriesWithStages.every(isExpanded);

  const toggleAll = () => {
    setExpanded((previous) => ({
      ...previous,
      ...Object.fromEntries(entriesWithStages.map((entry) => [entry.id, !allExpanded])),
    }));
  };

  const handleFilterClick = (next: StatusFilter) => {
    setStatusFilter((current) => (current === next ? 'all' : next));
    setExpanded({});
  };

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
    const isSummaryRow = !stage && stages.length > 0;
    const canAssign = !entry.isStub && !isSummaryRow && (!stage || canAssignStage(stage));
    const rowExpanded = !stage && isExpanded(entry);
    const summaryArtists = isSummaryRow
      ? [...new Set(stages.map((item) => item.assignedArtistName).filter(Boolean))].join(', ')
      : '';
    const name = stage
      ? stage.variantLabel || stage.stageName || t(`${label}.defaultEra`)
      : entry.name;
    const stageStatus = stage ? bibleProductionStatus(stage) : null;
    const hasCanon = stage
      ? stage.hasLockedCanon
      : entry.effectiveRevision?.isLocked || stages.some((item) => item.hasLockedCanon);
    const pct = stages.length > 0 ? Math.round((submitted / stages.length) * 100) : 0;

    return (
      <tr
        key={rowId}
        data-emphasis={canAssign && !artistId ? 'turn' : undefined}
        className='bg-studio-paper-pure hover:bg-studio-hover max-sm:grid max-sm:grid-cols-2 max-sm:items-center max-sm:[&>td:first-child]:col-span-2 max-sm:[&>td:last-child]:col-span-2 max-sm:[&>td[colspan]]:col-span-2'
      >
        <td>
          {stage ? (
            <div className='pl-8 flex items-center gap-2 border-l-2 border-studio-line-soft ml-3'>
              <button
                type='button'
                onClick={() => onOpen(entry.id, stage.revisionId)}
                className='text-xs font-medium text-studio-ink hover:text-studio-accent hover:underline cursor-pointer text-left'
              >
                {name}
              </button>
            </div>
          ) : (
            <div className='flex items-center gap-1.5'>
              {stages.length > 0 ? (
                <Button
                  size='sm'
                  variant='ghost'
                  aria-expanded={rowExpanded}
                  aria-label={t(`${label}.toggleEras`, { name: entry.name })}
                  onClick={() =>
                    setExpanded((previous) => ({ ...previous, [entry.id]: !rowExpanded }))
                  }
                >
                  {rowExpanded ? (
                    <ChevronDown className='size-4' />
                  ) : (
                    <ChevronRight className='size-4' />
                  )}
                </Button>
              ) : (
                <span className='w-7 shrink-0' aria-hidden='true' />
              )}
              <span
                aria-hidden='true'
                className='inline-flex size-6 shrink-0 items-center justify-center rounded-none bg-studio-hover text-xs font-bold text-studio-ink'
              >
                {entry.name.trim().charAt(0).toUpperCase() || '?'}
              </span>
              <button
                type='button'
                onClick={() => onOpen(entry.id)}
                className='text-xs font-bold text-studio-ink hover:text-studio-accent hover:underline cursor-pointer text-left truncate'
              >
                {name}
              </button>
              {stages.length > 0 && (
                <span className='text-xs text-studio-ink-subtle font-normal shrink-0'>
                  ({stages.length})
                </span>
              )}
            </div>
          )}
        </td>
        {canAssign ? (
          <td colSpan={2}>
            <BibleAssigneeRow
              key={rowId}
              label={t('bible.assignDesign.artist') + ' · ' + name}
              compact
              artists={artists}
              disabled={loadingArtists || (savingRow !== null && savingRow !== rowId)}
              initialUserId={stage?.inheritsAssignment ? null : artistId}
              initialDueDate={stage?.inheritsAssignment ? null : due}
              testId={`production-assignee-${rowId}`}
              onSave={(id, date) => save(entry.id, stage?.revisionId ?? null, id, date)}
            />
            {stage?.inheritsAssignment && stage.assignedArtistName && (
              <p className='mt-1 flex flex-wrap items-center gap-1.5 text-xs text-studio-ink-muted'>
                <span>{t(label + '.inherited')}</span>
                {stage.assignedArtistName}
                {due && <span>· {formatDueDate(due)}</span>}
              </p>
            )}
          </td>
        ) : (
          <>
            <td className='text-xs text-studio-ink'>
              <span className='sm:hidden text-studio-ink-muted'>{t(`${label}.artist`)} · </span>
              <span>
                {isSummaryRow
                  ? summaryArtists || '—'
                  : stage?.assignedArtistName || nameOf(artistId) || '—'}
              </span>
              {stage?.inheritsAssignment && (
                <span className='mt-0.5 block'>
                  <span>{t(`${label}.inherited`)}</span>
                </span>
              )}
            </td>
            <td className='text-xs text-studio-ink-muted whitespace-nowrap'>
              <span className='sm:hidden text-studio-ink-muted'>{t(`${label}.deadline`)} · </span>
              {!isSummaryRow && due ? formatDueDate(due) : '—'}
            </td>
          </>
        )}
        <td>
          <div className='flex flex-wrap items-center gap-1.5'>
            {stageStatus ? (
              <StatusText
                tone={
                  stageStatus === 'completed'
                    ? 'done'
                    : stageStatus === 'submitted' || (stageStatus === 'unassigned' && canAssign)
                      ? 'todo'
                      : stageStatus === 'rework'
                        ? 'rework'
                        : 'waiting'
                }
              >
                {t(`bible.productionBoard.status.${stageStatus}`)}
              </StatusText>
            ) : stages.length ? (
              <div className='flex items-center gap-2'>
                <div
                  className='h-1.5 w-14 overflow-hidden rounded-none bg-studio-line-soft'
                  aria-hidden='true'
                >
                  <div className='h-full bg-studio-ink' style={{ width: `${pct}%` }} />
                </div>
                <span className='text-xs text-studio-ink-muted whitespace-nowrap'>
                  {t(`${label}.progress`, { submitted, total: stages.length })}
                </span>
              </div>
            ) : (
              <StatusText tone={entry.isStub ? 'waiting' : 'todo'}>
                {t(`${label}.status.${entry.isStub ? 'undefined' : 'unassigned'}`)}
              </StatusText>
            )}
            {hasCanon && <StatusText tone='done'>{t(`${label}.locked`)}</StatusText>}
          </div>
        </td>
      </tr>
    );
  }

  const filterChips: Array<{ key: StatusFilter; text: string; count: number }> = [
    { key: 'all', text: t(`${label}.total`), count: visibleStages.length },
    ...(['unassigned', 'inProgress', 'submitted'] as const).map((status) => ({
      key: status as StatusFilter,
      text: t(`${label}.status.${status}`),
      count: visibleStages.filter((stage) => bibleProductionStatus(stage) === status).length,
    })),
  ];

  return (
    <Card className='border border-studio-ink bg-studio-paper-pure max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10 max-sm:[&_input]:min-h-10 max-sm:[&_select]:min-h-10'>
      {error && <Alert tone='danger'>{error}</Alert>}
      <CardBody className='flex flex-wrap px-3! items-center justify-between gap-3 border-b border-studio-line-soft/70'>
        <div
          className='flex flex-wrap items-center gap-1.5'
          role='group'
          aria-label={t(`${label}.title`)}
        >
          {filterChips.map((chip) => {
            const active = statusFilter === chip.key;
            return (
              <button
                key={chip.key}
                type='button'
                aria-pressed={active}
                onClick={() => handleFilterClick(chip.key)}
                className={`focus-ring inline-flex items-center min-h-10 gap-1.5 border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'border-studio-ink bg-studio-ink text-studio-paper-pure font-semibold'
                    : 'border-studio-line-soft bg-studio-paper-pure text-studio-ink-muted hover:border-studio-line hover:text-studio-ink'
                }`}
              >
                <span>{chip.text}</span>
                {chip.count > 0 && <strong>{chip.count}</strong>}
              </button>
            );
          })}
        </div>

        <div className='flex flex-wrap items-center gap-2'>
          <div className='w-48 max-w-full'>
            <SearchInput
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              clearLabel={t('common.actions.clear', 'Xoá')}
              placeholder={t('bible.overview.searchPlaceholder', 'Tìm nhân vật…')}
              aria-label={t('bible.overview.searchPlaceholder', 'Tìm nhân vật…')}
            />
          </div>
          {entriesWithStages.length > 0 && (
            <Button
              size='sm'
              variant='ghost'
              leadingIcon={
                allExpanded ? (
                  <ChevronsDownUp className='size-3.5' />
                ) : (
                  <ChevronsUpDown className='size-3.5' />
                )
              }
              onClick={toggleAll}
            >
              {allExpanded
                ? t(`${label}.collapseAll`, 'Thu gọn')
                : t(`${label}.expandAll`, 'Mở tất cả')}
            </Button>
          )}
        </div>
      </CardBody>

      {filteredEntries.length === 0 ? (
        <div className='p-6 text-center text-xs text-studio-ink-subtle'>
          {t('production.seriesBible.emptyCategory')}
        </div>
      ) : (
        <DataTable
          density='compact'
          className='sm:min-w-[700px] max-sm:[&_thead]:sr-only max-sm:[&_tbody]:block max-sm:[&_td]:min-w-0'
          aria-label={t(`${label}.title`)}
        >
          <thead>
            <tr>
              {['item', 'artist', 'deadline', 'progressColumn'].map((key) => (
                <th key={key} scope='col'>
                  {t(`${label}.${key}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filteredEntries.map((entry) => {
              const stages = stagesByEntry.get(entry.id) ?? [];
              const shownStages =
                statusFilter === 'all'
                  ? stages
                  : stages.filter((stage) => bibleProductionStatus(stage) === statusFilter);
              return [
                renderRow(entry, stages),
                ...(isExpanded(entry)
                  ? shownStages.map((stage) => renderRow(entry, stages, stage))
                  : []),
              ];
            })}
          </tbody>
        </DataTable>
      )}
    </Card>
  );
}
