import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { buildStudioBoardUrl, buildStudioScheduleUrl } from '@/app/routePaths';

export type StudioBoardTab = 'chapters' | 'tasks' | 'schedule';

/** Ba góc nhìn điều phối của Producer: theo chương, theo ô việc, và lịch hạn chót. */
export const StudioBoardTabs: React.FC<{ workspaceId: string; value: StudioBoardTab }> = ({
  workspaceId,
  value,
}) => {
  const { t } = useTranslation('workspace');
  const navigate = useNavigate();
  const board = buildStudioBoardUrl(workspaceId);
  const href: Record<StudioBoardTab, string> = {
    chapters: `${board}?view=chapters`,
    tasks: `${board}?view=board`,
    schedule: buildStudioScheduleUrl(workspaceId),
  };
  return (
    <SegTabs
      aria-label={t('chapterBoard.tabsAria')}
      value={value}
      onChange={(id) => navigate(href[id as StudioBoardTab])}
      items={(['chapters', 'tasks', 'schedule'] as const).map((id) => ({
        id,
        label: t(`chapterBoard.tabs.${id}`),
        testId: `studio-board-tab-${id}`,
      }))}
    />
  );
};
