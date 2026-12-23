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
import { Alert, Badge, EmptyState, Pagination, Skeleton, useClientPagination } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';
import { useReaderContext } from '../layout/readerContext';
import { catalogBackPath, catalogReadPath } from '../readerPaths';
import { readReaderLanguage, saveReaderLanguage } from '../readerLanguage';
import '../components/catalog-banner.css';
import '../components/reader-redesign.css';
import { formatGenre } from '../genreLabel';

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
  const [notFound, setNotFound] = useState(false);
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
    setNotFound(false);
    try {
      const detail = await catalogService.getPublicSeriesDetail(seriesId, contentLang);
      if (seq === loadSeq.current) setSeries(detail);
    } catch (err: any) {
      if (seq !== loadSeq.current) return;
      if (err?.status === 404) setNotFound(true);
      else setError(err?.message || tRef.current('workspace.reader.catalog.detailLoadError'));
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

  // Đang tải hoặc không tìm thấy: dùng tiêu đề chung của khu đọc truyện, không để "PanelForge Studio".
  const pageTitle = series?.title
    ? `${series.title} · PanelForge`
    : t('workspace.reader.layout.homeTitle');
  useEffect(() => {
    const previousTitle = document.title;
    document.title = pageTitle;
    return () => {
      document.title = previousTitle;
    };
  }, [pageTitle]);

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
    <Link to={catalogBackTo} replace className='pf-rd-series-backlink'>
      <ArrowLeft className='w-4 h-4' aria-hidden='true' />
      {t('workspace.reader.seriesPage.back')}
    </Link>
  );

  // ─── Trạng thái tải / lỗi ───────────────────────────────────────────────
  if (!series) {
    return (
      <main className='w-full flex-1'>
        <div className='bg-[#141518] text-white'>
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
                {notFound ? (
                  <EmptyState
                    icon={<BookOpen />}
                    title={t('workspace.reader.seriesPage.missingTitle')}
                    description={t('workspace.reader.seriesPage.missingDesc')}
                    action={
                      <Link
                        to='/catalog?tab=browse'
                        className='btn-cta-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold'
                      >
                        {t('workspace.reader.seriesPage.missingAction')}
                      </Link>
                    }
                  />
                ) : (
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
                )}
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
      <section aria-label={series.title} className='pf-rd-series-hero'>
        {series.coverUrl && (
          <img
            src={resolveCatalogImageUrl(series.coverUrl)}
            alt=''
            aria-hidden='true'
            fetchPriority='high'
            className='pf-rd-series-backdrop'
          />
        )}
        <div className='pf-rd-series-scrim' aria-hidden='true' />
        <div className='pf-rd-series-back'>{backLink}</div>
        <div className='pf-rd-series-heading'>
          <span className='pf-rd-series-genre'>
            {[formatGenre(series.genre, lang), directionLabel(series)].filter(Boolean).join(' · ')}
          </span>
          <h1>{series.title}</h1>
          <p className='pf-rd-series-studio'>
            {series.studioName}
            {series.originAuthorName && (
              <span data-testid='catalog-origin-author'>
                {' · '}
                {t('navigation.seriesHeader.originAuthor', { name: series.originAuthorName })}
              </span>
            )}
            <span className='pf-rd-series-status' data-done={series.isCompleted}>
              {series.isCompleted
                ? t('workspace.reader.catalog.statusCompleted')
                : t('workspace.reader.catalog.statusOngoing')}
            </span>
          </p>
        </div>
      </section>

      <div className='pf-rd-series-wrap'>
        <div className='pf-rd-series-card'>
          <section aria-labelledby='series-chapters-title' className='pf-rd-series-chapters'>
            <div className='pf-rd-series-toolbar'>
              <div className='pf-rd-series-toolbar-start'>
                <h2 id='series-chapters-title'>
                  {t('workspace.reader.catalog.publishedChaptersHeading', {
                    count: series.chapters.length,
                  })}
                  {loading && <Spinner tone='brand' />}
                </h2>
                {publishedLanguages.length > 1 && (
                  <div
                    className='pf-rd-series-langs'
                    role='group'
                    aria-label={t('workspace.reader.catalog.contentLanguage')}
                  >
                    <span aria-hidden='true'>{t('workspace.reader.seriesPage.readIn')}</span>
                    {publishedLanguages.map((code) => (
                      <button
                        key={code}
                        type='button'
                        disabled={loading}
                        aria-pressed={currentLanguage === code}
                        onClick={() => selectLanguage(code)}
                      >
                        {formatContentLanguageName(code, lang)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {series.chapters.length > 1 && (
                <div className='pf-rd-series-tools'>
                  <div
                    className='pf-rd-series-sort'
                    role='group'
                    aria-label={t('workspace.reader.seriesPage.sortLabel')}
                  >
                    <button
                      type='button'
                      aria-pressed={order === 'newest'}
                      onClick={() => setOrder('newest')}
                    >
                      {t('workspace.reader.catalog.sortNewest')}
                    </button>
                    <span aria-hidden='true'>|</span>
                    <button
                      type='button'
                      aria-pressed={order === 'oldest'}
                      onClick={() => setOrder('oldest')}
                    >
                      {t('workspace.reader.catalog.sortOldest')}
                    </button>
                  </div>
                  <label className='pf-rd-series-search'>
                    <span className='sr-only'>
                      {t('workspace.reader.seriesPage.searchChapters')}
                    </span>
                    <Search aria-hidden='true' />
                    <input
                      type='search'
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={t('workspace.reader.seriesPage.searchChapters')}
                    />
                  </label>
                </div>
              )}
            </div>

            {(error || libraryError) && (
              <Alert tone='danger'>{error || libraryError}</Alert>
            )}

            {series.chapters.length === 0 ? (
              <p className='pf-rd-series-empty'>{t('workspace.reader.catalog.noChaptersReady')}</p>
            ) : visibleChapters.length === 0 ? (
              <p className='pf-rd-series-empty'>
                {t('workspace.reader.seriesPage.noChapterMatch')}
              </p>
            ) : (
              <>
                <ul className='pf-rd-series-list'>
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
                          className='pf-rd-series-row group'
                          data-current={isCurrent}
                        >
                          <SeriesCover
                            title={t('workspace.reader.catalog.chapterLabel', {
                              number: chap.chapterNumber,
                            })}
                            coverUrl={chap.coverUrl || series.coverUrl}
                            className='pf-rd-series-thumb'
                          />
                          <div className='min-w-0 flex-1'>
                            <div className='pf-rd-series-row-title'>
                              {t('workspace.reader.catalog.chapterLabel', {
                                number: chap.chapterNumber,
                              })}{' '}
                              <span>{chap.title || t('workspace.reader.catalog.untitled')}</span>
                            </div>
                            <div className='pf-rd-series-row-meta'>
                              {accessBadge(chap)}
                              {chap.publishedAt && (
                                <time dateTime={chap.publishedAt}>
                                  {dateFormat.format(new Date(chap.publishedAt))}
                                </time>
                              )}
                              {isCurrent && (
                                <span className='pf-rd-series-reading'>
                                  {t('workspace.reader.seriesPage.readingNow')}
                                  <span className='pf-rd-series-progress'>
                                    <span style={{ width: `${percent}%` }} />
                                  </span>
                                </span>
                              )}
                            </div>
                          </div>
                          <span className='pf-rd-series-num' aria-hidden='true'>
                            #{chap.chapterNumber}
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

          <aside className='pf-rd-series-aside'>
            {firstChapter &&
              (progress ? (
                <Link
                  to={readPath(progress.chapterId, progress.lastPageNumber)}
                  state={{ catalogBackTo }}
                  className='pf-rd-btn pf-rd-btn-primary pf-rd-btn-lg'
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
                  className='pf-rd-btn pf-rd-btn-primary pf-rd-btn-lg'
                >
                  <Play className='w-4 h-4' aria-hidden='true' />
                  {t('workspace.reader.catalog.readFirst')}
                </Link>
              ))}
            {latestChapter &&
              firstChapter &&
              latestChapter.id !== (progress?.chapterId ?? firstChapter.id) && (
                <Link
                  to={readPath(latestChapter.id)}
                  state={{ catalogBackTo }}
                  className='pf-rd-btn pf-rd-btn-ink'
                >
                  {t('workspace.reader.catalog.readLatest', {
                    number: latestChapter.chapterNumber,
                  })}
                </Link>
              )}
            {isSignedIn && library && (
              <div className='pf-rd-series-actions'>
                <button
                  type='button'
                  aria-pressed={following}
                  onClick={() => void toggleLibrary('following', !following)}
                  className='pf-rd-btn pf-rd-btn-outline'
                >
                  {following ? (
                    <BellRing className='w-4 h-4' aria-hidden='true' />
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
                  className='pf-rd-btn pf-rd-btn-outline'
                >
                  {readLater ? (
                    <BookmarkCheck className='w-4 h-4' aria-hidden='true' />
                  ) : (
                    <Bookmark className='w-4 h-4' aria-hidden='true' />
                  )}
                  {readLater
                    ? t('workspace.reader.catalog.inReadLater')
                    : t('workspace.reader.catalog.readLater')}
                </button>
              </div>
            )}

            <div className='pf-rd-series-stats'>
              <span>
                <BookOpen aria-hidden='true' />
                {t('workspace.reader.catalog.publishedChaptersCount', {
                  count: series.chapters.length,
                })}
              </span>
              {(series.viewCount ?? 0) > 0 && (
                <span>
                  <Eye aria-hidden='true' />
                  {t('workspace.reader.catalog.viewsCount', {
                    count: numberFormat.format(series.viewCount ?? 0),
                  })}
                </span>
              )}
              {(series.ratingCount ?? 0) > 0 && (
                <span>
                  <Star aria-hidden='true' />
                  {t('workspace.reader.catalog.ratingSummary', {
                    average: (series.ratingAverage ?? 0).toFixed(1),
                    count: numberFormat.format(series.ratingCount ?? 0),
                  })}
                </span>
              )}
            </div>

            {synopsis && (
              <section aria-labelledby='series-synopsis-title' className='pf-rd-series-synopsis'>
                <h2 id='series-synopsis-title'>{t('workspace.reader.seriesPage.synopsis')}</h2>
                <p className={longSynopsis && !synopsisOpen ? 'line-clamp-4' : ''}>{synopsis}</p>
                {longSynopsis && (
                  <button
                    type='button'
                    onClick={() => setSynopsisOpen((v) => !v)}
                    className='pf-rd-btn pf-rd-btn-outline pf-rd-btn-sm'
                  >
                    {synopsisOpen
                      ? t('workspace.reader.seriesPage.showLess')
                      : t('workspace.reader.seriesPage.showMore')}
                  </button>
                )}
              </section>
            )}

            <dl className='pf-rd-series-facts'>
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
      </div>
    </main>
  );
};
