import {
  BibleOverviewStatusSummary,
  pickActionableStatus,
  getBibleEntryOverviewStatuses,
} from '@/shared/features/series-bible/BibleOverviewStatuses';
import React, { useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, BookOpen, ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { normalizeWorkspaceRole } from '@/types';
import { authService } from '@/services/auth.service';
import {
  bibleService,
  type BibleEntryDto,
  type BibleEntryRevisionDto,
} from '@/services/bible.service';
import { seriesService } from '@/services/series.service';
import { PageHeader } from '@/shared/ui/Surface';
import { BibleOverviewEntryCard } from '@/shared/features/series-bible/BibleOverviewEntryCard';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import { useClientPagination } from '@/shared/ui/useClientPagination';
import { EmptyState } from '@/shared/ui/EmptyState';
import { SearchInput } from '@/shared/ui/Field';
import { formatDate } from '@/shared/ui/dashboard/format';
import {
  getRevisionVariantLabel,
  groupRevisionsIntoVariants,
} from '@/shared/features/series-bible/revisionVariants';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { useToast } from '@/shared/context/ToastContext';
import {
  EDITOR_DASHBOARD_QUERY_KEY,
  getSeriesReviewStatsQueryKey,
} from '@/roles/editor/hooks/useEditorQueue';
import { toCategoryKey } from '@/shared/features/production/bibleCategory';
import { BibleEntryReviewPanel } from './BibleEntryReviewPanel';
import { BibleProductionTable } from './BibleProductionTable';
import {
  ArtistAssignedBibleWork,
  artistAssignedBibleWork,
} from '@/shared/features/series-bible/ArtistAssignedBibleWork';
import { BibleEntryDossierSummary } from '@/shared/features/series-bible/BibleEntryDossierSummary';
import {
  BibleOverviewQuickFilters,
  indexBibleDesignQueue,
  type BibleOverviewFilter,
} from '@/shared/features/series-bible/BibleOverviewQuickFilters';

const CATEGORIES = ['char', 'loc', 'prop', 'term', 'style', 'plot'] as const;
type CategoryKey = (typeof CATEGORIES)[number];

const isCategoryKey = (v: string | null): v is CategoryKey =>
  Boolean(v && (CATEGORIES as readonly string[]).includes(v));

const REVIEW_STATUS_LABEL: Record<string, { key: string; fallback: string }> = {
  CanonLocked: { key: 'production.scriptBible.status.canon', fallback: 'Canon đã khoá' },
  ConceptSubmitted: { key: 'production.scriptBible.status.pending', fallback: 'Chờ bạn xác nhận' },
  ReworkRequired: { key: 'production.scriptBible.status.rework', fallback: 'Đã trả làm lại' },
  Draft: { key: 'production.scriptBible.status.draft', fallback: 'Chưa có concept' },
};

const isCanonEntry = (entry: BibleEntryDto) =>
  Boolean(
    entry.effectiveRevision?.isLocked || entry.effectiveRevision?.reviewStatus === 'CanonLocked',
  );

const OVERVIEW_FILTERS = {
  ARTIST: ['all', 'draw', 'redraw'],
  WRITER: ['all', 'define'],
  EDITOR: ['all', 'review'],
  LETTERER: ['all', 'canon'],
} as const satisfies Record<string, readonly BibleOverviewFilter[]>;
const ALL_FILTERS = ['all'] as const;

const ENTRY_PAGE_SIZE = 24;

export interface EditorSeriesBibleViewProps {
  workspaceRole?: string | null;
  /** Chỉ xem (Letterer L03): không có xác nhận canon / yêu cầu làm lại. */
  readOnly?: boolean;
  /** Thay dòng mô tả dưới tiêu đề (mặc định: tên series, kèm "chỉ xem" khi readOnly). */
  description?: React.ReactNode;
  /** Nút ở góc phải tiêu đề, vd. Writer "Tạo mục nháp". */
  headerActions?: React.ReactNode;
  /** Mục vai hiện tại cần làm: được chọn sẵn và đếm vào số trên tab loại. */
  isEntryActionable?: (entry: BibleEntryDto) => boolean;
  /** Thao tác của vai trên mục đang chọn, đặt ngay trên khung chi tiết. */
  renderEntryActions?: (entry: BibleEntryDto) => React.ReactNode;
  preferredRevisionId?: (entry: BibleEntryDto) => string | null | undefined;
  className?: string;
}

/** E05 · Series Bible phía Editor: danh sách theo loại + xác nhận canon / yêu cầu làm lại. */
export const EditorSeriesBibleView: React.FC<EditorSeriesBibleViewProps> = ({
  workspaceRole,
  readOnly = false,
  description,
  headerActions,
  isEntryActionable,
  renderEntryActions,
  preferredRevisionId,
  className,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const role = normalizeWorkspaceRole(workspaceRole);
  const isEditor = !readOnly && role === 'EDITOR';
  const productionView = isEditor && searchParams.get('view') === 'production';
  const filters: readonly BibleOverviewFilter[] =
    role === 'ARTIST' || role === 'WRITER' || role === 'LETTERER' || isEditor
      ? OVERVIEW_FILTERS[role]
      : ALL_FILTERS;
  const queueFilter = filters.find((filter) => filter === searchParams.get('queue')) ?? 'all';

  const meQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: () => authService.getMe(),
    staleTime: 5 * 60 * 1000,
  });
  const seriesQuery = useQuery({
    queryKey: ['series', seriesId],
    queryFn: () => seriesService.getSeriesById(seriesId),
    enabled: Boolean(seriesId),
  });
  const bibleQuery = useQuery({
    queryKey: ['bible', seriesId],
    queryFn: () => bibleService.getSeriesBible(seriesId),
    enabled: Boolean(seriesId),
    staleTime: 30 * 1000,
    refetchInterval: productionView ? 30_000 : false,
  });
  const queueQuery = useQuery({
    queryKey: ['bible-design-queue', seriesId],
    queryFn: () => bibleService.getBibleDesignQueue(seriesId),
    enabled: Boolean(seriesId),
    staleTime: 30 * 1000,
  });

  const entries = useMemo(
    () => (bibleQuery.data?.entries ?? []).filter((e) => e.isActive !== false && !e.isCrowd),
    [bibleQuery.data],
  );
  const pendingByEntry = useMemo(
    () =>
      new Map(
        (queueQuery.data ?? [])
          .filter((q) => q.reviewStatus === 'ConceptSubmitted')
          .map((q) => [q.entryId, q]),
      ),
    [queueQuery.data],
  );
  const queueByEntry = useMemo(
    () => indexBibleDesignQueue(queueQuery.data ?? []),
    [queueQuery.data],
  );

  const entryStatuses = useMemo(
    () =>
      new Map(
        entries.map((entry) => [
          entry.id,
          getBibleEntryOverviewStatuses(entry, queueByEntry.get(entry.id)),
        ]),
      ),
    [entries, queueByEntry],
  );

  const matchingQueueItem = (entry: BibleEntryDto, filter: BibleOverviewFilter) =>
    queueByEntry.get(entry.id)?.find((item) => {
      if (filter === 'draw' || filter === 'redraw') {
        // Artist chỉ vẽ thời kỳ Editor giao cho mình (BE chặn người khác bắt đầu vẽ).
        if (role === 'ARTIST' && item.assignedArtistUserId !== meQuery.data?.id) return false;
        return (
          !entry.isStub &&
          !item.isStub &&
          item.reviewStatus === (filter === 'draw' ? 'Draft' : 'ReworkRequired')
        );
      }
      if (filter !== 'review' || item.reviewStatus !== 'ConceptSubmitted') return false;
      const pending = entry.pendingReviewRevision;
      const artistId =
        item.artistUserId ?? (pending?.id === item.revisionId ? pending.artistUserId : null);
      return !artistId || artistId !== meQuery.data?.id;
    });

  const matchesFilter = (entry: BibleEntryDto, filter: BibleOverviewFilter): boolean => {
    if (filter === 'all') return true;
    if (filter === 'define') return Boolean(entry.isStub);
    if (filter === 'canon') return isCanonEntry(entry);
    return Boolean(matchingQueueItem(entry, filter));
  };

  const [search, setSearch] = useState(() => searchParams.get('search') ?? '');

  const byCategory = useMemo(() => {
    const map = new Map<CategoryKey, BibleEntryDto[]>();
    for (const key of CATEGORIES) map.set(key, []);
    for (const e of entries) map.get(toCategoryKey(e.category))!.push(e);
    return map;
  }, [entries]);

  const rawCat = searchParams.get('cat');
  const entryParam = searchParams.get('entry');
  const linkedEntry = entries.find((entry) => entry.id === entryParam);
  const category = isCategoryKey(rawCat)
    ? rawCat
    : linkedEntry
      ? toCategoryKey(linkedEntry.category)
      : 'char';
  const categoryList = byCategory.get(category) ?? [];
  const needle = search.trim().toLocaleLowerCase();
  const searchedList = needle
    ? categoryList.filter(
        (e) =>
          e.name.toLocaleLowerCase().includes(needle) ||
          e.code.toLocaleLowerCase().includes(needle),
      )
    : categoryList;
  const list = searchedList.filter((entry) => matchesFilter(entry, queueFilter));
  const listPage = useClientPagination(
    list,
    ENTRY_PAGE_SIZE,
    `${seriesId}|${category}|${queueFilter}|${needle}`,
  );
  const visibleEntries = list.slice(0, listPage.page * ENTRY_PAGE_SIZE);
  const selected = list.find((entry) => entry.id === entryParam);
  const selectedId = selected?.id ?? '';

  const historyQuery = useQuery({
    queryKey: ['bible-entry-history', seriesId, selectedId],
    queryFn: () => bibleService.getEntryHistory(seriesId, selectedId),
    enabled: Boolean(seriesId && selectedId),
    staleTime: 30 * 1000,
  });

  const eras = useMemo(() => {
    if (!selected) return [];
    const known = [selected.effectiveRevision, selected.pendingReviewRevision].filter(
      (r): r is BibleEntryRevisionDto => Boolean(r),
    );
    return groupRevisionsIntoVariants([...known, ...(historyQuery.data ?? [])]).map((v) => {
      const pending = v.revisions.find((r) => r.reviewStatus === 'ConceptSubmitted');
      const shown = pending ?? v.latestRevision;
      return {
        key: v.variantKey,
        label: v.variantLabel,
        isPending: Boolean(pending),
        hasEffective: v.revisions.some((r) => r.id === selected.effectiveRevision?.id),
        revisions: v.revisions,
        revision: shown,
      };
    });
  }, [selected, historyQuery.data]);

  const ownsSelection = !entryParam || entryParam === selected?.id;
  const eraParam = ownsSelection ? searchParams.get('era') : null;
  // Link từ hàng chờ mang `rev`: mở đúng era chứa bản đó. Người duyệt mặc định thấy era đang chờ
  // duyệt trước era đang hiệu lực, để nút Xác nhận/Yêu cầu làm lại hiện ngay.
  const revParam = ownsSelection ? searchParams.get('rev') : null;
  const preferredId =
    selected &&
    (queueFilter === 'all'
      ? preferredRevisionId?.(selected)
      : queueFilter === 'canon'
        ? selected.effectiveRevision?.id
        : matchingQueueItem(selected, queueFilter)?.revisionId);
  const findEraForRevision = (id?: string | null) =>
    id ? eras.find((era) => era.revisions.some((rev) => rev.id === id)) : undefined;
  const currentEra =
    findEraForRevision(revParam) ??
    eras.find((e) => e.key === eraParam) ??
    findEraForRevision(preferredId) ??
    (isEditor ? eras.find((e) => e.isPending) : undefined) ??
    eras.find((e) => e.hasEffective) ??
    eras.find((e) => e.isPending) ??
    eras[eras.length - 1];
  const currentRevision =
    currentEra?.revisions.find(
      (rev) => rev.id === (revParam ?? (!eraParam ? preferredId : null)),
    ) ?? currentEra?.revision;
  const requestedRevisionId = revParam ?? (!eraParam ? preferredId : null);
  const missingRevision = Boolean(requestedRevisionId && !findEraForRevision(requestedRevisionId));
  const awaitingRevision = missingRevision && historyQuery.isLoading;
  const revisionError =
    missingRevision && !awaitingRevision
      ? t(
          historyQuery.isError
            ? 'production.seriesBible.historyError'
            : 'bible.view.overviewRevisionUnavailable',
        )
      : undefined;
  const history = [...(historyQuery.data ?? [])].sort((a, b) => b.versionNumber - a.versionNumber);

  const setParams = (patch: Record<string, string | null>) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) {
          if (v) next.set(k, v);
          else next.delete(k);
        }
        return next;
      },
      { replace: true },
    );

  // Chọn mục trong danh sách là mở thẳng hồ sơ đầy đủ (nhận xét, duyệt, giao người vẽ…),
  // không qua màn chi tiết trung gian. Link có sẵn `entry` vẫn vào màn chi tiết như cũ.
  const openDossier = (entry: BibleEntryDto) =>
    setParams({
      entry: entry.id,
      workbench: entry.id,
      revisionId:
        (queueFilter === 'all'
          ? preferredRevisionId?.(entry)
          : queueFilter === 'canon'
            ? entry.effectiveRevision?.id
            : matchingQueueItem(entry, queueFilter)?.revisionId) ?? null,
      rev: null,
      era: null,
      search: search || null,
    });

  const isLoading = bibleQuery.isLoading || queueQuery.isLoading;
  const loadError = bibleQuery.error ?? queueQuery.error;

  return (
    <div
      className={cn('space-y-4 px-7 pb-10 pt-5 max-md:p-4', className)}
      data-testid='editor-series-bible'
    >
      <PageHeader
        title={t('production.seriesBible.title', 'Series Bible')}
        description={
          description ??
          [
            readOnly
              ? t(
                  'production.seriesBible.readOnlySubtitle',
                  { series: seriesQuery.data?.title ?? '' },
                  `${seriesQuery.data?.title ?? ''} · chỉ xem`,
                )
              : (seriesQuery.data?.title ?? ''),
            pendingByEntry.size > 0
              ? t('production.seriesBible.pendingCount', { count: pendingByEntry.size })
              : null,
          ]
            .filter(Boolean)
            .join(' · ')
        }
        actions={headerActions}
      />

      {isEditor && (
        <SegTabs
          aria-label={t('bible.productionBoard.view')}
          value={productionView ? 'production' : 'resources'}
          onChange={(view) => setParams({ view: view === 'production' ? view : null })}
          items={[
            { id: 'resources', label: t('bible.productionBoard.resources') },
            { id: 'production', label: t('bible.productionBoard.title') },
          ]}
        />
      )}

      {isLoading ? (
        <div className='grid grid-cols-1 gap-4 md:grid-cols-[280px_1fr]'>
          <Skeleton className='h-64 w-full rounded-xl' />
          <Skeleton className='h-64 w-full rounded-xl' />
        </div>
      ) : loadError ? (
        <Alert
          tone='danger'
          title={t('production.scriptBible.bibleError', 'Không tải được Series Bible')}
          action={
            <Button
              size='sm'
              variant='secondary'
              onClick={() => {
                void bibleQuery.refetch();
                void queueQuery.refetch();
              }}
            >
              {t('production.retry', 'Thử lại')}
            </Button>
          }
        />
      ) : productionView ? (
        <BibleProductionTable
          seriesId={seriesId}
          entries={byCategory.get('char') ?? []}
          onOpen={(entryId, revisionId) =>
            setParams({
              workbench: entryId,
              revisionId: revisionId ?? null,
            })
          }
        />
      ) : (
        <>
          {role === 'ARTIST' && (
            <ArtistAssignedBibleWork
              items={artistAssignedBibleWork(queueQuery.data ?? [], meQuery.data?.id)}
              onOpen={(item) => {
                const entry = entries.find((candidate) => candidate.id === item.entryId);
                setParams({
                  cat: entry ? toCategoryKey(entry.category) : null,
                  queue: null,
                  entry: item.entryId,
                  era: null,
                  rev: item.revisionId,
                });
              }}
            />
          )}
          <BibleOverviewStatusSummary entries={entryStatuses} />
          <SegTabs
            aria-label={t('production.scriptBible.categories', 'Loại mục Bible')}
            value={category}
            onChange={(id) => setParams({ cat: id, entry: null, rev: null, era: null })}
            items={CATEGORIES.map((key) => {
              const items = byCategory.get(key) ?? [];
              const pending = items.filter(
                (e) => pendingByEntry.has(e.id) || Boolean(isEntryActionable?.(e)),
              ).length;
              return {
                id: key,
                label: t(`production.scriptBible.category.${key}`, key),
                count:
                  items.length === 0 ? undefined : (
                    <span className='inline-flex items-center gap-1'>
                      <span className='text-xs text-studio-ink-subtle dark:text-stone-400'>
                        {items.length}
                      </span>
                      {pending > 0 && (
                        <span className='rounded-full bg-amber-100 px-1.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'>
                          {pending}
                        </span>
                      )}
                    </span>
                  ),
              };
            })}
          />

          {filters.length > 1 && (
            <BibleOverviewQuickFilters
              filters={filters}
              value={queueFilter}
              count={(filter) =>
                searchedList.filter((entry) => matchesFilter(entry, filter)).length
              }
              onChange={(filter) => {
                if (filter === queueFilter) return;
                const retainSelection = selected && matchesFilter(selected, filter);
                setParams({
                  queue: filter === 'all' ? null : filter,
                  entry: retainSelection ? selected.id : null,
                  ...(retainSelection && ownsSelection ? {} : { era: null, rev: null }),
                });
              }}
            />
          )}

          {categoryList.length === 0 ? (
            <EmptyState title={t('production.seriesBible.emptyCategory', 'Chưa có mục nào')} />
          ) : (
            <div className='space-y-3'>
              {!selected && (
                <SearchInput
                  className='w-full sm:max-w-sm'
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  onClear={() => setSearch('')}
                  clearLabel={t('production.seriesBible.clearSearch')}
                  placeholder={t('production.seriesBible.searchPlaceholder')}
                  aria-label={t('production.seriesBible.searchPlaceholder')}
                />
              )}
              {!selected ? (
                list.length ? (
                  <>
                    <ul className='grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4'>
                      {visibleEntries.map((entry) => (
                        <li key={entry.id}>
                          <BibleOverviewEntryCard
                            name={entry.name}
                            subtitle={entry.subtitle}
                            imageUrl={
                              entry.effectiveRevision?.conceptImageUrl ||
                              entry.effectiveRevision?.referenceImageUrl ||
                              entry.referenceImageUrl ||
                              entry.pendingReviewRevision?.conceptImageUrl ||
                              entry.pendingReviewRevision?.referenceImageUrl
                            }
                            statuses={pickActionableStatus(entryStatuses.get(entry.id))}
                            onSelect={() => openDossier(entry)}
                          />
                        </li>
                      ))}
                    </ul>
                    {listPage.page < listPage.totalPages && (
                      <div className='flex justify-center'>
                        <Button
                          size='sm'
                          variant='secondary'
                          onClick={() => listPage.setPage(listPage.page + 1)}
                          data-testid='bible-entries-show-more'
                        >
                          {t('production.seriesBible.showMore', {
                            count: list.length - visibleEntries.length,
                          })}
                        </Button>
                      </div>
                    )}
                  </>
                ) : (
                  <EmptyState title={t('production.seriesBible.noMatch')} />
                )
              ) : (
                <div className='min-w-0 space-y-3'>
                  <Button
                    size='sm'
                    variant='ghost'
                    leadingIcon={<ArrowLeft className='size-4' />}
                    onClick={() => setParams({ cat: category, entry: null, era: null, rev: null })}
                  >
                    {t('bible.view.backToOverview')}
                  </Button>
                  <BibleEntryReviewPanel
                    key={`${selected.id}:${currentRevision?.id ?? ''}`}
                    entry={selected}
                    revision={currentRevision ?? null}
                    overview={{
                      awaitingRevision,
                      revisionError,
                      variantLabel: currentRevision
                        ? getRevisionVariantLabel(currentRevision)
                        : undefined,
                      variantPicker:
                        currentEra && eras.length > 1 ? (
                          <SegTabs
                            aria-label={t('production.seriesBible.erasAria')}
                            value={currentEra.key}
                            onChange={(key) =>
                              setParams({ entry: selected.id, era: key, rev: null })
                            }
                            items={eras.map((era) => ({ id: era.key, label: era.label }))}
                          />
                        ) : undefined,
                      details: (
                        <BibleEntryDossierSummary
                          key={`summary:${selected.id}:${currentRevision?.id ?? ''}`}
                          seriesId={seriesId}
                          entry={selected}
                          revision={currentRevision ?? null}
                          variantRevisions={currentEra?.revisions}
                        />
                      ),
                      actions: (
                        <>
                          {renderEntryActions?.(selected)}
                          <Button
                            size='sm'
                            variant='primary'
                            disabled={missingRevision}
                            leadingIcon={<BookOpen className='size-4' />}
                            onClick={() =>
                              setParams({
                                entry: selected.id,
                                workbench: selected.id,
                                revisionId: currentRevision?.id ?? null,
                                search: search || null,
                              })
                            }
                          >
                            {t('bible.view.openDossier')}
                          </Button>
                        </>
                      ),
                    }}
                    blockingChapterNumbers={pendingByEntry.get(selected.id)?.waitingChapterNumbers}
                    workspaceId={workspaceId}
                    seriesId={seriesId}
                    currentUserId={meQuery.data?.id}
                    isEditor={isEditor}
                    showOpenBibleLink={false}
                    onDecided={async (message) => {
                      toast.success(message);
                      await Promise.all([
                        queryClient.invalidateQueries({ queryKey: ['bible', seriesId] }),
                        queryClient.invalidateQueries({
                          queryKey: ['bible-entry-history', seriesId, selected.id],
                        }),
                        queryClient.invalidateQueries({
                          queryKey: ['bible-design-queue', seriesId],
                        }),
                        queryClient.invalidateQueries({ queryKey: ['chapter-readiness'] }),
                        queryClient.invalidateQueries({
                          queryKey: [EDITOR_DASHBOARD_QUERY_KEY, workspaceId],
                        }),
                        queryClient.invalidateQueries({
                          queryKey: getSeriesReviewStatsQueryKey(seriesId),
                        }),
                      ]);
                    }}
                    onError={(message) => toast.danger(t('common.error', 'Lỗi'), message)}
                  />
                  <details className='group rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure p-3 dark:border-stone-800 dark:bg-studio-paper-pure'>
                    <summary className='flex cursor-pointer list-none items-center gap-1.5 text-xs font-semibold text-studio-ink-muted dark:text-stone-300'>
                      <ChevronRight
                        className='h-3.5 w-3.5 transition-transform group-open:rotate-90'
                        aria-hidden='true'
                      />
                      {t('production.seriesBible.historyTitle', 'Lịch sử phiên bản')}
                      {historyQuery.data && (
                        <span className='font-normal text-studio-ink-subtle dark:text-stone-400'>
                          {`(${historyQuery.data.length})`}
                        </span>
                      )}
                    </summary>
                    <div className='mt-2'>
                      {historyQuery.isLoading ? (
                        <Skeleton className='h-16 w-full rounded-lg' />
                      ) : historyQuery.isError ? (
                        <Alert
                          tone='danger'
                          title={t(
                            'production.seriesBible.historyError',
                            'Không tải được lịch sử phiên bản',
                          )}
                          action={
                            <Button
                              size='sm'
                              variant='secondary'
                              onClick={() => void historyQuery.refetch()}
                            >
                              {t('production.retry', 'Thử lại')}
                            </Button>
                          }
                        />
                      ) : history.length === 0 ? (
                        <p className='text-xs text-studio-ink-subtle dark:text-stone-400'>
                          {t('production.seriesBible.historyEmpty', 'Chưa có phiên bản nào')}
                        </p>
                      ) : (
                        <ol className='divide-y divide-studio-line-soft dark:divide-stone-800'>
                          {history.map((rev) => {
                            const status = rev.reviewStatus
                              ? REVIEW_STATUS_LABEL[rev.reviewStatus]
                              : undefined;
                            return (
                              <li key={rev.id} className='py-2 text-xs'>
                                <div className='flex flex-wrap items-center gap-x-2 gap-y-0.5'>
                                  <Button
                                    size='sm'
                                    variant='ghost'
                                    aria-pressed={currentRevision?.id === rev.id}
                                    onClick={() =>
                                      setParams({ entry: selected.id, rev: rev.id, era: null })
                                    }
                                  >
                                    {`v${rev.versionNumber}`}
                                  </Button>
                                  {rev.stageName && (
                                    <span className='text-studio-ink-muted dark:text-stone-300'>
                                      {rev.stageName}
                                    </span>
                                  )}
                                  {status && (
                                    <span className='text-studio-ink-subtle dark:text-stone-400'>
                                      {t(status.key, status.fallback)}
                                    </span>
                                  )}
                                  <span className='ml-auto tabular-nums text-studio-ink-subtle dark:text-stone-400'>
                                    {formatDate(rev.createdAt)}
                                  </span>
                                </div>
                                {rev.summary && (
                                  <p className='mt-0.5 text-studio-ink-muted dark:text-stone-400'>
                                    {rev.summary}
                                  </p>
                                )}
                                {rev.reworkFeedback && (
                                  <p className='mt-0.5 text-rose-700 dark:text-rose-400'>
                                    {rev.reworkFeedback}
                                  </p>
                                )}
                              </li>
                            );
                          })}
                        </ol>
                      )}
                    </div>
                  </details>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default EditorSeriesBibleView;
