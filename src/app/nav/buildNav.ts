import {
  Bell,
  BookMarked,
  BookOpen,
  Briefcase,
  Calendar,
  Columns3,
  DollarSign,
  FileText,
  Kanban,
  Layers,
  LayoutDashboard,
  Plus,
  Route,
  Settings,
  Tag,
  UserCircle,
  Users,
} from 'lucide-react';
import type { SidebarNavItem } from '../AppShellSidebar';
import {
  buildChapterProductionUrl,
  buildEditorReviewQueueUrl,
  buildSeriesOverviewUrl,
  buildSeriesPath,
  buildSeriesReviewQueueUrl,
  buildStudioBoardUrl,
  buildStudioOverviewUrl,
  buildStudioScheduleUrl,
  buildWorkspacePath,
} from '../routePaths';
import { getSeriesToken } from '@/roles/producer/lib/seriesTokens';
import { publisherPaths } from '@/roles/publisher/lib/publisherPaths';

/** Vai có sidebar studio. Admin dựng riêng ở AppShell. */
export type NavRole =
  'PRODUCER' | 'EDITOR' | 'WRITER' | 'ARTIST' | 'LETTERER' | 'PUBLISHER' | 'MEMBER';
/** `account` là cấp 1 (/workspaces, /writer, /my-work, /notifications, /profile): chung mọi vai, không gắn studio. */
export type NavLevel = 'account' | 'studio' | 'series';

export type NavItemId =
  | 'overview'
  | 'writerDashboard'
  | 'myWork'
  | 'taskBoard'
  | 'schedule'
  | 'people'
  | 'revenue'
  | 'studioSettings'
  | 'seriesOverview'
  | 'story'
  | 'bible'
  | 'readSeries'
  | 'seriesRevenue'
  | 'chapterProduction'
  | 'script'
  | 'publishing'
  | 'notifications'
  | 'allStudios'
  | 'openStudio'
  | 'profile';

export interface NavItem extends SidebarNavItem {
  id: NavItemId | `series:${string}` | `studio:${string}`;
}

export interface NavSection {
  section: string;
  items: NavItem[];
}

export interface NavSeriesRef {
  id: string;
  title: string;
  /** Số việc còn mở của người xem trong series. */
  count?: number;
}

export interface NavStudioRef {
  id: string;
  name: string;
  /** Số việc còn mở của người xem trong studio. */
  count?: number;
}

export interface BuildNavInput {
  level: NavLevel;
  role: NavRole;
  /** Bỏ trống ở cấp `account`. */
  workspaceId: string;
  seriesId?: string;
  chapterId?: string;
  pathname: string;
  search?: string;
  t: (key: string) => string;
  /** Nhóm SERIES ở cấp studio: mọi series (Producer) hoặc series của tôi (vai khác). */
  series?: NavSeriesRef[];
  counts?: Partial<
    Record<'writerWork' | 'myWork' | 'people' | 'chapterProduction' | 'notifications', number>
  >;
  /** Nhóm STUDIO ở cấp `account`: mọi studio người xem thuộc về. */
  studios?: NavStudioRef[];
  /** Cấp `account`: Writer có dashboard riêng; `withOtherRoles` khi tài khoản còn vai sản xuất khác. */
  writer?: { withOtherRoles: boolean };
  /** Cấp `account`, chưa thuộc studio nào: mở thẳng hộp tạo studio thay vì trang gói. */
  canCreateStudio?: boolean;
  /**
   * `count` (TASK-44.4): số thẻ Bible của chính người xem, cùng nguồn với Bảng việc và Việc của tôi;
   * có thì badge là số. Không có (Producer) thì dùng nhãn chữ theo `pending` / `needsDrawing`.
   */
  bible?: { pending?: boolean; needsDrawing?: boolean; count?: number };
  /** Đích "Sản xuất chương" khi nơi gọi đã chọn sẵn chương mặc định. */
  productionHref?: string;
  /**
   * COL-01: không gian viết riêng chỉ có chữ: bỏ Bảng việc, Lịch, Đọc series, Ê-kíp và Doanh thu.
   */
  personal?: boolean;
}

const CREATOR_ROLES: NavRole[] = ['WRITER', 'ARTIST', 'LETTERER', 'MEMBER'];
/** Q6 (Kiên 05/12): vai sáng tác đã được gán đều đọc được chương đã duyệt; Writer có menu riêng. */
const READER_ROLES: NavRole[] = ['ARTIST', 'LETTERER'];

export const isNavRole = (role: string): role is NavRole =>
  (
    ['PRODUCER', 'EDITOR', 'WRITER', 'ARTIST', 'LETTERER', 'PUBLISHER', 'MEMBER'] as string[]
  ).includes(role);

