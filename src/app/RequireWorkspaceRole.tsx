import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { ButtonLink } from '@/shared/ui';
import { LostPageNotice } from '@/shared/components/LostPageNotice';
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
      <div
        className='flex justify-center px-4 py-10 md:px-7'
        data-testid='workspace-role-forbidden'
      >
        <LostPageNotice
          title={t('navigation.guard.forbiddenTitle')}
          description={
            <p>
              {!effectiveRole || effectiveRole === 'USER'
                ? t('navigation.guard.forbiddenNoRole')
                : t('navigation.guard.forbiddenDesc', { role: workRoleLabel(effectiveRole, lang) })}
            </p>
          }
        >
          <ButtonLink to='/workspaces' variant='primary'>
            {t('navigation.guard.backToStudios')}
          </ButtonLink>
        </LostPageNotice>
      </div>
    );
  }

  return children ? <>{children}</> : <Outlet />;
};
