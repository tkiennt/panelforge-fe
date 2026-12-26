import React from 'react';
import { Navigate, Outlet, useParams, useSearchParams } from 'react-router-dom';
import { RouteFallback } from '@/shared/components/RouteFallback';
import { useTranslation } from '@/lib/i18n';
import { Tabs } from '@/shared/ui';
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

/** Vai có bàn làm việc riêng; Producer, Publisher không chuyển bàn. */
const DESK_ROLES = ['WRITER', 'ARTIST', 'LETTERER', 'EDITOR'];

/**
 * Chọn màn theo vai hiệu lực; vai không có trong `cases` dùng `fallback`. Plan 41: người giữ nhiều loại việc
 * trong Series (Kịch bản và Vẽ…) có một dải chuyển bàn; `?desk=` giữ bàn đang chọn.
 */
export const ByRole: React.FC<
  RouteRoleProps & { cases: Partial<Record<string, React.ReactNode>>; fallback: React.ReactNode }
> = ({ cases, fallback, ...roleProps }) => {
  const { t } = useTranslation();
  const primary = useEffectiveRole(roleProps);
  const [search, setSearch] = useSearchParams();
  if (roleProps.roleResolved === false) return <RouteFallback />;
  const desks =
    primary === 'PRODUCER' || primary === 'PUBLISHER'
      ? []
      : [
          ...new Set(
            [primary, ...(roleProps.activeProjectRoles ?? [])].map((r) => String(r).toUpperCase()),
          ),
        ].filter((r) => DESK_ROLES.includes(r) && r in cases);
  const asked = search.get('desk')?.toUpperCase();
  const role = asked && desks.includes(asked) ? asked : primary;
  const screen = role in cases ? cases[role] : fallback;
  if (desks.length < 2) return <>{screen}</>;
  return (
    <>
      <Tabs
        className='px-7 pt-3 max-md:px-4'
        aria-label={t('production.seriesWork.deskSwitchLabel')}
        value={role}
        onChange={(desk) =>
          setSearch(
            (prev) => {
              const next = new URLSearchParams(prev);
              next.set('desk', desk.toLowerCase());
              return next;
            },
            { replace: true },
          )
        }
        items={desks.map((desk) => ({
          id: desk,
          label: t(`production.seriesWork.desks.${desk}`),
          testId: `desk-switch-${desk.toLowerCase()}`,
        }))}
      />
      {screen}
    </>
  );
};
