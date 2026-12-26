import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  PreviewChapterDto,
  PreviewPageDto,
  PreviewPanelDto,
  previewLinkService,
  resolvePreviewImageUrl,
} from '@/services/previewLink.service';
import { parseBoundingBox } from '@/shared/utils/panelBoundingBox';
import {
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  MessageSquare,
  Send,
  CheckCircle2,
  AlertTriangle,
  Maximize2,
  Minimize2,
  X,
  Smartphone,
  Rows3,
  FileImage,
} from 'lucide-react';
import { Spinner, Pressable } from '@/shared/ui';
import { StatusText } from '@/shared/ui/dashboard/StatusText';
import { ReviewHandoffModal } from '@/shared/modals/ReviewHandoffModal';
import { LanguageSwitcher, useTranslation } from '@/lib/i18n';

interface SentFeedback {
  id: string;
  label: string;
  message: string;
  createdAt: string;
}

interface PreviewErrorInfo {
  message: string | null;
  status?: number;
  code?: string;
}

type PreviewErrorKind = 'missing' | 'expired' | 'revoked' | 'viewLimit' | 'invalid';

function classifyPreviewError(
  token: string | undefined,
  err: PreviewErrorInfo | null,
): PreviewErrorKind {
  if (!token) return 'missing';
  const raw = `${err?.code ?? ''} ${err?.message ?? ''}`.toLowerCase();
  const hasExpired = /expired|hết hạn/.test(raw);
  const hasRevoked = /revoked|thu hồi|vô hiệu/.test(raw);
  const hasLimit = err?.status === 429 || /limit|giới hạn|lượt xem|quá lượt/.test(raw);
  if (hasExpired && hasRevoked) return 'invalid';
  if (hasExpired) return 'expired';
  if (hasRevoked) return 'revoked';
  if (hasLimit) return 'viewLimit';
  return 'invalid';
}

