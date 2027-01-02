import React, { Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useIsPersonalWorkspace } from '@/hooks/queries/useWorkspaces';
import { Link, Outlet, matchPath, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Command,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  RotateCcw,
  Send,
  UploadCloud,
  LayoutTemplate,
  Type,
  ShieldCheck,
  BookMarked,
  Kanban,
  Users,
} from 'lucide-react';
import { BrandMark } from '@/shared/components/BrandMark';
import { ErrorBoundary } from '@/shared/components/ErrorBoundary';
import { RouteFallback } from '@/shared/components/RouteFallback';
import { CountChip, Pressable } from '@/shared/ui';
import { Button } from '@/shared/ui/Button';
import { Spinner } from '@/shared/ui/Spinner';
import { FocusResubmitControl } from './FocusResubmitControl';
import { MangaProject } from '@/types';
import { getRoleDefaultPath } from '@/roles/roles';
import { seriesService } from '@/services/series.service';
import { formatChapterLabel } from '@/shared/features/pipeline-board/productionBoard.utils';
import { LanguageSwitcher, useTranslation } from '@/lib/i18n';
import { CurrentUser } from './AppShell';
import { AppShellSidebar } from './AppShellSidebar';
import {
  hasNativeInvoker,
  invokerAttrs,
  positionPopoverFallback,
  safeHidePopover,
  safeShowPopover,
} from '@/shared/views/studio-overview/popoverMenu';
import { useMyTodos } from '@/shared/features/my-todos/useMyTodos';
import { useSidebarTheme } from './useSidebarTheme';
import { buildNav, isNavRole, markActiveNavItem } from './nav/buildNav';
import { workStageLabel } from '@/shared/lib/workDisplay';
import {
  buildChapterProductionUrl,
  buildEditorReviewQueueUrl,
  buildSeriesPath,
  LETTERER_DESK_ROUTE,
} from './routePaths';
import {
  FocusHeaderContext,
  useFocusHeaderContext,
  type FocusHeaderConfig,
  type FocusHeaderContextValue,
} from './focusHeaderContext';

export type { FocusChapterOption, FocusHeaderConfig, FocusStageItem } from './focusHeaderContext';
export { useFocusHeaderContext };

export interface FocusWorkspaceLayoutProps {
  currentUser: CurrentUser;
  activeWorkspace?: { id?: string; name: string } | null;
  activeSeries?: MangaProject | { id?: string; title: string; subtitle?: string } | null;
  onLogout?: () => void;
  children?: React.ReactNode;
}

export interface FocusStudioHeaderBarProps {
  workspaceId?: string;
  seriesId?: string;
  chapterId?: string | null;
  pathname: string;
  userRole?: string | number | null;
  userName?: string;
  userInitials?: string;
  workspaceName?: string;
  activeSeriesTitle?: string;
  headerConfig?: FocusHeaderConfig | null;
  isExiting?: boolean;
  onBack?: () => void;
  onEnterFocusMode?: () => void;
  showFocusControls?: boolean;
}

function getReadableWorkspaceTitle(
  pathname: string,
  t: (k: string, fallback?: string) => string,
): string {
  if (pathname.includes('/artist')) return t('navigation.focus.workspaceTitle.artist');
  if (pathname.includes('/script/review')) return t('navigation.focus.workspaceTitle.scriptReview');
  if (pathname.includes('/script')) return t('navigation.focus.workspaceTitle.script');
  if (pathname.includes('/letterer')) return t('navigation.focus.workspaceTitle.letterer');
  if (pathname.includes('/chapter-review'))
    return t('navigation.focus.workspaceTitle.chapterReview');
  if (pathname.includes('/editor/bible')) return t('navigation.focus.workspaceTitle.bibleReview');
  if (pathname.includes('/editor/desk') || pathname.includes('/review-queue'))
    return t('workspace.editorReviewQueue.title', 'Cần duyệt');
  if (pathname.includes('/review/')) return t('navigation.focus.workspaceTitle.review');
  if (pathname.includes('/task/')) return t('navigation.focus.workspaceTitle.task');
  return t('navigation.focus.workspaceTitle.default');
}

function formatFallbackChapterText(
  chapterId: string,
  t: (k: string, params?: Record<string, string | number>) => string,
): string {
  const cleaned = chapterId.replace(/^chapter-?/i, '').replace(/^chap-?/i, '');
  if (/^\d+$/.test(cleaned)) {
    return t('navigation.focus.chapterFallback', { number: cleaned });
  }
  return t('navigation.focus.chapterOpen');
}

/**
 * Header dùng chung cho không gian làm việc tập trung (chuẩn Stitch Design,
 * hiển thị đường dẫn Bộ truyện / Chương, thanh công đoạn và nút Nộp chuyển bước).
 */
