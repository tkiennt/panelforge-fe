import React from 'react';
import type { Location } from 'react-router-dom';
import { BookOpen, FileText } from 'lucide-react';
import { StudioSwitcher } from '@/shared/components/StudioSwitcher';
import { useTranslation } from '@/lib/i18n';
import type { WorkspaceDto } from '@/services/workspace.service';

export interface EditorBreadcrumbProps {
  workspaceId?: string;
  activeWorkspace?: WorkspaceDto | null;
  activeSeries?: { title?: string; subtitle?: string } | null;
  seriesId?: string;
  chapterId?: string;
  chapterNumberLabel?: string | null;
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
  location,
  isStudioHome = false,
  onSelectStudio,
  onCreateNewStudio,
  onNavigateSeries,
}) => {
  const { t } = useTranslation();
  const isSeriesContext = Boolean(workspaceId && seriesId);

  let studioSubpageLabel = t('navigation.menu.overview', 'Tổng quan');
  if (location.pathname.includes('/review-queue')) {
    studioSubpageLabel = t('navigation.menu.reviewQueue', 'Cần duyệt');
  } else if (location.pathname.includes('/schedule')) {
    studioSubpageLabel = t('navigation.menu.schedule', 'Lịch hạn');
  }

  return (
    <nav
      className='flex items-center text-xs font-semibold text-stone-900 min-w-0'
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
          <span className='mx-1.5 text-stone-300 font-bold select-none shrink-0' aria-hidden='true'>
            ›
          </span>
          <button
            type='button'
            onClick={onNavigateSeries}
            className={`font-semibold min-w-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-stone-100 transition-colors cursor-pointer ${
              chapterId ? 'text-stone-600 hover:text-stone-900' : 'text-stone-900'
            }`}
            title={t('navigation.header.goToSeries', 'Chuyển đến Series Workspace')}
          >
            <BookOpen className='w-4 h-4 text-orange-600 shrink-0' />
            <span className='truncate'>{activeSeries?.title || 'Active Series'}</span>
          </button>
          {chapterNumberLabel && (
            <>
              <span
                className='mx-1.5 text-stone-300 font-bold select-none shrink-0'
                aria-hidden='true'
              >
                ›
              </span>
              <div
                className='flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-orange-700 truncate bg-orange-50 rounded border border-orange-200/80 shrink-0'
                data-testid='header-chapter-breadcrumb'
                title={`${t('navigation.header.currentChapter', 'Chương đang mở')}: ${chapterId}`}
              >
                <FileText className='w-3.5 h-3.5 text-orange-600' />
                <span className='truncate'>{`Chapter ${chapterNumberLabel}`}</span>
              </div>
            </>
          )}
        </>
      ) : (
        <>
          <span className='mx-1.5 text-stone-300 font-bold select-none shrink-0' aria-hidden='true'>
            ›
          </span>
          <span
            className='truncate px-2 py-1 text-stone-900 font-bold'
            data-testid='editor-studio-subpage-crumb'
          >
            {studioSubpageLabel}
          </span>
        </>
      )}
    </nav>
  );
};