const alertCount = (count?: number): SidebarNavItem['badge'] =>
  count && count > 0 ? { type: 'count', count, color: 'bg-rose-600 text-white' } : undefined;

const neutralCount = (count: number | undefined, active: boolean): SidebarNavItem['badge'] =>
  count && count > 0
    ? {
        type: 'count',
        count,
        className: active
          ? 'bg-[var(--studio-accent,#f97316)] text-studio-accent-ink'
          : 'bg-studio-hover text-studio-ink-muted dark:bg-stone-800 dark:text-stone-300',
      }
    : undefined;

const accountNav = (input: BuildNavInput): NavSection[] => {
  const { t, counts = {}, studios = [] } = input;
  const studioItems: NavItem[] = [
    {
      id: 'allStudios',
      icon: Briefcase,
      label: t('navigation.nav.items.allStudios'),
      href: '/workspaces',
    },
    ...studios.map((s) => ({
      id: `studio:${s.id}` as const,
      label: s.name,
      href: buildStudioOverviewUrl(s.id),
      colorClass: getSeriesToken(
        s.id,
        studios.map((x) => x.id),
      ).bgClass,
      badge: s.count && s.count > 0 ? ({ type: 'count', count: s.count } as const) : undefined,
      showChevron: !(s.count && s.count > 0),
    })),
  ];
  // Chưa thuộc studio nào: chỉ còn lối mở studio (D12: phải có gói trước khi tạo).
  if (studios.length === 0) {
    studioItems.push(
      input.canCreateStudio
        ? {
            id: 'openStudio',
            icon: Plus,
            label: t('navigation.nav.items.openStudio'),
            href: '/workspaces?create=1',
            isActive: false,
          }
        : {
            id: 'openStudio',
            icon: Plus,
            label: t('navigation.nav.items.viewPlans'),
            href: '/catalog/pricing',
            isActive: false,
          },
    );
  }
  return [
    {
      section: t('navigation.nav.groups.mine'),
      items: [
        ...(input.writer
          ? [
              {
                id: 'writerDashboard' as const,
                icon: LayoutDashboard,
                label: t('navigation.nav.items.myOverview'),
                href: '/writer',
                badge: alertCount(counts.writerWork),
              },
            ]
          : []),
        ...(!input.writer || input.writer.withOtherRoles
          ? [
              {
                id: 'myWork' as const,
                icon: Layers,
                label: t(`navigation.nav.items.${input.writer ? 'myWork' : 'myOverview'}`),
                href: '/my-work',
                badge: alertCount(counts.myWork),
              },
            ]
          : []),
        {
          id: 'notifications',
          icon: Bell,
          label: t('navigation.nav.items.notifications'),
          href: '/notifications',
        },
      ],
    },
    // Spec V3 §13: với người chỉ làm Writer, Studio là nhãn và bộ lọc trên `/writer`.
    ...(input.writer && !input.writer.withOtherRoles
      ? []
      : [{ section: t('navigation.nav.groups.studio'), items: studioItems }]),
    {
      section: t('navigation.nav.groups.account'),
      items: [
        {
          id: 'profile',
          icon: UserCircle,
          label: t('navigation.nav.items.profile'),
          href: '/profile',
        },
      ],
    },
  ];
};

