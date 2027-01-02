import React, { useState, useEffect, useMemo, useRef, Suspense } from 'react';
import { BrandMark } from '@/shared/components/BrandMark';
import { Link, Outlet, useNavigate, useLocation, useParams } from 'react-router-dom';
import { MangaProject, SystemRole, WorkspaceRole } from '@/types';
import {
  LayoutDashboard,
  Users,
  BarChart3,
  GitBranch,
  Shield,
  Package,
  CreditCard,
  Landmark,
  Cpu,
  Database,
  List,
  Settings,
  Briefcase,
  History,
  FileText,
  Upload,
  FileEdit,
  Sparkles,
  Split,
  Inbox,
  LayoutTemplate,
  UploadCloud,
  AlertCircle,
  AlertTriangle,
  Settings2,
  Columns,
  Server,
  BookOpen,
  ChevronRight,
  ChevronDown,
  Search,
  UserCircle,
  Activity,
  Grid,
  Languages,
  LogOut,
  KeyRound,
  Menu,
  Palette,
  Download,
  Plus,
  FileCheck,
  HardDrive,
  Gauge,
  ListTodo,
  ArrowLeft,
  Mail,
  MailSearch,
} from 'lucide-react';
import { seriesService } from '@/services/series.service';
import { workspaceService } from '@/services/workspace.service';
import { useMyTodos } from '@/shared/features/my-todos/useMyTodos';
import { bibleService } from '@/services/bible.service';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { SERIES_QUERY_KEYS } from '@/hooks/queries/useSeries';
import { useAccountSeries, useIsPersonalWorkspace } from '@/hooks/queries/useWorkspaces';
import { type BreadcrumbItem, getProducerBreadcrumb } from './producerBreadcrumb';
import { AppShellSidebar } from './AppShellSidebar';
import { BreadcrumbSeparator } from './BreadcrumbSeparator';
import { isSidebarTheme, SIDEBAR_ID, SIDEBAR_THEMES } from './sidebarTheme';
import { useSidebarTheme } from './useSidebarTheme';
import { StudioSidebarArtworkPicker } from './StudioSidebarArtworkPicker';
import {
  readStudioSidebarArtwork,
  saveStudioSidebarArtwork,
  STUDIO_SIDEBAR_ARTWORK,
} from './studioSidebarArtwork';
import { NotificationBell } from '@/shared/features/collaboration/NotificationBell';
import { SidebarDrawer } from '@/shared/components/SidebarDrawer';
import { getRoleDefaultPath } from '@/roles/roles';
import { isPersonalWorkspace, isWriterSomewhere, hasNonWriterWork } from '@/types/workspace';
import { buildNav, isNavRole, markActiveNavItem, type NavSeriesRef } from './nav/buildNav';
import { LanguageSwitcher, useTranslation } from '@/lib/i18n';
import { notificationService } from '@/services/notification.service';
import {
  CONNECTED_POLL_INTERVAL_MS,
  DISCONNECTED_POLL_INTERVAL_MS,
  notificationHubService,
} from '@/services/notificationHub.service';
import { ErrorBoundary } from '@/shared/components/ErrorBoundary';
import { RouteFallback } from '@/shared/components/RouteFallback';
import { StudioSwitcher } from '@/shared/components/StudioSwitcher';
import type { ChapterDto } from '@/services/chapter.service';
import { allChaptersQueryKey, fetchAllChapters } from '@/shared/lib/fetchAllChapters';
import { CountChip } from '@/shared/ui';
import { chapterStatusToPhase } from '@/shared/ui/dashboard/statusTokens';
import { useEditorQueue, filterEditorSeries } from '@/roles/editor/hooks';
import { EditorBreadcrumb } from './editorBreadcrumb';
import { ContributorBreadcrumb } from './ContributorBreadcrumb';
import {
  buildArtistTaskGridUrl,
  buildChapterProductionUrl,
  buildStudioOverviewUrl,
  buildWorkspacePath,
} from './routePaths';
import { studioSwitchPath } from './navSwitchTargets';
import { SeriesSwitcher } from './SeriesSwitcher';
import { isMyBibleTodoCell } from '@/shared/lib/myTodos';
import {
  computeProducerChaptersList,
  getDefaultChapter,
  getDefaultTabForPhase,
} from '@/roles/producer/lib/chapterProduction';

export interface CurrentUser {
  id?: string;
  name: string;
  role: SystemRole | string;
  workspaceRole?: WorkspaceRole | null;
  activeRoles?: string[];
  avatarInitials: string;
  avatarUrl?: string | null;
  /** Đã mua gói Mở Studio (D12): sidebar cấp 1 mở thẳng hộp tạo studio. */
  canCreateStudio?: boolean;
}

interface GlobalAppShellProps {
  currentUser: CurrentUser;
  activeWorkspace?: {
    id?: string;
    name: string;
    isOwner?: boolean;
    currentUserRole?: string | null;
  } | null;
  activeSeries?: MangaProject | { id?: string; title: string; subtitle?: string } | null;
  aiState?: 'active' | 'degraded' | 'unavailable';
  children?: React.ReactNode;
  onNavigate?: (href: string) => void;
  onLogout?: () => void;
  onOpenTwoFactor?: () => void;
  onOpenChangePassword?: () => void;
  onOpenCommandPalette?: () => void;
  onOpenNotifications?: () => void;
  onOpenActivityHistory?: () => void;
}

const matchesAdminPath = (pathname: string, prefixes: string[]) =>
  prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));

const getRoleNavConfig = (
  t: (k: string, fallback?: string) => string,
  pathname = '',
): Record<string, { section: string; items: any[] }[]> => ({
  // Khung Admin dùng chung AppShell: sidebar một mục mỗi nhóm, các màn trong nhóm là header tab (plan 27 §4a).
  ADMINISTRATOR: [
    {
      section: t('admin.nav.groups.overview'),
      items: [
        {
          icon: LayoutDashboard,
          label: t('admin.nav.items.dashboard'),
          href: '/admin',
          isActive: pathname === '/admin' || pathname === '/admin/',
        },
      ],
    },
    {
      section: t('admin.nav.groups.platform'),
      items: [
        {
          icon: Users,
          label: t('admin.nav.groups.usersAndStudios'),
          href: '/admin/users',
          isActive: matchesAdminPath(pathname, ['/admin/users', '/admin/studios']),
        },
        {
          icon: CreditCard,
          label: t('admin.nav.groups.business'),
          href: '/admin/transactions',
          isActive: matchesAdminPath(pathname, [
            '/admin/transactions',
            '/admin/studio-revenue',
            '/admin/plans',
            '/admin/bank-account',
          ]),
        },
      ],
    },
    {
      section: t('admin.nav.groups.config'),
      items: [
        {
          icon: Cpu,
          label: t('admin.nav.groups.ai'),
          href: '/admin/ai/providers',
          isActive: matchesAdminPath(pathname, ['/admin/ai']),
        },
        {
          icon: HardDrive,
          label: t('admin.nav.groups.system'),
          href: '/admin/storage',
          isActive: matchesAdminPath(pathname, [
            '/admin/storage',
            '/admin/email',
            '/admin/policies',
          ]),
        },
        {
          icon: Activity,
          label: t('admin.nav.groups.monitoring'),
          href: '/admin/health',
          isActive: matchesAdminPath(pathname, [
            '/admin/health',
            '/admin/email-logs',
            '/admin/audit',
          ]),
        },
      ],
    },
  ],
});

