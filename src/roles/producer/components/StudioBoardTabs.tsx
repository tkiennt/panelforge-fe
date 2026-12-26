import React, { useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { Tabs } from '@/shared/ui';
import { buildStudioBoardUrl, buildStudioScheduleUrl } from '@/app/routePaths';

export type StudioBoardTab = 'chapters' | 'tasks' | 'members' | 'schedule';

const TABS: readonly StudioBoardTab[] = ['chapters', 'tasks', 'members', 'schedule'];

/** Bốn góc nhìn điều phối của Producer: theo chương, theo ô việc, theo thành viên và lịch hạn chót. */
export const StudioBoardTabs: React.FC<{
  workspaceId: string;
  value: StudioBoardTab;
  schedule?: { view: string; onChange: (id: string) => void };
}> = ({ workspaceId, value, schedule }) => {
  const { t } = useTranslation('workspace');
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const listRef = useRef<HTMLDivElement>(null);
  const seriesId = searchParams.get('series') || undefined;

  useEffect(() => {
    const active = listRef.current?.querySelector<HTMLElement>("[aria-selected='true']");
    if (typeof active?.scrollIntoView === 'function') {
      const reveal = () => active.scrollIntoView({ inline: 'nearest', block: 'nearest' });
      reveal();
      if (value === 'schedule' && typeof ResizeObserver !== 'undefined' && listRef.current) {
        const observer = new ResizeObserver(reveal);
        observer.observe(listRef.current);
        return () => observer.disconnect();
      }
    }
  }, [value, schedule?.view]);

  const boardWithView = (view: string) => {
    const query = new URLSearchParams({ view });
    if (seriesId) query.set('series', seriesId);
    return `${buildStudioBoardUrl(workspaceId)}?${query.toString()}`;
  };
  const href: Record<StudioBoardTab, string> = {
    chapters: boardWithView('chapters'),
    tasks: boardWithView('board'),
    members: boardWithView('members'),
    schedule: buildStudioScheduleUrl(workspaceId, seriesId ? { seriesId } : undefined),
  };

  if (schedule)
    return (
      <Tabs
        ref={listRef}
        idPrefix='studio-schedule'
        aria-label={t('chapterBoard.tabsAria')}
        value={schedule.view}
        onChange={(id) =>
          id === 'production' || id === 'release'
            ? schedule.onChange(id)
            : navigate(href[id as StudioBoardTab])
        }
        className='panel:flex-nowrap! panel:overflow-x-auto! [&_button]:whitespace-nowrap'
        items={[
          ...TABS.filter((id) => id !== 'schedule').map((id) => ({
            id,
            label: t(`chapterBoard.tabs.${id}`),
            testId: `studio-board-tab-${id}`,
          })),
          {
            id: 'production',
            label: (
              <span data-testid='studio-board-tab-schedule'>
                {t('producer.schedule.tabProduction')}
              </span>
            ),
            testId: 'schedule-tab-production',
          },
          {
            id: 'release',
            label: t('producer.schedule.tabRelease'),
            testId: 'schedule-tab-release',
          },
        ]}
      />
    );
  return (
    <SegTabs
      ref={listRef}
      aria-label={t('chapterBoard.tabsAria')}
      value={value}
      onChange={(id) => navigate(href[id as StudioBoardTab])}
      className='max-w-full max-sm:grid max-sm:w-full max-sm:grid-cols-2 max-sm:overflow-visible max-sm:[&_[role=tab]]:min-w-0 max-sm:[&_[role=tab]]:justify-center max-sm:[&_[role=tab]]:px-2'
      items={TABS.map((id) => ({
        id,
        label: t(`chapterBoard.tabs.${id}`),
        testId: `studio-board-tab-${id}`,
      }))}
    />
  );
};