const studioNav = (input: BuildNavInput): NavSection[] => {
  const { role, workspaceId: ws, pathname, t, counts = {} } = input;
  const home = buildStudioOverviewUrl(ws);
  const isCreator = CREATOR_ROLES.includes(role);
  const homePaths = [home, `${home}/`, `${home}/series`, `${home}/overview`];

  // Mục ② luôn ghi "Việc của tôi"; mỗi vai mở hàng việc của mình (K1: Editor là màn Cần duyệt,
  // Publisher là hàng Chờ phát hành). Letterer dùng chung màn việc của tôi với vai sáng tác khác.
  const myWorkHref =
    role === 'PRODUCER'
      ? buildStudioBoardUrl(ws)
      : role === 'EDITOR'
        ? buildEditorReviewQueueUrl(ws)
        : role === 'PUBLISHER'
          ? publisherPaths.queue(ws)
          : buildWorkspacePath(ws, 'my-work');

  const studio: NavItem[] = [
    {
      id: 'overview',
      icon: LayoutDashboard,
      label: t('navigation.nav.items.overview'),
      href: home,
      isActive: homePaths.includes(pathname),
    },
    ...(!isCreator
      ? [
          {
            id: 'myWork' as const,
            icon: Layers,
            label: t('navigation.nav.items.myWork'),
            href: myWorkHref,
            badge: alertCount(counts.myWork),
          },
        ]
      : []),
    ...(isCreator
      ? [
          {
            id: 'taskBoard' as const,
            icon: Columns3,
            label: t('navigation.nav.items.taskBoard'),
            href: buildStudioBoardUrl(ws),
          },
        ]
      : []),
    {
      id: 'schedule',
      icon: Calendar,
      label: t('navigation.nav.items.schedule'),
      href: buildStudioScheduleUrl(ws),
    },
  ];

  const sections: NavSection[] = [
    {
      section: t(input.personal ? 'navigation.nav.groups.mine' : 'navigation.nav.groups.studio'),
      items: input.personal ? studio.filter((item) => item.id === 'overview') : studio,
    },
  ];

  if (role === 'PUBLISHER') {
    const revenueHref = publisherPaths.revenue(ws);
    sections.push({
      section: t('navigation.nav.groups.manage'),
      items: [
        {
          id: 'revenue',
          icon: DollarSign,
          label: t('navigation.nav.items.revenue'),
          href: revenueHref,
          isActive: pathname === revenueHref || pathname.startsWith(`${revenueHref}/`),
        },
      ],
    });
  }

  if (role === 'PRODUCER') {
    const peopleHref = buildWorkspacePath(ws, 'members');
    const revenueHref = buildWorkspacePath(ws, 'revenue');
    sections.push({
      section: t('navigation.nav.groups.manage'),
      items: [
        {
          id: 'people',
          icon: Users,
          label: t('navigation.nav.items.people'),
          href: peopleHref,
          badge: neutralCount(counts.people, pathname === peopleHref),
        },
        {
          id: 'revenue',
          icon: DollarSign,
          label: t('navigation.nav.items.revenue'),
          href: revenueHref,
          isActive: pathname === revenueHref || pathname === buildWorkspacePath(ws, 'reader-stats'),
        },
        {
          id: 'studioSettings',
          icon: Settings,
          label: t('navigation.nav.items.studioSettings'),
          href: buildWorkspacePath(ws, 'settings'),
        },
      ],
    });
  }

  const seriesList = input.series ?? [];
  if (seriesList.length > 0) {
    const order = seriesList.map((s) => s.id);
    sections.push({
      section: t('navigation.nav.groups.series'),
      items: seriesList.map((s) => ({
        id: `series:${s.id}` as const,
        label: s.title,
        // Q2: vào series là Tổng quan series, với mọi vai.
        href: buildSeriesOverviewUrl(ws, s.id),
        isActive: false,
        colorClass: getSeriesToken(s.id, order).bgClass,
        badge: s.count && s.count > 0 ? { type: 'count', count: s.count } : undefined,
        showChevron: !(s.count && s.count > 0),
      })),
    });
  }

  return sections;
};