export const FocusStudioHeaderBar: React.FC<FocusStudioHeaderBarProps> = ({
  workspaceId,
  seriesId,
  chapterId,
  pathname,
  userRole,
  workspaceName,
  activeSeriesTitle,
  headerConfig,
  onEnterFocusMode,
  showFocusControls = true,
}) => {
  const { t } = useTranslation();

  const isWriterScriptEditor =
    pathname.includes('/script/editor') ||
    (pathname.includes('/script') &&
      !pathname.includes('/review') &&
      !pathname.includes('/editor/desk') &&
      !pathname.includes('/review-queue') &&
      !pathname.includes('/artist'));

  const normalizedRole = String(userRole ?? '').toUpperCase();
  // Writer soạn xong luôn về Tổng quan series, không qua khung Sản xuất chương (spec V3 §13).
  const isWriterDesk = normalizedRole === 'WRITER' && isWriterScriptEditor;
  const artistDesk = /\/artist\/desk\/?$/.test(pathname);
  const isAuthoringDesk = normalizedRole === 'ARTIST' && pathname.includes('/artist');
  const resolvedSeriesPath =
    headerConfig?.seriesPath ||
    (workspaceId && seriesId
      ? isWriterDesk
        ? buildSeriesPath(workspaceId, seriesId, 'overview')
        : isAuthoringDesk
          ? buildChapterProductionUrl(workspaceId, seriesId, { chapterId: chapterId ?? undefined })
          : getRoleDefaultPath(userRole || 'ARTIST', workspaceId, seriesId)
      : workspaceId
        ? `/workspaces/${workspaceId}/series`
        : '/workspaces');

  const resolvedSeriesTitle =
    headerConfig?.seriesTitle ||
    (activeSeriesTitle && activeSeriesTitle !== 'PanelForge Studio'
      ? activeSeriesTitle
      : undefined) ||
    workspaceName ||
    t('navigation.focus.defaultSeries');

  const activeChapterId = headerConfig?.currentChapterId ?? chapterId ?? null;
  const chapters = headerConfig?.chapters ?? [];
  const activeChapter = chapters.find((c) => c.id === activeChapterId) || null;

  const resolvedChapterPath =
    headerConfig?.chapterPath ||
    (!isWriterDesk && workspaceId && seriesId && activeChapterId
      ? buildChapterProductionUrl(workspaceId, seriesId, { chapterId: activeChapterId })
      : resolvedSeriesPath);
  // Plan 17 §4.3: bàn làm việc quay về khung chương ("‹ Ch.N"); chưa biết số chương thì về series.
  const backChapterNumber = isWriterDesk ? null : (activeChapter?.chapterNumber ?? null);

  const stages = headerConfig?.stages ?? [];
  const currentStageIndex = headerConfig?.currentStageIndex ?? 0;
  const viewStageIndex = headerConfig?.viewStageIndex ?? null;
  const onSelectStage = headerConfig?.onSelectStage;
  const isStageFlowCompleted = Boolean(headerConfig?.isStageFlowCompleted);
  const isSubmittingStage = Boolean(headerConfig?.isSubmittingStage);
  const isLastStage = stages.length > 0 && currentStageIndex >= stages.length - 1;

  const canWithdraw = Boolean(headerConfig?.onWithdrawStage) && !headerConfig?.isWithdrawDisabled;
  const showWithdrawBtn = Boolean(
    headerConfig?.onWithdrawStage || headerConfig?.showWithdrawButton,
  );
  const withdrawInMenu = Boolean(headerConfig?.withdrawInMenu);

  // Menu ⋯ (Popover API) cho thao tác lùi công đoạn khi withdrawInMenu
  const stageMenuId = useId();
  const stageMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const stageMenuRef = useRef<HTMLDivElement>(null);
  const [stageMenuOpen, setStageMenuOpen] = useState(false);
  useEffect(() => {
    const menu = stageMenuRef.current;
    if (!menu) return;
    const onToggle = (e: Event) => {
      const open = (e as ToggleEvent).newState === 'open';
      setStageMenuOpen(open);
      if (open) positionPopoverFallback(stageMenuTriggerRef.current, menu);
    };
    menu.addEventListener('toggle', onToggle);
    return () => menu.removeEventListener('toggle', onToggle);
  }, [withdrawInMenu, showWithdrawBtn]);
  const toggleStageMenu = () => {
    if (hasNativeInvoker()) return;
    const menu = stageMenuRef.current;
    if (!stageMenuOpen) {
      positionPopoverFallback(stageMenuTriggerRef.current, menu);
      safeShowPopover(menu, stageMenuTriggerRef.current);
      setStageMenuOpen(true);
    } else {
      safeHidePopover(menu);
      setStageMenuOpen(false);
    }
  };
  const runWithdrawFromMenu = () => {
    safeHidePopover(stageMenuRef.current);
    setStageMenuOpen(false);
    headerConfig?.onWithdrawStage?.();
  };

  const resubmitPrimary =
    artistDesk && Boolean(headerConfig?.onResubmitStage) && !headerConfig?.primaryAction;
  const resubmitInMenu =
    artistDesk &&
    Boolean(headerConfig?.primaryAction && headerConfig.onResubmitStage) &&
    showWithdrawBtn &&
    withdrawInMenu;
  const submitButton = headerConfig?.onSubmitStage && (
    <div className={resubmitPrimary ? 'flex w-full' : 'inline-flex items-center gap-2 shrink-0'}>
      <Pressable
        type='button'
        onClick={() => {
          if (resubmitPrimary) safeHidePopover(stageMenuRef.current);
          headerConfig.onSubmitStage?.();
        }}
        disabled={isSubmittingStage || headerConfig.isSubmitDisabled}
        data-testid='focus-submit-stage-btn'
        aria-describedby={
          artistDesk && headerConfig.isSubmitDisabled && headerConfig.submitDisabledReason
            ? 'artist-submit-disabled-reason'
            : undefined
        }
        data-demoted={(artistDesk ? resubmitPrimary : headerConfig.demoteSubmit) || undefined}
        title={
          headerConfig.isSubmitDisabled && headerConfig.submitDisabledReason
            ? headerConfig.submitDisabledReason
            : headerConfig.submitButtonLabel
              ? t('navigation.focus.submitCustomTooltip', {
                  label: headerConfig.submitButtonLabel,
                })
              : isLastStage
                ? t('navigation.focus.submitFinalTooltip')
                : t('navigation.focus.submitStageTooltip')
        }
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold shadow-2xs active:scale-95 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed shrink-0 whitespace-nowrap ${
          resubmitPrimary
            ? 'w-full text-studio-ink hover:bg-studio-hover shadow-none'
            : !artistDesk && headerConfig.demoteSubmit
              ? 'border border-studio-line-control bg-studio-paper-pure text-studio-ink hover:bg-studio-hover'
              : 'bg-studio-accent-hover text-studio-accent-ink hover:bg-studio-accent-dark'
        }`}
      >
        {isSubmittingStage ? (
          <Spinner />
        ) : isLastStage ? (
          <Send className='w-3.5 h-3.5' />
        ) : (
          <UploadCloud className='w-3.5 h-3.5' />
        )}
        <span>
          {isSubmittingStage
            ? t('navigation.focus.submitting')
            : resubmitPrimary
              ? t('navigation.focus.submitOtherPages')
              : headerConfig.submitButtonLabel || t('navigation.focus.submitBtn')}
        </span>
      </Pressable>
      {!artistDesk && headerConfig.isSubmitDisabled && headerConfig.submitDisabledReason && (
        <span
          data-testid='focus-submit-disabled-reason'
          title={headerConfig.submitDisabledReason}
          className='hidden xl:inline max-w-[220px] truncate text-xs text-studio-ink-muted'
        >
          {headerConfig.submitDisabledReason}
        </span>
      )}
    </div>
  );
  return (
    <header
      className={
        artistDesk
          ? 'flex min-h-14 shrink-0 items-center gap-1 md:gap-2 border-b border-studio-line-soft bg-studio-paper-pure px-2 md:px-4 z-30 [&_button]:rounded-none [&_button]:min-h-10 [&_select]:min-h-10 [&_a]:min-h-10 [&_a]:inline-flex [&_a]:items-center'
          : 'pf-topbar min-h-16 bg-studio-paper-pure border-b border-studio-line-soft px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0 z-30 select-none'
      }
      data-testid='focus-studio-header'
    >
      {/* Phía trái: Breadcrumb Series › Chương n: <title> (Stitch) */}
      <nav
        aria-label={t('navigation.focus.breadcrumbAria')}
        className='flex items-center gap-1 min-w-0 text-xs text-studio-ink-muted'
      >
        <Link
          to={backChapterNumber != null ? resolvedChapterPath : resolvedSeriesPath}
          data-testid='focus-series-link'
          aria-label={artistDesk ? t('navigation.menu.chapterProduction') : undefined}
          title={
            backChapterNumber != null
              ? t('navigation.focus.backToChapterTooltip', {
                  number: backChapterNumber,
                  title: resolvedSeriesTitle,
                })
              : t('navigation.focus.openSeriesTooltip', { title: resolvedSeriesTitle })
          }
          className={
            artistDesk
              ? 'focus-ring w-10 md:w-auto shrink-0 justify-center font-semibold text-studio-ink hover:text-studio-accent-hover'
              : 'font-semibold text-studio-ink hover:text-studio-accent-hover transition-colors truncate max-w-[140px] sm:max-w-[165px]'
          }
        >
          {artistDesk ? (
            <>
              <ArrowLeft className='size-4 md:hidden' aria-hidden='true' />
              <span className='hidden md:inline'>{t('navigation.menu.chapterProduction')}</span>
            </>
          ) : backChapterNumber != null ? (
            t('navigation.focus.backToChapter', { number: backChapterNumber })
          ) : (
            resolvedSeriesTitle
          )}
        </Link>

        {(chapters.length > 0 || activeChapterId) && (
          <>
            <ChevronRight
              className={
                artistDesk
                  ? 'hidden md:block size-3.5 text-studio-ink-faint shrink-0'
                  : 'w-3.5 h-3.5 text-studio-ink-faint shrink-0'
              }
              aria-hidden='true'
            />
            <div
              data-testid='focus-chapter-breadcrumb'
              className='inline-flex items-center min-w-0 max-w-[240px]'
            >
              {chapters.length > 0 && headerConfig?.onSelectChapter ? (
                <select
                  aria-label={t('navigation.header.chapter', 'Chọn chương')}
                  data-testid='focus-chapter-select'
                  value={activeChapterId || chapters[0].id}
                  onChange={(e) => headerConfig.onSelectChapter?.(e.target.value)}
                  className='w-auto max-w-full truncate focus-ring min-h-9 cursor-pointer border border-studio-ink bg-studio-paper-pure px-2 text-xs font-medium text-studio-ink'
                >
                  {chapters.map((ch) => {
                    const baseLabel = formatChapterLabel(ch.chapterNumber, ch.title);
                    const displayLabel =
                      isWriterScriptEditor && headerConfig?.showScriptSuffix !== false
                        ? `${baseLabel} ${t('navigation.breadcrumbs.scriptSuffix', '(Kịch bản)')}`
                        : baseLabel;
                    return (
                      <option key={ch.id} value={ch.id}>
                        {displayLabel}
                      </option>
                    );
                  })}
                </select>
              ) : (
                <Link
                  to={resolvedChapterPath}
                  data-testid='focus-chapter-link'
                  className='font-semibold text-studio-ink hover:text-studio-accent-hover transition-colors truncate'
                >
                  {(() => {
                    const base = activeChapter
                      ? formatChapterLabel(activeChapter.chapterNumber, activeChapter.title)
                      : activeChapterId
                        ? formatFallbackChapterText(activeChapterId, t)
                        : t('navigation.header.currentChapter', 'Chương đang mở');
                    return isWriterScriptEditor && headerConfig?.showScriptSuffix !== false
                      ? `${base} ${t('navigation.breadcrumbs.scriptSuffix', '(Kịch bản)')}`
                      : base;
                  })()}
                </Link>
              )}
            </div>
            {headerConfig?.chapterMeta && (
              <span
                className={
                  artistDesk
                    ? 'ml-2 hidden border-l border-studio-line pl-3 lg:inline whitespace-nowrap text-xs ' +
                      (headerConfig.isChapterMetaOverdue
                        ? 'text-studio-danger'
                        : 'text-studio-ink-muted')
                    : headerConfig.isChapterMetaOverdue
                      ? 'ml-2 border-l border-studio-line pl-3 text-xs font-semibold text-studio-danger'
                      : 'ml-2 border-l border-studio-line pl-3 text-xs text-studio-ink-muted'
                }
                data-testid='focus-chapter-meta'
                data-overdue={headerConfig.isChapterMetaOverdue ? 'true' : undefined}
              >
                {headerConfig.chapterMeta}
              </span>
            )}
          </>
        )}

        {stages.length === 0 && !activeChapterId && chapters.length === 0 && (
          <>
            <ChevronRight
              className='w-3.5 h-3.5 text-studio-ink-faint shrink-0'
              aria-hidden='true'
            />
            <span className='font-semibold text-studio-ink truncate'>
              {getReadableWorkspaceTitle(pathname, t)}
            </span>
          </>
        )}
      </nav>

      {/* Ở giữa: Hiển thị các công đoạn thực hiện (Stage Stepper) - chuẩn Stitch pill */}
      {stages.length > 0 && (
        <div className='flex items-center justify-center min-w-0 overflow-hidden'>
          <div
            data-testid='focus-stage-stepper'
            role='list'
            aria-label={t('navigation.focus.stageProgressAria')}
            className={
              artistDesk
                ? 'hidden xl:flex items-center gap-2 text-xs [&_[role=listitem]]:rounded-none [&_[role=listitem]]:bg-transparent [&_[role=listitem]]:text-studio-ink-muted [&_[aria-current]]:text-studio-ink [&_[role=listitem]]:shadow-none [&_svg]:text-studio-ink-muted'
                : 'hidden xl:flex items-center gap-1 px-2 py-1 rounded-full bg-studio-paper-warm border border-studio-line-soft text-xs shrink-0'
            }
          >
            {stages.map((stage, idx) => {
              const isAwaitingApproval =
                !isStageFlowCompleted && idx < currentStageIndex && stage.completed === false;
              const isCompleted =
                isStageFlowCompleted || (idx < currentStageIndex && !isAwaitingApproval);
              const isCurrent = !isStageFlowCompleted && idx === currentStageIndex;
              const isViewing = viewStageIndex !== null && viewStageIndex === idx;
              const isClickable = Boolean(
                onSelectStage && (isCompleted || isCurrent || isAwaitingApproval),
              );
              const stepState = isCompleted
                ? 'completed'
                : isAwaitingApproval
                  ? 'awaiting-approval'
                  : isCurrent
                    ? 'current'
                    : 'upcoming';

              const content = (
                <>
                  {isCompleted ? (
                    <CheckCircle2
                      className='w-3.5 h-3.5 text-studio-success shrink-0'
                      aria-hidden='true'
                    />
                  ) : isAwaitingApproval ? (
                    <Clock
                      className='w-3.5 h-3.5 text-studio-warning shrink-0'
                      aria-hidden='true'
                    />
                  ) : isCurrent ? (
                    <span
                      className='w-1.5 h-1.5 rounded-full bg-studio-accent-ink shrink-0'
                      aria-hidden='true'
                    />
                  ) : (
                    <span
                      className='w-1.5 h-1.5 rounded-full bg-studio-line-control shrink-0'
                      aria-hidden='true'
                    />
                  )}
                  <span>
                    {idx + 1}.{' '}
                    {normalizedRole === 'ARTIST' || normalizedRole === 'LETTERER'
                      ? workStageLabel(stage.label)
                      : stage.label}
                    {!artistDesk && isCurrent
                      ? ` (${t('navigation.focus.inProgressTag', 'đang làm')})`
                      : ''}
                    {isAwaitingApproval
                      ? ` (${t('navigation.focus.awaitingApprovalTag', 'chờ duyệt')})`
                      : ''}
                    {isViewing && !isCurrent
                      ? ` (${t('navigation.focus.viewingTag', 'đang xem')})`
                      : ''}
                  </span>
                </>
              );

              return (
                <React.Fragment key={stage.id}>
                  {idx > 0 && (
                    <ChevronRight
                      className='w-3 h-3 text-studio-ink-faint shrink-0'
                      aria-hidden='true'
                    />
                  )}
                  {isClickable ? (
                    <Pressable
                      type='button'
                      onClick={() => onSelectStage(idx)}
                      role='listitem'
                      data-testid={`focus-stage-step-${idx}`}
                      data-stage-id={stage.id}
                      data-stage-state={stepState}
                      aria-current={isViewing ? 'step' : isCurrent ? 'step' : undefined}
                      className={`flex items-center gap-1 transition-all whitespace-nowrap select-none cursor-pointer rounded-full ${
                        isViewing && !isCurrent
                          ? 'bg-studio-warning-soft text-studio-warning ring-1 ring-studio-warning-line px-2 py-0.5 font-semibold shadow-2xs'
                          : isCurrent
                            ? 'bg-studio-accent-hover text-studio-accent-ink px-2 py-0.5 font-semibold shadow-2xs'
                            : isCompleted
                              ? 'text-studio-success hover:bg-studio-track/60 font-medium px-1.5 py-0.5'
                              : isAwaitingApproval
                                ? 'text-studio-warning hover:bg-studio-track/60 font-medium px-1.5 py-0.5'
                                : 'text-studio-ink-subtle font-medium px-0.5 cursor-not-allowed'
                      }`}
                    >
                      {content}
                    </Pressable>
                  ) : (
                    <div
                      role='listitem'
                      data-testid={`focus-stage-step-${idx}`}
                      data-stage-id={stage.id}
                      data-stage-state={stepState}
                      aria-current={isCurrent ? 'step' : undefined}
                      className={`flex items-center gap-1 transition-all whitespace-nowrap select-none ${
                        isCurrent
                          ? 'bg-studio-accent-hover text-studio-accent-ink px-2 py-0.5 rounded-full font-semibold shadow-2xs'
                          : isCompleted
                            ? 'text-studio-success font-medium px-0.5'
                            : isAwaitingApproval
                              ? 'text-studio-warning font-medium px-0.5'
                              : 'text-studio-ink-faint font-medium px-0.5'
                      }`}
                    >
                      {content}
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>
      )}

      {/* Phía phải: Nút Rút bài / Nộp qua công đoạn / Gửi duyệt kịch bản */}
      <div
        className={
          artistDesk
            ? 'ml-auto flex shrink-0 items-center gap-1 md:gap-2'
            : 'pf-topbar-actions ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-1.5'
        }
      >
        {!artistDesk && <LanguageSwitcher className='shrink-0' />}
        {headerConfig?.readerUrl && (
          <Link
            to={headerConfig.readerUrl}
            data-testid='focus-header-read-btn'
            aria-label={t('navigation.focus.readChapterBtn')}
            title={t('navigation.focus.readChapterTooltip', 'Đọc thử toàn bộ chương')}
            className='inline-flex items-center gap-1.5 focus-ring min-h-9 px-3 bg-studio-paper-pure hover:bg-studio-hover border border-studio-ink text-studio-ink text-xs font-semibold transition-colors cursor-pointer shrink-0 whitespace-nowrap'
          >
            <BookOpen className='w-3.5 h-3.5' aria-hidden='true' />
            <span className='hidden sm:inline'>
              {t('navigation.focus.readChapterBtn', 'Đọc thử')}
            </span>
          </Link>
        )}

        {showWithdrawBtn && withdrawInMenu && (
          <div className={artistDesk ? 'order-last shrink-0' : 'shrink-0'}>
            <Pressable
              ref={stageMenuTriggerRef}
              type='button'
              data-testid='focus-stage-menu-btn'
              aria-label={t('navigation.focus.moreActions')}
              title={t('navigation.focus.moreActions')}
              aria-expanded={stageMenuOpen}
              aria-controls={stageMenuId}
              {...invokerAttrs(stageMenuId)}
              onClick={toggleStageMenu}
              className={
                artistDesk
                  ? 'focus-ring flex size-10 items-center justify-center border border-studio-ink hover:bg-studio-hover cursor-pointer'
                  : 'focus-ring inline-flex size-8 items-center justify-center rounded border border-studio-line-soft bg-studio-paper-pure text-studio-ink-muted hover:bg-studio-paper-warm hover:text-studio-ink cursor-pointer'
              }
            >
              <MoreHorizontal className='w-4 h-4' aria-hidden='true' />
            </Pressable>
            <div
              ref={stageMenuRef}
              id={stageMenuId}
              popover='auto'
              data-placement='bottom-end'
              aria-label={t('navigation.focus.moreActions')}
              className={`pf-sb-popover-menu w-60 ${artistDesk ? 'rounded-none border-studio-ink' : 'rounded-xl border-studio-line-soft'} border bg-studio-paper-pure p-1.5 text-studio-ink shadow-xl ${
                !hasNativeInvoker() && !stageMenuOpen ? 'hidden' : ''
              }`}
            >
              {artistDesk && (
                <>
                  {resubmitInMenu && (
                    <Button
                      variant='ghost'
                      size='sm'
                      className='w-full justify-start'
                      data-testid='focus-resubmit-btn'
                      loading={headerConfig?.isResubmittingStage}
                      onClick={() => {
                        safeHidePopover(stageMenuRef.current);
                        headerConfig?.onResubmitStage?.();
                      }}
                    >
                      {t('navigation.focus.resubmitBtn')}
                    </Button>
                  )}
                  {resubmitPrimary &&
                    !headerConfig?.primaryAction &&
                    !headerConfig?.hideSubmit &&
                    !isStageFlowCompleted &&
                    submitButton}
                  {showFocusControls && onEnterFocusMode && (
                    <Pressable
                      type='button'
                      className='focus-ring flex w-full items-center gap-2 px-3 text-xs font-medium hover:bg-studio-hover cursor-pointer'
                      data-testid='focus-zen-toggle-btn'
                      onClick={onEnterFocusMode}
                    >
                      <Maximize2 className='size-4' aria-hidden='true' />
                      {t('navigation.focus.zenModeBtn')}
                    </Pressable>
                  )}
                </>
              )}
              <Pressable
                type='button'
                onClick={canWithdraw ? runWithdrawFromMenu : undefined}
                disabled={Boolean(headerConfig?.isWithdrawingStage) || !canWithdraw}
                data-testid='artist-withdraw-btn'
                title={
                  canWithdraw
                    ? t('navigation.focus.withdrawTooltip')
                    : headerConfig?.withdrawDisabledReason ||
                      t('navigation.focus.withdrawDisabledTooltip')
                }
                className='focus-ring flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-studio-ink-muted hover:bg-studio-paper-warm hover:text-studio-ink disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer'
              >
                {headerConfig?.isWithdrawingStage ? (
                  <Spinner />
                ) : (
                  <RotateCcw className='w-3.5 h-3.5 text-studio-ink-subtle' aria-hidden='true' />
                )}
                <span>
                  {headerConfig?.isWithdrawingStage
                    ? t('navigation.focus.withdrawing')
                    : headerConfig?.withdrawButtonLabel || t('navigation.focus.withdrawBtn')}
                </span>
              </Pressable>
              {artistDesk && (
                <div className='border-t border-studio-line-soft px-3 pt-2 pb-1'>
                  <LanguageSwitcher />
                </div>
              )}
            </div>
          </div>
        )}

        {showWithdrawBtn && !withdrawInMenu && (
          <Pressable
            type='button'
            onClick={canWithdraw ? headerConfig?.onWithdrawStage : undefined}
            disabled={Boolean(headerConfig?.isWithdrawingStage) || !canWithdraw}
            data-testid='artist-withdraw-btn'
            title={
              canWithdraw
                ? t('navigation.focus.withdrawTooltip')
                : headerConfig?.withdrawDisabledReason ||
                  t('navigation.focus.withdrawDisabledTooltip')
            }
            className='inline-flex items-center gap-1 focus-ring min-h-9 px-3 bg-studio-paper-pure hover:bg-studio-hover border border-studio-ink text-studio-ink text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 shrink-0 whitespace-nowrap'
          >
            {headerConfig?.isWithdrawingStage ? <Spinner /> : <RotateCcw className='w-3.5 h-3.5' />}
            <span>
              {headerConfig?.isWithdrawingStage
                ? t('navigation.focus.withdrawing')
                : headerConfig?.withdrawButtonLabel || t('navigation.focus.withdrawBtn')}
            </span>
          </Pressable>
        )}

        {artistDesk ? (
          !resubmitInMenu &&
          headerConfig?.onResubmitStage && (
            <Button
              size='sm'
              variant={headerConfig?.primaryAction ? 'secondary' : 'primary'}
              loading={headerConfig?.isResubmittingStage}
              onClick={headerConfig?.onResubmitStage}
              title={t('navigation.focus.resubmitTooltip')}
              data-testid='focus-resubmit-btn'
              className='whitespace-nowrap'
            >
              {t(
                headerConfig?.isResubmittingStage
                  ? 'navigation.focus.resubmitting'
                  : 'navigation.focus.resubmitBtn',
              )}
            </Button>
          )
        ) : (
          <FocusResubmitControl
            onResubmit={headerConfig?.onResubmitStage}
            isResubmitting={headerConfig?.isResubmittingStage}
            lockedReason={headerConfig?.resubmitLockedReason}
          />
        )}

        {(!artistDesk || headerConfig?.saveState === 'unsaved') && headerConfig?.saveState && (
          <span
            role='status'
            data-testid='focus-save-state'
            className={
              artistDesk
                ? 'hidden lg:inline text-xs text-studio-ink-muted'
                : headerConfig.saveState === 'unsaved'
                  ? 'shrink-0 text-xs font-medium text-studio-accent-text'
                  : 'shrink-0 text-xs text-studio-ink-muted'
            }
          >
            {t(`navigation.focus.saveState.${headerConfig.saveState}`)}
          </span>
        )}

        {headerConfig?.primaryAction && (
          <Button
            size='sm'
            variant='primary'
            loading={headerConfig.primaryAction.isLoading}
            data-testid={headerConfig.primaryAction.testId}
            onClick={headerConfig.primaryAction.onClick}
          >
            {headerConfig.primaryAction.label}
          </Button>
        )}

        {!resubmitPrimary &&
          headerConfig?.onSubmitStage &&
          !headerConfig.primaryAction &&
          !(headerConfig.hideSubmit && !isStageFlowCompleted) &&
          (isStageFlowCompleted
            ? !artistDesk && (
                <div
                  data-testid='focus-stage-completed-badge'
                  className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-studio-mint-soft border border-studio-success/40 text-studio-success text-xs font-semibold shrink-0'
                >
                  <CheckCircle2 className='w-3.5 h-3.5 text-studio-success' />
                  <span>{t('navigation.focus.submittedBadge')}</span>
                </div>
              )
            : submitButton)}

        {!isWriterScriptEditor &&
          !(artistDesk && showWithdrawBtn && withdrawInMenu) &&
          showFocusControls &&
          onEnterFocusMode && (
            <Pressable
              type='button'
              onClick={onEnterFocusMode}
              title={t('navigation.focus.zenModeTooltip')}
              data-testid='focus-zen-toggle-btn'
              className={
                artistDesk
                  ? 'focus-ring flex size-10 items-center justify-center border border-studio-ink cursor-pointer hover:bg-studio-hover [&_span]:sr-only'
                  : 'flex items-center gap-1 px-2 py-1.5 rounded bg-studio-paper-pure border border-studio-line-soft text-xs font-medium text-studio-ink-muted hover:text-studio-ink hover:bg-studio-paper-warm active:scale-95 transition-all cursor-pointer shrink-0'
              }
            >
              <Maximize2 className='w-3.5 h-3.5 text-studio-ink-subtle' />
              <span className='hidden 2xl:inline'>{t('navigation.focus.zenModeBtn')}</span>
              <span className='sr-only 2xl:hidden'>{t('navigation.focus.zenModeBtn')}</span>
            </Pressable>
          )}
      </div>
    </header>
  );
};

/**
 * FocusWorkspaceLayout - Chế độ phòng làm việc tập trung (Writer Studio, Artist Desk, Editor Desk)
 * với sidebar trái từ thiết kế Stitch Writer Studio.
 */
export const FocusWorkspaceLayout: React.FC<FocusWorkspaceLayoutProps> = ({
  currentUser,
  activeWorkspace,
  activeSeries,
  onLogout,
  children,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams<{ workspaceId?: string; seriesId?: string; chapterId?: string }>();
  const [isZenMode, setIsZenMode] = useState(false);
  const [isExiting, setIsExiting] = useState(false);
  const [headerConfig, setHeaderConfig] = useState<FocusHeaderConfig | null>(null);
  const [fetchedSeriesTitle, setFetchedSeriesTitle] = useState<string | undefined>(undefined);
  const [sidebarTheme, setSidebarTheme] = useSidebarTheme();

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('pf.sidebar.collapsed') === 'true';
    } catch {
      return false;
    }
  });

  // Bàn viết, bàn vẽ, bàn chữ cần chỗ cho trang: sidebar app tự thu gọn ở cả 3 bàn
  // (mở tạm bằng nút, không lưu lại) để ba vai có cùng một khung.
  const isAuthoringDeskRoute = /\/(artist\/desk|letterer\/desk|script\/editor)\/?$/.test(
    location.pathname,
  );
  const [deskSidebarOpen, setDeskSidebarOpen] = useState(false);
  const sidebarCollapsed = isAuthoringDeskRoute ? !deskSidebarOpen : isSidebarCollapsed;

  const handleToggleSidebar = () => {
    if (isAuthoringDeskRoute) {
      setDeskSidebarOpen((v) => !v);
      return;
    }
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('pf.sidebar.collapsed', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const workspaceId = params.workspaceId ?? activeWorkspace?.id;
  const seriesId = params.seriesId ?? (activeSeries as any)?.id;
  const urlSearchParams = new URLSearchParams(location.search);
  const chapterId = params.chapterId ?? urlSearchParams.get('chapterId');

  const isWriterScriptEditor =
    location.pathname.includes('/script/editor') ||
    (location.pathname.includes('/script') &&
      !location.pathname.includes('/review') &&
      !location.pathname.includes('/editor/desk') &&
      !location.pathname.includes('/review-queue') &&
      !location.pathname.includes('/artist'));
  // L09: bàn chữ có header và cột riêng, chiếm trọn màn hình
  const isLettererDesk = matchPath(LETTERER_DESK_ROUTE, location.pathname) !== null;

  useEffect(() => {
    let alive = true;
    if (!seriesId) return;
    if (activeSeries?.title && activeSeries.title !== 'PanelForge Studio') {
      setFetchedSeriesTitle(activeSeries.title);
      return;
    }
    if (seriesService?.getSeriesById) {
      seriesService
        .getSeriesById(seriesId)
        .then((ser) => {
          if (alive && ser?.title) {
            setFetchedSeriesTitle(ser.title);
          }
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [seriesId, activeSeries?.title]);

  useEffect(() => {
    if (isWriterScriptEditor) {
      if (isZenMode) setIsZenMode(false);
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'f' || e.key === 'F') {
        if (!e.metaKey && !e.ctrlKey && !e.altKey) {
          e.preventDefault();
          setIsZenMode((prev) => !prev);
        }
      } else if (e.key === 'Escape' && isZenMode) {
        setIsZenMode(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isZenMode, isWriterScriptEditor]);

  const handleBackToProject = useCallback(() => {
    if (isExiting) return;

    const targetPath =
      headerConfig?.seriesPath ||
      (workspaceId && seriesId
        ? location.pathname.includes('/artist')
          ? `/workspaces/${workspaceId}/series/${seriesId}/artist`
          : location.pathname.includes('/script')
            ? `/workspaces/${workspaceId}/series/${seriesId}/script`
            : location.pathname.includes('/letterer')
              ? `/workspaces/${workspaceId}/series/${seriesId}/letterer`
              : getRoleDefaultPath(
                  currentUser.workspaceRole || currentUser.role,
                  workspaceId,
                  seriesId,
                )
        : workspaceId
          ? `/workspaces/${workspaceId}/series`
          : '/workspaces');

    if (
      typeof document !== 'undefined' &&
      typeof (document as any).startViewTransition === 'function'
    ) {
      (document as any).startViewTransition(() => {
        navigate(targetPath);
      });
    } else {
      setIsExiting(true);
      setTimeout(() => {
        navigate(targetPath);
      }, 160);
    }
  }, [
    isExiting,
    headerConfig?.seriesPath,
    workspaceId,
    seriesId,
    currentUser.workspaceRole,
    currentUser.role,
    navigate,
    location.pathname,
  ]);

  const contextValue = useMemo<FocusHeaderContextValue>(
    () => ({
      isInsideFocusLayout: true,
      setHeaderConfig,
    }),
    [],
  );

  const effectiveRole = currentUser.workspaceRole
    ? String(currentUser.workspaceRole).toUpperCase()
    : currentUser.activeRoles && currentUser.activeRoles.length > 0
      ? String(currentUser.activeRoles[0]).toUpperCase()
      : location.pathname.includes('/artist')
        ? 'ARTIST'
        : location.pathname.includes('/letterer')
          ? 'LETTERER'
          : location.pathname.includes('/editor')
            ? 'EDITOR'
            : 'WRITER';

  const chapterQuery = chapterId ? `?chapterId=${encodeURIComponent(chapterId)}` : '';
  const activeChapterId = headerConfig?.currentChapterId ?? chapterId ?? undefined;

  const contributor = ['WRITER', 'ARTIST', 'LETTERER'].includes(effectiveRole);
  const {
    todos,
    isLoading: todosLoading,
    isError: todosError,
  } = useMyTodos(Boolean(contributor && workspaceId && seriesId));
  const myWorkCount =
    !todosLoading && !todosError && contributor
      ? todos.filter((todo) => todo.workspaceId === workspaceId && todo.seriesId === seriesId)
          .length
      : undefined;

  const isPersonal = useIsPersonalWorkspace(workspaceId);
  // Cùng hàm dựng sidebar với khung studio (plan 17 §3.7) để đi qua lại không đổi mục.
  const navSections = useMemo(() => {
    if (!workspaceId || !seriesId) return [];
    const sections = buildNav({
      level: 'series',
      role: isNavRole(effectiveRole) ? effectiveRole : 'PRODUCER',
      workspaceId,
      seriesId,
      chapterId: activeChapterId,
      pathname: location.pathname,
      search: location.search,
      counts: { myWork: myWorkCount },
      t,
      personal: isPersonal,
    });
    return markActiveNavItem(sections, location.pathname, location.search);
  }, [
    t,
    workspaceId,
    seriesId,
    effectiveRole,
    location.pathname,
    location.search,
    activeChapterId,
    myWorkCount,
    isPersonal,
  ]);

  const handleNavClick = useCallback(
    (e: React.MouseEvent, href: string) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      navigate(href);
    },
    [navigate],
  );

  const renderBadge = useCallback((badge: any) => {
    if (!badge) return null;
    if (typeof badge === 'number' || typeof badge === 'string') {
      return <CountChip className='shrink-0'>{badge}</CountChip>;
    }
    if (badge.type === 'count') {
      return <CountChip className='shrink-0'>{badge.count}</CountChip>;
    }
    if (badge.type === 'dot') {
      return (
        <span
          className={`w-1.5 h-1.5 rounded-full ${badge.color || 'bg-studio-action'} shrink-0`}
        />
      );
    }
    if (badge.type === 'text') {
      return (
        <span
          className={`text-xs font-mono px-1.5 py-0.5 rounded font-semibold ${badge.color || 'bg-studio-hover text-studio-ink-muted'} shrink-0 max-w-[80px] truncate`}
        >
          {badge.text}
        </span>
      );
    }
    return null;
  }, []);

  const effectiveActiveSeries = activeSeries || {
    id: seriesId,
    title: fetchedSeriesTitle ?? '',
  };

  const activeChapterObj = headerConfig?.chapters?.find(
    (c) => c.id === (headerConfig?.currentChapterId ?? chapterId),
  );

  return (
    <FocusHeaderContext.Provider value={contextValue}>
      <div
        className={`h-screen w-full flex overflow-hidden bg-studio-canvas text-studio-ink select-none transition-all duration-200 ease-out ${
          isExiting
            ? 'opacity-0 scale-[0.995] filter blur-[0.5px] pointer-events-none'
            : 'opacity-100 scale-100 filter-none'
        }`}
        data-testid='focus-workspace-layout'
      >
        {isZenMode && !isWriterScriptEditor && !isLettererDesk ? (
          <div
            data-testid='focus-zen-pill'
            className='absolute top-3 right-4 z-50 animate-in fade-in zoom-in-95 duration-200'
          >
            <Pressable
              type='button'
              onClick={() => setIsZenMode(false)}
              className='flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-studio-paper-pure border border-studio-line-soft text-xs text-studio-ink hover:bg-studio-paper-warm shadow-md cursor-pointer transition-all active:scale-95'
              title={t('navigation.focus.exitZenTooltip')}
            >
              <Minimize2 className='w-3.5 h-3.5 text-studio-accent-text' />
              <span className='font-semibold'>{t('navigation.focus.exitZenBtn')}</span>
            </Pressable>
          </div>
        ) : (
          <AppShellSidebar
            currentUser={currentUser}
            activeWorkspace={activeWorkspace}
            activeSeries={effectiveActiveSeries as any}
            workspaceId={workspaceId}
            seriesId={seriesId}
            backToWriter={effectiveRole === 'WRITER'}
            navSections={navSections}
            handleNavClick={handleNavClick}
            renderBadge={renderBadge}
            onLogout={onLogout}
            isCollapsed={sidebarCollapsed}
            onToggleSidebar={handleToggleSidebar}
            isMobileDrawer={false}
            theme={sidebarTheme}
            onChangeTheme={setSidebarTheme}
            activeChapterNumber={activeChapterObj?.chapterNumber ?? null}
          />
        )}

        <div className='flex-1 flex flex-col min-w-0 h-full bg-studio-canvas relative overflow-hidden'>
          {!isZenMode && !isLettererDesk && (
            <FocusStudioHeaderBar
              workspaceId={workspaceId}
              seriesId={seriesId}
              chapterId={chapterId}
              pathname={location.pathname}
              userRole={
                currentUser.workspaceRole || currentUser.activeRoles?.[0] || currentUser.role
              }
              userName={currentUser.name}
              userInitials={currentUser.avatarInitials}
              workspaceName={activeWorkspace?.name}
              activeSeriesTitle={fetchedSeriesTitle || activeSeries?.title}
              headerConfig={headerConfig}
              isExiting={isExiting}
              onBack={handleBackToProject}
              onEnterFocusMode={() => setIsZenMode(true)}
              showFocusControls={!isWriterScriptEditor}
            />
          )}

          {isAuthoringDeskRoute && !/\/artist\/desk\/?$/.test(location.pathname) && (
            <p
              data-testid='focus-desk-narrow-notice'
              className='md:hidden shrink-0 border-b border-studio-warning-line bg-studio-warning-soft px-3 py-1.5 text-xs text-studio-warning'
            >
              {t('navigation.focus.narrowScreenNotice')}
            </p>
          )}
          <main
            className='flex-1 min-h-0 min-w-0 w-full flex flex-col overflow-hidden relative'
            data-testid='focus-workspace-body'
          >
            <div
              key={location.pathname}
              className='w-full h-full flex-1 flex flex-col overflow-hidden animate-in fade-in duration-200'
            >
              {/* Lỗi của bàn làm việc chỉ thay vùng này, sidebar vẫn còn để đi trang khác. */}
              <ErrorBoundary resetKey={location.pathname}>
                <Suspense fallback={<RouteFallback />}>{children ?? <Outlet />}</Suspense>
              </ErrorBoundary>
            </div>
          </main>
        </div>
      </div>
    </FocusHeaderContext.Provider>
  );
};

export default FocusWorkspaceLayout;
