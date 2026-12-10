import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Eye, Flame, Minus, RefreshCw, Sparkles, Trophy } from 'lucide-react';
import { EmptyState, Skeleton, Tabs } from '@/shared/ui';
import { SeriesCover } from '@/shared/components/SeriesCover';
import { useTranslation } from '@/lib/i18n';
import {
  catalogRankingService,
  type CatalogGenreDto,
  type MovementUnavailableReason,
  type RankingEntryDto,
  type RankingMovementDto,
  type RankingOverviewDto,
  type RankingPageDto,
  type RankingPeriodKey,
  type RankingType,
  type RecentlyReleasedSeriesDto,
  type TrendingResponseDto,
} from '@/services/catalogRanking.service';

const PAGE_SIZE = 20;
const SIDE_LIMIT = 5;
const PERIODS: RankingPeriodKey[] = ['day', 'week', 'month', 'all'];
const TYPES: RankingType[] = ['series', 'chapter'];

// Tham số riêng của bảng xếp hạng trên URL (không đụng ?tab= / ?genre của các tab khác).
const P_TYPE = 'rankType';
const P_PERIOD = 'rankPeriod';
const P_GENRE = 'rankGenre';

export interface RankingBoardProps {
  onOpenSeries: (seriesId: string) => void;
  onOpenChapter: (chapterId: string) => void;
}

type Load<T> =
  { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: T };

/**
 * Trang Xếp hạng: đọc toàn bộ từ API xếp hạng của BE (lượt đọc thật). FE không tự sắp xếp hay tính hạng;
 * thiếu dữ liệu thì hiện đúng trạng thái (rỗng / chưa so sánh được), không hiện 0 thay cho "không có".
 */
