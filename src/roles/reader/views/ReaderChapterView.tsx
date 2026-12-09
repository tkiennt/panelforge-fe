import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { TransformComponent, TransformWrapper } from 'react-zoom-pan-pinch';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Columns,
  Eye,
  EyeOff,
  Keyboard,
  ListOrdered,
  Lock,
  Maximize2,
  Minimize2,
  MoveHorizontal,
  MoveVertical,
  RefreshCw,
  Rows,
  SlidersHorizontal,
} from 'lucide-react';
import { Modal, Spinner } from '@/shared/ui';
import {
  catalogService,
  resolveCatalogImageUrl,
  type PublicChapterDto,
  type PublicChapterReadDto,
  type PublicPageReadDto,
} from '@/services/catalog.service';
import { readerLibraryService } from '@/services/readerLibrary.service';
import { formatContentLanguageName } from '@/shared/lib/multilingual';
import { useContentLanguageName } from '@/services/language.service';
import { useTranslation } from '@/lib/i18n';
import { UnlockEditionModal, type UnlockTarget } from '../components/UnlockEditionModal';
import { ChapterRatingStars } from '../components/ChapterRatingStars';
import { useReadHeartbeat } from '@/hooks/useReadHeartbeat';
import { catalogBackPath, catalogReadPath, catalogSeriesPath } from '../readerPaths';
import { ORIGINAL_READER_LANGUAGE, readReaderLanguage } from '../readerLanguage';
import './reader-chapter.css';

type ViewMode = 'single' | 'vertical';
type FitMode = 'height' | 'width';

const VIEW_MODE_KEY = 'reader_view_mode';
const FIT_MODE_KEY = 'reader_fit_mode';
const PROGRESS_SAVE_DELAY_MS = 1000;
const PRELOAD_AHEAD = 2;

const readPref = <T extends string>(key: string, allowed: readonly T[]): T | null => {
  try {
    const value = localStorage.getItem(key);
    return value && (allowed as readonly string[]).includes(value) ? (value as T) : null;
  } catch {
    return null;
  }
};

const writePref = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Trình duyệt chặn lưu trữ: chỉ áp dụng cho phiên hiện tại.
  }
};

const isLockedPage = (p?: PublicPageReadDto | null) =>
  !!p && !!p.isLocked && p.isUnlocked === false;

const pageUrl = (url?: string | null, lang?: string) => {
  if (!url || !url.trim()) return null;
  const resolved = resolveCatalogImageUrl(url);
  if (!lang || /[?&]lang=/i.test(resolved)) return resolved;
  const separator = resolved.includes('?') ? '&' : '?';
  return `${resolved}${separator}lang=${encodeURIComponent(lang)}`;
};

const ReaderPageImage = ({
  vertical,
  className,
  ...props
}: React.ImgHTMLAttributes<HTMLImageElement> & { vertical?: boolean }) => {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  if (failed) {
    return (
      <div className='flex min-h-48 w-[min(36rem,90vw)] max-w-full flex-col items-center justify-center gap-2 bg-stone-900 p-4 text-center text-stone-300'>
        <p className='text-sm'>
          {t('common.modals.chapterReader.imageLoadError', { page: props.alt })}
        </p>
        <button
          type='button'
          onClick={(event) => {
            event.stopPropagation();
            setFailed(false);
          }}
          className='relative z-20 rounded-full bg-stone-800 px-4 py-2 text-xs text-white hover:bg-stone-700'
        >
          {t('workspace.reader.catalog.retry')}
        </button>
      </div>
    );
  }
  return (
    <img
      {...props}
      className={`${className ?? ''}${vertical && !loaded ? ' min-h-[min(125vw,75dvh)]' : ''}`}
      onLoad={() => setLoaded(true)}
      onError={() => setFailed(true)}
    />
  );
};

interface ReaderChapterViewProps {
  isSignedIn: boolean;
  onLogin: () => void;
}

/**
 * Trình đọc chương của độc giả (`/catalog/read/:chapterId?lang=&page=`): trang toàn màn hình riêng.
 * Lật trang / cuộn dọc, ẩn hiện thanh công cụ, chuyển chương, lưu tiến độ (BR-32), mở khóa ấn bản (BR-33).
 */
