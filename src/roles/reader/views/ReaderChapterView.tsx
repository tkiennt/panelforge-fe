import React, { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  List,
  Lock,
  Maximize2,
  Minimize2,
  RotateCcw,
  Share2,
} from 'lucide-react';
import { Modal, Spinner, Pressable } from '@/shared/ui';
import { SeriesCover } from '@/shared/components/SeriesCover';
import {
  catalogService,
  resolveCatalogImageUrl,
  type PublicChapterDto,
  type PublicChapterReadDto,
  type PublicPageReadDto,
} from '@/services/catalog.service';
import { readerLibraryService } from '@/services/readerLibrary.service';
import { useContentLanguageName } from '@/services/language.service';
import { formatContentLanguageName } from '@/shared/lib/multilingual';
import { useTranslation } from '@/lib/i18n';
import { useReadHeartbeat } from '@/hooks/useReadHeartbeat';
import { UnlockEditionModal, type UnlockTarget } from '../components/UnlockEditionModal';
import { ChapterRatingStars } from '../components/ChapterRatingStars';
import { ChapterAiDisclosure } from '@/shared/components/ChapterAiDisclosure';
import { Brand } from '@/shared/components/SiteFooter';
import { catalogBackPath, catalogReadPath, catalogSeriesPath } from '../readerPaths';
import {
  ORIGINAL_READER_LANGUAGE,
  readReaderLanguage,
  saveReaderLanguage,
} from '../readerLanguage';
import { readReaderPosition, type PageAnchor } from './readerReadingState';
import { usePublicReaderScroll } from './usePublicReaderScroll';
import './reader-chapter.css';

const ratios = new Map<string, string>();
const iconButton = 'pf-chapter-icon';
const isLocked = (page: PublicPageReadDto) => page.isLocked && page.isUnlocked === false;

function pageUrl(url: string, lang: string) {
  const resolved = resolveCatalogImageUrl(url);
  if (/[?&]lang=/i.test(resolved)) return resolved;
  return resolved + (resolved.includes('?') ? '&' : '?') + 'lang=' + encodeURIComponent(lang);
}

function MangaImage({
  page,
  src,
  eager,
  update,
}: {
  page: PublicPageReadDto;
  src: string;
  eager: boolean;
  update: () => void;
}) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [ratio, setRatio] = useState(() =>
    page.width && page.height ? page.width + ' / ' + page.height : (ratios.get(src) ?? '2 / 3'),
  );
  const title = t('common.modals.chapterReader.pageAlt', { number: page.pageNumber });
  return (
    <div className='pf-manga-image-wrap' style={{ '--chapter-page-ratio': ratio } as CSSProperties}>
      {failed ? (
        <div className='pf-manga-placeholder' role='group' aria-label={title}>
          <p>{t('common.modals.chapterReader.imageLoadError', { page: title })}</p>
          <Pressable
            type='button'
            className='pf-chapter-action'
            onClick={() => {
              setFailed(false);
              setLoaded(false);
            }}
          >
            {t('workspace.reader.catalog.retry')}
          </Pressable>
        </div>
      ) : (
        <>
          {!loaded && <div className='pf-manga-loading' aria-hidden='true' />}
          <img
            src={src}
            alt={title}
            loading={eager ? 'eager' : 'lazy'}
            decoding='async'
            draggable={false}
            width={page.width}
            height={page.height}
            className='pf-manga-image'
            onLoad={(event) => {
              const { naturalWidth, naturalHeight } = event.currentTarget;
              if (naturalWidth && naturalHeight) {
                const actual = naturalWidth + ' / ' + naturalHeight;
                if (ratios.size >= 300) ratios.clear();
                ratios.set(src, actual);
                setRatio(actual);
              }
              setLoaded(true);
              update();
            }}
            onError={() => {
              setFailed(true);
              update();
            }}
          />
        </>
      )}
    </div>
  );
}

interface ReaderChapterViewProps {
  isSignedIn: boolean;
  onLogin: () => void;
}

