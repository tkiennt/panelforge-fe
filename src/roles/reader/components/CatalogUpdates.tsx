import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  CalendarDays,
  ChevronRight,
  Clock,
  LayoutGrid,
  List,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import { catalogService } from '@/services/catalog.service';
import {
  catalogRankingService,
  type RecentlyReleasedSeriesDto,
} from '@/services/catalogRanking.service';
import { SeriesCover } from '@/shared/components/SeriesCover';
import { EmptyState, Skeleton } from '@/shared/ui';
import { formatGenre } from '../genreLabel';
import { catalogReadPath, catalogSeriesPath } from '../readerPaths';
import { FilterTabs } from './FilterTabs';
import './catalog-updates.css';

const RELEASE_LIMIT = 50;
const PAGE_SIZE = 12;
const TIME_ZONE = 'Asia/Ho_Chi_Minh';
const DAY_MS = 86_400_000;
const PERIODS = ['all', 'today', '7d', '30d'] as const;
const QUERY_OPTIONS = { staleTime: 30_000, retry: false };
const dayKey = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: TIME_ZONE }).format;

type Copy = (key: string, params?: Record<string, string | number>) => string;
type SavedSeries = {
  onSave?: (id: string) => void;
  savedIds?: string[];
  savingId?: string | null;
};

