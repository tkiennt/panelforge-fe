import React, { useMemo } from 'react';
import { useNavigate, type Location } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, FileText } from 'lucide-react';
import { StudioSwitcher } from '@/shared/components/StudioSwitcher';
import { useTranslation } from '@/lib/i18n';
import type { WorkspaceDto } from '@/services/workspace.service';
import { chapterService } from '@/services/chapter.service';
import { buildChapterProductionUrl } from './routePaths';

export interface EditorBreadcrumbProps {
  workspaceId?: string;
  activeWorkspace?: WorkspaceDto | null;
  activeSeries?: { title?: string; subtitle?: string } | null;
  seriesId?: string;
  chapterId?: string;
  chapterNumberLabel?: string | null;
  chapterPhase?: string | null;
  location: Location;
  isStudioHome?: boolean;
  onSelectStudio?: (ws: { id: string }) => void;
  onCreateNewStudio?: () => void;
  onNavigateSeries?: () => void;
}

export const EditorBreadcrumb: React.FC<EditorBreadcrumbProps> = ({
  workspaceId,
  activeWorkspace,
  activeSeries,
  seriesId,
  chapterId,
  chapterNumberLabel,
  chapterPhase,
  location,
  isStudioHome = false,
  onSelectStudio,
  onCreateNewStudio,
  onNavigateSeries,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isSeriesContext = Boolean(workspaceId && seriesId);
  const isScriptReview = /\/script\/review\/?$/.test(location.pathname);
  const isTaskReview = /\/review\/[^/]+\/?$/.test(location.pathname) && !isScriptReview;
  const isFocusScreen = isScriptReview || isTaskReview;
  const isProduction = location.pathname.includes('/production') || isFocusScreen;
  const isBible = location.pathname.includes('/bible');
  const isTaskBoard = /\/work\/?$/.test(location.pathname);

  const searchParams = new URLSearchParams(location.search);
  const defaultTab = chapterPhase === 'preProduction' ? 'script' : 'review';
  const tabParam = searchParams.get('tab') || defaultTab;

  const chapterParam = searchParams.get('chapter') || chapterId;

  // Dùng useQuery với đúng key ['chapters', seriesId] và cùng queryFn của màn, chỉ bật ở route production có chapter
  const { data: chaptersData } = useQuery({
    queryKey: ['chapters', seriesId],
    queryFn: () => chapterService.getChaptersBySeries(seriesId!, 1, 100),
    enabled: Boolean(isProduction && seriesId && chapterParam),
  });

  const resolvedChapterNumber = useMemo(() => {
    if (chapterNumberLabel) return chapterNumberLabel;
    if (!chapterParam) return null;
    const raw = chapterParam.replace(/^chapter-?/i, '').replace(/^chap-?/i, '');
    if (/^\d+$/.test(raw)) return raw;

    // Lấy từ query chương dùng chung cache
    if (chaptersData) {
      const list: Array<{ id: string; chapterNumber: number }> = Array.isArray(chaptersData)
        ? (chaptersData as Array<{ id: string; chapterNumber: number }>)
        : (chaptersData as { items?: Array<{ id: string; chapterNumber: number }> })?.items || [];
      const match = list.find((c) => c.id === chapterParam);
      if (match?.chapterNumber != null) {
        return String(match.chapterNumber);
      }
    }
    return null;
  }, [chapterNumberLabel, chapterParam, chaptersData]);

  const chapterDisplay = resolvedChapterNumber ? `Ch.${resolvedChapterNumber}` : '';

  const tabLabels: Record<string, string> = {
    script: t('production.tabs.script', 'Kịch bản'),
    pipeline: t('production.tabs.pipeline', 'Pipeline'),
    review: t('production.tabs.review', 'Duyệt trang'),
    translations: t('production.tabs.translations', 'Bản dịch'),
    read: t('production.tabs.read', 'Đọc chương'),
    grid: t('production.tabs.grid', 'Lưới công đoạn'),
  };
  const tabLabel = isScriptReview
    ? t('navigation.breadcrumbs.scriptReview', 'Duyệt kịch bản')
    : isTaskReview
      ? t('navigation.breadcrumbs.taskReview', 'Duyệt bài nộp')
      : tabLabels[tabParam] || tabLabels.review;
  const productionHref =
    workspaceId && seriesId
      ? buildChapterProductionUrl(workspaceId, seriesId, {
          chapterId: chapterParam ?? undefined,
          tab: isScriptReview ? 'script' : isTaskReview ? 'review' : undefined,
        })
      : undefined;

  let studioSubpageLabel = t('navigation.menu.overview', 'Tổng quan');
  if (location.pathname.includes('/review-queue')) {
    studioSubpageLabel = t('navigation.menu.reviewQueue', 'Cần duyệt');
  } else if (location.pathname.includes('/schedule')) {
    studioSubpageLabel = t('navigation.menu.schedule', 'Lịch');
  } else if (/\/board\/?$/.test(location.pathname)) {
    studioSubpageLabel = t('navigation.menu.taskBoard', 'Bảng việc');
  } else if (/\/my-work\/?$/.test(location.pathname)) {
    studioSubpageLabel = t('navigation.menu.myWork', 'Việc của tôi');
  }

  return (
    <nav
      className='flex items-center text-xs font-semibold text-studio-ink min-w-0'
      aria-label='Editor breadcrumb'
      data-testid='editor-breadcrumb'
    >
      <StudioSwitcher
        activeWorkspaceId={activeWorkspace?.id || workspaceId}
        activeWorkspaceName={activeWorkspace?.name}
        className={
          isStudioHome
            ? '[&_[data-testid=studio-switcher-trigger]]:max-w-[180px] sm:[&_[data-testid=studio-switcher-trigger]]:max-w-[260px] lg:[&_[data-testid=studio-switcher-trigger]]:max-w-[320px]'
            : ''
        }
        onSelectStudio={onSelectStudio}
        onCreateNewStudio={onCreateNewStudio}
      />

      {isSeriesContext ? (
        <>
          <span
            className='mx-1.5 text-studio-ink-faint font-bold select-none shrink-0'
            aria-hidden='true'
          >
            ›
          </span>
          <button
            type='button'
            onClick={onNavigateSeries}
            className={`font-semibold min-w-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-studio-hover transition-colors cursor-pointer ${
              isProduction || isBible || isTaskBoard || chapterId
                ? 'text-studio-ink-muted hover:text-studio-ink'
                : 'text-studio-ink'
            }`}
            title={t('navigation.header.goToSeries', 'Chuyển đến Series Workspace')}
          >
            <BookOpen className='w-4 h-4 text-orange-600 shrink-0' />
            <span className='truncate'>{activeSeries?.title || 'Active Series'}</span>
          </button>
          {isProduction ? (
            <>
              <span
                className='mx-1.5 text-studio-ink-faint font-bold select-none shrink-0'
                aria-hidden='true'
              >
                ›
              </span>
              <button
                type='button'
                onClick={() => productionHref && navigate(productionHref)}
                className='text-studio-ink-subtle hover:text-studio-ink hover:bg-studio-hover px-2 py-1 rounded-md transition-colors font-medium shrink-0 cursor-pointer'
                data-testid='editor-production-crumb'
              >
                {t('navigation.menu.chapterProduction', 'Sản xuất chương')}
              </button>
              <span
                className='mx-1.5 text-studio-ink-faint font-bold select-none shrink-0'
                aria-hidden='true'
              >
                ›
              </span>
              <div
                className='flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-orange-700 truncate bg-studio-accent-soft rounded border border-orange-200/80 shrink-0'
                data-testid='header-chapter-breadcrumb'
              >
                <FileText className='w-3.5 h-3.5 text-orange-600' />
                <span className='truncate'>
                  {chapterDisplay ? `${chapterDisplay} · ${tabLabel}` : tabLabel}
                </span>
              </div>
            </>
          ) : isBible ? (
            <>
              <span
                className='mx-1.5 text-studio-ink-faint font-bold select-none shrink-0'
                aria-hidden='true'
              >
                ›
              </span>
              <span className='font-bold text-studio-ink truncate'>
                {t('navigation.menu.bible', 'Series Bible')}
              </span>
            </>
          ) : isTaskBoard ? (
            <>
              <span
                className='mx-1.5 text-studio-ink-faint font-bold select-none shrink-0'
                aria-hidden='true'
              >
                ›
              </span>
              <span className='font-bold text-studio-ink truncate'>
                {t('navigation.menu.taskBoard', 'Bảng việc')}
              </span>
            </>
          ) : chapterNumberLabel ? (
            <>
              <span
                className='mx-1.5 text-studio-ink-faint font-bold select-none shrink-0'
                aria-hidden='true'
              >
                ›
              </span>
              <div
                className='flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-orange-700 truncate bg-studio-accent-soft rounded border border-orange-200/80 shrink-0'
                data-testid='header-chapter-breadcrumb'
                title={`${t('navigation.header.currentChapter', 'Chương đang mở')}: ${chapterId}`}
              >
                <FileText className='w-3.5 h-3.5 text-orange-600' />
                <span className='truncate'>{`Chapter ${chapterNumberLabel}`}</span>
              </div>
            </>
          ) : null}
        </>
      ) : (
        <>
          <span
            className='mx-1.5 text-studio-ink-faint font-bold select-none shrink-0'
            aria-hidden='true'
          >
            ›
          </span>
          <span
            className='truncate px-2 py-1 text-studio-ink font-bold'
            data-testid='editor-studio-subpage-crumb'
          >
            {studioSubpageLabel}
          </span>
        </>
      )}
    </nav>
  );
};
