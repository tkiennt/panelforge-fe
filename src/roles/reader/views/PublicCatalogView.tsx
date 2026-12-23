import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Bookmark,
  Check,
  ChevronRight,
  Home,
  LayoutGrid,
  RefreshCw,
  Search,
  Trophy,
} from 'lucide-react';
import {
  catalogService,
  PublicCatalogSort,
  PublicCatalogStatus,
  PublicChapterDto,
  PublicSeriesDto,
} from '@/services/catalog.service';
import { useQuery } from '@tanstack/react-query';
import { catalogRankingService } from '@/services/catalogRanking.service';
import { AppDownloadStrip } from '../components/AppDownloadStrip';
import { CatalogHero, GenreRibbon } from '../components/CatalogHero';
import { CatalogUpdates } from '../components/CatalogUpdates';
import { RankingBoard } from '../components/RankingBoard';
import { Reveal } from '../components/Reveal';
import { ContinueReadingRow } from '../components/ContinueReadingRow';
import { CreatorPlansBanner } from '../components/CreatorPlansBanner';
import { useReaderSelectionIndicator } from '../components/useReaderSelectionIndicator';
import { EmptyState, Pagination, Skeleton, Tabs } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';
import { readerLibraryService, type ReaderLibraryDto } from '@/services/readerLibrary.service';
import { useReaderContext } from '../layout/readerContext';
import { SeriesCover } from '@/shared/components/SeriesCover';
import { catalogReadPath, catalogSeriesPath } from '../readerPaths';
import {
  distinctGenres,
  groupByStudio,
  isRecentlyUpdated,
  latestChapters,
  rankByViews,
  RankingPeriod,
  sortByLatestUpdate,
} from '../components/catalogSections';
import { formatGenre } from '../genreLabel';

type CatalogTab = 'home' | 'updates' | 'ranking' | 'browse';
const CATALOG_TABS: CatalogTab[] = ['home', 'updates', 'ranking', 'browse'];

/** Trang chủ chỉ cần một lượt tải: backend giới hạn 50 truyện/trang, xếp theo chương mới nhất. */
const HOME_FETCH_SIZE = 50;
const BROWSE_PAGE_SIZE = 24;
const STUDIO_ROW_SIZE = 6;
/** Số truyện ở "Mới cập nhật" được nạp thêm danh sách chương (mỗi truyện một lượt gọi chi tiết). */
const RECENT_CHAPTER_SERIES = 6;
const RECENT_CHAPTERS_PER_SERIES = 3;
const HOME_STUDIO_LIMIT = 4;
const SUGGEST_THRESHOLD = 6;
const SUGGEST_COUNT = 12;
const HOME_GRID_SIZE = RECENT_CHAPTER_SERIES;
const RANKING_PERIODS: { id: RankingPeriod; label: string }[] = [
  { id: 'day', label: 'workspace.reader.catalog.periodDay' },
  { id: 'week', label: 'workspace.reader.catalog.periodWeek' },
  { id: 'month', label: 'workspace.reader.catalog.periodMonth' },
];
const BROWSE_STATUSES: { id: PublicCatalogStatus; label: string }[] = [
  { id: 'all', label: 'workspace.reader.catalog.statusAll' },
  { id: 'ongoing', label: 'workspace.reader.catalog.statusOngoing' },
  { id: 'completed', label: 'workspace.reader.catalog.statusCompleted' },
];
const BROWSE_SORTS: { id: PublicCatalogSort; label: string }[] = [
  { id: 'updated', label: 'workspace.reader.catalog.sortUpdated' },
  { id: 'views', label: 'workspace.reader.catalog.sortViews' },
  { id: 'newest', label: 'workspace.reader.catalog.sortNewSeries' },
];

