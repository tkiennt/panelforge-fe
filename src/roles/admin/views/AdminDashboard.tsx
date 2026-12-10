import React, { useEffect, useRef } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AdminDashboardView } from './AdminDashboardView';
import { AdminUserManagementView, type UserFilters } from './AdminUserManagementView';
import { AdminPlansView } from './AdminPlansView';
import { AdminSalesView } from './AdminSalesView';
import { AdminAuditLogView } from './AdminAuditLogView';
import { AdminStudioRevenueView } from './AdminStudioRevenueView';
import { AdminStorageUsageView } from './AdminStorageUsageView';
import { AIConfigurationView } from './modules/AIConfigurationView';
import { ResourcesView } from './modules/resources/ResourcesView';
import { SessionPolicySettings } from './modules/SessionPolicySettings';
import { EmailSettingsView } from './modules/EmailSettingsView';
import { EmailLogsView } from './modules/EmailLogsView';
import { PaymentSettings } from './modules/PaymentSettings';
import { AdminUserDetailView } from './modules/details/AdminUserDetailView';
import { AdminStudioDetailView } from './modules/details/AdminStudioDetailView';
import { SystemHealthView } from './modules/details/SystemHealthView';

function resolveLegacyRedirect(searchParams: URLSearchParams): string | null {
  const rawTab = searchParams.get('tab');
  if (!rawTab) return null;

  const user = searchParams.get('user');
  const studio = searchParams.get('studio');
  const view = searchParams.get('view');

  switch (rawTab) {
    case 'dashboard':
      return '/admin';
    case 'users':
      return user ? `/admin/users/${encodeURIComponent(user)}` : '/admin/users';
    case 'resources':
      return studio ? `/admin/studios/${encodeURIComponent(studio)}` : '/admin/studios';
    case 'storage':
      return '/admin/storage';
    case 'plans':
      return '/admin/plans';
    case 'payments':
      return searchParams.get('status') === 'Pending'
        ? '/admin/transactions?status=Pending'
        : '/admin/transactions';
    case 'bank':
      return '/admin/bank-account';
    case 'ai-config':
      if (view === 'routes') return '/admin/ai/routes';
      if (view === 'usage') return '/admin/ai/usage';
      return '/admin/ai/providers';
    case 'email-settings':
      return '/admin/email';
    case 'session-policy':
      return '/admin/policies';
    case 'system-health':
      return '/admin/health';
    case 'email-logs':
      return searchParams.get('result') === 'failed'
        ? '/admin/email-logs?result=failed'
        : '/admin/email-logs';
    case 'audit':
      return '/admin/audit';
    default:
      return '/admin';
  }
}

export const AdminDashboard: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const userFilters = useRef<UserFilters | undefined>(undefined);

  const legacyTarget = resolveLegacyRedirect(searchParams);
  const legacyUserEmail = searchParams.get('userEmail');
  const auditUserEmail =
    legacyUserEmail ?? (location.state as { auditUserEmail?: string } | null)?.auditUserEmail ?? '';

  useEffect(() => {
    if (!legacyUserEmail) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('userEmail');
        return next;
      },
      { replace: true, state: { auditUserEmail: legacyUserEmail } },
    );
  }, [legacyUserEmail, setSearchParams]);

  if (legacyTarget) {
    return <Navigate to={legacyTarget} replace state={location.state} />;
  }

  const subPath = location.pathname.replace(/^\/admin\/?/, '').replace(/\/+$/, '');
  const segments = subPath ? subPath.split('/') : [];

  const handleLegacyNavigate = (params: Record<string, string>) => {
    const target = resolveLegacyRedirect(new URLSearchParams(params)) ?? '/admin';
    navigate(target);
  };

  const renderContent = () => {
    if (segments.length === 0) {
      return <AdminDashboardView onNavigateToPayments={() => navigate('/admin/transactions')} />;
    }

    if (segments[0] === 'users') {
      if (segments[1]) {
        return (
          <AdminUserDetailView
            userId={segments[1]}
            onBack={() => navigate('/admin/users')}
            onOpenStudio={(id) => navigate(`/admin/studios/${encodeURIComponent(id)}`)}
            onOpenAudit={(email) =>
              navigate('/admin/audit', { state: { auditUserEmail: email } })
            }
          />
        );
      }
      return (
        <AdminUserManagementView
          initial={userFilters.current}
          onOpenUser={(id, filters) => {
            userFilters.current = filters;
            navigate(`/admin/users/${encodeURIComponent(id)}`);
          }}
        />
      );
    }

    if (segments[0] === 'studios') {
      if (segments[1]) {
        return (
          <AdminStudioDetailView
            workspaceId={segments[1]}
            onPolicy={() => navigate('/admin/policies')}
            onBack={() => navigate('/admin/studios')}
            onOpenUser={(id) => navigate(`/admin/users/${encodeURIComponent(id)}`)}
          />
        );
      }
      return <ResourcesView onOpenStudio={(id) => navigate(`/admin/studios/${encodeURIComponent(id)}`)} />;
    }

    if (segments[0] === 'plans') return <AdminPlansView />;
    if (segments[0] === 'transactions') {
      return (
        <AdminSalesView
          key={searchParams.toString()}
          pending={searchParams.get('status') === 'Pending'}
        />
      );
    }
    if (segments[0] === 'studio-revenue') return <AdminStudioRevenueView />;
    if (segments[0] === 'bank-account') return <PaymentSettings />;

    if (segments[0] === 'ai') {
      const view =
        segments[1] === 'routes'
          ? 'routes'
          : segments[1] === 'usage'
            ? 'usage'
            : 'providers';
      return (
        <AIConfigurationView
          view={view}
          onView={(nextView) => navigate(`/admin/ai/${nextView}`)}
        />
      );
    }

    if (segments[0] === 'email') {
      return <EmailSettingsView onLogs={() => navigate('/admin/email-logs')} />;
    }
    if (segments[0] === 'policies') {
      return (
        <SessionPolicySettings
          initialStudio={searchParams.get('studio')}
          onSelect={(studio) => navigate(`/admin/policies?studio=${encodeURIComponent(studio)}`)}
        />
      );
    }
    if (segments[0] === 'storage') return <AdminStorageUsageView />;
    if (segments[0] === 'health') return <SystemHealthView onNavigate={handleLegacyNavigate} />;
    if (segments[0] === 'email-logs') {
      return (
        <EmailLogsView
          key={searchParams.toString()}
          failed={searchParams.get('result') === 'failed'}
        />
      );
    }
    if (segments[0] === 'audit') {
      return <AdminAuditLogView key={auditUserEmail} initialUserEmail={auditUserEmail} />;
    }

    return <Navigate to='/admin' replace />;
  };

  return (
    <div className='flex-1 bg-admin-bg text-admin-ink antialiased'>
      <div className='w-full max-w-[1600px] mx-auto px-4 py-6 md:px-8 md:py-8 space-y-6'>
        {renderContent()}
      </div>
    </div>
  );
};
