import React from 'react';
import { Navigate, Outlet, useParams, useSearchParams } from 'react-router-dom';
import { RouteFallback } from '@/shared/components/RouteFallback';
import {
  hasLegacyBibleParams,
  isSystemAdmin,
  toCanonicalBible,
  useEffectiveRole,
  type RedirectResolver,
  type RouteRoleProps,
} from './legacyRedirectTargets';

/**
 * Chuyển hướng 1 bước từ đường dẫn cũ sang đường dẫn chuẩn (Routes v2), giữ tham số theo resolver.
 */
export const LegacyRedirect: React.FC<RouteRoleProps & { resolve: RedirectResolver }> = ({
  resolve,
  ...roleProps
}) => {
  const role = useEffectiveRole(roleProps);
  const params = useParams<{ workspaceId: string; seriesId: string; chapterId: string }>();
  const [search] = useSearchParams();
  // `replace` khiến lựa chọn sai thành vĩnh viễn: chờ vai của studio/series hiện tại được xác nhận.
  if (roleProps.roleResolved === false) return <RouteFallback />;
  const target = resolve({
    role,
    workspaceId: params.workspaceId ?? '',
    seriesId: params.seriesId ?? '',
    chapterId: params.chapterId || search.get('chapter') || search.get('chapterId') || undefined,
    search,
  });
  return <Navigate to={target} replace />;
};

/** Admin chỉ dùng cổng `/admin` (quyết định 02/12): mọi đường dẫn studio/series về `/admin` trong 1 bước. */
export const StudioAdminGate: React.FC<RouteRoleProps> = ({ currentRole, roleResolved }) => {
  if (isSystemAdmin(currentRole)) return <Navigate to='/admin' replace />;
  if (roleResolved === false) return <RouteFallback />;
  return <Outlet />;
};
/** Producer/Editor mở Bible bằng tham số cũ (`entityId`, `search`, `tab`) → `entry` chuẩn. */
export const CanonicalBibleParams: React.FC<RouteRoleProps & { children: React.ReactNode }> = ({
  children,
  ...roleProps
}) => {
  const [search] = useSearchParams();
  if (hasLegacyBibleParams(search)) {
    return <LegacyRedirect {...roleProps} resolve={toCanonicalBible} />;
  }
  return <>{children}</>;
};

/** Chọn màn theo vai hiệu lực; vai không có trong `cases` dùng `fallback`. */
export const ByRole: React.FC<
  RouteRoleProps & { cases: Partial<Record<string, React.ReactNode>>; fallback: React.ReactNode }
> = ({ cases, fallback, ...roleProps }) => {
  const role = useEffectiveRole(roleProps);
  if (roleProps.roleResolved === false) return <RouteFallback />;
  return <>{role in cases ? cases[role] : fallback}</>;
};