function formatDateTime(iso: string, locale: string): string {
  return new Date(iso).toLocaleString(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function formatTime(iso: string, locale: string): string {
  return new Date(iso).toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function isRedundantErrorDetail(kind: PreviewErrorKind, detail: string, heading: string): boolean {
  const norm = (s: string) =>
    s
      .trim()
      .toLowerCase()
      .replace(/[.。]+$/, '');
  const d = norm(detail);
  if (!d) return true;
  if (d === norm(heading)) return true;
  if (kind === 'expired') {
    return (
      /^(link|liên kết)\s+(xem thử\s+)?đã hết hạn$/.test(d) ||
      /^(preview\s+)?link\s+(has\s+)?expired$/.test(d)
    );
  }
  if (kind === 'revoked') {
    return (
      /^(link|liên kết)\s+(xem thử\s+)?đã bị thu hồi$/.test(d) ||
      /^(preview\s+)?link\s+(has\s+been\s+)?revoked$/.test(d)
    );
  }
  if (kind === 'viewLimit') {
    return /lượt xem/.test(d) || /view\s+limit/.test(d);
  }
  if (kind === 'invalid') {
    return (
      /^(link|liên kết)\s+(xem thử\s+)?không hợp lệ$/.test(d) ||
      /^(preview\s+)?link\s+is\s+(invalid|unavailable)$/.test(d)
    );
  }
  return false;
}

export const PublicPreviewView: React.FC = () => {
  const { t, lang } = useTranslation();
  const dateLocale = lang === 'en' ? 'en-US' : 'vi-VN';
  const { token } = useParams<{ token: string }>();

  // Dữ liệu bản xem thử (Chỉ lưu trong React State, TUYỆT ĐỐI KHÔNG lưu vào localStorage lâu dài)
  const [chapterData, setChapterData] = useState<PreviewChapterDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorInfo, setErrorInfo] = useState<PreviewErrorInfo | null>(null);

  // Điều hướng trang
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // 403 Image retry flag: chỉ gọi lại /open đúng MỘT lần khi ảnh bị lỗi 403 / hết hạn
  const hasRetriedImageRef = useRef(false);
  const [imageReloadCount, setImageReloadCount] = useState(0);
  const messageInputRef = useRef<HTMLTextAreaElement>(null);
  const successBannerRef = useRef<HTMLDivElement>(null);
  const successTimerRef = useRef<number | null>(null);
  const [isCompactViewport, setIsCompactViewport] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(max-width: 767px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => setIsCompactViewport(e.matches);
    setIsCompactViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    return () => {
      if (successTimerRef.current !== null) {
        window.clearTimeout(successTimerRef.current);
      }
    };
  }, []);

  // Phản hồi độc giả
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(true);
  const [feedbackScope, setFeedbackScope] = useState<'chapter' | 'page' | 'panel'>('page');
  const [selectedPanel, setSelectedPanel] = useState<PreviewPanelDto | null>(null);
  const [message, setMessage] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [feedbackSuccess, setFeedbackSuccess] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  // Chế độ xem (từng trang / cuộn dọc), cầu nối QR sang Mobile, tên người góp ý và các góp ý đã gửi trong phiên.
  const [viewMode, setViewMode] = useState<'single' | 'scroll'>('single');
  const [showHandoff, setShowHandoff] = useState(false);
  const [reviewerName, setReviewerName] = useState('');
  const [sentFeedback, setSentFeedback] = useState<SentFeedback[]>([]);

  const fetchChapter = useCallback(async () => {
    if (!token) {
      setChapterData(null);
      setErrorInfo(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorInfo(null);
    try {
      const data = await previewLinkService.openPreview(token);
      setChapterData(data);
      setViewMode(data.readerLayout === 'VerticalScroll' ? 'scroll' : 'single');
      if ((data.pages?.length ?? 0) === 0) {
        setFeedbackScope('chapter');
        setSelectedPanel(null);
      }
    } catch (err: unknown) {
      const e = err as {
        response?: { status?: number; data?: { error?: string; message?: string; code?: string } };
      };
      setChapterData(null);
      setErrorInfo({
        message: e?.response?.data?.error || e?.response?.data?.message || null,
        status: e?.response?.status,
        code: e?.response?.data?.code,
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchChapter();
  }, [fetchChapter]);

  // Xử lý khi ảnh trang tải lỗi (ví dụ token ảnh 10 phút hết hạn gây 403)
  const handleImageError = async () => {
    if (!token || hasRetriedImageRef.current) return;
    hasRetriedImageRef.current = true;
    try {
      // Gọi lại /open đúng MỘT lần để lấy token ảnh mới
      const refreshed = await previewLinkService.openPreview(token);
      setChapterData(refreshed);
      setImageReloadCount((c) => c + 1);
    } catch {
      // Giữ nguyên lỗi, không retry lặp vô tận
    }
  };

  const isRTL = chapterData?.readingDirection === 'RightToLeft';
  const totalPages = chapterData?.pages?.length || 0;
  const currentPage: PreviewPageDto | undefined = chapterData?.pages?.[currentPageIndex];

  const handleNextPage = useCallback(() => {
    if (currentPageIndex < totalPages - 1) {
      setCurrentPageIndex((prev) => prev + 1);
      setSelectedPanel(null);
    }
  }, [currentPageIndex, totalPages]);

  const handlePrevPage = useCallback(() => {
    if (currentPageIndex > 0) {
      setCurrentPageIndex((prev) => prev - 1);
      setSelectedPanel(null);
    }
  }, [currentPageIndex]);

  // Bắt phím điều hướng (hỗ trợ đọc RTL: lật phải -> trái)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return;

      if (e.key === 'ArrowRight') {
        if (isRTL) handlePrevPage();
        else handleNextPage();
      } else if (e.key === 'ArrowLeft') {
        if (isRTL) handleNextPage();
        else handlePrevPage();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isRTL, handleNextPage, handlePrevPage]);

  const handleSelectPanel = (panel: PreviewPanelDto) => {
    setSelectedPanel(panel);
    setFeedbackScope('panel');
    setIsFeedbackOpen(true);
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !message.trim()) return;

    setSubmittingFeedback(true);
    setFeedbackSuccess(false);
    setFeedbackError(null);
    try {
      const pageId = feedbackScope === 'chapter' ? null : currentPage?.pageId || null;
      const panelId = feedbackScope === 'panel' ? selectedPanel?.panelId || null : null;

      const name = reviewerName.trim();
      const created = await previewLinkService.submitFeedback({
        token,
        message: message.trim(),
        reviewerName: name || null,
        pageId,
        panelId,
      });

      const label =
        feedbackScope === 'chapter'
          ? t('workspace.reader.preview.scopeWholeChapter')
          : feedbackScope === 'panel' && selectedPanel
            ? t('workspace.reader.preview.scopePagePanel', {
                page: currentPageIndex + 1,
                panel: selectedPanel.panelNumber,
              })
            : t('workspace.reader.preview.scopePageOnly', { page: currentPageIndex + 1 });
      setSentFeedback((prev) => [
        {
          id: created?.id ?? String(Date.now()),
          label,
          message: message.trim(),
          createdAt: created?.createdAt ?? new Date().toISOString(),
        },
        ...prev,
      ]);
      setFeedbackSuccess(true);
      setMessage('');
      if (successTimerRef.current !== null) {
        window.clearTimeout(successTimerRef.current);
      }
      successTimerRef.current = window.setTimeout(() => {
        successTimerRef.current = null;
        if (successBannerRef.current?.contains(document.activeElement)) {
          messageInputRef.current?.focus();
        }
        setFeedbackSuccess(false);
      }, 4000);
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string; message?: string } } };
      const msg =
        e?.response?.data?.error ||
        e?.response?.data?.message ||
        t('workspace.reader.preview.feedbackSubmitError');
      setFeedbackError(msg);
    } finally {
      setSubmittingFeedback(false);
    }
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  // Màn hình Loading
  if (loading) {
    return (
      <div
        className='min-h-dvh bg-studio-canvas text-studio-ink flex flex-col items-center justify-center p-4 sm:p-6'
        data-testid='preview-loading-screen'
      >
        <div className='max-w-sm w-full border border-studio-ink bg-studio-paper-pure p-6 sm:p-8 flex flex-col items-center text-center gap-3 rounded-none'>
          <Spinner size='lg' tone='brand' />
          <h1 className='text-sm font-semibold text-studio-ink'>
            {t('workspace.reader.preview.loadingTitle')}
          </h1>
          <p className='text-xs text-studio-ink-muted'>
            {t('workspace.reader.preview.loadingSubtitle')}
          </p>
          <LanguageSwitcher className='mt-2 max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10' />
        </div>
      </div>
    );
  }

  // Màn hình Lỗi (403: Hết hạn / Thu hồi / Hết lượt / Token sai / Thiếu token)
  if (errorInfo || !chapterData) {
    const errorKind = classifyPreviewError(token, errorInfo);
    const heading =
      errorKind === 'expired'
        ? t('workspace.reader.preview.errorExpiredHeading')
        : errorKind === 'revoked'
          ? t('workspace.reader.preview.errorRevokedHeading')
          : errorKind === 'viewLimit'
            ? t('workspace.reader.preview.errorViewLimitHeading')
            : t('workspace.reader.preview.errorHeading');
    const fallbackDetail =
      errorKind === 'missing'
        ? t('workspace.reader.preview.missingToken')
        : errorKind === 'invalid'
          ? t('workspace.reader.preview.invalidOrExpired')
          : null;
    const rawDetail = errorInfo?.message?.trim() || fallbackDetail;
    const detailText =
      rawDetail && !isRedundantErrorDetail(errorKind, rawDetail, heading) ? rawDetail : null;

    return (
      <div
        className='min-h-dvh bg-studio-canvas text-studio-ink flex flex-col items-center justify-center p-4 sm:p-6'
        data-testid='preview-error-screen'
      >
        <div className='max-w-md w-full border border-studio-ink bg-studio-paper-pure p-6 sm:p-8 space-y-4 rounded-none'>
          <div className='space-y-2'>
            <div className='flex items-center gap-2.5'>
              <ShieldAlert className='size-5 text-studio-danger shrink-0' aria-hidden='true' />
              <h1 className='text-lg font-bold text-studio-ink'>{heading}</h1>
            </div>
            {detailText && <p className='text-sm text-studio-danger'>{detailText}</p>}
            <p className='text-xs text-studio-ink-muted'>
              {t('workspace.reader.preview.errorDesc')}
            </p>
          </div>
          <div className='flex flex-wrap items-center justify-between gap-3 border-t border-studio-line-soft pt-4'>
            <Link
              to='/'
              className='min-h-10 min-w-10 px-4 border border-studio-ink bg-studio-paper-pure hover:bg-studio-hover text-studio-ink text-xs font-semibold inline-flex items-center justify-center rounded-none focus-ring'
            >
              {t('workspace.reader.preview.backHome')}
            </Link>
            <LanguageSwitcher className='max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10' />
          </div>
        </div>
      </div>
    );
  }

  // Một trang + khung tranh + watermark bắt buộc (BR-16) — dùng cho cả chế độ Từng trang và Cuộn dọc.
  const renderPageCanvas = (page: PreviewPageDto, index: number) => (
    <div
      key={page.pageId}
      className='relative inline-block w-full max-w-[850px] aspect-[2/3] bg-studio-paper-pure'
      data-testid={`preview-page-image-wrapper-${page.pageId}`}
    >
      <img
        key={`${page.pageId}-${imageReloadCount}`}
        src={resolvePreviewImageUrl(page.imageUrl)}
        alt={t('workspace.reader.preview.pageAlt', { number: page.pageNumber })}
        onError={handleImageError}
        className='w-full h-full object-contain pointer-events-auto'
        data-testid='preview-page-image'
      />

      {/* Khung Panel Clickable Overlay (Kiểm tra và chuẩn hoá toạ độ px hay %) */}
      {page.panels &&
        page.panels.map((p) => {
          const box = parseBoundingBox(p.boundingBox, 100, 100);
          const isSelected = index === currentPageIndex && selectedPanel?.panelId === p.panelId;
          return (
            <Pressable
              key={p.panelId}
              type='button'
              onClick={(e) => {
                e.stopPropagation();
                setCurrentPageIndex(index);
                handleSelectPanel(p);
              }}
              style={{
                position: 'absolute',
                left: `${box.percentX}%`,
                top: `${box.percentY}%`,
                width: `${box.percentW}%`,
                height: `${box.percentH}%`,
              }}
              className={`rounded-none transition-studio cursor-pointer z-30 group focus-ring ${
                isSelected
                  ? 'border-2 border-studio-accent bg-studio-accent/15'
                  : 'border border-transparent hover:border-studio-accent hover:bg-studio-accent/10'
              }`}
              aria-label={t('workspace.reader.preview.panelTooltip', { number: p.panelNumber })}
              title={t('workspace.reader.preview.panelTooltip', { number: p.panelNumber })}
              data-testid={`preview-panel-box-${p.panelId}`}
            >
              <span
                className={`absolute top-1 left-1 px-1.5 py-0.5 rounded-none text-xs font-mono font-semibold transition-opacity ${
                  isSelected
                    ? 'bg-studio-action text-studio-accent-ink opacity-100'
                    : 'bg-studio-ink text-studio-paper-pure opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'
                }`}
              >
                {t('workspace.reader.preview.panelBadge', { number: p.panelNumber })}
              </span>
            </Pressable>
          );
        })}

      {/* Watermark bắt buộc đè chéo, lặp lại trên mọi trang (CSS, pointer-events: none, không thể chọn được) */}
      <div
        className='absolute inset-0 pointer-events-none select-none overflow-hidden z-25'
        style={{ pointerEvents: 'none', userSelect: 'none', WebkitUserSelect: 'none' }}
        data-testid='watermark-overlay'
      >
        {(() => {
          const wmText = chapterData.watermarkText || 'PANELFORGE CONFIDENTIAL PREVIEW';
          const safeWmText = escapeXml(wmText);
          const approxCharW = 6.2;
          const textW = Math.max(180, Math.ceil(wmText.length * approxCharW));
          const angleDeg = 20;
          const angleRad = (angleDeg * Math.PI) / 180;
          const pad = 26;
          const tileW = Math.ceil(textW * Math.cos(angleRad) + pad * 2);
          const tileH = Math.ceil(textW * Math.sin(angleRad) + 76);
          const cx = Math.round(tileW / 2);
          const cy = Math.round(tileH / 2);
          const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${tileW} ${tileH}' width='${tileW}' height='${tileH}'><text x='${cx}' y='${cy}' text-anchor='middle' dominant-baseline='central' transform='rotate(-${angleDeg} ${cx} ${cy})' fill='rgba(28,25,23,0.18)' stroke='rgba(255,255,255,0.5)' stroke-width='0.6' paint-order='stroke' font-size='11' font-family='sans-serif' font-weight='700'>${safeWmText}</text></svg>`;
          return (
            <div
              className='w-full h-full opacity-90'
              style={{
                backgroundImage: `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`,
                backgroundRepeat: 'repeat',
                backgroundPosition: 'center top',
                backgroundSize: `min(100%, ${tileW}px) auto`,
              }}
            />
          );
        })()}
      </div>
    </div>
  );

  return (
    <div
      className='min-h-dvh bg-studio-canvas text-studio-ink flex flex-col select-none'
      data-testid='public-preview-view'
    >
      {/* Top Header (1 line) */}
      <header className='sticky top-0 z-40 bg-studio-paper-pure border-b border-studio-ink px-3 sm:px-5 py-2 flex items-center justify-between gap-2 sm:gap-4 min-h-14'>
        <div className='flex min-w-0 flex-1 items-baseline gap-1.5 overflow-hidden'>
          <h1 className='truncate text-sm font-bold text-studio-ink'>{chapterData.seriesTitle}</h1>
          <span className='shrink-0 text-studio-ink-subtle' aria-hidden='true'>
            ·
          </span>
          <span className='shrink-0 sm:shrink sm:truncate text-xs text-studio-ink-muted'>
            {t('workspace.reader.preview.chapterMeta', { number: chapterData.chapterNumber })}
            {!isCompactViewport && chapterData.chapterTitle ? `: ${chapterData.chapterTitle}` : ''}
          </span>
          {!isCompactViewport && chapterData.recipientEmail && (
            <span className='truncate text-xs text-studio-ink-subtle'>
              · {chapterData.recipientEmail}
            </span>
          )}
        </div>

        {/* Right actions */}
        <div className='flex items-center gap-1.5 sm:gap-2 shrink-0'>
          <LanguageSwitcher className='shrink-0 max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10' />

          <Pressable
            type='button'
            onClick={() => setShowHandoff(true)}
            className='rounded-none border border-studio-ink bg-studio-paper-pure text-studio-ink hover:bg-studio-hover min-h-9 min-w-9 max-sm:min-h-10 max-sm:min-w-10 px-2.5 inline-flex items-center justify-center gap-1.5 text-xs font-medium cursor-pointer focus-ring'
            data-testid='open-handoff-btn'
            aria-label={t('workspace.reader.preview.handoffLabel')}
            title={t('workspace.reader.preview.handoffLabel')}
          >
            <Smartphone className='size-4 shrink-0' aria-hidden='true' />
            <span className='hidden lg:inline'>{t('workspace.reader.preview.handoffLabel')}</span>
          </Pressable>

          <Pressable
            type='button'
            onClick={() => setIsFeedbackOpen((prev) => !prev)}
            aria-pressed={isFeedbackOpen}
            aria-controls='preview-feedback-panel'
            className={`rounded-none border border-studio-ink min-h-9 min-w-9 max-sm:min-h-10 max-sm:min-w-10 px-2.5 inline-flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer focus-ring ${
              isFeedbackOpen
                ? 'bg-studio-ink text-studio-paper-pure'
                : 'bg-studio-paper-pure text-studio-ink hover:bg-studio-hover'
            }`}
            data-testid='toggle-feedback-panel'
            title={t('workspace.reader.preview.feedbackToggleTitle')}
          >
            <MessageSquare className='size-4 shrink-0' aria-hidden='true' />
            <span className='sr-only sm:not-sr-only'>
              {t('workspace.reader.preview.feedbackToggleLabel')}
            </span>
          </Pressable>

          <Pressable
            type='button'
            onClick={toggleFullscreen}
            className='hidden sm:inline-flex rounded-none border border-studio-line-control hover:border-studio-ink bg-studio-paper-pure text-studio-ink min-h-9 min-w-9 items-center justify-center cursor-pointer focus-ring'
            aria-label={
              isFullscreen
                ? t('workspace.reader.preview.exitFullscreen')
                : t('workspace.reader.preview.enterFullscreen')
            }
            title={
              isFullscreen
                ? t('workspace.reader.preview.exitFullscreen')
                : t('workspace.reader.preview.enterFullscreen')
            }
          >
            {isFullscreen ? (
              <Minimize2 className='size-4' aria-hidden='true' />
            ) : (
              <Maximize2 className='size-4' aria-hidden='true' />
            )}
          </Pressable>
        </div>
      </header>

      {isCompactViewport && (chapterData.chapterTitle || chapterData.recipientEmail) && (
        <div
          className='border-b border-studio-line-soft bg-studio-paper-pure px-3 py-1.5 text-xs text-studio-ink-muted flex flex-wrap items-center gap-x-2 gap-y-0.5'
          data-testid='preview-mobile-meta'
        >
          {chapterData.chapterTitle && (
            <span className='font-medium text-studio-ink'>{chapterData.chapterTitle}</span>
          )}
          {chapterData.chapterTitle && chapterData.recipientEmail && (
            <span className='text-studio-ink-subtle' aria-hidden='true'>
              ·
            </span>
          )}
          {chapterData.recipientEmail && (
            <span className='break-all'>
              {t('workspace.reader.preview.recipientLabel')} {chapterData.recipientEmail}
            </span>
          )}
        </div>
      )}

      {/* Main Reader Content */}
      <div className='flex-1 flex flex-col lg:flex-row min-h-0'>
        {/* Page Viewer Area */}
        <main className='flex-1 min-w-0 flex flex-col items-center bg-studio-zone px-3 py-4 sm:px-6 sm:py-5'>
          {/* Navigation Controls Bar */}
          {totalPages > 0 && (
            <div className='w-full max-w-[850px] flex flex-wrap items-center justify-between gap-2 pb-3 text-xs text-studio-ink-muted'>
              <div className='flex flex-wrap items-center gap-1.5 min-w-0'>
                <span className='font-semibold tabular-nums text-studio-ink'>
                  {currentPageIndex + 1} / {totalPages}
                </span>
                {currentPage && (
                  <span className='text-studio-ink-subtle'>
                    ·{' '}
                    {t('workspace.reader.preview.versionBadge', {
                      version: currentPage.versionNumber,
                    })}
                  </span>
                )}
                <span className='text-studio-ink-subtle'>
                  ·{' '}
                  {isRTL
                    ? t('workspace.reader.preview.rtlBadge')
                    : t('workspace.reader.preview.ltrBadge')}
                </span>
              </div>

              <div className='flex items-center gap-2'>
                <div
                  className='inline-flex border border-studio-ink bg-studio-paper-pure divide-x divide-studio-ink rounded-none'
                  role='group'
                  aria-label={t('workspace.reader.preview.viewModeAria')}
                >
                  <Pressable
                    type='button'
                    onClick={() => setViewMode('single')}
                    aria-pressed={viewMode === 'single'}
                    aria-label={t('workspace.reader.preview.viewModeSingle')}
                    className={`min-h-9 min-w-9 max-sm:min-h-10 max-sm:min-w-10 px-2.5 inline-flex items-center justify-center gap-1.5 text-xs font-medium rounded-none cursor-pointer focus-ring ${
                      viewMode === 'single'
                        ? 'bg-studio-ink text-studio-paper-pure'
                        : 'bg-studio-paper-pure text-studio-ink hover:bg-studio-hover'
                    }`}
                    data-testid='view-mode-single'
                  >
                    <FileImage className='size-4 shrink-0' aria-hidden='true' />
                    <span className='hidden sm:inline'>
                      {t('workspace.reader.preview.viewModeSingle')}
                    </span>
                  </Pressable>
                  <Pressable
                    type='button'
                    onClick={() => setViewMode('scroll')}
                    aria-pressed={viewMode === 'scroll'}
                    aria-label={t('workspace.reader.preview.viewModeScroll')}
                    className={`min-h-9 min-w-9 max-sm:min-h-10 max-sm:min-w-10 px-2.5 inline-flex items-center justify-center gap-1.5 text-xs font-medium rounded-none cursor-pointer focus-ring ${
                      viewMode === 'scroll'
                        ? 'bg-studio-ink text-studio-paper-pure'
                        : 'bg-studio-paper-pure text-studio-ink hover:bg-studio-hover'
                    }`}
                    data-testid='view-mode-scroll'
                  >
                    <Rows3 className='size-4 shrink-0' aria-hidden='true' />
                    <span className='hidden sm:inline'>
                      {t('workspace.reader.preview.viewModeScroll')}
                    </span>
                  </Pressable>
                </div>

                {viewMode === 'single' && (
                  <div className='inline-flex items-center gap-1.5'>
                    <Pressable
                      type='button'
                      onClick={isRTL ? handleNextPage : handlePrevPage}
                      disabled={isRTL ? currentPageIndex >= totalPages - 1 : currentPageIndex <= 0}
                      className='min-h-9 min-w-9 max-sm:min-h-10 max-sm:min-w-10 px-2.5 border border-studio-ink bg-studio-paper-pure text-studio-ink hover:bg-studio-hover disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1 text-xs font-medium rounded-none cursor-pointer focus-ring'
                      data-testid='nav-prev-btn'
                      title={
                        isRTL
                          ? t('workspace.reader.preview.nextPageRtlTitle')
                          : t('workspace.reader.preview.prevPageTitle')
                      }
                    >
                      <ChevronLeft className='size-4 shrink-0' aria-hidden='true' />
                      <span className='hidden sm:inline'>
                        {isRTL
                          ? t('workspace.reader.preview.nextPageRtl')
                          : t('workspace.reader.preview.prevPage')}
                      </span>
                    </Pressable>

                    <Pressable
                      type='button'
                      onClick={isRTL ? handlePrevPage : handleNextPage}
                      disabled={isRTL ? currentPageIndex <= 0 : currentPageIndex >= totalPages - 1}
                      className='min-h-9 min-w-9 max-sm:min-h-10 max-sm:min-w-10 px-2.5 border border-studio-ink bg-studio-paper-pure text-studio-ink hover:bg-studio-hover disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1 text-xs font-medium rounded-none cursor-pointer focus-ring'
                      data-testid='nav-next-btn'
                      title={
                        isRTL
                          ? t('workspace.reader.preview.prevPageRtlTitle')
                          : t('workspace.reader.preview.nextPageTitle')
                      }
                    >
                      <span className='hidden sm:inline'>
                        {isRTL
                          ? t('workspace.reader.preview.prevPageRtl')
                          : t('workspace.reader.preview.nextPage')}
                      </span>
                      <ChevronRight className='size-4 shrink-0' aria-hidden='true' />
                    </Pressable>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Page Image Container with Panels & Mandatory Diagonal Repeating Watermark */}
          <div
            className='pf-paper-light relative w-full max-w-[850px] border border-studio-ink bg-studio-paper-pure text-studio-ink overflow-hidden rounded-none flex items-center justify-center'
            data-testid='preview-page-container'
          >
            {viewMode === 'scroll' && totalPages > 0 ? (
              <div className='w-full flex flex-col items-center divide-y divide-studio-line-soft'>
                {chapterData.pages.map((page, index) => renderPageCanvas(page, index))}
              </div>
            ) : currentPage ? (
              renderPageCanvas(currentPage, currentPageIndex)
            ) : (
              <div className='min-h-[320px] flex flex-col items-center justify-center p-8 text-center gap-1.5'>
                <FileImage className='size-6 text-studio-ink-muted mb-1' aria-hidden='true' />
                <p className='text-sm font-semibold text-studio-ink'>
                  {t('workspace.reader.preview.emptyChapter')}
                </p>
                <p className='text-xs text-studio-ink-muted'>
                  {t('workspace.reader.preview.emptyChapterHint')}
                </p>
              </div>
            )}
          </div>

          {/* Quiet reader footer */}
          <div className='w-full max-w-[850px] mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-studio-ink-subtle'>
            {totalPages > 0 && <span>{t('workspace.reader.preview.readingHint')}</span>}
            <div className='flex flex-wrap items-center gap-x-3 gap-y-1'>
              <span>
                {t('workspace.reader.preview.expiresLabel')}{' '}
                <span className='tabular-nums text-studio-ink-muted'>
                  {formatDateTime(chapterData.expiresAt, dateLocale)}
                </span>
              </span>
              <span data-testid='watermark-badge'>
                {t('workspace.reader.preview.watermarkBadge')}
              </span>
            </div>
          </div>
        </main>

        {/* Quiet Feedback Column (beside on desktop, below on phone) */}
        {isFeedbackOpen && (
          <aside
            id='preview-feedback-panel'
            className='w-full lg:w-[360px] xl:w-[380px] shrink-0 bg-studio-paper-pure border-t lg:border-t-0 lg:border-l border-studio-ink p-4 sm:p-5 flex flex-col lg:sticky lg:top-14 lg:max-h-[calc(100dvh-3.5rem)] lg:overflow-y-auto'
            data-testid='feedback-drawer'
          >
            <div className='flex items-center justify-between border-b border-studio-line-soft pb-3 mb-4'>
              <h2 className='text-sm font-bold text-studio-ink'>
                {t('workspace.reader.preview.feedbackHeading')}
              </h2>
              <Pressable
                type='button'
                onClick={() => setIsFeedbackOpen(false)}
                aria-label={t('common.actions.close')}
                className='size-8 max-sm:min-h-10 max-sm:min-w-10 rounded-none border border-studio-line-control hover:border-studio-ink inline-flex items-center justify-center text-studio-ink-muted hover:text-studio-ink cursor-pointer focus-ring'
              >
                <X className='size-4' aria-hidden='true' />
              </Pressable>
            </div>

            {/* Scope selector */}
            <div className='mb-3'>
              <span className='block text-xs font-semibold text-studio-ink mb-1.5'>
                {t('workspace.reader.preview.scopeLabel')}
              </span>
              <div className='grid grid-cols-3 border border-studio-ink bg-studio-paper-pure divide-x divide-studio-ink text-xs rounded-none'>
                <Pressable
                  type='button'
                  onClick={() => {
                    setFeedbackScope('chapter');
                    setSelectedPanel(null);
                  }}
                  className={`min-h-9 max-sm:min-h-10 px-1.5 text-center rounded-none cursor-pointer focus-ring ${
                    feedbackScope === 'chapter'
                      ? 'bg-studio-ink text-studio-paper-pure font-semibold'
                      : 'bg-studio-paper-pure text-studio-ink-muted hover:bg-studio-hover hover:text-studio-ink'
                  }`}
                  data-testid='scope-chapter-btn'
                >
                  {t('workspace.reader.preview.scopeBtnChapter')}
                </Pressable>
                <Pressable
                  type='button'
                  disabled={totalPages === 0}
                  onClick={() => {
                    setFeedbackScope('page');
                    setSelectedPanel(null);
                  }}
                  className={`min-h-9 max-sm:min-h-10 px-1.5 text-center rounded-none cursor-pointer focus-ring disabled:opacity-40 disabled:cursor-not-allowed ${
                    feedbackScope === 'page'
                      ? 'bg-studio-ink text-studio-paper-pure font-semibold'
                      : 'bg-studio-paper-pure text-studio-ink-muted hover:bg-studio-hover hover:text-studio-ink'
                  }`}
                  data-testid='scope-page-btn'
                >
                  {totalPages > 1
                    ? t('workspace.reader.preview.scopeBtnPageGeneric')
                    : t('workspace.reader.preview.scopeBtnPage', { number: currentPageIndex + 1 })}
                </Pressable>
                <Pressable
                  type='button'
                  disabled={totalPages === 0}
                  onClick={() => setFeedbackScope('panel')}
                  className={`min-h-9 max-sm:min-h-10 px-1.5 text-center rounded-none cursor-pointer focus-ring disabled:opacity-40 disabled:cursor-not-allowed ${
                    feedbackScope === 'panel'
                      ? 'bg-studio-ink text-studio-paper-pure font-semibold'
                      : 'bg-studio-paper-pure text-studio-ink-muted hover:bg-studio-hover hover:text-studio-ink'
                  }`}
                  data-testid='scope-panel-btn'
                >
                  {selectedPanel
                    ? t('workspace.reader.preview.scopeBtnPanel', {
                        number: selectedPanel.panelNumber,
                      })
                    : t('workspace.reader.preview.scopeBtnPanelEmpty')}
                </Pressable>
              </div>
            </div>

            {/* Scope hint (only when no other control already names the target) */}
            {(feedbackScope === 'chapter' || (feedbackScope === 'panel' && !selectedPanel)) && (
              <p className='mb-3 text-xs text-studio-ink-muted'>
                {feedbackScope === 'chapter' ? (
                  t('workspace.reader.preview.scopeHintChapter')
                ) : (
                  <span className='text-studio-accent-text'>
                    {t('workspace.reader.preview.scopeHintPanelSelect')}
                  </span>
                )}
              </p>
            )}

            {/* Success notification */}
            {feedbackSuccess && (
              <div
                ref={successBannerRef}
                role='status'
                className='mb-3 flex items-start justify-between gap-2 border border-studio-success bg-studio-mint-soft px-3 py-2.5 text-xs text-studio-ink rounded-none'
                data-testid='feedback-success-banner'
              >
                <div className='flex items-start gap-2 min-w-0'>
                  <CheckCircle2
                    className='size-4 shrink-0 text-studio-success mt-0.5'
                    aria-hidden='true'
                  />
                  <span>{t('workspace.reader.preview.feedbackSuccess')}</span>
                </div>
                <Pressable
                  type='button'
                  onClick={() => {
                    if (successTimerRef.current !== null) {
                      window.clearTimeout(successTimerRef.current);
                      successTimerRef.current = null;
                    }
                    setFeedbackSuccess(false);
                    messageInputRef.current?.focus();
                  }}
                  aria-label={t('common.actions.close')}
                  data-testid='dismiss-feedback-success-btn'
                  className='min-h-7 min-w-7 max-sm:min-h-10 max-sm:min-w-10 shrink-0 inline-flex items-center justify-center rounded-none text-studio-ink hover:bg-studio-paper-pure cursor-pointer focus-ring'
                >
                  <X className='size-3.5' aria-hidden='true' />
                </Pressable>
              </div>
            )}

            {/* Error notification */}
            {feedbackError && (
              <div
                role='alert'
                className='mb-3 flex items-start justify-between gap-2 border border-studio-danger bg-studio-danger-soft px-3 py-2.5 text-xs text-studio-danger rounded-none'
                data-testid='feedback-error-banner'
              >
                <div className='flex items-start gap-2 min-w-0'>
                  <AlertTriangle className='size-4 shrink-0 mt-0.5' aria-hidden='true' />
                  <span className='break-words'>{feedbackError}</span>
                </div>
                <Pressable
                  type='button'
                  onClick={() => {
                    setFeedbackError(null);
                    messageInputRef.current?.focus();
                  }}
                  aria-label={t('common.actions.close')}
                  data-testid='dismiss-feedback-error-btn'
                  className='min-h-7 min-w-7 max-sm:min-h-10 max-sm:min-w-10 shrink-0 inline-flex items-center justify-center rounded-none text-studio-danger hover:bg-studio-paper-pure cursor-pointer focus-ring'
                >
                  <X className='size-3.5' aria-hidden='true' />
                </Pressable>
              </div>
            )}

            {/* Feedback input form */}
            <form onSubmit={handleSubmitFeedback} className='flex flex-col gap-3'>
              <div>
                <label
                  htmlFor='reviewer-name'
                  className='block text-xs font-semibold text-studio-ink mb-1'
                >
                  {t('workspace.reader.preview.reviewerNameLabel')}
                </label>
                <input
                  id='reviewer-name'
                  value={reviewerName}
                  maxLength={80}
                  onChange={(e) => setReviewerName(e.target.value)}
                  placeholder={t('workspace.reader.preview.reviewerNamePlaceholder')}
                  className='w-full max-sm:min-h-10 px-3 py-2 bg-studio-paper-pure border border-studio-line-control rounded-none text-xs text-studio-ink placeholder:text-studio-ink-faint focus:border-studio-ink focus-visible:outline-2 focus-visible:outline-studio-focus-ring focus-visible:outline-offset-0'
                  data-testid='reviewer-name-input'
                />
              </div>

              {feedbackScope !== 'chapter' && totalPages > 1 && (
                <div>
                  <label
                    htmlFor='feedback-page'
                    className='block text-xs font-semibold text-studio-ink mb-1'
                  >
                    {t('workspace.reader.preview.feedbackPageLabel')}
                  </label>
                  <select
                    id='feedback-page'
                    value={currentPageIndex}
                    onChange={(e) => {
                      setCurrentPageIndex(Number(e.target.value));
                      setSelectedPanel(null);
                    }}
                    className='w-full max-sm:min-h-10 px-3 py-2 bg-studio-paper-pure border border-studio-line-control rounded-none text-xs text-studio-ink focus:border-studio-ink focus-visible:outline-2 focus-visible:outline-studio-focus-ring focus-visible:outline-offset-0'
                    data-testid='feedback-page-select'
                  >
                    {chapterData.pages.map((p, idx) => (
                      <option key={p.pageId} value={idx}>
                        {t('workspace.reader.preview.feedbackPageOption', {
                          number: p.pageNumber,
                        })}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className='flex flex-col'>
                <label
                  htmlFor='feedback-message'
                  className='block text-xs font-semibold text-studio-ink mb-1'
                >
                  {t('workspace.reader.preview.feedbackMessageLabel')}
                </label>
                <textarea
                  ref={messageInputRef}
                  id='feedback-message'
                  required
                  maxLength={2000}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={t('workspace.reader.preview.feedbackMessagePlaceholder')}
                  className='w-full min-h-[140px] p-3 bg-studio-paper-pure border border-studio-line-control rounded-none text-xs text-studio-ink placeholder:text-studio-ink-faint focus:border-studio-ink focus-visible:outline-2 focus-visible:outline-studio-focus-ring focus-visible:outline-offset-0 resize-y'
                  data-testid='feedback-message-input'
                />
                <div className='text-right text-xs text-studio-ink-subtle tabular-nums mt-1'>
                  {t('workspace.reader.preview.charCount', { count: message.length })}
                </div>
              </div>

              <Pressable
                type='submit'
                disabled={
                  submittingFeedback ||
                  !message.trim() ||
                  (feedbackScope === 'panel' && !selectedPanel)
                }
                className='w-full min-h-10 rounded-none border border-studio-ink bg-studio-action hover:bg-studio-action-hover disabled:opacity-45 disabled:cursor-not-allowed text-studio-accent-ink font-semibold text-xs inline-flex items-center justify-center gap-2 transition-studio cursor-pointer focus-ring'
                data-testid='submit-feedback-btn'
              >
                {submittingFeedback ? (
                  <Spinner size='sm' tone='current' />
                ) : (
                  <Send className='size-4' aria-hidden='true' />
                )}
                <span>{t('workspace.reader.preview.submitFeedback')}</span>
              </Pressable>
            </form>

            {sentFeedback.length > 0 && (
              <div
                className='mt-5 pt-4 border-t border-studio-line-soft'
                data-testid='sent-feedback-list'
              >
                <h3 className='text-xs font-semibold text-studio-ink mb-2'>
                  {t('workspace.reader.preview.sentFeedbackTitle', { count: sentFeedback.length })}
                </h3>
                <ul className='divide-y divide-studio-line-soft border-t border-studio-line-soft'>
                  {sentFeedback.map((fb) => (
                    <li key={fb.id} className='py-2.5 text-xs space-y-1'>
                      <div className='flex items-center justify-between gap-2 text-studio-ink-subtle tabular-nums'>
                        <StatusText tone='done'>{fb.label}</StatusText>
                        <span>{formatTime(fb.createdAt, dateLocale)}</span>
                      </div>
                      <p className='text-studio-ink whitespace-pre-wrap break-words'>
                        {fb.message}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </aside>
        )}
      </div>

      {showHandoff && token && (
        <ReviewHandoffModal token={token} onClose={() => setShowHandoff(false)} />
      )}
    </div>
  );
};
export default PublicPreviewView;