export const RankingBoard: React.FC<RankingBoardProps> = ({ onOpenSeries, onOpenChapter }) => {
  const { t, lang } = useTranslation();
  const tr = useCallback(
    (key: string, params?: Record<string, string | number>) =>
      t(`workspace.reader.catalog.rankingBoard.${key}`, params),
    [t],
  );
  const numberFormat = useMemo(() => new Intl.NumberFormat(lang), [lang]);
  const fmt = (n: number) => numberFormat.format(n);

  const [searchParams, setSearchParams] = useSearchParams();
  const typeParam = searchParams.get(P_TYPE) as RankingType | null;
  const periodParam = searchParams.get(P_PERIOD) as RankingPeriodKey | null;
  const type: RankingType = typeParam && TYPES.includes(typeParam) ? typeParam : 'series';
  const period: RankingPeriodKey =
    periodParam && PERIODS.includes(periodParam) ? periodParam : 'week';
  const genre = searchParams.get(P_GENRE) || null;

  const setParam = (key: string, value: string | null, fallback: string | null) =>
    setSearchParams(
      (params) => {
        if (!value || value === fallback) params.delete(key);
        else params.set(key, value);
        return params;
      },
      { replace: true },
    );

  // ─── Dữ liệu ──────────────────────────────────────────────────────────
  const [list, setList] = useState<Load<{ items: RankingEntryDto[]; page: RankingPageDto }>>({
    status: 'loading',
  });
  const [loadingMore, setLoadingMore] = useState(false);
  const [overview, setOverview] = useState<RankingOverviewDto | null>(null);
  const [trending, setTrending] = useState<Load<TrendingResponseDto>>({ status: 'loading' });
  const [recent, setRecent] = useState<Load<RecentlyReleasedSeriesDto[]>>({ status: 'loading' });
  const [genres, setGenres] = useState<CatalogGenreDto[]>([]);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let alive = true;
    catalogRankingService
      .getGenres()
      .then((g) => alive && setGenres(g))
      .catch(() => alive && setGenres([]));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    setList({ status: 'loading' });
    setOverview(null);
    catalogRankingService
      .getRankings({ rankingType: type, period, genre, pageIndex: 1, pageSize: PAGE_SIZE })
      .then((page) => alive && setList({ status: 'ready', data: { items: page.items, page } }))
      .catch((e: Error) => alive && setList({ status: 'error', message: e.message }));
    catalogRankingService
      .getOverview({ period, genre })
      .then((o) => alive && setOverview(o))
      .catch(() => alive && setOverview(null));
    return () => {
      alive = false;
    };
  }, [type, period, genre, reloadKey]);

  useEffect(() => {
    let alive = true;
    setTrending({ status: 'loading' });
    setRecent({ status: 'loading' });
    catalogRankingService
      .getTrending({ limit: SIDE_LIMIT, genre })
      .then((d) => alive && setTrending({ status: 'ready', data: d }))
      .catch((e: Error) => alive && setTrending({ status: 'error', message: e.message }));
    catalogRankingService
      .getRecentlyReleased({ limit: SIDE_LIMIT, genre })
      .then((d) => alive && setRecent({ status: 'ready', data: d }))
      .catch((e: Error) => alive && setRecent({ status: 'error', message: e.message }));
    return () => {
      alive = false;
    };
  }, [genre, reloadKey]);

  const loadMore = async () => {
    if (list.status !== 'ready') return;
    const { page, items } = list.data;
    setLoadingMore(true);
    try {
      const next = await catalogRankingService.getRankings({
        rankingType: type,
        period,
        genre,
        pageIndex: page.pageIndex + 1,
        pageSize: PAGE_SIZE,
      });
      setList({ status: 'ready', data: { items: [...items, ...next.items], page: next } });
    } catch (e) {
      setList({ status: 'error', message: (e as Error).message });
    } finally {
      setLoadingMore(false);
    }
  };

  // ─── Hiển thị ─────────────────────────────────────────────────────────
  const openEntry = (entry: RankingEntryDto) =>
    entry.entryType === 'chapter' && entry.chapterId
      ? onOpenChapter(entry.chapterId)
      : onOpenSeries(entry.seriesId);

  const unavailableText = (reason: MovementUnavailableReason | null) =>
    reason === 'ALL_TIME_NO_SNAPSHOT' ? tr('movementAllTime') : tr('movementNoHistory');

  const controls = (
    <div className='flex flex-wrap items-center gap-2'>
      <div className='rounded-full border border-studio-line-soft bg-studio-paper-pure px-1'>
        <Tabs
          items={TYPES.map((id) => ({
            id,
            label: tr(id === 'series' ? 'typeSeries' : 'typeChapter'),
          }))}
          value={type}
          onChange={(id) => setParam(P_TYPE, id, 'series')}
          aria-label={tr('typeLabel')}
          className='border-b-0'
        />
      </div>
      <div className='rounded-full border border-studio-line-soft bg-studio-paper-pure px-1'>
        <Tabs
          items={PERIODS.map((id) => ({
            id,
            label:
              id === 'all'
                ? tr('periodAll')
                : t(
                    `workspace.reader.catalog.${
                      id === 'day' ? 'periodDay' : id === 'week' ? 'periodWeek' : 'periodMonth'
                    }`,
                  ),
          }))}
          value={period}
          onChange={(id) => setParam(P_PERIOD, id, 'week')}
          aria-label={t('workspace.reader.catalog.rankingPeriodLabel')}
          className='border-b-0'
        />
      </div>
      <label className='inline-flex items-center gap-2 text-xs text-studio-ink-muted'>
        <span className='sr-only'>{tr('genreLabel')}</span>
        <select
          value={genre ?? ''}
          onChange={(e) => setParam(P_GENRE, e.target.value || null, null)}
          className='h-9 rounded-full border border-studio-line-soft bg-studio-paper-pure px-3 text-xs font-medium text-studio-ink focus-visible:outline-2 focus-visible:outline-studio-accent'
          aria-label={tr('genreLabel')}
        >
          <option value=''>{tr('allGenres')}</option>
          {genres.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name} ({fmt(g.seriesCount)})
            </option>
          ))}
          {genre && !genres.some((g) => g.id === genre) && <option value={genre}>{genre}</option>}
        </select>
      </label>
    </div>
  );

  const stat = (label: string, value: React.ReactNode, hint?: string) => (
    <div className='rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure px-4 py-3'>
      <p className='text-[11px] font-medium uppercase tracking-wide text-studio-ink-subtle'>
        {label}
      </p>
      <p className='mt-1 font-serif text-2xl font-bold tabular-nums text-studio-ink'>{value}</p>
      {hint && <p className='mt-0.5 text-[11px] text-studio-ink-subtle'>{hint}</p>}
    </div>
  );

  const overviewStrip = overview && (
    <section
      aria-label={
        overview.isPlatformWide
          ? tr('scopePlatform')
          : tr('scopeGenre', { genre: overview.genre ?? '' })
      }
    >
      <p className='mb-2 text-[11px] font-semibold uppercase tracking-wide text-studio-ink-subtle'>
        {overview.isPlatformWide
          ? tr('scopePlatform')
          : tr('scopeGenre', { genre: overview.genre ?? '' })}
      </p>
      <div className='grid grid-cols-2 gap-3 md:grid-cols-4'>
        {stat(tr('statReads'), fmt(overview.totalReads))}
        {type === 'series'
          ? stat(
              tr('statSeries'),
              fmt(overview.rankedSeriesCount),
              tr('ofEligible', { count: fmt(overview.eligibleSeriesCount) }),
            )
          : stat(
              tr('statChapters'),
              fmt(overview.rankedChapterCount),
              tr('ofEligible', { count: fmt(overview.eligibleChapterCount) }),
            )}
        {movementStat(
          tr('statRising'),
          type === 'series' ? overview.seriesMovingUpCount : overview.chapterMovingUpCount,
        )}
        {movementStat(
          tr('statNew'),
          type === 'series' ? overview.seriesNewCount : overview.chapterNewCount,
        )}
      </div>
    </section>
  );

  function movementStat(label: string, value: number | null) {
    // null = chưa so sánh được: hiện "—" kèm lý do, không bao giờ hiện 0.
    return value === null ? stat(label, '—', tr('notComparable')) : stat(label, fmt(value));
  }

  const entryTitle = (e: RankingEntryDto) => e.seriesTitle;
  const entrySub = (e: RankingEntryDto) => {
    if (e.entryType === 'chapter') {
      const label = tr('chapterLabel', { number: e.chapterNumber ?? '' });
      return e.chapterTitle ? `${label} · ${e.chapterTitle}` : label;
    }
    return e.latestChapter ? tr('chapterLabel', { number: e.latestChapter.chapterNumber }) : null;
  };
  const entryCover = (e: RankingEntryDto) => e.chapterCoverUrl ?? e.seriesCoverUrl;

  const podium = (items: RankingEntryDto[]) => (
    <ol className='grid gap-3 sm:grid-cols-3' aria-label={t('workspace.reader.catalog.tabRanking')}>
      {items.map((e) => (
        <li key={`${e.entryType}-${e.chapterId ?? e.seriesId}`}>
          <button
            type='button'
            onClick={() => openEntry(e)}
            className='group flex h-full w-full items-center gap-3 rounded-2xl border border-studio-line-soft/80 bg-studio-paper-pure p-3 text-left shadow-xs transition-colors hover:bg-studio-paper-warm active:translate-y-px focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:outline-offset-2'
          >
            <span className='relative w-20 shrink-0'>
              <SeriesCover title={entryTitle(e)} coverUrl={entryCover(e)} priority />
              <span className='absolute -left-2 -top-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-orange-600 font-serif text-base font-bold text-white shadow'>
                {e.rank}
              </span>
            </span>
            <span className='min-w-0 flex-1'>
              <span className='line-clamp-2 text-sm font-semibold text-studio-ink group-hover:text-studio-accent-hover'>
                {entryTitle(e)}
              </span>
              {entrySub(e) && (
                <span className='mt-0.5 block truncate text-xs text-studio-ink-muted'>
                  {entrySub(e)}
                </span>
              )}
              <span className='mt-0.5 block truncate text-xs text-studio-ink-subtle'>
                {e.genres.join(', ')}
              </span>
              <span className='mt-2 flex flex-wrap items-center gap-2 text-xs'>
                {readsBadge(e.readCount)}
                <MovementBadge movement={e.movement} tr={tr} fmt={fmt} />
              </span>
            </span>
          </button>
        </li>
      ))}
    </ol>
  );

  function readsBadge(count: number) {
    return (
      <span
        className='inline-flex items-center gap-1 text-studio-ink-muted'
        title={tr('reads', { count: fmt(count) })}
      >
        <Eye className='h-3.5 w-3.5' aria-hidden='true' />
        <span className='tabular-nums'>{fmt(count)}</span>
        <span className='sr-only'>{tr('reads', { count: fmt(count) })}</span>
      </span>
    );
  }

  const row = (e: RankingEntryDto) => (
    <li key={`${e.entryType}-${e.chapterId ?? e.seriesId}`}>
      <button
        type='button'
        onClick={() => openEntry(e)}
        className='group flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-studio-paper-warm active:translate-y-px focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:outline-offset-2'
      >
        <span className='w-8 shrink-0 text-center font-serif text-2xl font-bold tabular-nums text-studio-ink-subtle group-hover:text-studio-ink-muted'>
          {e.rank}
        </span>
        <SeriesCover title={entryTitle(e)} coverUrl={entryCover(e)} className='w-12 shrink-0' />
        <span className='min-w-0 flex-1'>
          <span className='line-clamp-1 text-sm font-semibold text-studio-ink group-hover:text-studio-accent-hover'>
            {entryTitle(e)}
          </span>
          <span className='block truncate text-xs text-studio-ink-muted'>
            {[entrySub(e), e.genres.join(', ')].filter(Boolean).join(' · ')}
          </span>
        </span>
        <span className='flex shrink-0 flex-col items-end gap-1 text-xs'>
          {readsBadge(e.readCount)}
          <MovementBadge movement={e.movement} tr={tr} fmt={fmt} />
        </span>
      </button>
    </li>
  );

  const retry = (
    <button
      type='button'
      onClick={() => setReloadKey((k) => k + 1)}
      className='btn-cta-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold'
    >
      <RefreshCw className='h-3.5 w-3.5' aria-hidden='true' />
      {t('workspace.reader.catalog.retry')}
    </button>
  );

  const main = () => {
    if (list.status === 'loading') return <Skeleton className='h-96 w-full rounded-2xl' />;
    if (list.status === 'error')
      return (
        <EmptyState
          icon={<Trophy />}
          title={tr('error')}
          description={list.message}
          action={retry}
        />
      );

    const { items, page } = list.data;
    if (page.totalCount === 0)
      return (
        <EmptyState
          icon={<Trophy />}
          title={tr('emptyTitle')}
          description={genre ? tr('emptyGenreDesc') : tr('emptyDesc')}
        />
      );

    const top = items.slice(0, 3);
    const rest = items.slice(3);
    return (
      <div className='space-y-4'>
        {!page.movementAvailable && (
          <p className='rounded-lg bg-studio-paper-warm px-3 py-2 text-xs text-studio-ink-muted'>
            {unavailableText(page.movementUnavailableReason)}
          </p>
        )}
        {podium(top)}
        {rest.length > 0 && (
          <ol className='pf-reader-rank-list grid gap-x-6 rounded-2xl border border-studio-line-soft/80 bg-studio-paper-pure p-3 shadow-xs md:grid-cols-2'>
            {rest.map(row)}
          </ol>
        )}
        <div className='flex flex-wrap items-center justify-between gap-2 text-xs text-studio-ink-subtle'>
          <span>{tr('showing', { shown: fmt(items.length), total: fmt(page.totalCount) })}</span>
          {page.pageIndex < page.totalPages && (
            <button
              type='button'
              onClick={loadMore}
              disabled={loadingMore}
              className='rounded-full border border-studio-line-soft bg-studio-paper-pure px-4 py-1.5 font-semibold text-studio-ink hover:bg-studio-paper-warm disabled:opacity-60'
            >
              {tr('loadMore')}
            </button>
          )}
        </div>
      </div>
    );
  };

  const panel = (
    icon: React.ReactNode,
    title: string,
    desc: string | null,
    body: React.ReactNode,
  ) => (
    <section className='rounded-2xl border border-studio-line-soft/80 bg-studio-paper-pure p-4 shadow-xs'>
      <h2 className='flex items-center gap-2 text-sm font-semibold text-studio-ink'>
        {icon}
        {title}
      </h2>
      {desc && <p className='mt-0.5 text-[11px] text-studio-ink-subtle'>{desc}</p>}
      <div className='mt-3'>{body}</div>
    </section>
  );

  const sideNote = (text: string) => <p className='text-xs text-studio-ink-muted'>{text}</p>;

  const trendingBody = () => {
    if (trending.status === 'loading') return <Skeleton className='h-32 w-full rounded-xl' />;
    if (trending.status === 'error') return sideNote(trending.message);
    const d = trending.data;
    if (!d.available) return sideNote(tr('trendingUnavailable'));
    if (d.items.length === 0) return sideNote(tr('trendingEmpty', { count: d.minCurrentReads }));
    return (
      <ol className='space-y-1'>
        {d.items.map((s) => (
          <li key={s.seriesId}>
            <button
              type='button'
              onClick={() => onOpenSeries(s.seriesId)}
              className='group flex w-full items-center gap-3 rounded-lg px-1 py-1.5 text-left hover:bg-studio-paper-warm focus-visible:outline-2 focus-visible:outline-studio-accent'
            >
              <SeriesCover
                title={s.seriesTitle}
                coverUrl={s.seriesCoverUrl}
                className='w-10 shrink-0'
              />
              <span className='min-w-0 flex-1'>
                <span className='line-clamp-1 text-sm font-semibold text-studio-ink group-hover:text-studio-accent-hover'>
                  {s.seriesTitle}
                </span>
                <span className='block text-xs text-emerald-700'>
                  {tr('trendingGrowth', { count: fmt(s.growth) })}
                  {s.zeroBaseline
                    ? ` · ${tr('trendingFromZero')}`
                    : s.growthPercent !== null
                      ? ` · +${numberFormat.format(s.growthPercent)}%`
                      : ''}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    );
  };

  const recentBody = () => {
    if (recent.status === 'loading') return <Skeleton className='h-32 w-full rounded-xl' />;
    if (recent.status === 'error') return sideNote(recent.message);
    if (recent.data.length === 0) return sideNote(tr('recentEmpty'));
    const dateFormat = new Intl.DateTimeFormat(lang, { day: '2-digit', month: '2-digit' });
    return (
      <ol className='space-y-1'>
        {recent.data.map((s) => (
          <li key={s.seriesId}>
            <button
              type='button'
              onClick={() => onOpenChapter(s.latestChapter.chapterId)}
              className='group flex w-full items-center gap-3 rounded-lg px-1 py-1.5 text-left hover:bg-studio-paper-warm focus-visible:outline-2 focus-visible:outline-studio-accent'
            >
              <SeriesCover
                title={s.seriesTitle}
                coverUrl={s.seriesCoverUrl}
                className='w-10 shrink-0'
              />
              <span className='min-w-0 flex-1'>
                <span className='line-clamp-1 text-sm font-semibold text-studio-ink group-hover:text-studio-accent-hover'>
                  {s.seriesTitle}
                </span>
                <span className='block truncate text-xs text-studio-ink-muted'>
                  {tr('chapterLabel', { number: s.latestChapter.chapterNumber })}
                  {s.latestChapter.publishedAt &&
                    ` · ${dateFormat.format(new Date(s.latestChapter.publishedAt))}`}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    );
  };

  return (
    <div className='space-y-4' data-testid='ranking-board'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <p className='text-xs text-studio-ink-subtle'>
          {t('workspace.reader.catalog.rankingDesc')}
        </p>
        {controls}
      </div>
      {overviewStrip}
      <div className='grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start'>
        <div className='min-w-0'>{main()}</div>
        <aside className='space-y-4'>
          {panel(
            <Flame className='h-4 w-4 text-orange-600' aria-hidden='true' />,
            tr('trendingTitle'),
            tr('trendingDesc'),
            trendingBody(),
          )}
          {panel(
            <Sparkles className='h-4 w-4 text-studio-accent' aria-hidden='true' />,
            tr('recentTitle'),
            null,
            recentBody(),
          )}
        </aside>
      </div>
    </div>
  );
};

/** UP/DOWN/UNCHANGED/NEW; UNAVAILABLE không hiện gì (lý do đã nêu ở đầu bảng) — không bao giờ hiện 0. */
export const MovementBadge: React.FC<{
  movement: RankingMovementDto;
  tr: (key: string, params?: Record<string, string | number>) => string;
  fmt: (n: number) => string;
}> = ({ movement, tr, fmt }) => {
  const { state, delta } = movement;
  if (state === 'UP' && delta !== null)
    return (
      <span
        className='inline-flex items-center gap-0.5 font-semibold text-emerald-700'
        title={tr('moveUp', { count: fmt(delta) })}
      >
        <ArrowUp className='h-3.5 w-3.5' aria-hidden='true' />
        <span aria-hidden='true'>{fmt(delta)}</span>
        <span className='sr-only'>{tr('moveUp', { count: fmt(delta) })}</span>
      </span>
    );
  if (state === 'DOWN' && delta !== null)
    return (
      <span
        className='inline-flex items-center gap-0.5 font-semibold text-red-700'
        title={tr('moveDown', { count: fmt(-delta) })}
      >
        <ArrowDown className='h-3.5 w-3.5' aria-hidden='true' />
        <span aria-hidden='true'>{fmt(-delta)}</span>
        <span className='sr-only'>{tr('moveDown', { count: fmt(-delta) })}</span>
      </span>
    );
  if (state === 'UNCHANGED')
    return (
      <span className='inline-flex items-center text-studio-ink-subtle' title={tr('moveSame')}>
        <Minus className='h-3.5 w-3.5' aria-hidden='true' />
        <span className='sr-only'>{tr('moveSame')}</span>
      </span>
    );
  if (state === 'NEW')
    return (
      <span className='rounded-full bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-orange-700'>
        {tr('moveNew')}
      </span>
    );
  return null;
};