function ReleaseCard({
  release,
  featured = false,
  synopsis,
  backTo,
  tr,
  lang,
  originAuthorLabel,
  number,
  formatTime,
  onSave,
  savedIds,
  savingId,
}: SavedSeries & {
  release: RecentlyReleasedSeriesDto;
  featured?: boolean;
  synopsis?: string | null;
  backTo: string;
  tr: Copy;
  lang: string;
  originAuthorLabel: (name: string) => string;
  number: (value: number) => string;
  formatTime: (date: Date) => string;
}) {
  const { latestChapter: chapter } = release;
  const cover = release.seriesCoverUrl ?? release.latestChapterCoverUrl;
  const seriesPath = catalogSeriesPath(release.seriesId);
  const state = { catalogBackTo: backTo };
  const chapterLabel = tr('chapter', { number: number(chapter.chapterNumber) });
  const Heading = featured ? 'h2' : 'h3';
  const saved = savedIds?.includes(release.seriesId) ?? false;
  const genres = release.genres.map((name) => formatGenre(name, lang)).filter(Boolean);

  return (
    <article className={featured ? 'pf-updates-feature' : 'pf-updates-card'}>
      <div className='pf-updates-art'>
        <Link
          className='pf-updates-cover group'
          to={seriesPath}
          state={state}
          aria-label={release.seriesTitle}
        >
          <SeriesCover title={release.seriesTitle} coverUrl={cover} priority={featured} />
        </Link>
      </div>
      <div className='pf-updates-card-content'>
        {featured && (
          <p className='pf-updates-tags'>
            {[tr('latest'), ...genres].map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
          </p>
        )}
        <Heading>
          <Link to={seriesPath} state={state}>
            {release.seriesTitle}
          </Link>
        </Heading>
        {release.originAuthorName?.trim() && (
          <p className='pf-updates-meta text-xs'>
            {originAuthorLabel(release.originAuthorName.trim())}
          </p>
        )}
        <p className='pf-updates-meta'>
          {[release.studioName, ...(featured ? [] : genres)].filter(Boolean).join(' · ')}
        </p>
        <p className='pf-updates-chapter'>
          <span>{chapterLabel}</span>
          {chapter.title && <span>{chapter.title}</span>}
        </p>
        {featured && synopsis && <p className='pf-updates-synopsis'>{synopsis}</p>}
      </div>
      <div className='pf-updates-actions'>
        {chapter.publishedAt && (
          <time className='pf-updates-time' dateTime={chapter.publishedAt}>
            <Clock size={14} aria-hidden='true' />
            {formatTime(new Date(chapter.publishedAt))}
          </time>
        )}
        <div className='pf-updates-action-row'>
          <Link
            className='pf-updates-read'
            to={catalogReadPath(chapter.chapterId)}
            state={state}
            aria-label={tr('readTitle', { chapter: chapterLabel, series: release.seriesTitle })}
          >
            {tr(featured ? 'readNow' : 'read')}
            <ArrowRight size={16} aria-hidden='true' />
          </Link>
          {onSave && (
            <button
              type='button'
              className='pf-updates-bookmark'
              aria-pressed={saved}
              aria-label={tr(saved ? 'removeBookmark' : 'bookmark', {
                series: release.seriesTitle,
              })}
              title={tr(saved ? 'removeBookmark' : 'bookmark', { series: release.seriesTitle })}
              disabled={Boolean(savingId)}
              onClick={() => onSave(release.seriesId)}
            >
              <Bookmark size={17} aria-hidden='true' fill={saved ? 'currentColor' : 'none'} />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

export function CatalogUpdates({ saveError, ...bookmarks }: SavedSeries & { saveError?: string }) {
  const { t, lang } = useTranslation();
  const tr: Copy = (key, values) => t('workspace.reader.catalog.updatesPage.' + key, values);
  const originAuthorLabel = (name: string) => t('navigation.seriesHeader.originAuthor', { name });
  const [params, setParams] = useSearchParams();
  const genre = params.get('updateGenre') ?? '';
  const period = PERIODS.find((item) => item === params.get('updatePeriod')) ?? 'all';
  const sort = params.get('updateSort') === 'oldest' ? 'oldest' : 'latest';
  const view = params.get('updateView') === 'grid' ? 'grid' : 'list';
  const otherView = view === 'list' ? 'grid' : 'list';
  const filterKey = JSON.stringify([genre, period, sort]);
  const [pagination, setPagination] = useState({ key: filterKey, visible: PAGE_SIZE });
  if (pagination.key !== filterKey) setPagination({ key: filterKey, visible: PAGE_SIZE });
  const visible = pagination.key === filterKey ? pagination.visible : PAGE_SIZE;
  const changeParam = (key: string, value: string, defaultValue = '') => {
    const next = new URLSearchParams(params);
    if (value === defaultValue) next.delete(key);
    else next.set(key, value);
    if (next.toString() !== params.toString()) setParams(next, { preventScrollReset: true });
  };
  const resetFilters = () => {
    const next = new URLSearchParams(params);
    next.delete('updateGenre');
    next.delete('updatePeriod');
    setParams(next, { preventScrollReset: true });
  };

  const backParams = new URLSearchParams({ tab: 'updates' });
  if (genre) backParams.set('updateGenre', genre);
  if (period !== 'all') backParams.set('updatePeriod', period);
  if (sort !== 'latest') backParams.set('updateSort', sort);
  if (view !== 'list') backParams.set('updateView', view);
  const backTo = '/catalog?' + backParams.toString();

  const number = new Intl.NumberFormat(lang).format;
  const dateOptions: Intl.DateTimeFormatOptions = { timeZone: TIME_ZONE };
  const date = new Intl.DateTimeFormat(lang, { ...dateOptions, dateStyle: 'full' }).format;
  const dayNumber = new Intl.DateTimeFormat(lang, { ...dateOptions, day: '2-digit' }).format;
  const monthYear = new Intl.DateTimeFormat(lang, {
    ...dateOptions,
    month: 'long',
    year: 'numeric',
  }).format;
  const weekday = new Intl.DateTimeFormat(lang, { ...dateOptions, weekday: 'long' }).format;
  const time = new Intl.DateTimeFormat(lang, {
    ...dateOptions,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format;
  const shortDate = new Intl.DateTimeFormat(lang, { ...dateOptions, dateStyle: 'medium' }).format;
  const hour = new Intl.DateTimeFormat(lang, { ...dateOptions, timeStyle: 'short' }).format;

  const releases = useQuery({
    ...QUERY_OPTIONS,
    queryKey: ['catalog', 'updates', genre],
    queryFn: ({ signal }) =>
      catalogRankingService.getRecentlyReleased({ limit: RELEASE_LIMIT, genre }, signal),
  });
  const genres = useQuery({
    ...QUERY_OPTIONS,
    queryKey: ['catalog', 'ranking-genres'],
    queryFn: ({ signal }) => catalogRankingService.getGenres(signal),
  });
  const now = releases.dataUpdatedAt;
  const today = dayKey(now);
  // The API orders latest chapters by publication time before applying its limit.
  const source = releases.data ?? [];
  const items = source.filter(({ latestChapter }) => {
    if (period === 'all') return true;
    if (!latestChapter.publishedAt) return false;
    const published = Date.parse(latestChapter.publishedAt);
    if (period === 'today') return dayKey(published) === today;
    return published >= now - (period === '7d' ? 7 : 30) * DAY_MS;
  });
  const featured = items.find((item) => item.latestChapter.publishedAt);
  const featuredId = featured?.seriesId;
  const featuredDetails = useQuery({
    ...QUERY_OPTIONS,
    queryKey: ['catalog', 'updates-feature-detail', featuredId],
    queryFn: () => (featuredId ? catalogService.getPublicSeriesDetail(featuredId) : null),
    enabled: Boolean(featuredId),
    select: (details) => details?.synopsis,
  });

  const timeline = items.filter((item) => item !== featured);
  if (sort === 'oldest') timeline.reverse();
  const counts = new Map<string, number>();
  for (const item of timeline) {
    const published = item.latestChapter.publishedAt;
    const key = published ? dayKey(Date.parse(published)) : 'unknown';
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const groups = new Map<
    string,
    { published: string | null; entries: RecentlyReleasedSeriesDto[] }
  >();
  for (const entry of timeline.slice(0, visible)) {
    const published = entry.latestChapter.publishedAt;
    const key = published ? dayKey(Date.parse(published)) : 'unknown';
    const group = groups.get(key);
    if (group) group.entries.push(entry);
    else groups.set(key, { published, entries: [entry] });
  }

  return (
    <div className='pf-updates' data-testid='catalog-updates'>
      <nav className='pf-updates-breadcrumb' aria-label={tr('breadcrumb')}>
        <Link to='/catalog'>{t('workspace.reader.layout.navCatalog')}</Link>
        <ChevronRight size={14} aria-hidden='true' />
        <span aria-current='page'>{tr('title')}</span>
      </nav>

      <header className='pf-updates-header'>
        <div>
          <p className='pf-updates-eyebrow'>{tr('eyebrow')}</p>
          <h1>{tr('title')}</h1>
          <p className='pf-updates-intro'>{tr('description')}</p>
          {releases.data && (
            <p className='pf-updates-scope' aria-live='polite'>
              {tr('listed', { count: number(items.length) })}
            </p>
          )}
        </div>
        <div className='pf-updates-decoration' aria-hidden='true'>
          <CalendarDays strokeWidth={1.3} />
        </div>
      </header>

      {featured && (
        <section className='pf-updates-spotlight' aria-label={tr('latest')}>
          <ReleaseCard
            release={featured}
            featured
            synopsis={featuredDetails.data}
            backTo={backTo}
            tr={tr}
            lang={lang}
            originAuthorLabel={originAuthorLabel}
            number={number}
            formatTime={time}
            {...bookmarks}
          />
        </section>
      )}
      {releases.isPending && (
        <div className='pf-updates-feature' aria-hidden='true'>
          <div className='pf-updates-art'>
            <Skeleton className='aspect-[3/4] w-full max-w-56 rounded-none' />
          </div>
          <div className='pf-updates-card-content'>
            <Skeleton className='h-7 w-3/4 max-w-96 rounded-md' />
            <Skeleton className='h-4 w-1/2 max-w-52 rounded-md' />
          </div>
        </div>
      )}

      <div className='pf-updates-toolbar' role='group' aria-label={tr('filters')}>
        <FilterTabs
          label={tr('period')}
          items={PERIODS.map((id) => ({ id, label: tr(id) }))}
          value={period}
          onChange={(id) => changeParam('updatePeriod', id, 'all')}
        />
        <label>
          <span className='sr-only'>{tr('genre')}</span>
          <select
            className='pf-select'
            value={genre}
            onChange={(event) => changeParam('updateGenre', event.target.value)}
          >
            <option value=''>{tr('allGenres')}</option>
            {genres.data?.map((option) => (
              <option key={option.id} value={option.id}>
                {formatGenre(option.name, lang)}
              </option>
            ))}
            {genre && !genres.data?.some((option) => option.id === genre) && (
              <option value={genre}>{formatGenre(genre, lang)}</option>
            )}
          </select>
        </label>
        <label>
          <span className='sr-only'>{tr('sort')}</span>
          <select
            className='pf-select'
            value={sort}
            onChange={(event) => changeParam('updateSort', event.target.value, 'latest')}
          >
            <option value='latest'>{tr('sortLatest')}</option>
            <option value='oldest'>{tr('sortOldest')}</option>
          </select>
        </label>
        <button
          type='button'
          className='pf-updates-view'
          aria-label={tr('view') + ': ' + tr(otherView)}
          title={tr(otherView)}
          onClick={() => changeParam('updateView', otherView, 'list')}
        >
          {otherView === 'grid' ? <LayoutGrid aria-hidden='true' /> : <List aria-hidden='true' />}
        </button>
        {genres.isError && !genres.data && (
          <button type='button' className='pf-updates-button' onClick={() => void genres.refetch()}>
            {tr('retryGenres')}
          </button>
        )}
      </div>

      {saveError && (
        <p className='pf-updates-scope' role='alert'>
          {saveError}
        </p>
      )}
      <section
        className='pf-updates-feed'
        aria-label={tr('releaseFeed')}
        aria-busy={releases.isPending}
      >
        {releases.isPending && (
          <div className='pf-updates-loading'>
            <span className='sr-only' role='status'>
              {tr('loading')}
            </span>
            {[0, 1, 2].map((item) => (
              <div key={item} className='pf-updates-card' aria-hidden='true'>
                <Skeleton className='aspect-[3/4] w-full rounded-lg' />
                <div className='space-y-2 pt-1'>
                  <Skeleton className='h-4 w-3/4 rounded-sm' />
                  <Skeleton className='h-3 w-1/2 rounded-sm' />
                </div>
              </div>
            ))}
          </div>
        )}
        {releases.isError && !releases.data && (
          <EmptyState
            icon={<CalendarDays />}
            title={tr('error')}
            description={tr('errorDetail')}
            action={
              <button
                type='button'
                className='pf-updates-button'
                onClick={() => void releases.refetch()}
              >
                {tr('retry')}
              </button>
            }
          />
        )}
        {releases.isSuccess && items.length === 0 && (
          <EmptyState
            icon={<BookOpen />}
            title={tr('empty')}
            description={tr(
              period !== 'all' ? 'emptyPeriod' : genre ? 'emptyGenre' : 'emptyDetail',
            )}
            action={
              genre || period !== 'all' ? (
                <button type='button' className='pf-updates-button' onClick={resetFilters}>
                  {tr('clear')}
                </button>
              ) : undefined
            }
          />
        )}
        <div className='pf-updates-timeline' data-view={view}>
          {Array.from(groups, ([key, group]) => {
            const stamp = group.published ? new Date(group.published) : null;
            return (
              <section className='pf-updates-day' id={'updates-day-' + key} key={key}>
                <div className='pf-updates-marker'>
                  <h2>
                    {stamp ? (
                      <time dateTime={key} aria-label={date(stamp)}>
                        <strong>{dayNumber(stamp)}</strong>
                        <span>{monthYear(stamp)}</span>
                        <span>{weekday(stamp)}</span>
                      </time>
                    ) : (
                      tr('dateUnknown')
                    )}
                  </h2>
                  <p>
                    {tr('dayCount', { count: number(counts.get(key) ?? group.entries.length) })}
                  </p>
                </div>
                <ul className='pf-updates-entries'>
                  {group.entries.map((release) => (
                    <li key={release.latestChapter.chapterId}>
                      <ReleaseCard
                        release={release}
                        backTo={backTo}
                        tr={tr}
                        lang={lang}
                        originAuthorLabel={originAuthorLabel}
                        number={number}
                        formatTime={view === 'grid' ? shortDate : hour}
                        {...bookmarks}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
        {visible < timeline.length && (
          <div className='pf-updates-pagination'>
            <button
              type='button'
              className='pf-updates-button'
              onClick={() => setPagination({ key: filterKey, visible: visible + PAGE_SIZE })}
            >
              {tr('more')}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