const seriesNav = (input: BuildNavInput): NavSection[] => {
  const { role, workspaceId: ws, seriesId: sid, pathname, t, counts = {} } = input;
  if (!sid) return studioNav(input);
  const series = (sub: string) => buildSeriesPath(ws, sid, sub);
  const overviewPath = buildSeriesOverviewUrl(ws, sid);
  // RDS-V01: ba tab của SeriesHeader là route con, cùng giữ mục Tổng quan Series sáng.
  const isSeriesTabPath = [overviewPath, series('script-pool'), series('story')].includes(pathname);

  // Writer (spec V3 §13): Series → Soạn kịch bản. Chương mở từ Tổng quan series, nên mọi màn khác
  // của series (kho, cốt truyện, trình soạn, sản xuất, góp ý) đều sáng mục này.
  if (role === 'WRITER' || input.personal) {
    // Series riêng không có dải tab nên Cốt truyện là một mục của sidebar.
    const resourcePaths = [
      series('bible'),
      series('read'),
      ...(input.personal ? [series('story')] : []),
    ];
    return [
      {
        section: t('navigation.nav.groups.seriesResources'),
        items: [
          {
            id: 'seriesOverview',
            icon: LayoutDashboard,
            label: t('navigation.nav.items.seriesOverview'),
            href: overviewPath,
            isActive: !resourcePaths.some((path) => pathname.startsWith(path)),
            badge: input.personal ? undefined : alertCount(counts.myWork),
          },
          ...(input.personal
            ? [
                {
                  id: 'story' as const,
                  icon: Route,
                  label: t('navigation.nav.items.story'),
                  href: series('story'),
                  isActive: pathname.startsWith(series('story')),
                },
              ]
            : []),
          {
            id: 'bible',
            icon: BookMarked,
            label: t('navigation.nav.items.bible'),
            href: series('bible'),
            isActive: pathname.startsWith(series('bible')),
          },
          ...(input.personal
            ? []
            : [
                {
                  id: 'readSeries' as const,
                  icon: BookOpen,
                  label: t('navigation.nav.items.readSeries'),
                  href: series('read'),
                },
              ]),
        ],
      },
    ];
  }

  // Publisher chỉ làm phần phát hành của series: không có hàng việc, tài nguyên hay sản xuất.
  if (role === 'PUBLISHER') {
    const revenuePath = publisherPaths.seriesRevenue(ws, sid);
    return [
      {
        section: t('navigation.nav.groups.seriesResources'),
        items: [
          {
            id: 'seriesOverview',
            icon: LayoutDashboard,
            label: t('navigation.nav.items.seriesOverview'),
            href: overviewPath,
          },
          {
            id: 'publishing',
            icon: Tag,
            label: t('navigation.nav.items.publishing'),
            href: publisherPaths.seriesPricing(ws, sid),
            isActive:
              pathname === publisherPaths.seriesPricing(ws, sid) ||
              (pathname.startsWith(series('chapters/')) && pathname.endsWith('/publishing')),
          },
          {
            id: 'seriesRevenue',
            icon: DollarSign,
            label: t('navigation.nav.items.revenue'),
            href: revenuePath,
          },
        ],
      },
    ];
  }
  const isCreator = CREATOR_ROLES.includes(role);
  const isCreatorOverview = role === 'ARTIST' || role === 'LETTERER';
  const sections: NavSection[] = [];

  // CỦA TÔI: hàng việc của người xem trong series (Producer quản lý cả series nên không có nhóm này).
  if (role !== 'PRODUCER') {
    const myWorkPath = series('my-work');
    const scheduleBase = buildWorkspacePath(ws, 'schedule');
    const mine: NavItem[] = [
      isCreatorOverview
        ? {
            id: 'seriesOverview',
            icon: LayoutDashboard,
            label: t('navigation.nav.items.seriesOverview'),
            href: overviewPath,
            isActive:
              isSeriesTabPath || pathname === myWorkPath || pathname === series('dashboard'),
            badge: alertCount(counts.myWork),
          }
        : {
            id: 'myWork',
            icon: Layers,
            label: t('navigation.nav.items.myWork'),
            // Q2: việc của tôi cấp series nằm trên cùng Tổng quan series; `my-work` chỉ còn chuyển hướng.
            // Editor giữ nguyên ngữ cảnh series khi bấm "Việc của tôi".
            href: role === 'EDITOR' ? buildSeriesReviewQueueUrl(ws, sid) : overviewPath,
            isActive:
              role === 'EDITOR'
                ? pathname === series('review-queue') || pathname === myWorkPath
                : isSeriesTabPath || pathname === myWorkPath,
            badge: alertCount(counts.myWork),
          },
    ];
    if (isCreator) {
      mine.push({
        id: 'schedule',
        icon: Calendar,
        label: t('navigation.nav.items.schedule'),
        href: `${scheduleBase}?${new URLSearchParams({ series: sid })}`,
      });
    }
    sections.push({ section: t('navigation.nav.groups.mine'), items: mine });
  }

  const resources: NavItem[] = [
    ...(role === 'PRODUCER' || role === 'EDITOR'
      ? [
          {
            id: 'seriesOverview' as const,
            icon: LayoutDashboard,
            label: t('navigation.nav.items.seriesOverview'),
            href: overviewPath,
            isActive: isSeriesTabPath || pathname === series('dashboard'),
          },
        ]
      : []),
    {
      id: 'bible',
      icon: BookMarked,
      label: t('navigation.nav.items.bible'),
      href: series('bible'),
      isActive: pathname.startsWith(series('bible')),
    },
    ...(READER_ROLES.includes(role)
      ? [
          {
            id: 'readSeries' as const,
            icon: BookOpen,
            label: t('navigation.nav.items.readSeries'),
            href: series('read'),
          },
        ]
      : []),
    ...(role === 'PRODUCER'
      ? [
          {
            id: 'seriesRevenue' as const,
            icon: DollarSign,
            label: t('navigation.nav.items.revenue'),
            href: series('revenue'),
          },
        ]
      : []),
  ];
  const resourcesSection: NavSection = {
    section: t('navigation.nav.groups.seriesResources'),
    items: resources,
  };

  // Bàn làm việc riêng của vai và các màn duyệt là màn con của sản xuất chương.
  const productionRoots = [
    series('production'),
    series('chapters'),
    series('review'),
    series('workspace'),
    series('translate'),
    ...(role === 'ARTIST' ? [series('artist')] : []),
    ...(role === 'LETTERER' ? [series('letterer')] : []),
    ...(role === 'PRODUCER' || role === 'EDITOR' ? [series('script/review')] : []),
  ];
  // Tab kịch bản của Sản xuất chương thuộc về mục "Kịch bản", không sáng hai mục cùng lúc.
  const onScriptTab =
    isCreator &&
    pathname.startsWith(series('production')) &&
    new URLSearchParams(input.search).get('tab') === 'script';
  const productionActive =
    !onScriptTab && productionRoots.some((root) => pathname.startsWith(root));
  const production: NavItem[] = [
    {
      id: 'chapterProduction',
      icon: Kanban,
      label: t('navigation.nav.items.chapterProduction'),
      href:
        input.productionHref ?? buildChapterProductionUrl(ws, sid, { chapterId: input.chapterId }),
      isActive: productionActive,
      badge:
        role === 'PRODUCER'
          ? neutralCount(counts.chapterProduction, productionActive)
          : alertCount(counts.chapterProduction),
    },
  ];
  if (isCreator) {
    const onScript = pathname.startsWith(series('script'));
    production.push({
      id: 'script',
      icon: FileText,
      label: t('navigation.nav.items.script'),
      // Mở đúng chương đang xem.
      href: buildChapterProductionUrl(ws, sid, { chapterId: input.chapterId, tab: 'script' }),
      isActive: onScript || onScriptTab,
      readOnly: true,
      tooltip: t('navigation.sidebar.scriptReadOnlyTooltip'),
    });
  }
  const productionSection: NavSection = {
    section: t('navigation.nav.groups.production'),
    items: production,
  };
  if (isCreatorOverview) {
    sections.push(productionSection, resourcesSection);
  } else {
    sections.push(resourcesSection, productionSection);
  }

  return sections;
};