export function AppShell({
  currentUser,
  activeWorkspace,
  activeSeries = { title: 'PanelForge Studio', subtitle: 'Global Console' },
  aiState = 'active',
  children,
  onNavigate,
  onLogout,
  onOpenTwoFactor,
  onOpenChangePassword,
  onOpenCommandPalette,
  onOpenNotifications,
  onOpenActivityHistory,
}: GlobalAppShellProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const location = useLocation();
  const params = useParams();
  // Cấp 1 (plan 17 §3.7): danh bạ studio, việc của tôi, thông báo, hồ sơ dùng chung một sidebar cho mọi
  // vai và không gắn studio đang chọn. Admin giữ khung riêng.
  const isAccountLevel =
    !params.workspaceId &&
    /^\/(workspaces(\/resources)?|writer|my-work|notifications|profile)\/?$/.test(
      location.pathname,
    ) &&
    !(
      (currentUser.role === 'ADMINISTRATOR' ||
        currentUser.activeRoles?.includes('ADMINISTRATOR')) &&
      !currentUser.workspaceRole
    );
  // Route ngoài workspace còn lại không có :workspaceId → lấy workspace đang chọn; chuỗi "undefined"/"null" coi như không có
  const validId = (v?: string | null) => (v && v !== 'undefined' && v !== 'null' ? v : undefined);
  const workspaceId = isAccountLevel
    ? undefined
    : (validId(params.workspaceId) ?? validId(activeWorkspace?.id));
  // Trang chủ studio là danh sách series của vai sáng tác (`/series` cũ chỉ còn là đường chuyển hướng).
  const seriesListHref = workspaceId ? buildWorkspacePath(workspaceId) : '/workspaces';
  const routeHasBadWorkspace = params.workspaceId !== undefined && !validId(params.workspaceId);
  // Mở trực tiếp /workspaces/undefined/... → quay về chọn workspace (giữ query)
  useEffect(() => {
    if (routeHasBadWorkspace)
      navigate({ pathname: '/workspaces', search: location.search }, { replace: true });
  }, [routeHasBadWorkspace, navigate, location.search]);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuTrigger = useRef<HTMLButtonElement>(null);
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);
  const searchParams = new URLSearchParams(location.search);

  const isAdminPortal = location.pathname === '/admin' || location.pathname.startsWith('/admin/');
  const hasAdminNavigation =
    (currentUser.role === 'ADMINISTRATOR' || currentUser.activeRoles?.includes('ADMINISTRATOR')) &&
    !currentUser.workspaceRole;
  const isProfileRoute = /^\/profile\/?$/.test(location.pathname);
  const isStudioProfile = isProfileRoute && currentUser.role === 'USER';
  const profileAppearance = isProfileRoute && (hasAdminNavigation || isStudioProfile);
  const useProfileChrome = profileAppearance;

  // Thành viên thường của studio không có vai studio: không được rơi về menu Producer.
  const isPlainStudioMember =
    !!params.workspaceId &&
    activeWorkspace?.id === params.workspaceId &&
    activeWorkspace.isOwner !== true &&
    !activeWorkspace.currentUserRole;
  const effectiveRole = isStudioProfile
    ? 'MEMBER'
    : currentUser.workspaceRole
      ? String(currentUser.workspaceRole).toUpperCase()
      : currentUser.activeRoles && currentUser.activeRoles.length > 0
        ? String(currentUser.activeRoles[0]).toUpperCase()
        : isPlainStudioMember && currentUser.role !== 'ADMINISTRATOR'
          ? 'MEMBER'
          : 'PRODUCER';

  // Lịch của vai sáng tác mở từ trong series mang `?series=`: giữ menu series thay vì rơi về menu studio.
  const scheduleSeriesId =
    ['WRITER', 'ARTIST', 'LETTERER', 'MEMBER'].includes(effectiveRole) &&
    /^\/workspaces\/[^/]+\/schedule\/?$/.test(location.pathname)
      ? validId(new URLSearchParams(location.search).get('series'))
      : undefined;
  const seriesId = validId(params.seriesId) ?? scheduleSeriesId;

  const isEditor = effectiveRole === 'EDITOR';
  const isLetterer = effectiveRole === 'LETTERER';
  const isArtist = effectiveRole === 'ARTIST';
  const isCreatorRole = effectiveRole === 'WRITER' || isArtist || isLetterer;
  const isEditorProductionRoute = isEditor && location.pathname.includes('/production');
  const isContributorProductionRoute =
    isCreatorRole &&
    (location.pathname.includes('/production') || location.pathname.includes('/letterer'));
  const chapterId =
    params.chapterId ||
    searchParams.get('chapterId') ||
    (isEditorProductionRoute || isContributorProductionRoute ? searchParams.get('chapter') : null);
  const chapterQuery = chapterId ? `?chapterId=${encodeURIComponent(chapterId)}` : '';
  const isProducer =
    effectiveRole === 'PRODUCER' ||
    effectiveRole === 'ADMINISTRATOR' ||
    currentUser.role === 'ADMINISTRATOR';

  const { data: studioSeriesList = [] } = useQuery({
    queryKey: SERIES_QUERY_KEYS.all(workspaceId || ''),
    queryFn: () => seriesService.getSeriesList(workspaceId!),
    // Publisher của studio thấy mọi series (spec Q44), như Producer.
    enabled: !!workspaceId && (isProducer || effectiveRole === 'PUBLISHER'),
  });

  const { data: rawWorkspaceMembers = [] } = useQuery({
    queryKey: ['workspace', workspaceId, 'members'],
    queryFn: () => workspaceService.getMembers(workspaceId!),
    enabled: Boolean(workspaceId && isProducer),
  });
  const workspaceMembers = Array.isArray(rawWorkspaceMembers) ? rawWorkspaceMembers : [];

  const isSeriesContext = !!seriesId;
  const isPersonal = useIsPersonalWorkspace(workspaceId);

  const { data: seriesChaptersData } = useQuery({
    queryKey: allChaptersQueryKey(seriesId!),
    queryFn: () => fetchAllChapters(seriesId!),
    enabled: Boolean(isSeriesContext && seriesId && isProducer),
  });

  const { data: bibleData } = useQuery({
    queryKey: ['series', seriesId, 'bible'],
    queryFn: () => bibleService.getSeriesBible(seriesId!),
    enabled: Boolean(isSeriesContext && seriesId && isProducer),
  });
  const hasPendingBible = useMemo(() => {
    const list = bibleData?.entries || [];
    return list.some(
      (e) =>
        Boolean(e.pendingReviewRevision) ||
        e.effectiveRevision?.reviewStatus === 'ConceptSubmitted' ||
        e.effectiveRevision?.reviewStatus === 'ReworkRequired',
    );
  }, [bibleData?.entries]);
  const backToWriter = isPersonal || (isSeriesContext && effectiveRole === 'WRITER');
  const isStudioHome =
    !!workspaceId &&
    !isSeriesContext &&
    /^\/workspaces\/[^/]+(\/(overview|series))?\/?$/.test(location.pathname);
  const showSidebar =
    !isStudioHome ||
    isProducer ||
    isEditor ||
    ['MEMBER', 'WRITER', 'ARTIST', 'LETTERER'].includes(effectiveRole);
  const isAdminUser =
    currentUser.role === 'ADMINISTRATOR' || currentUser.activeRoles?.includes('ADMINISTRATOR');
  const effectiveActiveSeries = isSeriesContext
    ? activeSeries
    : { title: activeWorkspace?.name || 'Studio Workspace', subtitle: 'Overview' };

  const editorQueue = useEditorQueue(isEditor && workspaceId ? workspaceId : '', {
    currentUserId: currentUser?.id,
    workspaceRole: currentUser?.workspaceRole,
  });

  const listsOwnSeries = isCreatorRole || effectiveRole === 'MEMBER';
  const {
    todos,
    isLoading: todosLoading,
    isError: todosError,
  } = useMyTodos(isAccountLevel || Boolean(workspaceId && listsOwnSeries));
  const { data: myStudioSeries = [] } = useQuery({
    queryKey: ['me', 'series', workspaceId],
    queryFn: () => seriesService.getMySeries(workspaceId),
    enabled: Boolean(workspaceId && listsOwnSeries && !isSeriesContext),
    staleTime: 60 * 1000,
  });

  // Q45: mục "AI sinh ảnh" chỉ hiện khi Series đang bật AI (cùng khoá cache với màn Cài đặt Series)
  const { data: currentSeriesDetail } = useQuery({
    queryKey: SERIES_QUERY_KEYS.detail(seriesId || ''),
    queryFn: () => seriesService.getSeriesById(seriesId!),
    enabled: Boolean(seriesId && (isProducer || isEditor)),
    staleTime: 60 * 1000,
  });

  const { data: allWorkspaceSeries = [] } = useQuery({
    queryKey: SERIES_QUERY_KEYS.all(workspaceId || ''),
    queryFn: () => seriesService.getSeriesList(workspaceId!),
    enabled: Boolean(workspaceId && isEditor),
    staleTime: 60 * 1000,
  });

  const editorAssignedSeries = React.useMemo(() => {
    if (!isEditor) return [];
    return filterEditorSeries(
      allWorkspaceSeries,
      currentUser?.id ?? null,
      currentUser?.workspaceRole || '',
      {
        currentUserId: currentUser?.id,
        workspaceRole: currentUser?.workspaceRole,
      },
    );
  }, [allWorkspaceSeries, currentUser, isEditor]);

  const { data: sidebarChaptersData } = useQuery({
    queryKey: allChaptersQueryKey(seriesId!),
    queryFn: () => fetchAllChapters(seriesId!),
    enabled: Boolean((isEditor || isCreatorRole) && isSeriesContext && seriesId),
  });

  const sidebarChapters: ChapterDto[] = useMemo(
    () => sidebarChaptersData ?? [],
    [sidebarChaptersData],
  );

  const defaultProductionChapter = useMemo(() => {
    if (sidebarChapters.length === 0) return null;
    const sorted = [...sidebarChapters].sort((a, b) => a.chapterNumber - b.chapterNumber);
    const inProd = sorted.find((c) => chapterStatusToPhase(c.status) === 'production');
    if (inProd) return inProd;
    const inActive = sorted.find((c) => chapterStatusToPhase(c.status) !== 'published');
    if (inActive) return inActive;
    const published = sorted.filter((c) => chapterStatusToPhase(c.status) === 'published');
    if (published.length > 0) return published[published.length - 1];
    return sorted[0];
  }, [sidebarChapters]);

  const rawChapterNumber = chapterId?.replace(/^chapter-?/i, '').replace(/^chap-?/i, '') ?? '';
  let chapterNumberLabel = /^\d+$/.test(rawChapterNumber) ? rawChapterNumber : null;
  if (!chapterNumberLabel && chapterId && sidebarChapters.length > 0) {
    const matched = sidebarChapters.find((c) => c.id === chapterId);
    if (matched) {
      chapterNumberLabel = String(matched.chapterNumber);
    }
  }

  const currentChapter = sidebarChapters.find((c) => c.id === chapterId);
  const currentChapterPhase = currentChapter ? chapterStatusToPhase(currentChapter.status) : null;

  // TASK-44.4: badge Bible = số thẻ Bible của tôi, cùng nguồn ô việc với Bảng việc và Việc của tôi.
  const { data: myBibleCells } = useQuery({
    queryKey: ['bible-work-cells', seriesId, 'mine'],
    queryFn: () => bibleService.getBibleWorkCells(seriesId!, true),
    enabled: Boolean(!isProducer && isSeriesContext && seriesId),
    staleTime: 30 * 1000,
  });
  const myBibleCount = myBibleCells ? myBibleCells.filter(isMyBibleTodoCell).length : undefined;

  const { data: accountStudios = [] } = useQuery({
    queryKey: ['workspaces', 'mine'],
    queryFn: () => workspaceService.getMyWorkspaces(),
    enabled: isAccountLevel,
    staleTime: 60 * 1000,
  });
  const { data: accountSeries = [] } = useAccountSeries(isAccountLevel);
  // Tổng quan đang lọc một studio: thanh trên ghi rõ studio và có lối về mọi studio.
  const myWorkStudio = /^\/my-work\/?$/.test(location.pathname)
    ? accountStudios.find((ws) => ws.id === searchParams.get('studio'))
    : undefined;
  const todoCounts = useMemo(() => {
    const byStudio = new Map<string, number>();
    const bySeries = new Map<string, number>();
    for (const todo of todos) {
      byStudio.set(todo.workspaceId, (byStudio.get(todo.workspaceId) ?? 0) + 1);
      bySeries.set(todo.seriesId, (bySeries.get(todo.seriesId) ?? 0) + 1);
    }
    return { byStudio, bySeries };
  }, [todos]);
  const countsReady = !todosLoading && !todosError;

  // Dynamic configuration based on context
  const getNavSections = () => {
    const roleNavConfig = getRoleNavConfig(t, location.pathname);
    if (isAdminPortal || hasAdminNavigation) {
      return roleNavConfig['ADMINISTRATOR'] || [];
    }

    if (isAccountLevel) {
      return buildNav({
        level: 'account',
        role: 'MEMBER',
        workspaceId: '',
        pathname: location.pathname,
        search: location.search,
        t,
        // Không gian viết riêng không phải studio: series của nó nằm ở `/writer`.
        studios: accountStudios
          .filter((ws) => !isPersonalWorkspace(ws))
          .map((ws) => ({
            id: ws.id,
            name: ws.name,
            count: countsReady ? todoCounts.byStudio.get(ws.id) : undefined,
          })),
        writer: isWriterSomewhere(accountStudios)
          ? { withOtherRoles: hasNonWriterWork(accountStudios, accountSeries, todos) }
          : undefined,
        counts: {
          writerWork: countsReady ? todos.filter((x) => x.role === 'WRITER').length : undefined,
          myWork: countsReady ? todos.length : undefined,
          notifications: unreadNotifications,
        },
        canCreateStudio: currentUser.canCreateStudio,
      });
    }

    const navRole = isNavRole(effectiveRole) ? effectiveRole : isProducer ? 'PRODUCER' : null;
    if (!navRole || !workspaceId) return [];

    const level = isSeriesContext ? 'series' : 'studio';
    const isCreatorRole = !['PRODUCER', 'EDITOR', 'PUBLISHER'].includes(navRole);

    let productionHref: string | undefined;
    let productionCount: number | undefined;
    if (navRole === 'PRODUCER' && isSeriesContext) {
      const rawChapters = seriesChaptersData ?? [];
      const producerChapters = computeProducerChaptersList(rawChapters);
      const defaultChap = getDefaultChapter(producerChapters);
      productionHref = defaultChap
        ? buildChapterProductionUrl(workspaceId, seriesId!, {
            chapterId: defaultChap.chapter.id,
            tab: getDefaultTabForPhase(defaultChap.phase),
          })
        : undefined;
      productionCount =
        producerChapters.length > 0
          ? producerChapters.filter((c) => c.phase !== 'published').length
          : undefined;
    } else if (navRole === 'EDITOR' && isSeriesContext) {
      productionHref = buildChapterProductionUrl(workspaceId, seriesId!, {
        chapterId: defaultProductionChapter?.id,
      });
    }

    let navSeries: NavSeriesRef[] = [];
    if (!isSeriesContext) {
      if (navRole === 'PRODUCER' || navRole === 'PUBLISHER') {
        const fallbackSeriesId =
          ('id' in (activeSeries || {}) ? (activeSeries as { id?: string })?.id : undefined) ||
          seriesId;
        navSeries =
          studioSeriesList.length > 0
            ? studioSeriesList.map((s) => ({ id: s.id, title: s.title }))
            : fallbackSeriesId && activeSeries?.title
              ? [{ id: fallbackSeriesId, title: activeSeries.title }]
              : [];
      } else if (navRole === 'EDITOR') {
        navSeries = editorAssignedSeries.map((s) => ({
          id: s.id,
          title: s.title,
          count: editorQueue.countsBySeries[s.id] ?? 0,
        }));
      } else {
        navSeries = myStudioSeries.map((s) => ({
          id: s.seriesId,
          title: s.title,
          count: countsReady ? todoCounts.bySeries.get(s.seriesId) : undefined,
        }));
      }
    }

    const myWorkCount =
      navRole === 'EDITOR'
        ? isSeriesContext
          ? (editorQueue.countsBySeries[seriesId!] ?? 0)
          : editorQueue.queue.length
        : isCreatorRole && countsReady
          ? isSeriesContext
            ? todoCounts.bySeries.get(seriesId!)
            : todoCounts.byStudio.get(workspaceId)
          : undefined;

    return buildNav({
      level,
      role: navRole,
      workspaceId,
      seriesId,
      pathname: location.pathname,
      search: location.search,
      // Chương đang mở (bàn làm việc dùng `chapter`, các màn khác dùng `chapterId`) để mục "Kịch bản" giữ đúng chương.
      chapterId: (() => {
        const query = new URLSearchParams(location.search);
        return query.get('chapterId') ?? query.get('chapter') ?? undefined;
      })(),
      t,
      series: navSeries,
      counts: {
        myWork: myWorkCount,
        people: navRole === 'PRODUCER' ? workspaceMembers.length : undefined,
        chapterProduction: productionCount,
      },
      bible: navRole === 'PRODUCER' ? { pending: hasPendingBible } : { count: myBibleCount },
      productionHref,
      personal: isPersonal,
    });
  };

  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  // SignalR đẩy tín hiệu NotificationsChanged + polling dự phòng thích ứng (90s khi kết nối, 30s khi mất kết nối)
  const [unreadNotifications, setUnreadNotifications] = useState<number>(0);
  const [isNotifHubConnected, setIsNotifHubConnected] = useState<boolean>(() =>
    notificationHubService.isConnected(),
  );
  const fetchUnreadRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    let isMounted = true;
    const fetchUnread = async () => {
      try {
        const res = await notificationService.getNotifications(true, 1, 1);
        if (isMounted && typeof res?.unreadCount === 'number') {
          setUnreadNotifications(res.unreadCount);
        }
      } catch {
        // silent fallback
      }
    };
    fetchUnreadRef.current = fetchUnread;
    void fetchUnread();
    const unsubscribe = notificationHubService.subscribe(
      () => {
        void fetchUnread();
        // Plan 18 §5: thông báo mới thường đi kèm thao tác Bible của người khác (nộp concept, khoá
        // Canon, giao người vẽ), nên làm mới ô việc Bible ở badge, Việc của tôi và Bảng việc.
        void queryClient.invalidateQueries({ queryKey: ['bible-work-cells'] });
        void queryClient.invalidateQueries({ queryKey: ['bible-design-queue'] });
        void queryClient.invalidateQueries({ queryKey: ['me', 'work'] });
      },
      (connected) => {
        if (isMounted) setIsNotifHubConnected(connected);
      },
    );
    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [queryClient]);

  useEffect(() => {
    const intervalMs = isNotifHubConnected
      ? CONNECTED_POLL_INTERVAL_MS
      : DISCONNECTED_POLL_INTERVAL_MS;
    const interval = window.setInterval(() => {
      if (!document.hidden) {
        if (!isNotifHubConnected) notificationHubService.ensureConnected();
        void fetchUnreadRef.current();
      }
    }, intervalMs);
    return () => window.clearInterval(interval);
  }, [isNotifHubConnected]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        if (onOpenCommandPalette) {
          onOpenCommandPalette();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onOpenCommandPalette]);

  const handleOpenNotifications = () => {
    setIsMobileDrawerOpen(false);
    if (onOpenNotifications) {
      onOpenNotifications();
    } else {
      navigate('/notifications');
    }
  };

  const handleOpenCommandPalette = () => {
    setIsMobileDrawerOpen(false);
    if (onOpenCommandPalette) {
      onOpenCommandPalette();
    } else {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true }),
      );
    }
  };

  const handleOpenActivityHistory = () => {
    setIsMobileDrawerOpen(false);
    if (onOpenActivityHistory) {
      onOpenActivityHistory();
    } else if (workspaceId) {
      navigate(`/workspaces/${workspaceId}`);
    }
  };

  // Sidebar thu gọn / mở rộng lưu trong localStorage. Cổng Admin lưu riêng và mặc định là thanh icon (plan 27 §4a).
  const sidebarKey = isAdminPortal ? 'pf.sidebar.collapsed.admin' : 'pf.sidebar.collapsed';
  const readCollapsed = (key: string) => {
    try {
      const saved = localStorage.getItem(key);
      return saved === null ? key.endsWith('.admin') : saved === 'true';
    } catch {
      return key.endsWith('.admin');
    }
  };
  const [collapsedByKey, setCollapsedByKey] = useState<Record<string, boolean>>({});
  const isSidebarCollapsed = collapsedByKey[sidebarKey] ?? readCollapsed(sidebarKey);

  const handleToggleSidebar = () => {
    const next = !isSidebarCollapsed;
    setCollapsedByKey((prev) => ({ ...prev, [sidebarKey]: next }));
    try {
      localStorage.setItem(sidebarKey, String(next));
    } catch {
      // Trình duyệt chặn localStorage: chỉ giữ trạng thái trong phiên.
    }
  };

  const isDirectory = location.pathname === '/workspaces' || location.pathname === '/workspaces/';
  const isResources = /^\/workspaces\/resources\/?$/.test(location.pathname);
  const studioHome = isProducer && isStudioHome;
  const [sidebarTheme, handleChangeSidebarTheme] = useSidebarTheme(
    studioHome ? 'paper' : undefined,
  );
  const [sidebarArtwork, setSidebarArtwork] = useState(readStudioSidebarArtwork);
  const [artworkPickerOpen, setArtworkPickerOpen] = useState(false);
  const sidebarArtworkUrl = STUDIO_SIDEBAR_ARTWORK.find(({ id }) => id === sidebarArtwork)?.src;
  const openArtworkPicker = isStudioProfile ? () => setArtworkPickerOpen(true) : undefined;

  const navSections = markActiveNavItem(getNavSections(), location.pathname, location.search);

  const handleNavClick = (e: React.MouseEvent, href: string) => {
    // Ctrl/Cmd/Shift+click: để trình duyệt mở tab mới theo href thật của link.
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    setIsMobileDrawerOpen(false);
    if (onNavigate) {
      onNavigate(href);
    }
    let target = href;
    if (
      workspaceId &&
      seriesId &&
      !href.startsWith('/workspaces') &&
      !href.startsWith('/workspace') &&
      !href.startsWith('/writer') &&
      !href.startsWith('/catalog') &&
      !href.startsWith('/admin') &&
      !href.startsWith('/notifications') &&
      !href.startsWith('/profile')
    ) {
      const cleanHref = href.startsWith('/') ? href.slice(1) : href;
      target = `/workspaces/${workspaceId}/series/${seriesId}/${cleanHref}`;
    }
    // No view transition here: React commits the route later than the snapshot callback, so the
    // whole screen (sidebar included) froze and cross-faded into the old frame before the page popped.
    // startTransition keeps the current page visible if a lazy route chunk is still loading.
    React.startTransition(() => {
      navigate(target.startsWith('/') ? target : `/${target}`);
    });
  };

  const renderBadge = (badge: any) => {
    if (!badge) return null;
    if (React.isValidElement(badge)) return badge;
    if (typeof badge === 'number' || typeof badge === 'string') {
      if (badge === '›') {
        return <span className='pf-sb-muted text-xs select-none'>›</span>;
      }
      return <CountChip className='shrink-0'>{badge}</CountChip>;
    }
    if (badge.type === 'count') {
      const colorClass = badge.className || badge.color || 'bg-studio-hover text-studio-ink-muted';
      return (
        <span className={`px-1.5 py-0.5 rounded-full font-bold text-xs shrink-0 ${colorClass}`}>
          {badge.count}
        </span>
      );
    }
    if (badge.type === 'dot') {
      return (
        <span className={`w-1.5 h-1.5 rounded-full ${badge.color || 'bg-studio-accent'} shrink-0`} />
      );
    }
    if (badge.type === 'text') {
      return (
        <span
          className={`text-xs font-mono px-1.5 py-0.5 rounded font-semibold ${badge.color || 'bg-studio-hover text-studio-ink-muted'} shrink-0 max-w-[80px] truncate`}
        >
          {badge.text}
        </span>
      );
    }
    return null;
  };

  const headerRoleDisplay = (() => {
    if (isStudioProfile || isAccountLevel) return null;
    const raw =
      currentUser.workspaceRole ||
      (currentUser.role && String(currentUser.role).toUpperCase() !== 'USER'
        ? currentUser.role
        : null);
    if (!raw) return null;
    const key = String(raw).trim().toLowerCase();
    const mapKey = key === 'administrator' ? 'admin' : key;
    return t(`navigation.roles.${mapKey}`, String(raw));
  })();

  const isArtistDesk =
    location.pathname.endsWith('/artist') || location.pathname.endsWith('/artist/');
  const isScriptDesk =
    location.pathname.endsWith('/script') || location.pathname.endsWith('/script/');
  const isLettererDesk =
    location.pathname.endsWith('/letterer') || location.pathname.endsWith('/letterer/');
  const showMobileDrawer = showSidebar || effectiveRole === 'PUBLISHER';
  const compactContext = isAdminPortal
    ? t('navigation.header.adminPortal')
    : profileAppearance
      ? t('profile.accountBreadcrumb')
      : isAccountLevel
        ? t('workspace.studioHub.brand')
        : (isSeriesContext ? activeSeries?.title : activeWorkspace?.name) ||
          activeWorkspace?.name ||
          t('workspace.studioHub.brand');

  return (
    <div
      data-workspace-directory={isDirectory || studioHome}
      data-studio-home={studioHome}
      className={`h-screen w-full flex overflow-hidden text-studio-ink bg-studio-canvas${useProfileChrome ? ' profile-shell' : ''}${isStudioProfile ? ' member-profile-shell' : profileAppearance ? ' admin-profile-shell' : ''}`}
    >
      {/* --- MOBILE DRAWER (< md) --- */}
      {showMobileDrawer && (
        <SidebarDrawer
          isOpen={isMobileDrawerOpen}
          onClose={() => setIsMobileDrawerOpen(false)}
          title={t('navigation.header.menuTitle', 'Menu điều hướng')}
        >
          <AppShellSidebar
            currentUser={currentUser}
            activeWorkspace={activeWorkspace}
            activeSeries={effectiveActiveSeries}
            workspaceId={workspaceId}
            seriesId={seriesId}
            backToWriter={backToWriter}
            navSections={navSections}
            handleNavClick={handleNavClick}
            renderBadge={renderBadge}
            unreadNotificationCount={unreadNotifications}
            onOpenNotifications={handleOpenNotifications}
            onOpenCommandPalette={handleOpenCommandPalette}
            onOpenActivityHistory={handleOpenActivityHistory}
            onOpenTwoFactor={() => {
              setIsMobileDrawerOpen(false);
              onOpenTwoFactor?.();
            }}
            onLogout={() => {
              setIsMobileDrawerOpen(false);
              onLogout?.();
            }}
            isRailExpanded={true}
            isMobileDrawer={true}
            profileAppearance={profileAppearance}
            accountLevel={isAccountLevel}
            studioHome={studioHome}
            theme={sidebarTheme}
            onChangeTheme={handleChangeSidebarTheme}
            artworkUrl={sidebarArtworkUrl}
            onOpenArtworkPicker={openArtworkPicker}
          />
        </SidebarDrawer>
      )}

      {/* --- PERMANENT SIDEBAR (>= md) --- */}
      {showSidebar && (
        <AppShellSidebar
          currentUser={currentUser}
          activeWorkspace={activeWorkspace}
          activeSeries={effectiveActiveSeries}
          workspaceId={workspaceId}
          seriesId={seriesId}
          backToWriter={backToWriter}
          navSections={navSections}
          handleNavClick={handleNavClick}
          renderBadge={renderBadge}
          onLogout={onLogout}
          isCollapsed={isSidebarCollapsed}
          onToggleSidebar={handleToggleSidebar}
          isMobileDrawer={false}
          profileAppearance={profileAppearance}
          accountLevel={isAccountLevel}
          studioHome={studioHome}
          theme={sidebarTheme}
          onChangeTheme={handleChangeSidebarTheme}
          artworkUrl={sidebarArtworkUrl}
          onOpenArtworkPicker={openArtworkPicker}
        />
      )}

      {/* --- RIGHT WRAPPER --- */}
      <div className='flex-1 flex flex-col min-w-0 h-full bg-studio-canvas relative overflow-hidden'>
        <header
          className={`pf-topbar h-16 bg-studio-paper-pure border-b border-studio-line-soft flex items-center justify-between gap-3 px-4 md:px-6 shrink-0 z-20 shadow-xs ${
            isStudioHome ? 'shadow-[inset_0_2px_0_var(--studio-accent)]' : ''
          } studio-header`}
        >
          <div
            className='flex min-w-0 flex-1 items-center gap-2 lg:hidden'
            data-testid='header-compact-context'
          >
            {showMobileDrawer && (
              <button
                type='button'
                onClick={() => setIsMobileDrawerOpen(true)}
                aria-label={t('navigation.header.openMenu', 'Mở menu điều hướng')}
                aria-expanded={isMobileDrawerOpen}
                className='focus-ring -ml-2 shrink-0 rounded-full p-2 text-studio-ink-subtle transition-colors hover:bg-studio-accent-soft hover:text-studio-ink md:hidden'
                data-testid='appshell-hamburger-btn'
              >
                <Menu className='size-5' aria-hidden='true' />
              </button>
            )}
            <span
              className={`min-w-0 truncate ${
                compactContext === t('workspace.studioHub.brand')
                  ? 'pf-wordmark max-lg:text-base'
                  : 'text-sm font-semibold'
              }`}
              title={compactContext}
            >
              {compactContext}
            </span>
          </div>
          <div className='hidden min-w-0 flex-1 items-center gap-2 lg:flex'>
            {isStudioHome && !isProducer && (
              <div className='flex items-center shrink-0'>
                <button
                  type='button'
                  onClick={() => navigate('/workspaces')}
                  className='focus-ring flex min-w-0 items-center gap-2 rounded-lg cursor-pointer'
                  aria-label={t('workspace.studioHub.brand')}
                >
                  <BrandMark size={26} tone='current' className='shrink-0 text-studio-ink' />
                  <span className='pf-wordmark text-studio-ink'>
                    {t('workspace.studioHub.brand')}
                  </span>
                </button>
                <div className='h-5 w-px bg-studio-track mx-2.5' aria-hidden='true' />
              </div>
            )}
            {isAccountLevel ? (
              myWorkStudio ? (
                <nav
                  className='flex min-w-0 items-center gap-3 text-sm'
                  aria-label={t('workspace.myWorkHub.breadcrumb')}
                >
                  <Link
                    to='/my-work'
                    className='focus-ring font-medium text-studio-ink hover:text-studio-accent-text'
                  >
                    {t('workspace.myWorkHub.title')}
                  </Link>
                  <span className='text-studio-ink-subtle' aria-hidden='true'>
                    /
                  </span>
                  <span className='truncate font-bold text-studio-accent-text' aria-current='page'>
                    {myWorkStudio.name}
                  </span>
                </nav>
              ) : isResources ? (
                <nav
                  className='flex min-w-0 items-center gap-3 text-sm'
                  aria-label={t('workspace.resources.breadcrumb')}
                >
                  <Link
                    to='/workspaces'
                    className='focus-ring font-medium text-studio-ink hover:text-studio-accent-text'
                  >
                    {t('workspace.resources.back')}
                  </Link>
                  <span className='text-studio-ink-subtle' aria-hidden='true'>
                    /
                  </span>
                  <span className='truncate font-bold text-studio-accent-text' aria-current='page'>
                    {t('workspace.resources.title')}
                  </span>
                </nav>
              ) : (
                isDirectory && (
                  <span className='studio-directory-label'>
                    <Briefcase size={17} />
                    {t('workspace.shelf.directory.title')}
                  </span>
                )
              )
            ) : profileAppearance ? (
              <nav className='profile-breadcrumb' aria-label={t('profile.accountBreadcrumb')}>
                <StudioSwitcher
                  activeWorkspaceId={activeWorkspace?.id || workspaceId}
                  activeWorkspaceName={activeWorkspace?.name}
                  triggerLabel={
                    <>
                      <Briefcase size={14} className='sm:hidden' aria-hidden='true' />
                      <span className='sr-only sm:not-sr-only'>
                        {t('profile.workspaceBreadcrumb')}
                      </span>
                    </>
                  }
                />
                <ChevronRight size={14} aria-hidden='true' />
                <span aria-current='page'>{t('profile.accountBreadcrumb')}</span>
              </nav>
            ) : isAdminPortal ? (
              <div className='flex items-center gap-3' data-testid='admin-portal-header'>
                <BrandMark size={28} tone='current' className='shrink-0 text-studio-ink' />
                <div className='flex items-center gap-2'>
                  <span className='text-studio-ink font-serif font-bold text-sm'>
                    {t('navigation.header.adminPortal')}
                  </span>
                </div>
              </div>
            ) : effectiveRole === 'EDITOR' ? (
              <EditorBreadcrumb
                workspaceId={workspaceId}
                activeWorkspace={activeWorkspace as any}
                activeSeries={effectiveActiveSeries}
                seriesId={seriesId}
                chapterId={chapterId}
                chapterNumberLabel={chapterNumberLabel}
                chapterPhase={currentChapterPhase}
                location={location}
                isStudioHome={isStudioHome}
                onSelectStudio={(ws) => {
                  navigate(`/workspaces/${ws.id}`);
                }}
                onCreateNewStudio={() => navigate('/workspaces?create=true')}
                onNavigateSeries={() =>
                  navigate(
                    getRoleDefaultPath(
                      currentUser.workspaceRole || currentUser.role,
                      workspaceId,
                      seriesId,
                    ),
                  )
                }
              />
            ) : isCreatorRole &&
              (isContributorProductionRoute || !chapterId || effectiveRole === 'WRITER') ? (
              <ContributorBreadcrumb
                role={effectiveRole as 'WRITER' | 'ARTIST' | 'LETTERER'}
                workspaceId={workspaceId}
                activeWorkspace={activeWorkspace}
                activeSeries={effectiveActiveSeries}
                seriesId={seriesId}
                chapterId={chapterId}
                chapterNumberLabel={chapterNumberLabel}
                chapterPhase={currentChapterPhase}
                location={location}
                isStudioHome={isStudioHome}
                onSelectStudio={(ws) => navigate(studioSwitchPath(location.pathname, ws.id))}
                onCreateNewStudio={() => navigate('/workspaces?create=true')}
              />
            ) : (
              <nav className='flex items-center text-xs font-semibold text-studio-ink min-w-0'>
                {/* Không dùng truncate (overflow hidden) trên nav: sẽ cắt mất dropdown của StudioSwitcher */}
                {/* Studio Switcher Dropdown: đổi studio / xem tất cả / tạo studio */}
                <StudioSwitcher
                  activeWorkspaceId={activeWorkspace?.id || workspaceId}
                  activeWorkspaceName={activeWorkspace?.name}
                  className={
                    isStudioHome
                      ? '[&_[data-testid=studio-switcher-trigger]]:max-w-[180px] sm:[&_[data-testid=studio-switcher-trigger]]:max-w-[260px] lg:[&_[data-testid=studio-switcher-trigger]]:max-w-[320px]'
                      : ''
                  }
                  overviewHref={
                    isProducer && workspaceId && !isStudioHome
                      ? buildStudioOverviewUrl(workspaceId)
                      : undefined
                  }
                  onSelectStudio={(ws) =>
                    navigate(
                      isCreatorRole
                        ? studioSwitchPath(location.pathname, ws.id)
                        : buildStudioOverviewUrl(ws.id),
                    )
                  }
                  onCreateNewStudio={() => navigate('/workspaces?create=true')}
                />
                {isProducer
                  ? ((): BreadcrumbItem[] => {
                      if (studioHome) {
                        return [
                          {
                            label: t('workspace.producerStudioOverview.home.overview'),
                            current: true,
                          },
                        ];
                      }
                      const search = new URLSearchParams(location.search);
                      const urlChapterId = search.get('chapter') || chapterId;
                      const urlTab = search.get('tab');
                      const rawChapters = seriesChaptersData ?? [];
                      const targetChapter = urlChapterId
                        ? rawChapters.find((c: any) => c.id === urlChapterId)
                        : rawChapters[0];

                      return getProducerBreadcrumb({
                        pathname: location.pathname,
                        workspaceId: workspaceId || undefined,
                        seriesId: seriesId || undefined,
                        seriesTitle: activeSeries?.title || effectiveActiveSeries?.title,
                        t,
                        chapterId: urlChapterId,
                        chapterNumber: targetChapter?.chapterNumber,
                        tab: urlTab,
                        hasChapters: rawChapters.length > 0,
                      });
                    })().map((item, idx) => (
                      <React.Fragment key={idx}>
                        <BreadcrumbSeparator />
                        {item.href ? (
                          <button
                            type='button'
                            onClick={() => navigate(item.href!)}
                            className='text-studio-ink-subtle hover:text-studio-ink hover:bg-studio-hover px-2 py-1 rounded-md transition-colors font-medium truncate max-w-[200px] cursor-pointer'
                          >
                            {item.label}
                          </button>
                        ) : item.current ? (
                          <span
                            className='font-bold text-studio-ink px-2 py-1 truncate max-w-[200px]'
                            title={item.label}
                          >
                            {item.label}
                          </span>
                        ) : (
                          <span className='text-studio-ink-subtle font-normal px-2 py-1 truncate max-w-[200px] select-none'>
                            {item.label}
                          </span>
                        )}
                      </React.Fragment>
                    ))
                  : isSeriesContext && (
                      <>
                        <BreadcrumbSeparator />
                        {isCreatorRole && workspaceId && seriesId ? (
                          <SeriesSwitcher
                            workspaceId={workspaceId}
                            seriesId={seriesId}
                            title={activeSeries?.title}
                            muted={Boolean(chapterId)}
                          />
                        ) : (
                          <button
                            type='button'
                            onClick={() =>
                              navigate(
                                getRoleDefaultPath(
                                  currentUser.workspaceRole || currentUser.role,
                                  workspaceId,
                                  seriesId,
                                ),
                              )
                            }
                            className={`font-semibold min-w-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-studio-hover transition-colors cursor-pointer ${
                              chapterId
                                ? 'text-studio-ink-muted hover:text-studio-ink'
                                : 'text-studio-ink'
                            }`}
                            title={t('navigation.header.goToSeries', 'Chuyển đến Series Workspace')}
                          >
                            <BookOpen className='w-4 h-4 text-studio-accent-text shrink-0' />
                            <span className='truncate'>
                              {activeSeries?.title || 'Active Series'}
                            </span>
                          </button>
                        )}
                        {chapterNumberLabel && (
                          <>
                            <BreadcrumbSeparator />
                            <div
                              className='pf-crumb-current flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-studio-accent-text truncate bg-studio-accent-soft rounded border border-studio-accent-border/80 shrink-0 cursor-pointer'
                              data-testid='header-chapter-breadcrumb'
                              title={`${t('navigation.header.currentChapter', 'Chương đang mở')}: ${t('pipeline.productionBoard.chapterLabel', { number: chapterNumberLabel })}`}
                            >
                              <FileText className='w-3.5 h-3.5 text-studio-accent-text' />
                              <span className='truncate'>
                                {t('pipeline.productionBoard.chapterLabel', {
                                  number: chapterNumberLabel,
                                })}
                              </span>
                            </div>
                          </>
                        )}
                      </>
                    )}
              </nav>
            )}
          </div>

          <div className='flex items-center gap-2.5 md:gap-3 shrink-0'>
            {useProfileChrome && (
              <label className='profile-theme-control' title={t('navigation.sidebar.appearance')}>
                <Palette size={17} aria-hidden='true' />
                <select
                  aria-label={t('navigation.sidebar.appearance')}
                  value={sidebarTheme}
                  onChange={({ target: { value } }) => {
                    if (isSidebarTheme(value)) handleChangeSidebarTheme(value);
                  }}
                >
                  {SIDEBAR_THEMES.map(({ id }) => (
                    <option key={id} value={id}>
                      {t(`navigation.sidebar.themes.${id}`)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {/* Lối vào trang đọc truyện (Catalog) cho Producer và mọi vai trò Studio */}
            <Link
              to='/catalog'
              data-testid='header-catalog-link'
              title={t('workspace.reader.layout.navCatalog')}
              aria-label={t('workspace.reader.layout.navCatalog')}
              className='hidden min-h-9 items-center gap-1.5 rounded-lg border border-studio-line-soft bg-studio-paper-pure px-2.5 py-1.5 text-xs font-semibold text-studio-ink-muted hover:bg-studio-paper-warm hover:text-studio-ink transition-colors focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:outline-offset-2 lg:inline-flex'
            >
              <BookOpen className='w-4 h-4 shrink-0 text-studio-accent-text' aria-hidden='true' />
              <span className='max-sm:sr-only'>{t('workspace.reader.layout.navCatalog')}</span>
            </Link>

            {/* Chuyển đổi ngôn ngữ VI / EN; ở /workspaces nằm trong menu tài khoản */}
            {isAdminPortal && <LanguageSwitcher className='max-lg:hidden' />}

            {/* Chuông thông báo thật (UC-14): số chưa đọc và danh sách lấy từ Backend */}
            <NotificationBell />

            {/* User Profile Dropdown Menu */}
            <div
              className='relative'
              onKeyDown={(event) => {
                if (event.key !== 'Escape' || !userMenuOpen) return;
                event.stopPropagation();
                setUserMenuOpen(false);
                userMenuTrigger.current?.focus();
              }}
            >
              <button
                type='button'
                ref={userMenuTrigger}
                data-testid='header-user-menu-btn'
                aria-label={currentUser.name}
                aria-expanded={userMenuOpen}
                aria-controls={userMenuOpen ? 'app-shell-user-actions' : undefined}
                onClick={() => setUserMenuOpen(!userMenuOpen)}
                className='flex items-center gap-2 pl-3 border-l border-studio-line-soft p-1 rounded-lg hover:bg-studio-paper-warm transition-colors cursor-pointer'
              >
                <div className='w-8 h-8 rounded-full overflow-hidden bg-studio-ink text-studio-paper flex items-center justify-center font-bold text-xs shrink-0 shadow-2xs'>
                  {currentUser.avatarUrl && currentUser.avatarUrl !== failedAvatarUrl ? (
                    <img
                      src={currentUser.avatarUrl}
                      alt={currentUser.name}
                      className='w-full h-full object-cover'
                      onError={() => setFailedAvatarUrl(currentUser.avatarUrl ?? null)}
                    />
                  ) : (
                    currentUser.avatarInitials
                  )}
                </div>
                <div className='hidden md:flex flex-col text-left'>
                  <span className='text-xs font-semibold text-studio-ink leading-tight max-w-[140px] lg:max-w-[180px] truncate'>
                    {currentUser.name}
                  </span>
                  {headerRoleDisplay && (
                    <span className='text-xs text-studio-ink-subtle leading-tight'>
                      {headerRoleDisplay}
                    </span>
                  )}
                </div>
                <ChevronDown className='w-3.5 h-3.5 text-studio-ink-faint' />
              </button>

              {userMenuOpen && (
                <>
                  <div
                    className='fixed inset-x-0 inset-y-0 z-40'
                    onClick={() => setUserMenuOpen(false)}
                  />
                  <div
                    id='app-shell-user-actions'
                    className='app-shell-user-menu absolute right-0 mt-2 w-56 max-w-[calc(100vw-2rem)] bg-studio-paper-pure border border-studio-line-soft rounded-xl shadow-xl z-50 p-1.5 text-xs animate-in fade-in-50 zoom-in-95'
                  >
                    <div className='px-3 py-2 border-b border-studio-line-soft mb-1'>
                      <p className='font-semibold text-studio-ink'>{currentUser.name}</p>
                      {headerRoleDisplay && (
                        <p className='text-xs text-studio-ink-subtle'>{headerRoleDisplay}</p>
                      )}
                    </div>

                    <div
                      className={`flex items-center justify-between gap-2 px-2 py-1.5${isAdminPortal ? ' lg:hidden' : ''}`}
                    >
                      <Link
                        to='/catalog'
                        onClick={() => setUserMenuOpen(false)}
                        className='focus-ring inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-studio-ink-muted hover:bg-studio-hover lg:hidden'
                        data-testid='compact-catalog-link'
                      >
                        <BookOpen className='size-4 shrink-0' aria-hidden='true' />
                        {t('workspace.reader.layout.navCatalog')}
                      </Link>
                      {!isAdminPortal && (
                        <span className='studio-menu-language max-lg:hidden'>
                          <Languages aria-hidden='true' />
                          {t('navigation.menu.language')}
                        </span>
                      )}
                      <LanguageSwitcher />
                    </div>

                    <button
                      type='button'
                      onClick={() => {
                        setUserMenuOpen(false);
                        navigate('/profile');
                      }}
                      className='w-full text-left flex items-center gap-2 text-xs text-studio-ink-muted hover:text-studio-ink hover:bg-studio-accent-soft px-3 py-2 rounded-lg transition-colors cursor-pointer'
                    >
                      <UserCircle className='w-3.5 h-3.5 text-studio-ink-subtle' />
                      <span>{t('navigation.menu.profile')}</span>
                    </button>

                    <button
                      type='button'
                      onClick={() => {
                        setUserMenuOpen(false);
                        onOpenChangePassword?.();
                      }}
                      className='w-full text-left flex items-center gap-2 text-xs text-studio-ink-muted hover:text-studio-ink hover:bg-studio-accent-soft px-3 py-2 rounded-lg transition-colors cursor-pointer'
                    >
                      <KeyRound className='w-3.5 h-3.5 text-studio-ink-subtle' />
                      <span>{t('navigation.menu.changePassword')}</span>
                    </button>

                    <button
                      type='button'
                      onClick={() => {
                        setUserMenuOpen(false);
                        onOpenTwoFactor?.();
                      }}
                      className='w-full text-left flex items-center gap-2 text-xs text-studio-ink-muted hover:text-studio-ink hover:bg-studio-accent-soft px-3 py-2 rounded-lg transition-colors cursor-pointer'
                    >
                      <Shield className='w-3.5 h-3.5 text-studio-accent-text' />
                      <span>{t('navigation.menu.twoFactor')}</span>
                    </button>

                    {isAdminPortal || isAdminUser ? (
                      <button
                        type='button'
                        data-testid='user-menu-admin-dashboard'
                        onClick={() => {
                          setUserMenuOpen(false);
                          navigate('/admin');
                        }}
                        className='w-full text-left flex items-center gap-2 text-xs text-studio-ink-muted hover:text-studio-ink hover:bg-studio-accent-soft px-3 py-2 rounded-lg transition-colors cursor-pointer'
                      >
                        <LayoutDashboard className='w-3.5 h-3.5 text-studio-accent-text' />
                        <span>{t('navigation.menu.systemDashboard')}</span>
                      </button>
                    ) : isDirectory ? null : (
                      <button
                        type='button'
                        data-testid='user-menu-switch-workspace'
                        onClick={() => {
                          setUserMenuOpen(false);
                          if (onNavigate) onNavigate('/workspaces');
                          navigate('/workspaces');
                        }}
                        className='w-full text-left flex items-center gap-2 text-xs text-studio-ink-muted hover:text-studio-ink hover:bg-studio-accent-soft px-3 py-2 rounded-lg transition-colors cursor-pointer'
                      >
                        <Briefcase className='w-3.5 h-3.5 text-studio-accent-text' />
                        <span>{t('navigation.menu.switchWorkspace')}</span>
                      </button>
                    )}

                    <div className='my-1 border-t border-studio-line-soft' />

                    <button
                      type='button'
                      data-testid='logout-btn'
                      onClick={() => {
                        setUserMenuOpen(false);
                        onLogout?.();
                      }}
                      className='w-full text-left flex items-center gap-2 text-xs text-studio-danger hover:bg-studio-danger-soft px-3 py-2 rounded-lg transition-colors cursor-pointer'
                    >
                      <LogOut className='w-3.5 h-3.5 text-studio-danger' />
                      <span>{t('navigation.menu.logout')}</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className='flex-1 overflow-y-auto custom-scrollbar flex flex-col relative min-h-0 bg-studio-canvas'>
          <div className='relative z-10 w-full min-h-full flex-1 flex flex-col transition-opacity duration-200 animate-in fade-in'>
            <ErrorBoundary resetKey={location.pathname}>
              <Suspense fallback={<RouteFallback />}>{children || <Outlet />}</Suspense>
            </ErrorBoundary>
          </div>
        </main>
      </div>
      {isStudioProfile && artworkPickerOpen && (
        <StudioSidebarArtworkPicker
          selected={sidebarArtwork}
          onSelect={(id) => {
            setSidebarArtwork(id);
            saveStudioSidebarArtwork(id);
          }}
          onClose={() => setArtworkPickerOpen(false)}
        />
      )}
    </div>
  );
}

export const GlobalAppShell = AppShell;
