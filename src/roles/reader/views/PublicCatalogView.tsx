import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Eye,
  Home,
  LayoutGrid,
  RefreshCw,
  Search,
  Star,
  Trophy,
} from 'lucide-react';
import { catalogService, PublicChapterDto, PublicSeriesDto } from '@/services/catalog.service';
import { AppDownloadStrip } from '../components/AppDownloadStrip';
import { CatalogHero, GenreRibbon } from '../components/CatalogHero';
import { Reveal, RevealGrid } from '../components/Reveal';
import { ContinueReadingRow } from '../components/ContinueReadingRow';
import { CreatorPlansBanner } from '../components/CreatorPlansBanner';
import { EmptyState, Skeleton, Tabs } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';
import { readerLibraryService, type ReaderLibraryDto } from '@/services/readerLibrary.service';
import { useReaderContext } from '../layout/readerContext';
import { SeriesCover } from '@/shared/components/SeriesCover';
import { catalogReadPath, catalogSeriesPath } from '../readerPaths';
import {
  distinctGenres,
  groupByStudio,
  groupByUpdateDay,
  isRecentlyUpdated,
  latestChapters,
  rankByViews,
  RankingPeriod,
  sortByLatestUpdate,
  viewsInPeriod,
} from '../components/catalogSections';

type CatalogTab = 'home' | 'updates' | 'ranking' | 'browse';
const CATALOG_TABS: CatalogTab[] = ['home', 'updates', 'ranking', 'browse'];

/** Trang chủ chỉ cần một lượt tải: backend giới hạn 50 truyện/trang, xếp theo chương mới nhất. */
const HOME_FETCH_SIZE = 50;
const BROWSE_PAGE_SIZE = 24;
const HOME_ROW_SIZE = 4;
const STUDIO_ROW_SIZE = 6;
const RANKING_SIDEBAR_SIZE = 10;
/** Số truyện ở "Mới cập nhật" được nạp thêm danh sách chương (mỗi truyện một lượt gọi chi tiết). */
const RECENT_CHAPTER_SERIES = 10;
const RECENT_CHAPTERS_PER_SERIES = 3;
const HOME_STUDIO_LIMIT = 4;
const SUGGEST_THRESHOLD = 6;
const SUGGEST_COUNT = 12;