export const ReaderChapterView: React.FC<ReaderChapterViewProps> = ({ isSignedIn, onLogin }) => {
  const { chapterId = '' } = useParams<{ chapterId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const catalogBackTo = catalogBackPath(useLocation().state);
  const { t, lang: uiLang } = useTranslation();
  const catalogLanguageName = useContentLanguageName(uiLang);
  const languageName = (code: string) =>
    catalogLanguageName(code) ?? formatContentLanguageName(code, uiLang);

  const langParam = searchParams.get('lang');
  const requestedPage = Number(searchParams.get('page'));
  const pageParam = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  const readingLang = langParam?.trim().toLowerCase() || readReaderLanguage();
  const [data, setData] = useState<PublicChapterReadDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [chapters, setChapters] = useState<PublicChapterDto[]>([]);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [viewMode, setViewMode] = useState<ViewMode>('single');
  const [fitMode, setFitMode] = useState<FitMode>(
    () => readPref<FitMode>(FIT_MODE_KEY, ['height', 'width']) ?? 'height',
  );
  const [chromeVisible, setChromeVisible] = useState(true);
  const [showEnd, setShowEnd] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [unlockTarget, setUnlockTarget] = useState<(UnlockTarget & { page: number }) | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const settingsRef = useRef<HTMLDivElement>(null);
  const settingsToggleRef = useRef<HTMLButtonElement>(null);
  const hideControlsRef = useRef<HTMLButtonElement>(null);
  const showControlsRef = useRef<HTMLButtonElement>(null);
  const restoreControlsFocus = useRef(false);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  /** Trang cần cuộn tới sau khi vẽ xong chế độ cuộn dọc (tiếp tục đọc / kéo thanh trang). */
  const pendingScrollIndex = useRef<number | null>(null);
  const tRef = useRef(t);
  tRef.current = t;
  const loadedKey = useRef<string | null>(null);
  const loadedChapterId = useRef<string | null>(null);

  // ─── Tải chương ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!chapterId) return;
    let mounted = true;
    setLoading(true);
    setError(null);
    const key = `${chapterId}|${readingLang}`;
    const isNewChapter = loadedKey.current !== key;

    catalogService
      .getPublicChapter(chapterId, readingLang)
      .catch((cause: unknown) => {
        if (
          mounted &&
          readingLang !== ORIGINAL_READER_LANGUAGE &&
          cause instanceof Error &&
          'code' in cause &&
          cause.code === 'EDITION_NOT_PUBLISHED'
        ) {
          return catalogService.getPublicChapter(chapterId, ORIGINAL_READER_LANGUAGE);
        }
        throw cause;
      })
      .then((res) => {
        if (!mounted) return;
        setData(res);
        // Mở khóa xong (reloadKey) thì giữ nguyên trang và chế độ đang đọc.
        if (isNewChapter) {
          loadedKey.current = key;
          const sameChapter = loadedChapterId.current === chapterId;
          loadedChapterId.current = chapterId;
          const savedMode = readPref<ViewMode>(VIEW_MODE_KEY, ['single', 'vertical']);
          const mode: ViewMode = sameChapter
            ? viewMode
            : res.readingDirection === 'Vertical'
              ? 'vertical'
              : (savedMode ?? 'single');
          const match = res.pages.findIndex((page) => page.pageNumber >= pageParam);
          const start = match < 0 ? Math.max(res.pages.length - 1, 0) : match;
          setViewMode(mode);
          setCurrentPageIndex(start);
          setShowEnd(false);
          setShowSettings(false);
          setShowShortcuts(false);
          setChromeVisible(true);
          pendingScrollIndex.current = mode === 'vertical' ? start : null;
          if (mode === 'single' && scrollRef.current) scrollRef.current.scrollTop = 0;
        } else {
          setCurrentPageIndex((index) => Math.min(index, Math.max(res.pages.length - 1, 0)));
          if (scrollRef.current && viewMode === 'vertical') {
            pendingScrollIndex.current = Math.min(
              currentPageIndex,
              Math.max(res.pages.length - 1, 0),
            );
          }
        }
        setLoading(false);
      })
      .catch((err) => {
        if (!mounted) return;
        setError(err?.message || tRef.current('common.modals.chapterReader.notReadyError'));
        setLoading(false);
      });

    return () => {
      mounted = false;
    };
    // Vị trí trang và chế độ đọc chỉ dùng cho lần mở hoặc tải lại hiện tại.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterId, readingLang, reloadKey]);

  const activeLang = data?.language ?? data?.currentLanguage ?? readingLang;
  const seriesId = data?.seriesId;

  // Danh sách chương của bộ truyện để chuyển chương trước / sau.
  useEffect(() => {
    if (!seriesId) return;
    let active = true;
    catalogService
      .getPublicSeriesDetail(seriesId, activeLang)
      .then((detail) => {
        if (!active) return;
        setChapters([...detail.chapters].sort((a, b) => a.chapterNumber - b.chapterNumber));
      })
      .catch(() => active && setChapters([]));
    return () => {
      active = false;
    };
  }, [seriesId, activeLang]);

  useEffect(() => {
    if (!data) return;
    const previousTitle = document.title;
    document.title = `${data.seriesTitle} · ${tRef.current(
      'common.modals.chapterReader.chapterLabel',
      { number: data.chapterNumber },
    )}`;
    return () => {
      document.title = previousTitle;
    };
  }, [data]);

  // Một lượt đọc cho mỗi (chương, ngôn ngữ) đọc được (BR-32).
  const viewedKeys = useRef(new Set<string>());
  useEffect(() => {
    if (!data || loadedKey.current !== `${chapterId}|${readingLang}` || data.isUnlocked === false)
      return;
    const viewKey = `${data.id}|${activeLang}`;
    if (viewedKeys.current.has(viewKey)) return;
    viewedKeys.current.add(viewKey);
    catalogService.recordChapterView(data.id, activeLang).catch(() => undefined);
  }, [data, readingLang, chapterId, activeLang]);

  // Beacon đọc: tỷ lệ đọc hết, thời gian đọc, nền tảng (RDR-03).
  useReadHeartbeat({
    chapterId: data?.id,
    language: activeLang,
    pageIndex: currentPageIndex,
    totalPages: data?.pages.length ?? 0,
    enabled: !loading && !!data && data.pages.length > 0,
  });

  const pendingProgress = useRef<(() => void) | null>(null);
  const flushProgress = useCallback(() => {
    const save = pendingProgress.current;
    pendingProgress.current = null;
    save?.();
  }, []);
  useEffect(() => () => flushProgress(), [flushProgress]);

  // Gộp lần lật/cuộn liên tiếp và lưu ngay khi rời Reader.
  useEffect(() => {
    if (!isSignedIn || loading || error || !data || data.pages.length === 0) return;
    if (loadedKey.current !== `${chapterId}|${readingLang}`) return;
    const page = data.pages[Math.min(currentPageIndex, data.pages.length - 1)];
    const readAt = new Date().toISOString();
    pendingProgress.current = () => {
      readerLibraryService
        .saveProgress({
          seriesId: data.seriesId,
          chapterId: data.id,
          chapterNumber: data.chapterNumber,
          lastPageNumber: page?.pageNumber ?? currentPageIndex + 1,
          totalPages: data.pages.length,
          language: activeLang,
          readAt,
        })
        .catch(() => undefined);
    };
    const timer = window.setTimeout(flushProgress, PROGRESS_SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [
    isSignedIn,
    loading,
    error,
    data,
    chapterId,
    currentPageIndex,
    readingLang,
    activeLang,
    flushProgress,
  ]);

  const totalPages = data?.pages.length ?? 0;
  const isRTL = data?.readingDirection === 'RightToLeft';
  const ready = !loading && !error && !!data && totalPages > 0;

  const chapterIndex = chapters.findIndex((c) => c.id === (data?.id ?? chapterId));
  const prevChapter = chapterIndex > 0 ? chapters[chapterIndex - 1] : null;
  const nextChapter =
    chapterIndex >= 0 && chapterIndex < chapters.length - 1 ? chapters[chapterIndex + 1] : null;

  const goToChapter = useCallback(
    (target: PublicChapterDto | null) => {
      if (!target) return;
      navigate(catalogReadPath(target.id, { lang: readingLang }), { state: { catalogBackTo } });
    },
    [navigate, readingLang, catalogBackTo],
  );

  const backToSeries = useCallback(() => {
    if (seriesId) {
      navigate(catalogSeriesPath(seriesId, readingLang), {
        replace: true,
        state: { catalogBackTo },
      });
    } else {
      navigate(catalogBackTo, { replace: true });
    }
  }, [navigate, seriesId, readingLang, catalogBackTo]);

  // ─── Điều hướng trang ───────────────────────────────────────────────────
  const scrollToPage = useCallback((index: number, smooth = true) => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    pageRefs.current[index]?.scrollIntoView?.({
      behavior: smooth && !reduced ? 'smooth' : 'auto',
      block: 'start',
    });
  }, []);

  const goToPage = useCallback(
    (index: number) => {
      if (totalPages === 0) return;
      const clamped = Math.min(Math.max(index, 0), totalPages - 1);
      setShowEnd(false);
      setCurrentPageIndex(clamped);
      if (viewMode === 'vertical') scrollToPage(clamped);
      else if (scrollRef.current) scrollRef.current.scrollTop = 0;
    },
    [totalPages, viewMode, scrollToPage],
  );

  const handleNext = useCallback(() => {
    if (showEnd) {
      goToChapter(nextChapter);
      return;
    }
    if (currentPageIndex < totalPages - 1) goToPage(currentPageIndex + 1);
    else setShowEnd(true);
  }, [showEnd, currentPageIndex, totalPages, goToPage, goToChapter, nextChapter]);

  const handlePrev = useCallback(() => {
    if (showEnd) {
      setShowEnd(false);
      return;
    }
    if (currentPageIndex > 0) goToPage(currentPageIndex - 1);
    else goToChapter(prevChapter);
  }, [showEnd, currentPageIndex, goToPage, goToChapter, prevChapter]);

  const flipLeft = isRTL ? handleNext : handlePrev;
  const flipRight = isRTL ? handlePrev : handleNext;

  const toggleControls = (restoreFocus = false) => {
    restoreControlsFocus.current = restoreFocus;
    setShowSettings(false);
    setShowShortcuts(false);
    setChromeVisible((visible) => !visible);
  };

  useLayoutEffect(() => {
    if (!restoreControlsFocus.current) return;
    restoreControlsFocus.current = false;
    (chromeVisible ? hideControlsRef.current : showControlsRef.current)?.focus();
  }, [chromeVisible]);

  useEffect(() => {
    if (!showSettings) return;
    const closeOutside = (event: PointerEvent) => {
      if (!settingsRef.current?.contains(event.target as Node)) {
        setShowSettings(false);
        setShowShortcuts(false);
      }
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [showSettings]);

  // Xem trước ảnh các trang kế tiếp để lật không phải chờ.
  useEffect(() => {
    if (!ready || viewMode !== 'single' || !data) return;
    for (const offset of [-1, 1, PRELOAD_AHEAD]) {
      const url = pageUrl(data.pages[currentPageIndex + offset]?.imageUrl, activeLang);
      if (url) new Image().src = url;
    }
  }, [ready, viewMode, data, currentPageIndex, activeLang]);

  const restoredScrollTop = useRef<number | null>(null);
  useLayoutEffect(() => {
    const viewport = scrollRef.current;
    const target = pendingScrollIndex.current;
    if (!ready || viewMode !== 'vertical' || !viewport || target === null) return;
    pendingScrollIndex.current = null;
    scrollToPage(target, false);
    restoredScrollTop.current = viewport.scrollTop;
  }, [ready, viewMode, data, scrollToPage]);

  const handleScroll = () => {
    const viewport = scrollRef.current;
    if (!ready || viewMode !== 'vertical' || !viewport) return;
    const top = viewport.scrollTop;
    if (top === restoredScrollTop.current) return;
    restoredScrollTop.current = null;
    const center = viewport.getBoundingClientRect().top + viewport.clientHeight / 2;
    const index = pageRefs.current
      .slice(0, totalPages)
      .findIndex((page) => (page?.getBoundingClientRect().bottom ?? 0) > center);
    if (index >= 0) setCurrentPageIndex(index);
  };

  const changeViewMode = (mode: ViewMode) => {
    setViewMode(mode);
    writePref(VIEW_MODE_KEY, mode);
    setShowEnd(false);
    pendingScrollIndex.current = mode === 'vertical' ? currentPageIndex : null;
    if (mode === 'single' && scrollRef.current) scrollRef.current.scrollTop = 0;
  };

  const changeFitMode = (mode: FitMode) => {
    setFitMode(mode);
    writePref(FIT_MODE_KEY, mode);
  };

  useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  }, []);

  // ─── Phím tắt ───────────────────────────────────────────────────────────
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (unlockTarget || showEnd || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      const key = e.key;
      if (key === 'Escape') {
        if (showShortcuts) setShowShortcuts(false);
        else if (showSettings) {
          setShowSettings(false);
          settingsToggleRef.current?.focus();
        } else if (!chromeVisible) toggleControls(true);
        else if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
        else if (!document.fullscreenElement) backToSeries();
        return;
      }
      if (showSettings || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (key === ' ' && (tag === 'BUTTON' || tag === 'A')) return;
      if (key === 'f' || key === 'F') return toggleFullscreen();
      if (key === 'v' || key === 'V')
        return changeViewMode(viewMode === 'single' ? 'vertical' : 'single');
      if (key === 'h' || key === 'H') return toggleControls(true);
      if (key === '?') {
        setChromeVisible(true);
        setShowSettings(true);
        setShowShortcuts(true);
        return;
      }
      if (key === '[') return goToChapter(prevChapter);
      if (key === ']') return goToChapter(nextChapter);
      if (viewMode !== 'single' || !ready) return;
      if (key === 'ArrowRight') {
        e.preventDefault();
        flipRight();
      } else if (key === 'ArrowLeft') {
        e.preventDefault();
        flipLeft();
      } else if (key === ' ' || key === 'PageDown') {
        e.preventDefault();
        if (e.shiftKey) handlePrev();
        else handleNext();
      } else if (key === 'PageUp') {
        e.preventDefault();
        handlePrev();
      } else if (key === 'Home') {
        e.preventDefault();
        goToPage(0);
      } else if (key === 'End') {
        e.preventDefault();
        goToPage(totalPages - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // ─── Khối hiển thị ──────────────────────────────────────────────────────
  const priceText = (vnd: number) =>
    new Intl.NumberFormat(uiLang, {
      style: 'currency',
      currency: 'VND',
      maximumFractionDigits: 0,
    }).format(vnd);

  const lockedPanel = (compact: boolean, page: number) => (
    <div
      className={`flex flex-col items-center justify-center gap-3 rounded-lg border border-stone-800 bg-stone-900 px-6 text-center ${
        compact ? 'w-full aspect-[2/3]' : 'w-[min(36rem,90vw)] aspect-[2/3]'
      }`}
    >
      <Lock className='w-8 h-8 text-amber-400' aria-hidden='true' />
      <p className='text-sm font-semibold text-white'>
        {t('common.modals.chapterReader.lockedTitle')}
      </p>
      <p className='max-w-xs text-xs text-stone-400'>
        {t('common.modals.chapterReader.lockedDesc')}
      </p>
      {data && (
        <button
          type='button'
          onClick={() =>
            setUnlockTarget({
              chapterId: data.id,
              language: activeLang,
              priceVnd: data.priceVnd ?? 0,
              page,
            })
          }
          className='btn-cta-primary rounded-full px-4 py-2 text-xs font-semibold'
        >
          {t('common.modals.chapterReader.unlockBtn', { price: priceText(data.priceVnd ?? 0) })}
        </button>
      )}
    </div>
  );

  const emptyPage = (number: number, compact: boolean) => (
    <div
      className={`flex flex-col items-center justify-center gap-2 rounded-lg border border-stone-800 bg-stone-900 text-stone-500 ${
        compact ? 'w-full aspect-[2/3]' : 'w-[min(36rem,90vw)] aspect-[2/3]'
      }`}
    >
      <BookOpen className='w-10 h-10 opacity-30' aria-hidden='true' />
      <span className='font-mono text-xs'>
        {t('common.modals.chapterReader.noArtwork', { number })}
      </span>
    </div>
  );

  const endCard = (inline: boolean) =>
    data && (
      <div
        className={
          inline
            ? 'mx-auto my-10 w-full max-w-md rounded-2xl border border-stone-800 bg-stone-900/95 p-6 text-center shadow-2xl'
            : 'text-center'
        }
      >
        {inline && (
          <>
            <p className='text-xs font-semibold text-studio-accent'>{data.seriesTitle}</p>
            <h2 className='mt-1 font-serif text-2xl font-bold text-white'>
              {t('workspace.reader.readerPage.endTitle', { number: data.chapterNumber })}
            </h2>
          </>
        )}
        <ChapterRatingStars
          chapterId={data.id}
          language={activeLang}
          isSignedIn={isSignedIn}
          onLogin={onLogin}
        />
        {nextChapter ? (
          <>
            <p className='mt-2 text-sm text-stone-400'>
              {t('common.modals.chapterReader.chapterLabel', { number: nextChapter.chapterNumber })}
              {nextChapter.title ? ` · ${nextChapter.title}` : ''}
            </p>
            <button
              type='button'
              onClick={() => goToChapter(nextChapter)}
              className='btn-cta-primary mt-5 inline-flex w-full items-center justify-center gap-1.5 rounded-full px-5 py-2.5 text-sm font-semibold'
            >
              {t('workspace.reader.readerPage.nextChapterCta', {
                number: nextChapter.chapterNumber,
              })}
              <ChevronRight className='w-4 h-4' aria-hidden='true' />
            </button>
          </>
        ) : (
          <p className='mt-2 text-sm text-stone-400'>
            {t('workspace.reader.readerPage.endLatest')}
          </p>
        )}
        <div className='mt-3 flex gap-2'>
          {!inline && (
            <button
              type='button'
              onClick={() => setShowEnd(false)}
              className='flex-1 rounded-full border border-stone-700 px-4 py-2 text-xs font-semibold text-stone-200 hover:bg-stone-800'
            >
              {t('workspace.reader.readerPage.rereadLastPage')}
            </button>
          )}
          <button
            type='button'
            onClick={backToSeries}
            className='flex-1 rounded-full border border-stone-700 px-4 py-2 text-xs font-semibold text-stone-200 hover:bg-stone-800'
          >
            {t('workspace.reader.readerPage.backToSeries')}
          </button>
        </div>
      </div>
    );

  const iconBtn =
    'grid size-10 shrink-0 place-items-center rounded-lg text-stone-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:outline-offset-2 disabled:opacity-30';
  const chapterSelect = chapters.length > 0 && (
    <label className='relative min-w-0'>
      <span className='sr-only'>{t('workspace.reader.readerPage.chapterSelect')}</span>
      <ListOrdered
        className='pointer-events-none absolute left-2.5 top-1/2 w-3.5 h-3.5 -translate-y-1/2 text-stone-400'
        aria-hidden='true'
      />
      <select
        value={data?.id ?? chapterId}
        onChange={(e) => goToChapter(chapters.find((c) => c.id === e.target.value) ?? null)}
        className='h-9 w-full max-w-[16rem] cursor-pointer appearance-none truncate rounded-lg border border-white/10 bg-white/5 pl-8 pr-3 text-xs text-white hover:bg-white/10 focus:border-orange-500 focus:outline-none'
      >
        {chapters.map((c) => (
          <option key={c.id} value={c.id} className='bg-stone-900'>
            {t('common.modals.chapterReader.chapterLabel', { number: c.chapterNumber })}
            {c.title ? ` · ${c.title}` : ''}
          </option>
        ))}
      </select>
    </label>
  );

  const chapterNav = (
    <div className='flex min-w-0 items-center gap-1'>
      <button
        type='button'
        onClick={() => goToChapter(prevChapter)}
        disabled={!prevChapter}
        className={iconBtn}
        title={`${t('workspace.reader.readerPage.prevChapter')} ([)`}
        aria-label={t('workspace.reader.readerPage.prevChapter')}
      >
        <ChevronLeft className='w-4 h-4' />
      </button>
      {chapterSelect}
      <button
        type='button'
        onClick={() => goToChapter(nextChapter)}
        disabled={!nextChapter}
        className={iconBtn}
        title={`${t('workspace.reader.readerPage.nextChapter')} (])`}
        aria-label={t('workspace.reader.readerPage.nextChapter')}
      >
        <ChevronRight className='w-4 h-4' />
      </button>
    </div>
  );

  const unavailableEdition = !loading && !!data && readingLang !== activeLang;
  const currentPage = data?.pages[currentPageIndex];
  const currentPageUrl = pageUrl(currentPage?.imageUrl, activeLang);
  const pageLabel = t('workspace.reader.catalog.pageOf', {
    page: currentPageIndex + 1,
    total: totalPages,
  });
  const nextPageLabel =
    currentPageIndex === totalPages - 1 && data
      ? t('workspace.reader.readerPage.endTitle', { number: data.chapterNumber })
      : t('workspace.reader.catalog.nextPage');
  const modeLabel = t(
    viewMode === 'single'
      ? 'common.modals.chapterReader.switchVerticalTitle'
      : 'common.modals.chapterReader.switchSingleTitle',
  );
  const fitLabel = t(
    fitMode === 'height'
      ? 'common.modals.chapterReader.fitWidthTitle'
      : 'common.modals.chapterReader.fitHeightTitle',
  );

  const shortcuts: [string, string][] = [
    [isRTL ? '→ / ←' : '← / →', t('workspace.reader.readerPage.shortcutFlip')],
    ['Space', t('workspace.reader.readerPage.shortcutNext')],
    ['[ / ]', t('workspace.reader.readerPage.shortcutChapter')],
    ['V', t('workspace.reader.readerPage.shortcutMode')],
    ['F', t('workspace.reader.readerPage.shortcutFullscreen')],
    ['H', t('workspace.reader.readerPage.shortcutChrome')],
    ['Esc', t('workspace.reader.readerPage.shortcutBack')],
  ];

  return (
    <div className='pf-chapter-reader fixed inset-x-0 inset-y-0 z-0 flex select-none flex-col bg-canvas-deep text-paper-canvas'>
      {chromeVisible ? (
        <header className='pf-chapter-header relative z-40 shrink-0 border-b border-white/10 bg-canvas-deep'>
          <div className='flex min-h-14 items-center gap-1.5 px-2 sm:gap-3 sm:px-4'>
            <button
              type='button'
              onClick={backToSeries}
              className={iconBtn}
              aria-label={t('workspace.reader.readerPage.backToSeries')}
              title={t('workspace.reader.readerPage.backToSeries')}
            >
              <ArrowLeft size={20} aria-hidden='true' />
            </button>
            <div className='min-w-0 flex-1'>
              {seriesId ? (
                <Link
                  to={catalogSeriesPath(seriesId, readingLang)}
                  replace
                  state={{ catalogBackTo }}
                  className='block truncate text-sm font-bold text-white hover:text-orange-300'
                >
                  {data?.seriesTitle}
                </Link>
              ) : (
                <p className='truncate text-sm font-bold text-white'>
                  {t('common.modals.chapterReader.loadingSeries')}
                </p>
              )}
              {data && (
                <p className='truncate text-xs text-stone-400'>
                  {t('common.modals.chapterReader.chapterLabel', { number: data.chapterNumber })}
                  {data.title ? ' · ' + data.title : ''}
                </p>
              )}
            </div>
            {ready && (
              <button
                type='button'
                onClick={() => changeViewMode(viewMode === 'single' ? 'vertical' : 'single')}
                className={iconBtn}
                title={modeLabel}
                aria-label={modeLabel}
                aria-pressed={viewMode === 'vertical'}
              >
                {viewMode === 'single' ? (
                  <Rows size={18} aria-hidden='true' />
                ) : (
                  <Columns size={18} aria-hidden='true' />
                )}
              </button>
            )}
            <button
              type='button'
              ref={hideControlsRef}
              className={iconBtn}
              onClick={() => toggleControls(true)}
              aria-label={t('workspace.reader.readerPage.hideControls')}
              title={t('workspace.reader.readerPage.hideControls')}
            >
              <EyeOff size={18} aria-hidden='true' />
            </button>
            <div className='relative' ref={settingsRef}>
              <button
                type='button'
                ref={settingsToggleRef}
                className={iconBtn}
                onClick={() => {
                  setShowSettings((value) => !value);
                  setShowShortcuts(false);
                }}
                aria-label={t('workspace.reader.readerPage.settings')}
                title={t('workspace.reader.readerPage.settings')}
                aria-expanded={showSettings}
                aria-controls={showSettings ? 'pf-chapter-settings' : undefined}
              >
                <SlidersHorizontal size={18} aria-hidden='true' />
              </button>
              {showSettings && (
                <section
                  id='pf-chapter-settings'
                  className='pf-chapter-settings absolute right-0 top-full mt-2 grid gap-3 rounded-xl border border-white/10 bg-stone-900 p-3 shadow-2xl'
                  aria-label={t('workspace.reader.readerPage.settings')}
                >
                  {chapters.length > 0 && (
                    <div className='grid gap-1'>
                      <span className='text-xs text-stone-300'>
                        {t('workspace.reader.readerPage.chapterSelect')}
                      </span>
                      {chapterNav}
                    </div>
                  )}
                  {ready && viewMode === 'single' && (
                    <button
                      type='button'
                      className='pf-chapter-option'
                      onClick={() => changeFitMode(fitMode === 'height' ? 'width' : 'height')}
                    >
                      {fitMode === 'height' ? (
                        <MoveHorizontal size={16} aria-hidden='true' />
                      ) : (
                        <MoveVertical size={16} aria-hidden='true' />
                      )}
                      {fitLabel}
                    </button>
                  )}
                  <button type='button' className='pf-chapter-option' onClick={toggleFullscreen}>
                    {isFullscreen ? (
                      <Minimize2 size={16} aria-hidden='true' />
                    ) : (
                      <Maximize2 size={16} aria-hidden='true' />
                    )}
                    {t('common.modals.chapterReader.fullscreen')}
                  </button>
                  <button
                    type='button'
                    className='pf-chapter-option'
                    onClick={() => setShowShortcuts((value) => !value)}
                    aria-expanded={showShortcuts}
                  >
                    <Keyboard size={16} aria-hidden='true' />
                    {t('workspace.reader.readerPage.shortcuts')}
                  </button>
                  {showShortcuts && (
                    <dl className='space-y-1.5 border-t border-white/10 pt-3'>
                      {shortcuts.map(([keys, label]) => (
                        <div key={keys} className='flex items-center justify-between gap-3 text-xs'>
                          <dt className='text-stone-300'>{label}</dt>
                          <dd>
                            <kbd className='whitespace-nowrap rounded border border-white/15 bg-white/5 px-1.5 py-0.5 font-mono text-stone-200'>
                              {keys}
                            </kbd>
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </section>
              )}
            </div>
          </div>
          {unavailableEdition && (
            <p
              role='status'
              className='border-t border-white/10 px-3 py-1.5 text-xs text-stone-300'
            >
              {t('workspace.reader.readerPage.editionFallback', {
                requested: languageName(readingLang),
                current: languageName(activeLang),
              })}
            </p>
          )}
        </header>
      ) : (
        <button
          type='button'
          ref={showControlsRef}
          onClick={() => toggleControls(true)}
          className={
            'pf-chapter-show-controls absolute z-40 border border-white/15 bg-canvas-deep/90 shadow-lg ' +
            iconBtn
          }
          aria-label={t('workspace.reader.readerPage.showControls')}
          title={t('workspace.reader.readerPage.showControls')}
        >
          <Eye size={18} aria-hidden='true' />
        </button>
      )}

      <main
        ref={scrollRef}
        onScroll={handleScroll}
        className='pf-chapter-stage custom-scrollbar min-h-0 w-full flex-1 overflow-auto'
      >
        {loading && (
          <div className='flex h-full flex-col items-center justify-center gap-3 text-stone-400'>
            <Spinner size='xl' tone='brand' />
            <span className='font-mono text-xs'>
              {t('common.modals.chapterReader.loadingChapter')}
            </span>
          </div>
        )}

        {error && (
          <div className='flex h-full items-center justify-center p-4'>
            <div className='max-w-md space-y-3 rounded-2xl border border-rose-900/60 bg-stone-900 p-6 text-center shadow-2xl'>
              <AlertCircle className='mx-auto w-10 h-10 text-rose-500' />
              <h1 className='text-base font-bold text-rose-400'>
                {t('common.modals.chapterReader.errorHeading')}
              </h1>
              <p className='text-xs leading-relaxed text-stone-400'>{error}</p>
              <div className='flex justify-center gap-2'>
                <button
                  type='button'
                  onClick={() => setReloadKey((k) => k + 1)}
                  className='inline-flex items-center gap-1.5 rounded-full bg-stone-800 px-4 py-2 text-xs font-semibold text-white hover:bg-stone-700'
                >
                  <RefreshCw className='w-3.5 h-3.5' aria-hidden='true' />
                  {t('workspace.reader.catalog.retry')}
                </button>
                <button
                  type='button'
                  onClick={backToSeries}
                  className='rounded-full bg-stone-800 px-4 py-2 text-xs font-semibold text-white hover:bg-stone-700'
                >
                  {t('workspace.reader.readerPage.backToSeries')}
                </button>
              </div>
            </div>
          </div>
        )}

        {!loading && !error && data && totalPages === 0 && (
          <div className='flex h-full flex-col items-center justify-center gap-2 text-stone-400'>
            <BookOpen className='w-8 h-8 opacity-40' />
            <p className='text-xs'>{t('common.modals.chapterReader.noPages')}</p>
          </div>
        )}

        {ready && viewMode === 'single' && (
          <div className='pf-chapter-page-frame flex min-h-full'>
            <div className='relative m-auto'>
              {currentPageUrl ? (
                <TransformWrapper
                  key={currentPageUrl}
                  initialScale={1}
                  minScale={1}
                  maxScale={4}
                  centerOnInit
                  wheel={{ step: 0.1, activationKeys: ['Control'] }}
                  doubleClick={{ mode: 'toggle' }}
                >
                  {({ resetTransform, state }) => (
                    <div>
                      <div
                        onTouchStart={(event) => {
                          const point = event.touches[0];
                          swipeStart.current =
                            event.touches.length === 1 && state.scale === 1 && point
                              ? { x: point.clientX, y: point.clientY }
                              : null;
                        }}
                        onTouchCancel={() => {
                          swipeStart.current = null;
                        }}
                        onTouchEnd={(event) => {
                          const start = swipeStart.current;
                          const point = event.changedTouches[0];
                          swipeStart.current = null;
                          if (!start || !point || event.touches.length || state.scale !== 1) return;
                          const dx = point.clientX - start.x;
                          const dy = point.clientY - start.y;
                          if (Math.abs(dx) < 55 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
                          if (dx > 0) flipLeft();
                          else flipRight();
                        }}
                      >
                        <TransformComponent
                          wrapperClass='!w-auto !h-auto'
                          contentClass='flex items-center justify-center'
                        >
                          <ReaderPageImage
                            src={currentPageUrl}
                            alt={t('common.modals.chapterReader.pageAlt', {
                              number: currentPage?.pageNumber ?? currentPageIndex + 1,
                            })}
                            draggable={false}
                            className={
                              'pf-chapter-image block bg-studio-paper-pure shadow-2xl ' +
                              (fitMode === 'height'
                                ? 'pf-chapter-fit-height'
                                : 'pf-chapter-fit-width')
                            }
                          />
                        </TransformComponent>
                      </div>
                      {state.scale !== 1 && (
                        <div className='pf-chapter-zoom fixed z-30 flex items-center gap-2 rounded-md border border-stone-700 bg-stone-900/90 px-2 py-1 font-mono text-xs text-white shadow-lg'>
                          <span>{Math.round(state.scale * 100)}%</span>
                          <button
                            type='button'
                            onClick={() => resetTransform()}
                            className='ml-1 underline hover:text-orange-400'
                          >
                            {t('common.modals.chapterReader.resetZoom')}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </TransformWrapper>
              ) : isLockedPage(currentPage) ? (
                lockedPanel(false, currentPage?.pageNumber ?? currentPageIndex + 1)
              ) : (
                emptyPage(currentPage?.pageNumber ?? currentPageIndex + 1, false)
              )}
            </div>
          </div>
        )}

        {/* Cuộn dọc (webtoon) */}
        {ready && viewMode === 'vertical' && (
          <div className='mx-auto flex w-full max-w-3xl flex-col'>
            {data.pages.map((p, i) => {
              const url = pageUrl(p.imageUrl, activeLang);
              return (
                <div
                  key={p.id}
                  data-index={i}
                  ref={(el) => {
                    pageRefs.current[i] = el;
                  }}
                >
                  {url ? (
                    <ReaderPageImage
                      key={url}
                      vertical
                      src={url}
                      alt={t('common.modals.chapterReader.pageAlt', { number: p.pageNumber })}
                      loading={Math.abs(i - currentPageIndex) <= 2 ? 'eager' : 'lazy'}
                      draggable={false}
                      className='block h-auto w-full bg-stone-900'
                    />
                  ) : isLockedPage(p) ? (
                    <div className='p-2'>{lockedPanel(true, p.pageNumber)}</div>
                  ) : (
                    <div className='p-2'>{emptyPage(p.pageNumber, true)}</div>
                  )}
                </div>
              );
            })}
            <div ref={endRef} className='px-4'>
              {endCard(true)}
            </div>
          </div>
        )}
      </main>

      {ready && chromeVisible && (
        <footer className='pf-chapter-footer z-40 shrink-0 border-t border-white/10 bg-canvas-deep'>
          <div
            className='mx-auto grid max-w-4xl grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-2 py-1.5 sm:gap-5 sm:px-4'
            dir={isRTL ? 'rtl' : 'ltr'}
          >
            <button
              type='button'
              onClick={handlePrev}
              disabled={currentPageIndex === 0 && !prevChapter}
              className='pf-chapter-page-button'
              aria-label={t('workspace.reader.catalog.prevPage')}
            >
              {isRTL ? (
                <ChevronRight size={20} aria-hidden='true' />
              ) : (
                <ChevronLeft size={20} aria-hidden='true' />
              )}
              <span className='hidden sm:inline'>{t('workspace.reader.catalog.prevPage')}</span>
            </button>
            <div className='mx-auto grid w-full max-w-sm min-w-0 gap-0.5 text-center'>
              <output
                className='text-xs font-semibold tabular-nums text-stone-200'
                aria-live='polite'
              >
                {pageLabel}
              </output>
              <input
                type='range'
                min={0}
                max={Math.max(totalPages - 1, 0)}
                value={currentPageIndex}
                onChange={(e) => goToPage(Number(e.target.value))}
                disabled={totalPages <= 1}
                aria-label={t('workspace.reader.readerPage.pageSlider')}
                aria-valuetext={pageLabel}
                className='pf-chapter-slider w-full min-w-0 cursor-pointer accent-studio-accent focus-visible:outline-2 focus-visible:outline-studio-accent'
              />
            </div>
            <button
              type='button'
              onClick={() => {
                if (viewMode === 'vertical' && currentPageIndex === totalPages - 1)
                  endRef.current?.scrollIntoView({ block: 'nearest' });
                else handleNext();
              }}
              className='pf-chapter-page-button'
              aria-label={nextPageLabel}
            >
              <span className='hidden sm:inline'>{nextPageLabel}</span>
              {isRTL ? (
                <ChevronLeft size={20} aria-hidden='true' />
              ) : (
                <ChevronRight size={20} aria-hidden='true' />
              )}
            </button>
          </div>
        </footer>
      )}

      {ready && viewMode === 'single' && showEnd && (
        <Modal
          isOpen
          size='sm'
          title={t('workspace.reader.readerPage.endTitle', { number: data.chapterNumber })}
          description={data.seriesTitle}
          closeLabel={t('workspace.reader.readerPage.rereadLastPage')}
          onClose={() => setShowEnd(false)}
          className='border-stone-800 bg-stone-900 text-white [&>header]:border-stone-800 [&>header]:bg-stone-900 [&>header>button]:text-stone-300 [&>header>p]:text-stone-400'
        >
          {endCard(false)}
        </Modal>
      )}

      <UnlockEditionModal
        target={unlockTarget}
        isSignedIn={isSignedIn}
        onClose={() => setUnlockTarget(null)}
        onChanged={() => setReloadKey((k) => k + 1)}
        onLogin={onLogin}
        onTopup={(shortfall) => {
          if (!unlockTarget) return;
          const params = new URLSearchParams({
            amount: String(shortfall),
            chapter: unlockTarget.chapterId,
            lang: unlockTarget.language,
            page: String(unlockTarget.page),
          });
          navigate(`/catalog/wallet?${params}`, { state: { catalogBackTo } });
        }}
      />
    </div>
  );
};
