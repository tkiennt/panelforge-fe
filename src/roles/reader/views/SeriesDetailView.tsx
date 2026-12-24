import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { Spinner } from '@/shared/ui/Spinner';
import {
  ArrowLeft,
  BellPlus,
  BellRing,
  BookOpen,
  Bookmark,
  BookmarkCheck,
  Eye,
  Lock,
  Play,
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
import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  Pagination,
  Skeleton,
  useClientPagination,
} from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';
import { formatGenre } from '../genreLabel';
import { useReaderContext } from '../layout/readerContext';
import { catalogBackPath, catalogReadPath } from '../readerPaths';
import { readReaderLanguage, saveReaderLanguage } from '../readerLanguage';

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
    <Link to={catalogBackTo} replace className='pf-page-link'>
      <ArrowLeft size={18} aria-hidden='true' />
      {t('workspace.reader.seriesPage.back')}
    </Link>
  );

  // ─── Trạng thái tải / lỗi ───────────────────────────────────────────────
  if (!series) {
    return (
      <main className='pf-page pf-reader-main pf-reader-frame flex-1'>
        {backLink}
        {loading ? (
          <div className='pf-series-hero'>
            <Skeleton className='aspect-[3/4] w-full rounded-sm' />
            <div className='space-y-3'>
              <Skeleton height={48} className='w-2/3' />
              <Skeleton height={14} className='w-1/3' />
              <Skeleton height={48} className='w-1/2' />
            </div>
          </div>
        ) : (
          <EmptyState
            icon={<BookOpen />}
            title={t('workspace.reader.seriesPage.notFoundTitle')}
            description={error || t('workspace.reader.catalog.detailLoadError')}
            action={
              <Button variant='primary' onClick={() => void load()}>
                {t('workspace.reader.catalog.retry')}
              </Button>
            }
          />
        )}
      </main>
    );
  }

  const synopsis = series.synopsis || '';
  const longSynopsis = synopsis.length > 280;
  const readTarget = progress?.chapterId ?? firstChapter?.id;

  return (
    <main className='pf-page pf-reader-main pf-reader-frame flex-1'>
      {backLink}
      <header className='pf-series-hero'>
        <SeriesCover
          title={series.title}
          coverUrl={series.coverUrl}
          priority
          className='pf-series-cover'
        />
        <div className='pf-series-copy'>
          <div className='pf-series-meta'>
            <h1>{series.title}</h1>
            <p className='pf-series-by'>
              {series.studioName}
              {series.originAuthorName && (
                <span data-testid='catalog-origin-author'>
                  {t('navigation.seriesHeader.originAuthor', { name: series.originAuthorName })}
                </span>
              )}
            </p>
            <p className='pf-series-stats'>
              <span>
                {t(
                  series.isCompleted
                    ? 'workspace.reader.catalog.statusCompleted'
                    : 'workspace.reader.catalog.statusOngoing',
                )}
              </span>
              <span>
                <BookOpen size={15} aria-hidden='true' />
                {t('workspace.reader.catalog.publishedChaptersCount', {
                  count: series.chapters.length,
                })}
              </span>
              {(series.viewCount ?? 0) > 0 && (
                <span>
                  <Eye size={15} aria-hidden='true' />
                  {t('workspace.reader.catalog.viewsCount', {
                    count: numberFormat.format(series.viewCount ?? 0),
                  })}
                </span>
              )}
              {(series.ratingCount ?? 0) > 0 && (
                <span>
                  <Star size={15} aria-hidden='true' />
                  {t('workspace.reader.catalog.ratingSummary', {
                    average: (series.ratingAverage ?? 0).toFixed(1),
                    count: numberFormat.format(series.ratingCount ?? 0),
                  })}
                </span>
              )}
            </p>
          </div>

          {firstChapter && readTarget && (
            <div className='pf-series-actions'>
              <ButtonLink
                variant='primary'
                to={readPath(readTarget, progress?.lastPageNumber)}
                state={{ catalogBackTo }}
                leadingIcon={<Play aria-hidden='true' />}
              >
                {progress
                  ? t('workspace.reader.seriesPage.continueReading', {
                      chapter: progress.chapterNumber,
                      page: progress.lastPageNumber,
                    })
                  : t('workspace.reader.catalog.readFirst')}
              </ButtonLink>
              {latestChapter && latestChapter.id !== readTarget && (
                <Link
                  to={readPath(latestChapter.id)}
                  state={{ catalogBackTo }}
                  className='pf-page-link'
                >
                  {t('workspace.reader.catalog.readLatest', {
                    number: latestChapter.chapterNumber,
                  })}
                </Link>
              )}
              {isSignedIn && library && (
                <>
                  <Button
                    variant='ghost'
                    className='pf-page-link'
                    aria-pressed={following}
                    leadingIcon={
                      following ? <BellRing aria-hidden='true' /> : <BellPlus aria-hidden='true' />
                    }
                    onClick={() => void toggleLibrary('following', !following)}
                  >
                    {t(
                      following
                        ? 'workspace.reader.catalog.following'
                        : 'workspace.reader.catalog.follow',
                    )}
                  </Button>
                  <Button
                    variant='ghost'
                    className='pf-page-link'
                    aria-pressed={readLater}
                    leadingIcon={
                      readLater ? (
                        <BookmarkCheck aria-hidden='true' />
                      ) : (
                        <Bookmark aria-hidden='true' />
                      )
                    }
                    onClick={() => void toggleLibrary('read-later', !readLater)}
                  >
                    {t(
                      readLater
                        ? 'workspace.reader.catalog.inReadLater'
                        : 'workspace.reader.catalog.readLater',
                    )}
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
      </header>

      <div className='pf-series-columns'>
        <div className='min-w-0'>
          {synopsis && (
            <section aria-labelledby='series-synopsis-title'>
              <h2 id='series-synopsis-title'>{t('workspace.reader.seriesPage.synopsis')}</h2>
              <p
                className={`pf-series-synopsis ${longSynopsis && !synopsisOpen ? 'line-clamp-4' : ''}`}
              >
                {synopsis}
              </p>
              {longSynopsis && (
                <Button
                  variant='ghost'
                  className='pf-page-link'
                  onClick={() => setSynopsisOpen((v) => !v)}
                >
                  {t(
                    synopsisOpen
                      ? 'workspace.reader.seriesPage.showLess'
                      : 'workspace.reader.seriesPage.showMore',
                  )}
                </Button>
              )}
            </section>
          )}

          {(error || libraryError) && <Alert tone='danger'>{error || libraryError}</Alert>}

          <section aria-labelledby='series-chapters-title' className='pf-series-chapters'>
            <div className='pf-series-tools'>
              <h2 id='series-chapters-title'>
                {t('workspace.reader.catalog.publishedChaptersHeading', {
                  count: series.chapters.length,
                })}
                {loading && <Spinner tone='brand' />}
              </h2>
              {series.chapters.length > 1 && (
                <>
                  <input
                    type='search'
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t('workspace.reader.seriesPage.searchChapters')}
                    aria-label={t('workspace.reader.seriesPage.searchChapters')}
                  />
                  <select
                    className='pf-select'
                    aria-label={t('workspace.reader.catalog.updatesPage.sort')}
                    value={order}
                    onChange={(e) => setOrder(e.target.value === 'oldest' ? 'oldest' : 'newest')}
                  >
                    <option value='newest'>{t('workspace.reader.catalog.sortNewest')}</option>
                    <option value='oldest'>{t('workspace.reader.catalog.sortOldest')}</option>
                  </select>
                </>
              )}
            </div>

            {visibleChapters.length === 0 ? (
              <p className='pf-series-none'>
                {t(
                  series.chapters.length === 0
                    ? 'workspace.reader.catalog.noChaptersReady'
                    : 'workspace.reader.seriesPage.noChapterMatch',
                )}
              </p>
            ) : (
              <>
                <ul>
                  {chapterPage.pageItems.map((chap) => {
                    const isCurrent = progress?.chapterId === chap.id;
                    return (
                      <li key={chap.id}>
                        <Link
                          to={readPath(chap.id, isCurrent ? progress.lastPageNumber : undefined)}
                          state={{ catalogBackTo }}
                          className='pf-series-row'
                          data-current={isCurrent || undefined}
                        >
                          {chap.coverUrl ? (
                            <img
                              src={resolveCatalogImageUrl(chap.coverUrl)}
                              alt=''
                              width={48}
                              height={64}
                              loading='lazy'
                            />
                          ) : (
                            <span aria-hidden='true'>{chap.chapterNumber}</span>
                          )}
                          <div className='min-w-0'>
                            <h3>
                              {t('workspace.reader.catalog.chapterLabel', {
                                number: chap.chapterNumber,
                              })}{' '}
                              <span>{chap.title || t('workspace.reader.catalog.untitled')}</span>
                            </h3>
                            <p>
                              {accessBadge(chap)}
                              {chap.publishedAt && (
                                <time dateTime={chap.publishedAt}>
                                  {dateFormat.format(new Date(chap.publishedAt))}
                                </time>
                              )}
                              {isCurrent && (
                                <>
                                  {t('workspace.reader.seriesPage.readingNow')}
                                  <progress
                                    aria-label={t('workspace.reader.seriesPage.readingNow')}
                                    value={progress.lastPageNumber}
                                    max={Math.max(1, progress.totalPages)}
                                  />
                                </>
                              )}
                            </p>
                          </div>
                          <span>
                            {t(
                              isCurrent
                                ? 'workspace.reader.catalog.continueAction'
                                : 'workspace.reader.catalog.readBtn',
                            )}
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

        <aside>
          {publishedLanguages.length > 1 && (
            <label>
              {t('workspace.reader.catalog.contentLanguage')}
              <select
                className='pf-select'
                disabled={loading}
                value={currentLanguage}
                onChange={(e) => selectLanguage(e.target.value)}
              >
                {publishedLanguages.map((code) => (
                  <option key={code} value={code}>
                    {formatContentLanguageName(code, lang)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <dl className='pf-series-facts'>
            {[
              [t('workspace.reader.seriesPage.studio'), series.studioName],
              [t('workspace.reader.seriesPage.genre'), formatGenre(series.genre, lang)],
              [t('workspace.reader.seriesPage.format'), series.format],
              [t('workspace.reader.seriesPage.direction'), directionLabel(series)],
              [
                t('workspace.reader.seriesPage.lastUpdated'),
                latestPublishedAt ? dateFormat.format(new Date(latestPublishedAt)) : '—',
              ],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value || '—'}</dd>
              </div>
            ))}
          </dl>
        </aside>
      </div>
    </main>
  );
};
