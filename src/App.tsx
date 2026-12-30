import React, { lazy, Suspense, useState, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ViewMode,
  MangaProject,
  KanbanCard,
  KanbanStageKey,
  BibleEntity,
  StudioMember,
  SystemRole,
  WorkspaceRole,
  WorkspaceDto,
  clearCachedWorkspaceState,
  getStoredCurrentUserId,
  readCachedWorkspace,
  writeCachedWorkspace,
  normalizeSystemRole,
  normalizeWorkspaceRole,
  getRoleFromToken,
  ProvenanceLogItem,
  AssistantRosterItem,
} from './types';
import { BrowserRouter, useNavigate, useLocation } from 'react-router-dom';
import { UiKitScope } from './app/UiKitScope';
import { buildSeriesPath } from './app/routePaths';
import {
  readLastContext,
  rememberLastContext,
  resolveLastContextPath,
  resolveMemberLanding,
} from './app/memberLanding';
import { AppRoutes, SignedOutByUserContext } from './app/routes';
import { ROLE_MANIFEST } from './roles/roles';
import { useToast, ToastProvider } from '@/shared/context/ToastContext';
import { ConfirmProvider } from '@/shared/context/ConfirmContext';
import { authService } from './services/auth.service';
import { disconnectRealtimeHubs } from './services/disconnectRealtimeHubs';
import { useReaderAccount } from './app/readerAccount';
import { useStartWriting } from './app/useStartWriting';
import { userService } from './services/user.service';
import { refreshAccessToken } from './api/axiosClient';
import { startSessionKeepAlive } from './api/sessionKeepAlive';
import { isForbiddenError, seriesService, type SeriesDetailDto } from './services/series.service';
import { seriesRolesOf } from './services/seriesWork.service';
import { SERIES_QUERY_KEYS } from './hooks/queries/useSeries';
import { workspaceService } from './services/workspace.service';
import { ErrorBoundary } from '@/shared/components/ErrorBoundary';
import { auth, onAuthStateChanged } from '@/config/firebase';
import { User } from 'firebase/auth';
import { useTranslation } from '@/lib/i18n';
import { useColorMode } from '@/app/useColorMode';

// Modal toàn cục (command palette, nhật ký, 2FA có mã QR, đổi mật khẩu) tải theo nhu cầu: người đọc truyện
// hầu như không mở chúng nên không phải tải sẵn cùng bundle chính.
const GlobalModals = lazy(() =>
  import('./app/GlobalModals').then((m) => ({ default: m.GlobalModals })),
);
const TwoFactorSetupModal = lazy(() =>
  import('@/shared/features/account/TwoFactorSetupModal').then((m) => ({
    default: m.TwoFactorSetupModal,
  })),
);
const ChangePasswordModal = lazy(() =>
  import('@/shared/features/account/ChangePasswordModal').then((m) => ({
    default: m.ChangePasswordModal,
  })),
);

/** True kể từ lần đầu `open` bật: modal chỉ được tải khi cần, rồi giữ nguyên để còn hiệu ứng đóng. */
function useMountedOnceOpen(open: boolean): boolean {
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  return mounted || open;
}

const IS_DEV_MODE = import.meta.env.VITE_DEV_MODE === 'true';