export const ReaderChapterView: React.FC<ReaderChapterViewProps> = ({ isSignedIn, onLogin }) => {
  const { chapterId = '' } = useParams<{ chapterId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const catalogBackTo = catalogBackPath(useLocation().state);
  const { t, lang: uiLang } = useTranslation();
  const catalogLanguageName = useContentLanguageName(uiLang);
  const languageName = (code: string) =>
    catalogLanguageName(code) ?? formatContentLanguageName(code, uiLang);
  const formatVnd = (value: number) =>
    new Intl.NumberFormat(uiLang, { style: 'currency', currency: 'VND' }).format(value);

  const readingLang = searchParams.get('lang')?.trim().toLowerCase() || readReaderLanguage();
  const requestedPage = Number(searchParams.get('page'));
  const explicitPage =
    Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : null;
  const [loaded, setLoaded] = useState<{
    key: string;
    chapter: PublicChapterReadDto;
    start: PageAnchor | null;
    completed: boolean;
  } | null>(null);
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const loadKey = chapterId + '|' + readingLang + '|' + explicitPage + '|' + reloadKey;
  const chapter = loaded?.key === loadKey ? loaded.chapter : null;
  const error = failure?.key === loadKey ? failure.message : null;
  const loading = !chapter && !error;
  const activeLang = chapter?.language ?? chapter?.currentLanguage ?? readingLang;
  const seriesId =
    chapter?.seriesId ?? (loaded?.chapter.id === chapterId ? loaded.chapter.seriesId : undefined);
  const [chapterList, setChapterList] = useState<{
    seriesId: string;
    coverUrl?: string | null;
    chapters: PublicChapterDto[];
  } | null>(null);
  const chapters = chapterList?.seriesId === seriesId ? (chapterList?.chapters ?? []) : [];
  const chapterIndex = chapters.findIndex((item) => item.id === chapterId);
  const next = chapterIndex < 0 ? undefined : chapters[chapterIndex + 1];
  const previous = chapterIndex <= 0 ? undefined : chapters[chapterIndex - 1];
  const [showChapters, setShowChapters] = useState(false);
  const currentChapterRef = useRef<HTMLButtonElement>(null);
  const [copied, setCopied] = useState(false);
  const [headerFocused, setHeaderFocused] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));
  const [unlockTarget, setUnlockTarget] = useState<(UnlockTarget & { page: number }) | null>(null);
  const [following, setFollowing] = useState<boolean | null>(null);
  const [followBusy, setFollowBusy] = useState(false);
  const [followError, setFollowError] = useState(false);
  const followRequest = useRef<{ cancelled: boolean } | null>(null);
  const requestedAnchor = useRef<{
    chapterId: string;
    anchor: PageAnchor;
    completed: boolean;
  } | null>(null);
  const pointer = useRef<{ id: number; x: number; y: number; scrollTop: number } | null>(null);
  const viewed = useRef(new Set<string>());
  const tRef = useRef(t);
  tRef.current = t;

  const scroll = usePublicReaderScroll({
    chapter,
    language: activeLang,
    start: chapter ? (loaded?.start ?? null) : null,
    initiallyCompleted: chapter ? (loaded?.completed ?? false) : false,
    isSignedIn,
    headerPinned: headerFocused || showChapters,
  });
  const headerVisible = scroll.headerVisible || showChapters;
  const pages = chapter?.pages ?? [];
  const currentPage = Math.min(scroll.pageIndex + 1, pages.length);
  const pageStatus = t('workspace.reader.readerPage.pageStatus', {
    page: currentPage,
    total: pages.length,
  });
  const languageOptions = chapter?.languages ?? chapter?.availableLanguages ?? [];

  useEffect(() => {
    setHeaderFocused(false);
    if (!chapterId) {
      setFailure({
        key: loadKey,
        message: tRef.current('common.modals.chapterReader.notReadyError'),
      });
      return;
    }
    let current = true;
    const kept = requestedAnchor.current?.chapterId === chapterId ? requestedAnchor.current : null;
    const saved = readReaderPosition(chapterId);
    const history =
      isSignedIn && !kept && !saved && explicitPage === null
        ? readerLibraryService
            .get()
            .then((library) => library.history.find((entry) => entry.chapterId === chapterId))
            .catch(() => undefined)
        : Promise.resolve(undefined);
    const request = catalogService
      .getPublicChapter(chapterId, readingLang)
      .catch((cause: unknown) => {
        if (
          current &&
          readingLang !== ORIGINAL_READER_LANGUAGE &&
          cause instanceof Error &&
          'code' in cause &&
          cause.code === 'EDITION_NOT_PUBLISHED'
        ) {
          return catalogService.getPublicChapter(chapterId, ORIGINAL_READER_LANGUAGE);
        }
        throw cause;
      });
    Promise.all([request, history])
      .then(([result, remote]) => {
        if (!current) return;
        const anchor =
          kept?.anchor ??
          (explicitPage !== null
            ? { pageId: '', pageNumber: explicitPage, offset: 0 }
            : (saved ??
              (remote ? { pageId: '', pageNumber: remote.lastPageNumber, offset: 0 } : null)));
        requestedAnchor.current = null;
        setLoaded({
          key: loadKey,
          chapter: {
            ...result,
            pages: [...result.pages].sort((a, b) => a.pageNumber - b.pageNumber),
          },
          start: anchor,
          completed: Boolean(
            result.isUnlocked !== false &&
            (kept?.completed ?? (explicitPage === null && saved?.completed)),
          ),
        });
      })
      .catch((cause: unknown) => {
        if (current)
          setFailure({
            key: loadKey,
            message:
              cause instanceof Error
                ? cause.message
                : tRef.current('common.modals.chapterReader.notReadyError'),
          });
      });
    return () => {
      current = false;
    };
  }, [chapterId, readingLang, explicitPage, loadKey, isSignedIn]);

  useEffect(() => {
    if (!seriesId) return;
    let current = true;
    catalogService
      .getPublicSeriesDetail(seriesId, activeLang)
      .then((detail) => {
        if (current)
          setChapterList({
            seriesId,
            coverUrl: detail.coverUrl,
            chapters: [...detail.chapters].sort((a, b) => a.chapterNumber - b.chapterNumber),
          });
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [seriesId, activeLang]);

  useEffect(() => {
    if (!chapter) return;
    if (document.activeElement === document.body)
      scroll.viewportRef.current?.focus({ preventScroll: true });
  }, [chapter, scroll.viewportRef]);

  useEffect(() => {
    const oldTitle = document.title;
    document.title = chapter
      ? chapter.seriesTitle +
        ' · ' +
        t('common.modals.chapterReader.chapterLabel', { number: chapter.chapterNumber })
      : t('workspace.reader.layout.homeTitle');
    return () => {
      document.title = oldTitle;
    };
  }, [chapter, t]);

  useEffect(() => {
    if (!chapter || chapter.isUnlocked === false) return;
    const key = chapter.id + '|' + activeLang;
    if (viewed.current.has(key)) return;
    viewed.current.add(key);
    catalogService.recordChapterView(chapter.id, activeLang).catch(() => undefined);
  }, [chapter, activeLang]);

  useReadHeartbeat({
    chapterId: chapter?.id,
    language: activeLang,
    pageIndex: scroll.pageIndex,
    totalPages: pages.length,
    enabled: Boolean(chapter && chapter.isUnlocked !== false && pages.length),
    completed: scroll.completed,
  });

  useEffect(() => {
    const update = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);

  useEffect(() => {
    if (!scroll.completed || next || chapterIndex < 0 || !seriesId || !isSignedIn) return;
    const request = { cancelled: false };
    followRequest.current = request;
    setFollowing(null);
    setFollowBusy(false);
    setFollowError(false);
    readerLibraryService
      .get()
      .then((library) => {
        if (!request.cancelled)
          setFollowing(library.following.some((item) => item.seriesId === seriesId));
      })
      .catch(() => {
        if (!request.cancelled) setFollowError(true);
      });
    return () => {
      request.cancelled = true;
    };
  }, [scroll.completed, next, chapterIndex, seriesId, isSignedIn]);

  function goToChapter(id: string) {
    setShowChapters(false);
    setCopied(false);
    scroll.setHeaderVisible(true);
    navigate(catalogReadPath(id, { lang: readingLang }), {
      replace: true,
      state: { catalogBackTo },
    });
  }

  function keepCurrentPosition() {
    if (scroll.positionRef.current)
      requestedAnchor.current = {
        chapterId,
        anchor: scroll.positionRef.current,
        completed: scroll.completed,
      };
  }

  function changeLanguage(code: string) {
    keepCurrentPosition();
    saveReaderLanguage(code);
    navigate(catalogReadPath(chapterId, { lang: code }), {
      replace: true,
      state: { catalogBackTo },
    });
  }

  function readAgain() {
    const first = pages[0];
    if (!first) return;
    scroll.restart({ pageId: first.id, pageNumber: first.pageNumber, offset: 0 });
    scroll.setHeaderVisible(true);
    scroll.viewportRef.current?.focus({ preventScroll: true });
  }

  async function toggleFollow() {
    if (!isSignedIn) {
      onLogin();
      return;
    }
    if (following === null || !seriesId || followBusy) return;
    const request = followRequest.current;
    if (!request || request.cancelled) return;
    setFollowBusy(true);
    setFollowError(false);
    try {
      await readerLibraryService.set('following', seriesId, !following);
      if (!request.cancelled) setFollowing(!following);
    } catch {
      if (!request.cancelled) setFollowError(true);
    } finally {
      if (!request.cancelled) setFollowBusy(false);
    }
  }

  function shareChapter() {
    const url = window.location.href;
    if (!navigator.clipboard) return;
    navigator.clipboard
      .writeText(url)
      .then(() => setCopied(true))
      .catch(() => undefined);
  }

  const endCover =
    next?.coverUrl ?? (chapterList?.seriesId === seriesId ? chapterList?.coverUrl : null);
  const backPath = seriesId ? catalogSeriesPath(seriesId, readingLang) : catalogBackTo;
  const backLabel = seriesId
    ? t('workspace.reader.readerPage.backToSeriesShort')
    : t('workspace.reader.readerPage.back');
  const chapterLabel = (number: number, title?: string | null) =>
    t('common.modals.chapterReader.chapterLabel', { number }) + (title ? ' · ' + title : '');
  const lockPanel = (page: number) =>
    chapter && (
      <div className='pf-chapter-lock'>
        <div>
          <Lock size={26} aria-hidden='true' />
          <h2>{t('common.modals.chapterReader.lockedTitle')}</h2>
          <p>{t('common.modals.chapterReader.lockedDesc')}</p>
          <Pressable
            className='pf-chapter-primary'
            onClick={() =>
              setUnlockTarget({
                chapterId: chapter.id,
                language: activeLang,
                priceVnd: chapter.priceVnd ?? 0,
                page,
              })
            }
          >
            {t('common.modals.chapterReader.unlockBtn', {
              price: formatVnd(chapter.priceVnd ?? 0),
            })}
          </Pressable>
        </div>
      </div>
    );
  const startPage = loaded?.start?.pageNumber ?? pages[0]?.pageNumber ?? 1;
  const eagerIndex = pages.findIndex((page) => page.pageNumber >= startPage);
  const firstEager = eagerIndex < 0 ? Math.max(0, pages.length - 1) : eagerIndex;
  const hasFullscreen = typeof document.documentElement.requestFullscreen === 'function';

  return (
    <div className='pf-chapter-reader'>
      <header
        className='pf-chapter-header'
        inert={!headerVisible}
        data-visible={headerVisible}
        onFocusCapture={() => setHeaderFocused(true)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setHeaderFocused(false);
        }}
      >
        <div className='pf-chapter-header-inner'>
          <div className='pf-chapter-crumbs'>
            <Link
              to={backPath}
              replace
              state={{ catalogBackTo }}
              className='pf-chapter-back'
              title={backLabel}
            >
              <ChevronLeft size={18} aria-hidden='true' />
              <span className='sr-only'>{backLabel}</span>
            </Link>
            <Brand label={t('workspace.reader.layout.homeLink')} />
            <span className='pf-chapter-divider' aria-hidden='true' />
            {seriesId && chapter ? (
              <Link
                to={backPath}
                replace
                state={{ catalogBackTo }}
                className='pf-chapter-title'
                title={chapter.seriesTitle}
              >
                {chapter.seriesTitle}
              </Link>
            ) : (
              <span className='pf-chapter-title'>
                {chapter?.seriesTitle ?? t('common.modals.chapterReader.loadingSeries')}
              </span>
            )}
          </div>
          <div className='pf-chapter-actions'>
            {chapter && (
              <div className='pf-chapter-stepper'>
                <Pressable
                  className={iconButton}
                  disabled={!previous}
                  aria-label={t('workspace.reader.readerPage.prevChapter')}
                  onClick={() => previous && goToChapter(previous.id)}
                >
                  <ChevronLeft size={16} aria-hidden='true' />
                </Pressable>
                <Pressable
                  className='pf-chapter-picker'
                  disabled={!chapters.length}
                  aria-haspopup='dialog'
                  title={chapterLabel(chapter.chapterNumber, chapter.title)}
                  onClick={() => setShowChapters(true)}
                >
                  <span className='sr-only'>
                    {t('workspace.reader.readerPage.chapterSelect')}:{' '}
                  </span>
                  <span className='pf-chapter-picker-label'>
                    {t('common.modals.chapterReader.chapterLabel', {
                      number: chapter.chapterNumber,
                    })}
                    {chapter.title && (
                      <span className='pf-chapter-picker-title'>{' · ' + chapter.title}</span>
                    )}
                  </span>
                  <ChevronDown size={16} aria-hidden='true' />
                </Pressable>
                <Pressable
                  className={iconButton}
                  disabled={!next}
                  aria-label={t('workspace.reader.readerPage.nextChapter')}
                  onClick={() => next && goToChapter(next.id)}
                >
                  <ChevronRight size={16} aria-hidden='true' />
                </Pressable>
              </div>
            )}
            {languageOptions.length > 1 && (
              <select
                className='pf-chapter-language'
                value={activeLang}
                onChange={(event) => changeLanguage(event.target.value)}
                aria-label={t('workspace.reader.catalog.contentLanguage')}
              >
                {languageOptions.map(({ language }) => (
                  <option key={language} value={language}>
                    {languageName(language)}
                  </option>
                ))}
              </select>
            )}
            {pages.length > 0 && (
              // Trình đọc màn hình nghe số trang qua aria-valuetext của thanh tiến độ.
              <span className='pf-chapter-count' title={pageStatus} aria-hidden='true'>
                {currentPage}/{pages.length}
              </span>
            )}
            {hasFullscreen && (
              <Pressable
                type='button'
                className={iconButton}
                aria-label={t('common.modals.chapterReader.fullscreen')}
                aria-pressed={isFullscreen}
                onClick={() => {
                  const action = document.fullscreenElement
                    ? document.exitFullscreen?.()
                    : document.documentElement.requestFullscreen();
                  void action?.catch(() => undefined);
                }}
              >
                {isFullscreen ? (
                  <Minimize2 size={18} aria-hidden='true' />
                ) : (
                  <Maximize2 size={18} aria-hidden='true' />
                )}
              </Pressable>
            )}
          </div>
        </div>
      </header>
      <div
        ref={scroll.progressRef}
        className='pf-chapter-progress'
        hidden={!pages.length}
        role='progressbar'
        aria-label={t('workspace.reader.readerPage.progress')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={0}
        aria-valuetext={pageStatus}
      >
        <span />
      </div>
      <main
        ref={scroll.viewportRef}
        className='pf-chapter-stage'
        tabIndex={0}
        aria-label={t('workspace.reader.readerPage.readingArea')}
        onWheel={scroll.interact}
        onTouchMove={scroll.interact}
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) scroll.interact();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !headerVisible) scroll.setHeaderVisible(true);
          if (
            event.target === event.currentTarget &&
            ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(event.key)
          )
            scroll.interact();
        }}
      >
        {loading && (
          <div className='pf-chapter-status' role='status'>
            <Spinner tone='brand' />
            {t('workspace.reader.catalog.loading')}
          </div>
        )}
        {error && (
          <div className='pf-chapter-status' role='alert'>
            <AlertCircle aria-hidden='true' />
            <p>{error}</p>
            <Pressable
              className='pf-chapter-action'
              type='button'
              onClick={() => setReloadKey((key) => key + 1)}
            >
              {t('workspace.reader.catalog.retry')}
            </Pressable>
            <Link className='pf-chapter-action' to={backPath} replace state={{ catalogBackTo }}>
              {t('workspace.reader.readerPage.backToSeries')}
            </Link>
          </div>
        )}
        {chapter && readingLang !== activeLang && (
          <p className='pf-chapter-notice' role='status'>
            {t('workspace.reader.readerPage.editionFallback', {
              requested: languageName(readingLang),
              current: languageName(activeLang),
            })}
          </p>
        )}
        {chapter && <ChapterAiDisclosure chapter={chapter} variant='reader' />}
        {!pages.length && chapter?.isUnlocked === false && lockPanel(1)}
        {chapter && !pages.length && chapter.isUnlocked !== false && (
          <p className='pf-chapter-status'>{t('common.modals.chapterReader.noPages')}</p>
        )}
        {pages.length > 0 && chapter && (
          <>
            <div
              ref={scroll.pagesRef}
              className='pf-chapter-pages'
              onPointerDown={(event) => {
                const image = event.target instanceof HTMLImageElement;
                if (
                  !event.isPrimary ||
                  event.button !== 0 ||
                  !image ||
                  showChapters ||
                  (window.visualViewport?.scale ?? 1) > 1.01
                ) {
                  pointer.current = null;
                  return;
                }
                pointer.current = {
                  id: event.pointerId,
                  x: event.clientX,
                  y: event.clientY,
                  scrollTop: scroll.viewportRef.current?.scrollTop ?? 0,
                };
              }}
              onPointerCancel={() => {
                pointer.current = null;
              }}
              onPointerUp={(event) => {
                const start = pointer.current;
                pointer.current = null;
                if (
                  !start ||
                  start.id !== event.pointerId ||
                  !(event.target instanceof HTMLImageElement) ||
                  Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8 ||
                  Math.abs((scroll.viewportRef.current?.scrollTop ?? 0) - start.scrollTop) > 2 ||
                  Date.now() - scroll.lastScrollAt.current < 200 ||
                  (window.visualViewport?.scale ?? 1) > 1.01 ||
                  window.getSelection()?.isCollapsed === false ||
                  showChapters
                )
                  return;
                scroll.interact();
                scroll.setHeaderVisible((visible) => !visible);
              }}
            >
              {pages.map((page, i) => {
                const locked = isLocked(page);
                if (locked && i > 0 && isLocked(pages[i - 1]))
                  // Các trang khoá liền nhau chỉ hiện một khung; giữ phần tử rỗng để khớp thứ tự trang khi đo cuộn.
                  return <div key={page.id} data-collapsed='' />;
                const src = !locked && page.imageUrl ? pageUrl(page.imageUrl, activeLang) : null;
                return (
                  <div key={page.id} className='pf-manga-page' data-page-number={page.pageNumber}>
                    {src ? (
                      <MangaImage
                        key={src}
                        page={page}
                        src={src}
                        eager={i >= firstEager && i <= firstEager + 3}
                        update={scroll.update}
                      />
                    ) : locked ? (
                      lockPanel(page.pageNumber)
                    ) : (
                      <div className='pf-manga-placeholder'>
                        <BookOpen size={22} aria-hidden='true' />
                        {t('common.modals.chapterReader.noArtwork', { number: page.pageNumber })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <section
              className='pf-chapter-end'
              aria-labelledby={chapter.isUnlocked !== false ? 'pf-chapter-end-title' : undefined}
            >
              <div className='pf-chapter-end-grid'>
                {chapter.isUnlocked !== false && (
                  <>
                    <div className='pf-chapter-feature'>
                      <div className='pf-chapter-art'>
                        <SeriesCover
                          key={endCover}
                          title={chapter.seriesTitle}
                          coverUrl={endCover}
                          className='pf-chapter-cover'
                        />
                      </div>
                      <div className='pf-chapter-info'>
                        <div className='pf-chapter-tags'>
                          <h2 id='pf-chapter-end-title'>
                            {t('workspace.reader.readerPage.endTitle', {
                              number: chapter.chapterNumber,
                            })}
                          </h2>
                          {next && <span>{t('workspace.reader.readerPage.nextChapter')}</span>}
                        </div>
                        <p className='pf-chapter-next-title'>
                          {next
                            ? next.title || chapterLabel(next.chapterNumber)
                            : chapter.seriesTitle}
                        </p>
                        {next ? (
                          <p>
                            {chapter.seriesTitle} · {chapterLabel(next.chapterNumber)}
                          </p>
                        ) : (
                          chapterIndex >= 0 && <p>{t('workspace.reader.readerPage.endLatest')}</p>
                        )}
                        {next && (
                          <Pressable
                            className='pf-chapter-primary'
                            onClick={() => goToChapter(next.id)}
                          >
                            {t('workspace.reader.readerPage.nextChapterCta', {
                              number: next.chapterNumber,
                            })}
                            <ArrowRight size={18} aria-hidden='true' />
                          </Pressable>
                        )}
                        {!next &&
                          chapterIndex >= 0 &&
                          scroll.completed &&
                          (!isSignedIn || following !== null) && (
                            <Pressable
                              className={following ? 'pf-chapter-action' : 'pf-chapter-primary'}
                              disabled={followBusy}
                              aria-pressed={following ?? false}
                              onClick={() => void toggleFollow()}
                            >
                              {t(
                                following
                                  ? 'workspace.reader.catalog.following'
                                  : 'workspace.reader.catalog.follow',
                              )}
                            </Pressable>
                          )}
                        {followError && (
                          <p role='alert'>{t('errors.services.readerLibrary.updateFailed')}</p>
                        )}
                      </div>
                    </div>
                    <ChapterRatingStars
                      chapterId={chapter.id}
                      language={activeLang}
                      isSignedIn={isSignedIn}
                      onLogin={onLogin}
                    />
                  </>
                )}
                <div className='pf-chapter-more'>
                  {chapters.length > 0 && (
                    <Pressable onClick={() => setShowChapters(true)}>
                      <List size={18} aria-hidden='true' />
                      {t('workspace.reader.readerPage.chapterList')}
                    </Pressable>
                  )}
                  <Pressable onClick={readAgain}>
                    <RotateCcw size={18} aria-hidden='true' />
                    {t('workspace.reader.readerPage.readAgain')}
                  </Pressable>
                  <Pressable onClick={shareChapter}>
                    <Share2 size={18} aria-hidden='true' />
                    <span role='status'>
                      {t(
                        copied
                          ? 'workspace.reader.readerPage.linkCopied'
                          : 'workspace.reader.readerPage.share',
                      )}
                    </span>
                  </Pressable>
                  <Link to={backPath} replace state={{ catalogBackTo }}>
                    <ArrowLeft size={18} aria-hidden='true' />
                    {t('workspace.reader.readerPage.backToSeries')}
                  </Link>
                </div>
              </div>
            </section>
          </>
        )}
      </main>
      <Modal
        isOpen={showChapters}
        title={t('workspace.reader.readerPage.chapterList')}
        closeLabel={t('workspace.reader.readerPage.close')}
        onClose={() => setShowChapters(false)}
        initialFocusRef={currentChapterRef}
        size='sm'
      >
        <ol className='pf-chapter-list'>
          {chapters.map((item) => (
            <li key={item.id}>
              <Pressable
                ref={item.id === chapterId ? currentChapterRef : undefined}
                aria-current={item.id === chapterId ? 'true' : undefined}
                aria-label={chapterLabel(item.chapterNumber, item.title)}
                onClick={() =>
                  item.id === chapterId ? setShowChapters(false) : goToChapter(item.id)
                }
              >
                <strong>{chapterLabel(item.chapterNumber)}</strong>
                {item.title && <span>{item.title}</span>}
              </Pressable>
            </li>
          ))}
        </ol>
      </Modal>
      <UnlockEditionModal
        target={unlockTarget}
        isSignedIn={isSignedIn}
        onClose={() => setUnlockTarget(null)}
        onChanged={() => {
          keepCurrentPosition();
          setReloadKey((value) => value + 1);
        }}
        onLogin={onLogin}
        onTopup={(shortfall) => {
          if (!unlockTarget) return;
          const params = new URLSearchParams({
            amount: String(shortfall),
            chapter: unlockTarget.chapterId,
            lang: unlockTarget.language,
            page: String(unlockTarget.page),
          });
          navigate('/catalog/wallet?' + params, { state: { catalogBackTo } });
        }}
      />
    </div>
  );
};