/** Trang chủ khu độc giả (`/catalog`); header và tài khoản do `ReaderLayout` dựng. */
export const PublicCatalogView: React.FC = () => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const { isSignedIn, requestLogin, catalogHeader } = useReaderContext();
  const numberFormat = useMemo(() => new Intl.NumberFormat(lang), [lang]);
  const compactFormat = useMemo(() => new Intl.NumberFormat(lang, { notation: 'compact' }), [lang]);
  const relativeFormat = useMemo(
    () => new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }),
    [lang],
  );
  const dayFormat = useMemo(
    () => new Intl.DateTimeFormat(lang, { weekday: 'long', day: 'numeric', month: 'long' }),
    [lang],
  );

  // Tab nằm trên URL (?tab=) để logo / link chia sẻ mở đúng tab.
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab') as CatalogTab | null;
  const tab: CatalogTab = tabParam && CATALOG_TABS.includes(tabParam) ? tabParam : 'home';
  const catalogBackTo = tab === 'home' ? '/catalog' : `/catalog?tab=${tab}`;
  const setTab = useCallback(
    (next: CatalogTab) =>
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          if (next === 'home') params.delete('tab');
          else params.set('tab', next);
          return params;
        },
        { replace: true },
      ),
    [setSearchParams],
  );
  // Mốc "bây giờ" cho nhãn thời gian, chốt lại mỗi lần tải trang chủ để render thuần.
  const [now, setNow] = useState(() => new Date());

  const [homeList, setHomeList] = useState<PublicSeriesDto[]>([]);
  const [homeLoading, setHomeLoading] = useState(true);
  const [homeError, setHomeError] = useState(false);

  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [genre, setGenre] = useState('');
  const [pageIndex, setPageIndex] = useState(1);
  const [browseList, setBrowseList] = useState<PublicSeriesDto[]>([]);
  const [browseTotalPages, setBrowseTotalPages] = useState(1);
  const [browseTotal, setBrowseTotal] = useState(0);
  const [browseLoading, setBrowseLoading] = useState(false);

  const [rankingPeriod, setRankingPeriod] = useState<RankingPeriod>('week');

  const [library, setLibrary] = useState<ReaderLibraryDto | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState('');

  const loadHome = useCallback(async () => {
    setHomeLoading(true);
    setHomeError(false);
    try {
      const res = await catalogService.getPublicSeries({ pageIndex: 1, pageSize: HOME_FETCH_SIZE });
      setHomeList(res.items || []);
      setNow(new Date());
    } catch {
      setHomeList([]);
      setHomeError(true);
    } finally {
      setHomeLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHome();
  }, [loadHome]);

  const latestUpdates = useMemo(() => sortByLatestUpdate(homeList), [homeList]);
  const heroItems = useMemo(() => {
    const ranked = rankByViews(homeList, 'week').filter((s) => (s.viewsLast7Days ?? 0) > 0);
    return (ranked.length > 0 ? ranked : latestUpdates).slice(0, 4);
  }, [homeList, latestUpdates]);
  const [chapterInfo, setChapterInfo] = useState<
    Record<string, { recent: PublicChapterDto[]; first?: PublicChapterDto }>
  >({});
  useEffect(() => {
    if (tab !== 'home' || homeList.length === 0) return;
    const ids = [
      ...new Set([...latestUpdates.slice(0, RECENT_CHAPTER_SERIES), ...heroItems].map((s) => s.id)),
    ];
    let active = true;
    Promise.allSettled(ids.map((id) => catalogService.getPublicSeriesDetail(id))).then(
      (results) => {
        if (!active) return;
        const next: typeof chapterInfo = {};
        results.forEach((r, i) => {
          if (r.status === 'fulfilled') {
            const chapters = latestChapters(r.value.chapters, r.value.chapters.length);
            next[ids[i]] = {
              recent: chapters.slice(0, RECENT_CHAPTERS_PER_SERIES),
              first: chapters.at(-1),
            };
          }
        });
        setChapterInfo(next);
      },
    );
    return () => {
      active = false;
    };
  }, [tab, homeList.length, latestUpdates, heroItems]);

  useEffect(() => {
    if (tab !== 'browse') return;
    let active = true;
    setBrowseLoading(true);
    catalogService
      .getPublicSeries({
        search: appliedSearch || undefined,
        genre: genre || undefined,
        pageIndex,
        pageSize: BROWSE_PAGE_SIZE,
      })
      .then((res) => {
        if (!active) return;
        setBrowseList(res.items || []);
        setBrowseTotalPages(Math.max(1, res.totalPages || 1));
        setBrowseTotal(res.totalCount || 0);
      })
      .catch(() => {
        if (!active) return;
        setBrowseList([]);
        setBrowseTotalPages(1);
        setBrowseTotal(0);
      })
      .finally(() => {
        if (active) setBrowseLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tab, appliedSearch, genre, pageIndex]);

  // Link cũ (?series= / ?chapter=, vd trang chủ gửi sang sau đăng nhập): chuyển sang trang riêng.
  const legacySeries = searchParams.get('series');
  const legacyChapter = searchParams.get('chapter');
  useEffect(() => {
    const options = { replace: true, state: { catalogBackTo } };
    if (legacyChapter) navigate(catalogReadPath(legacyChapter), options);
    else if (legacySeries) navigate(catalogSeriesPath(legacySeries), options);
  }, [legacySeries, legacyChapter, navigate, catalogBackTo]);

  const openDetail = (seriesId: string) =>
    navigate(catalogSeriesPath(seriesId), { state: { catalogBackTo } });

  useEffect(() => {
    if (!isSignedIn) {
      setLibrary(null);
      return;
    }
    let active = true;
    readerLibraryService
      .get()
      .then((data) => active && setLibrary(data))
      .catch(() => active && setLibrary(null));
    return () => {
      active = false;
    };
  }, [isSignedIn]);

  const toggleReadLater = async (seriesId: string) => {
    if (!isSignedIn) {
      requestLogin();
      return;
    }
    if (!library || savingId) return;
    const add = !library.readLater.includes(seriesId);
    setSavingId(seriesId);
    setSaveError('');
    try {
      await readerLibraryService.set('read-later', seriesId, add);
      setLibrary(
        (current) =>
          current && {
            ...current,
            readLater: add
              ? [...current.readLater, seriesId]
              : current.readLater.filter((id) => id !== seriesId),
          },
      );
    } catch {
      setSaveError(t('errors.services.readerLibrary.updateFailed'));
    } finally {
      setSavingId(null);
    }
  };

  const readFeatured = (seriesId: string) => {
    const info = chapterInfo[seriesId];
    if (!info?.first) {
      openDetail(seriesId);
      return;
    }
    navigate(catalogReadPath(info.first.id), {
      state: { catalogBackTo },
    });
  };

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedSearch(search.trim());
    setPageIndex(1);
    setTab('browse');
  };

  const updatedAgo = (iso?: string | null): string => {
    if (!iso) return '';
    const minutes = Math.round((Date.parse(iso) - now.getTime()) / 60000);
    if (Math.abs(minutes) < 1) return t('workspace.reader.catalog.justNow');
    if (Math.abs(minutes) < 60) return relativeFormat.format(minutes, 'minute');
    const hours = Math.round(minutes / 60);
    if (Math.abs(hours) < 24) return relativeFormat.format(hours, 'hour');
    return relativeFormat.format(Math.round(hours / 24), 'day');
  };

  const dayLabel = (daysAgo: number, date: Date): string => {
    if (daysAgo === 0) return t('workspace.reader.catalog.today');
    if (daysAgo === 1) return t('workspace.reader.catalog.yesterday');
    return dayFormat.format(date);
  };

  const seriesById = useMemo(() => new Map(homeList.map((s) => [s.id, s])), [homeList]);
  // TODO(backend): khi chưa có số liệu theo kỳ thì viewsInPeriod = 0 và xếp theo chương mới nhất.
  const ranking = useMemo(() => rankByViews(homeList, rankingPeriod), [homeList, rankingPeriod]);
  const dayGroups = useMemo(() => groupByUpdateDay(homeList, now), [homeList, now]);
  const studios = useMemo(() => groupByStudio(homeList), [homeList]);
  const genres = useMemo(() => distinctGenres(homeList), [homeList]);

  const tabs = [
    { id: 'home', label: t('workspace.reader.catalog.tabHome'), icon: <Home /> },
    { id: 'updates', label: t('workspace.reader.catalog.tabUpdates'), icon: <CalendarDays /> },
    { id: 'ranking', label: t('workspace.reader.catalog.tabRanking'), icon: <Trophy /> },
    { id: 'browse', label: t('workspace.reader.catalog.tabBrowse'), icon: <LayoutGrid /> },
  ];
  const resume = useMemo(
    () =>
      [...(library?.history ?? [])]
        .sort((a, b) => Date.parse(b.readAt) - Date.parse(a.readAt))
        .find((entry) => seriesById.has(entry.seriesId)),
    [library, seriesById],
  );
  const resumeSeries = resume && seriesById.get(resume.seriesId);
  const recommendations = resumeSeries?.genre
    ? latestUpdates
        .filter((item) => item.id !== resumeSeries.id && item.genre === resumeSeries.genre)
        .slice(0, STUDIO_ROW_SIZE)
    : [];

  // ─── Khối hiển thị dùng lại ─────────────────────────────────────────────

  const seriesCard = (item: PublicSeriesDto, priority = false, compact = false) => (
    <button
      key={item.id}
      type='button'
      onClick={() => openDetail(item.id)}
      className={`group flex min-w-0 text-left ${
        compact
          ? 'w-full items-center gap-3 rounded-xl border border-studio-line-soft bg-[#f3eee5] p-2.5 transition-colors hover:border-studio-accent-border hover:bg-studio-accent-soft sm:gap-4 sm:p-3'
          : 'flex-col gap-2'
      }`}
    >
      <SeriesCover
        title={item.title}
        coverUrl={item.coverUrl}
        priority={priority}
        className={compact ? 'w-20 shrink-0 shadow-xs' : 'shadow-xs'}
      >
        {!compact && (
          <div className='absolute left-2 top-2 flex flex-col items-start gap-1'>
            {isRecentlyUpdated(item, now) && (
              <span className='rounded bg-studio-accent-hover px-1.5 py-0.5 text-xs font-bold text-paper-canvas'>
                {t('workspace.reader.catalog.newBadge')}
              </span>
            )}
            {item.isCompleted && (
              <span className='rounded bg-studio-mint px-1.5 py-0.5 text-xs font-semibold text-paper-canvas'>
                {t('workspace.reader.catalog.statusCompleted')}
              </span>
            )}
          </div>
        )}
        {!compact && item.publishedChapterCount > 0 && (
          <span className='absolute bottom-2 left-2 rounded bg-stone-900/80 px-1.5 py-0.5 text-xs font-semibold text-white'>
            {t('workspace.reader.catalog.chapterBadge', { number: item.publishedChapterCount })}
          </span>
        )}
        {!compact && (item.viewCount ?? 0) > 0 && (
          <span className='absolute bottom-2 right-2 inline-flex items-center gap-1 rounded bg-stone-900/80 px-1.5 py-0.5 text-xs font-semibold text-white'>
            <Eye className='w-3 h-3' aria-hidden='true' />
            {compactFormat.format(item.viewCount ?? 0)}
          </span>
        )}
      </SeriesCover>
      <div className='min-w-0 flex-1'>
        <h3 className='line-clamp-2 text-sm font-bold leading-snug text-studio-ink group-hover:text-studio-accent-hover'>
          {item.title}
        </h3>
        <p className='mt-0.5 truncate text-xs text-studio-ink-subtle'>{item.studioName}</p>
        {chapterInfo[item.id]?.recent.length ? (
          <ul className='mt-1 space-y-0.5'>
            {(compact ? chapterInfo[item.id].recent.slice(0, 1) : chapterInfo[item.id].recent).map(
              (ch) => (
                <li
                  key={ch.id}
                  className='flex items-center justify-between gap-2 text-xs text-studio-ink-muted'
                >
                  <span className='truncate'>
                    {t('workspace.reader.catalog.recentChapter', { number: ch.chapterNumber })}
                  </span>
                  {ch.publishedAt && (
                    <span className='shrink-0 text-studio-ink-subtle'>
                      {updatedAgo(ch.publishedAt)}
                    </span>
                  )}
                </li>
              ),
            )}
          </ul>
        ) : (
          <p className='mt-0.5 text-xs text-studio-ink-subtle'>
            {t('workspace.reader.catalog.publishedChaptersCount', {
              count: item.publishedChapterCount,
            })}
            {item.latestPublishedAt && ` · ${updatedAgo(item.latestPublishedAt)}`}
          </p>
        )}
      </div>
    </button>
  );

  const coverGrid = (items: PublicSeriesDto[], priorityCount = 0) => (
    <RevealGrid className='grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6'>
      {items.map((item, i) => seriesCard(item, i < priorityCount))}
    </RevealGrid>
  );

  const gridSkeleton = (count: number) => (
    <div className='grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6'>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className='space-y-2'>
          <Skeleton className='aspect-[3/4] w-full rounded-lg' />
          <Skeleton height={14} className='w-4/5' />
          <Skeleton height={12} className='w-1/2' />
        </div>
      ))}
    </div>
  );

  const browseGridClass = 'grid gap-3 sm:grid-cols-2';
  const browseGrid = (items: PublicSeriesDto[]) => (
    <RevealGrid className={browseGridClass}>
      {items.map((item) => seriesCard(item, false, true))}
    </RevealGrid>
  );

  const sectionHeader = (title: string, onSeeAll?: () => void, meta?: string) => (
    <div className='mb-4 flex items-end justify-between gap-3 border-b border-studio-line-soft/80 pb-2'>
      <div className='min-w-0'>
        <h2 className='font-serif text-xl font-bold text-studio-ink'>{title}</h2>
        {meta && <p className='mt-0.5 text-xs text-studio-ink-subtle'>{meta}</p>}
      </div>
      {onSeeAll && (
        <button
          type='button'
          onClick={onSeeAll}
          className='inline-flex shrink-0 items-center gap-1 rounded text-xs font-semibold text-studio-accent-hover hover:underline active:translate-y-px focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:outline-offset-2'
        >
          {t('workspace.reader.catalog.seeAll')}
          <ArrowRight className='w-3.5 h-3.5' aria-hidden='true' />
        </button>
      )}
    </div>
  );

  const rankNumberClass = (rank: number) =>
    rank <= 3 ? 'text-orange-600' : 'text-studio-ink-faint group-hover:text-studio-ink-muted';

  const periodSwitch = (
    <Tabs
      items={[
        { id: 'day', label: t('workspace.reader.catalog.periodDay') },
        { id: 'week', label: t('workspace.reader.catalog.periodWeek') },
        { id: 'month', label: t('workspace.reader.catalog.periodMonth') },
      ]}
      value={rankingPeriod}
      onChange={(id) => setRankingPeriod(id as RankingPeriod)}
      aria-label={t('workspace.reader.catalog.rankingPeriodLabel')}
      className='border-b-0'
    />
  );

  const rankRow = (item: PublicSeriesDto, rank: number, period: RankingPeriod, compact = false) => {
    const views = viewsInPeriod(item, period);
    const chapter = chapterInfo[item.id]?.recent[0];
    return (
      <li key={item.id}>
        <button
          type='button'
          onClick={() => openDetail(item.id)}
          className='group flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-studio-paper-warm active:translate-y-px focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:outline-offset-2'
        >
          <span
            className={`w-8 shrink-0 text-center font-serif text-2xl font-bold tabular-nums ${rankNumberClass(rank)}`}
          >
            {rank}
          </span>
          <SeriesCover
            title={item.title}
            coverUrl={item.coverUrl}
            className={compact ? 'pf-ranking-cover w-11 shrink-0' : 'w-14 shrink-0'}
          />
          <div className='min-w-0 flex-1'>
            <p className='line-clamp-2 text-sm font-semibold text-studio-ink group-hover:text-studio-accent-hover'>
              {item.title}
            </p>
            <p className='truncate text-xs text-studio-ink-muted'>
              {chapter
                ? t('workspace.reader.catalog.chapterBadge', { number: chapter.chapterNumber })
                : t('workspace.reader.catalog.publishedChaptersCount', {
                    count: item.publishedChapterCount,
                  })}
              {!compact && ` · ${item.genre}`}
            </p>
          </div>
          {views > 0 && (
            <span className='inline-flex shrink-0 items-center gap-1 text-xs text-studio-ink-muted'>
              <Eye className='w-3.5 h-3.5' aria-hidden='true' />
              {numberFormat.format(views)}
            </span>
          )}
        </button>
      </li>
    );
  };

  const catalogEmpty = (
    <EmptyState
      icon={<BookOpen />}
      title={t('workspace.reader.catalog.emptyTitle')}
      description={t('workspace.reader.catalog.emptyDesc')}
      action={
        homeError ? (
          <button
            type='button'
            onClick={loadHome}
            className='btn-cta-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold'
          >
            <RefreshCw className='w-3.5 h-3.5' aria-hidden='true' />
            {t('workspace.reader.catalog.retry')}
          </button>
        ) : undefined
      }
    />
  );

  // ─── Các tab ────────────────────────────────────────────────────────────

  // Cột xếp hạng có ảnh thu nhỏ, dùng chung cho Trang chủ, Mới cập nhật và Tất cả truyện.
  const rankingAside = (
    <aside
      className={
        tab === 'home'
          ? 'pf-home-panel pf-home-ranking'
          : 'rounded-2xl border border-studio-line-soft/80 bg-studio-paper-pure p-4 shadow-xs'
      }
    >
      <div className='pf-home-panel-head'>
        <h2>
          <Trophy aria-hidden='true' />
          {t('workspace.reader.catalog.tabRanking')}
        </h2>
        <button type='button' onClick={() => setTab('ranking')} className='pf-home-link'>
          {t('workspace.reader.catalog.seeAll')}
          <ArrowRight size={14} aria-hidden='true' />
        </button>
      </div>
      <div className='mb-1 border-b border-studio-line-soft/80'>{periodSwitch}</div>
      <ol>
        {ranking
          .slice(0, tab === 'home' ? HOME_ROW_SIZE : RANKING_SIDEBAR_SIZE)
          .map((item, i) => rankRow(item, i + 1, rankingPeriod, true))}
      </ol>
    </aside>
  );

  const withRanking = (content: React.ReactNode) => (
    <div className='grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start'>
      <div className='min-w-0'>{content}</div>
      {ranking.length > 0 && rankingAside}
    </div>
  );

  const homeTab = () => {
    if (homeLoading) {
      return (
        <div className='space-y-10'>
          <Skeleton className='h-72 w-full rounded-2xl' />
          {gridSkeleton(6)}
        </div>
      );
    }
    if (heroItems.length === 0) return catalogEmpty;

    return (
      <div className='space-y-8'>
        <div className='pf-home-grid' data-resume={Boolean(resumeSeries)}>
          {isSignedIn && resume && resumeSeries && (
            <ContinueReadingRow
              progress={resume}
              series={resumeSeries}
              onContinue={(h) =>
                navigate(
                  catalogReadPath(h.chapterId, { lang: h.language, page: h.lastPageNumber }),
                  {
                    state: { catalogBackTo },
                  },
                )
              }
            />
          )}

          <section className='pf-home-panel pf-home-updates'>
            <div className='pf-home-panel-head'>
              <h2>
                <CalendarDays aria-hidden='true' />
                {t('workspace.reader.catalog.latestUpdates')}
              </h2>
              <button className='pf-home-link' type='button' onClick={() => setTab('updates')}>
                {t('workspace.reader.catalog.seeAll')}
                <ArrowRight size={14} aria-hidden='true' />
              </button>
            </div>
            <div className='pf-updates-grid'>
              {latestUpdates.slice(0, HOME_ROW_SIZE).map((item) => {
                const chapter = chapterInfo[item.id]?.recent[0];
                return (
                  <button
                    key={item.id}
                    type='button'
                    className='pf-update-card group'
                    onClick={() => openDetail(item.id)}
                  >
                    <SeriesCover
                      title={item.title}
                      coverUrl={chapter?.coverUrl || item.coverUrl}
                      className='pf-update-cover'
                    >
                      {isRecentlyUpdated(item, now) && (
                        <span className='pf-update-badge'>
                          {t('workspace.reader.catalog.newBadge')}
                        </span>
                      )}
                    </SeriesCover>
                    <span className='pf-update-copy'>
                      <strong>{item.title}</strong>
                      <span>
                        {chapter
                          ? t('workspace.reader.catalog.chapterBadge', {
                              number: chapter.chapterNumber,
                            })
                          : t('workspace.reader.catalog.publishedChaptersCount', {
                              count: item.publishedChapterCount,
                            })}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {rankingAside}
        </div>

        {recommendations.length > 0 && (
          <section>
            <div className='pf-home-panel-head'>
              <h2>
                <Star aria-hidden='true' />
                {t('workspace.reader.catalog.youMayLike')}
              </h2>
            </div>
            {coverGrid(recommendations)}
          </section>
        )}

        <section className='space-y-10'>
          <div>
            <h2 className='font-serif text-2xl font-bold text-studio-ink'>
              {t('workspace.reader.catalog.studiosHeading')}
            </h2>
            <p className='mt-1 text-xs text-studio-ink-subtle'>
              {t('workspace.reader.catalog.studiosDesc', { count: studios.length })}
            </p>
          </div>
          {studios.slice(0, HOME_STUDIO_LIMIT).map((studio) => (
            <Reveal key={studio.studioName}>
              {sectionHeader(
                studio.studioName || t('workspace.reader.catalog.unknownStudio'),
                studio.items.length > STUDIO_ROW_SIZE ? () => setTab('browse') : undefined,
                t('workspace.reader.catalog.seriesCount', { count: studio.items.length }),
              )}
              {coverGrid(studio.items.slice(0, STUDIO_ROW_SIZE))}
            </Reveal>
          ))}
        </section>

        <CreatorPlansBanner />
      </div>
    );
  };

  const updatesTab = () => {
    if (homeLoading) return gridSkeleton(12);
    if (dayGroups.length === 0) return catalogEmpty;
    return withRanking(
      <div className='space-y-10'>
        {dayGroups.map((group) => (
          <Reveal key={group.daysAgo}>
            <section>
              {sectionHeader(
                dayLabel(group.daysAgo, group.date),
                undefined,
                t('workspace.reader.catalog.seriesCount', { count: group.items.length }),
              )}
              <ul className='grid gap-3 xl:grid-cols-2'>
                {group.items.map((item) => (
                  <li key={item.id}>
                    <button
                      type='button'
                      onClick={() => openDetail(item.id)}
                      className='group flex w-full gap-4 rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure p-3 text-left shadow-xs hover:border-studio-accent-border'
                    >
                      <SeriesCover
                        title={item.title}
                        coverUrl={item.coverUrl}
                        className='w-20 shrink-0'
                      />
                      <div className='min-w-0 flex-1 py-0.5'>
                        <div className='flex items-start justify-between gap-2'>
                          <h3 className='line-clamp-2 text-sm font-bold text-studio-ink group-hover:text-studio-accent-hover'>
                            {item.title}
                          </h3>
                          {isRecentlyUpdated(item, now) && (
                            <span className='shrink-0 rounded bg-studio-accent-hover px-1.5 py-0.5 text-xs font-bold text-paper-canvas'>
                              {t('workspace.reader.catalog.newBadge')}
                            </span>
                          )}
                        </div>
                        <p className='mt-1 truncate text-xs text-studio-ink-subtle'>
                          {item.studioName} · {item.genre}
                        </p>
                        {item.synopsis && (
                          <p className='mt-2 line-clamp-2 text-xs leading-relaxed text-studio-ink-muted'>
                            {item.synopsis}
                          </p>
                        )}
                        <p className='mt-2 text-xs font-medium text-studio-ink-muted'>
                          {t('workspace.reader.catalog.chapterUpTo', {
                            count: item.publishedChapterCount,
                          })}
                          <span className='font-normal text-studio-ink-subtle'>
                            {' · '}
                            {updatedAgo(item.latestPublishedAt)}
                          </span>
                        </p>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </Reveal>
        ))}
      </div>,
    );
  };

  const rankingTab = () => {
    return (
      <div className='space-y-4'>
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <p className='text-xs text-studio-ink-subtle'>
            {t('workspace.reader.catalog.rankingDesc')}
          </p>
          <div className='rounded-full border border-studio-line-soft bg-studio-paper-pure px-1'>
            {periodSwitch}
          </div>
        </div>
        {homeLoading ? (
          <Skeleton className='h-96 w-full rounded-2xl' />
        ) : ranking.length === 0 ? (
          catalogEmpty
        ) : (
          <ol className='grid gap-x-6 rounded-2xl border border-studio-line-soft/80 bg-studio-paper-pure p-3 shadow-xs md:grid-cols-2'>
            {ranking.map((item, i) => rankRow(item, i + 1, rankingPeriod))}
          </ol>
        )}
      </div>
    );
  };

  // Ít kết quả thì gợi ý thêm truyện khác để trang không trống.
  const suggestions = useMemo(() => {
    if (browseLoading || browseList.length >= SUGGEST_THRESHOLD) return [];
    const shown = new Set(browseList.map((s) => s.id));
    return latestUpdates.filter((s) => !shown.has(s.id)).slice(0, SUGGEST_COUNT);
  }, [browseLoading, browseList, latestUpdates]);

  const selectGenre = (g: string) => {
    setGenre(g);
    setPageIndex(1);
  };

  // Đi từ dải thể loại Trang chủ đến đầu danh sách lọc.
  const pickGenreFromRibbon = (g: string) => {
    selectGenre(g);
    setTab('browse');
    window.scrollTo({ top: 0 });
  };

  const browseTab = () => (
    <div className='space-y-4'>
      {withRanking(
        <div className='space-y-4'>
          {sectionHeader(
            genre || t('workspace.reader.catalog.genreAll'),
            undefined,
            browseLoading
              ? undefined
              : t('workspace.reader.catalog.seriesCount', { count: browseTotal }),
          )}
          {appliedSearch && (
            <p className='text-xs text-studio-ink-muted'>
              {t('workspace.reader.catalog.searchResult', {
                count: browseTotal,
                query: appliedSearch,
              })}
            </p>
          )}
          {browseLoading ? (
            <div className={browseGridClass}>
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} className='h-32 w-full rounded-xl' />
              ))}
            </div>
          ) : browseList.length === 0 ? (
            <EmptyState
              icon={<Search />}
              title={t('workspace.reader.catalog.noResultTitle')}
              description={t('workspace.reader.catalog.noResultDesc')}
            />
          ) : (
            browseGrid(browseList)
          )}
          {browseTotalPages > 1 && (
            <nav
              className='flex items-center justify-center gap-3'
              aria-label={t('workspace.reader.catalog.pagination')}
            >
              <button
                type='button'
                disabled={pageIndex <= 1 || browseLoading}
                onClick={() => setPageIndex((p) => p - 1)}
                aria-label={t('workspace.reader.catalog.prevPage')}
                className='grid size-9 place-items-center rounded-full border border-studio-line-soft bg-studio-paper-pure text-studio-ink-muted disabled:opacity-40'
              >
                <ChevronLeft className='w-4 h-4' />
              </button>
              <span className='text-xs text-studio-ink-muted'>
                {t('workspace.reader.catalog.pageOf', { page: pageIndex, total: browseTotalPages })}
              </span>
              <button
                type='button'
                disabled={pageIndex >= browseTotalPages || browseLoading}
                onClick={() => setPageIndex((p) => p + 1)}
                aria-label={t('workspace.reader.catalog.nextPage')}
                className='grid size-9 place-items-center rounded-full border border-studio-line-soft bg-studio-paper-pure text-studio-ink-muted disabled:opacity-40'
              >
                <ChevronRight className='w-4 h-4' />
              </button>
            </nav>
          )}
          {suggestions.length > 0 && (
            <section className='pt-2'>
              {sectionHeader(t('workspace.reader.catalog.youMayLike'))}
              {browseGrid(suggestions)}
            </section>
          )}
        </div>,
      )}
    </div>
  );

  const heroShown = tab === 'home' && !homeLoading && heroItems.length > 0;

  const catalogControls = (
    <div className='pf-reader-controls'>
      <Tabs
        items={tabs}
        value={tab}
        onChange={(id) => setTab(id as CatalogTab)}
        aria-label={t('workspace.reader.catalog.tabsLabel')}
        className='pf-reader-tabs border-b-0'
      />
      <form onSubmit={submitSearch} className='pf-reader-search' role='search'>
        <Search size={18} aria-hidden='true' />
        <input
          type='search'
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('workspace.reader.catalog.searchPlaceholder')}
          aria-label={t('workspace.reader.catalog.searchPlaceholder')}
        />
      </form>
    </div>
  );

  return (
    <div className={`pf-reader-catalog ${heroShown ? 'pf-reader-home' : ''}`}>
      {catalogHeader ? createPortal(catalogControls, catalogHeader) : catalogControls}
      {tab === 'browse' && genres.length > 0 && (
        <div className='pf-reader-frame pf-genre-ribbon-outer'>
          <GenreRibbon
            className='min-w-0'
            genres={genres}
            active={genre}
            onSelect={selectGenre}
            onBrowseAll={() => selectGenre('')}
          />
        </div>
      )}

      {heroShown && (
        <CatalogHero
          items={heroItems}
          onOpen={openDetail}
          onRead={readFeatured}
          onRanking={() => setTab('ranking')}
          onSave={!isSignedIn || library ? (id) => void toggleReadLater(id) : undefined}
          savedIds={library?.readLater}
          savingId={savingId}
          chapterLine={(item) =>
            t('workspace.reader.catalog.publishedChaptersCount', {
              count: item.publishedChapterCount,
            })
          }
        />
      )}
      {heroShown && saveError && (
        <p role='alert' className='pf-reader-frame pf-save-error'>
          {saveError}
        </p>
      )}

      {heroShown && genres.length > 0 && (
        <div className='pf-reader-frame pf-genre-ribbon-outer'>
          <GenreRibbon
            genres={genres}
            onSelect={(g) => {
              pickGenreFromRibbon(g);
            }}
            onBrowseAll={() => {
              pickGenreFromRibbon('');
            }}
          />
        </div>
      )}

      <main className='pf-reader-frame pf-reader-main'>
        {tab === 'home' && homeTab()}
        {tab === 'updates' && updatesTab()}
        {tab === 'ranking' && rankingTab()}
        {tab === 'browse' && browseTab()}
        {tab !== 'browse' && (
          <div className='mt-12'>
            <AppDownloadStrip />
          </div>
        )}
      </main>
    </div>
  );
};
