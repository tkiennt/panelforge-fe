import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BookOpen,
  ChevronRight,
  Crown,
  Eye,
  Flame,
  Info,
  Minus,
  Tags,
  Trophy,
} from 'lucide-react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import { resolveCatalogImageUrl } from '@/services/catalog.service';
import {
  catalogRankingService,
  type RankingEntryDto,
  type RankingMovementDto,
} from '@/services/catalogRanking.service';
import { SeriesCover } from '@/shared/components/SeriesCover';
import { EmptyState, Skeleton } from '@/shared/ui';
import { catalogReadPath, catalogSeriesPath } from '../readerPaths';
import './ranking-board.css';

const PERIODS = ['day', 'week', 'month', 'all'] as const;
const TYPES = ['series', 'chapter'] as const;
const QUERY_OPTIONS = { staleTime: 30_000, retry: false };
const PAGE_SIZE = 20;

type Copy = (key: string, params?: Record<string, string | number>) => string;
type FormatNumber = (value: number) => string;

function Segments({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <fieldset className='pf-rank-field'>
      <legend>{label}</legend>
      <div className='pf-rank-segments'>
        {items.map((item) => (
          <button
            key={item.id}
            type='button'
            aria-pressed={value === item.id}
            onClick={() => onChange(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Movement({
  movement,
  tr,
  number,
}: {
  movement: RankingMovementDto;
  tr: Copy;
  number: FormatNumber;
}) {
  const { state, delta } = movement;
  if (state === 'UNAVAILABLE') return null;
  if (state === 'NEW')
    return (
      <span className='pf-rank-movement' data-state={state}>
        {tr('moveNew')}
      </span>
    );
  if (state === 'UNCHANGED') {
    return (
      <span className='pf-rank-movement' title={tr('moveSame')}>
        <Minus size={14} aria-hidden='true' />
        <span className='sr-only'>{tr('moveSame')}</span>
      </span>
    );
  }
  if (delta === null) return null;
  const Icon = state === 'UP' ? ArrowUp : ArrowDown;
  const count = number(Math.abs(delta));
  const title = tr(state === 'UP' ? 'moveUp' : 'moveDown', { count });
  return (
    <span className='pf-rank-movement' data-state={state} title={title}>
      <Icon size={14} aria-hidden='true' />
      <span aria-hidden='true'>{count}</span>
      <span className='sr-only'>{title}</span>
    </span>
  );
}

function entryChapter(entry: RankingEntryDto) {
  if (entry.entryType === 'series') return entry.latestChapter;
  if (entry.chapterNumber === null || !entry.chapterId) return null;
  return {
    chapterId: entry.chapterId,
    chapterNumber: entry.chapterNumber,
    title: entry.chapterTitle,
  };
}

function Entry({
  entry,
  featured,
  backTo,
  tr,
  originAuthorLabel,
  number,
  position,
}: {
  entry: RankingEntryDto;
  featured?: boolean;
  backTo: string;
  tr: Copy;
  originAuthorLabel: (name: string) => string;
  number: FormatNumber;
  position: FormatNumber;
}) {
  const chapter = entryChapter(entry);
  const cover = entry.seriesCoverUrl ?? entry.chapterCoverUrl;
  const seriesPath = catalogSeriesPath(entry.seriesId);
  const readPath = chapter ? catalogReadPath(chapter.chapterId) : seriesPath;
  const target = entry.entryType === 'chapter' ? readPath : seriesPath;
  const state = { catalogBackTo: backTo };
  const chapterName = chapter && tr('chapter', { number: number(chapter.chapterNumber) });
  const metric = (
    <span className='pf-rank-value'>
      <strong>{number(entry.metricValue)}</strong>
      <span>
        <Eye size={13} aria-hidden='true' />
        {tr('reads')}
      </span>
    </span>
  );
  const movement = <Movement movement={entry.movement} tr={tr} number={number} />;

  if (featured) {
    return (
      <li className='pf-rank-feature' data-place={entry.rank}>
        <div className='pf-rank-feature-art'>
          {cover && (
            <img
              className='pf-rank-backdrop'
              alt=''
              aria-hidden='true'
              src={resolveCatalogImageUrl(cover)}
            />
          )}
          <Link
            className='pf-rank-cover-link group'
            to={target}
            state={state}
            aria-label={[entry.seriesTitle, entry.entryType === 'chapter' && chapterName]
              .filter(Boolean)
              .join(' · ')}
          >
            <SeriesCover title={entry.seriesTitle} coverUrl={cover} priority={entry.rank === 1} />
          </Link>
          <span className='pf-rank-medal'>
            {entry.rank === 1 && <Crown size={19} aria-hidden='true' />}
            <span className='sr-only'>{tr('rank')}</span>
            {position(entry.rank)}
          </span>
        </div>
        <div className='pf-rank-feature-body'>
          <p className='pf-rank-feature-genres'>{entry.genres.join(' · ')}</p>
          <h3>
            <Link to={target} state={state}>
              {entry.seriesTitle}
            </Link>
          </h3>
          {entry.originAuthorName?.trim() && (
            <p className='pf-rank-secondary text-xs'>
              {originAuthorLabel(entry.originAuthorName.trim())}
            </p>
          )}
          {chapterName && <p className='pf-rank-secondary'>{chapterName}</p>}
          <div className='pf-rank-feature-footer'>
            <div className='pf-rank-feature-score'>
              {metric}
              {movement}
            </div>
            <Link className='pf-rank-read' to={readPath} state={state}>
              {tr(chapter ? 'read' : 'viewSeries')} <ArrowRight size={16} aria-hidden='true' />
            </Link>
          </div>
        </div>
      </li>
    );
  }

  return (
    <li>
      <Link className='pf-rank-row group' to={target} state={state}>
        <span className='pf-rank-position'>
          <strong>
            <span className='sr-only'>{tr('rank')}</span>
            {position(entry.rank)}
          </strong>
          {movement}
        </span>
        <SeriesCover
          title={entry.seriesTitle}
          coverUrl={entry.chapterCoverUrl ?? cover}
          className='pf-rank-row-cover'
        />
        <div className='pf-rank-row-content'>
          <h3>{entry.seriesTitle}</h3>
          {entry.originAuthorName?.trim() && (
            <p className='pf-rank-secondary text-xs'>
              {originAuthorLabel(entry.originAuthorName.trim())}
            </p>
          )}
          <p className='pf-rank-secondary'>
            {[chapterName, entry.entryType === 'chapter' ? chapter?.title : null, entry.studioName]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <p className='pf-rank-row-tags'>
            {entry.genres.map((genre) => (
              <span key={genre}>{genre}</span>
            ))}
            <span>{tr(entry.publicationStatus === 'COMPLETED' ? 'completed' : 'ongoing')}</span>
          </p>
        </div>
        {metric}
        <ChevronRight className='pf-rank-row-arrow' size={18} aria-hidden='true' />
      </Link>
    </li>
  );
}

function SidebarPanel({
  title,
  icon,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className='pf-rank-side-panel'>
      <h2>
        {icon}
        {title}
      </h2>
      {children}
    </section>
  );
}

function SideSkeleton() {
  return (
    <div className='pf-rank-side-skeleton' aria-hidden='true'>
      {[0, 1, 2].map((index) => (
        <Skeleton key={index} className='h-12 w-full rounded-lg' />
      ))}
    </div>
  );
}

export function RankingBoard() {
  const { t, lang } = useTranslation();
  const tr: Copy = (key, params) => t('workspace.reader.catalog.rankingBoard.' + key, params);
  const originAuthorLabel = (name: string) => t('navigation.seriesHeader.originAuthor', { name });
  const number = new Intl.NumberFormat(lang).format;
  const position = new Intl.NumberFormat(lang, { minimumIntegerDigits: 2, useGrouping: false })
    .format;
  const percent = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 1 })
    .format;
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const type = TYPES.find((value) => value === params.get('rankType')) ?? 'series';
  const period = PERIODS.find((value) => value === params.get('rankPeriod')) ?? 'week';
  const genre = params.get('rankGenre') ?? '';
  const backParams = new URLSearchParams({ tab: 'ranking' });
  if (type !== 'series') backParams.set('rankType', type);
  if (period !== 'week') backParams.set('rankPeriod', period);
  if (genre) backParams.set('rankGenre', genre);
  const backTo = '/catalog?' + backParams.toString();
  const state = { catalogBackTo: backTo };
  const changeFilter = (key: string, value: string, defaultValue = '') => {
    const next = new URLSearchParams(params);
    if (value === defaultValue) next.delete(key);
    else next.set(key, value);
    if (next.toString() !== params.toString()) setParams(next, { preventScrollReset: true });
  };
  const resetFilters = () => {
    const next = new URLSearchParams(params);
    for (const key of ['rankType', 'rankPeriod', 'rankGenre']) next.delete(key);
    setParams(next, { preventScrollReset: true });
  };

  const rankings = useInfiniteQuery({
    ...QUERY_OPTIONS,
    queryKey: ['catalog', 'rankings', type, period, genre, location.key],
    queryFn: ({ pageParam, signal }) =>
      catalogRankingService.getRankings(
        { rankingType: type, period, genre, pageIndex: pageParam, pageSize: PAGE_SIZE },
        signal,
      ),
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.pageIndex < lastPage.totalPages ? lastPage.pageIndex + 1 : undefined,
  });
  const overview = useQuery({
    ...QUERY_OPTIONS,
    queryKey: ['catalog', 'ranking-overview', period, genre],
    queryFn: ({ signal }) => catalogRankingService.getOverview({ period, genre }, signal),
  });
  const trending = useQuery({
    ...QUERY_OPTIONS,
    queryKey: ['catalog', 'ranking-trending', genre],
    queryFn: ({ signal }) => catalogRankingService.getTrending({ limit: 5, genre }, signal),
  });
  const recent = useQuery({
    ...QUERY_OPTIONS,
    queryKey: ['catalog', 'ranking-recent', genre],
    queryFn: ({ signal }) => catalogRankingService.getRecentlyReleased({ limit: 5, genre }, signal),
  });
  const genres = useQuery({
    ...QUERY_OPTIONS,
    queryKey: ['catalog', 'ranking-genres'],
    queryFn: ({ signal }) => catalogRankingService.getGenres(signal),
  });

  const pages = rankings.data?.pages ?? [];
  const firstPage = pages[0];
  const podium = firstPage?.items.slice(0, 3) ?? [];
  const entries = Array.from(
    new Map(
      pages
        .flatMap((page) => page.items)
        .map((entry) => [entry.chapterId ?? entry.seriesId, entry] as const),
    ).values(),
  );

  const dateOptions: Intl.DateTimeFormatOptions = {
    dateStyle: 'medium',
    timeZone: firstPage?.timeZone ?? 'Asia/Ho_Chi_Minh',
  };
  const date = new Intl.DateTimeFormat(lang, dateOptions).format;
  const timestamp = new Intl.DateTimeFormat(lang, { ...dateOptions, timeStyle: 'short' }).format;
  const stats = overview.data;
  const rising = type === 'series' ? stats?.seriesMovingUpCount : stats?.chapterMovingUpCount;
  const rankedLabel = tr(type === 'series' ? 'rankedSeries' : 'rankedChapters');
  const retry = (onClick: () => void) => (
    <button type='button' className='pf-rank-button' onClick={onClick}>
      {tr('retry')}
    </button>
  );
  const sideError = (onClick: () => void) => (
    <div className='pf-rank-note'>
      <p role='alert'>{tr('sideError')}</p>
      {retry(onClick)}
    </div>
  );
  const filtered = Boolean(genre || period !== 'week' || type !== 'series');
  const displayPeriod = tr(period);

  return (
    <div className='pf-rank' data-testid='ranking-board'>
      <nav className='pf-rank-breadcrumb' aria-label={tr('breadcrumb')}>
        <Link to='/catalog'>{t('workspace.reader.layout.navCatalog')}</Link>
        <ChevronRight size={14} aria-hidden='true' />
        <span aria-current='page'>{t('workspace.reader.catalog.tabRanking')}</span>
      </nav>

      <header className='pf-rank-header'>
        <div>
          <p className='pf-rank-eyebrow'>PanelForge Leaderboard</p>
          <h1>{tr('title')}</h1>
          <p className='pf-rank-intro'>{tr('description')}</p>
          <p className='pf-rank-secondary'>{tr('support')}</p>
        </div>
        <div className='pf-rank-trophy' aria-hidden='true'>
          <Trophy strokeWidth={1.15} />
        </div>
      </header>

      <div className='pf-rank-toolbar'>
        <Segments
          label={tr('typeLabel')}
          items={TYPES.map((id) => ({ id, label: tr(id === 'chapter' ? 'chapterType' : id) }))}
          value={type}
          onChange={(id) => changeFilter('rankType', id, 'series')}
        />
        <Segments
          label={tr('periodLabel')}
          items={PERIODS.map((id) => ({ id, label: tr(id) }))}
          value={period}
          onChange={(id) => changeFilter('rankPeriod', id, 'week')}
        />
        <label className='pf-rank-field'>
          <span>{tr('genreLabel')}</span>
          <select value={genre} onChange={(event) => changeFilter('rankGenre', event.target.value)}>
            <option value=''>{tr('allGenres')}</option>
            {genres.data?.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
            {genre && !genres.data?.some((item) => item.id === genre) && (
              <option value={genre}>{genre}</option>
            )}
          </select>
        </label>
        <div className='pf-rank-field pf-rank-metric'>
          <span>{tr('metricLabel')}</span>
          <span>
            <Eye size={17} aria-hidden='true' />
            {tr('mostRead')}
          </span>
        </div>
      </div>

      {rankings.isPending && (
        <div className='pf-rank-podium' aria-hidden='true'>
          {[1, 2, 3].map((index) => (
            <Skeleton key={index} className='pf-rank-podium-skeleton w-full' />
          ))}
        </div>
      )}
      {podium.length > 0 && (
        <section aria-labelledby='ranking-podium-title'>
          <h2 id='ranking-podium-title' className='pf-rank-section-title'>
            {tr('featured')}
          </h2>
          <ol className='pf-rank-podium' data-count={podium.length}>
            {podium.map((entry) => (
              <Entry
                key={entry.chapterId ?? entry.seriesId}
                entry={entry}
                featured
                backTo={backTo}
                tr={tr}
                originAuthorLabel={originAuthorLabel}
                number={number}
                position={position}
              />
            ))}
          </ol>
        </section>
      )}

      {overview.isPending && (
        <div className='pf-rank-overview pf-rank-overview-skeleton' aria-hidden='true'>
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className='h-14 w-full rounded-lg' />
          ))}
        </div>
      )}
      {stats && (
        <section className='pf-rank-overview' aria-label={tr('overview')}>
          <p>
            {stats.isPlatformWide
              ? tr('platformScope')
              : tr('genreScope', { genre: stats.genre ?? genre })}
          </p>
          <dl>
            <div>
              <dt>{tr('totalReads')}</dt>
              <dd>{number(stats.totalReads)}</dd>
            </div>
            <div>
              <dt>{rankedLabel}</dt>
              <dd>
                {number(type === 'series' ? stats.rankedSeriesCount : stats.rankedChapterCount)}
              </dd>
            </div>
            {rising != null && (
              <div>
                <dt>{tr('rising')}</dt>
                <dd>{number(rising)}</dd>
              </div>
            )}
          </dl>
        </section>
      )}
      {overview.isError && !stats && !rankings.isError && sideError(() => void overview.refetch())}

      <div className='pf-rank-columns'>
        <div className='pf-rank-main'>
          <section aria-labelledby='ranking-detail-title' aria-busy={rankings.isPending}>
            <div className='pf-rank-detail-heading'>
              <h2 id='ranking-detail-title' className='pf-rank-section-title'>
                {tr('detailed')}
              </h2>
              {firstPage && (
                <p className='pf-rank-secondary'>
                  {tr('updated', { date: timestamp(new Date(firstPage.generatedAt)) })}
                </p>
              )}
            </div>
            {rankings.isPending && (
              <div className='pf-rank-list pf-rank-list-skeleton'>
                <span role='status' className='sr-only'>
                  {tr('loading')}
                </span>
                {[0, 1, 2, 3].map((index) => (
                  <div key={index} aria-hidden='true'>
                    <Skeleton className='h-16 w-12 rounded-md' />
                    <Skeleton className='h-4 w-1/2 rounded-sm' />
                    <Skeleton className='ml-auto h-4 w-12 rounded-sm' />
                  </div>
                ))}
              </div>
            )}
            {!firstPage && rankings.isError && (
              <EmptyState
                icon={<Trophy />}
                title={tr('error')}
                description={tr('errorDetail')}
                action={retry(() => void rankings.refetch())}
              />
            )}
            {firstPage && firstPage.totalCount === 0 && (
              <EmptyState
                icon={<Trophy />}
                title={tr('emptyTitle')}
                description={tr(genre ? 'emptyGenre' : 'emptyPeriod')}
                action={
                  filtered ? (
                    <button className='pf-rank-button' type='button' onClick={resetFilters}>
                      {tr('reset')}
                    </button>
                  ) : undefined
                }
              />
            )}
            {entries.length > 0 && (
              <>
                <ol className='pf-rank-list'>
                  {entries.map((entry) => (
                    <Entry
                      key={entry.chapterId ?? entry.seriesId}
                      entry={entry}
                      backTo={backTo}
                      tr={tr}
                      originAuthorLabel={originAuthorLabel}
                      number={number}
                      position={position}
                    />
                  ))}
                </ol>
                <div className='pf-rank-list-footer'>
                  <p aria-live='polite'>
                    {tr('showing', {
                      shown: number(entries.length),
                      total: number(firstPage?.totalCount ?? entries.length),
                    })}
                  </p>
                  {rankings.isFetchNextPageError && <p role='alert'>{tr('loadMoreError')}</p>}
                  {rankings.hasNextPage && (
                    <button
                      className='pf-rank-button'
                      type='button'
                      disabled={rankings.isFetching}
                      onClick={() => void rankings.fetchNextPage({ cancelRefetch: false })}
                    >
                      {tr(
                        rankings.isFetchingNextPage
                          ? 'loading'
                          : rankings.isFetchNextPageError
                            ? 'retry'
                            : 'loadMore',
                      )}
                    </button>
                  )}
                </div>
              </>
            )}
          </section>

          <section className='pf-rank-method'>
            <Info aria-hidden='true' size={20} />
            <div>
              <h2>{tr('methodTitle')}</h2>
              <p>{tr('method')}</p>
              <p>{tr('periodNote', { period: displayPeriod })}</p>
              <p>
                {tr(
                  period === 'all'
                    ? 'movementAll'
                    : firstPage?.movementUnavailableReason === 'INSUFFICIENT_HISTORY'
                      ? 'movementHistory'
                      : 'movementNote',
                )}
              </p>
            </div>
          </section>
        </div>

        <aside className='pf-rank-side' aria-label={tr('discover')}>
          <SidebarPanel title={tr('trending')} icon={<Flame aria-hidden='true' />}>
            <p className='pf-rank-secondary'>{tr('trendingWindow')}</p>
            {trending.isPending && <SideSkeleton />}
            {trending.isError && !trending.data && sideError(() => void trending.refetch())}
            {trending.data &&
              (trending.data.items.length ? (
                <ol className='pf-rank-side-list'>
                  {trending.data.items.map((item) => (
                    <li key={item.seriesId}>
                      <Link
                        to={catalogSeriesPath(item.seriesId)}
                        state={state}
                        className='pf-rank-side-row group'
                      >
                        <span className='pf-rank-side-position'>{position(item.rank)}</span>
                        <SeriesCover
                          title={item.seriesTitle}
                          coverUrl={item.seriesCoverUrl}
                          className='pf-rank-side-cover'
                        />
                        <span className='pf-rank-side-copy'>
                          <strong>{item.seriesTitle}</strong>
                          {item.originAuthorName?.trim() && (
                            <span className='pf-rank-secondary text-xs'>
                              {originAuthorLabel(item.originAuthorName.trim())}
                            </span>
                          )}
                          <span className='pf-rank-secondary'>{item.genres.join(' · ')}</span>
                        </span>
                        <span
                          className='pf-rank-movement'
                          data-state='UP'
                          title={tr('growth', { count: number(item.growth) })}
                        >
                          <ArrowUp size={14} aria-hidden='true' />
                          {item.growthPercent === null
                            ? number(item.growth)
                            : percent(item.growthPercent / 100)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className='pf-rank-note'>
                  {tr(trending.data.available ? 'trendingEmpty' : 'trendingUnavailable')}
                </p>
              ))}
          </SidebarPanel>

          <SidebarPanel title={tr('recent')} icon={<BookOpen aria-hidden='true' />}>
            {recent.isPending && <SideSkeleton />}
            {recent.isError && !recent.data && sideError(() => void recent.refetch())}
            {recent.data &&
              (recent.data.length ? (
                <ul className='pf-rank-side-list'>
                  {recent.data.map((item) => (
                    <li key={item.seriesId}>
                      <Link
                        to={catalogReadPath(item.latestChapter.chapterId)}
                        state={state}
                        className='pf-rank-side-row group'
                      >
                        <SeriesCover
                          title={item.seriesTitle}
                          coverUrl={item.latestChapterCoverUrl ?? item.seriesCoverUrl}
                          className='pf-rank-side-cover'
                        />
                        <span className='pf-rank-side-copy'>
                          <strong>{item.seriesTitle}</strong>
                          {item.originAuthorName?.trim() && (
                            <span className='pf-rank-secondary text-xs'>
                              {originAuthorLabel(item.originAuthorName.trim())}
                            </span>
                          )}
                          <span className='pf-rank-secondary'>
                            {tr('chapter', { number: number(item.latestChapter.chapterNumber) })}
                            {item.latestChapter.publishedAt && (
                              <>
                                {' '}
                                ·{' '}
                                <time dateTime={item.latestChapter.publishedAt}>
                                  {date(new Date(item.latestChapter.publishedAt))}
                                </time>
                              </>
                            )}
                          </span>
                        </span>
                        <ChevronRight size={16} aria-hidden='true' />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className='pf-rank-note'>{tr('recentEmpty')}</p>
              ))}
          </SidebarPanel>

          <SidebarPanel title={tr('explore')} icon={<Tags aria-hidden='true' />}>
            {genres.isPending && <SideSkeleton />}
            {genres.isError && !genres.data && sideError(() => void genres.refetch())}
            {genres.data?.length === 0 && <p className='pf-rank-note'>{tr('genresEmpty')}</p>}
            {Boolean(genres.data?.length || genre) && (
              <div className='pf-rank-tags'>
                {genre && (
                  <button type='button' onClick={() => changeFilter('rankGenre', '')}>
                    {tr('clearGenre')}
                  </button>
                )}
                {genres.data?.map((item) => (
                  <button
                    key={item.id}
                    type='button'
                    aria-pressed={genre === item.id}
                    onClick={() => changeFilter('rankGenre', genre === item.id ? '' : item.id)}
                  >
                    {item.name}
                  </button>
                ))}
              </div>
            )}
          </SidebarPanel>
        </aside>
      </div>
    </div>
  );
}
