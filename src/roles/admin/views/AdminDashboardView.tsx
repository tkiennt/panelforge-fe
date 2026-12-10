import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  Coins,
  Cpu,
  FileWarning,
  HardDrive,
  MailWarning,
  Package,
  RefreshCw,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import {
  adminService,
  type PlatformMonthlyRevenueDto,
  type StorageUsageDto,
} from '@/services/admin.service';
import { adminDetailService, type SystemHealthDto } from '@/services/adminDetail.service';
import { quotaService, type AdminResourceOverviewDto } from '@/services/quota.service';
import { cn } from '@/lib/utils';
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminPageHeader,
} from './components/AdminUi';
import {
  BulletBar,
  DashboardErrorState,
  StackedBarChart,
} from '@/shared/ui/dashboard';

function formatVnd(n: number): string {
  return `${n.toLocaleString('vi-VN')} ₫`;
}

function formatCompactVnd(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1).replace(/\.0$/, '').replace('.', ',')}tỷ`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '').replace('.', ',')}tr`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return `${n}đ`;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(Math.abs(bytes)) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export const AdminDashboardView: React.FC<{ onNavigateToPayments?: () => void }> = () => {
  const navigate = useNavigate();
  const [health, setHealth] = useState<SystemHealthDto | null>(null);
  const [monthly, setMonthly] = useState<PlatformMonthlyRevenueDto[]>([]);
  const [storage, setStorage] = useState<StorageUsageDto | null>(null);
  const [resources, setResources] = useState<AdminResourceOverviewDto | null>(null);
  const [forecasts, setForecasts] = useState<
    { workspaceId: string; name: string; daysRemaining: number }[]
  >([]);
  const [aiCostUsd, setAiCostUsd] = useState<number>(0);
  const [aiTokensMonth, setAiTokensMonth] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const now = new Date();
      const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
      const [h, m, st, res, stats, aiUsage] = await Promise.all([
        adminDetailService.getSystemHealth(),
        adminService.getPlatformMonthlyRevenue(12),
        adminService.getStorageUsage().catch(() => null),
        quotaService.getResources().catch(() => null),
        adminService.getSystemStats().catch(() => null),
        adminService.getAiUsage({ from: monthStart }).catch(() => null),
      ]);
      setHealth(h);
      setMonthly(m);
      setStorage(st);
      setResources(res);
      setForecasts(stats?.forecasts ?? []);
      setAiTokensMonth(aiUsage?.totalTokens ?? res?.totalTokensUsedThisMonth ?? 0);
      setAiCostUsd(aiUsage?.totalCostUsd ?? 0);
    } catch (e: any) {
      setError(e?.message ?? 'Không tải được dữ liệu bảng điều khiển.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (error) {
    return (
      <div className='space-y-6'>
        <AdminPageHeader title='Bảng điều khiển' />
        <DashboardErrorState description={error} onRetry={() => load()} />
      </div>
    );
  }

  const sig = (key: string) => health?.signals.find((s) => s.key === key)?.count ?? 0;

  const pendingItems = [
    {
      key: 'paymentExceptions',
      label: 'Tiền vào không cộng được Ví',
      count: sig('paymentExceptions'),
      href: '/admin/transactions?tab=exceptions',
      tone: 'danger' as const,
    },
    {
      key: 'sepayReconciliationMismatch',
      label: 'Lệch đối soát SePay',
      count: sig('sepayReconciliationMismatch'),
      href: '/admin/transactions?tab=reconciliation',
      tone: 'warning' as const,
    },
    {
      key: 'paymentDisputes',
      label: 'Báo lỗi giao dịch',
      count: sig('paymentDisputes'),
      href: '/admin/transactions?tab=exceptions',
      tone: 'warning' as const,
    },
    {
      key: 'aiRoutesMissing',
      label: 'Chức năng AI chưa có tuyến',
      count: sig('aiRoutesMissing'),
      href: '/admin/ai/routes',
      tone: 'accent' as const,
    },
    {
      key: 'aiAuthFailing',
      label: 'API AI lỗi xác thực',
      count: sig('aiAuthFailing'),
      href: '/admin/ai/providers',
      tone: 'danger' as const,
    },
  ].filter((item) => item.count > 0);

  const currentMonth = monthly.find((m) => m.isCurrentMonth) ?? monthly[monthly.length - 1];
  const exhaustedCount = resources?.exhaustedStudios ?? 0;

  const r2Note = storage?.measuredAtUtc
    ? `đo lúc ${new Date(storage.measuredAtUtc).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`
    : 'Chưa đo';

  const stackedData = monthly.map((m) => ({
    label: m.month.slice(5),
    values: {
      topups: m.topupsVnd,
      packages: m.packagesVnd,
    },
    total: m.topupsVnd + m.packagesVnd,
  }));

  const currentMonthLabel = currentMonth ? `tháng ${currentMonth.month.slice(5)} đến hôm nay` : '';

  const incidentCells = [
    { label: 'Lỗi gọi AI', value: sig('aiCallsFailed24h'), severity: 'danger' as const, icon: Bot },
    { label: 'Run AI kẹt', value: sig('aiRunsStuck'), severity: 'warning' as const, icon: Activity },
    {
      label: 'Dùng API dự phòng',
      value: sig('aiFallback24h'),
      severity: 'warning' as const,
      icon: RefreshCw,
    },
    {
      label: 'Export lỗi/kẹt',
      value: sig('exportsFailed24h') + sig('exportsStuck'),
      severity: 'danger' as const,
      icon: FileWarning,
    },
    {
      label: 'Email lỗi',
      value: sig('emailsFailed24h'),
      severity: 'danger' as const,
      icon: MailWarning,
    },
    {
      label: 'Studio hết hạn mức',
      value: exhaustedCount,
      severity: 'warning' as const,
      icon: ShieldAlert,
    },
  ];

  const monthMetrics = [
    {
      label: 'Tiền nạp Ví',
      value: formatVnd(currentMonth?.topupsVnd ?? 0),
      sub: 'Tháng này',
      icon: Wallet,
    },
    {
      label: 'Doanh thu bán gói',
      value: formatVnd(currentMonth?.packagesVnd ?? 0),
      sub: 'Tháng này',
      icon: Package,
    },
    {
      label: 'Token AI chữ',
      value: aiTokensMonth.toLocaleString('vi-VN'),
      sub: `${aiCostUsd.toFixed(2)} USD`,
      icon: Cpu,
    },
    {
      label: 'Dung lượng R2',
      value: storage ? formatBytes(storage.totalBytes) : 'Chưa đo',
      sub: r2Note,
      icon: HardDrive,
    },
  ];

  return (
    <div className='space-y-6'>
      <AdminPageHeader title='Bảng điều khiển' />

      <section className='rounded-2xl bg-[#3b2d22] text-[#fcfbf8] shadow-soft-sm overflow-hidden'>
        <div className='px-5 py-3 border-b border-white/10 flex items-center justify-between'>
          <h2 className='text-sm font-semibold tracking-wide text-stone-200'>Tháng này</h2>
          <span className='text-xs text-stone-400 tabular-nums'>
            {currentMonthLabel || 'Tháng hiện tại'}
          </span>
        </div>
        <div className='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/10'>
          {monthMetrics.map((m) => {
            const Icon = m.icon;
            return (
              <div key={m.label} className='p-5 flex items-start justify-between gap-3'>
                <div className='min-w-0'>
                  <div className='text-xs font-medium text-stone-300'>{m.label}</div>
                  <div className='mt-1.5 text-2xl font-bold tabular-nums text-white truncate'>
                    {m.value}
                  </div>
                  <div className='mt-1 text-xs text-stone-400 tabular-nums'>{m.sub}</div>
                </div>
                <span
                  className='inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-orange-500/20 text-orange-400'
                  aria-hidden='true'
                >
                  <Icon className='size-5' />
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <div className='grid grid-cols-1 lg:grid-cols-12 gap-6'>
        <div className='lg:col-span-5'>
          <AdminCard
            title={
              <span className='inline-flex items-center gap-2'>
                <span>Việc chờ bạn</span>
                {pendingItems.length > 0 && (
                  <AdminBadge tone='accent'>{pendingItems.length}</AdminBadge>
                )}
              </span>
            }
            className='h-full'
          >
            {loading ? (
              <div className='text-xs text-admin-muted'>Đang tải...</div>
            ) : pendingItems.length === 0 ? (
              <div className='flex items-center gap-2.5 text-sm text-admin-muted py-4'>
                <CheckCircle2 className='size-4 text-emerald-600 shrink-0' aria-hidden='true' />
                <span>Không có việc chờ</span>
              </div>
            ) : (
              <ul className='space-y-2.5'>
                {pendingItems.map((item) => (
                  <li
                    key={item.key}
                    className={cn(
                      'flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3',
                      item.tone === 'danger'
                        ? 'border-red-200 bg-red-50/70 dark:border-red-900/50 dark:bg-red-950/20'
                        : item.tone === 'warning'
                          ? 'border-amber-200 bg-amber-50/70 dark:border-amber-900/50 dark:bg-amber-950/20'
                          : 'border-admin-accent/30 bg-admin-accent-soft/70',
                    )}
                  >
                    <div className='flex items-center gap-3 min-w-0'>
                      <span
                        className={cn(
                          'inline-flex size-8 shrink-0 items-center justify-center rounded-full',
                          item.tone === 'danger'
                            ? 'bg-red-100 text-red-700'
                            : item.tone === 'warning'
                              ? 'bg-amber-100 text-amber-700'
                              : 'bg-admin-accent-soft text-admin-accent-text',
                        )}
                        aria-hidden='true'
                      >
                        <AlertTriangle className='size-4' />
                      </span>
                      <span className='text-sm font-medium text-admin-ink-strong truncate'>
                        {item.label}
                      </span>
                    </div>
                    <div className='flex items-center gap-2.5 shrink-0'>
                      <AdminBadge tone={item.tone}>
                        <span className='tabular-nums font-semibold'>
                          {item.count.toLocaleString('vi-VN')}
                        </span>
                      </AdminBadge>
                      <AdminButton
                        variant='primary'
                        size='sm'
                        onClick={() => navigate(item.href)}
                        icon={<ArrowUpRight className='size-3.5' />}
                      >
                        Xử lý
                      </AdminButton>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </AdminCard>
        </div>

        <div className='lg:col-span-7'>
          <AdminCard
            title='Doanh thu theo tháng'
            description={
              currentMonthLabel ? `VNĐ, 12 tháng (${currentMonthLabel})` : 'VNĐ, 12 tháng gần nhất'
            }
            actions={
              <div className='flex items-center gap-4 text-xs text-admin-muted'>
                <span className='inline-flex items-center gap-1.5'>
                  <span
                    aria-hidden='true'
                    className='size-2.5 rounded-xs bg-[var(--color-admin-accent,#F97316)]'
                  />
                  <span>Nạp Ví</span>
                </span>
                <span className='inline-flex items-center gap-1.5'>
                  <span
                    aria-hidden='true'
                    className='size-2.5 rounded-xs bg-orange-300 dark:bg-orange-700'
                  />
                  <span>Bán gói</span>
                </span>
              </div>
            }
            className='h-full'
          >
            {monthly.length === 0 ? (
              <div className='text-sm text-admin-muted py-4'>Chưa có dữ liệu</div>
            ) : (
              <StackedBarChart
                data={stackedData}
                series={[
                  {
                    key: 'topups',
                    label: 'Nạp Ví',
                    className: 'fill-[var(--color-admin-accent,#F97316)]',
                  },
                  {
                    key: 'packages',
                    label: 'Bán gói',
                    className: 'fill-orange-300 dark:fill-orange-700',
                  },
                ]}
                formatValue={formatCompactVnd}
                showGridlines
                height={210}
              />
            )}
          </AdminCard>
        </div>
      </div>

      <AdminCard title='Sự cố 24 giờ'>
        <div className='grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3'>
          {incidentCells.map((cell) => {
            const active = cell.value > 0;
            const Icon = cell.icon;
            return (
              <div
                key={cell.label}
                className={cn(
                  'rounded-xl border p-3.5 transition-colors flex flex-col justify-between gap-2.5',
                  active
                    ? cell.severity === 'danger'
                      ? 'border-red-300 bg-red-50/70 dark:border-red-900/60 dark:bg-red-950/30'
                      : 'border-amber-300 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/30'
                    : 'border-admin-line bg-admin-field/60',
                )}
              >
                <span
                  className={cn(
                    'inline-flex size-8 items-center justify-center rounded-lg',
                    active
                      ? cell.severity === 'danger'
                        ? 'bg-red-100 text-red-700'
                        : 'bg-amber-100 text-amber-700'
                      : 'bg-admin-accent-soft/70 text-admin-accent-text',
                  )}
                  aria-hidden='true'
                >
                  <Icon className='size-4' />
                </span>
                <div>
                  <div className='text-xs text-admin-muted truncate'>{cell.label}</div>
                  <div
                    className={cn(
                      'mt-0.5 text-xl font-bold tabular-nums',
                      active
                        ? cell.severity === 'danger'
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-amber-700 dark:text-amber-400'
                        : 'text-admin-ink-strong',
                    )}
                  >
                    {cell.value}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </AdminCard>

      <AdminCard
        title='Sắp hết hạn mức'
        description='Dự báo theo 28 ngày gần nhất'
        actions={<Coins className='size-4 text-admin-muted' aria-hidden='true' />}
      >
        {forecasts.length === 0 ? (
          <div className='text-sm text-admin-muted py-2'>Không có Studio sắp hết hạn mức</div>
        ) : (
          <ul className='divide-y divide-admin-line/60'>
            {forecasts.map((f) => {
              const studio = resources?.studios.find((s) => s.workspaceId === f.workspaceId);
              const used = studio?.storage.used ?? 0;
              const quota = studio?.storage.quota ?? 1;
              return (
                <li
                  key={f.workspaceId}
                  className='flex flex-wrap items-center justify-between gap-4 py-3 first:pt-0 last:pb-0'
                >
                  <button
                    type='button'
                    onClick={() => navigate(`/admin/studios/${encodeURIComponent(f.workspaceId)}`)}
                    className='text-sm font-medium text-admin-ink-strong hover:text-admin-accent-text hover:underline cursor-pointer min-w-[160px] text-left'
                  >
                    {f.name}
                  </button>
                  <div className='flex-1 min-w-[180px] max-w-md'>
                    <BulletBar
                      segments={[
                        {
                          value: used,
                          className: 'bg-[var(--color-admin-accent,#F97316)]',
                        },
                      ]}
                      target={Math.max(quota, 1)}
                      max={Math.max(quota, used, 1)}
                      label={`${f.name} storage`}
                    />
                  </div>
                  <AdminBadge tone={f.daysRemaining <= 7 ? 'danger' : 'warning'}>
                    <span className='tabular-nums'>Còn {f.daysRemaining} ngày</span>
                  </AdminBadge>
                </li>
              );
            })}
          </ul>
        )}
      </AdminCard>
    </div>
  );
};
