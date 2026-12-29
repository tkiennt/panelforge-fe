import React, { createContext, lazy, Suspense, useContext } from 'react';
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
import { safeRedirectTarget } from '@/roles/guest/redirectTarget';
import { RequireWorkspaceRole } from './RequireWorkspaceRole';
import { isAdminRole, resolveCurrentWorkspaceRole } from './workspaceRoleGuard';
import { ByRole, CanonicalBibleParams, LegacyRedirect, StudioAdminGate } from './legacyRedirects';
import {
  fromChapterManagement,
  fromChapterReader,
  fromEditorDesk,
  fromExport,
  fromProductionWorkspace,
  fromScriptReview,
  fromScrollReview,
  fromSeriesReview,
  isSystemAdmin,
  needsStudioHomeRedirect,
  toContributorChapter,
  toProductionTab,
  fromEditorStudioBoard,
  fromSeriesWorkBoard,
  toSeriesCrewDialog,
  toSeriesSubPath,
  toStudioBoard,
  toStudioHome,
  toWriterScript,
  useEffectiveRole,
  type RouteRoleProps,
} from './legacyRedirectTargets';
import { readerPathFor } from './readerAccount';
import type { PendingInvitation } from '@/shared/views/WorkspaceShelfSections';
import { ReaderLayout } from '@/roles/reader/layout/ReaderLayout';
import { NotFoundView } from './NotFoundView';
import { getRoleDefaultPath, getSeriesLandingPath } from '@/roles/roles';
import {
  buildLettererDeskUrl,
  buildEditorTranslationReviewUrl,
  buildSeriesPath,
  buildWorkspacePath,
} from './routePaths';
import { useTranslation } from '@/lib/i18n';
import { Alert, Button } from '@/shared/ui';
import { IS_UI_KIT_SWITCH_ENABLED } from './uiKit';

const UiGalleryView =
  import.meta.env.DEV && IS_UI_KIT_SWITCH_ENABLED
    ? lazy(() => import('./dev/UiGalleryView'))
    : null;

/** Link cũ /preview/:token → /review/invite/:token (cùng định dạng route với Mobile). */
const LegacyPreviewRedirect: React.FC = () => {
  const { token = '' } = useParams<{ token: string }>();
  return <Navigate to={`/review/invite/${encodeURIComponent(token)}`} replace />;
};

const SeriesEntryNotice: React.FC<{ unavailable?: boolean }> = ({ unavailable }) => {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <div className='mx-auto max-w-2xl p-6'>
      <Alert
        tone='warning'
        title={t(
          unavailable ? 'navigation.guard.seriesUnavailable' : 'navigation.guard.noSeriesRole',
        )}
      />
      <Button
        variant='secondary'
        className='mt-4'
        onClick={() => navigate(workspaceId ? buildWorkspacePath(workspaceId) : '/workspaces')}
      >
        {t('navigation.guard.backToStudio')}
      </Button>
    </div>
  );
};

/** Điểm đáp khi mở series, theo khe việc (Admin đã bị StudioAdminGate đưa về `/admin`). */
const SeriesIndexRedirect: React.FC<
  RouteRoleProps & { verifiedSeriesRole?: WorkspaceRole | null; seriesUnavailable?: boolean }
> = ({ verifiedSeriesRole, seriesUnavailable, ...roleProps }) => {
  const { workspaceId, seriesId } = useParams<{ workspaceId: string; seriesId: string }>();
  const fallbackRole = useEffectiveRole(roleProps);
  if (roleProps.roleResolved === false) return <RouteFallback />;
  // Spec Q44: Publisher là vai cấp Studio, không có vai Series.
  const role =
    verifiedSeriesRole === undefined || fallbackRole === 'PUBLISHER'
      ? fallbackRole
      : verifiedSeriesRole;
  if (!role || role === 'MEMBER') {
    return <SeriesEntryNotice unavailable={seriesUnavailable} />;
  }
  return <Navigate to={getSeriesLandingPath(role, workspaceId, seriesId)} replace />;
};

/**
 * Q2 (CTR-04): Việc của tôi cấp series đã gộp vào Tổng quan series. Writer giữ `?view=feedback`
 * (Yêu cầu chỉnh sửa) ở đây; mọi tham số khác chuyển sang `overview`.
 */
const WriterFeedbackOnly: React.FC<RouteRoleProps & { children: React.ReactNode }> = ({
  children,
  ...roleProps
}) => {
  const [searchParams] = useSearchParams();
  if (searchParams.get('view') === 'feedback') return <>{children}</>;
  return <LegacyRedirect {...roleProps} resolve={toSeriesSubPath('overview')} />;
};

/**
 * RDS-V01: thanh tiêu đề Series bọc ba tab (Tổng quan, Kho kịch bản, Cốt truyện). Publisher có màn
 * Series riêng nên không dùng thanh này.
 */
const SeriesHeaderLayout: React.FC<RouteRoleProps> = (roleProps) => {
  const role = useEffectiveRole(roleProps);
  if (roleProps.roleResolved === false || role === 'PUBLISHER') return <Outlet />;
  return <SeriesHeader role={role} />;
};

/** `S`: Tổng quan studio của mọi vai; `?tab=` cũ và Letterer được chuyển 1 bước sang trang riêng. */
const StudioHome: React.FC<
  RouteRoleProps & { currentUserId?: string; currentUserName?: string; isStudioMember: boolean }
