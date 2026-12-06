import React, { useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, ChevronRight, FileText, Image as ImageIcon, Lock } from 'lucide-react';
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
import { Card, PageHeader } from '@/shared/ui/Surface';
import { Badge } from '@/shared/ui/Badge';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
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
  /** Nhãn riêng của vai trên một mục trong danh sách; null dùng nhãn mặc định. */
  entryBadge?: (entry: BibleEntryDto) => React.ReactNode;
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
  entryBadge,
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

  const matchingQueueItem = (entry: BibleEntryDto, filter: BibleOverviewFilter) =>
    queueByEntry.get(entry.id)?.find((item) => {
      if (filter === 'draw' || filter === 'redraw') {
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
  const category: CategoryKey = isCategoryKey(rawCat) ? rawCat : 'char';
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
  const entryParam = searchParams.get('entry');
  const selected =
    list.find((e) => e.id === entryParam) ??
    (isEntryActionable ? list.find(isEntryActionable) : undefined) ??
    list.find((e) => pendingByEntry.has(e.id)) ??
    list[0];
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
      ) : (
        <>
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
                count: (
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
            <div className='grid grid-cols-1 items-start gap-4 md:grid-cols-[280px_1fr]'>
              <div className='space-y-2'>
                <SearchInput
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onClear={() => setSearch('')}
                  clearLabel={t('production.seriesBible.clearSearch', 'Xoá tìm kiếm')}
                  placeholder={t(
                    'production.seriesBible.searchPlaceholder',
                    'Tìm theo tên hoặc mã',
                  )}
                  aria-label={t('production.seriesBible.searchPlaceholder', 'Tìm theo tên hoặc mã')}
                />
                {list.length === 0 ? (
                  <p className='rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure p-3 text-center text-xs text-studio-ink-subtle dark:border-stone-800 dark:bg-stone-900 dark:text-stone-400'>
                    {t('production.seriesBible.noMatch', 'Không có mục khớp')}
                  </p>
                ) : (
                  <Card className='p-1.5'>
                    <ul className='divide-y divide-studio-line-soft/70'>
                      {list.map((entry) => {
                        const active = entry.id === selected?.id;
                        const pending = pendingByEntry.has(entry.id);
                        const filterBadge =
                          queueFilter === 'draw' || queueFilter === 'redraw' ? queueFilter : null;
                        const roleBadge = filterBadge ? (
                          <Badge size='sm' tone={filterBadge === 'redraw' ? 'danger' : 'brand'}>
                            {t(`bible.view.quickFilters.${filterBadge}`)}
                          </Badge>
                        ) : (
                          entryBadge?.(entry)
                        );
                        const thumbnail =
                          entry.effectiveRevision?.conceptImageUrl ||
                          entry.effectiveRevision?.referenceImageUrl ||
                          entry.referenceImageUrl ||
                          entry.pendingReviewRevision?.conceptImageUrl ||
                          entry.pendingReviewRevision?.referenceImageUrl;
                        const Icon = ['char', 'loc', 'prop'].includes(category)
                          ? ImageIcon
                          : FileText;
                        return (
                          <li key={entry.id}>
                            <button
                              type='button'
                              aria-pressed={active}
                              onClick={() => setParams({ entry: entry.id, rev: null, era: null })}
                              className={cn(
                                'flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent',
                                active
                                  ? 'bg-studio-accent-soft text-studio-ink dark:bg-orange-950/30 dark:text-stone-100'
                                  : 'text-studio-ink-muted hover:bg-studio-paper-warm dark:text-stone-300 dark:hover:bg-stone-800',
                              )}
                            >
                              <span
                                className='grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg border border-studio-line-soft bg-studio-paper-warm text-studio-ink-subtle'
                                aria-hidden='true'
                              >
                                {thumbnail ? (
                                  <AuthenticatedImage
                                    src={thumbnail}
                                    alt=''
                                    className='size-full object-cover'
                                  />
                                ) : (
                                  <Icon className='size-4' />
                                )}
                              </span>
                              <span className='min-w-0 flex-1'>
                                <span
                                  className='block truncate text-sm font-semibold'
                                  title={entry.name}
                                >
                                  {entry.name}
                                </span>
                                {entry.subtitle && (
                                  <span className='block truncate text-xs text-studio-ink-subtle'>
                                    {entry.subtitle}
                                  </span>
                                )}
                              </span>
                              {roleBadge ? (
                                roleBadge
                              ) : pending ? (
                                <span className='shrink-0 rounded-full bg-amber-100 px-1.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'>
                                  {readOnly
                                    ? t(
                                        'production.seriesBible.waitingEditor',
                                        'Chờ Editor xác nhận',
                                      )
                                    : t('production.seriesBible.waitingYou', 'Chờ bạn xác nhận')}
                                </span>
                              ) : isCanonEntry(entry) ? (
                                <Badge
                                  tone='success'
                                  size='sm'
                                  icon={<Lock aria-hidden='true' />}
                                  title={t('production.scriptBible.status.canon')}
                                >
                                  Canon
                                </Badge>
                              ) : entry.effectiveRevision?.reviewStatus === 'ReworkRequired' ? (
                                <Badge tone='danger' size='sm'>
                                  {t('bible.detailModal.stepRework')}
                                </Badge>
                              ) : (
                                <Badge size='sm'>{t('bible.detailModal.stepDraft')}</Badge>
                              )}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </Card>
                )}
              </div>

              {selected && (
                <div className='min-w-0 space-y-3'>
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
                  <details className='group rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure p-3 dark:border-stone-800 dark:bg-stone-900'>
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
