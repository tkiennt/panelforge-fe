import React, { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import { TransformWrapper, TransformComponent } from 'react-zoom-pan-pinch';
import {
  X,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  BookOpen,
  Loader2,
  AlertCircle,
  Columns,
  Rows,
  MoveVertical,
  MoveHorizontal,
  Lock,
} from 'lucide-react';
import {
  catalogService,
  PublicChapterReadDto,
  PublicPageReadDto,
  resolveCatalogImageUrl,
} from '@/services/catalog.service';
import { readerLibraryService, type ReadingProgressDto } from '@/services/readerLibrary.service';
import { Modal } from '@/shared/ui';
import { LanguageSelector } from '@/shared/components/LanguageSelector';
import { userService } from '@/services/user.service';
import { useTranslation } from '@/lib/i18n';
import { formatContentLanguageName } from '@/shared/lib/multilingual';

interface ChapterReaderModalProps {
  isOpen: boolean;
  onClose: () => void;
  chapterId: string;
  chapterNumber?: number;
  chapterTitle?: string | null;
  initialLanguage?: string;
  initialPageNumber?: number;
  /**
   * Khu độc giả: trang ngoài phần xem trước hiện nút mở khóa ấn bản (BR-33).
   * Không truyền (Publisher xem chương) thì trang khóa chỉ hiện ô trống như trước.
   */
  onUnlock?: (edition: {
    chapterId: string;
    language: string;
    priceVnd: number;
    pageNumber: number;
  }) => void;
  /** Khu độc giả: ghi lượt đọc thật (BR-32). Nhân sự Studio / Publisher xem chương thì không ghi. */
  trackReading?: boolean;
  /** Độc giả đã đăng nhập: lưu tiến độ vào thư viện (đồng bộ với app mobile). */
  saveProgress?: boolean;
  onProgress?: (progress: ReadingProgressDto) => void;
  /** Tăng lên để tải lại chương, vd sau khi mở khóa. */
  reloadKey?: number;
}

const isLockedPage = (p?: PublicPageReadDto | null) =>
  !!p && !!p.isLocked && p.isUnlocked === false;

const pageUrl = (url?: string | null, lang?: string) => {
  if (!url || !url.trim()) return null;
  const resolved = resolveCatalogImageUrl(url);
  if (!lang || /[?&]lang=/i.test(resolved)) return resolved;
  const separator = resolved.includes('?') ? '&' : '?';
  return `${resolved}${separator}lang=${encodeURIComponent(lang)}`;
};

const PROGRESS_SAVE_DELAY_MS = 1000;

const ReaderPageImage = ({
  className,
  loading,
  ...props
}: React.ImgHTMLAttributes<HTMLImageElement>) => {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  if (failed) {
    return (
      <div className='flex min-h-48 w-[min(36rem,80vw)] max-w-full flex-col items-center justify-center gap-2 bg-neutral-900 p-4 text-center text-neutral-300'>
        <p className='text-sm'>
          {t('common.modals.chapterReader.imageLoadError', { page: props.alt })}
        </p>
        <button
          type='button'
          onClick={() => setFailed(false)}
          className='relative z-20 rounded-lg bg-neutral-800 px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-700'
        >
          {t('common.modals.chapterReader.retry')}
        </button>
      </div>
    );
  }
  return (
    <img
      {...props}
      loading={loading}
      className={`${className ?? ''}${loading === 'lazy' && !loaded ? ' min-h-[min(125vw,75dvh)]' : ''}`}
      onLoad={() => setLoaded(true)}
      onError={() => setFailed(true)}
    />
  );
};

export const ChapterReaderModal: React.FC<ChapterReaderModalProps> = ({
  isOpen,
  onClose,
  chapterId,
  chapterNumber,
  chapterTitle,
  initialLanguage,
  initialPageNumber,
  onUnlock,
  trackReading = false,
  saveProgress = false,
  onProgress,
  reloadKey = 0,
}) => {
  const { t, lang: uiLang } = useTranslation();
  const [data, setData] = useState<PublicChapterReadDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [viewMode, setViewMode] = useState<'single' | 'vertical'>('single');
  // Lật trang: 'height' = cả trang vừa màn hình; 'width' = rộng theo khung đọc, cuộn dọc để xem hết trang cao
  const [fitMode, setFitMode] = useState<'height' | 'width'>('height');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [readingLang, setReadingLang] = useState<string>(() => {
    if (initialLanguage) return initialLanguage;
    try {
      return localStorage.getItem('preferred_reading_language') || 'vi';
    } catch {
      return 'vi';
    }
  });

  useEffect(() => {
    if (isOpen && initialLanguage) {
      setReadingLang(initialLanguage);
    }
  }, [isOpen, initialLanguage]);

  const handleLanguageChange = (newLang: string) => {
    setReadingLang(newLang);
    try {
      localStorage.setItem('preferred_reading_language', newLang);
    } catch {
      // ignore
    }
    userService.updateReadingLanguage(newLang).catch(() => {});
  };

  // Lỗi tải hiển thị theo ngôn ngữ giao diện hiện hành nhưng không làm effect tải lại chương khi đổi ngôn ngữ.
  const tRef = useRef(t);
  tRef.current = t;
  // Tải lại sau khi mở khóa hoặc gặp lỗi giữ nguyên trang và chế độ đọc.
  const loadedKey = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen || !chapterId) return;

    let mounted = true;
    setLoading(true);
    setError(null);
    const key = `${chapterId}|${readingLang}`;
    catalogService
      .getPublicChapter(chapterId, readingLang)
      .then((res) => {
        if (!mounted) return;
        const previousKey = loadedKey.current;
        let savedIndex = 0;
        if (previousKey === null && initialPageNumber !== undefined && res.pages.length > 0) {
          const match = res.pages.findIndex((page) => page.pageNumber >= initialPageNumber);
          savedIndex = match < 0 ? res.pages.length - 1 : match;
        }
        setCurrentPageIndex((index) =>
          previousKey === key ? Math.min(index, Math.max(0, res.pages.length - 1)) : savedIndex,
        );
        if (previousKey !== key) {
          setViewMode(res.readingDirection === 'Vertical' ? 'vertical' : 'single');
        }
        loadedKey.current = key;
        setData(res);
        setLoading(false);
      })
      .catch((err) => {
        if (mounted) {
          setError(err.message || tRef.current('common.modals.chapterReader.notReadyError'));
          setLoading(false);
        }
      });

    return () => {
      mounted = false;
    };
  }, [isOpen, chapterId, readingLang, initialPageNumber, reloadKey, retryKey]);

  useEffect(() => {
    if (!isOpen) loadedKey.current = null;
  }, [isOpen]);

  // Một lượt đọc cho mỗi (chương, ngôn ngữ) đọc được trong một lần mở; ref chặn lặp khi tải lại / StrictMode.
  const viewedKeys = useRef(new Set<string>());
  useEffect(() => {
    if (!isOpen) {
      viewedKeys.current.clear();
      return;
    }
    if (!trackReading || loading || error || !data || data.isUnlocked === false) return;
    if (loadedKey.current !== `${chapterId}|${readingLang}`) return;
    const language = data.language ?? data.currentLanguage ?? readingLang;
    const key = `${data.id}|${language}`;
    if (viewedKeys.current.has(key)) return;
    viewedKeys.current.add(key);
    // Lượt đọc là số liệu phụ: lỗi mạng không được chặn việc đọc.
    catalogService.recordChapterView(data.id, language).catch(() => undefined);
  }, [isOpen, trackReading, loading, error, data, chapterId, readingLang]);

  const pendingProgress = useRef<(() => void) | null>(null);
  const flushProgress = useCallback(() => {
    const save = pendingProgress.current;
    pendingProgress.current = null;
    save?.();
  }, []);
  useEffect(() => () => flushProgress(), [flushProgress]);

  // Gộp các lần lật/cuộn liên tiếp. Khi đóng Reader, lưu ngay trang cuối cùng.
  useEffect(() => {
    if (!isOpen) {
      flushProgress();
      return;
    }
    if (!saveProgress || loading || error || !data || data.pages.length === 0) return;
    if (loadedKey.current !== `${chapterId}|${readingLang}`) return;
    const page = data.pages[Math.min(currentPageIndex, data.pages.length - 1)];
    const progress = {
      seriesId: data.seriesId,
      chapterId: data.id,
      chapterNumber: data.chapterNumber,
      lastPageNumber: page.pageNumber,
      totalPages: data.pages.length,
      language: data.language ?? data.currentLanguage ?? readingLang,
      readAt: new Date().toISOString(),
    };
    pendingProgress.current = () => {
      onProgress?.(progress);
      readerLibraryService.saveProgress(progress).catch(() => undefined);
    };
    const timer = window.setTimeout(flushProgress, PROGRESS_SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [
    isOpen,
    saveProgress,
    loading,
    error,
    data,
    chapterId,
    currentPageIndex,
    readingLang,
    onProgress,
    flushProgress,
  ]);

  const totalPages = data?.pages.length || 0;
  const isRTL = data?.readingDirection === 'RightToLeft';
  const ready = isOpen && !loading && !error && data !== null && totalPages > 0;
  const viewport = useRef<HTMLDivElement>(null);
  const pageIndex = useRef(currentPageIndex);
  const restoredScrollTop = useRef<number | null>(null);
  useLayoutEffect(() => {
    pageIndex.current = currentPageIndex;
  }, [currentPageIndex]);

  useLayoutEffect(() => {
    const root = viewport.current;
    if (!ready || !root) return;
    const page =
      viewMode === 'vertical'
        ? root.querySelector<HTMLElement>(`[data-reader-page='${pageIndex.current}']`)
        : null;
    root.scrollTop = page
      ? root.scrollTop + page.getBoundingClientRect().top - root.getBoundingClientRect().top
      : 0;
    restoredScrollTop.current = page ? root.scrollTop : null;
  }, [ready, viewMode, data]);

  const trackVisiblePage = (event: React.UIEvent<HTMLDivElement>) => {
    if (viewMode !== 'vertical') return;
    const root = event.currentTarget;
    // A restored page near the end can only align as far as the viewport can scroll.
    if (root.scrollTop === restoredScrollTop.current) return;
    restoredScrollTop.current = null;
    if (root.scrollTop === 0) {
      setCurrentPageIndex(0);
      return;
    }
    const marker = root.getBoundingClientRect().top + root.clientHeight / 4;
    const pages = root.querySelectorAll<HTMLElement>('[data-reader-page]');
    const atEnd = root.scrollTop + root.clientHeight >= root.scrollHeight - 1;
    const visibleIndex = atEnd
      ? pages.length - 1
      : Array.from(pages).findIndex((page) => page.getBoundingClientRect().bottom > marker);
    if (visibleIndex >= 0) setCurrentPageIndex(visibleIndex);
  };

  const handleNext = useCallback(() => {
    setCurrentPageIndex((prev) => Math.min(prev + 1, Math.max(0, totalPages - 1)));
  }, [totalPages]);

  const handlePrev = useCallback(() => {
    setCurrentPageIndex((prev) => Math.max(0, prev - 1));
  }, []);

  // Keyboard navigation
  useEffect(() => {
    if (!ready || viewMode !== 'single') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        if (isRTL) handlePrev();
        else handleNext();
      } else if (e.key === 'ArrowLeft') {
        if (isRTL) handleNext();
        else handlePrev();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [ready, viewMode, handleNext, handlePrev, isRTL]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  if (!isOpen) return null;

  const languageList = data?.languages ?? data?.availableLanguages ?? [];
  const activeLang = data?.language ?? data?.currentLanguage ?? readingLang;
  const currentPageUrl = pageUrl(data?.pages[currentPageIndex]?.imageUrl, activeLang);
  const currentPageLocked = isLockedPage(data?.pages[currentPageIndex]);
  const lockedPanel = (compact: boolean, pageNumber: number) => (
    <div
      className={`flex flex-col items-center justify-center gap-3 bg-neutral-900 border border-neutral-800 text-center px-6 ${
        compact ? 'w-full aspect-[2/3]' : 'w-[min(36rem,80vw)] aspect-[2/3]'
      }`}
    >
      <Lock className='w-8 h-8 text-amber-400' aria-hidden='true' />
      <p className='text-sm font-semibold text-white'>
        {t('common.modals.chapterReader.lockedTitle')}
      </p>
      <p className='text-xs text-neutral-400 max-w-xs'>
        {t('common.modals.chapterReader.lockedDesc')}
      </p>
      {onUnlock && data && (
        <button
          type='button'
          onClick={() =>
            onUnlock({
              chapterId: data.id,
              language: activeLang,
              priceVnd: data.priceVnd ?? 0,
              pageNumber,
            })
          }
          className='btn-cta-primary rounded-full px-4 py-2 text-xs font-semibold'
        >
          {t('common.modals.chapterReader.unlockBtn', {
            price: new Intl.NumberFormat(uiLang, {
              style: 'currency',
              currency: 'VND',
              maximumFractionDigits: 0,
            }).format(data.priceVnd ?? 0),
          })}
        </button>
      )}
    </div>
  );
  const toolBtn =
    'h-8 px-2.5 rounded-lg border border-[#27272A] transition-colors cursor-pointer text-xs flex items-center gap-1.5';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      closeLabel={t('common.modals.chapterReader.closeReader')}
      size='full'
      title={t('common.modals.chapterReader.title')}
      className='bg-[#0F0F11] text-white select-none'
    >
      {/* Top Bar */}
      <header className='h-14 bg-[#18181B] border-b border-[#27272A] px-3 sm:px-4 flex items-center justify-between gap-3 shrink-0'>
        <div className='flex items-center gap-3 min-w-0'>
          <button
            onClick={onClose}
            className='w-8 h-8 shrink-0 rounded-lg hover:bg-[#27272A] flex items-center justify-center text-neutral-400 hover:text-white transition-colors cursor-pointer'
            title={t('common.modals.chapterReader.exitReaderTitle')}
            aria-label={t('common.modals.chapterReader.closeReader')}
          >
            <X className='w-5 h-5' />
          </button>
          <div className='min-w-0 flex items-center gap-2.5'>
            {data?.coverUrl && (
              <img
                src={resolveCatalogImageUrl(data.coverUrl)}
                alt={t('common.modals.chapterReader.coverAlt', {
                  name: data.title || data.chapterNumber,
                })}
                className='w-7 h-10 object-cover rounded border border-neutral-700 shadow-2xs shrink-0'
              />
            )}
            <div className='min-w-0'>
              <div className='flex items-center gap-2'>
                <h2 className='text-sm font-bold text-white truncate'>
                  {data?.seriesTitle || t('common.modals.chapterReader.loadingSeries')}
                </h2>
                <span className='shrink-0 px-1.5 py-0.5 rounded bg-orange-950/60 text-orange-400 border border-orange-800 text-xs font-mono'>
                  {data?.readingDirection === 'RightToLeft'
                    ? 'Manga (RTL)'
                    : data?.readingDirection === 'Vertical'
                      ? 'Webtoon'
                      : 'Comic (LTR)'}
                </span>
                <span className='hidden sm:inline-flex shrink-0 px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-200 border border-neutral-700 text-[10px] font-medium'>
                  {formatContentLanguageName(activeLang, uiLang)}
                </span>
              </div>
              <p className='text-xs text-neutral-400 font-mono truncate'>
                {t('common.modals.chapterReader.chapterLabel', {
                  number: data ? data.chapterNumber : (chapterNumber ?? ''),
                })}
                {(data?.title || chapterTitle) && ` · ${data?.title || chapterTitle}`}
              </p>
            </div>
          </div>
        </div>

        {ready && viewMode === 'single' && (
          <div className='hidden sm:flex items-center gap-2 font-mono text-xs text-neutral-300'>
            <button
              onClick={isRTL ? handleNext : handlePrev}
              disabled={isRTL ? currentPageIndex >= totalPages - 1 : currentPageIndex <= 0}
              className='p-1.5 rounded-lg border border-[#27272A] hover:bg-[#27272A] disabled:opacity-30 disabled:pointer-events-none cursor-pointer'
              aria-label={t('common.modals.chapterReader.leftPageAria')}
            >
              <ChevronLeft className='w-4 h-4' />
            </button>
            <span className='px-2 tabular-nums'>
              {t('common.modals.chapterReader.pagePrefix')} <strong>{currentPageIndex + 1}</strong>{' '}
              / {totalPages}
            </span>
            <button
              onClick={isRTL ? handlePrev : handleNext}
              disabled={isRTL ? currentPageIndex <= 0 : currentPageIndex >= totalPages - 1}
              className='p-1.5 rounded-lg border border-[#27272A] hover:bg-[#27272A] disabled:opacity-30 disabled:pointer-events-none cursor-pointer'
              aria-label={t('common.modals.chapterReader.rightPageAria')}
            >
              <ChevronRight className='w-4 h-4' />
            </button>
          </div>
        )}

        {languageList.length > 1 && (
          <div className='flex items-center gap-1 shrink-0'>
            <LanguageSelector
              languages={languageList.map((l) => l.language)}
              activeLang={activeLang}
              onChange={handleLanguageChange}
              size='sm'
            />
          </div>
        )}

        <div className='flex items-center gap-2 shrink-0'>
          {ready && viewMode === 'single' && (
            <button
              onClick={() => setFitMode(fitMode === 'height' ? 'width' : 'height')}
              className={`${toolBtn} hover:bg-[#27272A] text-neutral-300`}
              title={
                fitMode === 'height'
                  ? t('common.modals.chapterReader.fitWidthTitle')
                  : t('common.modals.chapterReader.fitHeightTitle')
              }
            >
              {fitMode === 'height' ? (
                <MoveVertical className='w-4 h-4' />
              ) : (
                <MoveHorizontal className='w-4 h-4' />
              )}
              <span className='hidden md:inline'>
                {fitMode === 'height'
                  ? t('common.modals.chapterReader.fitHeightLabel')
                  : t('common.modals.chapterReader.fitWidthLabel')}
              </span>
            </button>
          )}
          <button
            onClick={() => setViewMode(viewMode === 'single' ? 'vertical' : 'single')}
            className={`${toolBtn} ${
              viewMode === 'vertical'
                ? 'bg-orange-600 text-white'
                : 'hover:bg-[#27272A] text-neutral-300'
            }`}
            title={
              viewMode === 'single'
                ? t('common.modals.chapterReader.switchVerticalTitle')
                : t('common.modals.chapterReader.switchSingleTitle')
            }
          >
            {viewMode === 'single' ? <Rows className='w-4 h-4' /> : <Columns className='w-4 h-4' />}
            <span className='hidden md:inline'>
              {viewMode === 'single'
                ? t('common.modals.chapterReader.verticalLabel')
                : t('common.modals.chapterReader.singleLabel')}
            </span>
          </button>
          <button
            onClick={toggleFullscreen}
            className={`${toolBtn} hover:bg-[#27272A] text-neutral-300`}
            title={t('common.modals.chapterReader.fullscreen')}
            aria-label={t('common.modals.chapterReader.fullscreen')}
          >
            {isFullscreen ? <Minimize2 className='w-4 h-4' /> : <Maximize2 className='w-4 h-4' />}
          </button>
        </div>
      </header>

      {/* Vùng đọc: không căn giữa bằng flex trên khung cuộn (sẽ cắt mép trên khi trang cao hơn màn hình);
          dùng m-auto ở con để vừa căn giữa khi nhỏ, vừa cuộn được từ đầu khi lớn */}
      <div
        ref={viewport}
        onScroll={trackVisiblePage}
        className='flex-1 min-h-0 overflow-auto bg-black custom-scrollbar flex'
      >
        {loading && (
          <div className='m-auto flex flex-col items-center gap-3 text-neutral-400'>
            <Loader2 className='w-8 h-8 animate-spin text-orange-500' />
            <span className='text-xs font-mono'>
              {t('common.modals.chapterReader.loadingChapter')}
            </span>
          </div>
        )}

        {error && (
          <div className='m-auto max-w-md p-6 bg-[#18181B] border border-rose-900/60 rounded-2xl text-center space-y-3 shadow-2xl'>
            <AlertCircle className='w-10 h-10 text-rose-500 mx-auto' />
            <h3 className='font-bold text-base text-rose-400'>
              {t('common.modals.chapterReader.errorHeading')}
            </h3>
            <p className='text-xs text-neutral-400 leading-relaxed'>{error}</p>
            <div className='flex justify-center gap-2'>
              <button
                type='button'
                onClick={onClose}
                className={`${toolBtn} text-white hover:bg-neutral-800`}
              >
                {t('common.actions.back')}
              </button>
              <button
                type='button'
                onClick={() => setRetryKey((key) => key + 1)}
                className={`${toolBtn} bg-neutral-800 text-white hover:bg-neutral-700`}
              >
                {t('common.modals.chapterReader.retry')}
              </button>
            </div>
          </div>
        )}

        {!loading && !error && data && totalPages === 0 && (
          <div className='m-auto text-center text-neutral-400 space-y-2'>
            <BookOpen className='w-8 h-8 mx-auto opacity-40' />
            <p className='text-xs'>{t('common.modals.chapterReader.noPages')}</p>
          </div>
        )}

        {/* Page flip with smooth zoom / pan */}
        {ready && viewMode === 'single' && (
          <div className='m-auto relative p-3 sm:p-6'>
            {currentPageUrl ? (
              <TransformWrapper
                key={currentPageUrl}
                initialScale={1}
                minScale={0.5}
                maxScale={4}
                centerOnInit
                wheel={{ step: 0.1 }}
                doubleClick={{ mode: 'toggle' }}
              >
                {({ resetTransform, state }) => (
                  <div className='relative'>
                    <TransformComponent
                      wrapperClass='!w-auto !h-auto max-w-[calc(100vw-1.5rem)]'
                      contentClass='flex items-center justify-center'
                    >
                      <ReaderPageImage
                        src={currentPageUrl}
                        alt={t('common.modals.chapterReader.pageAlt', {
                          number: data.pages[currentPageIndex].pageNumber,
                        })}
                        className={`block shadow-2xl rounded-sm bg-white ${
                          fitMode === 'height'
                            ? 'max-h-[calc(100dvh-14rem)] w-auto max-w-[calc(100vw-1.5rem)] object-contain'
                            : 'w-[min(56rem,calc(100vw-1.5rem))] h-auto'
                        }`}
                      />
                    </TransformComponent>

                    {/* Zoom badge and reset button */}
                    {state.scale !== 1 && (
                      <div className='absolute bottom-3 right-3 z-30 flex items-center gap-2 bg-neutral-900/90 text-white border border-neutral-700 px-2 py-1 rounded-md text-xs font-mono shadow-lg backdrop-blur-xs'>
                        <span>{Math.round(state.scale * 100)}%</span>
                        <button
                          type='button'
                          onClick={() => resetTransform()}
                          className='underline hover:text-orange-400 cursor-pointer ml-1'
                        >
                          {t('common.modals.chapterReader.resetZoom')}
                        </button>
                      </div>
                    )}

                    {/* Left / right click zones to flip pages at 100% scale */}
                    {state.scale === 1 && (
                      <>
                        <button
                          onClick={isRTL ? handleNext : handlePrev}
                          className='absolute left-0 top-0 bottom-0 w-1/4 cursor-w-resize z-10'
                          aria-label={t('common.modals.chapterReader.flipLeftAria')}
                        />
                        <button
                          onClick={isRTL ? handlePrev : handleNext}
                          className='absolute right-0 top-0 bottom-0 w-1/4 cursor-e-resize z-10'
                          aria-label={t('common.modals.chapterReader.flipRightAria')}
                        />
                      </>
                    )}
                  </div>
                )}
              </TransformWrapper>
            ) : currentPageLocked ? (
              lockedPanel(false, data.pages[currentPageIndex].pageNumber)
            ) : (
              <div className='w-[min(36rem,80vw)] aspect-[2/3] bg-neutral-900 border border-neutral-800 flex flex-col items-center justify-center text-neutral-500 gap-2'>
                <BookOpen className='w-12 h-12 opacity-30' />
                <span className='text-xs font-mono'>
                  {t('common.modals.chapterReader.noArtwork', { number: currentPageIndex + 1 })}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Vertical scroll (webtoon) */}
        {ready && viewMode === 'vertical' && (
          <div className='mx-auto w-full max-w-3xl flex flex-col gap-2 py-4 px-2'>
            {data.pages.map((p, index) => {
              const url = pageUrl(p.imageUrl, activeLang);
              return (
                <div key={p.id} data-reader-page={index} className='flex justify-center'>
                  {url ? (
                    <ReaderPageImage
                      key={url}
                      src={url}
                      alt={t('common.modals.chapterReader.pageAlt', { number: p.pageNumber })}
                      loading='lazy'
                      className='block w-full h-auto shadow-lg bg-white'
                    />
                  ) : isLockedPage(p) ? (
                    lockedPanel(true, p.pageNumber)
                  ) : (
                    <div className='w-full aspect-[2/3] bg-neutral-900 flex items-center justify-center text-neutral-600 text-xs font-mono'>
                      {t('common.modals.chapterReader.pageAlt', { number: p.pageNumber })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Thumbnail strip: quick jump to any page */}
      {ready && viewMode === 'single' && (
        <footer className='h-24 bg-[#18181B] border-t border-[#27272A] px-3 flex items-center gap-3 shrink-0'>
          <div className='flex-1 min-w-0 overflow-x-auto custom-scrollbar'>
            <div className={`flex gap-2 w-max mx-auto ${isRTL ? 'flex-row-reverse' : ''}`}>
              {data.pages.map((p, i) => {
                const url = pageUrl(p.imageUrl, activeLang);
                const active = i === currentPageIndex;
                return (
                  <button
                    key={p.id}
                    onClick={() => setCurrentPageIndex(i)}
                    aria-label={t('common.modals.chapterReader.goToPageAria', {
                      number: p.pageNumber,
                    })}
                    aria-current={active ? 'page' : undefined}
                    className={`relative h-16 w-11 rounded overflow-hidden border-2 transition-all cursor-pointer ${
                      active
                        ? 'border-orange-500'
                        : 'border-transparent opacity-60 hover:opacity-100'
                    }`}
                  >
                    {url ? (
                      <img
                        src={url}
                        alt=''
                        loading='lazy'
                        className='w-full h-full object-cover bg-white'
                      />
                    ) : (
                      <span className='w-full h-full bg-neutral-800 flex items-center justify-center'>
                        {isLockedPage(p) && (
                          <Lock className='w-3.5 h-3.5 text-amber-400' aria-hidden='true' />
                        )}
                      </span>
                    )}
                    <span className='absolute bottom-0 inset-x-0 bg-black/70 text-xs font-mono text-center'>
                      {p.pageNumber}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <span className='hidden md:block shrink-0 text-xs text-neutral-500 font-mono w-40 text-right'>
            {isRTL
              ? t('common.modals.chapterReader.nextPageRtl')
              : t('common.modals.chapterReader.nextPageLtr')}
          </span>
        </footer>
      )}
    </Modal>
  );
};
