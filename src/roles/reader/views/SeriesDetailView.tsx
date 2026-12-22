import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { Spinner } from '@/shared/ui/Spinner';
import {
  ArrowDownUp,
  ArrowLeft,
  BellPlus,
  BellRing,
  BookOpen,
  Bookmark,
  BookmarkCheck,
  Eye,
  Globe,
  Lock,
  Play,
  RefreshCw,
  Search,
  Star,
  Unlock,
} from 'lucide-react';
import {
  catalogService,
  resolveCatalogImageUrl,
  type PublicChapterDto,
  type PublicSeriesDetailDto,
} from '@/services/catalog.service';
import {
  readerLibraryService,
  type LibraryList,
  type ReaderLibraryDto,
} from '@/services/readerLibrary.service';
import { formatContentLanguageName } from '@/shared/lib/multilingual';
import { SeriesCover } from '@/shared/components/SeriesCover';
import { Badge, EmptyState, Pagination, Skeleton, useClientPagination } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';
import { useReaderContext } from '../layout/readerContext';
import { catalogBackPath, catalogReadPath } from '../readerPaths';
import { readReaderLanguage, saveReaderLanguage } from '../readerLanguage';
import '../components/catalog-banner.css';

type ChapterOrder = 'newest' | 'oldest';

/** Trang chi tiết bộ truyện của độc giả (`/catalog/series/:seriesId`). */
export const SeriesDetailView: React.FC = () => {
  const { seriesId = '' } = useParams<{ seriesId: string }>();
  const { state: locationState } = useLocation();
  const catalogBackTo = catalogBackPath(locationState);
  const [searchParams, setSearchParams] = useSearchParams();
  const { t, lang } = useTranslation();
  const { isSignedIn } = useReaderContext();

  const [series, setSeries] = useState<PublicSeriesDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const contentLang = searchParams.get('lang')?.trim().toLowerCase() || readReaderLanguage();
  const [library, setLibrary] = useState<ReaderLibraryDto | null>(null);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [order, setOrder] = useState<ChapterOrder>('newest');
  const [query, setQuery] = useState('');
  const [synopsisOpen, setSynopsisOpen] = useState(false);

  const numberFormat = useMemo(() => new Intl.NumberFormat(lang), [lang]);
  const priceFormat = useMemo(
    () =>
      new Intl.NumberFormat(lang, { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }),
    [lang],
  );
  const dateFormat = useMemo(() => new Intl.DateTimeFormat(lang, { dateStyle: 'medium' }), [lang]);

  const tRef = useRef(t);
  tRef.current = t;
  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    if (!seriesId) return;
    const seq = ++loadSeq.current;
    setLoading(true);
    setError(null);
    try {
      const detail = await catalogService.getPublicSeriesDetail(seriesId, contentLang);
      if (seq === loadSeq.current) setSeries(detail);
    } catch (err: any) {
      if (seq === loadSeq.current)
        setError(err?.message || tRef.current('workspace.reader.catalog.detailLoadError'));
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [seriesId, contentLang]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [seriesId]);

  useEffect(() => {
    if (!series?.title) return;
    const previousTitle = document.title;
    document.title = `${series.title} · PanelForge`;
    return () => {
      document.title = previousTitle;
    };
  }, [series?.title]);

  useEffect(() => {
    if (!isSignedIn) return;
    let active = true;
    readerLibraryService
      .get()
      .then((data) => active && setLibrary(data))
      .catch((err: Error) => active && setLibraryError(err.message));
    return () => {
      active = false;
    };
  }, [isSignedIn]);

  const toggleLibrary = async (list: LibraryList, add: boolean) => {
    setLibraryError(null);
    try {
      await readerLibraryService.set(list, seriesId, add);
      setLibrary(await readerLibraryService.get());
    } catch (err) {
      setLibraryError((err as Error).message);
    }
  };

  const selectLanguage = (code: string) => {
    saveReaderLanguage(code);
    setSearchParams(
      (previous) => {
        const params = new URLSearchParams(previous);
        params.set('lang', code);
        return params;
      },
      { replace: true, state: locationState },
    );
  };

  const currentLanguage = series?.language || contentLang;
  const publishedLanguages = useMemo(() => {
    const codes = new Set<string>();
    series?.chapters.forEach((c) => c.languages?.forEach((l) => codes.add(l.language)));
    return [...codes];
  }, [series]);

  const chaptersAsc = useMemo(
    () => [...(series?.chapters ?? [])].sort((a, b) => a.chapterNumber - b.chapterNumber),
    [series],
  );
  const firstChapter = chaptersAsc[0];
  const latestChapter = chaptersAsc[chaptersAsc.length - 1];

  const progress = useMemo(() => {
    const entries = (library?.history ?? []).filter((h) => h.seriesId === seriesId);
    if (entries.length === 0) return null;
    const latest = entries.sort((a, b) => Date.parse(b.readAt) - Date.parse(a.readAt))[0];
    return chaptersAsc.some((c) => c.id === latest.chapterId) ? latest : null;
  }, [library, seriesId, chaptersAsc]);

  const visibleChapters = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = order === 'oldest' ? chaptersAsc : [...chaptersAsc].reverse();
    if (!q) return list;
    return list.filter(
      (c) => String(c.chapterNumber).includes(q) || (c.title ?? '').toLowerCase().includes(q),
    );
  }, [chaptersAsc, order, query]);
  const chapterPage = useClientPagination(visibleChapters, 20, `${order}|${query}`);

  const readPath = (chapterId: string, page?: number) =>
    catalogReadPath(chapterId, { lang: currentLanguage, page });

  const following = !!library?.following.some((f) => f.seriesId === seriesId);
  const readLater = !!library?.readLater.includes(seriesId);

  const latestPublishedAt = useMemo(
    () =>
      chaptersAsc
        .map((c) => c.publishedAt)
        .filter((d): d is string => !!d)
        .sort()
        .pop(),
    [chaptersAsc],
  );

  const accessBadge = (chap: PublicChapterDto) => {
    if (chap.isFree !== false) {
      return (
        <Badge tone='success' size='sm'>
          {t('workspace.reader.catalog.free')}
        </Badge>
      );
    }
    if (chap.isUnlocked) {
      return (
        <Badge tone='success' size='sm' icon={<Unlock aria-hidden='true' />}>
          {t('workspace.reader.catalog.unlocked')}
        </Badge>
      );
    }
    return (
      <Badge tone='warning' size='sm' icon={<Lock aria-hidden='true' />}>
        {priceFormat.format(chap.priceVnd ?? 0)}
      </Badge>
    );
  };

  const directionLabel = (s: Pick<PublicSeriesDetailDto, 'readingDirection' | 'readerLayout'>) =>
    s.readerLayout === 'VerticalScroll'
      ? t('workspace.reader.seriesPage.directionVertical')
      : s.readingDirection === 'RightToLeft'
        ? t('workspace.reader.seriesPage.directionRtl')
        : t('workspace.reader.seriesPage.directionLtr');

  const backLink = (
    <Link
      to={catalogBackTo}
      replace
      className='inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-semibold text-white/80 hover:bg-white/10 hover:text-white'
    >
      <ArrowLeft className='w-4 h-4' aria-hidden='true' />
      {t('workspace.reader.seriesPage.back')}
    </Link>
  );

  // ─── Trạng thái tải / lỗi ───────────────────────────────────────────────
  if (!series) {
    return (
      <main className='w-full flex-1'>
        <div className='bg-stone-900'>
          <div className='mx-auto max-w-6xl px-4 py-6 sm:px-6'>
            {backLink}
            {loading ? (
              <div className='mt-6 flex flex-col gap-6 sm:flex-row'>
                <Skeleton className='aspect-[3/4] w-40 rounded-xl sm:w-52' />
                <div className='flex-1 space-y-3'>
                  <Skeleton height={32} className='w-2/3' />
                  <Skeleton height={14} className='w-1/3' />
                  <Skeleton height={60} className='w-full' />
                </div>
              </div>
            ) : (
              <div className='py-12'>
                <EmptyState
                  icon={<BookOpen />}
                  title={t('workspace.reader.seriesPage.notFoundTitle')}
                  description={error || t('workspace.reader.catalog.detailLoadError')}
                  action={
                    <button
                      type='button'
                      onClick={() => void load()}
                      className='btn-cta-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold'
                    >
                      <RefreshCw className='w-3.5 h-3.5' aria-hidden='true' />
                      {t('workspace.reader.catalog.retry')}
                    </button>
                  }
                />
              </div>
            )}
          </div>
        </div>
      </main>
    );
  }

  const synopsis = series.synopsis || '';
  const longSynopsis = synopsis.length > 280;

  return (
    <main className='w-full flex-1'>
      {/* Banner toàn chiều ngang dùng chung ngôn ngữ hiển thị với CatalogHero */}
      <section className='pf-banner-stage'>
        {series.coverUrl && (
          <img
            src={resolveCatalogImageUrl(series.coverUrl)}
            alt=''
            aria-hidden='true'
            className='pf-banner-backdrop'
          />
        )}
        <div className='pf-banner-scrim' aria-hidden='true' />
        <div className='mx-auto max-w-6xl px-4 pb-8 pt-4 sm:px-6 sm:pb-10'>
          {backLink}
          <div className='mt-4 flex flex-col gap-6 sm:flex-row sm:items-end'>
            <SeriesCover
              title={series.title}
              coverUrl={series.coverUrl}
              priority
              className='w-40 shrink-0 self-start shadow-2xl ring-1 ring-white/10 sm:w-52'
            />
            <div className='min-w-0 flex-1 space-y-3'>
              <div className='flex flex-wrap items-center gap-2 text-xs'>
                <Badge tone={series.isCompleted ? 'success' : 'info'} size='sm'>
                  {series.isCompleted
                    ? t('workspace.reader.catalog.statusCompleted')
                    : t('workspace.reader.catalog.statusOngoing')}
                </Badge>
                <span className='text-white/80'>
                  {[series.genre, directionLabel(series)].filter(Boolean).join(' · ')}
                </span>
              </div>
              <h1 className='font-serif text-3xl font-bold leading-tight sm:text-4xl'>
                {series.title}
              </h1>
              <p className='text-sm text-white/70'>
                {series.studioName}
                {series.originAuthorName && (
                  <span data-testid='catalog-origin-author'>
                    {' · '}
                    {t('navigation.seriesHeader.originAuthor', { name: series.originAuthorName })}
                  </span>
                )}
              </p>
              <div className='flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/70'>
                <span className='inline-flex items-center gap-1'>
                  <BookOpen className='w-3.5 h-3.5' aria-hidden='true' />
                  {t('workspace.reader.catalog.publishedChaptersCount', {
                    count: series.chapters.length,
                  })}
                </span>
                {(series.viewCount ?? 0) > 0 && (
                  <span className='inline-flex items-center gap-1'>
                    <Eye className='w-3.5 h-3.5' aria-hidden='true' />
                    {t('workspace.reader.catalog.viewsCount', {
                      count: numberFormat.format(series.viewCount ?? 0),
                    })}
                  </span>
                )}
                {(series.ratingCount ?? 0) > 0 && (
                  <span className='inline-flex items-center gap-1'>
                    <Star className='w-3.5 h-3.5 text-amber-400' aria-hidden='true' />
                    {t('workspace.reader.catalog.ratingSummary', {
                      average: (series.ratingAverage ?? 0).toFixed(1),
                      count: numberFormat.format(series.ratingCount ?? 0),
                    })}
                  </span>
                )}
              </div>

              {firstChapter && (
                <div className='flex flex-wrap gap-2 pt-2'>
                  {progress ? (
                    <Link
                      to={readPath(progress.chapterId, progress.lastPageNumber)}
                      state={{ catalogBackTo }}
                      className='btn-cta-primary inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-sm font-semibold'
                    >
                      <Play className='w-4 h-4' aria-hidden='true' />
                      {t('workspace.reader.seriesPage.continueReading', {
                        chapter: progress.chapterNumber,
                        page: progress.lastPageNumber,
                      })}
                    </Link>
                  ) : (
                    <Link
                      to={readPath(firstChapter.id)}
                      state={{ catalogBackTo }}
                      className='btn-cta-primary inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-sm font-semibold'
                    >
                      <Play className='w-4 h-4' aria-hidden='true' />
                      {t('workspace.reader.catalog.readFirst')}
                    </Link>
                  )}
                  {latestChapter &&
                    latestChapter.id !== (progress?.chapterId ?? firstChapter.id) && (
                      <Link
                        to={readPath(latestChapter.id)}
                        state={{ catalogBackTo }}
                        className='inline-flex items-center rounded-full border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/20'
                      >
                        {t('workspace.reader.catalog.readLatest', {
                          number: latestChapter.chapterNumber,
                        })}
                      </Link>
                    )}
                  {isSignedIn && library && (
                    <>
                      <button
                        type='button'
                        aria-pressed={following}
                        onClick={() => void toggleLibrary('following', !following)}
                        className='inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/20'
                      >
                        {following ? (
                          <BellRing className='w-4 h-4 text-orange-300' aria-hidden='true' />
                        ) : (
                          <BellPlus className='w-4 h-4' aria-hidden='true' />
                        )}
                        {following
                          ? t('workspace.reader.catalog.following')
                          : t('workspace.reader.catalog.follow')}
                      </button>
                      <button
                        type='button'
                        aria-pressed={readLater}
                        onClick={() => void toggleLibrary('read-later', !readLater)}
                        className='inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/20'
                      >
                        {readLater ? (
                          <BookmarkCheck className='w-4 h-4 text-orange-300' aria-hidden='true' />
                        ) : (
                          <Bookmark className='w-4 h-4' aria-hidden='true' />
                        )}
                        {readLater
                          ? t('workspace.reader.catalog.inReadLater')
                          : t('workspace.reader.catalog.readLater')}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className='mx-auto grid max-w-6xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_18rem]'>
        <div className='min-w-0 space-y-6'>
          {synopsis && (
            <section aria-labelledby='series-synopsis-title' className='space-y-2'>
              <h2
                id='series-synopsis-title'
                className='font-serif text-xl font-bold text-studio-ink'
              >
                {t('workspace.reader.seriesPage.synopsis')}
              </h2>
              <p
                className={`whitespace-pre-line text-sm leading-relaxed text-studio-ink-muted ${
                  longSynopsis && !synopsisOpen ? 'line-clamp-4' : ''
                }`}
              >
                {synopsis}
              </p>
              {longSynopsis && (
                <button
                  type='button'
                  onClick={() => setSynopsisOpen((v) => !v)}
                  className='rounded text-xs font-semibold text-studio-accent-hover hover:underline active:translate-y-px focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:outline-offset-2'
                >
                  {synopsisOpen
                    ? t('workspace.reader.seriesPage.showLess')
                    : t('workspace.reader.seriesPage.showMore')}
                </button>
              )}
            </section>
          )}

          {(error || libraryError) && (
            <div className='rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700'>
              {error || libraryError}
            </div>
          )}

          <section aria-labelledby='series-chapters-title' className='space-y-3'>
            <div className='flex flex-wrap items-center justify-between gap-2 border-b border-studio-line-soft pb-2'>
              <h2
                id='series-chapters-title'
                className='flex items-center gap-2 font-serif text-xl font-bold text-studio-ink'
              >
                {t('workspace.reader.catalog.publishedChaptersHeading', {
                  count: series.chapters.length,
                })}
                {loading && <Spinner tone='brand' />}
              </h2>
              {series.chapters.length > 1 && (
                <div className='flex items-center gap-2'>
                  <label className='relative'>
                    <span className='sr-only'>
                      {t('workspace.reader.seriesPage.searchChapters')}
                    </span>
                    <Search
                      className='pointer-events-none absolute left-2.5 top-1/2 w-3.5 h-3.5 -translate-y-1/2 text-studio-ink-faint'
                      aria-hidden='true'
                    />
                    <input
                      type='search'
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={t('workspace.reader.seriesPage.searchChapters')}
                      className='w-40 rounded-full border border-studio-line-soft bg-studio-paper-pure py-1.5 pl-8 pr-3 text-xs placeholder:text-studio-ink-faint focus:border-orange-400 focus:outline-none sm:w-52'
                    />
                  </label>
                  <button
                    type='button'
                    onClick={() => setOrder(order === 'newest' ? 'oldest' : 'newest')}
                    className='inline-flex items-center gap-1 rounded-full border border-studio-line-soft bg-studio-paper-pure px-3 py-1.5 text-xs text-studio-ink-muted hover:bg-studio-paper-warm'
                  >
                    <ArrowDownUp className='w-3.5 h-3.5' aria-hidden='true' />
                    {order === 'newest'
                      ? t('workspace.reader.catalog.sortNewest')
                      : t('workspace.reader.catalog.sortOldest')}
                  </button>
                </div>
              )}
            </div>

            {series.chapters.length === 0 ? (
              <p className='py-10 text-center text-sm text-studio-ink-subtle'>
                {t('workspace.reader.catalog.noChaptersReady')}
              </p>
            ) : visibleChapters.length === 0 ? (
              <p className='py-10 text-center text-sm text-studio-ink-subtle'>
                {t('workspace.reader.seriesPage.noChapterMatch')}
              </p>
            ) : (
              <>
                <ul className='divide-y divide-studio-line-soft/80 overflow-hidden rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure'>
                  {chapterPage.pageItems.map((chap) => {
                    const isCurrent = progress?.chapterId === chap.id;
                    const percent = isCurrent
                      ? Math.min(
                          100,
                          Math.round(
                            (progress.lastPageNumber / Math.max(1, progress.totalPages)) * 100,
                          ),
                        )
                      : 0;
                    return (
                      <li key={chap.id}>
                        <Link
                          to={readPath(chap.id, isCurrent ? progress.lastPageNumber : undefined)}
                          state={{ catalogBackTo }}
                          className={`group flex w-full items-center gap-3 px-3 py-3 text-left transition-colors hover:bg-studio-paper-warm focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:outline-offset-[-2px] ${
                            isCurrent ? 'bg-studio-accent-soft/60' : ''
                          }`}
                        >
                          {chap.coverUrl ? (
                            <img
                              src={resolveCatalogImageUrl(chap.coverUrl)}
                              alt=''
                              width={48}
                              height={64}
                              loading='lazy'
                              className='h-16 w-12 shrink-0 rounded border border-studio-line-soft bg-studio-paper object-cover'
                            />
                          ) : (
                            <div className='flex h-16 w-12 shrink-0 items-center justify-center rounded border border-studio-line-soft bg-studio-paper font-mono text-sm font-bold text-studio-accent-hover'>
                              {chap.chapterNumber}
                            </div>
                          )}
                          <div className='min-w-0 flex-1'>
                            <div className='truncate text-sm font-semibold text-studio-ink group-hover:text-studio-accent-hover'>
                              {t('workspace.reader.catalog.chapterLabel', {
                                number: chap.chapterNumber,
                              })}{' '}
                              <span className='font-normal text-studio-ink-muted'>
                                {chap.title || t('workspace.reader.catalog.untitled')}
                              </span>
                            </div>
                            <div className='mt-1 flex flex-wrap items-center gap-1.5 text-xs text-studio-ink-subtle'>
                              {accessBadge(chap)}
                              {chap.publishedAt && (
                                <time dateTime={chap.publishedAt}>
                                  {dateFormat.format(new Date(chap.publishedAt))}
                                </time>
                              )}
                              {isCurrent && (
                                <span className='inline-flex items-center gap-1.5 font-medium text-studio-accent-text'>
                                  {t('workspace.reader.seriesPage.readingNow')}
                                  <span className='inline-block h-1 w-12 overflow-hidden rounded-full bg-studio-accent-soft'>
                                    <span
                                      className='block h-full bg-studio-accent'
                                      style={{ width: `${percent}%` }}
                                    />
                                  </span>
                                </span>
                              )}
                            </div>
                          </div>
                          <span className='shrink-0 text-xs font-semibold text-studio-accent-hover'>
                            {isCurrent
                              ? t('workspace.reader.catalog.continueAction')
                              : t('workspace.reader.catalog.readBtn')}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
                {chapterPage.totalPages > 1 && (
                  <Pagination
                    page={chapterPage.page}
                    totalPages={chapterPage.totalPages}
                    onPageChange={chapterPage.setPage}
                    shown={chapterPage.pageItems.length}
                    total={chapterPage.total}
                    unit={t('workspace.reader.seriesPage.chapterUnit')}
                    className='border-t-0 px-0'
                  />
                )}
              </>
            )}
          </section>
        </div>

        <aside className='space-y-4 lg:sticky lg:top-20 lg:self-start'>
          {publishedLanguages.length > 1 && (
            <div className='rounded-2xl border border-studio-line-soft/80 bg-studio-paper-pure p-4 shadow-xs'>
              <p className='mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-studio-ink-muted'>
                <Globe className='w-3.5 h-3.5 text-studio-accent-hover' aria-hidden='true' />
                {t('workspace.reader.catalog.contentLanguage')}
              </p>
              <div className='flex flex-wrap gap-1.5'>
                {publishedLanguages.map((code) => (
                  <button
                    key={code}
                    type='button'
                    disabled={loading}
                    aria-pressed={currentLanguage === code}
                    onClick={() => selectLanguage(code)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                      currentLanguage === code
                        ? 'bg-stone-900 text-white'
                        : 'border border-studio-line-soft bg-studio-paper-pure text-studio-ink-muted hover:bg-studio-paper-warm'
                    }`}
                  >
                    {formatContentLanguageName(code, lang)}
                  </button>
                ))}
              </div>
            </div>
          )}
          <dl className='space-y-2.5 rounded-2xl border border-studio-line-soft/80 bg-studio-paper-pure p-4 text-xs shadow-xs'>
            {[
              [t('workspace.reader.seriesPage.studio'), series.studioName],
              [t('workspace.reader.seriesPage.genre'), series.genre],
              [t('workspace.reader.seriesPage.format'), series.format],
              [t('workspace.reader.seriesPage.direction'), directionLabel(series)],
              [
                t('workspace.reader.seriesPage.lastUpdated'),
                latestPublishedAt ? dateFormat.format(new Date(latestPublishedAt)) : '—',
              ],
            ].map(([label, value]) => (
              <div key={label} className='flex items-start justify-between gap-3'>
                <dt className='text-studio-ink-subtle'>{label}</dt>
                <dd className='text-right font-medium text-studio-ink'>{value || '—'}</dd>
              </div>
            ))}
          </dl>
        </aside>
      </div>
    </main>
  );
};