> = ({ currentUserId, currentUserName, isStudioMember, ...roleProps }) => {
  const role = useEffectiveRole(roleProps);
  const [searchParams] = useSearchParams();
  if (roleProps.roleResolved === false) return <RouteFallback />;
  if (role === 'USER' && !isStudioMember) return <Navigate to='/workspaces' replace />;
  if (needsStudioHomeRedirect(role, searchParams)) {
    return <LegacyRedirect {...roleProps} resolve={toStudioHome} />;
  }
  if (role === 'PUBLISHER') return <PublisherSeriesCatalogView />;
  if (role === 'EDITOR') {
    return (
      <EditorStudioOverview
        currentUserId={currentUserId}
        currentUserName={currentUserName}
        workspaceRole={roleProps.currentWorkspaceRole}
      />
    );
  }
  if (role === 'WRITER') {
    return (
      <WriterStudioGate>
        <StudioOverviewView />
      </WriterStudioGate>
    );
  }
  return <StudioOverviewView />;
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

const ChapterProductionView = lazy(() =>
  import('@/roles/producer/views/ChapterProductionView').then((m) => ({
    default: m.ChapterProductionView,
  })),
);

import { useAccountSeries, useAccountWorkspaces } from '@/hooks/queries/useWorkspaces';
import { useMyTodos } from '@/shared/features/my-todos/useMyTodos';
import { hasNonWriterWork, isPersonalWorkspace } from '@/types/workspace';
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
const ContributorSeriesOverview = lazy(
  () => import('@/shared/features/contributor-series/ContributorSeriesOverview'),
);
const EditorSeriesOverview = lazy(() =>
  import('@/roles/editor/views/series/EditorSeriesOverview').then((m) => ({
    default: m.EditorSeriesOverview,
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
const WriterChapterReaderView = lazy(() =>
  import('@/roles/writer/views/WriterChapterReaderView').then((m) => ({
    default: m.WriterChapterReaderView,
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
const HomePage = lazy(() => import('@/roles/guest/landing/homepage/HomePage'));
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
const StartChoiceView = lazy(() =>
  import('@/roles/guest/views/StartChoiceView').then((m) => ({ default: m.StartChoiceView })),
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
const MyWorkHubView = lazy(() =>
  import('@/shared/views/MyWorkHubView').then((m) => ({ default: m.MyWorkHubView })),
);
const WriterPersonalSeriesView = lazy(() =>
  import('@/roles/writer/views/WriterPersonalSeriesView').then((m) => ({
    default: m.WriterPersonalSeriesView,
  })),
);
const WriterDashboardView = lazy(() =>
  import('@/roles/writer/views/WriterDashboardView').then((m) => ({
    default: m.WriterDashboardView,
  })),
);
/** Tài khoản chỉ làm Writer; `undefined` khi dữ liệu chưa đủ để kết luận. */
const useOnlyWriter = (): boolean | undefined => {
  const workspaces = useAccountWorkspaces();
  const series = useAccountSeries();
  const work = useMyTodos();
  if (workspaces.isLoading || series.isLoading || work.isLoading) return undefined;
  const onlyWriter =
    Boolean(workspaces.data?.length && series.data) &&
    !work.isError &&
    !hasNonWriterWork(workspaces.data!, series.data!, work.todos);
  // Dữ liệu cũ đang tải lại (vừa nhận thêm vai) thì chờ, đừng chuyển nhầm.
  if (
    onlyWriter &&
    [workspaces, series, work.workQuery, work.editionQuery].some((query) => query.isFetching)
  )
    return undefined;
  return onlyWriter;
};
/**
 * Plan 41: vai Editor nằm ở series, cấp studio chỉ là thành viên. Hàng Cần duyệt cấp studio mở cho ai
 * được giao duyệt ở ít nhất một series của studio này; còn lại đi qua guard vai như cũ.
 */
const StudioReviewerGate: React.FC<{ children: React.ReactNode; denied: React.ReactNode }> = ({
  children,
  denied,
}) => {
  const { workspaceId } = useParams();
  const series = useAccountSeries();
  if (series.isLoading) return <RouteFallback />;
  const reviewsHere = series.data?.some(
    (s) => s.workspaceId === workspaceId && s.myRole.toUpperCase() === 'EDITOR',
  );
  return <>{reviewsHere ? children : denied}</>;
};
/** `/my-work` xuyên studio. Người chỉ làm Writer có dashboard riêng nên link cũ chuyển sang đó. */
const AccountMyWork: React.FC = () => {
  const { search } = useLocation();
  const onlyWriter = useOnlyWriter();
  if (onlyWriter === undefined) return <RouteFallback />;
  return onlyWriter ? <Navigate to={`/writer${search}`} replace /> : <MyWorkHubView />;
};
/**
 * Spec V3 §13: Writer không có tầng Studio. Trang cấp studio của người chỉ làm Writer, và của không
 * gian viết riêng, chuyển về `/writer`; tài khoản còn vai khác vẫn mở trang của Studio.
 */
const WriterStudioGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { workspaceId = '' } = useParams();
  const { search } = useLocation();
  const { data: workspaces, isFetching } = useAccountWorkspaces();
  const onlyWriter = useOnlyWriter();
  const workspace = workspaces?.find((ws) => ws.id === workspaceId);
  if (isPersonalWorkspace(workspace)) return <Navigate to='/writer' replace />;
  // Không gian vừa tạo chưa có trong cache: chờ tải lại rồi mới biết loại.
  if (onlyWriter === undefined || (!workspace && isFetching)) return <RouteFallback />;
  if (!onlyWriter) return <>{children}</>;
  const next = new URLSearchParams(search);
  next.set('studio', workspaceId);
  return <Navigate to={`/writer?${next}`} replace />;
};
/** Không gian viết riêng không có sản xuất (COL-01): khung chương chuyển sang trình soạn. */
const WriterProduction: React.FC<RouteRoleProps> = (roleProps) => {
  const { workspaceId } = useParams();
  const { data: workspaces, isLoading } = useAccountWorkspaces();
  if (isLoading) return <RouteFallback />;
  return isPersonalWorkspace(workspaces?.find((ws) => ws.id === workspaceId)) ? (
    <LegacyRedirect {...roleProps} resolve={toWriterScript} />
  ) : (
    <ContributorChapterFrame role='WRITER' />
  );
};
/** Series viết riêng là màn quản lý series; series ở Studio giữ khung được giao việc (spec V3 §13). */
const WriterSeriesOverview: React.FC<{ currentUserId?: string }> = ({ currentUserId }) => {
  const { workspaceId } = useParams();
  const { data: workspaces, isLoading } = useAccountWorkspaces();
  if (isLoading) return <RouteFallback />;
  return isPersonalWorkspace(workspaces?.find((ws) => ws.id === workspaceId)) ? (
    <WriterPersonalSeriesView />
  ) : (
    <ContributorSeriesOverview role='WRITER' currentUserId={currentUserId} />
  );
};
/** "Việc của tôi" mở trong khung studio, lọc sẵn studio đang xem. */
const StudioMyWork: React.FC = () => {
  const { workspaceId } = useParams();
  return <MyWorkHubView workspaceId={workspaceId!} />;
};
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
  // `entityId` là tham số cũ (bị đổi thành `entry`), nên trang chi tiết dùng `workbench` riêng.
  if ((editor || props.workspaceRole === 'LETTERER') && !params.get('workbench')) {
    return <EditorSeriesBibleView workspaceRole={props.workspaceRole} readOnly={!editor} />;
  }
  return (
    <SeriesBibleView
      key={seriesId}
      {...props}
      workspaceId={workspaceId}
      onSelectSeries={selectSeries}
      onCloseWorkbench={
        params.has('workbench')
          ? () => {
              const next = new URLSearchParams(params);
              next.delete('workbench');
              next.delete('revisionId');
              // Đóng hồ sơ là về thẳng danh sách (giữ loại / bộ lọc / từ khoá).
              next.delete('entry');
              next.delete('rev');
              next.delete('era');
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
const StudioBoardView = lazy(() =>
  import('@/roles/producer/views/StudioBoardView').then((m) => ({
    default: m.StudioBoardView,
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
const SeriesHeader = lazy(() =>
  import('@/shared/features/series-header/SeriesHeader').then((m) => ({
    default: m.SeriesHeader,
  })),
);
const StoryOutlineView = lazy(() => import('@/shared/features/story/StoryOutlineView'));
const ScriptPoolView = lazy(() => import('@/shared/features/script-pool/ScriptPoolView'));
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
const PublisherLegacyRedirect = lazy(() =>
  import('@/roles/publisher/views/PublisherLegacyRedirect').then((m) => ({
    default: m.PublisherLegacyRedirect,
  })),
);
const StudioPaymentsView = lazy(() =>
  import('@/shared/features/payments/StudioPaymentsView').then((m) => ({
    default: m.StudioPaymentsView,
  })),
);
const ScriptEditorView = lazy(() =>
  import('@/roles/writer/views/script-editor/ScriptEditorView').then((m) => ({
    default: m.default || m.ScriptEditorView,
  })),
);
const ScriptChapterSelectionView = lazy(() =>
  import('@/roles/writer/views/ScriptChapterSelectionView').then((m) => ({
    default: m.default || m.ScriptChapterSelectionView,
  })),
);
const ContributorChapterFrame = lazy(() =>
  import('@/shared/features/production/ContributorChapterFrame').then((m) => ({
    default: m.ContributorChapterFrame,
  })),
);
import {
  SystemRole,
  WorkspaceRole,
  WorkspaceDto,
  MangaProject,
  StudioMember,
  BibleEntity,
} from '@/types';

/** Khung studio tải theo nhu cầu: người đọc truyện không phải tải sidebar/header studio. */
const AppShell = lazy(() => import('./AppShell').then((m) => ({ default: m.AppShell })));
const FocusWorkspaceLayout = lazy(() => import('./FocusWorkspaceLayout'));
/** Hộp đăng nhập kèm tranh nền riêng: chỉ tải khi mở /login, /register. */
const AuthLayout = lazy(() =>
  import('@/roles/guest/views/AuthLayout').then((m) => ({ default: m.AuthLayout })),
);
const TermsPage = lazy(() =>
  import('@/roles/guest/landing/studio/TermsPage').then((m) => ({ default: m.TermsPage })),
);

/** Lazy route chunks: keeps Konva/editor code out of the Landing/Login bundle. */
import { RouteFallback } from '@/shared/components/RouteFallback';
export { RouteFallback };

/**
 * Người dùng vừa bấm Đăng xuất. Router v7 đổi URL trong transition nên lần render đầu sau đăng xuất
 * vẫn ở trang riêng tư cũ; khi đó về trang chủ thay vì mở hộp đăng nhập `?redirect=<trang cũ>`.
 */
export const SignedOutByUserContext = createContext(false);

export const PrivateRoute = ({
  isAuthenticated,
  children,
}: {
  isAuthenticated: boolean;
  children: React.ReactNode;
}) => {
  const location = useLocation();
  const signedOutByUser = useContext(SignedOutByUserContext);
  if (!isAuthenticated) {
    if (signedOutByUser) return <Navigate to='/' replace />;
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
  if (isReader === null) return <RouteFallback variant='page' />;
  if (isReader) return <Navigate to={readerPathFor(location.pathname)} replace />;
  return <>{children}</>;
};

export const AdminRoute = ({
  currentRole,
  sessionRoleResolved = true,
  children,
}: {
  currentRole?: SystemRole;
  sessionRoleResolved?: boolean;
  children: React.ReactNode;
}) => {
  if (!sessionRoleResolved) return <RouteFallback />;
  if (!isAdminRole(currentRole)) {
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
  sessionRoleResolved?: boolean;
  currentWorkspaceRole: WorkspaceRole | null;
  activeProjectRoles: string[];
  /** Vai studio/series của URL hiện tại đã được Backend xác nhận (mặc định `true`). */
  roleResolved?: boolean;
  verifiedSeriesRole?: WorkspaceRole | null;
  seriesUnavailable?: boolean;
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
  /** Plan 40 A+: mở Bàn viết, tạo không gian viết riêng khi chưa viết ở đâu (`startWriting` ở `App.tsx`). */
  onStartWriting?: () => Promise<void>;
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
  roleResolved = true,
  sessionRoleResolved = true,
  verifiedSeriesRole,
  seriesUnavailable,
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
  onStartWriting,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();

  const rp: RouteRoleProps = {
    currentWorkspaceRole,
    activeProjectRoles,
    currentRole,
    roleResolved,
  };
  const effectiveRole = resolveCurrentWorkspaceRole(
    currentWorkspaceRole,
    activeProjectRoles,
    currentRole,
  );
  // Thành viên studio chưa có vai chuyên môn vẫn được xem tổng quan và bảng việc chung.
  const studioIdInPath = /^\/workspaces\/([^/]+)/.exec(location.pathname)?.[1];
  const isPlainStudioMember =
    !!studioIdInPath &&
    activeWorkspace?.id === studioIdInPath &&
    activeWorkspace.isOwner !== true &&
    !activeWorkspace.currentUserRole &&
    !currentWorkspaceRole &&
    currentRole !== 'ADMINISTRATOR';
  const guard = (allowedRoles: string[], screen: React.ReactNode) => (
    <RequireWorkspaceRole
      allowedRoles={allowedRoles}
      currentWorkspaceRole={currentWorkspaceRole}
      currentRole={currentRole}
      activeRoles={activeProjectRoles}
      roleResolved={roleResolved}
    >
      {screen}
    </RequireWorkspaceRole>
  );

  const seriesBibleScreen = (
    <SeriesBibleRoute
      workspaceRole={effectiveRole}
      renderContributorOverview={(overview) => (
        <EditorSeriesBibleView readOnly className='p-0 max-md:p-0' {...overview} />
      )}
      activeProject={activeProject}
      currentUserId={currentUserInfo?.id}
      onAddEntity={handleAddEntity}
      onSelectSeries={setActiveProject}
      onShowToast={showToast}
    />
  );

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
    canCreateStudio: currentUserInfo?.canCreateStudio,
  };

  // Đã đăng nhập mà vẫn mở /login?redirect=… (vd phiên vừa khôi phục): đi tiếp tới trang đó.
  const routeParams = new URLSearchParams(location.search);
  const redirectAfterAuth = safeRedirectTarget(routeParams.get('redirect')) ?? defaultRedirectPath;

  const readerLoginHandler = () => {
    const target = location.pathname + location.search;
    navigate(target && target !== '/' ? `/login?redirect=${encodeURIComponent(target)}` : '/login');
  };

  const studioPath =
    isAuthenticated && isReader === false ? defaultRedirectPath : '/catalog/open-studio';

  const readerLayoutElement = (
    <ReaderLayout
      userName={
        isAuthenticated
          ? currentUserInfo?.name || firebaseUser?.displayName || undefined
          : undefined
      }
      onLogin={readerLoginHandler}
      onLogout={handleLogout}
      studioPath={studioPath}
      onStartWriting={onStartWriting}
    />
  );

  return (
    <Suspense fallback={<RouteFallback variant='page' />}>
      <Routes>
        {UiGalleryView && <Route path='/dev/ui-gallery' element={<UiGalleryView />} />}
        <Route
          path='/'
          element={
            ['tab', 'q', 'series', 'chapter'].some((key) => routeParams.has(key)) ? (
              <Navigate replace to={'/catalog' + location.search} />
            ) : (
              <HomePage
                signedIn={isAuthenticated}
                userId={currentUserInfo?.id ?? firebaseUser?.uid}
                studioPath={studioPath}
                onLogout={handleLogout}
                onStartWriting={onStartWriting}
              />
            )
          }
        />

        <Route element={readerLayoutElement}>
          <Route path='/terms' element={<TermsPage />} />
        </Route>

        <Route
          path='/login'
          element={
            !isAuthenticated ? (
              <AuthLayout
                mode='login'
                onLoginSuccess={(res, to) => onApiLoginSuccess?.(res, to)}
                onRegisterSuccess={(res, to) => onRegisterSuccess?.(res, to)}
              />
            ) : (
              <Navigate to={redirectAfterAuth} replace />
            )
          }
        />

        <Route
          path='/register'
          element={
            !isAuthenticated ? (
              <AuthLayout
                mode='register'
                onLoginSuccess={(res, to) => onApiLoginSuccess?.(res, to)}
                onRegisterSuccess={(res, to) => onRegisterSuccess?.(res, to)}
              />
            ) : (
              // Vừa đăng ký: `isReader` còn chờ landing-context nên `defaultRedirectPath` là `/workspaces`, và
              // `ReaderGate` sẽ đá Độc giả về `/catalog` đè lên `/start`. `/start` không có gate; thành viên
              // Studio được `handleRegisterSuccess` đưa tiếp tới landing của mình.
              <Navigate to={safeRedirectTarget(routeParams.get('redirect')) ?? '/start'} replace />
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

        {/* Khu độc giả (marketplace). Công khai cho khách (BR-24); Producer và các vai Studio cũng vào đọc truyện bình thường. */}
        {/* Plan 40 A+: màn chọn khởi đầu, mở một lần ngay sau khi đăng ký (App.handleRegisterSuccess). */}
        <Route path='/start' element={readerLayoutElement}>
          <Route
            index
            element={
              <PrivateRoute isAuthenticated={isAuthenticated}>
                <StartChoiceView onStartWriting={onStartWriting} />
              </PrivateRoute>
            }
          />
        </Route>

        <Route path='/catalog' element={readerLayoutElement}>
          <Route index element={<PublicCatalogView />} />
          <Route path='series/:seriesId' element={<SeriesDetailView />} />
          <Route
            path='profile'
            element={
              <PrivateRoute isAuthenticated={isAuthenticated}>
                <main className='pf-page pf-reader-main pf-reader-frame w-full flex-1'>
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
                onStartWriting={isAuthenticated ? onStartWriting : undefined}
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
              />
            }
          >
            {/* Cấp 1 (CTR-09): danh bạ studio và việc của tôi xuyên studio nằm trong khung chung. */}
            <Route
              path='workspaces'
              element={
                isSystemAdmin(currentRole) ? (
                  <Navigate to='/admin' replace />
                ) : (
                  <WorkspaceListView
                    onSelectWorkspace={handleSelectWorkspace}
                    currentUser={{
                      name: appCurrentUser.name,
                      email: currentUserInfo?.email || firebaseUser?.email || '',
                      role: currentRole,
                      avatarUrl: appCurrentUser.avatarUrl,
                      canCreateStudio: currentUserInfo?.canCreateStudio,
                    }}
                  />
                )
              }
            />
            {/* D12: kho tài nguyên Producer (dung lượng + token mua một lần) chia cho từng Studio */}
            <Route path='workspaces/resources' element={<StudioResourcesView />} />
            {/* UIQ-11q: việc của tôi xuyên mọi Studio */}
            <Route path='my-work' element={<AccountMyWork />} />
            <Route path='writer' element={<WriterDashboardView />} />

            <Route element={<StudioAdminGate {...rp} />}>
              <Route path='workspaces/:workspaceId'>
                <Route
                  index
                  element={
                    <StudioHome
                      {...rp}
                      isStudioMember={isPlainStudioMember}
                      currentUserId={currentUserInfo?.id}
                      currentUserName={currentUserInfo?.name}
                    />
                  }
                />
                <Route
                  path='overview'
                  element={<LegacyRedirect {...rp} resolve={toStudioHome} />}
                />
                <Route path='series' element={<LegacyRedirect {...rp} resolve={toStudioHome} />} />
                <Route
                  path='my-work'
                  element={
                    <ByRole
                      {...rp}
                      cases={{
                        PUBLISHER: <PublisherDeskView onShowToast={showToast} />,
                        WRITER: (
                          <WriterStudioGate>
                            <StudioMyWork />
                          </WriterStudioGate>
                        ),
                      }}
                      fallback={<StudioMyWork />}
                    />
                  }
                />
                <Route
                  path='review-queue'
                  element={
                    <ByRole
                      {...rp}
                      cases={{ PRODUCER: <LegacyRedirect {...rp} resolve={toStudioBoard} /> }}
                      fallback={
                        <StudioReviewerGate
                          denied={guard(
                            ['EDITOR'],
                            <EditorReviewQueueView
                              currentUserId={currentUserInfo?.id}
                              workspaceRole={currentWorkspaceRole}
                            />,
                          )}
                        >
                          <EditorReviewQueueView
                            currentUserId={currentUserInfo?.id}
                            workspaceRole='EDITOR'
                          />
                        </StudioReviewerGate>
                      }
                    />
                  }
                />
                <Route
                  path='schedule'
                  element={
                    <ByRole
                      {...rp}
                      cases={{
                        PUBLISHER: (
                          <PublisherDeskView onShowToast={showToast} initialTab='published' />
                        ),
                        WRITER: (
                          <WriterStudioGate>
                            <StudioScheduleView readOnly defaultScope='mine' />
                          </WriterStudioGate>
                        ),
                      }}
                      fallback={
                        <StudioScheduleView
                          readOnly={currentWorkspaceRole !== 'PRODUCER'}
                          defaultScope={currentWorkspaceRole === 'PRODUCER' ? 'studio' : 'mine'}
                        />
                      }
                    />
                  }
                />
                <Route
                  path='board'
                  element={
                    isPlainStudioMember ? (
                      <TaskBoard
                        scope='studio'
                        viewerRole='MEMBER'
                        currentUserId={currentUserInfo?.id}
                      />
                    ) : (
                      <ByRole
                        {...rp}
                        cases={{
                          EDITOR: <LegacyRedirect {...rp} resolve={fromEditorStudioBoard} />,
                          WRITER: (
                            <WriterStudioGate>
                              <TaskBoard
                                scope='studio'
                                viewerRole='WRITER'
                                currentUserId={currentUserInfo?.id}
                              />
                            </WriterStudioGate>
                          ),
                          PRODUCER: <StudioBoardView currentUserId={currentUserInfo?.id} />,
                        }}
                        fallback={guard(
                          ['PRODUCER', 'ARTIST', 'LETTERER'],
                          <TaskBoard
                            scope='studio'
                            viewerRole={effectiveRole}
                            currentUserId={currentUserInfo?.id}
                          />,
                        )}
                      />
                    )
                  }
                />
                <Route
                  path='members'
                  element={
                    <ByRole
                      {...rp}
                      cases={{ EDITOR: <LegacyRedirect {...rp} resolve={toStudioHome} /> }}
                      fallback={guard(['PRODUCER'], <StudioMembersView />)}
                    />
                  }
                />
                <Route path='settings' element={guard(['PRODUCER'], <StudioSettingsView />)} />
                <Route
                  path='revenue'
                  element={
                    <ByRole
                      {...rp}
                      cases={{ PUBLISHER: <PublisherRevenueView /> }}
                      fallback={guard(['PRODUCER'], <StudioRevenueView />)}
                    />
                  }
                />
                <Route
                  path='revenue/payments'
                  element={guard(
                    ['PRODUCER', 'PUBLISHER'],
                    <StudioPaymentsView onShowToast={showToast} />,
                  )}
                />
                <Route
                  path='revenue/readers'
                  element={guard(['PRODUCER', 'PUBLISHER'], <ReaderStatsView />)}
                />
                <Route path='reader-stats' element={<Navigate to='../revenue' replace />} />
                <Route path='payments' element={<Navigate to='../revenue' replace />} />

                <Route path='series/:seriesId'>
                  <Route
                    index
                    element={
                      <SeriesIndexRedirect
                        {...rp}
                        verifiedSeriesRole={verifiedSeriesRole}
                        seriesUnavailable={seriesUnavailable}
                      />
                    }
                  />
                  <Route element={seriesUnavailable ? <Outlet /> : <SeriesHeaderLayout {...rp} />}>
                    <Route
                      path='overview'
                      element={
                        seriesUnavailable ? (
                          <SeriesEntryNotice unavailable />
                        ) : (
                          <ByRole
                            {...rp}
                            cases={{
                              EDITOR: <EditorSeriesOverview workspaceRole='EDITOR' />,
                              PUBLISHER: <PublisherSeriesDetailView onShowToast={showToast} />,
                              WRITER: <WriterSeriesOverview currentUserId={currentUserInfo?.id} />,
                              ARTIST: (
                                <ContributorSeriesOverview
                                  role='ARTIST'
                                  currentUserId={currentUserInfo?.id}
                                />
                              ),
                              LETTERER: (
                                <ContributorSeriesOverview
                                  role='LETTERER'
                                  currentUserId={currentUserInfo?.id}
                                />
                              ),
                            }}
                            fallback={guard(['PRODUCER'], <SeriesOverviewView />)}
                          />
                        )
                      }
                    />
                    <Route
                      path='script-pool'
                      element={guard(
                        ['PRODUCER', 'WRITER', 'EDITOR'],
                        <ScriptPoolView role={verifiedSeriesRole} roles={activeProjectRoles} />,
                      )}
                    />
                    <Route
                      path='story'
                      element={
                        seriesUnavailable ? (
                          <SeriesEntryNotice unavailable />
                        ) : (
                          guard(
                            ['PRODUCER', 'WRITER', 'EDITOR', 'ARTIST', 'LETTERER', 'PUBLISHER'],
                            <StoryOutlineView role={verifiedSeriesRole} />,
                          )
                        )
                      }
                    />
                  </Route>
                  <Route
                    path='dashboard'
                    element={<LegacyRedirect {...rp} resolve={toSeriesSubPath('overview')} />}
                  />
                  <Route
                    path='production'
                    element={
                      <ByRole
                        {...rp}
                        cases={{
                          PRODUCER: (
                            <ChapterProductionView
                              onShowToast={showToast}
                              currentUserId={currentUserInfo?.id}
                              currentUserRole={effectiveRole}
                            />
                          ),
                          EDITOR: <EditorChapterProductionView workspaceRole='EDITOR' />,
                          WRITER: <WriterProduction {...rp} />,
                          ARTIST: <ContributorChapterFrame role='ARTIST' />,
                          LETTERER: <ContributorChapterFrame role='LETTERER' />,
                        }}
                        fallback={<LegacyRedirect {...rp} resolve={fromChapterManagement} />}
                      />
                    }
                  />
                  <Route
                    path='chapters'
                    element={<LegacyRedirect {...rp} resolve={fromChapterManagement} />}
                  />
                  <Route
                    path='workspace'
                    element={guard(
                      ['PRODUCER', 'EDITOR', 'WRITER', 'ARTIST', 'LETTERER'],
                      <LegacyRedirect {...rp} resolve={fromProductionWorkspace} />,
                    )}
                  />
                  <Route
                    path='bible'
                    element={guard(
                      ['PRODUCER', 'WRITER', 'ARTIST', 'LETTERER', 'EDITOR'],
                      <ByRole
                        {...rp}
                        cases={{
                          PRODUCER: (
                            <CanonicalBibleParams {...rp}>{seriesBibleScreen}</CanonicalBibleParams>
                          ),
                          EDITOR: (
                            <CanonicalBibleParams {...rp}>{seriesBibleScreen}</CanonicalBibleParams>
                          ),
                        }}
                        fallback={seriesBibleScreen}
                      />,
                    )}
                  />
                  {/* RDS-V02: Ê-kíp là popup trên SeriesHeader; route cũ mở Tổng quan kèm popup. */}
                  <Route
                    path='crew'
                    element={<LegacyRedirect {...rp} resolve={toSeriesCrewDialog} />}
                  />
                  <Route
                    path='review-queue'
                    element={guard(
                      ['EDITOR'],
                      <EditorReviewQueueView
                        currentUserId={currentUserInfo?.id}
                        workspaceRole={currentWorkspaceRole}
                      />,
                    )}
                  />
                  <Route
                    path='my-work'
                    element={
                      <ByRole
                        {...rp}
                        cases={{
                          PRODUCER: <LegacyRedirect {...rp} resolve={toSeriesSubPath('work')} />,
                          ARTIST: <LegacyRedirect {...rp} resolve={toSeriesSubPath('overview')} />,
                          LETTERER: (
                            <LegacyRedirect {...rp} resolve={toSeriesSubPath('overview')} />
                          ),
                          WRITER: (
                            <WriterFeedbackOnly {...rp}>
                              <MyWorkView
                                currentUserId={currentUserInfo?.id}
                                workspaceRole={currentWorkspaceRole}
                                onShowToast={showToast}
                              />
                            </WriterFeedbackOnly>
                          ),
                        }}
                        fallback={guard(
                          ['EDITOR'],
                          <MyWorkView
                            currentUserId={currentUserInfo?.id}
                            workspaceRole={currentWorkspaceRole}
                            onShowToast={showToast}
                          />,
                        )}
                      />
                    }
                  />
                  <Route
                    path='publishing'
                    element={
                      <ByRole
                        {...rp}
                        cases={{
                          PUBLISHER: (
                            <PublisherSeriesDetailView
                              onShowToast={showToast}
                              initialTab='pricing'
                            />
                          ),
                        }}
                        fallback={<LegacyRedirect {...rp} resolve={fromExport} />}
                      />
                    }
                  />
                  <Route
                    path='chapters/:chapterId/publishing'
                    element={
                      <ByRole
                        {...rp}
                        cases={{
                          // R6 (Kiên 29/12): Producer bàn giao ở tab Hậu kỳ, không phải màn phát hành của Publisher.
                          PRODUCER: <LegacyRedirect {...rp} resolve={fromExport} />,
                        }}
                        fallback={guard(['PUBLISHER'], <PublisherChapterManageView />)}
                      />
                    }
                  />
                  <Route path='export' element={<LegacyRedirect {...rp} resolve={fromExport} />} />
                  <Route
                    path='revenue'
                    element={
                      <ByRole
                        {...rp}
                        cases={{ PUBLISHER: <PublisherSeriesInsightsView /> }}
                        fallback={guard(
                          ['PRODUCER'],
                          <SeriesRevenueView onShowToast={showToast} />,
                        )}
                      />
                    }
                  />
                  {/* Cài đặt Series đã bỏ (quyết định 2026-12-10): mọi Series theo một luồng chung. */}
                  <Route
                    path='settings'
                    element={<Navigate to='../overview' relative='path' replace />}
                  />
                  {/* AI Studio / Q45 cũ đã gỡ (TASK-456.17): giữ đường dẫn cũ chuyển hướng về tổng quan bộ truyện. */}
                  <Route
                    path='ai-images'
                    element={<Navigate to='../overview' relative='path' replace />}
                  />
                  <Route
                    path='artist'
                    element={
                      <ByRole
                        {...rp}
                        cases={{
                          PRODUCER: <LegacyRedirect {...rp} resolve={toProductionTab()} />,
                          WRITER: <LegacyRedirect {...rp} resolve={toContributorChapter()} />,
                          ARTIST: <LegacyRedirect {...rp} resolve={toContributorChapter()} />,
                          LETTERER: <LegacyRedirect {...rp} resolve={toContributorChapter()} />,
                        }}
                        fallback={guard(
                          ['EDITOR'],
                          <ArtistChapterSelectionView onShowToast={showToast} />,
                        )}
                      />
                    }
                  />
                  <Route
                    path='script'
                    element={
                      <ByRole
                        {...rp}
                        cases={{
                          PRODUCER: <LegacyRedirect {...rp} resolve={toProductionTab('script')} />,
                          WRITER: <LegacyRedirect {...rp} resolve={toWriterScript} />,
                          ARTIST: (
                            <LegacyRedirect {...rp} resolve={toContributorChapter('script')} />
                          ),
                          LETTERER: (
                            <LegacyRedirect {...rp} resolve={toContributorChapter('script')} />
                          ),
                        }}
                        fallback={guard(
                          ['EDITOR'],
                          <ScriptChapterSelectionView
                            onShowToast={showToast}
                            workspaceRole={currentWorkspaceRole}
                          />,
                        )}
                      />
                    }
                  />
                  <Route
                    path='letterer'
                    element={
                      <ByRole
                        {...rp}
                        cases={{
                          PRODUCER: <LegacyRedirect {...rp} resolve={toProductionTab()} />,
                          WRITER: <LegacyRedirect {...rp} resolve={toContributorChapter()} />,
                          ARTIST: <LegacyRedirect {...rp} resolve={toContributorChapter()} />,
                          LETTERER: <LegacyRedirect {...rp} resolve={toContributorChapter()} />,
                        }}
                        fallback={<LegacyRedirect {...rp} resolve={toSeriesSubPath('overview')} />}
                      />
                    }
                  />
                  <Route
                    path='work'
                    element={<LegacyRedirect {...rp} resolve={fromSeriesWorkBoard} />}
                  />
                  <Route
                    path='board'
                    element={<LegacyRedirect {...rp} resolve={fromSeriesWorkBoard} />}
                  />
                  <Route
                    path='editor/dashboard'
                    element={<LegacyRedirect {...rp} resolve={fromEditorDesk} />}
                  />
                  <Route
                    path='editor/dashboard/:chapterId'
                    element={<LegacyRedirect {...rp} resolve={fromEditorDesk} />}
                  />
                  <Route
                    path='editor/desk'
                    element={<LegacyRedirect {...rp} resolve={fromEditorDesk} />}
                  />
                  <Route
                    path='editor/review-scroll'
                    element={<LegacyRedirect {...rp} resolve={fromEditorDesk} />}
                  />
                  <Route
                    path='chapters/:chapterId/review/scroll'
                    element={<LegacyRedirect {...rp} resolve={fromScrollReview} />}
                  />
                  <Route
                    path='editor/bible'
                    element={<LegacyRedirect {...rp} resolve={toSeriesSubPath('bible')} />}
                  />
                  <Route
                    path='chapters/:chapterId/script/review'
                    element={guard(
                      ['EDITOR', 'PRODUCER', 'ARTIST', 'LETTERER', 'WRITER'],
                      <LegacyRedirect {...rp} resolve={fromScriptReview} />,
                    )}
                  />
                  <Route
                    path='read'
                    element={
                      <ByRole
                        {...rp}
                        cases={{
                          PRODUCER: <LegacyRedirect {...rp} resolve={fromChapterReader} />,
                          EDITOR: <LegacyRedirect {...rp} resolve={fromChapterReader} />,
                        }}
                        fallback={guard(
                          ['WRITER', 'ARTIST', 'LETTERER'],
                          <SeriesReaderView
                            workspaceRole={currentWorkspaceRole}
                            approvedOnly={effectiveRole !== 'WRITER'}
                            onShowToast={showToast}
                          />,
                        )}
                      />
                    }
                  />
                  <Route
                    path='chapters/:chapterId/reader'
                    element={<LegacyRedirect {...rp} resolve={fromChapterReader} />}
                  />
                  <Route
                    path='writer/chapters/:chapterId/reader'
                    element={
                      <ByRole
                        {...rp}
                        cases={{
                          WRITER: (
                            <WriterChapterReaderView
                              currentUserId={currentUserInfo?.id}
                              onShowToast={showToast}
                            />
                          ),
                        }}
                        fallback={<LegacyRedirect {...rp} resolve={fromChapterReader} />}
                      />
                    }
                  />
                  <Route
                    path='editor/chapters/:chapterId/reader'
                    element={<LegacyRedirect {...rp} resolve={fromChapterReader} />}
                  />
                  <Route
                    path='producer/chapters/:chapterId/reader'
                    element={<LegacyRedirect {...rp} resolve={fromChapterReader} />}
                  />
                  <Route
                    path='chapters/:chapterId/review'
                    element={guard(
                      ['EDITOR', 'PRODUCER', 'ARTIST', 'LETTERER', 'WRITER', 'ADMINISTRATOR'],
                      <ReviewView
                        currentUserId={currentUserInfo?.id}
                        workspaceRole={currentWorkspaceRole}
                        onShowToast={showToast}
                      />,
                    )}
                  />
                  <Route
                    path='chapters/:chapterId/review/:taskId'
                    element={guard(
                      ['EDITOR', 'PRODUCER', 'ARTIST', 'LETTERER', 'WRITER'],
                      <ReviewView
                        currentUserId={currentUserInfo?.id}
                        workspaceRole={currentWorkspaceRole}
                        onShowToast={showToast}
                      />,
                    )}
                  />
                  <Route
                    path='review'
                    element={<LegacyRedirect {...rp} resolve={fromSeriesReview} />}
                  />
                </Route>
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
            <Route path='notifications' element={<NotificationCenterView />} />

            {/* Admin Portal: dùng chung AppShell (header + sidebar) như Publisher Portal */}
            <Route
              path='admin/*'
              element={
                <AdminRoute currentRole={currentRole} sessionRoleResolved={sessionRoleResolved}>
                  <AdminDashboard />
                </AdminRoute>
              }
            />

            {/* Spec Q44: cổng /publisher/* cũ chuyển 1 bước vào Studio của Publisher */}
            <Route path='publisher'>
              <Route index element={<PublisherLegacyRedirect target='queue' />} />
              <Route path='desk' element={<PublisherLegacyRedirect target='queue' />} />
              <Route path='series' element={<PublisherLegacyRedirect target='overview' />} />
              <Route
                path='series/:seriesId'
                element={<PublisherLegacyRedirect target='series' />}
              />
              <Route path='revenue' element={<PublisherLegacyRedirect target='revenue' />} />
              <Route
                path='revenue/payments'
                element={<PublisherLegacyRedirect target='revenue' />}
              />
              <Route
                path='revenue/series/:seriesId'
                element={<PublisherLegacyRedirect target='seriesRevenue' />}
              />
              <Route
                path='revenue/series/:seriesId/chapters/:chapterId'
                element={<PublisherLegacyRedirect target='chapter' />}
              />
              <Route
                path='revenue/workspaces/:workspaceId/dashboard'
                element={<PublisherLegacyRedirect target='workspaceReaders' />}
              />
              <Route
                path='revenue/workspaces/:workspaceId'
                element={<PublisherLegacyRedirect target='workspaceRevenue' />}
              />
              <Route path='*' element={<PublisherLegacyRedirect target='queue' />} />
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
            <Route
              path='workspaces/:workspaceId/series/:seriesId'
              element={<StudioAdminGate {...rp} />}
            >
              {/* Artist Desk and legacy links for Letterer */}
              <Route
                element={
                  <RequireWorkspaceRole
                    allowedRoles={['ARTIST', 'LETTERER']}
                    currentWorkspaceRole={currentWorkspaceRole}
                    currentRole={currentRole}
                    activeRoles={activeProjectRoles}
                    roleResolved={roleResolved}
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
                      <ArtistDeskView workspaceRole={effectiveRole} />
                    )
                  }
                />
              </Route>

              {/* L09: bàn chữ riêng của Letterer (BR-31: dùng chung logic đặt chữ với bàn vẽ) */}
              <Route
                element={
                  <RequireWorkspaceRole
                    allowedRoles={['LETTERER', 'ARTIST', 'EDITOR']}
                    currentWorkspaceRole={currentWorkspaceRole}
                    currentRole={currentRole}
                    activeRoles={activeProjectRoles}
                    roleResolved={roleResolved}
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
                    allowedRoles={['PRODUCER', 'WRITER', 'ARTIST', 'LETTERER', 'EDITOR']}
                    currentWorkspaceRole={currentWorkspaceRole}
                    currentRole={currentRole}
                    activeRoles={activeProjectRoles}
                    roleResolved={roleResolved}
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
                        currentUserId={currentUserInfo?.id}
                        onShowToast={showToast}
                      />
                    )
                  }
                />
              </Route>

              {/* Script Editor routes: WRITER, EDITOR, ARTIST, LETTERER, PRODUCER */}
              <Route
                element={
                  <RequireWorkspaceRole
                    allowedRoles={['WRITER', 'EDITOR', 'ARTIST', 'LETTERER', 'PRODUCER']}
                    currentWorkspaceRole={currentWorkspaceRole}
                    currentRole={currentRole}
                    activeRoles={activeProjectRoles}
                    roleResolved={roleResolved}
                  />
                }
              >
                <Route
                  path='script/editor'
                  element={
                    effectiveRole === 'WRITER' && !routeParams.has('chapterId') ? (
                      <LegacyRedirect {...rp} resolve={toWriterScript} />
                    ) : (
                      <ScriptEditorView
                        currentUserId={currentUserInfo?.id}
                        onShowToast={showToast}
                        workspaceRole={effectiveRole}
                      />
                    )
                  }
                />
              </Route>
            </Route>
          </Route>
        </Route>

        {/* Mọi địa chỉ lạ, kể cả khi chưa đăng nhập: nói rõ thay vì lặng lẽ chuyển trang. */}
        <Route element={readerLayoutElement}>
          <Route
            path='*'
            element={
              <NotFoundView
                studioPath={isAuthenticated && isReader === false ? studioPath : undefined}
              />
            }
          />
        </Route>
      </Routes>
    </Suspense>
  );
};
