import React, { useState, useEffect, useMemo, useRef, Suspense } from 'react';
import { BrandMark } from '@/shared/components/BrandMark';
import { Outlet, useNavigate, useLocation, useParams } from 'react-router-dom';
import { MangaProject, SystemRole, WorkspaceRole } from '@/types';
import {
  LayoutDashboard,
  Users,
  Shield,
  Landmark,
  Cpu,
  Database,
  List,
  Settings,
  Briefcase,
  Kanban,
  BookMarked,
  Calendar,
  History,
  FileText,
  ShieldCheck,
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
  Columns3,
  CheckSquare,
  Server,
  BookOpen,
  ChevronRight,
  ChevronDown,
  Bell,
  Search,
  UserCircle,
  Eye,
  Activity,
  Layers,
  Grid,
  LogOut,
  KeyRound,
  Send,
  Menu,
  Palette,
  CreditCard,
  Download,
  Plus,
  FileCheck,
  HardDrive,
  Gauge,
  ListTodo,
  ArrowLeft,
  DollarSign,
  Mail,
  MailSearch,
} from 'lucide-react';
import { seriesService, type SeriesDto } from '@/services/series.service';
import { workspaceService } from '@/services/workspace.service';
import { bibleService } from '@/services/bible.service';
import { useQuery } from '@tanstack/react-query';
import { SERIES_QUERY_KEYS } from '@/hooks/queries/useSeries';
import { getSeriesToken } from '@/roles/producer/lib/seriesTokens';
import { getProducerBreadcrumb } from './producerBreadcrumb';
import { AppShellSidebar, type SidebarNavItem } from './AppShellSidebar';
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
import { contributorSeriesNav, contributorWorkNav } from './contributorWorkNav';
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
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { chapterStatusToPhase } from '@/shared/ui/dashboard/statusTokens';
import { useEditorQueue, filterEditorSeries } from '@/roles/editor/hooks';
import { EditorBreadcrumb } from './editorBreadcrumb';
import { LettererBreadcrumb } from './lettererBreadcrumb';
import { useLettererTodos } from '@/roles/letterer/hooks/useLettererTodos';
import { getAvatarColor } from '@/shared/ui/dashboard';
import {
  buildArtistTaskGridUrl,
  buildChapterProductionUrl,
  buildEditorReviewQueueUrl,
  buildSeriesOverviewUrl,
  buildSeriesPath,
  buildSeriesWorkBoardUrl,
  buildStudioBoardUrl,
  buildStudioOverviewUrl,
  buildStudioScheduleUrl,
  buildWorkspacePath,
} from './routePaths';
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
  onSelectSeries?: (seriesId: string) => void;
}

