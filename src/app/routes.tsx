import React, { lazy, Suspense } from 'react';
import {
  Routes,
  Route,
  Navigate,
  Outlet,
  useNavigate,
  useLocation,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { User } from 'firebase/auth';
import { AppShell } from './AppShell';
import { FocusWorkspaceLayout } from './FocusWorkspaceLayout';
import { RequireWorkspaceRole } from './RequireWorkspaceRole';
import { isAdminRole, resolveCurrentWorkspaceRole } from './workspaceRoleGuard';
import { readerPathFor } from './readerAccount';
import type { PendingInvitation } from '@/shared/views/WorkspaceShelfSections';
import { ReaderLayout } from '@/roles/reader/layout/ReaderLayout';
import { getRoleDefaultPath } from '@/roles/roles';
import {
  buildEditorProductionUrl,
  buildLettererDeskUrl,
  buildEditorTranslationReviewUrl,
  buildRoleChapterReaderUrl,
  buildSeriesReaderUrl,
  buildSeriesPath,
  type StudioReaderRole,
} from './routePaths';
import { AuthLayout } from '@/roles/guest/views/AuthLayout';
import { LoginPage } from '@/roles/guest/views/LoginPage';
import { RegisterPage } from '@/roles/guest/views/RegisterPage';
import { useTranslation } from '@/lib/i18n';

/** Link cũ /preview/:token → /review/invite/:token (cùng định dạng route với Mobile). */
const LegacyPreviewRedirect: React.FC = () => {
  const { token = '' } = useParams<{ token: string }>();
  return <Navigate to={`/review/invite/${encodeURIComponent(token)}`} replace />;
};

interface SeriesIndexRedirectProps {
  currentWorkspaceRole?: WorkspaceRole | null;
  activeProjectRoles?: string[];
  currentRole?: SystemRole | string;
}

/** Tự động điều hướng đến màn hình mặc định theo vai trò khi vào trang chủ bộ truyện */
const SeriesIndexRedirect: React.FC<SeriesIndexRedirectProps> = ({
  currentWorkspaceRole,
  activeProjectRoles,
  currentRole,
}) => {
  const { workspaceId, seriesId } = useParams<{ workspaceId: string; seriesId: string }>();
  const effectiveRole = resolveCurrentWorkspaceRole(
    currentWorkspaceRole,
    activeProjectRoles,
    currentRole,
  );
  const target = getRoleDefaultPath(effectiveRole, workspaceId, seriesId);
  return <Navigate to={target} replace />;
};

const StudioWorkspaceIndex: React.FC<SeriesIndexRedirectProps> = ({
  currentWorkspaceRole,
  activeProjectRoles,
  currentRole,
}) => {
  const effectiveRole = resolveCurrentWorkspaceRole(
    currentWorkspaceRole,
    activeProjectRoles,
    currentRole,
  );
  if (['EDITOR', 'LETTERER', 'WRITER', 'ARTIST'].includes(effectiveRole)) {
    return <Navigate to='overview' replace />;
  }
  return <ProducerStudioHome effectiveRole={effectiveRole} currentRole={currentRole} />;
};

/** Studio cũ dùng `?tab=` cho các màn nay đã có trang riêng trên thanh trái của Producer. */
const LEGACY_STUDIO_TAB_TARGETS: Record<string, string> = {
  members: 'members',
  schedule: 'schedule?view=release',
  audit: 'settings?section=audit',
  automation: 'settings?section=automation',
};

const ProducerStudioHome: React.FC<{
  effectiveRole: string;
  currentRole?: SystemRole | string;
}> = ({ effectiveRole, currentRole }) => {
  const { workspaceId = '' } = useParams<{ workspaceId: string }>();
  const [searchParams] = useSearchParams();
  const legacyTarget = LEGACY_STUDIO_TAB_TARGETS[searchParams.get('tab') ?? ''];
  const managesStudio =
    effectiveRole === 'PRODUCER' || isAdminRole(effectiveRole) || isAdminRole(currentRole);
  if (legacyTarget && managesStudio && workspaceId) {
    return (
      <Navigate to={`/workspaces/${encodeURIComponent(workspaceId)}/${legacyTarget}`} replace />
    );
  }
  return <StudioOverviewView />;
};

const SeriesEditorDeskRedirect: React.FC = () => {
  const { seriesId = '' } = useParams<{ seriesId: string }>();
  return <Navigate to={`../../review-queue?series=${encodeURIComponent(seriesId)}`} replace />;
};

/**
 * Màn đọc / duyệt cuộn cũ của Editor gộp vào Sản xuất chương: link có stageId hoặc pageId (thông báo
 * bài nộp) mở tab Duyệt trang, còn lại mở tab Đọc chương.
 */
const EditorChapterReadRedirect: React.FC = () => {
  const {
    workspaceId = '',
    seriesId = '',
    chapterId = '',
  } = useParams<{ workspaceId: string; seriesId: string; chapterId: string }>();
  const [searchParams] = useSearchParams();
  const page = searchParams.get('page');
  const pageId = searchParams.get('pageId');
  const isReviewLink = Boolean(pageId || searchParams.get('stageId'));
  return (
    <Navigate
      to={buildEditorProductionUrl(workspaceId, seriesId, {
        chapterId,
        tab: isReviewLink ? 'review' : 'read',
        page: page ?? undefined,
        pageId: pageId ?? undefined,
      })}
      replace
    />
  );
};

/** Màn cấp series riêng của Editor (E04, E06); vai trò khác về trang mặc định của series. */
const EditorSeriesScreen: React.FC<SeriesIndexRedirectProps & { screen: 'overview' | 'crew' }> = ({
  currentWorkspaceRole,
  activeProjectRoles,
  currentRole,
  screen,
}) => {
  const effectiveRole = resolveCurrentWorkspaceRole(
    currentWorkspaceRole,
    activeProjectRoles,
    currentRole,
  );
  if (effectiveRole !== 'EDITOR') return <Navigate to='..' replace />;
  return screen === 'overview' ? (
    <EditorSeriesOverview workspaceRole={effectiveRole} />
  ) : (
    <EditorSeriesCrewView />
  );
};

const ProductionRoleRouter: React.FC<SeriesIndexRedirectProps> = ({
  currentWorkspaceRole,
  activeProjectRoles,
  currentRole,
}) => {
  const effectiveRole = resolveCurrentWorkspaceRole(
    currentWorkspaceRole,
    activeProjectRoles,
    currentRole,
  );
  if (effectiveRole === 'EDITOR') {
    return <EditorChapterProductionView workspaceRole={effectiveRole} />;
  }
  return <Navigate to='../overview' replace />;
};

interface ChapterReaderRoleBoundaryProps extends SeriesIndexRedirectProps {
  expectedRole?: StudioReaderRole;
  children?: React.ReactNode;
}

const ChapterReaderRoleBoundary: React.FC<ChapterReaderRoleBoundaryProps> = ({
  currentWorkspaceRole,
  activeProjectRoles,
  currentRole,
  expectedRole,
  children,
}) => {
  const {
    workspaceId = '',
    seriesId = '',
    chapterId = '',
  } = useParams<{
    workspaceId: string;
    seriesId: string;
    chapterId: string;
  }>();
  const effectiveRole = resolveCurrentWorkspaceRole(
    currentWorkspaceRole,
    activeProjectRoles,
    currentRole,
  ).toLowerCase();
  if (effectiveRole === 'administrator' || effectiveRole === 'admin') {
    return <Navigate to='/admin' replace />;
  }

  const canonicalRole: StudioReaderRole | null =
    effectiveRole === 'writer' || effectiveRole === 'editor' || effectiveRole === 'producer'
      ? effectiveRole
      : null;

  if (!canonicalRole) {
    return <Navigate to={buildSeriesReaderUrl(workspaceId, seriesId, { chapterId })} replace />;
  }

  if (!expectedRole || canonicalRole !== expectedRole) {
    return (
      <Navigate
        to={buildRoleChapterReaderUrl(canonicalRole, workspaceId, seriesId, chapterId)}
        replace
      />
    );
  }

  return <>{children}</>;
};

const RoleChapterProductionView = lazy(() =>
  import('@/shared/features/production/RoleChapterProductionView').then((m) => ({
    default: m.RoleChapterProductionView,
  })),
);

/**
 * Writer vào `script` thấy màn Sản xuất chương (cùng bố cục Letterer); link cũ `script?chapterId=`
 * vẫn đi thẳng vào soạn kịch bản qua màn chọn chương cũ.
 */
const WriterScriptEntry: React.FC<{ isWriter: boolean; children: React.ReactNode }> = ({
  isWriter,
  children,
}) => {
  const [searchParams] = useSearchParams();
  if (isWriter && !searchParams.get('chapterId')) {
    return <RoleChapterProductionView role='WRITER' />;
  }
  return <>{children}</>;
};

/** Letterer: `letterer?chapter=&page=` cũ → `production?tab=letter` (giữ chương, trang). */
const LettererProductionRedirect: React.FC = () => {
  const [searchParams] = useSearchParams();
  const next = new URLSearchParams();
  next.set('tab', 'letter');
  const chapter = searchParams.get('chapter') ?? searchParams.get('chapterId');
  const page = searchParams.get('page');
  if (chapter) next.set('chapter', chapter);
  if (page) next.set('page', page);
  return <Navigate to={`../production?${next.toString()}`} replace />;
};

/** Letterer mở `artist/desk?chapterId=&page=` cũ → bàn chữ riêng `letterer/desk?chapter=&page=`. */
const LettererDeskRedirect: React.FC = () => {
  const [searchParams] = useSearchParams();
  const next = new URLSearchParams();
  const chapter = searchParams.get('chapterId') ?? searchParams.get('chapter');
  const page = searchParams.get('page');
  if (chapter) next.set('chapter', chapter);
  if (page && /^\d+$/.test(page)) next.set('page', page);
  else if (page) next.set('pageId', page);
  const qStr = next.toString();
  return <Navigate to={`../letterer/desk${qStr ? `?${qStr}` : ''}`} replace />;
};

/** Chuyển hướng tạm thời từ production?chapter= sang chapters?chapterId= */
const ProductionRedirect: React.FC = () => {
  const [searchParams] = useSearchParams();
  const nextParams = new URLSearchParams(searchParams);
  const chapter = nextParams.get('chapter');
  if (chapter) {
    nextParams.delete('chapter');
    nextParams.set('chapterId', chapter);
  }
  const qStr = nextParams.toString();
  return <Navigate to={`../chapters${qStr ? `?${qStr}` : ''}`} replace />;
};

const ChapterProductionView = lazy(() =>
  import('@/roles/producer/views/ChapterProductionView').then((m) => ({
    default: m.ChapterProductionView,
  })),
);

/**
 * Component chọn view theo vai cho route `series/:seriesId/production`:
 * - PRODUCER / ADMINISTRATOR: ChapterProductionView
 * - (Editor sau này có thể gắn view của mình vào đây)
 * - Các vai khác: giữ redirect sang chapters cũ
 */
const ProductionRoleDispatcher: React.FC<{
  currentWorkspaceRole?: string | null;
  currentRole?: string | null;
  activeRoles?: string[];
  onShowToast?: (title: string, desc: string) => void;
  currentUserId?: string;
}> = ({ currentWorkspaceRole, currentRole, activeRoles = [], onShowToast, currentUserId }) => {
  const isProducerOrAdmin =
    currentWorkspaceRole === 'PRODUCER' ||
    currentWorkspaceRole === 'ADMINISTRATOR' ||
    currentRole === 'ADMINISTRATOR' ||
    activeRoles.includes('PRODUCER') ||
    activeRoles.includes('ADMINISTRATOR');

  if (isProducerOrAdmin) {
    return (
      <ChapterProductionView
        onShowToast={onShowToast}
        currentUserId={currentUserId}
        currentUserRole={currentWorkspaceRole || currentRole}
      />
    );
  }

  return <ProductionRedirect />;
};

import { seriesService } from '@/services/series.service';
const WorkspaceView = lazy(() =>
  import('@/shared/features/production-workspace/WorkspaceView').then((m) => ({
    default: m.WorkspaceView,
  })),
);
const ExportView = lazy(() =>
  import('@/roles/producer/views/ExportView').then((m) => ({ default: m.ExportView })),
);
const ProducerChapterManagementView = lazy(() =>
  import('@/roles/producer/views/ProducerChapterManagementView').then((m) => ({
    default: m.ProducerChapterManagementView,
  })),
);
const StudioOverviewView = lazy(() =>
  import('@/shared/views/StudioOverviewView').then((m) => ({ default: m.StudioOverviewView })),
);
const AdminDashboard = lazy(() =>
  import('@/roles/admin/views/AdminDashboard').then((m) => ({ default: m.AdminDashboard })),
);
const ArtistDeskView = lazy(() =>
  import('@/roles/artist/views/ArtistDeskView').then((m) => ({ default: m.ArtistDeskView })),
);
const LettererDeskView = lazy(() => import('@/roles/letterer/views/LettererDeskView'));

function LettererTranslationRedirect() {
  const { workspaceId = '', seriesId = '', chapterId = '', lang } = useParams();
  const [searchParams] = useSearchParams();
  const page = Number(searchParams.get('page'));
  return (
    <Navigate
      replace
      to={buildLettererDeskUrl(workspaceId, seriesId, {
        chapterId,
        lang,
        page: Number.isInteger(page) && page > 0 ? page : null,
      })}
    />
  );
}

function EditorTranslationRedirect() {
  const { workspaceId = '', seriesId = '', chapterId = '', lang = '' } = useParams();
  const [searchParams] = useSearchParams();
  return (
    <Navigate
      replace
      to={buildEditorTranslationReviewUrl(
        workspaceId,
        seriesId,
        chapterId,
        lang,
        searchParams.get('page'),
      )}
    />
  );
}
const TranslationDeskView = lazy(
  () => import('@/shared/features/language-edition/TranslationDeskView'),
);
const ArtistChapterSelectionView = lazy(() =>
  import('@/roles/artist/views/ArtistChapterSelectionView').then((m) => ({
    default: m.ArtistChapterSelectionView,
  })),
);
const ReviewView = lazy(() =>
  import('@/roles/editor/views/ReviewView').then((m) => ({ default: m.ReviewView })),
);
const EditorSeriesDashboardView = lazy(
  () => import('@/roles/editor/views/dashboard/EditorSeriesDashboardView'),
);
const EditorChapterDashboardView = lazy(
  () => import('@/roles/editor/views/dashboard/EditorChapterDashboardView'),
);
const EditorStudioOverview = lazy(() =>
  import('@/roles/editor/views/studio/EditorStudioOverview').then((m) => ({
    default: m.EditorStudioOverview,
  })),
);
const EditorReviewQueueView = lazy(() =>
  import('@/roles/editor/views/studio/EditorReviewQueueView').then((m) => ({
    default: m.EditorReviewQueueView,
  })),
);
const EditorDeskView = lazy(() =>
  import('@/roles/editor/views/EditorDeskView').then((m) => ({ default: m.EditorDeskView })),
);
const ChapterScrollReviewView = lazy(() =>
  import('@/roles/editor/views/scroll-review/ChapterScrollReviewView').then((m) => ({
    default: m.ChapterScrollReviewView,
  })),
);
const EditorScheduleView = lazy(() =>
  import('@/roles/editor/views/studio/EditorScheduleView').then((m) => ({
    default: m.EditorScheduleView,
  })),
);
const EditorSeriesOverview = lazy(() =>
  import('@/roles/editor/views/series/EditorSeriesOverview').then((m) => ({
    default: m.EditorSeriesOverview,
  })),
);
const EditorSeriesCrewView = lazy(() =>
  import('@/roles/editor/views/series/EditorSeriesCrewView').then((m) => ({
    default: m.EditorSeriesCrewView,
  })),
);
const EditorSeriesBibleView = lazy(() =>
  import('@/roles/editor/views/series/EditorSeriesBibleView').then((m) => ({
    default: m.EditorSeriesBibleView,
  })),
);
const EditorChapterProductionView = lazy(() =>
  import('@/roles/editor/views/production/EditorChapterProductionView').then((m) => ({
    default: m.EditorChapterProductionView,
  })),
);
const TaskBoard = lazy(() => import('@/shared/features/task-board/TaskBoard'));
const ScriptReviewView = lazy(() =>
  import('@/roles/editor/views/ScriptReviewView').then((m) => ({ default: m.ScriptReviewView })),
);
const WriterChapterReaderView = lazy(() =>
  import('@/roles/writer/views/WriterChapterReaderView').then((m) => ({
    default: m.WriterChapterReaderView,
  })),
);
const ProducerChapterReaderView = lazy(() =>
  import('@/roles/producer/views/ProducerChapterReaderView').then((m) => ({
    default: m.ProducerChapterReaderView,
  })),
);
const SeriesReaderView = lazy(() =>
  import('@/shared/features/series-reader/SeriesReaderView').then((m) => ({
    default: m.SeriesReaderView,
  })),
);
const SeriesRevenueView = lazy(() =>
  import('@/roles/producer/views/SeriesRevenueView').then((m) => ({
    default: m.SeriesRevenueView,
  })),
);
const NotificationCenterView = lazy(() =>
  import('@/shared/views/NotificationCenterView').then((m) => ({
    default: m.NotificationCenterView,
  })),
);
const PublicCatalogView = lazy(() =>
  import('@/roles/reader/views/PublicCatalogView').then((m) => ({ default: m.PublicCatalogView })),
);
const SeriesDetailView = lazy(() =>
  import('@/roles/reader/views/SeriesDetailView').then((m) => ({ default: m.SeriesDetailView })),
);
const ReaderChapterView = lazy(() =>
  import('@/roles/reader/views/ReaderChapterView').then((m) => ({ default: m.ReaderChapterView })),
);
const ReaderWalletView = lazy(() =>
  import('@/roles/reader/views/ReaderWalletView').then((m) => ({ default: m.ReaderWalletView })),
);
const ReaderLibraryView = lazy(() =>
  import('@/roles/reader/views/ReaderLibraryView').then((m) => ({ default: m.ReaderLibraryView })),
);
const ReaderPricingView = lazy(() =>
  import('@/roles/reader/views/ReaderPricingView').then((m) => ({
    default: m.ReaderPricingView,
  })),
);
const StudioWelcomeView = lazy(() =>
  import('@/roles/reader/views/StudioWelcomeView').then((m) => ({ default: m.StudioWelcomeView })),
);
const ReaderNotificationsView = lazy(() =>
  import('@/roles/reader/views/ReaderNotificationsView').then((m) => ({
    default: m.ReaderNotificationsView,
  })),
);
const PublicPreviewView = lazy(() =>
  import('@/roles/reader/views/PublicPreviewView').then((m) => ({ default: m.PublicPreviewView })),
);
import { LandingPageView } from '@/roles/guest/views/LandingPageView';
import { TermsPage } from '@/roles/guest/landing/studio/TermsPage';
const MyWorkHubView = lazy(() =>
  import('@/shared/views/MyWorkHubView').then((m) => ({ default: m.MyWorkHubView })),
);
const WorkspaceListView = lazy(() =>
  import('@/shared/views/WorkspaceListView').then((m) => ({ default: m.WorkspaceListView })),
);
const StudioResourcesView = lazy(() =>
  import('@/shared/views/StudioResourcesView').then((m) => ({ default: m.StudioResourcesView })),
);
const UserProfileView = lazy(() =>
  import('@/shared/views/UserProfileView').then((m) => ({ default: m.UserProfileView })),
);
const SeriesBibleView = lazy(() =>
  import('@/shared/features/series-bible/SeriesBibleView').then((m) => ({
    default: m.SeriesBibleView,
  })),
);

function SeriesBibleRoute({
  onSelectSeries,
  ...props
}: React.ComponentProps<typeof SeriesBibleView>) {
  const [params, setParams] = useSearchParams();
  const { workspaceId, seriesId } = useParams();
  const navigate = useNavigate();
  const selectSeries = React.useCallback(
    (project: MangaProject) => {
      onSelectSeries?.(project);
      if (workspaceId) navigate(buildSeriesPath(workspaceId, project.id, 'bible'));
    },
    [navigate, onSelectSeries, workspaceId],
  );
  const editor = props.workspaceRole === 'EDITOR';
  if ((editor || props.workspaceRole === 'LETTERER') && !params.get('entityId')) {
    return <EditorSeriesBibleView workspaceRole={props.workspaceRole} readOnly={!editor} />;
  }
  return (
    <SeriesBibleView
      key={seriesId}
      {...props}
      workspaceId={workspaceId}
      seriesId={seriesId}
      onSelectSeries={selectSeries}
      onCloseWorkbench={
        params.has('entityId')
          ? () => {
              const next = new URLSearchParams(params);
              next.delete('entityId');
              next.delete('revisionId');
              setParams(next, { replace: true });
            }
          : undefined
      }
    />
  );
}
const MyWorkView = lazy(() =>
  import('@/shared/features/collaboration/MyWorkView').then((m) => ({ default: m.MyWorkView })),
);
const SeriesOverviewView = lazy(() =>
  import('@/roles/producer/views/SeriesOverviewView').then((m) => ({
    default: m.SeriesOverviewView,
  })),
);
const StudioScheduleView = lazy(() =>
  import('@/roles/producer/views/StudioScheduleView').then((m) => ({
    default: m.StudioScheduleView,
  })),
);
const StudioMembersView = lazy(() =>
  import('@/roles/producer/views/StudioMembersView').then((m) => ({
    default: m.StudioMembersView,
  })),
);
const SeriesCrewView = lazy(() =>
  import('@/roles/producer/views/SeriesCrewView').then((m) => ({
    default: m.SeriesCrewView,
  })),
);
const ProducerReaderStatsView = lazy(() =>
  import('@/roles/producer/views/ProducerReaderStatsView').then((m) => ({
    default: m.ProducerReaderStatsView,
  })),
);
const StudioRevenueView = lazy(() =>
  import('@/roles/producer/views/StudioRevenueView').then((m) => ({
    default: m.StudioRevenueView,
  })),
);
const StudioSettingsView = lazy(() =>
  import('@/roles/producer/views/StudioSettingsView').then((m) => ({
    default: m.StudioSettingsView,
  })),
);
const SeriesSettingsView = lazy(() =>
  import('@/roles/producer/views/SeriesSettingsView').then((m) => ({
    default: m.SeriesSettingsView,
  })),
);
const ReaderStatsView = lazy(() =>
  import('@/shared/views/ReaderStatsView').then((m) => ({ default: m.ReaderStatsView })),
);
const PublisherRevenueView = lazy(() =>
  import('@/roles/publisher/views/PublisherRevenueView').then((m) => ({
    default: m.PublisherRevenueView,
  })),
);
const PublisherSeriesInsightsView = lazy(() =>
  import('@/roles/publisher/views/PublisherSeriesInsightsView').then((m) => ({
    default: m.PublisherSeriesInsightsView,
  })),
);
const PublisherChapterManageView = lazy(() =>
  import('@/roles/publisher/views/PublisherChapterManageView').then((m) => ({
    default: m.PublisherChapterManageView,
  })),
);
const PublisherDeskView = lazy(() =>
  import('@/roles/publisher/views/PublisherDeskView').then((m) => ({
    default: m.PublisherDeskView,
  })),
);
const PublisherSeriesCatalogView = lazy(() =>
  import('@/roles/publisher/views/PublisherSeriesCatalogView').then((m) => ({
    default: m.PublisherSeriesCatalogView,
  })),
);
const PublisherSeriesDetailView = lazy(() =>
  import('@/roles/publisher/views/PublisherSeriesDetailView').then((m) => ({
    default: m.PublisherSeriesDetailView,
  })),
);
const PublisherBankSettingsView = lazy(() =>
  import('@/roles/publisher/views/PublisherBankSettingsView').then((m) => ({
    default: m.PublisherBankSettingsView,
  })),
);
const ScriptEditorView = lazy(() =>
  import('@/roles/writer/views/ScriptEditorView').then((m) => ({
    default: m.default || m.ScriptEditorView,
  })),
);
const ScriptChapterSelectionView = lazy(() =>
  import('@/roles/writer/views/ScriptChapterSelectionView').then((m) => ({
    default: m.default || m.ScriptChapterSelectionView,
  })),
);
const LettererChapterSelectionView = lazy(() =>
  import('@/roles/letterer/views/LettererChapterSelectionView').then((m) => ({
    default: m.LettererChapterSelectionView,
  })),
);
const LettererChapterProductionView = lazy(() =>
  import('@/roles/letterer/views/production/LettererChapterProductionView').then((m) => ({
    default: m.LettererChapterProductionView,
  })),
);
const LettererStudioOverview = lazy(() =>
  import('@/roles/letterer/views/LettererStudioOverview').then((m) => ({
    default: m.LettererStudioOverview,
  })),
);
const LettererScheduleView = lazy(() =>
  import('@/roles/letterer/views/LettererScheduleView').then((m) => ({
    default: m.LettererScheduleView,
  })),
);
import {
  SystemRole,
  WorkspaceRole,
  WorkspaceDto,
  MangaProject,
  StudioMember,
  BibleEntity,
  getRoleFromToken,
} from '@/types';

/** Lazy route chunks: keeps Konva/editor code out of the Landing/Login bundle. */
import { RouteFallback } from '@/shared/components/RouteFallback';
export { RouteFallback };

export const PrivateRoute = ({
  isAuthenticated,
  children,
}: {
  isAuthenticated: boolean;
  children: React.ReactNode;
}) => {
  const location = useLocation();
  if (!isAuthenticated) {
    const redirectParam = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?redirect=${redirectParam}`} replace />;
  }
  return <>{children}</>;
};

/**
 * Độc giả không vào khu Studio (quyết định 2026-11-28): mọi route private ngoài `/catalog`
 * chuyển sang trang tương ứng của độc giả. Đang chờ landing-context thì chưa vẽ gì để không lộ khung Studio.
 */
export const ReaderGate = ({
  isReader,
  children,
}: {
  isReader: boolean | null;
  children: React.ReactNode;
}) => {
  const location = useLocation();
  if (isReader === null) return <RouteFallback />;
  if (isReader) return <Navigate to={readerPathFor(location.pathname)} replace />;
  return <>{children}</>;
};

export const AdminRoute = ({
  activeRoles,
  currentRole,
  children,
}: {
  activeRoles?: any[];
  currentRole?: any;
  children: React.ReactNode;
}) => {
  const verifiedRole = getRoleFromToken();
  const storedRole = typeof window !== 'undefined' ? localStorage.getItem('userRole') : null;
  const isAdmin =
    verifiedRole === 'ADMINISTRATOR' ||
    currentRole === 'ADMINISTRATOR' ||
    storedRole === 'ADMINISTRATOR';

  if (!isAdmin) {
    return <Navigate to='/workspaces' replace />;
  }
  return <>{children}</>;
};

export interface AppRoutesProps {
  isAuthenticated: boolean;
  defaultRedirectPath: string;
  handleSelectWorkspace: (ws: WorkspaceDto) => Promise<void>;
  currentUserInfo: {
    id?: string;
    name: string;
    email: string;
    role: SystemRole;
    canCreateStudio?: boolean;
    isTwoFactorEnabled?: boolean;
    avatarUrl?: string | null;
  } | null;
  firebaseUser: User | null;
  currentRole: SystemRole;
  currentWorkspaceRole: WorkspaceRole | null;
  activeProjectRoles: string[];
  activeWorkspace: WorkspaceDto | null;
  activeProject: MangaProject | null;
  setActiveProject: (p: MangaProject) => void;
  handleLogout: () => void;
  showToast: (title: string, desc: string) => void;
  setIsTwoFactorModalOpen: (open: boolean) => void;
  setIsChangePasswordModalOpen: (open: boolean) => void;
  setIsCommandPaletteOpen?: (open: boolean) => void;
  setIsAuditLogOpen?: (open: boolean) => void;
  members: StudioMember[];
  setMembers: React.Dispatch<React.SetStateAction<StudioMember[]>>;
  handleInviteMember: (m: StudioMember) => void;
  assistants: any[];
  provenanceLogs: any[];
  handleAddEntity: (e: BibleEntity) => void;
  isDevMode?: boolean;
  /** `customRedirect`: trang nối tiếp việc khách đang làm dở (vd mở khóa chương ở trang chủ). */
  onApiLoginSuccess?: (authResponse: any, customRedirect?: string) => void;
  onRegisterSuccess?: (authResponse: any, customRedirect?: string) => void;
  /** Độc giả (User không thuộc Studio, không được tạo Studio); null khi đang kiểm tra. */
  isReader: boolean | null;
  /** Độc giả vừa nhận lời mời vào Studio. */
  onReaderJoinedStudio: (invitation: PendingInvitation) => Promise<void>;
  /** Độc giả vừa mua gói mở Studio (D11), hoặc tài khoản đã có quyền tạo Studio. */
  onStudioUnlocked: () => Promise<void>;
}

const resolveUserAvatar = (
  currentUserInfo?: { avatarUrl?: string | null } | null,
  firebaseUser?: User | null,
): string | null => {
  if (currentUserInfo?.avatarUrl) return currentUserInfo.avatarUrl;
  try {
    const u = JSON.parse(localStorage.getItem('user') || '{}');
    if (u.avatarUrl) return u.avatarUrl;
    if (u.avatar) return u.avatar;
  } catch {
    // ignore
  }
  return firebaseUser?.photoURL || null;
};

export const AppRoutes: React.FC<AppRoutesProps> = ({
  isAuthenticated,
  defaultRedirectPath,
  handleSelectWorkspace,
  currentUserInfo,
  firebaseUser,
  currentRole,
  currentWorkspaceRole,
  activeProjectRoles,
  activeWorkspace,
  activeProject,
  setActiveProject,
  handleLogout,
  showToast,
  setIsTwoFactorModalOpen,
  setIsChangePasswordModalOpen,
  setIsCommandPaletteOpen,
  setIsAuditLogOpen,
  members,
  setMembers,
  handleInviteMember,
  assistants,
  provenanceLogs,
  handleAddEntity,
  isDevMode = false,
  onApiLoginSuccess,
  onRegisterSuccess,
  isReader,
  onReaderJoinedStudio,
  onStudioUnlocked,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();

  const appCurrentUser = {
    name:
      currentUserInfo?.name ||
      firebaseUser?.displayName ||
      firebaseUser?.email?.split('@')[0] ||
      'Tatsuki F.',
    role: currentRole,
    workspaceRole: currentWorkspaceRole,
    activeRoles: activeProjectRoles,
    avatarUrl: resolveUserAvatar(currentUserInfo, firebaseUser),
    avatarInitials: (currentUserInfo?.name || firebaseUser?.displayName || currentRole || 'U')
      .charAt(0)
      .toUpperCase(),
  };

  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route
          path='/'
          element={
            !isAuthenticated ? (
              <LandingPageView
                onLoginSuccess={onApiLoginSuccess}
                onRegisterSuccess={onRegisterSuccess}
              />
            ) : (
              <Navigate to={defaultRedirectPath} replace />
            )
          }
        />

        <Route path='/terms' element={<TermsPage />} />

        <Route
          path='/login'
          element={
            !isAuthenticated ? (
              <AuthLayout mode='login'>
                <LoginPage onLoginSuccess={(res) => onApiLoginSuccess?.(res)} />
              </AuthLayout>
            ) : (
              <Navigate to={defaultRedirectPath} replace />
            )
          }
        />

        <Route
          path='/register'
          element={
            !isAuthenticated ? (
              <AuthLayout mode='register'>
                <RegisterPage onRegisterSuccess={(res) => onRegisterSuccess?.(res)} />
              </AuthLayout>
            ) : (
              <Navigate to={defaultRedirectPath} replace />
            )
          }
        />

        {/* CF5: Public Preview Link Route (No Auth Guard, No Bearer Header) */}
        <Route path='/review/invite/:token' element={<PublicPreviewView />} />
        <Route path='/preview/:token' element={<LegacyPreviewRedirect />} />

        {/* Trình đọc chương của độc giả: trang toàn màn hình riêng, không dùng header marketplace. */}
        <Route
          path='/catalog/read/:chapterId'
          element={
            <ReaderChapterView
              isSignedIn={isAuthenticated}
              onLogin={() =>
                navigate(
                  `/login?redirect=${encodeURIComponent(location.pathname + location.search)}`,
                )
              }
            />
          }
        />

        {/* Khu độc giả (marketplace). Catalog công khai cho khách (BR-24); hồ sơ & thông báo cần đăng nhập. */}
        <Route
          path='/catalog'
          element={
            <ReaderLayout
              userName={
                isAuthenticated
                  ? currentUserInfo?.name || firebaseUser?.displayName || undefined
                  : undefined
              }
              onLogin={() =>
                navigate(
                  `/login?redirect=${encodeURIComponent(location.pathname + location.search)}`,
                )
              }
              onLogout={handleLogout}
              onBackToStudio={
                isAuthenticated && isReader === false
                  ? () => navigate(defaultRedirectPath)
                  : undefined
              }
            />
          }
        >
          <Route index element={<PublicCatalogView />} />
          <Route path='series/:seriesId' element={<SeriesDetailView />} />
          <Route
            path='profile'
            element={
              <PrivateRoute isAuthenticated={isAuthenticated}>
                <main className='w-full flex-1'>
                  <UserProfileView
                    user={firebaseUser}
                    onLogout={handleLogout}
                    onShowToast={showToast}
                    twoFactorEnabled={currentUserInfo?.isTwoFactorEnabled}
                    onOpenChangePassword={() => setIsChangePasswordModalOpen(true)}
                    onOpenTwoFactor={() => setIsTwoFactorModalOpen(true)}
                    variant={isReader ? 'reader' : 'studio'}
                  />
                </main>
              </PrivateRoute>
            }
          />
          <Route
            path='wallet'
            element={
              <PrivateRoute isAuthenticated={isAuthenticated}>
                <ReaderWalletView />
              </PrivateRoute>
            }
          />
          <Route
            path='library'
            element={
              <PrivateRoute isAuthenticated={isAuthenticated}>
                <ReaderLibraryView />
              </PrivateRoute>
            }
          />
          <Route path='open-studio' element={<Navigate to='/catalog/pricing' replace />} />
          <Route
            path='pricing'
            element={
              <ReaderPricingView
                canCreateStudio={!!currentUserInfo?.canCreateStudio}
                onStudioUnlocked={onStudioUnlocked}
              />
            }
          />
          <Route
            path='notifications'
            element={
              <PrivateRoute isAuthenticated={isAuthenticated}>
                <ReaderNotificationsView onJoinedStudio={onReaderJoinedStudio} />
              </PrivateRoute>
            }
          />
          <Route
            path='welcome/:workspaceId'
            element={
              <PrivateRoute isAuthenticated={isAuthenticated}>
                <StudioWelcomeView />
              </PrivateRoute>
            }
          />
          <Route path='*' element={<Navigate to='/catalog' replace />} />
        </Route>

        <Route
          element={
            <PrivateRoute isAuthenticated={isAuthenticated}>
              <ReaderGate isReader={isReader}>
                <Outlet />
              </ReaderGate>
            </PrivateRoute>
          }
        >
          <Route
            path='workspaces'
            element={
              currentRole === 'PUBLISHER' ? (
                <Navigate to='/publisher/series' replace />
              ) : (
                <div className='relative h-screen w-full overflow-y-auto custom-scrollbar bg-[#FAF8F4]'>
                  <WorkspaceListView
                    onSelectWorkspace={handleSelectWorkspace}
                    currentUser={{
                      name:
                        currentUserInfo?.name ||
                        firebaseUser?.displayName ||
                        firebaseUser?.email?.split('@')[0] ||
                        'User',
                      email: currentUserInfo?.email || firebaseUser?.email || '',
                      role: currentRole,
                      avatarUrl: resolveUserAvatar(currentUserInfo, firebaseUser),
                      canCreateStudio: currentUserInfo?.canCreateStudio,
                    }}
                    onLogout={handleLogout}
                  />
                </div>
              )
            }
          />

          {/* D12: kho tài nguyên Producer (dung lượng + token mua một lần) chia cho từng Studio */}
          <Route
            path='workspaces/resources'
            element={
              currentRole === 'PUBLISHER' ? (
                <Navigate to='/publisher/series' replace />
              ) : (
                <div className='h-screen w-full overflow-y-auto custom-scrollbar bg-[#FAF8F4]'>
                  <StudioResourcesView />
                </div>
              )
            }
          />

          {/* UIQ-11q: việc của tôi xuyên mọi Studio */}
          <Route
            path='my-work'
            element={
              <MyWorkHubView
                currentUser={{
                  name:
                    currentUserInfo?.name ||
                    firebaseUser?.displayName ||
                    firebaseUser?.email?.split('@')[0] ||
                    'User',
                  role: currentRole,
                  avatarUrl: resolveUserAvatar(currentUserInfo, firebaseUser),
                }}
                onLogout={handleLogout}
              />
            }
          />

          <Route
            element={
              <AppShell
                currentUser={appCurrentUser}
                activeWorkspace={activeWorkspace}
                activeSeries={activeProject}
                aiState='active'
                onLogout={handleLogout}
                onOpenTwoFactor={() => setIsTwoFactorModalOpen(true)}
                onOpenChangePassword={() => setIsChangePasswordModalOpen(true)}
                onOpenCommandPalette={() => setIsCommandPaletteOpen?.(true)}
                onOpenActivityHistory={() => setIsAuditLogOpen?.(true)}
                onOpenNotifications={() => navigate('/notifications')}
                onSelectSeries={(newSeriesId) => {
                  seriesService
                    .getSeriesById(newSeriesId)
                    .then((series) => {
                      const adapted: MangaProject = {
                        id: series.id,
                        title: series.title,
                        subtitle: series.synopsis || '',
                        arc: 'Arc 01',
                        chapter: 1,
                        format: series.format || 'B5 Tankōbon Master (600 DPI)',
                        status: 'In Production',
                        genres: [series.genre || 'Manga'],
                        coverStyle: 'halftone-cyber',
                        coverText: series.title,
                        tagline: series.synopsis || 'Studio Production',
                        lastUpdated: new Date(series.createdAt).toLocaleDateString(),
                      };
                      setActiveProject(adapted);
                    })
                    .catch((err) => console.warn('Failed to load series on select:', err));
                }}
              />
            }
          >
            <Route path='workspaces/:workspaceId'>
              <Route
                index
                element={
                  <StudioWorkspaceIndex
                    currentWorkspaceRole={currentWorkspaceRole}
                    activeProjectRoles={activeProjectRoles}
                    currentRole={currentRole}
                  />
                }
              />
              <Route
                path='overview'
                element={
                  resolveCurrentWorkspaceRole(
                    currentWorkspaceRole,
                    activeProjectRoles,
                    currentRole,
                  ) === 'EDITOR' ? (
                    <RequireWorkspaceRole
                      allowedRoles={['EDITOR']}
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeRoles={activeProjectRoles}
                    >
                      <EditorStudioOverview
                        currentUserId={currentUserInfo?.id}
                        currentUserName={currentUserInfo?.name}
                        workspaceRole={currentWorkspaceRole}
                      />
                    </RequireWorkspaceRole>
                  ) : resolveCurrentWorkspaceRole(
                      currentWorkspaceRole,
                      activeProjectRoles,
                      currentRole,
                    ) === 'LETTERER' ? (
                    <RequireWorkspaceRole
                      allowedRoles={['LETTERER']}
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeRoles={activeProjectRoles}
                    >
                      <LettererStudioOverview />
                    </RequireWorkspaceRole>
                  ) : (
                    <ProducerStudioHome
                      effectiveRole={resolveCurrentWorkspaceRole(
                        currentWorkspaceRole,
                        activeProjectRoles,
                        currentRole,
                      )}
                      currentRole={currentRole}
                    />
                  )
                }
              />
              <Route
                path='review-queue'
                element={
                  <RequireWorkspaceRole
                    allowedRoles={['EDITOR']}
                    currentWorkspaceRole={currentWorkspaceRole}
                    currentRole={currentRole}
                    activeRoles={activeProjectRoles}
                  >
                    <EditorReviewQueueView
                      currentUserId={currentUserInfo?.id}
                      workspaceRole={currentWorkspaceRole}
                    />
                  </RequireWorkspaceRole>
                }
              />
              <Route path='series' element={<Navigate to='..' replace />} />
              <Route
                path='schedule'
                element={
                  resolveCurrentWorkspaceRole(
                    currentWorkspaceRole,
                    activeProjectRoles,
                    currentRole,
                  ) === 'EDITOR' ? (
                    <RequireWorkspaceRole
                      allowedRoles={['EDITOR']}
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeRoles={activeProjectRoles}
                    >
                      <EditorScheduleView
                        currentUserId={currentUserInfo?.id}
                        workspaceRole={currentWorkspaceRole}
                      />
                    </RequireWorkspaceRole>
                  ) : resolveCurrentWorkspaceRole(
                      currentWorkspaceRole,
                      activeProjectRoles,
                      currentRole,
                    ) === 'LETTERER' ? (
                    <RequireWorkspaceRole
                      allowedRoles={['LETTERER']}
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeRoles={activeProjectRoles}
                    >
                      <LettererScheduleView />
                    </RequireWorkspaceRole>
                  ) : (
                    <RequireWorkspaceRole
                      allowedRoles={['PRODUCER', 'ADMINISTRATOR']}
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeRoles={activeProjectRoles}
                    >
                      <StudioScheduleView />
                    </RequireWorkspaceRole>
                  )
                }
              />
              <Route
                path='board'
                element={
                  <RequireWorkspaceRole
                    allowedRoles={['PRODUCER', 'EDITOR']}
                    currentWorkspaceRole={currentWorkspaceRole}
                    currentRole={currentRole}
                    activeRoles={activeProjectRoles}
                  >
                    <TaskBoard
                      scope='studio'
                      viewerRole={resolveCurrentWorkspaceRole(
                        currentWorkspaceRole,
                        activeProjectRoles,
                        currentRole,
                      )}
                    />
                  </RequireWorkspaceRole>
                }
              />
              <Route
                path='members'
                element={
                  resolveCurrentWorkspaceRole(
                    currentWorkspaceRole,
                    activeProjectRoles,
                    currentRole,
                  ) === 'EDITOR' ? (
                    <Navigate to='..?tab=members' replace />
                  ) : (
                    <RequireWorkspaceRole
                      allowedRoles={['PRODUCER', 'ADMINISTRATOR']}
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeRoles={activeProjectRoles}
                    >
                      <StudioMembersView />
                    </RequireWorkspaceRole>
                  )
                }
              />
              <Route
                path='settings'
                element={
                  <RequireWorkspaceRole
                    allowedRoles={['PRODUCER', 'ADMINISTRATOR']}
                    currentWorkspaceRole={currentWorkspaceRole}
                    currentRole={currentRole}
                    activeRoles={activeProjectRoles}
                  >
                    <StudioSettingsView />
                  </RequireWorkspaceRole>
                }
              />
              <Route
                path='revenue'
                element={
                  <RequireWorkspaceRole
                    allowedRoles={['PRODUCER', 'ADMINISTRATOR']}
                    currentWorkspaceRole={currentWorkspaceRole}
                    currentRole={currentRole}
                    activeRoles={activeProjectRoles}
                  >
                    <StudioRevenueView />
                  </RequireWorkspaceRole>
                }
              />
              <Route path='reader-stats' element={<Navigate to='../revenue' replace />} />
              <Route path='payments' element={<Navigate to='../revenue' replace />} />

              <Route path='series/:seriesId'>
                <Route
                  index
                  element={
                    <SeriesIndexRedirect
                      currentWorkspaceRole={currentWorkspaceRole}
                      activeProjectRoles={activeProjectRoles}
                      currentRole={currentRole}
                    />
                  }
                />
                <Route
                  path='overview'
                  element={
                    resolveCurrentWorkspaceRole(
                      currentWorkspaceRole,
                      activeProjectRoles,
                      currentRole,
                    ) === 'EDITOR' ? (
                      <RequireWorkspaceRole
                        allowedRoles={['EDITOR']}
                        currentWorkspaceRole={currentWorkspaceRole}
                        currentRole={currentRole}
                        activeRoles={activeProjectRoles}
                      >
                        <EditorSeriesScreen
                          screen='overview'
                          currentWorkspaceRole={currentWorkspaceRole}
                          activeProjectRoles={activeProjectRoles}
                          currentRole={currentRole}
                        />
                      </RequireWorkspaceRole>
                    ) : (
                      <RequireWorkspaceRole
                        allowedRoles={['PRODUCER', 'ADMINISTRATOR']}
                        currentWorkspaceRole={currentWorkspaceRole}
                        currentRole={currentRole}
                        activeRoles={activeProjectRoles}
                      >
                        <SeriesOverviewView />
                      </RequireWorkspaceRole>
                    )
                  }
                />
                <Route path='dashboard' element={<Navigate to='../overview' replace />} />
                <Route
                  path='production'
                  element={
                    resolveCurrentWorkspaceRole(
                      currentWorkspaceRole,
                      activeProjectRoles,
                      currentRole,
                    ) === 'LETTERER' ? (
                      <RequireWorkspaceRole
                        allowedRoles={['LETTERER']}
                        currentWorkspaceRole={currentWorkspaceRole}
                        currentRole={currentRole}
                        activeRoles={activeProjectRoles}
                      >
                        <LettererChapterProductionView />
                      </RequireWorkspaceRole>
                    ) : resolveCurrentWorkspaceRole(
                        currentWorkspaceRole,
                        activeProjectRoles,
                        currentRole,
                      ) === 'EDITOR' ? (
                      <RequireWorkspaceRole
                        allowedRoles={['EDITOR']}
                        currentWorkspaceRole={currentWorkspaceRole}
                        currentRole={currentRole}
                        activeRoles={activeProjectRoles}
                      >
                        <ProductionRoleRouter
                          currentWorkspaceRole={currentWorkspaceRole}
                          activeProjectRoles={activeProjectRoles}
                          currentRole={currentRole}
                        />
                      </RequireWorkspaceRole>
                    ) : (
                      <ProductionRoleDispatcher
                        currentWorkspaceRole={currentWorkspaceRole}
                        currentRole={currentRole}
                        activeRoles={activeProjectRoles}
                        onShowToast={showToast}
                        currentUserId={currentUserInfo?.id}
                      />
                    )
                  }
                />
                <Route
                  path='chapters'
                  element={
                    <RequireWorkspaceRole
                      allowedRoles={['PRODUCER', 'ARTIST', 'LETTERER', 'EDITOR']}
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeRoles={activeProjectRoles}
                    >
                      <ProducerChapterManagementView
                        workspaceRole={currentWorkspaceRole}
                        onShowToast={showToast}
                      />
                    </RequireWorkspaceRole>
                  }
                />
                <Route
                  path='workspace'
                  element={
                    <RequireWorkspaceRole
                      allowedRoles={['PRODUCER', 'ARTIST', 'LETTERER', 'EDITOR']}
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeRoles={activeProjectRoles}
                    >
                      <WorkspaceView
                        currentUserRole={currentWorkspaceRole}
                        systemRole={currentRole}
                        userRoles={activeProjectRoles}
                        currentUserId={currentUserInfo?.id}
                        onShowToast={showToast}
                      />
                    </RequireWorkspaceRole>
                  }
                />
                <Route
                  path='bible'
                  element={
                    <RequireWorkspaceRole
                      allowedRoles={['PRODUCER', 'WRITER', 'ARTIST', 'LETTERER', 'EDITOR']}
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeRoles={activeProjectRoles}
                    >
                      <SeriesBibleRoute
                        workspaceRole={resolveCurrentWorkspaceRole(
                          currentWorkspaceRole,
                          activeProjectRoles,
                          currentRole,
                        )}
                        activeProject={activeProject}
                        currentUserId={currentUserInfo?.id}
                        onAddEntity={handleAddEntity}
                        onSelectSeries={setActiveProject}
                        onEditEntity={(e) =>
                          showToast(
                            'Series Bible',
                            t('navigation.app.openEntityDetail', { name: e.name }),
                          )
                        }
                        onShowToast={showToast}
                      />
                    </RequireWorkspaceRole>
                  }
                />
                <Route
                  path='crew'
                  element={
                    resolveCurrentWorkspaceRole(
                      currentWorkspaceRole,
                      activeProjectRoles,
                      currentRole,
                    ) === 'EDITOR' ? (
                      <RequireWorkspaceRole
                        allowedRoles={['EDITOR']}
                        currentWorkspaceRole={currentWorkspaceRole}
                        currentRole={currentRole}
                        activeRoles={activeProjectRoles}
                      >
                        <EditorSeriesScreen
                          screen='crew'
                          currentWorkspaceRole={currentWorkspaceRole}
                          activeProjectRoles={activeProjectRoles}
                          currentRole={currentRole}
                        />
                      </RequireWorkspaceRole>
                    ) : (
                      <RequireWorkspaceRole
                        allowedRoles={['PRODUCER', 'ADMINISTRATOR']}
                        currentWorkspaceRole={currentWorkspaceRole}
                        currentRole={currentRole}
                        activeRoles={activeProjectRoles}
                      >
                        <SeriesCrewView />
                      </RequireWorkspaceRole>
                    )
                  }
                />
                <Route
                  path='my-work'
                  element={
                    <RequireWorkspaceRole
                      allowedRoles={['WRITER', 'ARTIST', 'LETTERER', 'EDITOR']}
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeRoles={activeProjectRoles}
                    >
                      <MyWorkView
                        currentUserId={currentUserInfo?.id}
                        workspaceRole={currentWorkspaceRole}
                        onShowToast={showToast}
                      />
                    </RequireWorkspaceRole>
                  }
                />
                <Route path='publishing' element={<Navigate to='../export' replace />} />
                <Route
                  path='export'
                  element={
                    <RequireWorkspaceRole
                      allowedRoles={['PRODUCER']}
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeRoles={activeProjectRoles}
                    >
                      <ExportView onShowToast={showToast} />
                    </RequireWorkspaceRole>
                  }
                />
                <Route
                  path='revenue'
                  element={
                    <RequireWorkspaceRole
                      allowedRoles={['PRODUCER']}
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeRoles={activeProjectRoles}
                    >
                      <SeriesRevenueView onShowToast={showToast} />
                    </RequireWorkspaceRole>
                  }
                />
                <Route
                  path='settings'
                  element={
                    <RequireWorkspaceRole
                      allowedRoles={['PRODUCER', 'ADMINISTRATOR']}
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeRoles={activeProjectRoles}
                    >
                      <SeriesSettingsView onShowToast={showToast} />
                    </RequireWorkspaceRole>
                  }
                />
                <Route
                  path='artist'
                  element={
                    <RequireWorkspaceRole
                      allowedRoles={['ARTIST', 'LETTERER', 'EDITOR']}
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeRoles={activeProjectRoles}
                    >
                      {resolveCurrentWorkspaceRole(
                        currentWorkspaceRole,
                        activeProjectRoles,
                        currentRole,
                      ) === 'ARTIST' ? (
                        <RoleChapterProductionView role='ARTIST' />
                      ) : (
                        <ArtistChapterSelectionView onShowToast={showToast} />
                      )}
                    </RequireWorkspaceRole>
                  }
                />
                <Route
                  path='script'
                  element={
                    <RequireWorkspaceRole
                      allowedRoles={['WRITER', 'EDITOR', 'ARTIST', 'LETTERER']}
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeRoles={activeProjectRoles}
                    >
                      <WriterScriptEntry
                        isWriter={
                          resolveCurrentWorkspaceRole(
                            currentWorkspaceRole,
                            activeProjectRoles,
                            currentRole,
                          ) === 'WRITER'
                        }
                      >
                        <ScriptChapterSelectionView
                          onShowToast={showToast}
                          workspaceRole={currentWorkspaceRole}
                        />
                      </WriterScriptEntry>
                    </RequireWorkspaceRole>
                  }
                />
                <Route
                  path='letterer'
                  element={
                    <RequireWorkspaceRole
                      allowedRoles={['LETTERER', 'ARTIST', 'EDITOR']}
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeRoles={activeProjectRoles}
                    >
                      {resolveCurrentWorkspaceRole(
                        currentWorkspaceRole,
                        activeProjectRoles,
                        currentRole,
                      ) === 'LETTERER' ? (
                        <LettererProductionRedirect />
                      ) : (
                        <LettererChapterSelectionView onShowToast={showToast} />
                      )}
                    </RequireWorkspaceRole>
                  }
                />

                {/* Review workspace stays in AppShell for Editor and Producer fallback (BR-06 / Gate 2). */}
                {/* Series editor/desk trỏ thẳng về review-queue (E02) */}
                <Route
                  path='editor/dashboard'
                  element={
                    <RequireWorkspaceRole
                      allowedRoles={['EDITOR', 'PRODUCER', 'ADMINISTRATOR']}
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeRoles={activeProjectRoles}
                    >
                      {resolveCurrentWorkspaceRole(
                        currentWorkspaceRole,
                        activeProjectRoles,
                        currentRole,
                      ) === 'EDITOR' ? (
                        <SeriesEditorDeskRedirect />
                      ) : (
                        <EditorSeriesDashboardView />
                      )}
                    </RequireWorkspaceRole>
                  }
                />
                {/* Legacy route redirects to review-queue for Editor */}
                <Route
                  path='editor/dashboard/:chapterId'
                  element={
                    <RequireWorkspaceRole
                      allowedRoles={['EDITOR', 'PRODUCER', 'ADMINISTRATOR']}
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeRoles={activeProjectRoles}
                    >
                      {resolveCurrentWorkspaceRole(
                        currentWorkspaceRole,
                        activeProjectRoles,
                        currentRole,
                      ) === 'EDITOR' ? (
                        <SeriesEditorDeskRedirect />
                      ) : (
                        <EditorChapterDashboardView />
                      )}
                    </RequireWorkspaceRole>
                  }
                />
                <Route
                  path='work'
                  element={
                    <RequireWorkspaceRole
                      allowedRoles={['PRODUCER', 'EDITOR', 'ADMINISTRATOR']}
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeRoles={activeProjectRoles}
                    >
                      <TaskBoard
                        scope='series'
                        viewerRole={resolveCurrentWorkspaceRole(
                          currentWorkspaceRole,
                          activeProjectRoles,
                          currentRole,
                        )}
                      />
                    </RequireWorkspaceRole>
                  }
                />
                <Route
                  path='editor/desk'
                  element={
                    <RequireWorkspaceRole
                      allowedRoles={['EDITOR', 'PRODUCER']}
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeRoles={activeProjectRoles}
                    >
                      {resolveCurrentWorkspaceRole(
                        currentWorkspaceRole,
                        activeProjectRoles,
                        currentRole,
                      ) === 'EDITOR' ? (
                        <SeriesEditorDeskRedirect />
                      ) : (
                        <EditorDeskView
                          currentUserId={currentUserInfo?.id}
                          workspaceRole={currentWorkspaceRole}
                          onShowToast={showToast}
                        />
                      )}
                    </RequireWorkspaceRole>
                  }
                />
                <Route path='editor/review-scroll' element={<SeriesEditorDeskRedirect />} />
                <Route
                  path='chapters/:chapterId/review/scroll'
                  element={
                    <RequireWorkspaceRole
                      allowedRoles={['EDITOR', 'PRODUCER', 'ADMINISTRATOR']}
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeRoles={activeProjectRoles}
                    >
                      {resolveCurrentWorkspaceRole(
                        currentWorkspaceRole,
                        activeProjectRoles,
                        currentRole,
                      ) === 'EDITOR' ? (
                        <EditorChapterReadRedirect />
                      ) : (
                        <ChapterScrollReviewView
                          currentUserId={currentUserInfo?.id}
                          onShowToast={showToast}
                        />
                      )}
                    </RequireWorkspaceRole>
                  }
                />
                <Route path='editor/bible' element={<Navigate to='../bible' replace />} />
                <Route
                  path='chapters/:chapterId/script/review'
                  element={
                    <RequireWorkspaceRole
                      allowedRoles={['EDITOR', 'PRODUCER', 'ARTIST', 'LETTERER', 'WRITER']}
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeRoles={activeProjectRoles}
                    >
                      <ScriptReviewView
                        currentUserId={currentUserInfo?.id}
                        workspaceRole={currentWorkspaceRole}
                        onShowToast={showToast}
                      />
                    </RequireWorkspaceRole>
                  }
                />
                <Route
                  path='read'
                  element={
                    <RequireWorkspaceRole
                      allowedRoles={['PRODUCER', 'EDITOR', 'WRITER']}
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeRoles={activeProjectRoles}
                    >
                      <SeriesReaderView
                        workspaceRole={currentWorkspaceRole}
                        onShowToast={showToast}
                      />
                    </RequireWorkspaceRole>
                  }
                />
                <Route
                  path='chapters/:chapterId/reader'
                  element={
                    <ChapterReaderRoleBoundary
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeProjectRoles={activeProjectRoles}
                    />
                  }
                />
                <Route
                  path='writer/chapters/:chapterId/reader'
                  element={
                    <ChapterReaderRoleBoundary
                      expectedRole='writer'
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeProjectRoles={activeProjectRoles}
                    >
                      <RequireWorkspaceRole
                        allowedRoles={['WRITER']}
                        currentWorkspaceRole={currentWorkspaceRole}
                        currentRole={currentRole}
                        activeRoles={activeProjectRoles}
                      >
                        <WriterChapterReaderView
                          currentUserId={currentUserInfo?.id}
                          onShowToast={showToast}
                        />
                      </RequireWorkspaceRole>
                    </ChapterReaderRoleBoundary>
                  }
                />
                <Route
                  path='editor/chapters/:chapterId/reader'
                  element={
                    <ChapterReaderRoleBoundary
                      expectedRole='editor'
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeProjectRoles={activeProjectRoles}
                    >
                      <RequireWorkspaceRole
                        allowedRoles={['EDITOR']}
                        currentWorkspaceRole={currentWorkspaceRole}
                        currentRole={currentRole}
                        activeRoles={activeProjectRoles}
                      >
                        <EditorChapterReadRedirect />
                      </RequireWorkspaceRole>
                    </ChapterReaderRoleBoundary>
                  }
                />
                <Route
                  path='producer/chapters/:chapterId/reader'
                  element={
                    <ChapterReaderRoleBoundary
                      expectedRole='producer'
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeProjectRoles={activeProjectRoles}
                    >
                      <RequireWorkspaceRole
                        allowedRoles={['PRODUCER']}
                        currentWorkspaceRole={currentWorkspaceRole}
                        currentRole={currentRole}
                        activeRoles={activeProjectRoles}
                      >
                        <ProducerChapterReaderView
                          currentUserId={currentUserInfo?.id}
                          onShowToast={showToast}
                        />
                      </RequireWorkspaceRole>
                    </ChapterReaderRoleBoundary>
                  }
                />
                <Route
                  path='review/:taskId'
                  element={
                    <RequireWorkspaceRole
                      allowedRoles={['EDITOR', 'PRODUCER', 'ARTIST', 'LETTERER', 'WRITER']}
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeRoles={activeProjectRoles}
                    >
                      <ReviewView
                        currentUserId={currentUserInfo?.id}
                        workspaceRole={currentWorkspaceRole}
                        onShowToast={showToast}
                      />
                    </RequireWorkspaceRole>
                  }
                />
                <Route
                  path='chapters/:chapterId/review/:taskId'
                  element={
                    <RequireWorkspaceRole
                      allowedRoles={['EDITOR', 'PRODUCER', 'ARTIST', 'LETTERER', 'WRITER']}
                      currentWorkspaceRole={currentWorkspaceRole}
                      currentRole={currentRole}
                      activeRoles={activeProjectRoles}
                    >
                      <ReviewView
                        currentUserId={currentUserInfo?.id}
                        workspaceRole={currentWorkspaceRole}
                        onShowToast={showToast}
                      />
                    </RequireWorkspaceRole>
                  }
                />
                <Route path='review' element={<Navigate to='../workspace' replace />} />
              </Route>
            </Route>

            <Route
              path='profile'
              element={
                <UserProfileView
                  activeWorkspaceId={activeWorkspace?.id}
                  user={firebaseUser}
                  onLogout={handleLogout}
                  onShowToast={showToast}
                  twoFactorEnabled={currentUserInfo?.isTwoFactorEnabled}
                  onOpenChangePassword={() => setIsChangePasswordModalOpen(true)}
                  onOpenTwoFactor={() => setIsTwoFactorModalOpen(true)}
                />
              }
            />
            <Route
              path='notifications'
              element={
                <NotificationCenterView
                  onNavigateToWorkspace={(workspaceId) => navigate(`/workspaces/${workspaceId}`)}
                />
              }
            />

            {/* Admin Portal: dùng chung AppShell (header + sidebar) như Publisher Portal */}
            <Route
              path='admin'
              element={
                <AdminRoute activeRoles={activeProjectRoles} currentRole={currentRole}>
                  <AdminDashboard />
                </AdminRoute>
              }
            />

            {/* Dedicated Top-Level Publisher Portal */}
            <Route
              path='publisher'
              element={
                <RequireWorkspaceRole
                  allowedRoles={['PUBLISHER']}
                  currentWorkspaceRole={currentWorkspaceRole}
                  currentRole={currentRole}
                  activeRoles={activeProjectRoles}
                />
              }
            >
              <Route index element={<Navigate to='series' replace />} />
              <Route
                path='series'
                element={<PublisherSeriesCatalogView onShowToast={showToast} />}
              />
              <Route
                path='series/:seriesId'
                element={<PublisherSeriesDetailView onShowToast={showToast} />}
              />
              <Route path='desk' element={<PublisherDeskView onShowToast={showToast} />} />
              {/* Doanh thu: Publisher quản lý tài khoản ngân hàng nền tảng (Q13), duyệt VietQR, giá theo ngôn ngữ */}
              <Route path='revenue' element={<PublisherRevenueView />} />
              <Route path='revenue/series/:seriesId' element={<PublisherSeriesInsightsView />} />
              <Route
                path='revenue/series/:seriesId/chapters/:chapterId'
                element={<PublisherChapterManageView />}
              />
              <Route
                path='revenue/payments'
                element={<PublisherBankSettingsView onShowToast={showToast} />}
              />
              <Route
                path='revenue/workspaces/:workspaceId/dashboard'
                element={<ReaderStatsView />}
              />
              <Route
                path='revenue/workspaces/:workspaceId'
                element={<PublisherBankSettingsView onShowToast={showToast} />}
              />
            </Route>
          </Route>

          {/* FOCUSED STUDIO WORKSPACE ROUTES: authoring canvases only.
              Producer and Editor review screens stay in AppShell so their navigation is continuous. */}
          <Route
            element={
              <FocusWorkspaceLayout
                currentUser={appCurrentUser}
                activeWorkspace={activeWorkspace}
                activeSeries={activeProject}
                onLogout={handleLogout}
              />
            }
          >
            <Route path='workspaces/:workspaceId/series/:seriesId'>
              {/* Artist Desk routes: ARTIST, LETTERER, EDITOR */}
              <Route
                element={
                  <RequireWorkspaceRole
                    allowedRoles={['ARTIST', 'LETTERER', 'EDITOR']}
                    currentWorkspaceRole={currentWorkspaceRole}
                    currentRole={currentRole}
                    activeRoles={activeProjectRoles}
                  />
                }
              >
                <Route
                  path='artist/desk'
                  element={
                    resolveCurrentWorkspaceRole(
                      currentWorkspaceRole,
                      activeProjectRoles,
                      currentRole,
                    ) === 'LETTERER' ? (
                      <LettererDeskRedirect />
                    ) : (
                      <ArtistDeskView workspaceRole={currentWorkspaceRole} />
                    )
                  }
                />
              </Route>

              {/* L09: bàn chữ riêng của Letterer (BR-31: dùng chung logic đặt chữ với bàn vẽ) */}
              <Route
                element={
                  <RequireWorkspaceRole
                    allowedRoles={['LETTERER', 'ARTIST']}
                    currentWorkspaceRole={currentWorkspaceRole}
                    currentRole={currentRole}
                    activeRoles={activeProjectRoles}
                  />
                }
              >
                <Route
                  path='letterer/desk'
                  element={<LettererDeskView workspaceRole={currentWorkspaceRole} />}
                />
              </Route>

              {/* BR-34: màn dịch ấn bản rẽ nhánh — quyền ghi do BE kiểm (người được giao / Producer) */}
              <Route
                element={
                  <RequireWorkspaceRole
                    allowedRoles={[
                      'PRODUCER',
                      'WRITER',
                      'ARTIST',
                      'LETTERER',
                      'EDITOR',
                      'ADMINISTRATOR',
                    ]}
                    currentWorkspaceRole={currentWorkspaceRole}
                    currentRole={currentRole}
                    activeRoles={activeProjectRoles}
                  />
                }
              >
                <Route
                  path='chapters/:chapterId/translate/:lang'
                  element={
                    resolveCurrentWorkspaceRole(
                      currentWorkspaceRole,
                      activeProjectRoles,
                      currentRole,
                    ) === 'LETTERER' ? (
                      <LettererTranslationRedirect />
                    ) : resolveCurrentWorkspaceRole(
                        currentWorkspaceRole,
                        activeProjectRoles,
                        currentRole,
                      ) === 'EDITOR' ? (
                      <EditorTranslationRedirect />
                    ) : (
                      <TranslationDeskView
                        workspaceRole={currentWorkspaceRole}
                        userRoles={activeProjectRoles}
                        onShowToast={showToast}
                      />
                    )
                  }
                />
              </Route>

              {/* Script Editor routes: WRITER, EDITOR, ARTIST, LETTERER, ADMINISTRATOR */}
              <Route
                element={
                  <RequireWorkspaceRole
                    allowedRoles={['WRITER', 'EDITOR', 'ARTIST', 'LETTERER']}
                    currentWorkspaceRole={currentWorkspaceRole}
                    currentRole={currentRole}
                    activeRoles={activeProjectRoles}
                  />
                }
              >
                <Route
                  path='script/editor'
                  element={
                    <ScriptEditorView
                      currentUserId={currentUserInfo?.id}
                      onShowToast={showToast}
                      workspaceRole={currentWorkspaceRole}
                    />
                  }
                />
              </Route>
            </Route>
          </Route>

          <Route path='*' element={<Navigate to={defaultRedirectPath} replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
};