/**
 * Một hàm dựng sidebar cho mọi vai trong studio (plan 17 §3.7): cùng vị trí thì cùng loại mục, chỉ
 * khác hàng việc của tôi, nhóm quản trị và bàn làm việc riêng. AppShell và FocusWorkspaceLayout cùng gọi.
 */
export const buildNav = (input: BuildNavInput): NavSection[] =>
  input.level === 'account'
    ? accountNav(input)
    : input.level === 'series'
      ? seriesNav(input)
      : studioNav(input);

/** Nút quay lại đầu sidebar: luôn lên đúng một cấp. Writer không có tầng Studio nên về `/writer`. */
export const buildBackLink = (
  workspaceId: string | undefined,
  seriesId: string | undefined,
  t: (key: string) => string,
  toWriter = false,
): { href: string; label: string } =>
  toWriter
    ? { href: '/writer', label: t('navigation.nav.items.myOverview') }
    : workspaceId && seriesId
      ? {
          href: buildStudioOverviewUrl(workspaceId),
          label: t('navigation.nav.back.studioOverview'),
        }
      : { href: '/workspaces', label: t('navigation.nav.back.allStudios') };

/**
 * Chọn mục đang sáng: mục đã tính sẵn `isActive: true` thắng; còn lại lấy mục có đường dẫn khớp dài
 * nhất (tab trong query khớp được ưu tiên). Mọi mục khác về `false`.
 */
export const markActiveNavItem = <S extends { items: SidebarNavItem[] }>(
  sections: S[],
  pathname: string,
  search = '',
): S[] => {
  const currentTab = new URLSearchParams(search).get('tab');
  const all = sections.flatMap((s) => s.items);
  let best: SidebarNavItem | null = all.find((item) => item.isActive === true) ?? null;
  if (!best) {
    let bestScore = -1;
    for (const item of all) {
      if (typeof item.isActive === 'boolean') continue;
      const [itemPath, itemQuery] = String(item.href).split('?');
      const itemTab = new URLSearchParams(itemQuery || '').get('tab');
      const adminView = itemPath === '/admin' && new URLSearchParams(itemQuery || '').get('view');
      if (adminView && adminView !== new URLSearchParams(search).get('view')) continue;
      const pathMatch =
        pathname === itemPath || (itemPath !== '/' && pathname.startsWith(`${itemPath}/`));
      if (!pathMatch) continue;
      if (itemTab && itemTab !== currentTab) continue;
      const score =
        itemPath.length + (adminView ? 1 : 0) + (itemTab && itemTab === currentTab ? 1000 : 0);
      if (score > bestScore) {
        best = item;
        bestScore = score;
      }
    }
  }
  return sections.map((section) => ({
    ...section,
    items: section.items.map((item) => ({ ...item, isActive: item === best })),
  }));
};