const getRoleNavConfig = (
  t: (k: string, fallback?: string) => string,
): Record<string, { section: string; items: any[] }[]> => ({
  // Khung Admin dùng chung AppShell như Publisher Portal; nhãn lấy từ admin.nav.* để khớp nội dung tab.
  ADMINISTRATOR: [
    {
      section: t('admin.nav.groups.overview'),
      items: [
        { icon: LayoutDashboard, label: t('admin.nav.items.dashboard'), href: '/admin' },
        { icon: Users, label: t('admin.nav.items.users'), href: '/admin?tab=users' },
      ],
    },
    {
      section: t('admin.nav.groups.config'),
      items: [
        { icon: Cpu, label: t('admin.nav.items.aiConfig'), href: '/admin?tab=ai-config' },
        { icon: HardDrive, label: t('admin.nav.items.resources'), href: '/admin?tab=resources' },
        {
          icon: Shield,
          label: t('admin.nav.items.sessionPolicy'),
          href: '/admin?tab=session-policy',
        },
        {
          icon: Mail,
          label: t('admin.nav.items.emailSettings'),
          href: '/admin?tab=email-settings',
        },
        {
          icon: MailSearch,
          label: t('admin.nav.items.emailLogs'),
          href: '/admin?tab=email-logs',
        },
        { icon: Landmark, label: t('admin.nav.items.payments'), href: '/admin?tab=payments' },
      ],
    },
    {
      section: t('admin.nav.groups.monitoring'),
      items: [
        { icon: List, label: t('admin.nav.items.audit'), href: '/admin?tab=audit' },
        { icon: Eye, label: t('admin.nav.items.analytics'), href: '/admin?tab=analytics' },
        {
          icon: Activity,
          label: t('admin.nav.items.systemHealth'),
          href: '/admin?tab=system-health',
        },
      ],
    },
  ],
  WRITER: [
    {
      section: t('navigation.sections.desk'),
      items: [
        { icon: Layers, label: t('navigation.menu.myWork'), href: '/my-work' },
        { icon: FileText, label: t('navigation.menu.script'), href: '/script' },
        { icon: BookMarked, label: t('navigation.menu.bible'), href: '/bible' },
      ],
    },
  ],
  ARTIST: [
    {
      section: t('navigation.sections.desk'),
      items: [
        { icon: Layers, label: t('navigation.menu.myWork'), href: '/my-work' },
        { icon: LayoutTemplate, label: t('navigation.menu.desk'), href: '/artist' },
        { icon: BookMarked, label: t('navigation.menu.bible'), href: '/bible' },
      ],
    },
  ],
  READER: [],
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
  onSelectSeries,
}: GlobalAppShellProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams();
  // Route ngoài workspace (vd /profile) không có :workspaceId → lấy workspace đang chọn; chuỗi "undefined"/"null" coi như không có
  const validId = (v?: string | null) => (v && v !== 'undefined' && v !== 'null' ? v : undefined);
  const workspaceId = validId(params.workspaceId) ?? validId(activeWorkspace?.id);
  const seriesListHref = workspaceId ? `/workspaces/${workspaceId}/series` : '/workspaces';
  const routeHasBadWorkspace = params.workspaceId !== undefined && !validId(params.workspaceId);
  // Mở trực tiếp /workspaces/undefined/... → quay về chọn workspace (giữ query)
  useEffect(() => {
    if (routeHasBadWorkspace)
      navigate({ pathname: '/workspaces', search: location.search }, { replace: true });
  }, [routeHasBadWorkspace, navigate, location.search]);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);
  const searchParams = new URLSearchParams(location.search);

  const isPublisher =
    currentUser.role === 'PUBLISHER' || location.pathname.startsWith('/publisher');
  const isAdminPortal = location.pathname === '/admin' || location.pathname.startsWith('/admin/');
  const hasAdminNavigation =
    (currentUser.role === 'ADMINISTRATOR' || currentUser.activeRoles?.includes('ADMINISTRATOR')) &&
    !currentUser.workspaceRole;
  const isProfileRoute = /^\/profile\/?$/.test(location.pathname);
  const isStudioProfile = isProfileRoute && currentUser.role === 'USER';
  const isPublisherProfile = isProfileRoute && isPublisher;
  const profileAppearance = isProfileRoute && (hasAdminNavigation || isStudioProfile);
  const useProfileChrome = profileAppearance || isPublisherProfile;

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
  const isEditorProductionRoute = isEditor && location.pathname.includes('/production');
  const isLettererProductionRoute =
    isLetterer &&
    (location.pathname.includes('/production') || location.pathname.includes('/letterer'));
  const chapterId =
    params.chapterId ||
    searchParams.get('chapterId') ||
    (isEditorProductionRoute || isLettererProductionRoute ? searchParams.get('chapter') : null);
  const chapterQuery = chapterId ? `?chapterId=${encodeURIComponent(chapterId)}` : '';
  const isProducer =
    effectiveRole === 'PRODUCER' ||
    effectiveRole === 'ADMINISTRATOR' ||
    currentUser.role === 'ADMINISTRATOR';

  const { data: studioSeriesList = [] } = useQuery({
    queryKey: SERIES_QUERY_KEYS.all(workspaceId || ''),
    queryFn: () => seriesService.getSeriesList(workspaceId!),
    enabled: !!workspaceId && isProducer,
  });

  const { data: rawWorkspaceMembers = [] } = useQuery({
    queryKey: ['workspace', workspaceId, 'members'],
    queryFn: () => workspaceService.getMembers(workspaceId!),
    enabled: Boolean(workspaceId && isProducer),
  });
  const workspaceMembers = Array.isArray(rawWorkspaceMembers) ? rawWorkspaceMembers : [];

  const isSeriesContext = !!seriesId;

  const { data: seriesChaptersData } = useQuery({
    queryKey: ['series', seriesId, 'chapters'],
    queryFn: () => chapterService.getChaptersBySeries(seriesId!, 1, 100),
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

  // Thành viên thường dùng cùng nguồn việc để liệt kê series có việc của mình.
  const listsOwnSeries = isLetterer || effectiveRole === 'MEMBER';
  const lettererTodos = useLettererTodos(listsOwnSeries && workspaceId ? workspaceId : '');

  const { data: allWorkspaceSeries = [] } = useQuery({
    queryKey: ['app-shell-series-list', workspaceId],
    queryFn: () => seriesService.getSeriesList(workspaceId!),
    enabled: Boolean(workspaceId && (isEditor || listsOwnSeries)),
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
    queryKey: ['chapters', seriesId],
    queryFn: () => (seriesId ? chapterService.getChaptersBySeries(seriesId, 1, 100) : null),
    enabled: Boolean((isEditor || isLetterer || isArtist) && isSeriesContext && seriesId),
  });

  const sidebarChapters: ChapterDto[] = useMemo(() => {
    if (!sidebarChaptersData) return [];
    if (Array.isArray(sidebarChaptersData)) return sidebarChaptersData;
    return (sidebarChaptersData as { items?: ChapterDto[] }).items || [];
  }, [sidebarChaptersData]);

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

  const { data: bibleDesignQueue = [] } = useQuery({
    queryKey: ['bible-design-queue', seriesId],
    queryFn: () => bibleService.getBibleDesignQueue(seriesId!),
    enabled: Boolean((isEditor || isLetterer || isArtist) && isSeriesContext && seriesId),
    staleTime: 30 * 1000,
  });
  const hasPendingBibleItems = (bibleDesignQueue ?? []).some(
    (b) => b.reviewStatus === 'ConceptSubmitted' || (b.reviewStatus as unknown) === 2,
  );
  const hasBibleItemsToDraw = (bibleDesignQueue ?? []).some(
    (b) => b.reviewStatus === 'Draft' || b.reviewStatus === 'ReworkRequired',
  );

  // Dynamic configuration based on context
  const getNavSections = () => {
    const roleNavConfig = getRoleNavConfig(t);
    if (isAdminPortal || hasAdminNavigation) {
      return roleNavConfig['ADMINISTRATOR'] || [];
    }

    if (isStudioProfile) {
      return [
        {
          section: t('navigation.sections.workspace'),
          items: [
            { icon: Briefcase, label: t('profile.workspaceBreadcrumb'), href: '/workspaces' },
            { icon: CheckSquare, label: t('navigation.menu.myWork'), href: '/my-work' },
            { icon: Bell, label: t('profile.studio.notifications'), href: '/notifications' },
          ],
        },
      ];
    }

    // Publisher (vai trò hệ thống) không có vai trò Workspace: effectiveRole mặc định là PRODUCER,
    // nên phải xét trước nhánh Producer để không hiện menu Studio.
    if (isPublisher || effectiveRole === 'PUBLISHER') {
      return [
        {
          section: t('navigation.sections.publisherOverview', 'TỔNG QUAN'),
          items: [
            {
              icon: LayoutDashboard,
              label: t('navigation.menu.publisherOverview', 'Tổng quan xuất bản'),
              href: '/publisher/desk',
            },
          ],
        },
        {
          section: t('navigation.sections.publisherPublishing', 'XUẤT BẢN'),
          items: [
            {
              icon: BookMarked,
              label: t('navigation.menu.publisherManagement', 'Quản lý xuất bản'),
              href: '/publisher/series',
              badge: { type: 'dot', color: 'bg-orange-500' },
            },
            {
              icon: BookOpen,
              label: t('navigation.menu.publicCatalog', 'Danh mục công khai'),
              href: '/catalog',
            },
          ],
        },
        {
          section: t('navigation.sections.publisherBusiness', 'KINH DOANH'),
          items: [
            {
              icon: CreditCard,
              label: t('navigation.menu.revenue', 'Doanh thu & Lượt đọc'),
              href: '/publisher/revenue',
            },
          ],
        },
      ];
    }

    if (effectiveRole === 'PRODUCER') {
      if (isSeriesContext) {
        const overviewPath = buildSeriesOverviewUrl(workspaceId!, seriesId!);
        const biblePath = buildSeriesPath(workspaceId!, seriesId!, 'bible');
        const crewPath = buildSeriesPath(workspaceId!, seriesId!, 'crew');
        const revenuePath = buildSeriesPath(workspaceId!, seriesId!, 'revenue');
        const settingsPath = buildSeriesPath(workspaceId!, seriesId!, 'settings');
        const productionBasePath = buildSeriesPath(workspaceId!, seriesId!, 'production');

        const rawChapters = Array.isArray(seriesChaptersData)
          ? seriesChaptersData
          : seriesChaptersData?.items || [];
        const producerChapters = computeProducerChaptersList(rawChapters);
        const unpublishedCount = producerChapters.filter((c) => c.phase !== 'published').length;
        const defaultChap = getDefaultChapter(producerChapters);
        const defaultHref = defaultChap
          ? buildChapterProductionUrl(workspaceId!, seriesId!, {
              chapterId: defaultChap.chapter.id,
              tab: getDefaultTabForPhase(defaultChap.phase),
            })
          : productionBasePath;

        const isProductionActive =
          location.pathname.startsWith(productionBasePath) ||
          location.pathname.startsWith(buildSeriesPath(workspaceId!, seriesId!, 'chapters')) ||
          location.pathname.startsWith(buildSeriesPath(workspaceId!, seriesId!, 'review')) ||
          location.pathname.startsWith(buildSeriesPath(workspaceId!, seriesId!, 'script/review')) ||
          location.pathname.startsWith(buildSeriesPath(workspaceId!, seriesId!, 'translate'));

        return [
          {
            section: t('navigation.producer.seriesResources', 'Tài nguyên series'),
            items: [
              {
                icon: LayoutDashboard,
                label: t('navigation.producer.seriesOverview', 'Tổng quan series'),
                href: overviewPath,
                isActive:
                  location.pathname === overviewPath ||
                  location.pathname === buildSeriesPath(workspaceId!, seriesId!, 'dashboard'),
              },
              {
                icon: BookMarked,
                label: t('navigation.producer.seriesBible', 'Series Bible'),
                href: biblePath,
                isActive: location.pathname.startsWith(biblePath),
                badge: hasPendingBible
                  ? {
                      type: 'text',
                      text: t('production.producer.bible.pendingReviewBadge', 'chờ duyệt'),
                      className:
                        'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
                    }
                  : undefined,
              },
              {
                icon: Users,
                label: t('navigation.producer.crew', 'Nhân sự'),
                href: crewPath,
                isActive: location.pathname === crewPath,
              },
              {
                icon: DollarSign,
                label: t('navigation.producer.revenue', 'Doanh thu'),
                href: revenuePath,
                isActive: location.pathname === revenuePath,
              },
              {
                icon: HardDrive,
                label: t('navigation.producer.storageAndAi', 'Lưu trữ & AI'),
                href: settingsPath,
                isActive: location.pathname === settingsPath,
              },
            ],
          },
          {
            section: t('navigation.producer.production', 'Sản xuất'),
            items: [
              {
                icon: Kanban,
                label: t('navigation.producer.chapterProduction', 'Sản xuất chương'),
                href: defaultHref,
                isActive: isProductionActive,
                badge:
                  producerChapters.length > 0
                    ? {
                        type: 'count',
                        count: unpublishedCount,
                        className: isProductionActive
                          ? 'bg-[var(--studio-accent,#f97316)] text-studio-accent-ink'
                          : 'bg-studio-hover text-studio-ink-muted dark:bg-stone-800 dark:text-stone-300',
                      }
                    : undefined,
              },
            ],
          },
        ];
      } else {
        const studioOverviewPath = buildStudioOverviewUrl(workspaceId!);
        const fallbackSeriesId =
          ('id' in (activeSeries || {}) ? (activeSeries as { id?: string })?.id : undefined) ||
          seriesId;
        const fallbackSeriesList: SeriesDto[] =
          fallbackSeriesId && activeSeries?.title
            ? [
                {
                  id: fallbackSeriesId,
                  title: activeSeries.title,
                } as SeriesDto,
              ]
            : [];
        const seriesSource = studioSeriesList.length > 0 ? studioSeriesList : fallbackSeriesList;
        const orderedSeriesIds = seriesSource.map((s) => s.id);

        const seriesItems = seriesSource.map((s) => ({
          label: s.title,
          href: buildSeriesOverviewUrl(workspaceId!, s.id),
          isActive: false,
          colorClass: getSeriesToken(s.id, orderedSeriesIds).bgClass,
          showChevron: true,
        }));

        return [
          {
            section: t('navigation.producer.studioGroup', 'Studio'),
            items: [
              {
                icon: LayoutDashboard,
                label: t('navigation.producer.overview', 'Tổng quan'),
                href: studioOverviewPath,
                isActive:
                  location.pathname === studioOverviewPath ||
                  location.pathname === `${studioOverviewPath}/` ||
                  location.pathname === `${studioOverviewPath}/overview` ||
                  location.pathname === `${studioOverviewPath}/series`,
              },
              {
                icon: Columns3,
                label: t('navigation.producer.taskBoard', 'Bảng việc'),
                href: buildStudioBoardUrl(workspaceId!),
                isActive: location.pathname === buildWorkspacePath(workspaceId!, 'board'),
              },
              {
                icon: Calendar,
                label: t('navigation.producer.schedule', 'Lịch'),
                href: buildStudioScheduleUrl(workspaceId!),
                isActive: location.pathname === buildWorkspacePath(workspaceId!, 'schedule'),
              },
              {
                icon: Users,
                label: t('navigation.producer.people', 'Nhân sự'),
                href: `/workspaces/${workspaceId}/members`,
                isActive: location.pathname === `/workspaces/${workspaceId}/members`,
                badge:
                  workspaceMembers.length > 0
                    ? {
                        type: 'count',
                        count: workspaceMembers.length,
                        className:
                          location.pathname === `/workspaces/${workspaceId}/members`
                            ? 'bg-[var(--studio-accent,#f97316)] text-studio-accent-ink'
                            : 'bg-studio-hover text-studio-ink-muted dark:bg-stone-800 dark:text-stone-300',
                      }
                    : undefined,
              },
              {
                icon: DollarSign,
                label: t('navigation.producer.revenue', 'Doanh thu'),
                href: `/workspaces/${workspaceId}/revenue`,
                isActive:
                  location.pathname === `/workspaces/${workspaceId}/revenue` ||
                  location.pathname === `/workspaces/${workspaceId}/reader-stats`,
              },
              {
                icon: Settings,
                label: t('navigation.producer.studioSettings', 'Cài đặt studio'),
                href: `/workspaces/${workspaceId}/settings`,
                isActive: location.pathname === `/workspaces/${workspaceId}/settings`,
              },
            ],
          },
          {
            section: t('navigation.producer.seriesGroup', 'Series'),
            items: seriesItems,
          },
        ];
      }
    }

    if (effectiveRole === 'EDITOR') {
      if (isSeriesContext) {
        const seriesPendingCount = seriesId ? (editorQueue.countsBySeries[seriesId] ?? 0) : 0;
        const productionHref = buildChapterProductionUrl(workspaceId!, seriesId!, {
          chapterId: defaultProductionChapter?.id,
        });

        return [
          {
            section: t('navigation.sections.seriesResources', 'TÀI NGUYÊN SERIES'),
            items: [
              {
                icon: LayoutDashboard,
                label: t('navigation.menu.seriesOverview', 'Tổng quan series'),
                href: `/workspaces/${workspaceId}/series/${seriesId}/overview`,
              },
              {
                icon: BookMarked,
                label: t('navigation.menu.bible', 'Series Bible'),
                href: `/workspaces/${workspaceId}/series/${seriesId}/bible`,
                badge: hasPendingBibleItems
                  ? {
                      type: 'text',
                      text: t('navigation.badges.pendingReview', 'chờ duyệt'),
                      color: 'bg-amber-100 text-amber-800',
                    }
                  : undefined,
              },
              {
                icon: Users,
                label: t('navigation.menu.seriesCrew', 'Nhân sự'),
                href: `/workspaces/${workspaceId}/series/${seriesId}/crew`,
              },
            ],
          },
          {
            section: t('navigation.sections.production', 'SẢN XUẤT'),
            items: [
              {
                icon: Kanban,
                label: t('navigation.menu.chapterProduction', 'Sản xuất chương'),
                href: productionHref,
                isActive:
                  location.pathname.includes('/production') ||
                  location.pathname.includes('/chapters/') ||
                  location.pathname.includes('/review/') ||
                  location.pathname.includes('/script/review'),
                badge:
                  seriesPendingCount > 0
                    ? {
                        type: 'count',
                        count: seriesPendingCount,
                        color: 'bg-rose-500 text-white',
                      }
                    : undefined,
              },
              {
                icon: Columns3,
                label: t('navigation.menu.taskBoard', 'Bảng việc'),
                href: buildSeriesWorkBoardUrl(workspaceId!, seriesId!),
                isActive: location.pathname === buildSeriesPath(workspaceId!, seriesId!, 'work'),
              },
            ],
          },
        ];
      } else {
        const studioItems = [
          {
            icon: LayoutDashboard,
            label: t('navigation.menu.overview', 'Tổng quan'),
            href: buildWorkspacePath(workspaceId!),
            isActive: isStudioHome,
          },
          {
            icon: ShieldCheck,
            label: t('navigation.menu.reviewQueue', 'Cần duyệt'),
            href: buildEditorReviewQueueUrl(workspaceId!),
            badge:
              editorQueue.queue.length > 0
                ? {
                    type: 'count',
                    count: editorQueue.queue.length,
                    color: 'bg-rose-500 text-white',
                  }
                : undefined,
          },
          {
            icon: Columns3,
            label: t('navigation.menu.taskBoard', 'Bảng việc'),
            href: buildStudioBoardUrl(workspaceId!),
          },
          {
            icon: Calendar,
            label: t('navigation.menu.schedule', 'Lịch'),
            href: buildStudioScheduleUrl(workspaceId!),
          },
        ];

        const seriesItems = editorAssignedSeries.map((s) => {
          const count = editorQueue.countsBySeries[s.id] ?? 0;
          return {
            icon: () => (
              <span
                className={`w-2 h-2 rounded-[2px] shrink-0 ${getAvatarColor(s.id)}`}
                aria-hidden='true'
              />
            ),
            label: s.title,
            href: `/workspaces/${workspaceId}/series/${s.id}/overview`,
            badge: count > 0 ? { type: 'count', count } : '›',
          };
        });

        return [
          {
            section: t('navigation.sections.studio', 'STUDIO'),
            items: studioItems,
          },
          {
            section: t('navigation.sections.series', 'SERIES'),
            items: seriesItems,
          },
        ];
      }
    }

    const contributorNav = workspaceId
      ? contributorWorkNav(workspaceId, seriesId, t, {
          writer: effectiveRole === 'WRITER',
          viewingFeedback:
            effectiveRole === 'WRITER' &&
            location.pathname.endsWith('/my-work') &&
            searchParams.get('view') === 'feedback',
          pathname: location.pathname,
        })
      : null;
    // Một khung chung cho mọi vai sáng tác: "Của tôi" (Việc của tôi · Bảng việc · Lịch) bám theo
    // studio hoặc series đang xem, rồi tới phần series. Đổi ngữ cảnh chỉ đổi đích, không đổi mục.
    const myGroup = contributorNav ? [contributorNav] : [];

    if (
      isSeriesContext &&
      (effectiveRole === 'WRITER' || effectiveRole === 'ARTIST' || effectiveRole === 'LETTERER')
    ) {
      return [
        ...myGroup,
        ...contributorSeriesNav(effectiveRole, workspaceId!, seriesId!, t, {
          pathname: location.pathname,
          ...(isArtist ? { bibleNeedsDrawing: hasBibleItemsToDraw } : {}),
          ...(effectiveRole === 'LETTERER'
            ? {
                pendingCount: lettererTodos.seriesTodoCounts[seriesId!] ?? 0,
                biblePending: hasPendingBibleItems,
              }
            : {}),
        }),
      ];
    }

    if (effectiveRole === 'WRITER' || effectiveRole === 'ARTIST') {
      return [
        ...myGroup,
        {
          section: t('navigation.letterer.seriesGroup', 'SERIES'),
          items: [
            {
              icon: LayoutDashboard,
              label: t('navigation.menu.seriesList'),
              href: seriesListHref,
              isActive: isStudioHome,
            },
          ],
        },
      ];
    }

    if (effectiveRole === 'LETTERER' || effectiveRole === 'MEMBER') {
      // Series có việc của mình, kèm số việc còn chờ; vào series là tới màn sản xuất chương.
      const seriesItems: SidebarNavItem[] = allWorkspaceSeries
        .filter((s) => lettererTodos.seriesIdsWithWork.has(s.id))
        .map((s) => {
          const count = lettererTodos.seriesTodoCounts[s.id] ?? 0;
          return {
            icon: () => (
              <span
                className={`w-2 h-2 rounded-[2px] shrink-0 ${getAvatarColor(s.id)}`}
                aria-hidden='true'
              />
            ),
            label: s.title,
            href: `/workspaces/${workspaceId}/series/${s.id}/production`,
            badge: count > 0 ? { type: 'count', count } : '›',
          };
        });
      const seriesSection =
        seriesItems.length > 0
          ? [{ section: t('navigation.letterer.seriesGroup', 'SERIES'), items: seriesItems }]
          : [];

      if (effectiveRole === 'MEMBER') return [...myGroup, ...seriesSection];

      // Letterer có trang tổng quan riêng ở cấp studio thay cho trang "Việc của tôi" chung.
      const lettererMyGroup = myGroup.map((section) => ({
        ...section,
        items: section.items.map((item, index) =>
          index === 0
            ? {
                ...item,
                href: `/workspaces/${workspaceId}/overview`,
                badge:
                  lettererTodos.todos.length > 0
                    ? {
                        type: 'count',
                        count: lettererTodos.todos.length,
                        color: 'bg-rose-500 text-white',
                      }
                    : undefined,
              }
            : item,
        ),
      }));
      return [...lettererMyGroup, ...seriesSection];
    }

    const base = roleNavConfig[effectiveRole] || [];
    return base;
  };

  const rawSections = getNavSections();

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
      () => void fetchUnread(),
      (connected) => {
        if (isMounted) setIsNotifHubConnected(connected);
      },
    );
    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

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

  // Sidebar thu gọn / mở rộng được lưu trạng thái trong localStorage, cố định trên mọi màn hình
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('pf.sidebar.collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const handleToggleSidebar = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('pf.sidebar.collapsed', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const [sidebarTheme, handleChangeSidebarTheme] = useSidebarTheme();
  const [sidebarArtwork, setSidebarArtwork] = useState(readStudioSidebarArtwork);
  const [artworkPickerOpen, setArtworkPickerOpen] = useState(false);
  const sidebarArtworkUrl = STUDIO_SIDEBAR_ARTWORK.find(({ id }) => id === sidebarArtwork)?.src;
  const openArtworkPicker = isStudioProfile ? () => setArtworkPickerOpen(true) : undefined;

  const navSections = rawSections.map((sec) => ({
    ...sec,
    items: sec.items.map((item) => ({ ...item })),
  }));

  const handleNavClick = (e: React.MouseEvent, href: string) => {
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
      !href.startsWith('/catalog') &&
      !href.startsWith('/admin') &&
      !href.startsWith('/publisher') &&
      !href.startsWith('/notifications') &&
      !href.startsWith('/profile')
    ) {
      const cleanHref = href.startsWith('/') ? href.slice(1) : href;
      target = `/workspaces/${workspaceId}/series/${seriesId}/${cleanHref}`;
    }
    // No view transition here: React commits the route later than the snapshot callback, so the
    // whole screen (sidebar included) froze and cross-faded into the old frame before the page popped.
    navigate(target.startsWith('/') ? target : `/${target}`);
  };

  // Set isActive based on location pathname & tab query (ưu tiên item đã tính sẵn isActive kiểu boolean)
  const explicitActiveItem = navSections
    .flatMap((section) => section.items)
    .find((item: any) => item.isActive === true);
  let bestMatch: any = explicitActiveItem ?? null;
  let bestScore = -1;
  const currentTab = searchParams.get('tab');

  if (!bestMatch) {
    navSections.forEach((section) => {
      section.items.forEach((item: any) => {
        if (typeof item.isActive === 'boolean') return;
        const [itemPath, itemQuery] = String(item.href).split('?');
        const itemSearchParams = new URLSearchParams(itemQuery || '');
        const itemTab = itemSearchParams.get('tab');

        // Kiểm tra khớp pathname
        const isPathMatch =
          location.pathname === itemPath ||
          (itemPath !== '/' && location.pathname.startsWith(`${itemPath}/`));

        if (!isPathMatch) return;

        // Kiểm tra khớp tab: nếu item có tab thì tab hiện tại phải khớp; nếu URL có tab=crew thì item không được là item không tab
        if (itemTab && itemTab !== currentTab) return;
        if (!itemTab && currentTab === 'crew') return;

        // Điểm ưu tiên: khớp tab cụ thể > khớp path dài hơn
        const score = itemPath.length + (itemTab === currentTab && itemTab ? 1000 : 0);
        if (score > bestScore) {
          bestMatch = item;
          bestScore = score;
        }
      });
    });
  }

  navSections.forEach((section) => {
    section.items.forEach((item: any) => {
      item.isActive = item === bestMatch;
    });
  });

  const renderBadge = (badge: any) => {
    if (!badge) return null;
    if (React.isValidElement(badge)) return badge;
    if (typeof badge === 'number' || typeof badge === 'string') {
      if (badge === '›') {
        return <span className='pf-sb-muted text-xs select-none'>›</span>;
      }
      return (
        <span className='px-1.5 py-0.5 rounded-full bg-studio-hover text-studio-ink-muted font-bold text-xs shrink-0'>
          {badge}
        </span>
      );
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
        <span className={`w-1.5 h-1.5 rounded-full ${badge.color || 'bg-orange-600'} shrink-0`} />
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
    if (isStudioProfile) return null;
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

  return (
    <div
      className={`h-screen w-full flex overflow-hidden text-studio-ink bg-studio-paper-warm${useProfileChrome ? ' profile-shell' : ''}${isStudioProfile ? ' member-profile-shell' : profileAppearance ? ' admin-profile-shell' : ''}`}
    >
      {/* --- MOBILE DRAWER (< md) --- */}
      {showSidebar && (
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
            isProducer={isProducer}
            navSections={navSections}
            handleNavClick={handleNavClick}
            onNavigate={onNavigate}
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
            onSelectSeries={onSelectSeries}
            isRailExpanded={true}
            isMobileDrawer={true}
            profileAppearance={profileAppearance}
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
          isProducer={isProducer}
          navSections={navSections}
          handleNavClick={handleNavClick}
          onNavigate={onNavigate}
          renderBadge={renderBadge}
          onLogout={onLogout}
          onSelectSeries={onSelectSeries}
          isCollapsed={isSidebarCollapsed}
          onToggleSidebar={handleToggleSidebar}
          isMobileDrawer={false}
          profileAppearance={profileAppearance}
          theme={sidebarTheme}
          onChangeTheme={handleChangeSidebarTheme}
          artworkUrl={sidebarArtworkUrl}
          onOpenArtworkPicker={openArtworkPicker}
        />
      )}

      {/* --- RIGHT WRAPPER --- */}
      <div className='flex-1 flex flex-col min-w-0 h-full bg-studio-paper-warm relative overflow-hidden'>
        <header
          className={`h-16 bg-studio-paper-pure border-b border-studio-line-soft flex items-center justify-between gap-3 px-4 md:px-6 shrink-0 z-20 shadow-xs ${
            isStudioHome ? 'shadow-[inset_0_2px_0_var(--studio-accent)]' : ''
          }`}
        >
          <div className='flex items-center gap-2 min-w-0'>
            {isStudioHome && !isProducer && (
              <div className='flex items-center shrink-0'>
                <button
                  type='button'
                  onClick={() => navigate('/workspaces')}
                  className='focus-ring flex items-center gap-2 rounded-lg cursor-pointer'
                >
                  <BrandMark size={26} className='shrink-0' />
                  <span className='font-serif text-lg font-medium tracking-tight text-studio-ink'>
                    {t('workspace.studioHub.brand')}
                  </span>
                </button>
                <div className='h-5 w-px bg-studio-track mx-2.5' aria-hidden='true' />
              </div>
            )}
            {showSidebar && (
              <button
                type='button'
                onClick={() => setIsMobileDrawerOpen(true)}
                aria-label={t('navigation.header.openMenu', 'Mở menu điều hướng')}
                aria-expanded={isMobileDrawerOpen}
                className='md:hidden p-2 -ml-2 mr-1 rounded-full text-studio-ink-subtle hover:text-studio-ink hover:bg-studio-accent-soft transition-colors cursor-pointer shrink-0'
                data-testid='appshell-hamburger-btn'
              >
                <Menu className='w-5 h-5' />
              </button>
            )}
            {profileAppearance ? (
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
            ) : isPublisherProfile ? (
              <nav className='profile-breadcrumb' aria-label={t('profile.accountBreadcrumb')}>
                <span>{t('navigation.roles.publisher')}</span>
                <ChevronRight size={14} aria-hidden='true' />
                <span aria-current='page'>{t('profile.accountBreadcrumb')}</span>
              </nav>
            ) : isAdminPortal ? (
              <div className='flex items-center gap-3' data-testid='admin-portal-header'>
                <BrandMark size={28} className='shrink-0' />
                <div className='flex items-center gap-2'>
                  <span className='text-studio-ink font-serif font-bold text-sm'>
                    {t('navigation.header.adminPortal')}
                  </span>
                  <span className='px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-200 text-xs font-mono font-bold'>
                    ADMIN PORTAL
                  </span>
                </div>
              </div>
            ) : isPublisher ? (
              <div className='flex items-center gap-3'>
                <BrandMark size={28} className='shrink-0' />
                <div className='flex items-center gap-2'>
                  <span className='text-studio-ink font-serif font-bold text-sm'>
                    {t('navigation.header.publisherPortal')}
                  </span>
                  <span className='px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-200 text-xs font-mono font-bold'>
                    PUBLISHER PORTAL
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
            ) : effectiveRole === 'LETTERER' ? (
              <LettererBreadcrumb
                workspaceId={workspaceId}
                activeWorkspace={activeWorkspace}
                activeSeries={effectiveActiveSeries}
                seriesId={seriesId}
                chapterId={chapterId}
                chapterNumberLabel={chapterNumberLabel}
                location={location}
                isStudioHome={isStudioHome}
                onSelectStudio={(ws) => {
                  navigate(`/workspaces/${ws.id}/overview`);
                }}
                onCreateNewStudio={() => navigate('/workspaces?create=true')}
                onNavigateSeries={() =>
                  navigate(`/workspaces/${workspaceId}/series/${seriesId}/production`)
                }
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
                  onSelectStudio={(ws) => {
                    navigate(buildStudioOverviewUrl(ws.id));
                  }}
                  onCreateNewStudio={() => navigate('/workspaces?create=true')}
                />
                {isProducer
                  ? (() => {
                      const search = new URLSearchParams(location.search);
                      const urlChapterId = search.get('chapter') || chapterId;
                      const urlTab = search.get('tab');
                      const rawChapters = Array.isArray(seriesChaptersData)
                        ? seriesChaptersData
                        : seriesChaptersData?.items || [];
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
                        <span
                          className='mx-1.5 text-studio-ink-faint font-bold select-none shrink-0'
                          aria-hidden='true'
                        >
                          ›
                        </span>
                        {item.href ? (
                          <button
                            type='button'
                            onClick={() => navigate(item.href!)}
                            className='text-studio-ink-subtle hover:text-studio-ink hover:bg-studio-hover px-2 py-1 rounded-md transition-colors font-medium truncate max-w-[200px] cursor-pointer'
                          >
                            {item.label}
                          </button>
                        ) : item.current ? (
                          <span className='font-bold text-studio-ink px-2 py-1 truncate max-w-[200px]'>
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
                        <span className='mx-1.5 text-studio-ink-faint font-bold select-none shrink-0'>
                          /
                        </span>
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
                          <BookOpen className='w-4 h-4 text-orange-600 shrink-0' />
                          <span className='truncate'>{activeSeries?.title || 'Active Series'}</span>
                        </button>
                        {chapterNumberLabel && (
                          <>
                            <span className='mx-1.5 text-studio-ink-faint font-bold select-none shrink-0'>
                              /
                            </span>
                            <div
                              className='flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-orange-700 truncate bg-studio-accent-soft rounded border border-orange-200/80 shrink-0 cursor-pointer'
                              data-testid='header-chapter-breadcrumb'
                              title={`${t('navigation.header.currentChapter', 'Chương đang mở')}: ${chapterId}`}
                            >
                              <FileText className='w-3.5 h-3.5 text-orange-600' />
                              <span className='truncate'>{`Chapter ${chapterNumberLabel}`}</span>
                            </div>
                          </>
                        )}
                      </>
                    )}
              </nav>
            )}
          </div>

          <div
            className={`flex items-center gap-2.5 md:gap-3 shrink-0${useProfileChrome ? ' profile-header-actions' : ''}`}
          >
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
            {/* Chuyển đổi ngôn ngữ VI / EN */}
            <LanguageSwitcher />

            {/* Chuông thông báo thật (UC-14): số chưa đọc và danh sách lấy từ Backend */}
            <NotificationBell
              workspaceId={workspaceId}
              seriesId={seriesId}
              workspaceRole={effectiveRole}
            />

            {/* User Profile Dropdown Menu */}
            <div className='relative'>
              <button
                type='button'
                data-testid='header-user-menu-btn'
                onClick={() => setUserMenuOpen(!userMenuOpen)}
                className='flex items-center gap-2 pl-3 border-l border-studio-line-soft p-1 rounded-lg hover:bg-studio-paper-warm transition-colors cursor-pointer'
              >
                <div className='w-8 h-8 rounded-full overflow-hidden bg-stone-900 text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-2xs'>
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
                  <div className='fixed inset-0 z-40' onClick={() => setUserMenuOpen(false)} />
                  <div className='app-shell-user-menu absolute right-0 mt-2 w-56 bg-studio-paper-pure border border-studio-line-soft rounded-xl shadow-xl z-50 p-1.5 text-xs animate-in fade-in-50 zoom-in-95'>
                    <div className='px-3 py-2 border-b border-studio-line-soft mb-1'>
                      <p className='font-semibold text-studio-ink'>{currentUser.name}</p>
                      {headerRoleDisplay && (
                        <p className='text-xs text-studio-ink-subtle'>{headerRoleDisplay}</p>
                      )}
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
                      <Shield className='w-3.5 h-3.5 text-orange-600' />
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
                        <LayoutDashboard className='w-3.5 h-3.5 text-orange-600' />
                        <span>{t('navigation.menu.systemDashboard')}</span>
                      </button>
                    ) : isPublisher ? (
                      <button
                        type='button'
                        data-testid='user-menu-publisher-desk'
                        onClick={() => {
                          setUserMenuOpen(false);
                          navigate('/publisher/desk');
                        }}
                        className='w-full text-left flex items-center gap-2 text-xs text-studio-ink-muted hover:text-studio-ink hover:bg-studio-accent-soft px-3 py-2 rounded-lg transition-colors cursor-pointer'
                      >
                        <Send className='w-3.5 h-3.5 text-orange-600' />
                        <span>{t('navigation.menu.publisherDesk')}</span>
                      </button>
                    ) : (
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
                        <Briefcase className='w-3.5 h-3.5 text-orange-600' />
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
                      className='w-full text-left flex items-center gap-2 text-xs text-red-600 hover:bg-red-50 px-3 py-2 rounded-lg transition-colors cursor-pointer'
                    >
                      <LogOut className='w-3.5 h-3.5 text-red-500' />
                      <span>{t('navigation.menu.logout')}</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className='flex-1 overflow-y-auto custom-scrollbar flex flex-col relative min-h-0 bg-studio-paper-warm'>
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
