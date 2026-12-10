import { useRef } from 'react';
import { AdminPlansView } from './AdminPlansView';
import { AdminSalesView } from './AdminSalesView';
import type { UserFilters } from './AdminUserManagementView';
import React, { useEffect } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { AdminDashboardView } from './AdminDashboardView';
import { AdminUserManagementView } from './AdminUserManagementView';
import { AdminAuditLogView } from './AdminAuditLogView';
import { AIConfigurationView } from './modules/AIConfigurationView';
import { ResourcesView } from './modules/resources/ResourcesView';
import { SessionPolicySettings } from './modules/SessionPolicySettings';
import { EmailSettingsView } from './modules/EmailSettingsView';
import { EmailLogsView } from './modules/EmailLogsView';
import { PaymentSettings } from './modules/PaymentSettings';
import { AdminUserDetailView } from './modules/details/AdminUserDetailView';
import { AdminStudioDetailView } from './modules/details/AdminStudioDetailView';
import { SystemHealthView } from './modules/details/SystemHealthView';

export type AdminTab =
  | 'dashboard'
  | 'users'
  | 'plans'
  | 'bank'
  | 'ai-config'
  | 'resources'
  | 'session-policy'
  | 'email-settings'
  | 'email-logs'
  | 'payments'
  | 'audit'
  | 'system-health';

const VALID_TABS: AdminTab[] = [
  'dashboard',
  'users',
  'plans',
  'bank',
  'ai-config',
  'resources',
  'session-policy',
  'email-settings',
  'email-logs',
  'payments',
  'audit',
  'system-health',
];

/**
 * Nội dung Admin Portal. Khung (header "Admin Portal" + sidebar điều hướng) do AppShell dựng,
 * giống Publisher Portal; tab hiện hành lấy từ `?tab=` để menu AppShell và nội dung luôn khớp.
 */
export const AdminDashboard: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  // ?tab=storage (màn "Lưu trữ & quota" cũ) đã gộp vào Tài nguyên.
  const userFilters = useRef<UserFilters | undefined>(undefined);
  const rawTab = searchParams.get('tab');
  const tabParam = (rawTab === 'storage' ? 'resources' : rawTab) as AdminTab | null;
  const activeTab: AdminTab = tabParam && VALID_TABS.includes(tabParam) ? tabParam : 'dashboard';

  // Trang chi tiết là tham số con của tab danh sách để menu vẫn sáng đúng mục (OPS-30, OPS-31).
  const userId = activeTab === 'users' ? searchParams.get('user') : null;
  const studioId = activeTab === 'resources' ? searchParams.get('studio') : null;
  const openParams = (params: Record<string, string>) =>
    setSearchParams(new URLSearchParams(params));

  // Email lọc nhật ký đi qua history state, không lên URL (lịch sử trình duyệt, log proxy). TASK-63.
  const location = useLocation();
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

  const go = (tab: AdminTab) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (tab === 'dashboard') next.delete('tab');
      else next.set('tab', tab);
      return next;
    });
  };

  return (
    <div className='flex-1 bg-admin-bg text-admin-ink antialiased'>
      <div className='w-full max-w-[1600px] mx-auto px-4 py-6 md:px-8 md:py-8 space-y-6'>
        {activeTab === 'dashboard' && (
          <AdminDashboardView
            onNavigate={openParams}
            onNavigateToUsers={() => go('users')}
            onNavigateToSettings={() => go('ai-config')}
            onNavigateToAudit={() => go('audit')}
            onNavigateToSessionPolicy={() => go('session-policy')}
            onNavigateToEmailSettings={() => go('email-settings')}
            onNavigateToEmailLogs={() => openParams({ tab: 'email-logs', result: 'failed' })}
            onNavigateToPayments={() => go('payments')}
            onNavigateToStorage={() => go('resources')}
            onNavigateToResources={(extra) =>
              setSearchParams(new URLSearchParams({ tab: 'resources', ...extra }))
            }
          />
        )}
        {activeTab === 'users' &&
          (userId ? (
            <AdminUserDetailView
              userId={userId}
              onBack={() => openParams({ tab: 'users' })}
              onOpenStudio={(id) => openParams({ tab: 'resources', studio: id })}
              onOpenAudit={(email) =>
                setSearchParams(new URLSearchParams({ tab: 'audit' }), {
                  state: { auditUserEmail: email },
                })
              }
            />
          ) : (
            <AdminUserManagementView
              initial={userFilters.current}
              onOpenUser={(id, filters) => {
                userFilters.current = filters;
                openParams({ tab: 'users', user: id });
              }}
            />
          ))}
        {activeTab === 'ai-config' && (
          <AIConfigurationView
            view={searchParams.get('view')}
            onView={(view) => openParams({ tab: 'ai-config', view })}
          />
        )}
        {activeTab === 'resources' &&
          (studioId ? (
            <AdminStudioDetailView
              workspaceId={studioId}
              onPolicy={() => openParams({ tab: 'session-policy', studio: studioId })}
              onBack={() => openParams({ tab: 'resources' })}
              onOpenUser={(id) => openParams({ tab: 'users', user: id })}
            />
          ) : (
            <ResourcesView />
          ))}
        {activeTab === 'session-policy' && (
          <SessionPolicySettings
            initialStudio={searchParams.get('studio')}
            onSelect={(studio) => openParams({ tab: 'session-policy', studio })}
          />
        )}
        {activeTab === 'email-settings' && (
          <EmailSettingsView onLogs={() => openParams({ tab: 'email-logs' })} />
        )}
        {activeTab === 'email-logs' && (
          <EmailLogsView
            key={searchParams.toString()}
            failed={searchParams.get('result') === 'failed'}
          />
        )}
        {activeTab === 'plans' && <AdminPlansView />}
        {activeTab === 'bank' && <PaymentSettings />}
        {activeTab === 'payments' && (
          <AdminSalesView
            key={searchParams.toString()}
            pending={searchParams.get('status') === 'Pending'}
          />
        )}
        {activeTab === 'audit' && (
          <AdminAuditLogView key={auditUserEmail} initialUserEmail={auditUserEmail} />
        )}
        {activeTab === 'system-health' && <SystemHealthView onNavigate={openParams} />}
      </div>
    </div>
  );
};