/** Trang chủ khu độc giả (`/catalog`); header và tài khoản do `ReaderLayout` dựng. */
export const PublicCatalogView: React.FC = () => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const { isSignedIn, requestLogin } = useReaderContext();
  const compactFormat = useMemo(() => new Intl.NumberFormat(lang, { notation: 'compact' }), [lang]);
  const relativeFormat = useMemo(
    () => new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }),
    [lang],
  );

  // Tab nằm trên URL (?tab=) để logo / link chia sẻ mở đúng tab.
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab') as CatalogTab | null;
  const tab: CatalogTab = tabParam && CATALOG_TABS.includes(tabParam) ? tabParam : 'home';
  const catalogTabsRef = useReaderSelectionIndicator<HTMLDivElement>(tab);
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

  const [genre, setGenre] = useState('');
  const [pageIndex, setPageIndex] = useState(1);
  const [homeFilter, setHomeFilter] = useState({ genre: '', page: 1 });
  const isHome = tab === 'home';
  const selectedGenre = isHome ? homeFilter.genre : genre;
  const selectedPage = isHome ? homeFilter.page : pageIndex;
  const appliedSearch = searchParams.get('q')?.trim() ?? '';
  const [pagedSearch, setPagedSearch] = useState(appliedSearch);
  const [searchDraft, setSearchDraft] = useState(appliedSearch);
  if (pagedSearch !== appliedSearch) {
    setPagedSearch(appliedSearch);
    setSearchDraft(appliedSearch);
    setPageIndex(1);
  }
  const selectedSearch = isHome ? '' : appliedSearch;
  // Lọc trạng thái / sắp xếp chỉ có ở Tất cả truyện; kết quả thể loại trên trang chủ giữ mặc định.
  const [browseStatus, setBrowseStatus] = useState<PublicCatalogStatus>('all');
  const [browseSort, setBrowseSort] = useState<PublicCatalogSort>('updated');
  const selectedStatus: PublicCatalogStatus = isHome ? 'all' : browseStatus;
  const selectedSort: PublicCatalogSort = isHome ? 'updated' : browseSort;
  const showBrowseResults = tab === 'browse' || (isHome && Boolean(selectedGenre));
  const browseQueryKey = JSON.stringify([
    selectedSearch,
    selectedGenre,
    selectedPage,
    selectedStatus,
    selectedSort,
  ]);
  const [browseResult, setBrowseResult] = useState<{
    key: string;
    items: PublicSeriesDto[];
    totalPages: number;
    total: number;
    failed?: boolean;
  } | null>(null);
  const browseLoading = browseResult?.key !== browseQueryKey;
  const browseTotalPages = browseResult?.totalPages ?? 1;
  const browseTotal = browseResult?.total ?? 0;
  const [browseRetry, setBrowseRetry] = useState(0);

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

  const needsHomeList = tab === 'home' || tab === 'browse';
  useEffect(() => {
    if (needsHomeList) loadHome();
  }, [loadHome, needsHomeList]);

  const latestUpdates = useMemo(() => sortByLatestUpdate(homeList), [homeList]);
  const heroItems = useMemo(() => {
    const ranked = rankByViews(homeList, 'week').filter((s) => (s.viewsLast7Days ?? 0) > 0);
    return (ranked.length > 0 ? ranked : latestUpdates).slice(0, homeList.length <= 2 ? 1 : 4);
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
    if (!showBrowseResults) return;
    let active = true;
    catalogService
      .getPublicSeries({
        search: selectedSearch || undefined,
        genre: selectedGenre || undefined,
        status: selectedStatus === 'all' ? undefined : selectedStatus,
        sort: selectedSort === 'updated' ? undefined : selectedSort,
        pageIndex: selectedPage,
        pageSize: BROWSE_PAGE_SIZE,
      })
      .then((res) => {
        if (!active) return;
        setBrowseResult({
          key: browseQueryKey,
          items: res.items || [],
          totalPages: Math.max(1, res.totalPages || 1),
          total: res.totalPages <= 1 ? res.items.length : res.totalCount,
        });
      })
      .catch(() => {
        if (!active) return;
        setBrowseResult({ key: browseQueryKey, items: [], totalPages: 1, total: 0, failed: true });
      });
    return () => {
      active = false;
    };
  }, [
    showBrowseResults,
    selectedSearch,
    selectedGenre,
    selectedPage,
    selectedStatus,
    selectedSort,
    browseQueryKey,
    browseRetry,
  ]);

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

  const updatedAgo = (iso?: string | null): string => {
    if (!iso) return '';
    const minutes = Math.round((Date.parse(iso) - now.getTime()) / 60000);
    if (Math.abs(minutes) < 1) return t('workspace.reader.catalog.justNow');
    if (Math.abs(minutes) < 60) return relativeFormat.format(minutes, 'minute');
    const hours = Math.round(minutes / 60);
    if (Math.abs(hours) < 24) return relativeFormat.format(hours, 'hour');
    return relativeFormat.format(Math.round(hours / 24), 'day');
  };

  const seriesById = useMemo(() => new Map(homeList.map((s) => [s.id, s])), [homeList]);
  const leaderboard = useQuery({
    queryKey: ['catalog', 'preview', rankingPeriod],
    queryFn: ({ signal }) =>
      catalogRankingService.getRankings(
        {
          rankingType: 'series',
          period: rankingPeriod,
          pageIndex: 1,
          pageSize: HOME_GRID_SIZE,
        },
        signal,
      ),
    enabled: needsHomeList && homeList.length > 2,
  });
  const ranking = leaderboard.data?.items ?? [];
  const hasRanking = homeList.length > 2 && (ranking.length > 0 || rankingPeriod !== 'week');
  const studios = useMemo(() => groupByStudio(homeList), [homeList]);
  const genres = useMemo(() => distinctGenres(homeList), [homeList]);

  const tabs = [
    { id: 'home', label: t('landing.home.explore'), icon: <Home /> },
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
  const recommendations =
    homeList.length > 2 && resumeSeries?.genre
      ? latestUpdates
          .filter((item) => item.id !== resumeSeries.id && item.genre === resumeSeries.genre)
          .slice(0, STUDIO_ROW_SIZE)
      : [];

  // ─── Khối hiển thị dùng lại ─────────────────────────────────────────────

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

  // Ô truyện của trang chủ (mẫu Redesign): bìa đổ bóng, số hạng / nhãn trên bìa, tên + một dòng phụ.
  // Nút "Đọc sau" nằm cạnh ô (không lồng button); khách bấm thì mở đăng nhập.
  const canSave = !isSignedIn || Boolean(library);
  const homeTile = (
    item: Pick<PublicSeriesDto, 'id' | 'title' | 'coverUrl' | 'isCompleted'>,
    options: { rank?: number; badge?: 'up'; sub?: string; priority?: boolean } = {},
  ) => {
    const saved = !!library?.readLater.includes(item.id);
    return (
      <div key={item.id} className='relative min-w-0'>
        <button
          type='button'
          onClick={() => openDetail(item.id)}
          className='pf-rd-tile group w-full'
        >
          <SeriesCover
            title={item.title}
            coverUrl={item.coverUrl}
            priority={options.priority}
            className='pf-rd-cover border-0'
          >
            {options.rank !== undefined && (
              <>
                <span className='pf-rd-cover-shade' aria-hidden='true' />
                <span className='pf-rd-rank' aria-hidden='true'>
                  {options.rank}
                </span>
              </>
            )}
            {options.badge === 'up' ? (
              <span className='pf-rd-badge-tag'>UP</span>
            ) : (
              item.isCompleted && (
                <span className='pf-rd-badge-tag' data-tone='done'>
                  {t('workspace.reader.catalog.statusCompleted')}
                </span>
              )
            )}
          </SeriesCover>
          <span className='pf-rd-tile-title'>
            {options.rank !== undefined && <span className='sr-only'>#{options.rank} </span>}
            {item.title}
          </span>
          {options.sub && <span className='pf-rd-tile-sub'>{options.sub}</span>}
        </button>
        {canSave && (
          <button
            type='button'
            className='absolute right-2 top-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-studio-paper-pure text-studio-ink hover:text-studio-accent-hover disabled:opacity-60'
            aria-label={
              t(
                saved
                  ? 'workspace.reader.catalog.inReadLater'
                  : 'workspace.reader.catalog.readLater',
              ) +
              ' · ' +
              item.title
            }
            aria-pressed={saved}
            disabled={!!savingId}
            onClick={() => void toggleReadLater(item.id)}
          >
            {saved ? (
              <Check size={16} aria-hidden='true' />
            ) : (
              <Bookmark size={16} aria-hidden='true' />
            )}
          </button>
        )}
      </div>
    );
  };

  const catalogEmpty = (
    <EmptyState
      icon={<BookOpen />}
      title={t(homeError ? 'landing.home.error' : 'workspace.reader.catalog.emptyTitle')}
      description={homeError ? undefined : t('workspace.reader.catalog.emptyDesc')}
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

  const chapterRows = latestUpdates
    .slice(0, HOME_GRID_SIZE)
    .flatMap((item) => (chapterInfo[item.id]?.recent ?? []).map((ch) => ({ item, ch })))
    .sort((a, b) => Date.parse(b.ch.publishedAt ?? '') - Date.parse(a.ch.publishedAt ?? ''));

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
      <div className='pf-rd-home'>
        {isSignedIn && resume && resumeSeries && (
          <ContinueReadingRow
            progress={resume}
            series={resumeSeries}
            onContinue={(h) =>
              navigate(catalogReadPath(h.chapterId, { lang: h.language, page: h.lastPageNumber }), {
                state: { catalogBackTo },
              })
            }
          />
        )}

        {hasRanking && (
          <section aria-labelledby='pf-rd-trending' className='pf-rd-card pf-rd-card-navy'>
            <div className='pf-rd-card-head'>
              <div className='pf-rd-card-head-start'>
                <h2 id='pf-rd-trending' className='pf-rd-card-title'>
                  {t('workspace.reader.catalog.trendingHeading')}
                </h2>
                <div
                  className='pf-rd-tabs'
                  role='group'
                  aria-label={t('workspace.reader.catalog.rankingPeriodLabel')}
                >
                  {RANKING_PERIODS.map((period) => (
                    <button
                      key={period.id}
                      type='button'
                      className='pf-rd-tab'
                      aria-pressed={rankingPeriod === period.id}
                      onClick={() => setRankingPeriod(period.id)}
                    >
                      {t(period.label)}
                    </button>
                  ))}
                </div>
              </div>
              <button type='button' className='pf-rd-card-link' onClick={() => setTab('ranking')}>
                {t('workspace.reader.catalog.viewRanking')}
                <ArrowRight size={14} aria-hidden='true' />
              </button>
            </div>
            {leaderboard.isPending ? (
              gridSkeleton(HOME_GRID_SIZE)
            ) : leaderboard.isError ? (
              <button
                type='button'
                className='pf-rd-card-link'
                onClick={() => void leaderboard.refetch()}
              >
                <RefreshCw size={14} aria-hidden='true' />
                {t('workspace.reader.catalog.retry')}
              </button>
            ) : !ranking.length ? (
              <p className='pf-rd-card-meta'>
                {t('workspace.reader.catalog.rankingBoard.emptyTitle')}
              </p>
            ) : (
              // Hạng và lượt đọc lấy từ API xếp hạng, không suy ra từ vị trí trong danh sách.
              <div key={rankingPeriod} className='pf-rd-grid'>
                {ranking.map((entry, i) =>
                  homeTile(
                    seriesById.get(entry.seriesId) ?? {
                      id: entry.seriesId,
                      title: entry.seriesTitle,
                      coverUrl: entry.seriesCoverUrl,
                      isCompleted: entry.publicationStatus === 'COMPLETED',
                    },
                    {
                      rank: entry.rank,
                      priority: i < 3,
                      sub: [
                        formatGenre(entry.genres?.[0], lang),
                        `${compactFormat.format(entry.readCount)} ${t('workspace.reader.catalog.viewsUnit')}`,
                      ]
                        .filter(Boolean)
                        .join(' · '),
                    },
                  ),
                )}
              </div>
            )}
          </section>
        )}

        <section aria-labelledby='pf-rd-updates' className='pf-rd-card'>
          <div className='pf-rd-card-head'>
            <h2 id='pf-rd-updates' className='pf-rd-card-title'>
              {t('workspace.reader.catalog.latestUpdates')}
            </h2>
            <button type='button' className='pf-rd-card-link' onClick={() => setTab('updates')}>
              {t('workspace.reader.catalog.seeAll')}
              <ArrowRight size={14} aria-hidden='true' />
            </button>
          </div>
          {homeList.length <= 2 && chapterRows.length > 0 ? (
            // Catalog nhỏ: liệt kê thẳng chương mới để mở đọc, không lặp lại lưới truyện.
            <ul className='pf-rd-series-list'>
              {chapterRows.map(({ item, ch }) => (
                <li key={ch.id}>
                  <button
                    type='button'
                    className='pf-rd-series-row group w-full text-left'
                    onClick={() => navigate(catalogReadPath(ch.id), { state: { catalogBackTo } })}
                  >
                    <SeriesCover
                      title={item.title}
                      coverUrl={ch.coverUrl || item.coverUrl}
                      className='pf-rd-series-thumb'
                    />
                    <div className='min-w-0 flex-1'>
                      <div className='pf-rd-series-row-title'>
                        {homeList.length > 1 && item.title + ' · '}
                        {t('workspace.reader.catalog.chapterBadge', {
                          number: ch.chapterNumber,
                        })}{' '}
                        <span>
                          {ch.title?.replace(/^(?:Chương|Chapter)\s+\d+\s*[:–-]\s*/i, '') ||
                            item.title}
                        </span>
                      </div>
                      {ch.publishedAt && (
                        <div className='pf-rd-series-row-meta'>
                          <time dateTime={ch.publishedAt}>{updatedAgo(ch.publishedAt)}</time>
                        </div>
                      )}
                    </div>
                    <ChevronRight size={18} aria-hidden='true' />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className='pf-rd-grid'>
              {latestUpdates.slice(0, HOME_GRID_SIZE).map((item) => {
                const chapter = chapterInfo[item.id]?.recent[0];
                return homeTile(item, {
                  badge: isRecentlyUpdated(item, now) ? 'up' : undefined,
                  sub: [
                    chapter
                      ? t('workspace.reader.catalog.chapterBadge', {
                          number: chapter.chapterNumber,
                        })
                      : t('workspace.reader.catalog.publishedChaptersCount', {
                          count: item.publishedChapterCount,
                        }),
                    updatedAgo(chapter?.publishedAt ?? item.latestPublishedAt),
                  ]
                    .filter(Boolean)
                    .join(' · '),
                });
              })}
            </div>
          )}
        </section>

        {recommendations.length > 0 && (
          <section aria-labelledby='pf-rd-for-you' className='pf-rd-card pf-rd-card-coral'>
            <div className='pf-rd-card-head'>
              <h2 id='pf-rd-for-you' className='pf-rd-card-title'>
                {t('workspace.reader.catalog.youMayLike')}
              </h2>
            </div>
            <div className='pf-rd-grid'>
              {recommendations.map((item) => homeTile(item, { sub: item.studioName }))}
            </div>
          </section>
        )}

        {studios.length > 1 &&
          homeList.length > 2 &&
          studios.slice(0, HOME_STUDIO_LIMIT).map((studio, i) => (
            <Reveal key={studio.studioName}>
              <section aria-labelledby={`pf-rd-studio-${i}`} className='pf-rd-card'>
                <div className='pf-rd-card-head'>
                  <div>
                    <h2 id={`pf-rd-studio-${i}`} className='pf-rd-card-title'>
                      {studio.studioName || t('workspace.reader.catalog.unknownStudio')}
                    </h2>
                    <p className='pf-rd-card-meta'>
                      {t('workspace.reader.catalog.seriesCount', { count: studio.items.length })}
                    </p>
                  </div>
                  {studio.items.length > STUDIO_ROW_SIZE && (
                    <button
                      type='button'
                      className='pf-rd-card-link'
                      onClick={() => setTab('browse')}
                    >
                      {t('workspace.reader.catalog.seeAll')}
                      <ArrowRight size={14} aria-hidden='true' />
                    </button>
                  )}
                </div>
                <div className='pf-rd-grid'>
                  {studio.items
                    .slice(0, STUDIO_ROW_SIZE)
                    .map((item) => homeTile(item, { sub: formatGenre(item.genre, lang) }))}
                </div>
              </section>
            </Reveal>
          ))}

        <CreatorPlansBanner />
      </div>
    );
  };

  // Ít kết quả thì gợi ý thêm truyện khác để trang không trống.
  const suggestions = useMemo(() => {
    if (!browseResult || browseResult.items.length >= SUGGEST_THRESHOLD) return [];
    const shown = new Set(browseResult.items.map((s) => s.id));
    return latestUpdates.filter((s) => !shown.has(s.id)).slice(0, SUGGEST_COUNT);
  }, [browseResult, latestUpdates]);

  const selectGenre = (g: string) => {
    if (isHome) {
      setHomeFilter({ genre: g, page: 1 });
      return;
    }
    setGenre(g);
    setPageIndex(1);
  };
  const selectStatus = (next: PublicCatalogStatus) => {
    setBrowseStatus(next);
    setPageIndex(1);
  };
  const selectSort = (next: PublicCatalogSort) => {
    setBrowseSort(next);
    setPageIndex(1);
  };

  const changeBrowsePage = (delta: number) => {
    if (isHome) {
      setHomeFilter((filter) => ({ ...filter, page: filter.page + delta }));
      return;
    }
    setPageIndex((page) => page + delta);
  };

  const submitBrowseSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const q = searchDraft.trim();
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        params.set('tab', 'browse');
        if (q) params.set('q', q);
        else params.delete('q');
        return params;
      },
      { replace: true },
    );
  };

  const browseResults = (
    <>
      {browseLoading && (
        <span role='status' className='sr-only'>
          {t('workspace.reader.catalog.loading')}
        </span>
      )}
      {browseResult?.failed ? (
        <p role='alert' className='pf-rd-card-meta'>
          {t('landing.home.error')}{' '}
          <button
            type='button'
            className='pf-rd-text-link'
            onClick={() => {
              setBrowseResult(null);
              setBrowseRetry((i) => i + 1);
            }}
          >
            {t('workspace.reader.catalog.retry')}
          </button>
        </p>
      ) : !browseResult ? (
        gridSkeleton(6)
      ) : (
        <div className='pf-browse-results' aria-busy={browseLoading} inert={browseLoading}>
          <div key={browseResult.key} className='pf-browse-content'>
            {browseResult.items.length === 0 ? (
              <EmptyState
                icon={<Search />}
                title={t('workspace.reader.catalog.noResultTitle')}
                description={t(
                  selectedStatus === 'all'
                    ? 'workspace.reader.catalog.noResultDesc'
                    : 'workspace.reader.catalog.noResultDescStatus',
                )}
                action={
                  <button
                    type='button'
                    className='pf-rd-text-link'
                    onClick={() => {
                      selectGenre('');
                      setBrowseStatus('all');
                      setSearchParams({ tab: 'browse' });
                    }}
                  >
                    {t('landing.home.all')}
                  </button>
                }
              />
            ) : (
              <div className='pf-rd-grid'>
                {browseResult.items.map((item) =>
                  homeTile(item, {
                    sub: [item.studioName, formatGenre(item.genre, lang)]
                      .filter(Boolean)
                      .join(' · '),
                  }),
                )}
              </div>
            )}
          </div>
        </div>
      )}
      {!browseResult?.failed && browseTotalPages > 1 && (
        <Pagination
          page={selectedPage}
          totalPages={browseTotalPages}
          onPageChange={(next) => changeBrowsePage(next - selectedPage)}
          disabled={browseLoading}
          shown={browseResult?.items.length}
          total={browseResult?.total}
          unit={t('workspace.reader.catalog.seriesUnit')}
          className='border-t-0'
        />
      )}
    </>
  );

  // Tab "Tất cả truyện" theo mẫu Tìm kiếm: dải navy có ô tìm kiếm lớn, card trắng chứa kết quả.
  const browseTab = () => (
    <div className='pf-rd-page'>
      <section className='pf-rd-stage' aria-labelledby='pf-rd-browse-title'>
        <h1 id='pf-rd-browse-title' className='pf-rd-stage-title'>
          {t('workspace.reader.catalog.tabBrowse')}
        </h1>
        <form className='pf-rd-bigsearch' role='search' onSubmit={submitBrowseSearch}>
          <label>
            <Search aria-hidden='true' />
            <span className='sr-only'>{t('workspace.reader.catalog.searchPlaceholder')}</span>
            <input
              type='search'
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              placeholder={t('workspace.reader.catalog.searchPlaceholder')}
            />
          </label>
          <button type='submit' className='pf-rd-btn pf-rd-btn-primary pf-rd-btn-lg'>
            {t('workspace.reader.layout.search')}
          </button>
        </form>
      </section>

      <div className='pf-rd-card pf-rd-overlap'>
        <p className='pf-rd-result-line'>
          {browseResult?.failed
            ? ''
            : selectedSearch && !browseLoading
              ? t('workspace.reader.catalog.searchResult', {
                  count: browseTotal,
                  query: selectedSearch,
                })
              : browseLoading
                ? t('workspace.reader.catalog.loading')
                : `${selectedGenre ? formatGenre(selectedGenre, lang) : t('workspace.reader.catalog.genreAll')} · ${t(
                    'workspace.reader.catalog.seriesCount',
                    { count: browseTotal },
                  )}`}
        </p>
        {genres.length > 0 && (
          <div
            className='pf-rd-underline-tabs'
            role='group'
            aria-label={t('workspace.reader.catalog.exploreGenres')}
          >
            {['', ...genres].map((g) => (
              <button
                key={g || 'all'}
                type='button'
                aria-pressed={selectedGenre === g}
                onClick={() => selectGenre(g)}
              >
                {g ? formatGenre(g, lang) : t('workspace.reader.catalog.genreAll')}
              </button>
            ))}
          </div>
        )}
        <div className='pf-rd-browse-filters'>
          <div
            className='pf-rd-browse-status'
            role='group'
            aria-label={t('workspace.reader.catalog.statusFilterLabel')}
          >
            {BROWSE_STATUSES.map((option) => (
              <button
                key={option.id}
                type='button'
                aria-pressed={browseStatus === option.id}
                onClick={() => selectStatus(option.id)}
                className={`pf-rd-pill ${browseStatus === option.id ? 'pf-rd-pill-active' : ''}`}
              >
                {t(option.label)}
              </button>
            ))}
          </div>
          <div className='pf-rd-browse-sort' role='group' aria-labelledby='pf-rd-browse-sort-label'>
            <span id='pf-rd-browse-sort-label'>{t('workspace.reader.catalog.sortLabel')}</span>
            {BROWSE_SORTS.map((option) => (
              <button
                key={option.id}
                type='button'
                aria-pressed={browseSort === option.id}
                onClick={() => selectSort(option.id)}
              >
                {t(option.label)}
              </button>
            ))}
          </div>
        </div>
        {browseResults}
      </div>

      {!browseResult?.failed && suggestions.length > 0 && (
        <section
          className='pf-rd-card pf-browse-results'
          aria-busy={browseLoading}
          inert={browseLoading}
          aria-labelledby='pf-rd-browse-more'
        >
          <div className='pf-rd-card-head'>
            <h2 id='pf-rd-browse-more' className='pf-rd-card-title'>
              {t('workspace.reader.catalog.youMayLike')}
            </h2>
          </div>
          <div className='pf-rd-grid'>
            {suggestions.map((item) => homeTile(item, { sub: item.studioName }))}
          </div>
        </section>
      )}
    </div>
  );

  // Trang chủ lọc theo thể loại: kết quả trong card trắng.
  const homeGenreResults = () => (
    <section className='pf-rd-card' aria-labelledby='pf-rd-genre-results'>
      <div className='pf-rd-card-head'>
        <div>
          <h2 id='pf-rd-genre-results' className='pf-rd-card-title'>
            {selectedGenre}
          </h2>
          {!browseLoading && !browseResult?.failed && (
            <p className='pf-rd-card-meta'>
              {t('workspace.reader.catalog.seriesCount', { count: browseTotal })}
            </p>
          )}
        </div>
      </div>
      {browseResults}
    </section>
  );

  const heroShown = tab === 'home' && !homeLoading && heroItems.length > 0;

  const catalogControls = (
    <div className='pf-reader-controls'>
      <Tabs
        ref={catalogTabsRef}
        items={tabs}
        value={tab}
        onChange={(id) => setTab(id as CatalogTab)}
        aria-label={t('workspace.reader.catalog.tabsLabel')}
        className='pf-reader-tabs pf-reader-selection border-b-0'
      />
    </div>
  );

  return (
    <div
      className={`pf-reader-catalog ${heroShown ? 'pf-reader-home' : ''} ${tab === 'ranking' ? 'pf-reader-catalog-ranking' : ''} ${tab === 'updates' ? 'pf-reader-catalog-updates' : ''}`}
    >
      {catalogControls}
      {heroShown && (
        <CatalogHero
          items={heroItems}
          onOpen={openDetail}
          onRead={readFeatured}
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
      {needsHomeList && saveError && (
        <p role='alert' className='pf-reader-frame pf-save-error'>
          {saveError}
        </p>
      )}

      {heroShown && genres.length > 1 && (
        <div className='pf-reader-frame pf-genre-ribbon-outer'>
          <GenreRibbon
            genres={genres}
            active={selectedGenre}
            onSelect={selectGenre}
            onBrowseAll={() => selectGenre('')}
          />
        </div>
      )}

      <main className='pf-reader-frame pf-reader-main'>
        <div key={tab} className='pf-reader-tab-panel' data-tab={tab}>
          {isHome && !showBrowseResults && homeTab()}
          {tab === 'updates' && (
            <CatalogUpdates
              onSave={!isSignedIn || library ? (id) => void toggleReadLater(id) : undefined}
              savedIds={library?.readLater}
              savingId={savingId}
              saveError={saveError}
            />
          )}
          {tab === 'ranking' && <RankingBoard />}
          {tab === 'browse' && browseTab()}
          {isHome && showBrowseResults && homeGenreResults()}
        </div>
        {tab !== 'browse' && (
          <div className='mt-12'>
            <AppDownloadStrip />
          </div>
        )}
      </main>
    </div>
  );
};