function AppContent() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  // ---> STATE QUẢN LÝ ĐĂNG NHẬP VÀ ĐIỀU HƯỚNG BÊN NGOÀI <---
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return !!localStorage.getItem('user') || !!localStorage.getItem('token');
  });
  const [authMode, setAuthMode] = useState<'landing' | 'login' | 'register'>('landing');
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);

  // Giữ phiên khi người dùng còn thao tác.
  useEffect(() => {
    if (!isAuthenticated) return;
    return startSessionKeepAlive();
  }, [isAuthenticated]);

  // Navigation & Data State
  const [viewScope, setViewScope] = useState<'hub' | 'project'>('hub');
  const [currentView, setCurrentView] = useState<ViewMode | string>('workspaces');
  const [currentRole, setCurrentRole] = useState<SystemRole>('USER');
  const [sessionRoleResolved, setSessionRoleResolved] = useState(false);
  // LỖI 1: Không tin currentUserRole lưu trong localStorage khi khởi tạo; luôn nạp lại từ API khi vào /workspaces/:id/...
  const [currentWorkspaceRole, setCurrentWorkspaceRole] = useState<WorkspaceRole | null>(null);
  const verifiedWorkspaceKeyRef = useRef<string | null>(null);
  const checkedWorkspaceKeyRef = useRef<string | null>(null);
  // Vai trong studio/series của URL hiện tại đã được kiểm tra với Backend (kể cả khi lỗi);
  // route chuyển hướng theo vai chờ tín hiệu này để không chọn đích theo vai cũ trong localStorage.
  const [checkedWorkspaceKey, setCheckedWorkspaceKey] = useState<string | null>(null);
  const [checkedSeries, setCheckedSeries] = useState<{
    id: string;
    role: WorkspaceRole | null;
    unavailable?: boolean;
  } | null>(null);
  const seriesRoleAppliedForRef = useRef<string | null>(null);
  const setCheckedWorkspace = (key: string | null) => {
    checkedWorkspaceKeyRef.current = key;
    setCheckedWorkspaceKey(key);
  };
  const markWorkspaceVerified = (key: string | null) => {
    verifiedWorkspaceKeyRef.current = key;
    setCheckedWorkspace(key);
  };

  const [activeProjectRoles, setActiveProjectRoles] = useState<string[]>([]);
  const [currentUserInfo, setCurrentUserInfo] = useState<{
    id?: string;
    name: string;
    email: string;
    role: SystemRole;
    canCreateStudio?: boolean;
    isTwoFactorEnabled?: boolean;
    twoFactorRecoveryCodesLeft?: number;
    avatarUrl?: string | null;
  } | null>(null);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const readerAccount = useReaderAccount(isAuthenticated, currentRole, currentUserInfo?.id);

  useEffect(() => {
    const handleProfileUpdate = (event: Event) => {
      const customEvt = event as CustomEvent<{ avatarUrl?: string; name?: string }>;
      if (customEvt.detail) {
        setCurrentUserInfo((prev) =>
          prev
            ? {
                ...prev,
                ...(customEvt.detail.avatarUrl !== undefined && {
                  avatarUrl: customEvt.detail.avatarUrl,
                }),
                ...(customEvt.detail.name !== undefined && { name: customEvt.detail.name }),
              }
            : prev,
        );
      }
    };
    window.addEventListener('user-profile-updated', handleProfileUpdate);
    return () => {
      window.removeEventListener('user-profile-updated', handleProfileUpdate);
    };
  }, []);
  const [isChangePasswordModalOpen, setIsChangePasswordModalOpen] = useState(false);

  const navigateRoleDefaultView = (role: SystemRole) => {
    if (role === 'ADMINISTRATOR') {
      setCurrentRole('ADMINISTRATOR');
      setActiveProjectRoles(['ADMINISTRATOR']);
      setCurrentWorkspaceRole(null);
      setViewScope('project');
      setCurrentView('admin-dash');
      navigate(ROLE_MANIFEST.ADMINISTRATOR.defaultRoute);
    } else {
      setCurrentRole('USER');
      setCurrentWorkspaceRole(null);
      setActiveProjectRoles([]);
      setViewScope('hub');
      setCurrentView('workspaces');
      navigate('/workspaces');
    }
  };

  useEffect(() => {
    // Xóa sạch session/token khi chạy lại project (mỗi lần reload tab / restart app mới) trừ khi người dùng tích "Ghi nhớ thiết bị"
    const sessionKey = 'pf_app_session_started';
    const rememberDevice = localStorage.getItem('pf_remember_device');
    if (!sessionStorage.getItem(sessionKey)) {
      sessionStorage.setItem(sessionKey, 'true');
      if (!rememberDevice || rememberDevice === 'false') {
        auth.signOut().catch(() => {});
        localStorage.removeItem('token');
        localStorage.removeItem('userRole');
        localStorage.removeItem('user');
        localStorage.removeItem('demoRole');
        localStorage.removeItem('isDemoMode');
        clearCachedWorkspaceState();
      }
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        setIsAuthenticated(true);
        try {
          const idToken = await user.getIdToken();
          const res = await authService.externalLogin(idToken);
          if (res?.user?.role) {
            clearCachedWorkspaceState();
            markWorkspaceVerified(null);
            setActiveWorkspace(null);
            setCurrentWorkspaceRole(null);
            const role = normalizeSystemRole(res.user.role);
            setCurrentRole(role);
            setSessionRoleResolved(true);
            localStorage.setItem('userRole', role);
            setActiveProjectRoles(role === 'ADMINISTRATOR' ? ['ADMINISTRATOR'] : []);
            setCurrentUserInfo({
              id: res.user.id,
              name: res.user.fullName || user.displayName || user.email?.split('@')[0] || 'User',
              email: res.user.email || user.email || '',
              role,
              isTwoFactorEnabled: !!res.user.twoFactorEnabled,
              avatarUrl: res.user.avatarUrl || (res.user as any).avatar || user.photoURL || null,
            });
            localStorage.setItem('user', JSON.stringify(res.user));
            navigateRoleDefaultView(role);
          }
        } catch (err) {
          console.warn('Không thể đồng bộ token backend từ Firebase session:', err);
        }
      } else {
        // Không có phiên Firebase (vd. đăng nhập email/mật khẩu qua backend):
        // Trạng thái được kiểm tra và đồng bộ chính xác qua authService.getMe() ở effect mount.
      }
    });
    return () => unsubscribe();
    // Chỉ đăng ký listener Firebase một lần khi mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const navigateToWorkspaceRoleView = (role: WorkspaceRole) => {
    const target = ROLE_MANIFEST[role]?.defaultRoute || 'dashboard';
    setCurrentView(target as ViewMode);
  };

  const location = useLocation();

  // Cờ chỉ sống tới khi đã về trang chủ; sau đó khách mở trang riêng tư lại được mời đăng nhập như thường.
  const [signedOutByUser, setSignedOutByUser] = useState(false);
  useEffect(() => {
    if (signedOutByUser && location.pathname === '/') setSignedOutByUser(false);
  }, [signedOutByUser, location.pathname]);
  // Spec D10: trong một Series, vai trò hiệu lực là vai trò Series (Studio chỉ có Producer / Thành viên)
  const seriesIdInPath = location.pathname.match(/\/workspaces\/[^/]+\/series\/([^/]+)/)?.[1];
  const seriesIdInPathRef = useRef(seriesIdInPath);
  seriesIdInPathRef.current = seriesIdInPath;
  const workspaceIdInPath = location.pathname.match(/\/workspaces\/([^/]+)/)?.[1];
  const isRoleResolved =
    currentRole === 'ADMINISTRATOR' ||
    !workspaceIdInPath ||
    workspaceIdInPath === 'resources' ||
    (!!checkedWorkspaceKey?.endsWith(`:${workspaceIdInPath}`) &&
      (!seriesIdInPath || checkedSeries?.id === seriesIdInPath));

  useEffect(() => {
    rememberLastContext(currentUserInfo?.id ?? getStoredCurrentUserId(), location.pathname);
  }, [location.pathname, currentUserInfo?.id]);

  useEffect(() => {
    if (location.pathname === '/workspaces' || location.pathname === '/') {
      setCurrentWorkspaceRole(null);
    }
  }, [location.pathname]);

  const [activeWorkspace, setActiveWorkspace] = useState<WorkspaceDto | null>(() =>
    readCachedWorkspace(),
  );
  const activeWorkspaceRef = useRef(activeWorkspace);
  activeWorkspaceRef.current = activeWorkspace;

  useEffect(() => {
    const handleWorkspaceUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<WorkspaceDto>;
      if (customEvent.detail && activeWorkspace?.id === customEvent.detail.id) {
        const uid = currentUserInfo?.id ?? getStoredCurrentUserId();
        const updated = { ...activeWorkspace, ...customEvent.detail };
        writeCachedWorkspace(updated, uid);
        setActiveWorkspace(updated);
      }
    };
    window.addEventListener('workspace-updated', handleWorkspaceUpdated);
    return () => {
      window.removeEventListener('workspace-updated', handleWorkspaceUpdated);
    };
  }, [activeWorkspace, currentUserInfo?.id]);

  const handleSelectWorkspace = async (ws: WorkspaceDto) => {
    const uid = currentUserInfo?.id ?? getStoredCurrentUserId();
    // Admin chỉ dùng cổng /admin: không nhận vai Producer giả để vào màn studio.
    if (currentRole === 'ADMINISTRATOR') {
      navigate('/admin');
      return;
    }
    // Thành viên thường không có vai studio (null); vai Series được nạp khi vào series.
    const wsRole = normalizeWorkspaceRole(ws.currentUserRole) || (ws.isOwner ? 'PRODUCER' : null);
    const tagged = writeCachedWorkspace({ ...ws, currentUserRole: wsRole }, uid);
    setActiveWorkspace(tagged);
    setCurrentWorkspaceRole(wsRole);
    try {
      if (wsRole) localStorage.setItem('workspaceRole', wsRole);
      else localStorage.removeItem('workspaceRole');
    } catch {
      // ignore
    }
    setActiveProjectRoles(wsRole ? [wsRole] : []);
    markWorkspaceVerified(`${uid || 'anon'}:${ws.id}`);
    setViewScope('project');

    let firstSeriesId: string | null = null;
    // Clear stale project before loading new workspace's series
    setActiveProject(null as any);
    // Tải danh sách Series thật từ Backend API PostgreSQL cho Workspace này
    try {
      const realSeriesList = await seriesService.getSeriesList(ws.id);
      if (realSeriesList && realSeriesList.length > 0) {
        const firstSeries = realSeriesList[0];
        firstSeriesId = firstSeries.id;
        const adaptedProject: MangaProject = {
          id: firstSeries.id,
          title: firstSeries.title,
          subtitle: firstSeries.synopsis || 'Studio Series',
          arc: firstSeries.genre || 'Action / Manga',
          chapter: firstSeries.chaptersCount || 1,
          format: firstSeries.format || 'B5 Tankōbon Master (600 DPI)',
          status: 'In Production',
          progressPercent: 50,
          completedPages: 16,
          totalPages: 32,
          dueDate: 'Dec 2026',
          daysLeft: 30,
          genres: [firstSeries.genre || 'Manga'],
          coverStyle: 'halftone-cyber',
          coverText: firstSeries.title,
          tagline: firstSeries.synopsis || 'Studio Production',
          lastUpdated: new Date(firstSeries.createdAt).toLocaleDateString(),
        };
        setActiveProject(adaptedProject);
      }
    } catch (err) {
      console.warn('Không thể nạp Series thật cho Workspace:', err);
    }

    // Strict UI flow: Workspaces list (/workspaces) -> Select a Workspace -> Series Selection Screen (/workspaces/{id}/series)
    if (wsRole) navigateToWorkspaceRoleView(wsRole);
    navigate(`/workspaces/${ws.id}/series`);
  };

  // Khôi phục phiên qua GET /Auth/me. Cache chỉ cung cấp thông tin hiển thị trong lúc chờ.
  useEffect(() => {
    const token = localStorage.getItem('token');
    // Tuyệt đối không tin localStorage.userRole trước khi Backend xác nhận qua /Auth/me;
    // nếu JWT hiện tại ghi rõ vai trò thường (USER), sửa lại userRole ngay lập tức.
    const roleFromToken = getRoleFromToken(token);
    if (roleFromToken && roleFromToken !== 'ADMINISTRATOR') {
      localStorage.setItem('userRole', roleFromToken);
    }

    // Nạp thông tin user từ localStorage để hiển thị nhanh (optimistic UI, không nâng quyền từ cache)
    const savedUser = localStorage.getItem('user');
    if (savedUser) {
      try {
        const u = JSON.parse(savedUser);
        setCurrentUserInfo({
          id: u.id,
          name: u.fullName || u.username || u.email?.split('@')[0] || 'User',
          email: u.email || '',
          role: 'USER',
          canCreateStudio: !!u.canCreateStudio,
          // 'isTwoFactorEnabled' do FE ghi (getMe + modal bật/tắt) nên mới nhất; 'twoFactorEnabled' là bản BE
          isTwoFactorEnabled: !!(u.isTwoFactorEnabled ?? u.twoFactorEnabled),
          avatarUrl: u.avatarUrl || u.avatar || null,
        });
      } catch {
        // bỏ qua lỗi parse
      }
    }

    // Gọi GET /Auth/me để xác thực phiên với Backend qua cookie HttpOnly pf_access
    let isMounted = true;
    authService
      .getMe()
      .then(async (me) => {
        if (!isMounted) return;
        setIsAuthenticated(true);
        const role = normalizeSystemRole(me.role);
        setCurrentRole(role);
        setSessionRoleResolved(true);
        localStorage.setItem('userRole', role);
        localStorage.setItem('pf_has_session', 'true');

        let avatar = me.avatarUrl || me.avatar || null;
        if (!avatar) {
          try {
            const profile = await userService.getMyProfile();
            if (profile?.avatar) {
              avatar = profile.avatar;
            }
          } catch {
            // bỏ qua lỗi nếu không gọi được /Users/me
          }
        }
        if (!isMounted) return;

        setCurrentUserInfo({
          id: me.id,
          name: me.fullName || me.email?.split('@')[0] || 'User',
          email: me.email,
          role,
          canCreateStudio: !!me.canCreateStudio,
          // Trạng thái 2FA thật từ BE (trước đây không có → modal 2FA tưởng chưa bật sau khi tải lại trang)
          isTwoFactorEnabled: !!me.twoFactorEnabled,
          twoFactorRecoveryCodesLeft: me.twoFactorRecoveryCodesLeft,
          avatarUrl: avatar,
        });
        const isTwoFactorEnabled = !!me.twoFactorEnabled;
        try {
          const currentStored = JSON.parse(localStorage.getItem('user') || '{}');
          localStorage.setItem(
            'user',
            JSON.stringify({
              ...currentStored,
              ...me,
              isTwoFactorEnabled,
              avatar,
              avatarUrl: avatar,
            }),
          );
        } catch {
          localStorage.setItem(
            'user',
            JSON.stringify({ ...me, isTwoFactorEnabled, avatar, avatarUrl: avatar }),
          );
        }
        // LỖI 1: Nếu bản cache activeWorkspace thuộc user khác (hoặc không khớp me.id), xoá bỏ ngay
        const validCachedWs = readCachedWorkspace(me.id);
        if (role === 'ADMINISTRATOR') {
          if (!validCachedWs) {
            markWorkspaceVerified(null);
            setActiveWorkspace(null);
          }
          setActiveProjectRoles(['ADMINISTRATOR']);
          setCurrentWorkspaceRole(null);
        } else if (!validCachedWs) {
          const verifiedForMe = !!verifiedWorkspaceKeyRef.current?.startsWith(`${me.id}:`);
          const checkedForMe = !!checkedWorkspaceKeyRef.current?.startsWith(`${me.id}:`);
          const seriesRoleApplied =
            !!seriesIdInPathRef.current &&
            seriesRoleAppliedForRef.current === seriesIdInPathRef.current;
          if (!verifiedForMe && !checkedForMe) {
            markWorkspaceVerified(null);
            setActiveWorkspace(null);
          }
          if (!verifiedForMe && !seriesRoleApplied) {
            setCurrentWorkspaceRole(null);
            setActiveProjectRoles([]);
          }
        }
      })
      .catch((err) => {
        if (!isMounted) return;
        setSessionRoleResolved(true);
        // 401: phiên không hợp lệ hoặc đã hết hạn
        const status = err?.response?.status;
        if (status === 401 || (!savedUser && !token)) {
          markWorkspaceVerified(null);
          clearCachedWorkspaceState();
          setIsAuthenticated(false);
          setCurrentUserInfo(null);
          setActiveWorkspace(null);
          setCurrentWorkspaceRole(null);
          setActiveProjectRoles([]);
          localStorage.removeItem('user');
          localStorage.removeItem('userRole');
          localStorage.removeItem('pf_has_session');
        } else if (normalizeSystemRole(localStorage.getItem('userRole')) === 'ADMINISTRATOR') {
          // Không xác nhận được quyền ADMINISTRATOR với máy chủ -> không giữ giá trị giả mạo/chưa xác thực trong localStorage
          localStorage.setItem('userRole', 'USER');
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (viewScope === 'project') {
      if (currentRole === 'ADMINISTRATOR') {
        setCurrentView('admin-dash');
      }
    }
  }, [currentRole, viewScope]);

  const [projects, setProjects] = useState<MangaProject[]>([]);
  const [activeProject, setActiveProject] = useState<MangaProject | undefined>(() => {
    try {
      const saved = localStorage.getItem('activeProject');
      return saved ? JSON.parse(saved) : undefined;
    } catch {
      return undefined;
    }
  });

  useEffect(() => {
    if (activeProject) {
      localStorage.setItem('activeProject', JSON.stringify(activeProject));
    }
  }, [activeProject]);

  useEffect(() => {
    const match = location.pathname.match(/\/workspaces\/([^/]+)\/series\/([^/]+)/);
    if (match && match[2]) {
      const seriesId = match[2];
      if (activeProject?.id !== seriesId) {
        queryClient
          .fetchQuery({
            queryKey: SERIES_QUERY_KEYS.detail(seriesId),
            queryFn: () => seriesService.getSeriesById(seriesId),
            staleTime: 30 * 1000,
          })
          .then((firstSeries) => {
            const adaptedProject: MangaProject = {
              id: firstSeries.id,
              title: firstSeries.title,
              subtitle: firstSeries.synopsis || 'N/A',
              arc: 'Arc 01',
              chapter: 1,
              format: firstSeries.format || 'B5 Tankōbon Master (600 DPI)',
              status: 'In Production',
              progressPercent: 50,
              completedPages: 16,
              totalPages: 32,
              dueDate: 'Dec 2026',
              daysLeft: 30,
              genres: [firstSeries.genre || 'Manga'],
              coverStyle: 'halftone-cyber',
              coverText: firstSeries.title,
              tagline: firstSeries.synopsis || 'Studio Production',
              lastUpdated: new Date(firstSeries.createdAt).toLocaleDateString(),
            };
            setActiveProject(adaptedProject);
          })
          .catch((err) => {
            console.warn('Failed to load series for URL sync:', err);
            // Series trên URL không mở được: bỏ tên series cũ để sidebar và breadcrumb không nói sai.
            localStorage.removeItem('activeProject');
            setActiveProject(undefined);
          });
      }
    }
  }, [location.pathname, activeProject?.id, queryClient]);

  // activeProject là bản sao (lưu cả localStorage) mà sidebar và breadcrumb đọc tên. Chỉ theo dõi cache,
  // không tự gọi API: đổi tên series ở màn nào thì bản sao cũng theo.
  const { data: cachedSeries } = useQuery({
    queryKey: SERIES_QUERY_KEYS.detail(activeProject?.id ?? ''),
    queryFn: () => seriesService.getSeriesById(activeProject!.id),
    enabled: false,
  });
  useEffect(() => {
    const title = cachedSeries?.title;
    if (!title) return;
    setActiveProject((prev) =>
      prev && prev.id === cachedSeries.id && prev.title !== title
        ? { ...prev, title, coverText: title }
        : prev,
    );
  }, [cachedSeries]);

  // Tự nạp thông tin và vai trò trong Workspace từ API mỗi khi vào /workspaces/:id/... hoặc F5 (không tin cache)
  useEffect(() => {
    if (currentRole === 'ADMINISTRATOR') return;
    const wsMatch = location.pathname.match(/\/workspaces\/([^/]+)/);
    if (!wsMatch || !wsMatch[1]) return;

    const wsId = wsMatch[1];
    const uid = currentUserInfo?.id ?? getStoredCurrentUserId() ?? 'anon';
    const verifyKey = `${uid}:${wsId}`;
    if (verifiedWorkspaceKeyRef.current === verifyKey) return;

    let cancelled = false;
    workspaceService
      .getWorkspaceById(wsId)
      .catch((err: { status?: number }) => {
        // Mất mạng, 5xx, 429: giữ vai đang có, lần mở sau kiểm lại (TASK-98.12, N8)
        if (!err?.status || err.status >= 500 || err.status === 429) throw err;
        return workspaceService
          .getMyWorkspaces()
          .then((list) => list?.find((w) => w.id === wsId) ?? null)
          .catch(() => null);
      })
      .then((ws) => {
        if (cancelled) return;
        if (!ws) {
          setActiveWorkspace(null);
          const activeSeriesId = seriesIdInPathRef.current;
          if (!activeSeriesId || seriesRoleAppliedForRef.current !== activeSeriesId) {
            setCurrentWorkspaceRole(null);
            setActiveProjectRoles([]);
          }
          setCheckedWorkspace(verifyKey);
          return;
        }
        const derivedRole =
          normalizeWorkspaceRole(ws.currentUserRole) || (ws.isOwner ? 'PRODUCER' : undefined);
        const tagged = writeCachedWorkspace(
          {
            ...ws,
            currentUserRole: derivedRole ?? normalizeWorkspaceRole(ws.currentUserRole),
          },
          currentUserInfo?.id ?? getStoredCurrentUserId(),
        );
        setActiveWorkspace(tagged);
        // Trong series, vai series (effect bên dưới) thắng vai studio dù kết quả nào về trước.
        const seriesRoleApplied =
          !!seriesIdInPathRef.current &&
          seriesRoleAppliedForRef.current === seriesIdInPathRef.current;
        if (!seriesRoleApplied) {
          setCurrentWorkspaceRole(derivedRole ?? null);
          setActiveProjectRoles(derivedRole ? [derivedRole] : []);
          try {
            if (derivedRole) localStorage.setItem('workspaceRole', derivedRole);
            else localStorage.removeItem('workspaceRole');
          } catch {
            /* ignore */
          }
        }
        markWorkspaceVerified(verifyKey);
      })
      .catch((err) => {
        console.warn('Failed to load workspace for URL sync:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [location.pathname, currentUserInfo?.id, currentRole]);

  useEffect(() => {
    if (currentRole === 'ADMINISTRATOR') return;
    if (!seriesIdInPath) {
      setCheckedSeries(null);
      // Rời series về trang studio: bỏ vai series, trả lại vai studio đã kiểm với Backend.
      // Thành viên thường không có vai studio (null), giống trạng thái khi tải lại trang studio.
      if (!seriesRoleAppliedForRef.current) return;
      seriesRoleAppliedForRef.current = null;
      const ws = activeWorkspaceRef.current;
      if (!ws || ws.id !== workspaceIdInPath) return;
      const studioRole = normalizeWorkspaceRole(ws.currentUserRole);
      setCurrentWorkspaceRole(studioRole);
      setActiveProjectRoles(studioRole ? [studioRole] : []);
      try {
        if (studioRole) localStorage.setItem('workspaceRole', studioRole);
        else localStorage.removeItem('workspaceRole');
      } catch {
        /* ignore */
      }
      return;
    }
    let cancelled = false;
    const cachedSeries = queryClient.getQueryData<SeriesDetailDto>(
      SERIES_QUERY_KEYS.detail(seriesIdInPath),
    );
    if (cachedSeries) {
      const cached = seriesRolesOf(
        normalizeWorkspaceRole(cachedSeries.currentUserRole),
        cachedSeries.currentUserWorkTypes,
      );
      const cachedRole = normalizeWorkspaceRole(cached.role);
      setCheckedSeries({ id: seriesIdInPath, role: cachedRole });
      seriesRoleAppliedForRef.current = seriesIdInPath;
      setCurrentWorkspaceRole(cachedRole);
      setActiveProjectRoles(cached.roles);
    } else {
      setCheckedSeries(null);
      seriesRoleAppliedForRef.current = null;
    }
    queryClient
      .fetchQuery({
        queryKey: SERIES_QUERY_KEYS.detail(seriesIdInPath),
        queryFn: () => seriesService.getSeriesById(seriesIdInPath),
        staleTime: 30 * 1000,
      })
      .then((detail) => {
        if (cancelled) return;
        // Plan 41: vai chính cộng một vai cho mỗi loại việc đang giữ (người kiêm nhiều việc).
        const work = seriesRolesOf(
          normalizeWorkspaceRole(detail?.currentUserRole),
          detail?.currentUserWorkTypes,
        );
        const seriesRole = normalizeWorkspaceRole(work.role);
        setCheckedSeries({ id: seriesIdInPath, role: seriesRole });
        seriesRoleAppliedForRef.current = seriesIdInPath;
        setCurrentWorkspaceRole(seriesRole);
        setActiveProjectRoles(work.roles);
        try {
          if (seriesRole) localStorage.setItem('workspaceRole', seriesRole);
          else localStorage.removeItem('workspaceRole');
        } catch {
          /* ignore */
        }
      })
      .catch((err) => {
        console.warn('Failed to load series role:', err);
        if (!cancelled) {
          seriesRoleAppliedForRef.current = seriesIdInPath;
          setCurrentWorkspaceRole(null);
          setActiveProjectRoles([]);
          setCheckedSeries({
            id: seriesIdInPath,
            role: null,
            unavailable: !isForbiddenError(err),
          });
        }
      });
    return () => {
      cancelled = true;
    };
    // workspaceIdInPath chỉ đọc khi rời series; đổi studio thì effect kiểm studio ở trên lo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seriesIdInPath, currentRole]);

  const [cards, setCards] = useState<KanbanCard[]>([]);
  const [entities, setEntities] = useState<BibleEntity[]>([]);
  const [members, setMembers] = useState<StudioMember[]>([]);
  const [provenanceLogs, setProvenanceLogs] = useState<ProvenanceLogItem[]>([]);
  const [assistants] = useState<AssistantRosterItem[]>([]);

  // Modals
  const [spreadModalOpen, setSpreadModalOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [auditLogOpen, setAuditLogOpen] = useState(false);
  const [selectedCardForDetail, setSelectedCardForDetail] = useState<KanbanCard | null>(null);
  const [isTwoFactorModalOpen, setIsTwoFactorModalOpen] = useState(false);
  const globalModalsMounted = useMountedOnceOpen(
    commandPaletteOpen || auditLogOpen || selectedCardForDetail !== null,
  );
  const twoFactorModalMounted = useMountedOnceOpen(isTwoFactorModalOpen);
  const changePasswordModalMounted = useMountedOnceOpen(isChangePasswordModalOpen);

  const { showToast } = useToast();

  // axiosClient phát 'auth:unauthorized' khi hết phiên (refresh token bị từ chối / 401 không phục hồi được)
  const lastUnauthorizedAtRef = useRef<number>(0);

  useEffect(() => {
    const onUnauthorized = (event?: Event) => {
      void disconnectRealtimeHubs();
      const now = Date.now();
      // Chống xử lý trùng lặp khi nhiều request đồng thời nhận 401
      if (now - lastUnauthorizedAtRef.current < 4000) {
        return;
      }
      lastUnauthorizedAtRef.current = now;

      // Kiểm tra xem trước đó có phiên đăng nhập hay không (state isAuthenticated, currentUserInfo, cờ hoặc token)
      const customDetail = (event as CustomEvent)?.detail;
      const hadSession =
        customDetail?.hadSession ??
        Boolean(
          isAuthenticated ||
          currentUserInfo ||
          localStorage.getItem('pf_has_session') === 'true' ||
          localStorage.getItem('user') ||
          localStorage.getItem('userRole') ||
          localStorage.getItem('token'),
        );

      markWorkspaceVerified(null);
      clearCachedWorkspaceState();
      // Khoá query (['me','work'], ['workspaces','mine']...) không gắn user: bỏ cache để người đăng nhập sau không thấy dữ liệu cũ
      queryClient.clear();
      localStorage.removeItem('user');
      localStorage.removeItem('userRole');
      localStorage.removeItem('pf_has_session');
      setCurrentUserInfo(null);
      setIsAuthenticated(false);
      setCurrentRole('USER');
      setActiveWorkspace(null);
      setActiveProject(undefined);
      setCurrentWorkspaceRole(null);
      setActiveProjectRoles([]);

      // Nếu trước đó KHÔNG hề có phiên đăng nhập (khách vãng lai), tuyệt đối KHÔNG hiện toast
      if (!hadSession) {
        return;
      }

      const currentPath = window.location.pathname;
      const isAlreadyOnLogin = currentPath.startsWith('/login');
      const isPublicPath =
        currentPath === '/' ||
        currentPath.startsWith('/catalog') ||
        currentPath.startsWith('/terms');

      // Nếu hệ thống đã chuyển tới /login (hoặc được PrivateRoute chuyển tới /login),
      // không thêm nút "Đăng nhập lại" dư thừa.
      // Chỉ khi người dùng đang ở các màn public (như / landing), cơ chế cho phép thì mới cung cấp action "Đăng nhập lại".
      showToast(t('navigation.app.sessionExpiredTitle'), t('navigation.app.sessionExpiredDesc'), {
        id: 'session-expired',
        type: 'warning',
        duration: 7000,
        action:
          !isAlreadyOnLogin && isPublicPath
            ? {
                label: t('navigation.app.reloginBtn'),
                onClick: () => navigate('/login'),
              }
            : undefined,
      });
    };
    window.addEventListener('auth:unauthorized', onUnauthorized);
    return () => window.removeEventListener('auth:unauthorized', onUnauthorized);
  }, [navigate, showToast, isAuthenticated, currentUserInfo, t, queryClient]);

  // Keyboard shortcut for Command Palette
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isAuthenticated) return; // Không cho mở Command Palette nếu chưa đăng nhập
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isAuthenticated]);

  // Các hàm tiện ích
  const handleUpdateCardStage = (cardId: string, newStage: KanbanStageKey) => {
    setCards((prev) => prev.map((c) => (c.id === cardId ? { ...c, stage: newStage } : c)));
    if (selectedCardForDetail && selectedCardForDetail.id === cardId) {
      setSelectedCardForDetail((prev) => (prev ? { ...prev, stage: newStage } : null));
    }
  };

  const handleAddEntity = (newEntity: BibleEntity) => setEntities((prev) => [newEntity, ...prev]);

  const handleInviteMember = (newMember: StudioMember) => {
    setMembers((prev) => [
      ...prev,
      {
        ...newMember,
        permissions: newMember.permissions || ['Master Commit & Tankōbon Lock'],
        cryptoKey: newMember.cryptoKey || 'ECDSA-P256 [0x9B2C...F18]',
        activeTask: newMember.activeTask || 'New Production Assignment',
        status: 'Active',
      },
    ]);
  };

  const handleCreateNewProject = (customProject?: MangaProject) => {
    const newId = `project-${Date.now()}`;
    const newProj: MangaProject = customProject || {
      id: newId,
      title: 'Ghost Protocol: Sector 9',
      subtitle: 'Studio Mappa • Arc 01 Pilot Episode',
      arc: 'Arc 01: Pilot (Draft)',
      chapter: 1,
      format: 'B5 Tankōbon Master (600 DPI)',
      status: 'Pre-Production (15%)',
      progressPercent: 15,
      completedPages: 5,
      totalPages: 32,
      dueDate: 'Feb 2027',
      daysLeft: 60,
      genres: ['Cyberpunk', 'Tactical Mecha'],
      coverStyle: 'halftone-cyber',
      coverText: 'GHOST PROTOCOL',
      tagline: 'Arc 01 Pilot Episode',
      lastUpdated: 'Just now',
    };
    setProjects((prev) => [newProj, ...prev]);
  };

  const handleEnterProject = (proj: MangaProject, targetView: ViewMode | string = 'workspace') => {
    setActiveProject(proj);

    setActiveProjectRoles(currentWorkspaceRole ? [currentWorkspaceRole] : []);

    navigate(targetView === 'workspace' ? '/workspace' : `/${targetView}`);
  };

  const handleReturnToHub = () => {
    setCurrentWorkspaceRole(null);
    setViewScope('hub');
    setCurrentView('workspaces');
    navigate('/workspaces');
  };

  const handleLogout = () => {
    setSignedOutByUser(true);
    // thu hồi refresh token trên BE (đọc token trước khi xoá bên dưới)
    void authService.logout().then((ok) => {
      if (!ok) {
        showToast(
          t('navigation.app.logoutServerFailedTitle'),
          t('navigation.app.logoutServerFailedDesc'),
          {
            id: 'auth-logout-server-failed',
            type: 'warning',
            duration: 10000,
          },
        );
      }
    });
    auth.signOut().catch(() => undefined);
    // Hàng đợi ngoại tuyến cũ đã bỏ (TASK-98.15): dọn bản còn sót trong trình duyệt
    Object.keys(localStorage)
      .filter((key) => key.startsWith('panelforge_offline_queue_'))
      .forEach((key) => localStorage.removeItem(key));
    markWorkspaceVerified(null);
    clearCachedWorkspaceState();
    queryClient.clear(); // không để dữ liệu của user này lộ sang user đăng nhập sau trên cùng tab
    localStorage.removeItem('token');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('userRole');
    localStorage.removeItem('user');
    localStorage.removeItem('pf_remember_device');
    localStorage.removeItem('demoRole');
    localStorage.removeItem('isDemoMode');
    localStorage.removeItem('pf_has_session');
    setFirebaseUser(null);
    setCurrentUserInfo(null);
    setIsAuthenticated(false);
    setCurrentRole('USER');
    setActiveWorkspace(null);
    setActiveProject(undefined);
    setCurrentWorkspaceRole(null);
    setActiveProjectRoles([]);
    // Chủ động đăng xuất: về trang chủ sạch, không để PrivateRoute đẩy sang /login?redirect=<trang cũ>.
    navigate('/', { replace: true });
    showToast(t('navigation.app.loggedOutTitle'), t('navigation.app.loggedOutDesc'), {
      id: 'auth-logout',
      type: 'logout',
      duration: 5000,
    });
  };

  const defaultRedirectPath =
    isAuthenticated && currentRole === 'ADMINISTRATOR'
      ? '/admin'
      : readerAccount.isReader
        ? '/catalog'
        : '/workspaces';

  const handleApiLoginSuccess = (
    authResponse: any,
    customRedirect?: string,
    readerLanding = '/catalog',
  ) => {
    setSignedOutByUser(false);
    markWorkspaceVerified(null);
    clearCachedWorkspaceState();
    queryClient.clear(); // phòng khi phiên trước kết thúc mà không qua đăng xuất / hết phiên
    setActiveWorkspace(null);
    setActiveProject(undefined);
    setCurrentWorkspaceRole(null);
    setIsAuthenticated(true);
    localStorage.removeItem('demoRole');
    localStorage.removeItem('isDemoMode');
    const role = normalizeSystemRole(authResponse?.user?.role);
    setCurrentRole(role);
    setSessionRoleResolved(true);
    setActiveProjectRoles(role === 'ADMINISTRATOR' ? ['ADMINISTRATOR'] : []);
    const apiAvatar = authResponse?.user?.avatarUrl || authResponse?.user?.avatar || null;
    setCurrentUserInfo({
      id: authResponse?.user?.id,
      name: authResponse?.user?.fullName || authResponse?.user?.email?.split('@')[0] || 'User',
      email: authResponse?.user?.email || '',
      role,
      canCreateStudio: authResponse?.user?.canCreateStudio,
      isTwoFactorEnabled: !!(
        authResponse?.user?.twoFactorEnabled ?? authResponse?.user?.isTwoFactorEnabled
      ),
      avatarUrl: apiAvatar,
    });
    if (authResponse?.user) {
      localStorage.setItem('user', JSON.stringify(authResponse.user));
    }
    localStorage.setItem('userRole', role);
    localStorage.setItem('pf_has_session', 'true');

    if (customRedirect) {
      navigate(customRedirect);
      return;
    }

    // 2-tier architecture: Admin -> /admin, Producer & Creators -> /workspaces/:wId (Studio Hub)
    authService
      .getLandingContext()
      .then(async (landing) => {
        readerAccount.setFromLanding(landing);
        if (landing?.suggestedLanding === 'AdminDashboard' || role === 'ADMINISTRATOR') {
          navigate('/admin');
          return;
        }
        // B2 (a) (Kiên 29/12): có lời mời đang chờ thì vào màn Studio, nơi nhận hoặc từ chối lời mời.
        const invitations = await workspaceService.getPendingInvitations();
        if (invitations.length > 0) {
          navigate('/workspaces');
        } else if (landing?.suggestedLanding === 'PublicCatalog') {
          // Độc giả (không thuộc Studio nào, không được tạo Studio) vào thẳng thư viện truyện.
          navigate(readerLanding);
        } else {
          // Spec V3 §13 cấp 1: ai ở đúng 1 studio vào thẳng tổng quan studio đó; nhiều studio thì
          // Producer giữ màn chọn Studio, vai khác vào Bàn việc.
          const workspaces = await workspaceService.getMyWorkspaces();
          const landingPath = resolveMemberLanding(workspaces);
          // B2 (b): Writer giữ `/writer` (Kiên 22/12); vai khác vào lại studio/series mở gần nhất nếu còn quyền.
          const lastContext =
            landingPath === '/writer' ? null : readLastContext(authResponse?.user?.id);
          const mySeries = lastContext?.seriesId
            ? await seriesService.getMySeries().catch(() => null)
            : null;
          navigate(
            resolveLastContextPath(
              lastContext,
              workspaces.map((w) => w.id),
              mySeries,
            ) ?? landingPath,
          );
        }
      })
      .catch(async () => {
        if (role === 'ADMINISTRATOR') {
          navigate('/admin');
        } else {
          navigate('/workspaces');
        }
      });
  };

  const handleRegisterSuccess = (authResponse: any, customRedirect?: string) => {
    // Plan 40 A+ (COL-20): Độc giả vừa đăng ký qua màn chọn khởi đầu một lần; đăng nhập lại vào `/catalog`.
    handleApiLoginSuccess(authResponse, customRedirect, '/start');
  };

  // Plan 40 A+: Độc giả bấm *Bàn viết* (thanh đầu trang, trang Gói). Giai đoạn 2 (màn chọn khởi đầu) dùng lại.
  const startWriting = useStartWriting(readerAccount.markStudioMember);

  // Q44: Publisher is verified at studio scope and has no series membership role.
  const verifiedPublisherStudio =
    Boolean(workspaceIdInPath) &&
    activeWorkspace?.id === workspaceIdInPath &&
    checkedWorkspaceKey ===
      `${currentUserInfo?.id ?? getStoredCurrentUserId() ?? 'anon'}:${workspaceIdInPath}` &&
    normalizeWorkspaceRole(activeWorkspace?.currentUserRole) === 'PUBLISHER';

  return (
    <div className='min-h-screen bg-studio-paper-warm text-studio-ink font-sans antialiased selection:bg-studio-accent/20 selection:text-studio-accent-hover relative'>
      <SignedOutByUserContext.Provider value={signedOutByUser}>
        <AppRoutes
          isAuthenticated={isAuthenticated}
          defaultRedirectPath={defaultRedirectPath}
          handleSelectWorkspace={handleSelectWorkspace}
          currentUserInfo={currentUserInfo}
          firebaseUser={firebaseUser}
          currentRole={currentRole}
          sessionRoleResolved={sessionRoleResolved}
          currentWorkspaceRole={verifiedPublisherStudio ? 'PUBLISHER' : currentWorkspaceRole}
          activeProjectRoles={verifiedPublisherStudio ? ['PUBLISHER'] : activeProjectRoles}
          roleResolved={isRoleResolved}
          verifiedSeriesRole={
            checkedSeries?.id === seriesIdInPath ? checkedSeries?.role : undefined
          }
          seriesUnavailable={checkedSeries?.id === seriesIdInPath && checkedSeries?.unavailable}
          activeWorkspace={activeWorkspace}
          activeProject={activeProject}
          setActiveProject={setActiveProject}
          handleLogout={handleLogout}
          showToast={showToast}
          setIsTwoFactorModalOpen={setIsTwoFactorModalOpen}
          setIsChangePasswordModalOpen={setIsChangePasswordModalOpen}
          setIsCommandPaletteOpen={setCommandPaletteOpen}
          setIsAuditLogOpen={setAuditLogOpen}
          members={members}
          setMembers={setMembers}
          handleInviteMember={handleInviteMember}
          assistants={assistants}
          provenanceLogs={provenanceLogs}
          handleAddEntity={handleAddEntity}
          isDevMode={IS_DEV_MODE}
          onApiLoginSuccess={handleApiLoginSuccess}
          onRegisterSuccess={handleRegisterSuccess}
          isReader={readerAccount.isReader}
          onReaderJoinedStudio={async (invitation) => {
            // Nhận lời mời = thành viên Studio, landing-context chắc chắn không còn PublicCatalog.
            // Qua màn chào theo vai trò trước khi vào khu Studio.
            readerAccount.markStudioMember();
            navigate(`/catalog/welcome/${invitation.workspaceId}`, {
              state: {
                workspaceName: invitation.workspaceName,
                role: invitation.role,
                ownerName: invitation.ownerName,
              },
            });
          }}
          onStudioUnlocked={async () => {
            // Có quyền tạo Studio (D11) thì không còn là độc giả: mở khu Studio ngay, không chờ thêm request.
            setCurrentUserInfo((prev) => (prev ? { ...prev, canCreateStudio: true } : prev));
            try {
              const saved = JSON.parse(localStorage.getItem('user') || '{}');
              localStorage.setItem('user', JSON.stringify({ ...saved, canCreateStudio: true }));
            } catch {
              // bản lưu tạm hỏng: /Auth/me lần sau sẽ ghi lại
            }
            readerAccount.markStudioMember();
            // D12: vào sảnh và mở ngay hộp tạo Studio đầu tiên
            navigate('/workspaces?create=1');
          }}
          onStartWriting={startWriting}
        />
      </SignedOutByUserContext.Provider>

      {/* Các Modals dùng chung */}
      {globalModalsMounted && (
        <Suspense fallback={null}>
          <GlobalModals
            commandPaletteOpen={commandPaletteOpen}
            setCommandPaletteOpen={setCommandPaletteOpen}
            spreadModalOpen={spreadModalOpen}
            setSpreadModalOpen={setSpreadModalOpen}
            auditLogOpen={auditLogOpen}
            setAuditLogOpen={setAuditLogOpen}
            selectedCardForDetail={selectedCardForDetail}
            setSelectedCardForDetail={setSelectedCardForDetail}
            cards={cards}
            entities={entities}
            provenanceLogs={provenanceLogs}
            activeProjectRoles={activeProjectRoles}
            activeWorkspace={activeWorkspace}
            activeSeries={activeProject}
            currentRole={currentRole}
            setCurrentView={(v) => {
              if (v.startsWith('/')) {
                navigate(v);
              } else if (activeWorkspace && activeProject) {
                navigate(buildSeriesPath(activeWorkspace.id, activeProject.id, v));
              } else {
                navigate(`/${v}`);
              }
            }}
            showToast={showToast}
            handleUpdateCardStage={handleUpdateCardStage}
          />
        </Suspense>
      )}

      {twoFactorModalMounted && (
        <Suspense fallback={null}>
          <TwoFactorSetupModal
            isOpen={isTwoFactorModalOpen}
            onClose={() => setIsTwoFactorModalOpen(false)}
            twoFactorEnabled={currentUserInfo?.isTwoFactorEnabled ?? false}
            isTwoFactorEnabled={currentUserInfo?.isTwoFactorEnabled ?? false}
            recoveryCodesLeft={currentUserInfo?.twoFactorRecoveryCodesLeft}
            onSuccess={() => {
              showToast(
                t('navigation.app.twoFactorUpdatedTitle'),
                t('navigation.app.twoFactorEnabledDesc'),
              );
              setCurrentUserInfo((prev) =>
                prev ? { ...prev, isTwoFactorEnabled: true, twoFactorRecoveryCodesLeft: 10 } : prev,
              );
              const savedUser = localStorage.getItem('user');
              if (savedUser) {
                try {
                  const parsed = JSON.parse(savedUser);
                  parsed.isTwoFactorEnabled = true;
                  localStorage.setItem('user', JSON.stringify(parsed));
                } catch {
                  // bỏ qua
                }
              }
            }}
            onDisabled={() => {
              showToast(
                t('navigation.app.twoFactorUpdatedTitle'),
                t('navigation.app.twoFactorDisabledDesc'),
              );
              setCurrentUserInfo((prev) => (prev ? { ...prev, isTwoFactorEnabled: false } : prev));
            }}
          />
        </Suspense>
      )}

      {changePasswordModalMounted && (
        <Suspense fallback={null}>
          <ChangePasswordModal
            isOpen={isChangePasswordModalOpen}
            onClose={() => setIsChangePasswordModalOpen(false)}
            twoFactorEnabled={currentUserInfo?.isTwoFactorEnabled ?? false}
            isTwoFactorEnabled={currentUserInfo?.isTwoFactorEnabled ?? false}
            onSuccess={() => {
              showToast(
                t('profile.changePasswordModal.title'),
                t('profile.changePasswordModal.successMsg'),
              );
              void queryClient.invalidateQueries({ queryKey: ['account-overview'] });
            }}
          />
        </Suspense>
      )}

      {/* ===== GLOBAL FLOATING PREVIEW WIDGET (visible on all pages) ===== */}
      {/* 

      {!isAuthenticated && (
        <div className='fixed bottom-6 right-6 z-[200]'>
          <div className='glass rounded-full border border-studio-line-soft/80 p-1.5 flex items-center gap-1'>
            <div className='hidden sm:flex items-center gap-1.5 pl-2 pr-1.5 py-1'>
              <span className='w-1.5 h-1.5 rounded-full bg-studio-accent pulse-dot'></span>
              <span className='text-xs font-semibold text-studio-ink-muted uppercase tracking-[0.15em]'>
                Preview
              </span>
            </div>
            <div className='hidden sm:block w-px h-5 bg-[#e7e7e7] mx-0.5'></div>
            {[
              { label: 'Landing', Icon: Home, roleKey: 'landing' },
              { label: 'Dev Mode (Workspace)', Icon: CheckCircle2, roleKey: 'dev' },
              { label: 'Admin', Icon: Shield, roleKey: 'administrator' },
              { label: 'Producer', Icon: Briefcase, roleKey: 'producer' },
              { label: 'Writer', Icon: PenLine, roleKey: 'writer' },
              { label: 'Artist', Icon: Layers, roleKey: 'artist' },
              { label: 'Letterer', Icon: Type, roleKey: 'letterer' },
              { label: 'Editor', Icon: CheckCheck, roleKey: 'editor' },
              { label: 'Reader', Icon: BookOpen, roleKey: 'reader' },
            ].map(({ label, Icon, roleKey }) => {
              const isActive =
                roleKey === 'landing' ? !isDemoMode : demoRole === roleKey && isDemoMode;
              return (
                <div key={roleKey} className='relative group'>
                  <button type='button'
                    onClick={() => handleEnterDemo(roleKey)}
                    className={`w-9 h-9 rounded-full transition flex items-center justify-center text-sm cursor-pointer ${
                      isActive
                        ? 'bg-[#171717] text-white'
                        : 'text-studio-ink-muted hover:text-studio-accent hover:bg-studio-accent-soft'
                    }`}
                    aria-label={`Preview as ${label}`}
                  >
                    <Icon className='w-4 h-4' />
                  </button>
                  <div className='absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-[#171717] text-white text-xs rounded-md whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none'>
                    {label}
                    <div className='absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-[#171717]'></div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      */}
    </div>
  );
}

export default function App() {
  // Giữ `data-theme` đúng trên mọi trang (kể cả trang không có thanh bên) và theo hệ thống khi chọn Hệ thống.
  useColorMode();
  return (
    <BrowserRouter>
      <UiKitScope />
      <ErrorBoundary>
        <ConfirmProvider>
          <ToastProvider>
            <AppContent />
          </ToastProvider>
        </ConfirmProvider>
      </ErrorBoundary>
    </BrowserRouter>
  );
}
