import React from 'react';
import type { Location } from 'react-router-dom';
import { Link } from 'react-router-dom';
import { FileText } from 'lucide-react';
import { SeriesSwitcher } from './SeriesSwitcher';
import { buildStudioOverviewUrl } from './routePaths';
import { StudioSwitcher } from '@/shared/components/StudioSwitcher';
import { useTranslation } from '@/lib/i18n';
import type { WorkspaceDto } from '@/services/workspace.service';
import type { ChapterProductionPhase } from '@/shared/lib/productionPhase';
import {
  CONTRIBUTOR_ROLE_CONFIG,
  contributorTabLabelKey,
  resolveContributorTab,
  type ContributorRole,
} from '@/shared/features/production/contributorChapterConfig';

export interface ContributorBreadcrumbProps {
  workspaceId?: string;
  activeWorkspace?: { id?: string; name: string } | WorkspaceDto | null;
  activeSeries?: { title?: string; subtitle?: string } | null;
  seriesId?: string;
  chapterId?: string;
  chapterNumberLabel?: string | null;
  chapterPhase?: ChapterProductionPhase | null;
  role: ContributorRole;
  location: Location;
  isStudioHome?: boolean;
  onSelectStudio?: (ws: { id: string }) => void;
  onCreateNewStudio?: () => void;
}

export const ContributorBreadcrumb: React.FC<ContributorBreadcrumbProps> = ({
  workspaceId,
  activeWorkspace,
  activeSeries,
  seriesId,
  chapterId,
  chapterNumberLabel,
  chapterPhase,
  role,
  location,
  isStudioHome = false,
  onSelectStudio,
  onCreateNewStudio,
}) => {
  const { t } = useTranslation();
  const isSeriesContext = Boolean(workspaceId && seriesId);
  const isProduction =
    location.pathname.includes('/production') || location.pathname.includes('/letterer');
  const isBible = location.pathname.includes('/bible');
  const isSchedule = location.pathname.includes('/schedule');

  const config = CONTRIBUTOR_ROLE_CONFIG[role];
  const searchParams = new URLSearchParams(location.search);
  const activeTab =
    resolveContributorTab(config, searchParams.get('tab')) ??
    config.defaultTab(chapterPhase ?? 'preProduction');
  const tabLabel = t(contributorTabLabelKey(config, activeTab));
  const chapterDisplay = chapterNumberLabel
    ? `${t('production.chapterShort', 'Ch.')}${chapterNumberLabel}`
    : '';

  return (
    <nav
      className='flex items-center text-xs font-semibold text-studio-ink min-w-0'
      aria-label={t('navigation.nav.items.chapterProduction')}
      data-testid='contributor-breadcrumb'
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
          <SeriesSwitcher
            workspaceId={workspaceId!}
            seriesId={seriesId!}
            title={activeSeries?.title}
            muted={isProduction || isBible || Boolean(chapterId)}
          />

          {isProduction ? (
            <>
              <span
                className='mx-1.5 text-studio-ink-faint font-bold select-none shrink-0'
                aria-hidden='true'
              >
                ›
              </span>
              <span className='text-studio-ink-subtle font-medium shrink-0'>
                {t('navigation.letterer.chapterProduction', 'Sản xuất chương')}
              </span>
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
                  {chapterDisplay
                    ? `${chapterDisplay} · ${tabLabel}`
                    : chapterId
                      ? tabLabel
                      : t('navigation.letterer.noChapters', 'Chưa có chương')}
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
              <span className='text-studio-ink-subtle font-medium shrink-0'>
                {t('navigation.letterer.resources', 'Tài nguyên')}
              </span>
              <span
                className='mx-1.5 text-studio-ink-faint font-bold select-none shrink-0'
                aria-hidden='true'
              >
                ›
              </span>
              <span className='font-bold text-studio-ink truncate'>
                {t('navigation.letterer.seriesBible', 'Series Bible')}
              </span>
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
          {isSchedule ? (
            <>
              <Link
                to={buildStudioOverviewUrl(workspaceId!)}
                className='text-studio-ink-muted hover:text-studio-ink hover:underline px-1 py-0.5 rounded'
              >
                {t('navigation.letterer.myWork', 'Việc của tôi')}
              </Link>
              <span
                className='mx-1.5 text-studio-ink-faint font-bold select-none shrink-0'
                aria-hidden='true'
              >
                ›
              </span>
              <span
                className='truncate px-1 py-0.5 text-studio-ink font-bold'
                data-testid='letterer-schedule-crumb'
              >
                {t('navigation.letterer.schedule', 'Lịch hạn')}
              </span>
            </>
          ) : (
            <span
              className='truncate px-2 py-1 text-studio-ink font-bold'
              data-testid='letterer-overview-crumb'
            >
              {t(
                isStudioHome
                  ? 'navigation.nav.items.studioOverview'
                  : 'navigation.nav.items.myWork',
              )}
            </span>
          )}
        </>
      )}
    </nav>
  );
};
