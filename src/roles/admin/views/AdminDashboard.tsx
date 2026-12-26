import './admin.css';
import React, { useEffect, useRef } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import { AdminSectionTabs } from './components/AdminSectionTabs';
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
      if (view === 'exceptions' || view === 'reconciliation')
        return `/admin/transactions?view=${view}`;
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
  const { t } = useTranslation();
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

  const go = (id: string) => navigate(`/admin/${id}`);
  const usersTabs = (
    <AdminSectionTabs
      group={t('admin.nav.groups.usersAndStudios')}
      value={segments[0]}
      onChange={go}
      items={[
        { id: 'users', label: t('admin.nav.items.users') },
        { id: 'studios', label: t('admin.nav.items.studios') },
      ]}
    />
  );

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
            onOpenAudit={(email) => navigate('/admin/audit', { state: { auditUserEmail: email } })}
          />
        );
      }
      return (
        <>
          {usersTabs}
          <div
            className='space-y-4 min-w-0'
            role='tabpanel'
            id={`admin-panel-${segments[0]}`}
            aria-labelledby={`admin-tab-${segments[0]}`}
          >
            {' '}
            <AdminUserManagementView
              initial={userFilters.current}
              onOpenUser={(id, filters) => {
                userFilters.current = filters;
                navigate(`/admin/users/${encodeURIComponent(id)}`);
              }}
            />
          </div>
        </>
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
      return (
        <>
          {usersTabs}
          <div
            className='space-y-4 min-w-0'
            role='tabpanel'
            id={`admin-panel-${segments[0]}`}
            aria-labelledby={`admin-tab-${segments[0]}`}
          >
            {' '}
            <ResourcesView
              onOpenStudio={(id) => navigate(`/admin/studios/${encodeURIComponent(id)}`)}
            />
          </div>
        </>
      );
    }

    if (['plans', 'transactions', 'studio-revenue', 'bank-account'].includes(segments[0])) {
      const financeTab = segments[0];
      return (
        <div className='space-y-4'>
          <AdminSectionTabs
            group={t('admin.nav.groups.business')}
            value={financeTab}
            onChange={go}
            items={[
              { id: 'transactions', label: t('admin.nav.items.payments') },
              { id: 'studio-revenue', label: t('admin.nav.items.studioRevenue') },
              { id: 'plans', label: t('admin.nav.items.plans') },
              { id: 'bank-account', label: t('admin.nav.items.bank') },
            ]}
          />
          <div
            className='space-y-4 min-w-0'
            role='tabpanel'
            id={`admin-panel-${financeTab}`}
            aria-labelledby={`admin-tab-${financeTab}`}
          >
            {' '}
            {financeTab === 'plans' && <AdminPlansView />}
            {financeTab === 'transactions' && (
              <AdminSalesView
                key={searchParams.toString()}
                pending={searchParams.get('status') === 'Pending'}
              />
            )}
            {financeTab === 'studio-revenue' && <AdminStudioRevenueView />}
            {financeTab === 'bank-account' && <PaymentSettings />}
          </div>
        </div>
      );
    }

    if (segments[0] === 'ai') {
      const aiTab = segments[1] === 'routes' || segments[1] === 'usage' ? segments[1] : 'providers';
      return (
        <div className='space-y-4'>
          <AdminSectionTabs
            group={t('admin.nav.groups.ai')}
            value={aiTab}
            onChange={(next) => navigate(`/admin/ai/${next}`)}
            items={[
              { id: 'providers', label: t('admin.nav.items.aiProviders') },
              { id: 'routes', label: t('admin.nav.items.aiRoutes') },
              { id: 'usage', label: t('admin.nav.items.aiUsage') },
            ]}
          />
          <div
            className='space-y-4 min-w-0'
            role='tabpanel'
            id={`admin-panel-${aiTab}`}
            aria-labelledby={`admin-tab-${aiTab}`}
          >
            {' '}
            <AIConfigurationView
              view={aiTab === 'usage' ? 'reports' : aiTab}
              onView={(nextView) =>
                navigate(
                  `/admin/ai/${nextView === 'reports' ? 'usage' : nextView === 'routes' ? 'routes' : 'providers'}`,
                )
              }
            />
          </div>
        </div>
      );
    }

    if (['storage', 'email', 'policies'].includes(segments[0])) {
      const sysTab = segments[0];
      return (
        <div className='space-y-4'>
          <AdminSectionTabs
            group={t('admin.nav.groups.system')}
            value={sysTab}
            onChange={go}
            items={[
              { id: 'storage', label: t('admin.nav.items.storage') },
              { id: 'email', label: t('admin.nav.items.emailSettings') },
              { id: 'policies', label: t('admin.nav.items.sessionPolicy') },
            ]}
          />
          <div
            className='space-y-4 min-w-0'
            role='tabpanel'
            id={`admin-panel-${sysTab}`}
            aria-labelledby={`admin-tab-${sysTab}`}
          >
            {' '}
            {sysTab === 'storage' && <AdminStorageUsageView />}
            {sysTab === 'email' && (
              <EmailSettingsView onLogs={() => navigate('/admin/email-logs')} />
            )}
            {sysTab === 'policies' && (
              <SessionPolicySettings
                initialStudio={searchParams.get('studio')}
                onSelect={(studio) =>
                  navigate(`/admin/policies?studio=${encodeURIComponent(studio)}`)
                }
              />
            )}
          </div>
        </div>
      );
    }
    if (['health', 'email-logs', 'audit'].includes(segments[0])) {
      const monTab = segments[0];
      return (
        <div className='space-y-4'>
          <AdminSectionTabs
            group={t('admin.nav.groups.monitoring')}
            value={monTab}
            onChange={go}
            items={[
              { id: 'health', label: t('admin.nav.items.systemHealth') },
              { id: 'email-logs', label: t('admin.nav.items.emailLogs') },
              { id: 'audit', label: t('admin.nav.items.audit') },
            ]}
          />
          <div
            className='space-y-4 min-w-0'
            role='tabpanel'
            id={`admin-panel-${monTab}`}
            aria-labelledby={`admin-tab-${monTab}`}
          >
            {' '}
            {monTab === 'health' && <SystemHealthView onNavigate={handleLegacyNavigate} />}
            {monTab === 'email-logs' && (
              <EmailLogsView
                key={searchParams.toString()}
                failed={searchParams.get('result') === 'failed'}
              />
            )}
            {monTab === 'audit' && (
              <AdminAuditLogView key={auditUserEmail} initialUserEmail={auditUserEmail} />
            )}
          </div>
        </div>
      );
    }

    return <Navigate to='/admin' replace />;
  };

  return (
    <div className='pf-admin min-w-0 flex-1 bg-studio-paper-pure text-studio-ink antialiased'>
      <div className='mx-auto w-full max-w-[1600px] min-w-0 space-y-4 px-4 pt-4 pb-10 md:px-7 md:pt-5'>
        {renderContent()}
      </div>
    </div>
  );
};
