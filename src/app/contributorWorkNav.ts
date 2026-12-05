import {
  BookMarked,
  BookOpen,
  Calendar,
  Columns3,
  FileText,
  Kanban,
  Layers,
  MessageSquare,
  Users,
} from 'lucide-react';
import type { SidebarNavItem } from './AppShellSidebar';
import {
  buildChapterProductionUrl,
  buildSeriesPath,
  buildSeriesWorkBoardUrl,
  buildStudioBoardUrl,
  buildWorkspacePath,
} from './routePaths';

export const contributorWorkNav = (
  workspaceId: string,
  seriesId: string | undefined,
  t: (key: string) => string,
  options?: { writer?: boolean; viewingFeedback?: boolean; pathname?: string },
) => {
  const schedule = buildWorkspacePath(workspaceId, 'schedule');
  // Trang /my-work toàn cục nằm ngoài khung studio (mất sidebar); trong studio dùng bản lọc theo studio.
  const myWork = seriesId
    ? buildSeriesPath(workspaceId, seriesId, 'my-work')
    : buildWorkspacePath(workspaceId, 'my-work');
  // Cả ba mục "của tôi" bám theo ngữ cảnh đang xem: trong series là bảng việc của series, ngoài là của studio.
  const boardPath = seriesId
    ? buildSeriesPath(workspaceId, seriesId, 'work')
    : buildWorkspacePath(workspaceId, 'board');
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
        ? [
            {
              icon: MessageSquare,
              label: t('navigation.menu.writerRevisionRequests'),
              href: `${myWork}?view=feedback`,
              isActive: Boolean(options.viewingFeedback),
            },
          ]
        : []),
      {
        icon: Columns3,
        label: t('navigation.menu.taskBoard'),
        href: seriesId
          ? buildSeriesWorkBoardUrl(workspaceId, seriesId)
          : buildStudioBoardUrl(workspaceId),
        isActive: options?.pathname === boardPath,
      },
      {
        icon: Calendar,
        label: t('navigation.letterer.schedule'),
        href: seriesId ? `${schedule}?${new URLSearchParams({ series: seriesId })}` : schedule,
      },
    ],
  };
};

export interface ContributorSeriesNavOptions {
  pathname: string;
  /** Chương đang mở ở bàn làm việc: "Sản xuất chương" quay về đúng chương đó. */
  chapterId?: string;
  /** Letterer: số việc chữ còn chờ trong series. */
  pendingCount?: number;
  /** Letterer: Bible có mục đang chờ duyệt. */
  biblePending?: boolean;
  /** Artist: Bible có mục cần vẽ (Nháp hoặc Vẽ lại). */
  bibleNeedsDrawing?: boolean;
}

/**
 * Menu series của Writer / Artist / Letterer, dùng chung cho khung studio và bàn làm việc để
 * hai nơi cùng mục, cùng tên, cùng đích.
 */
export const contributorSeriesNav = (
  role: 'WRITER' | 'ARTIST' | 'LETTERER',
  workspaceId: string,
  seriesId: string,
  t: (key: string) => string,
  {
    pathname,
    chapterId,
    pendingCount = 0,
    biblePending = false,
    bibleNeedsDrawing = false,
  }: ContributorSeriesNavOptions,
): { section: string; items: SidebarNavItem[] }[] => {
  const series = (sub: string) => buildSeriesPath(workspaceId, seriesId, sub);
  const onScript = pathname.startsWith(series('script'));

  const bibleBadge: SidebarNavItem['badge'] =
    role === 'ARTIST' && bibleNeedsDrawing
      ? {
          type: 'text',
          text: t('navigation.badges.needsDrawing'),
          color: 'bg-amber-100 text-amber-800',
        }
      : role === 'LETTERER' && biblePending
        ? {
            type: 'text',
            text: t('navigation.badges.updating'),
            color: 'bg-amber-100 text-amber-800',
          }
        : undefined;

  const resources: SidebarNavItem[] = [
    {
      icon: BookMarked,
      label: t('navigation.menu.bible'),
      href: series('bible'),
      badge: bibleBadge,
    },
    ...(role === 'WRITER'
      ? [{ icon: BookOpen, label: t('navigation.menu.readSeries'), href: series('read') }]
      : []),
    { icon: Users, label: t('navigation.menu.seriesMembers'), href: series('crew') },
  ];

  const script: SidebarNavItem =
    role === 'WRITER'
      ? {
          icon: FileText,
          label: t('navigation.menu.productionScript'),
          href: series('script'),
          isActive: onScript,
        }
      : {
          icon: FileText,
          label: t('navigation.menu.productionScript'),
          href: series('script'),
          isActive: onScript,
          readOnly: true,
          tooltip: t('navigation.sidebar.scriptReadOnlyTooltip'),
        };

  // Bàn làm việc riêng của vai là màn con của sản xuất chương (bàn viết nằm dưới Kịch bản).
  const deskPath =
    role === 'ARTIST' ? series('artist') : role === 'LETTERER' ? series('letterer') : undefined;
  const production: SidebarNavItem[] = [
    {
      icon: Kanban,
      label: t('navigation.letterer.chapterProduction'),
      href: buildChapterProductionUrl(workspaceId, seriesId, { chapterId }),
      isActive:
        pathname.startsWith(series('production')) ||
        (deskPath !== undefined && pathname.startsWith(deskPath)),
      badge:
        role === 'LETTERER' && pendingCount > 0
          ? { type: 'count', count: pendingCount, color: 'bg-rose-500 text-white' }
          : undefined,
    },
    script,
  ];

  return [
    { section: t('navigation.letterer.seriesResources'), items: resources },
    { section: t('navigation.letterer.production'), items: production },
  ];
};
