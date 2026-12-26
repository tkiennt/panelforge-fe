import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Eye,
  Bookmark,
  ChevronRight,
  RefreshCw,
  Search,
  Star,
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

import { CatalogHero } from '../components/CatalogHero';
import { CatalogUpdates } from '../components/CatalogUpdates';
import { RankingBoard } from '../components/RankingBoard';
import { Reveal, RevealGrid } from '../components/Reveal';
import { ContinueReadingRow } from '../components/ContinueReadingRow';
import { CreatorPlansBanner } from '../components/CreatorPlansBanner';
import { FilterTabs } from '../components/FilterTabs';
import { formatGenre } from '../genreLabel';
import { EmptyState, Pagination, Pressable, Skeleton, Tabs } from '@/shared/ui';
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
import '../components/catalog-browse.css';

type CatalogTab = 'home' | 'updates' | 'ranking' | 'browse';
const CATALOG_TABS: CatalogTab[] = ['home', 'updates', 'ranking', 'browse'];

/** Trang chủ chỉ cần một lượt tải: backend giới hạn 50 truyện/trang, xếp theo chương mới nhất. */
const HOME_FETCH_SIZE = 50;
const BROWSE_PAGE_SIZE = 24;
const HOME_ROW_SIZE = 6;
const STUDIO_ROW_SIZE = 6;
const RANKING_SIDEBAR_SIZE = 5;
/** Số truyện ở "Mới cập nhật" được nạp thêm danh sách chương (mỗi truyện một lượt gọi chi tiết). */
const RECENT_CHAPTER_SERIES = HOME_ROW_SIZE;
const RECENT_CHAPTERS_PER_SERIES = 3;
const HOME_STUDIO_LIMIT = 4;
const SUGGEST_THRESHOLD = 6;
const SUGGEST_COUNT = 12;
/** Dưới số này thì hàng gợi ý trông lẻ loi, nên không hiện. */
const SUGGEST_MIN = 3;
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
  const numberFormat = useMemo(() => new Intl.NumberFormat(lang), [lang]);
  const relativeFormat = useMemo(
    () => new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }),
    [lang],
  );

  // Tab nằm trên URL (?tab=) để logo / link chia sẻ mở đúng tab.
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab') as CatalogTab | null;
  const tab: CatalogTab = tabParam && CATALOG_TABS.includes(tabParam) ? tabParam : 'home';
  const catalogBackTo = tab === 'home' ? '/catalog' : `/catalog?tab=${tab}`;
  // Sang tab khác bằng link giữa trang thì về đầu trang; nút Back để trình duyệt tự khôi phục vị trí.
  const navigationType = useNavigationType();
  const shownTab = useRef(tab);
  useEffect(() => {
    if (shownTab.current === tab) return;
    shownTab.current = tab;
    if (navigationType !== 'POP') window.scrollTo({ top: 0 });
  }, [tab, navigationType]);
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
  if (pagedSearch !== appliedSearch) {
    setPagedSearch(appliedSearch);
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

  const [studioLimit, setStudioLimit] = useState(HOME_STUDIO_LIMIT);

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
          pageSize: RANKING_SIDEBAR_SIZE,
        },
        signal,
      ),
    enabled: needsHomeList && homeList.length > 2,
  });
  const ranking = leaderboard.data?.items ?? [];
  const hasRanking = homeList.length > 2 && (ranking.length > 0 || rankingPeriod !== 'week');
  const studios = useMemo(() => groupByStudio(homeList), [homeList]);
  const genres = useMemo(() => distinctGenres(homeList), [homeList]);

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

  const seriesCard = (item: PublicSeriesDto, priority = false) => {
    const saved = !!library?.readLater.includes(item.id);
    const newest = chapterInfo[item.id]?.recent[0];
    return (
      <article key={item.id} className='pf-comic'>
        <button title={item.title} type='button' onClick={() => openDetail(item.id)}>
          <SeriesCover title={item.title} coverUrl={item.coverUrl} priority={priority}>
            {item.isCompleted ? (
              <span className='pf-comic-tag'>{t('workspace.reader.catalog.statusCompleted')}</span>
            ) : (
              isRecentlyUpdated(item, now) && (
                <span className='pf-comic-tag'>{t('workspace.reader.catalog.newBadge')}</span>
              )
            )}
          </SeriesCover>
          <strong>{item.title}</strong>
          <small>
            {[
              item.studioName,
              item.originAuthorName &&
                t('navigation.seriesHeader.originAuthor', { name: item.originAuthorName }),
              formatGenre(item.genre, lang),
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
          <small>
            {newest
              ? t('workspace.reader.catalog.chapterBadge', { number: newest.chapterNumber })
              : t('workspace.reader.catalog.publishedChaptersCount', {
                  count: item.publishedChapterCount,
                })}
            {item.latestPublishedAt && ' · ' + updatedAgo(item.latestPublishedAt)}
          </small>
        </button>
        {(!isSignedIn || library) && (
          <button
            type='button'
            className='pf-comic-save'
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
            <Bookmark size={19} />
          </button>
        )}
      </article>
    );
  };
  const coverGrid = (items: PublicSeriesDto[], priorityCount = 0) => (
    <RevealGrid className='pf-comic-grid'>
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

  const browseGridClass = 'pf-comic-grid';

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

  const catalogEmpty = (
    <EmptyState
      icon={<BookOpen />}
      title={t(homeError ? 'landing.home.error' : 'workspace.reader.catalog.emptyTitle')}
      description={homeError ? undefined : t('workspace.reader.catalog.emptyDesc')}
      action={
        homeError ? (
          <button type='button' onClick={loadHome} className='pf-retry'>
            <RefreshCw className='w-3.5 h-3.5' aria-hidden='true' />
            {t('workspace.reader.catalog.retry')}
          </button>
        ) : undefined
      }
    />
  );

  // ─── Các tab ────────────────────────────────────────────────────────────

  const rankingAside = hasRanking && (
    <aside className='pf-home-panel pf-mini-ranking'>
      <div className='pf-home-panel-head'>
        <h2>
          <Trophy />
          {t('workspace.reader.catalog.tabRanking')}
        </h2>
        <button
          type='button'
          className='pf-home-link'
          onClick={() => navigate('/catalog?tab=ranking&rankPeriod=' + rankingPeriod)}
        >
          {t('workspace.reader.catalog.seeAll')} <ArrowRight size={15} />
        </button>
      </div>
      {periodSwitch}
      {leaderboard.isPending ? (
        <Skeleton className='h-20' />
      ) : leaderboard.isError ? (
        <button onClick={() => void leaderboard.refetch()}>
          {t('workspace.reader.catalog.retry')}
        </button>
      ) : !ranking.length ? (
        <p>{t('workspace.reader.catalog.rankingBoard.emptyTitle')}</p>
      ) : (
        <ol>
          {ranking.map((entry) => (
            <li key={entry.seriesId}>
              <button onClick={() => openDetail(entry.seriesId)}>
                <b>{String(entry.rank).padStart(2, '0')}</b>
                <SeriesCover
                  className='w-11 shrink-0'
                  title={entry.seriesTitle}
                  coverUrl={entry.seriesCoverUrl}
                />
                <span>
                  {entry.seriesTitle}
                  <small>
                    <Eye size={14} />
                    {numberFormat.format(entry.readCount)}
                  </small>
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </aside>
  );
  const withRanking = (content: React.ReactNode) => (
    <div className='pf-catalog-columns'>
      <div className='min-w-0'>{content}</div>
      {rankingAside}
    </div>
  );
  const chapterRows = latestUpdates
    .slice(0, HOME_ROW_SIZE)
    .flatMap((item) => (chapterInfo[item.id]?.recent ?? []).map((ch) => ({ item, ch })))
    .sort((a, b) => Date.parse(b.ch.publishedAt ?? '') - Date.parse(a.ch.publishedAt ?? ''));
  const latestSection = (
    <section className='pf-latest'>
      {homeList.length <= 2 && chapterRows.length > 0 ? (
        <div className='pf-release-list'>
          {chapterRows.map(({ item, ch }) => (
            <button
              key={ch.id}
              type='button'
              onClick={() => navigate(catalogReadPath(ch.id), { state: { catalogBackTo } })}
            >
              {ch.coverUrl ? (
                <SeriesCover title={item.title} coverUrl={ch.coverUrl} className='w-12 shrink-0' />
              ) : (
                <b>{String(ch.chapterNumber).padStart(2, '0')}</b>
              )}
              <span>
                <small>
                  {homeList.length > 1 && item.title + ' · '}
                  {t('workspace.reader.catalog.chapterBadge', { number: ch.chapterNumber })}
                </small>
                <strong>
                  {ch.title?.replace(/^(?:Chương|Chapter)\s+\d+\s*[:–-]\s*/i, '') || item.title}
                </strong>
              </span>
              {ch.publishedAt && (
                <time dateTime={ch.publishedAt}>{updatedAgo(ch.publishedAt)}</time>
              )}
              <ChevronRight size={18} />
            </button>
          ))}
        </div>
      ) : (
        coverGrid(latestUpdates.slice(0, hasRanking ? 4 : HOME_ROW_SIZE))
      )}
    </section>
  );
  const heroShown = tab === 'home' && !homeLoading && heroItems.length > 0;
  const resumeRow = heroShown && isSignedIn && resume && resumeSeries && (
    <div className='pf-resume'>
      <ContinueReadingRow
        progress={resume}
        series={resumeSeries}
        onContinue={(h) =>
          navigate(catalogReadPath(h.chapterId, { lang: h.language, page: h.lastPageNumber }), {
            state: { catalogBackTo },
          })
        }
      />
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
        {withRanking(latestSection)}
        {resumeRow}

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

        {studios.length > 1 && homeList.length > 2 && (
          <section className='pf-studios'>
            <h2>{t('workspace.reader.catalog.studiosHeading')}</h2>
            <p>{t('workspace.reader.catalog.studiosDesc')}</p>
            <Reveal>
              <div className='pf-studio-list'>
                {studios.slice(0, studioLimit).map(({ studioName, items: [newest] }) => (
                  <article key={studioName} className='pf-studio'>
                    <div className='pf-studio-head'>
                      <h3>{studioName || t('workspace.reader.catalog.unknownStudio')}</h3>
                      {studioName && (
                        <Link
                          className='pf-home-link'
                          to={'/catalog?tab=browse&q=' + encodeURIComponent(studioName)}
                          aria-label={t('workspace.reader.catalog.seeAll') + ' · ' + studioName}
                        >
                          {t('workspace.reader.catalog.seeAll')}
                          <ArrowRight size={15} aria-hidden='true' />
                        </Link>
                      )}
                    </div>
                    <Link
                      className='pf-studio-newest'
                      to={catalogSeriesPath(newest.id)}
                      state={{ catalogBackTo }}
                    >
                      <span className='pf-studio-art'>
                        <SeriesCover title={newest.title} coverUrl={newest.coverUrl} />
                      </span>
                      <span className='pf-studio-info'>
                        <strong>{newest.title}</strong>
                        <small>
                          {[
                            formatGenre(newest.genre, lang),
                            t('workspace.reader.catalog.publishedChaptersCount', {
                              count: newest.publishedChapterCount,
                            }),
                            updatedAgo(newest.latestPublishedAt),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                        {newest.synopsis && <span>{newest.synopsis}</span>}
                      </span>
                    </Link>
                  </article>
                ))}
              </div>
            </Reveal>
            {studios.length > studioLimit && (
              <Pressable
                className='pf-studio-more'
                onClick={() => setStudioLimit((limit) => limit + HOME_STUDIO_LIMIT)}
              >
                {t('workspace.reader.catalog.moreStudios')}
              </Pressable>
            )}
          </section>
        )}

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

  const browseTab = () => (
    <div className='space-y-4'>
      {withRanking(
        <div className='space-y-4'>
          {selectedSearch && !browseResult?.failed && !browseLoading && (
            <p className='text-xs text-studio-ink-muted'>
              {t('workspace.reader.catalog.searchResult', {
                count: browseTotal,
                query: selectedSearch,
              })}
            </p>
          )}
          {browseLoading && (
            <span role='status' className='sr-only'>
              {t('workspace.reader.catalog.loading')}
            </span>
          )}
          {browseResult?.failed ? (
            <p role='alert'>
              {t('landing.home.error')}{' '}
              <button
                className='pf-home-link'
                onClick={() => {
                  setBrowseResult(null);
                  setBrowseRetry((i) => i + 1);
                }}
              >
                {t('workspace.reader.catalog.retry')}
              </button>
            </p>
          ) : !browseResult ? (
            <div className={browseGridClass}>
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} className='aspect-[3/5] w-full rounded-none' />
              ))}
            </div>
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
                        className='pf-home-link'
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
                  <div className={browseGridClass}>
                    {browseResult.items.map((item) => seriesCard(item))}
                  </div>
                )}
              </div>
            </div>
          )}
          {browseTotalPages > 1 && (
            <Pagination
              page={selectedPage}
              totalPages={browseTotalPages}
              onPageChange={(next) => changeBrowsePage(next - selectedPage)}
              disabled={browseLoading}
              shown={browseResult?.items.length}
              total={browseResult?.total}
              unit={t('workspace.reader.catalog.seriesUnit')}
              className='pf-pagination border-t-0'
            />
          )}
          {!browseResult?.failed && suggestions.length >= SUGGEST_MIN && (
            <section
              className='pf-browse-results pt-2'
              aria-busy={browseLoading}
              inert={browseLoading}
            >
              <h2 className='mb-4'>{t('workspace.reader.catalog.youMayLike')}</h2>
              {coverGrid(suggestions)}
            </section>
          )}
        </div>,
      )}
    </div>
  );

  useEffect(() => {
    const prev = document.title;
    document.title = t('landing.home.catalog') + ' · PanelForge';
    return () => {
      document.title = prev;
    };
  }, [t]);

  // Tiêu đề và ô chọn thể loại đứng yên khi đổi thể loại, nên bàn phím không mất vị trí.
  const headShown = heroShown || tab === 'browse';
  const Heading = isHome ? 'h2' : 'h1';
  const catalogHead = (
    <div className='pf-catalog-head'>
      <Heading>
        {formatGenre(selectedGenre, lang) ||
          t(
            isHome
              ? 'workspace.reader.catalog.latestUpdates'
              : 'workspace.reader.catalog.tabBrowse',
          )}
      </Heading>
      {showBrowseResults && !browseLoading && !selectedSearch && !browseResult?.failed && (
        <p>{t('workspace.reader.catalog.seriesCount', { count: browseTotal })}</p>
      )}
      {genres.length > 1 && (
        <select
          className='pf-select pf-genre-select'
          aria-label={t('workspace.reader.catalog.exploreGenres')}
          value={selectedGenre}
          onChange={(event) => selectGenre(event.target.value)}
        >
          <option value=''>{t('landing.home.genres')}</option>
          {genres.map((name) => (
            <option key={name} value={name}>
              {formatGenre(name, lang)}
            </option>
          ))}
        </select>
      )}
      {isHome && (
        <Link className='pf-home-link' to='/catalog?tab=browse'>
          {t('workspace.reader.catalog.tabBrowse')}
          <ArrowRight size={15} />
        </Link>
      )}
      {isHome && !selectedGenre && (
        <button
          className='pf-home-link'
          type='button'
          onClick={() => navigate('/catalog?tab=updates')}
        >
          {t('workspace.reader.catalog.seeAll')}
          <ArrowRight size={15} />
        </button>
      )}
    </div>
  );

  return (
    <div className='pf-reader-catalog'>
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

      <main className='pf-reader-frame pf-reader-main'>
        {headShown && catalogHead}
        {tab === 'browse' && (
          <div className='pf-browse-filters'>
            <FilterTabs
              label={t('workspace.reader.catalog.statusFilterLabel')}
              items={BROWSE_STATUSES.map(({ id, label }) => ({ id, label: t(label) }))}
              value={browseStatus}
              onChange={selectStatus}
            />
            <FilterTabs
              label={t('workspace.reader.catalog.sortLabel')}
              items={BROWSE_SORTS.map(({ id, label }) => ({ id, label: t(label) }))}
              value={browseSort}
              onChange={selectSort}
            />
          </div>
        )}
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
          {showBrowseResults && browseTab()}
          {showBrowseResults && resumeRow}
        </div>
      </main>
    </div>
  );
};
