import React, { useMemo } from 'react';
import type { Location } from 'react-router-dom';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, FileText } from 'lucide-react';
import { StudioSwitcher } from '@/shared/components/StudioSwitcher';
import { useTranslation } from '@/lib/i18n';
import type { WorkspaceDto } from '@/services/workspace.service';
import { chapterService } from '@/services/chapter.service';

export interface LettererBreadcrumbProps {
  workspaceId?: string;
  activeWorkspace?: { id?: string; name: string } | WorkspaceDto | null;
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

export const LettererBreadcrumb: React.FC<LettererBreadcrumbProps> = ({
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
  const isProduction =
    location.pathname.includes('/production') || location.pathname.includes('/letterer');
  const isBible = location.pathname.includes('/bible');
  const isSchedule = location.pathname.includes('/schedule');

  const searchParams = new URLSearchParams(location.search);
  const tabParam = searchParams.get('tab') || 'letter';
  const chapterParam = searchParams.get('chapter') || chapterId;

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
    letter: t('navigation.letterer.tabLetter', 'Đặt chữ'),
    loc: t('navigation.letterer.tabLoc', 'Bản dịch'),
    script: t('navigation.letterer.tabScript', 'Kịch bản'),
    pipe: t('navigation.letterer.tabPipe', 'Tiến độ chương'),
  };
  const tabLabel = tabLabels[tabParam] || tabLabels.letter;

  return (
    <nav
      className='flex items-center text-xs font-semibold text-studio-ink min-w-0'
      aria-label={t('navigation.breadcrumbs.letterer', 'Letterer breadcrumb')}
      data-testid='letterer-breadcrumb'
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
              isProduction || isBible || chapterId
                ? 'text-studio-ink-muted hover:text-studio-ink'
                : 'text-studio-ink'
            }`}
            title={t('navigation.header.goToSeries', 'Chuyển đến Series Workspace')}
          >
            <BookOpen className='w-4 h-4 text-orange-600 shrink-0' />
            <span className='truncate'>
              {activeSeries?.title || t('navigation.breadcrumbs.activeSeries', 'Active Series')}
            </span>
          </button>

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
                to={`/workspaces/${workspaceId}/overview`}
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
              {t('navigation.letterer.myWork', 'Việc của tôi')}
            </span>
          )}
        </>
      )}
    </nav>
  );
};
