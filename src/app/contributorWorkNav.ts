import { Calendar, Layers, MessageSquare } from 'lucide-react';
import { buildSeriesPath, buildWorkspacePath } from './routePaths';

export const contributorWorkNav = (
  workspaceId: string,
  seriesId: string | undefined,
  t: (key: string) => string,
  options?: { writer?: boolean; viewingFeedback?: boolean },
) => {
  const schedule = buildWorkspacePath(workspaceId, 'schedule');
  const myWork = seriesId ? buildSeriesPath(workspaceId, seriesId, 'my-work') : '/my-work';
  return {
    section: t('navigation.letterer.myGroup'),
    items: [
      {
        icon: Layers,
        label: t('navigation.menu.myWork'),
        href: myWork,
        isActive: options?.viewingFeedback ? false : undefined,
      },
      ...(seriesId && options?.writer
        ? [{
            icon: MessageSquare,
            label: t('navigation.menu.writerRevisionRequests'),
            href: `${myWork}?view=feedback`,
            isActive: Boolean(options.viewingFeedback),
          }]
        : []),
      {
        icon: Calendar,
        label: t('navigation.letterer.schedule'),
        href: seriesId ? `${schedule}?${new URLSearchParams({ series: seriesId })}` : schedule,
      },
    ],
  };
};
