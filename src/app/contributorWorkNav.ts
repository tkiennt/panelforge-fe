import { Calendar, Layers } from 'lucide-react';
import { buildSeriesPath, buildWorkspacePath } from './routePaths';

export const contributorWorkNav = (
  workspaceId: string,
  seriesId: string | undefined,
  t: (key: string) => string,
) => {
  const schedule = buildWorkspacePath(workspaceId, 'schedule');
  return {
    section: t('navigation.letterer.myGroup'),
    items: [
      {
        icon: Layers,
        label: t('navigation.menu.myWork'),
        href: seriesId ? buildSeriesPath(workspaceId, seriesId, 'my-work') : '/my-work',
      },
      {
        icon: Calendar,
        label: t('navigation.letterer.schedule'),
        href: seriesId ? `${schedule}?${new URLSearchParams({ series: seriesId })}` : schedule,
      },
    ],
  };
};
