import React, { useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { authService } from '@/services/auth.service';
import { bibleService, type BibleEntryDto } from '@/services/bible.service';
import { seriesService } from '@/services/series.service';
import { PageHeader } from '@/shared/ui/Surface';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { useToast } from '@/shared/context/ToastContext';
import { EDITOR_DASHBOARD_QUERY_KEY } from '@/roles/editor/hooks/useEditorQueue';
import { toCategoryKey } from '@/shared/features/production/bibleCategory';
import { BibleEntryReviewPanel } from './BibleEntryReviewPanel';

const CATEGORIES = ['char', 'loc', 'prop', 'term', 'style', 'plot'] as const;
type CategoryKey = (typeof CATEGORIES)[number];

const isCategoryKey = (v: string | null): v is CategoryKey =>
  Boolean(v && (CATEGORIES as readonly string[]).includes(v));

const isCanonEntry = (entry: BibleEntryDto) =>
  Boolean(
    entry.effectiveRevision?.isLocked || entry.effectiveRevision?.reviewStatus === 'CanonLocked',
  );

export interface EditorSeriesBibleViewProps {
  workspaceRole?: string | null;
  /** Chỉ xem (Letterer L03): không có xác nhận canon / yêu cầu làm lại. */
  readOnly?: boolean;
}

/** E05 · Series Bible phía Editor: danh sách theo loại + xác nhận canon / yêu cầu làm lại. */
export const EditorSeriesBibleView: React.FC<EditorSeriesBibleViewProps> = ({
  workspaceRole,
  readOnly = false,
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

  const byCategory = useMemo(() => {
    const map = new Map<CategoryKey, BibleEntryDto[]>();
    for (const key of CATEGORIES) map.set(key, []);
    for (const e of entries) map.get(toCategoryKey(e.category))!.push(e);
    return map;
  }, [entries]);

  const rawCat = searchParams.get('cat');
  const category: CategoryKey = isCategoryKey(rawCat) ? rawCat : 'char';
  const list = byCategory.get(category) ?? [];
  const entryParam = searchParams.get('entry');
  const selected =
    list.find((e) => e.id === entryParam) ?? list.find((e) => pendingByEntry.has(e.id)) ?? list[0];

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
    <div className='space-y-4 px-7 pb-10 pt-5 max-md:p-4' data-testid='editor-series-bible'>
      <PageHeader
        title={t('production.seriesBible.title', 'Series Bible')}
        description={
          readOnly
            ? t(
                'production.seriesBible.readOnlySubtitle',
                { series: seriesQuery.data?.title ?? '' },
                `${seriesQuery.data?.title ?? ''} · chỉ xem`,
              )
            : (seriesQuery.data?.title ?? '')
        }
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
            onChange={(id) => setParams({ cat: id, entry: null, rev: null })}
            items={CATEGORIES.map((key) => {
              const items = byCategory.get(key) ?? [];
              const pending = items.filter((e) => pendingByEntry.has(e.id)).length;
              return {
                id: key,
                label: t(`production.scriptBible.category.${key}`, key),
                count: (
                  <span className='inline-flex items-center gap-1'>
                    <span className='text-xs text-stone-500'>{items.length}</span>
                    {pending > 0 && (
                      <span className='rounded-full bg-amber-100 px-1.5 text-xs font-semibold text-amber-800'>
                        {pending}
                      </span>
                    )}
                  </span>
                ),
              };
            })}
          />

          {list.length === 0 ? (
            <EmptyState title={t('production.seriesBible.emptyCategory', 'Chưa có mục nào')} />
          ) : (
            <div className='grid grid-cols-1 items-start gap-4 md:grid-cols-[280px_1fr]'>
              <ul className='space-y-1 rounded-xl border border-stone-200/80 bg-white p-2'>
                {list.map((entry) => {
                  const active = entry.id === selected?.id;
                  const pending = pendingByEntry.has(entry.id);
                  return (
                    <li key={entry.id}>
                      <button
                        type='button'
                        aria-pressed={active}
                        onClick={() => setParams({ entry: entry.id, rev: null })}
                        className={cn(
                          'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs',
                          active
                            ? 'bg-orange-50 text-stone-900'
                            : 'text-stone-700 hover:bg-stone-50',
                        )}
                      >
                        <span className='min-w-0'>
                          <span className='block truncate font-semibold'>{entry.name}</span>
                          <span className='block truncate text-stone-500'>
                            {entry.subtitle || entry.code}
                          </span>
                        </span>
                        {pending ? (
                          <span className='shrink-0 rounded-full bg-amber-100 px-1.5 text-xs font-semibold text-amber-800'>
                            {readOnly
                              ? t('production.seriesBible.waitingEditor', 'Chờ Editor xác nhận')
                              : t('production.seriesBible.waitingYou', 'Chờ bạn xác nhận')}
                          </span>
                        ) : isCanonEntry(entry) ? (
                          <Check
                            className='h-3.5 w-3.5 shrink-0 text-stone-400'
                            aria-hidden='true'
                          />
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>

              {selected && (
                <BibleEntryReviewPanel
                  entry={selected}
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
                      queryClient.invalidateQueries({ queryKey: ['bible-design-queue', seriesId] }),
                      queryClient.invalidateQueries({ queryKey: ['chapter-readiness'] }),
                      queryClient.invalidateQueries({
                        queryKey: [EDITOR_DASHBOARD_QUERY_KEY, workspaceId],
                      }),
                    ]);
                  }}
                  onError={(message) => toast.danger(t('common.error', 'Lỗi'), message)}
                />
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default EditorSeriesBibleView;
