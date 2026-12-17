import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { Alert } from '@/shared/ui';
import { WorkspaceRole, SystemRole } from '@/types';
import { resolveCurrentWorkspaceRole, isRoleAllowed, isAdminRole } from './workspaceRoleGuard';
import { useTranslation } from '@/lib/i18n';
import { workRoleLabel } from '@/shared/lib/workDisplay';
import { RouteFallback } from '@/shared/components/RouteFallback';

export interface RequireWorkspaceRoleProps {
  allowedRoles: (WorkspaceRole | SystemRole | string)[];
  currentWorkspaceRole?: WorkspaceRole | null;
  currentRole?: SystemRole | string;
  activeRoles?: string[];
  /** False while the studio or series role is still loading: wait instead of judging the fallback USER role. */
  roleResolved?: boolean;
  children?: React.ReactNode;
}

export const RequireWorkspaceRole: React.FC<RequireWorkspaceRoleProps> = ({
  allowedRoles,
  currentWorkspaceRole,
  currentRole,
  activeRoles,
  roleResolved = true,
  children,
}) => {
  const { t, lang } = useTranslation();
  if (!roleResolved) return <RouteFallback />;
  const effectiveRole = resolveCurrentWorkspaceRole(currentWorkspaceRole, activeRoles, currentRole);

  const allowed = isRoleAllowed(effectiveRole, allowedRoles, activeRoles, currentRole);

  if (!allowed) {
    if (isAdminRole(effectiveRole) || isAdminRole(currentRole)) {
      return <Navigate to='/admin' replace />;
    }
    return (
      <div className='p-6 max-w-2xl mx-auto py-12' data-testid='workspace-role-forbidden'>
        <Alert tone='danger' title={t('navigation.guard.forbiddenTitle')} className='shadow-xs'>
          <p className='text-sm text-studio-ink-muted mt-1'>
            {t('navigation.guard.forbiddenDesc', {
              role: workRoleLabel(effectiveRole ?? '', lang),
            })}
          </p>
        </Alert>
      </div>
    );
  }

  return children ? <>{children}</> : <Outlet />;
};
