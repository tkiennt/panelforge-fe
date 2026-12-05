import React, { useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { authService } from '@/services/auth.service';
import {
  bibleService,
  type BibleEntryDto,
  type BibleEntryRevisionDto,
} from '@/services/bible.service';
import { seriesService } from '@/services/series.service';
import { PageHeader } from '@/shared/ui/Surface';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { SearchInput } from '@/shared/ui/Field';
import { formatDate } from '@/shared/ui/dashboard/format';
import { groupRevisionsIntoVariants } from '@/shared/features/series-bible/revisionVariants';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { useToast } from '@/shared/context/ToastContext';
import {
  EDITOR_DASHBOARD_QUERY_KEY,
  getSeriesReviewStatsQueryKey,
} from '@/roles/editor/hooks/useEditorQueue';
import { toCategoryKey } from '@/shared/features/production/bibleCategory';
import { BibleEntryReviewPanel } from './BibleEntryReviewPanel';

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
  renderEntryActions?: (entry: BibleEntryDto, revisionId?: string) => React.ReactNode;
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
  const isEditor = !readOnly && ['EDITOR', '4'].includes(String(workspaceRole ?? '').toUpperCase());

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
  const list = needle
    ? categoryList.filter(
        (e) =>
          e.name.toLocaleLowerCase().includes(needle) ||
          e.code.toLocaleLowerCase().includes(needle),
      )
    : categoryList;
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
    if (!selected || category !== 'char') return [];
    const known = [selected.effectiveRevision, selected.pendingReviewRevision].filter(
      (r): r is BibleEntryRevisionDto => Boolean(r),
    );
    return groupRevisionsIntoVariants([...(historyQuery.data ?? []), ...known]).map((v) => {
      const pending = v.revisions.find((r) => r.reviewStatus === 'ConceptSubmitted');
      const shown = pending ?? v.latestRevision;
      return {
        key: v.variantKey,
        label: v.variantLabel,
        isPending: Boolean(pending),
        hasEffective: v.revisions.some((r) => r.id === selected.effectiveRevision?.id),
        revisionIds: v.revisions.map((r) => r.id),
        revision: known.find((r) => r.id === shown.id) ?? shown,
      };
    });
  }, [selected, category, historyQuery.data]);

  const eraParam = searchParams.get('era');
  // Link từ hàng chờ mang `rev`: mở đúng era chứa bản đó. Người duyệt mặc định thấy era đang chờ
  // duyệt trước era đang hiệu lực, để nút Xác nhận/Yêu cầu làm lại hiện ngay.
  const revParam = searchParams.get('rev');
  const currentEra =
    eras.find((e) => e.key === eraParam) ??
    (revParam ? eras.find((e) => e.revisionIds.includes(revParam)) : undefined) ??
    (isEditor ? eras.find((e) => e.isPending) : undefined) ??
    eras.find((e) => e.hasEffective) ??
    eras.find((e) => e.isPending) ??
    eras[eras.length - 1];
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
                  <ul className='space-y-1 rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure p-2 dark:border-stone-800 dark:bg-stone-900'>
                    {list.map((entry) => {
                      const active = entry.id === selected?.id;
                      const pending = pendingByEntry.has(entry.id);
                      const roleBadge = entryBadge?.(entry);
                      return (
                        <li key={entry.id}>
                          <button
                            type='button'
                            aria-pressed={active}
                            onClick={() => setParams({ entry: entry.id, rev: null, era: null })}
                            className={cn(
                              'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs',
                              active
                                ? 'bg-studio-accent-soft text-studio-ink dark:bg-orange-950/30 dark:text-stone-100'
                                : 'text-studio-ink-muted hover:bg-studio-paper-warm dark:text-stone-300 dark:hover:bg-stone-800',
                            )}
                          >
                            <span className='min-w-0'>
                              <span className='block truncate font-semibold'>{entry.name}</span>
                              <span className='block truncate text-studio-ink-subtle dark:text-stone-400'>
                                {entry.subtitle || entry.code}
                              </span>
                            </span>
                            {roleBadge ? (
                              roleBadge
                            ) : pending ? (
                              <span className='shrink-0 rounded-full bg-amber-100 px-1.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'>
                                {readOnly
                                  ? t('production.seriesBible.waitingEditor', 'Chờ Editor xác nhận')
                                  : t('production.seriesBible.waitingYou', 'Chờ bạn xác nhận')}
                              </span>
                            ) : isCanonEntry(entry) ? (
                              <Check
                                className='h-3.5 w-3.5 shrink-0 text-studio-ink-faint dark:text-stone-500'
                                aria-hidden='true'
                              />
                            ) : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {selected && (
                <div className='min-w-0 space-y-3'>
                  <div className='flex justify-end'>
                    <Button
                      size='sm'
                      variant='secondary'
                      onClick={() =>
                        setParams({
                          workbench: selected.id,
                          revisionId: currentEra?.revision?.id ?? null,
                        })
                      }
                    >
                      {t('bible.detailModal.openWorkbench', 'Open Series Bible details')}
                    </Button>
                  </div>
                  {currentEra && (
                    <div className='space-y-1.5'>
                      <p className='text-xs text-studio-ink-subtle dark:text-stone-400'>
                        {t(
                          'production.seriesBible.eraCount',
                          { count: eras.length },
                          `${eras.length} era`,
                        )}
                      </p>
                      <SegTabs
                        aria-label={t('production.seriesBible.erasAria', 'Era của nhân vật')}
                        value={currentEra.key}
                        onChange={(key) => setParams({ era: key })}
                        items={eras.map((era) => ({
                          id: era.key,
                          label: era.label,
                          count: era.isPending ? (
                            <span className='rounded-full bg-amber-100 px-1.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'>
                              {t('production.seriesBible.eraPending', 'chờ duyệt')}
                            </span>
                          ) : undefined,
                        }))}
                      />
                    </div>
                  )}
                  {renderEntryActions?.(selected, currentEra?.revision?.id)}
                  <BibleEntryReviewPanel
                    entry={selected}
                    revision={currentEra?.revision}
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
                                  <span className='font-semibold text-studio-ink dark:text-stone-100'>
                                    {`v${rev.versionNumber}`}
                                  </span>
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
