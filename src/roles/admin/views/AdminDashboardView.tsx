import { useQuery } from '@tanstack/react-query';
import { paymentService } from '@/services/payment.service';
import { adminDetailService } from '@/services/adminDetail.service';
import { SIGNAL_TARGET } from './modules/details/SystemHealthView';
import { paymentsKey } from '@/shared/features/payments/paymentKeys';
import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  Shield,
  Landmark,
  Cpu,
  Layers,
  RefreshCw,
  HardDrive,
  List,
  ChevronRight,
  AlertCircle,
  Inbox,
} from 'lucide-react';
import { adminService, SystemStatsResponse } from '@/services/admin.service';
import { formatBytes, quotaService, AdminResourceOverviewDto } from '@/services/quota.service';
import { HealthBadge } from './modules/resources/ResourceUi';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import { AdminButton, AdminCard, AdminPageHeader, AdminStat } from './components/AdminUi';
import { adminFocusRing } from './components/adminUiStyles';
import { AdminOverviewCharts } from './components/AdminOverviewCharts';
import { OperationsInsights } from './components/OperationsInsights';
import { EmailHealthAlert } from './modules/EmailHealthAlert';

interface AdminDashboardViewProps {
  onNavigate?: (params: Record<string, string>) => void;
  onNavigateToUsers?: () => void;
  onNavigateToSettings?: () => void;
  onNavigateToAudit?: () => void;
  onNavigateToSessionPolicy?: () => void;
  onNavigateToPayments?: () => void;
  onNavigateToStorage?: () => void;
  /** Mở Tài nguyên với query phụ (view=requests, filter=attention…). */
  onNavigateToResources?: (extra?: Record<string, string>) => void;
  onNavigateToEmailSettings?: () => void;
  onNavigateToEmailLogs?: () => void;
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  onNavigate,
  onNavigateToUsers,
  onNavigateToSettings,
  onNavigateToAudit,
  onNavigateToSessionPolicy,
  onNavigateToPayments,
  onNavigateToStorage,
  onNavigateToResources,
  onNavigateToEmailSettings,
  onNavigateToEmailLogs,
}) => {
  const { t, lang } = useTranslation();
  const locale = lang === 'en' ? 'en-US' : 'vi-VN';
  const now = new Date();
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString();
  const sales = useQuery({
    queryKey: [...paymentsKey(null), 'monthly', from],
    queryFn: () => paymentService.getPayments(null, { from, to, pageSize: 1 }),
    retry: false,
  });
  const health = useQuery({
    queryKey: ['adminSystemHealth'],
    queryFn: () => adminDetailService.getSystemHealth(),
    retry: false,
    refetchInterval: 60000,
  });
  const signals = (health.data?.signals ?? [])
    .filter((s) => s.count > 0 && s.key !== 'pendingQuotaRequests')
    .sort((a, b) => Number(b.warning) - Number(a.warning) || b.count - a.count);
  const month = sales.data?.summary;
  const [stats, setStats] = useState<SystemStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);

  const [resources, setResources] = useState<AdminResourceOverviewDto | null>(null);

  const fetchStats = useCallback(async () => {
    setLoading(true);
    setError(false);
    // Hai nguồn độc lập: một bên lỗi vẫn hiện bên còn lại.
    const [statsResult, resourceResult] = await Promise.allSettled([
      adminService.fetchSystemStats(),
      quotaService.getResources(),
    ]);
    if (statsResult.status === 'fulfilled') setStats(statsResult.value);
    else setStats(null);
    if (resourceResult.status === 'fulfilled') setResources(resourceResult.value);
    else setResources(null);
    if (statsResult.status === 'rejected' || resourceResult.status === 'rejected') {
      console.error('Failed to load admin overview:', statsResult, resourceResult);
      setError(true);
    } else {
      setLastRefreshed(new Date());
    }
    setLoading(false);
  }, []);

  const attention = (resources?.studios ?? [])
    .filter((s) => s.health !== 'Ok')
    .sort((a, b) => (a.health === b.health ? 0 : a.health === 'Exhausted' ? -1 : 1))
    .slice(0, 6);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  const value = (n?: number) => (stats ? (n ?? 0).toLocaleString(locale) : loading ? '…' : '—');

  const shortcuts = [
    {
      label: t('admin.overview.shortcuts.users.label'),
      desc: t('admin.overview.shortcuts.users.desc'),
      icon: Users,
      onClick: onNavigateToUsers,
    },
    {
      label: t('admin.overview.shortcuts.aiConfig.label'),
      desc: t('admin.overview.shortcuts.aiConfig.desc'),
      icon: Cpu,
      onClick: onNavigateToSettings,
    },
    {
      label: t('admin.overview.shortcuts.storage.label'),
      desc: t('admin.overview.shortcuts.storage.desc'),
      icon: HardDrive,
      onClick: onNavigateToStorage,
    },
    {
      label: t('admin.overview.shortcuts.sessionPolicy.label'),
      desc: t('admin.overview.shortcuts.sessionPolicy.desc'),
      icon: Shield,
      onClick: onNavigateToSessionPolicy,
    },
    {
      label: t('admin.overview.shortcuts.payments.label'),
      desc: t('admin.overview.shortcuts.payments.desc'),
      icon: Landmark,
      onClick: onNavigateToPayments,
    },
    {
      label: t('admin.overview.shortcuts.audit.label'),
      desc: t('admin.overview.shortcuts.audit.desc'),
      icon: List,
      onClick: onNavigateToAudit,
    },
  ];

  return (
    <>
      <AdminPageHeader
        title={t('admin.overview.title')}
        actions={
          <>
            {lastRefreshed && (
              <span className='text-xs text-admin-muted tabular-nums'>
                {t('admin.overview.updatedAt', { time: lastRefreshed.toLocaleTimeString(locale) })}
              </span>
            )}
            <AdminButton
              onClick={() => {
                void fetchStats();
                void sales.refetch();
                void health.refetch();
              }}
              isLoading={loading}
              icon={<RefreshCw className='w-4 h-4' />}
            >
              {t('admin.overview.refresh')}
            </AdminButton>
          </>
        }
      />

      {error && (
        <div
          role='alert'
          className='flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl border border-red-200 bg-red-50 text-sm text-red-800'
        >
          <span className='flex items-center gap-2'>
            <AlertCircle className='w-4 h-4 shrink-0' aria-hidden />
            {t('admin.overview.errorLoading')}
          </span>
          <AdminButton size='sm' variant='danger' onClick={fetchStats}>
            {t('admin.overview.retry')}
          </AdminButton>
        </div>
      )}

      <EmailHealthAlert
        onOpenSettings={onNavigateToEmailSettings}
        onOpenLogs={onNavigateToEmailLogs}
      />

      <AdminCard
        title={t('admin.overview.attention.title')}
        actions={
          <AdminButton size='sm' onClick={() => onNavigateToResources?.({ filter: 'attention' })}>
            {t('admin.overview.attention.viewAll')}
          </AdminButton>
        }
        bodyClassName='p-2'
      >
        {(sales.isError || health.isError) && (
          <AdminButton
            size='sm'
            onClick={() => {
              void sales.refetch();
              void health.refetch();
            }}
          >
            {lang === 'vi' ? 'Dữ liệu chưa đầy đủ · Thử lại' : 'Partial data · Retry'}
          </AdminButton>
        )}
        {health.data?.dependencies
          .filter((d) => d.status !== 'Healthy')
          .map((d) => (
            <AdminButton
              key={d.key}
              size='sm'
              onClick={() => onNavigate?.({ tab: 'system-health' })}
            >
              {t('admin.health.dependency.' + d.key)} · {t('admin.health.status.' + d.status)}
            </AdminButton>
          ))}
        {signals.map((s) => (
          <div
            key={s.key}
            className='flex flex-wrap items-center justify-between gap-2 p-3 text-sm'
          >
            <span>
              {t('admin.health.signal.' + s.key + '.label')} · <strong>{s.count}</strong>
            </span>
            <AdminButton
              size='sm'
              onClick={() => onNavigate?.(SIGNAL_TARGET[s.key] ?? { tab: 'system-health' })}
            >
              {t('admin.health.open')}
            </AdminButton>
          </div>
        ))}
        {!resources ? (
          <p className='px-3 py-4 text-sm text-admin-muted'>
            {loading ? t('admin.overview.attention.loading') : '—'}
          </p>
        ) : attention.length === 0 && resources.pendingRequests === 0 ? (
          signals.length || health.isError || health.isLoading ? null : (
            <p className='px-3 py-4 text-sm text-admin-muted'>
              {t('admin.overview.attention.none')}
            </p>
          )
        ) : (
          <ul className='divide-y divide-admin-line'>
            {resources.pendingRequests > 0 && (
              <li>
                <button
                  type='button'
                  onClick={() => onNavigateToResources?.({ view: 'requests' })}
                  className={cn(
                    'w-full min-h-11 flex items-center gap-3 px-3 py-2.5 rounded-xl text-left text-sm hover:bg-admin-hover cursor-pointer',
                    adminFocusRing,
                  )}
                >
                  <Inbox className='w-4 h-4 text-admin-accent-text shrink-0' aria-hidden />
                  <span className='flex-1 min-w-0'>
                    {t('admin.overview.attention.pending', { count: resources.pendingRequests })}
                  </span>
                  <ChevronRight className='w-4 h-4 text-admin-muted shrink-0' aria-hidden />
                </button>
              </li>
            )}
            {attention.map((s) => (
              <li key={s.workspaceId}>
                <button
                  type='button'
                  onClick={() => onNavigateToResources?.({ studio: s.workspaceId })}
                  className={cn(
                    'grid min-h-11 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-xl px-3 py-2.5 text-left text-sm hover:bg-admin-hover cursor-pointer sm:grid-cols-[auto_minmax(0,1fr)_auto_auto]',
                    adminFocusRing,
                  )}
                >
                  <HealthBadge health={s.health} />
                  <span className='min-w-0 break-words font-medium' title={s.name}>
                    {s.name}
                  </span>
                  <span className='col-start-2 row-start-2 text-xs text-admin-muted tabular-nums sm:col-start-3 sm:row-start-1'>
                    {[
                      s.storage.percentUsed != null &&
                        `${t('admin.overview.attention.storage')} ${Math.round(s.storage.percentUsed)}%`,
                      s.aiTokens?.percentUsed != null &&
                        `${t('admin.overview.attention.tokens')} ${Math.round(s.aiTokens.percentUsed)}%`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  <ChevronRight
                    className='col-start-3 row-span-2 row-start-1 size-4 text-admin-muted sm:col-start-4 sm:row-span-1'
                    aria-hidden
                  />
                </button>
              </li>
            ))}
          </ul>
        )}
      </AdminCard>

      <section aria-labelledby='admin-key-metrics' className='space-y-3'>
        <h2 id='admin-key-metrics' className='text-base font-semibold text-admin-ink-strong'>
          {t('admin.overview.metrics.title')}
        </h2>
        <div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-5'>
          <div className='grid grid-cols-2 gap-3 sm:col-span-2'>
            <AdminStat
              label={t('admin.overview.totalUsers')}
              value={value(stats?.totalUsers)}
              icon={<Users className='size-5' />}
            />
            <AdminStat
              label={t('admin.overview.studios')}
              value={value(stats?.totalWorkspaces)}
              hint={
                stats &&
                t('admin.overview.metrics.memberships', {
                  count: stats.totalWorkspaceMembers.toLocaleString(locale),
                })
              }
              icon={<Layers className='size-5' />}
            />
          </div>
          <AdminStat
            label={t('admin.overview.metrics.packageRevenue')}
            value={
              month
                ? new Intl.NumberFormat(locale, { style: 'currency', currency: 'VND' }).format(
                    month.totalRevenueVnd,
                  )
                : sales.isLoading
                  ? '…'
                  : '—'
            }
            hint={
              month &&
              t('admin.overview.metrics.approvedOrders', {
                count: month.paidTransactionsCount.toLocaleString(locale),
              })
            }
            icon={<Landmark className='size-5' />}
          />
          <AdminStat
            label={t('admin.overview.metrics.storageUsed')}
            value={
              resources ? formatBytes(resources.totalStorageUsedBytes, locale) : loading ? '…' : '—'
            }
            icon={<HardDrive className='size-5' />}
          />
          <AdminStat
            label={t('admin.overview.metrics.aiTokens')}
            value={
              resources
                ? resources.totalTokensUsedThisMonth.toLocaleString(locale)
                : loading
                  ? '…'
                  : '—'
            }
            hint={
              resources &&
              t('admin.overview.resources.imagesMonth', {
                count: resources.totalImagesThisMonth.toLocaleString(locale),
              })
            }
            icon={<Cpu className='size-5' />}
          />
        </div>
      </section>

      <section aria-labelledby='admin-visual-insights' className='space-y-3'>
        <h2 id='admin-visual-insights' className='text-base font-semibold text-admin-ink-strong'>
          {t('admin.overview.charts.title')}
        </h2>
        <AdminOverviewCharts
          packageSales={month?.packageSales}
          monthDay={now.getUTCDate()}
          salesLoading={sales.isLoading}
          salesFailed={sales.isError}
          onRetrySales={() => void sales.refetch()}
          resources={resources}
          resourcesLoading={loading}
          onRetryResources={() => void fetchStats()}
        />
        {stats && (
          <OperationsInsights
            stats={stats}
            resources={resources}
            onStudio={(studio) => onNavigateToResources?.({ studio })}
          />
        )}
      </section>

      <AdminCard title={t('admin.overview.actionsTitle')} bodyClassName='p-2'>
        <ul className='grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-1'>
          {shortcuts.map((s) => {
            const Icon = s.icon;
            return (
              <li key={s.label}>
                <button
                  type='button'
                  onClick={s.onClick}
                  className={cn(
                    'w-full min-h-16 flex items-center gap-3 px-3 py-3 rounded-xl text-left hover:bg-admin-hover transition-colors cursor-pointer group',
                    adminFocusRing,
                  )}
                >
                  <span className='w-10 h-10 rounded-xl bg-admin-accent-soft text-admin-accent-text flex items-center justify-center shrink-0'>
                    <Icon className='w-5 h-5' aria-hidden />
                  </span>
                  <span className='min-w-0 flex-1'>
                    <span className='block text-sm font-semibold text-admin-ink-strong'>
                      {s.label}
                    </span>
                    <span className='block text-sm text-admin-muted'>{s.desc}</span>
                  </span>
                  <ChevronRight
                    className='w-4 h-4 text-admin-muted group-hover:text-admin-accent-text shrink-0'
                    aria-hidden
                  />
                </button>
              </li>
            );
          })}
        </ul>
      </AdminCard>
    </>
  );
};
