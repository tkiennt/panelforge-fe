import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowDownLeft,
  Bot,
  CheckCircle2,
  ChevronRight,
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
import { paymentService, type PaymentTransactionDto } from '@/services/payment.service';
import { quotaService, type AdminResourceOverviewDto } from '@/services/quota.service';
import { cn } from '@/lib/utils';
import { AdminButton, AdminCard, AdminPageHeader } from './components/AdminUi';
import { BulletBar, DashboardErrorState, StackedBarChart } from '@/shared/ui/dashboard';

function formatVnd(n: number): string {
  return `${n.toLocaleString('vi-VN')} ₫`;
}

function formatCompactVnd(n: number): string {
  if (n >= 1_000_000_000)
    return `${(n / 1_000_000_000).toFixed(1).replace(/\.0$/, '').replace('.', ',')}tỷ`;
  if (n >= 1_000_000)
    return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '').replace('.', ',')}tr`;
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
  const [aiMonth, setAiMonth] = useState({ calls: 0, tokens: 0, costUsd: 0 });
  const [recentTx, setRecentTx] = useState<PaymentTransactionDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Dự báo ngày hết chỉ có khi Studio có lịch sử tải lên; Studio đã vượt ngưỡng cảnh báo vẫn phải hiện.
  const threshold = resources?.warningThresholdPercent ?? 80;
  const nearStudios = (resources?.studios ?? [])
    .filter(
      (s) =>
        !s.storage.isUnlimited &&
        s.storage.quota > 0 &&
        ((s.storage.percentUsed ?? 0) >= threshold ||
          forecasts.some((f) => f.workspaceId === s.workspaceId)),
    )
    .map((s) => ({
      workspaceId: s.workspaceId,
      name: s.name,
      used: s.storage.used,
      quota: s.storage.quota,
      percent: s.storage.percentUsed ?? 0,
      daysRemaining: forecasts.find((f) => f.workspaceId === s.workspaceId)?.daysRemaining ?? null,
    }))
    .sort((a, b) => b.percent - a.percent);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const now = new Date();
      const monthStart = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
      ).toISOString();
      const [h, m, st, res, stats, aiUsage, payments] = await Promise.all([
        adminDetailService.getSystemHealth(),
        adminService.getPlatformMonthlyRevenue(12),
        adminService.getStorageUsage().catch(() => null),
        quotaService.getResources().catch(() => null),
        adminService.getSystemStats().catch(() => null),
        adminService.getAiUsage({ from: monthStart }).catch(() => null),
        paymentService.getPayments(null, { pageIndex: 1, pageSize: 5 }).catch(() => null),
      ]);
      setHealth(h);
      setMonthly(m);
      setStorage(st);
      setResources(res);
      setForecasts(stats?.forecasts ?? []);
      // Gộp mọi API (chữ, ảnh, dịch) của mọi Studio: đây là mức sử dụng AI chung của nền tảng.
      setAiMonth(
        (aiUsage ?? []).reduce(
          (acc, row) => ({
            calls: acc.calls + row.callCount,
            tokens: acc.tokens + row.totalTokens,
            costUsd: acc.costUsd + row.totalCostUsd,
          }),
          { calls: 0, tokens: 0, costUsd: 0 },
        ),
      );
      setRecentTx(payments?.items ?? []);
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
      href: '/admin/transactions?view=exceptions',
      tone: 'danger' as const,
    },
    {
      key: 'sepayReconciliationMismatch',
      label: 'Lệch đối soát SePay',
      count: sig('sepayReconciliationMismatch'),
      href: '/admin/transactions?view=reconciliation',
      tone: 'warning' as const,
    },
    {
      key: 'paymentDisputes',
      label: 'Báo lỗi giao dịch',
      count: sig('paymentDisputes'),
      href: '/admin/transactions?view=exceptions',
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
    {
      label: 'Run AI kẹt',
      value: sig('aiRunsStuck'),
      severity: 'warning' as const,
      icon: Activity,
    },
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
      label: 'Sử dụng AI',
      value: `${aiMonth.calls.toLocaleString('vi-VN')} lượt`,
      sub: `${aiMonth.tokens.toLocaleString('vi-VN')} token · ${aiMonth.costUsd.toFixed(2)} USD`,
      icon: Cpu,
    },
    {
      label: 'Dung lượng R2',
      value: storage ? formatBytes(storage.totalBytes) : 'Chưa đo',
      sub: r2Note,
      icon: HardDrive,
    },
  ];

  const monthHeroRevenue = (currentMonth?.topupsVnd ?? 0) + (currentMonth?.packagesVnd ?? 0);

  return (
    <div className='space-y-6'>
      <AdminPageHeader
        title='Bảng điều khiển'
        actions={
          <AdminButton
            variant='secondary'
            size='sm'
            onClick={() => void load()}
            isLoading={loading}
            icon={<RefreshCw className='size-3.5' />}
          >
            Tải lại
          </AdminButton>
        }
      />

      <div className='grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch'>
        <div className='lg:col-span-8'>
          <AdminCard
            title='Doanh thu theo tháng'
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
            <div className='mb-3'>
              <div className='text-3xl font-bold tabular-nums text-admin-ink-strong leading-tight'>
                {formatVnd(monthHeroRevenue)}
              </div>
              <div className='mt-0.5 text-xs text-admin-muted'>
                {currentMonthLabel
                  ? `Tháng ${currentMonth?.month.slice(5)} · đến hôm nay`
                  : 'VNĐ, 12 tháng gần nhất'}
              </div>
            </div>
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
                height={195}
              />
            )}
          </AdminCard>
        </div>

        <div className='lg:col-span-4'>
          <AdminCard title='Việc chờ bạn' className='h-full'>
            {loading && !health ? (
              <div className='text-sm text-admin-muted py-2'>Đang tải…</div>
            ) : pendingItems.length === 0 ? (
              <div className='flex items-center gap-2.5 text-sm text-emerald-700 dark:text-emerald-400 py-2'>
                <CheckCircle2 className='size-4 shrink-0' />
                <span>Không có việc chờ xử lý</span>
              </div>
            ) : (
              <ul className='divide-y divide-admin-line/60'>
                {pendingItems.map((item) => (
                  <li key={item.key}>
                    <button
                      type='button'
                      onClick={() => navigate(item.href)}
                      className='w-full flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0 text-left hover:opacity-85 cursor-pointer transition-opacity'
                    >
                      <div className='flex items-center gap-3 min-w-0'>
                        <span
                          className={cn(
                            'inline-flex size-8.5 shrink-0 items-center justify-center rounded-xl',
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
                        <span className='text-sm font-semibold text-admin-ink-strong truncate'>
                          {item.label}
                        </span>
                      </div>
                      <span className='text-lg font-bold tabular-nums text-admin-ink-strong shrink-0'>
                        {item.count.toLocaleString('vi-VN')}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </AdminCard>
        </div>
      </div>

      <section className='rounded-2xl bg-[#3B2F28] text-[#FAF7F2] shadow-soft-sm overflow-hidden'>
        <div className='px-6 pt-5 pb-1 flex items-center justify-between'>
          <h2 className='text-sm font-semibold text-[#FAF7F2]'>
            {currentMonth ? `Tháng ${currentMonth.month.slice(5)}` : 'Tháng này'}
          </h2>
          <span className='text-xs text-[#D6CBBE]'>đến hôm nay</span>
        </div>
        <div className='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#5A4A40]'>
          {monthMetrics.map((m) => {
            const Icon = m.icon;
            return (
              <div key={m.label} className='px-6 py-4 flex items-start gap-3.5'>
                <span
                  className='inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-orange-400/15 text-[#FDBA74]'
                  aria-hidden='true'
                >
                  <Icon className='size-5' />
                </span>
                <div className='min-w-0'>
                  <div className='text-xs text-[#D6CBBE]'>{m.label}</div>
                  <div className='mt-1 text-2xl font-bold tabular-nums text-white'>{m.value}</div>
                  <div className='mt-0.5 text-[11px] text-[#D6CBBE]/85'>{m.sub}</div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className='rounded-3xl bg-[#FBEBDD] dark:bg-admin-subtle/60 p-4 sm:p-5 space-y-5'>
        <div>
          <h2 className='text-base font-semibold text-admin-ink-strong px-1 mb-3'>Sự cố 24 giờ</h2>
          <div className='grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3'>
            {incidentCells.map((cell) => {
              const active = cell.value > 0;
              const Icon = cell.icon;
              return (
                <div
                  key={cell.label}
                  className={cn(
                    'rounded-2xl border border-admin-line bg-admin-card p-3.5 flex flex-col justify-between gap-2.5',
                    !active && 'opacity-70',
                  )}
                >
                  <div className='flex items-start justify-between gap-2'>
                    <span
                      className='inline-flex size-8 items-center justify-center rounded-lg bg-admin-subtle text-admin-ink'
                      aria-hidden='true'
                    >
                      <Icon className='size-4' />
                    </span>
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
                        !active
                          ? 'bg-emerald-50 text-emerald-700'
                          : cell.severity === 'danger'
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-amber-50 text-amber-700',
                      )}
                    >
                      {active ? 'Có lỗi' : 'Ổn'}
                    </span>
                  </div>
                  <div>
                    <div className='text-xs font-medium text-admin-ink-strong truncate'>
                      {cell.label}
                    </div>
                    <div className='mt-0.5 text-xl font-bold tabular-nums text-admin-ink-strong'>
                      {cell.value}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className='grid grid-cols-1 lg:grid-cols-12 gap-5'>
          <div className='lg:col-span-7'>
            <AdminCard
              title='Studio sắp hết hạn mức'
              actions={
                <button
                  type='button'
                  onClick={() => navigate('/admin/studios')}
                  className='inline-flex items-center gap-1 text-xs font-semibold text-admin-accent-text hover:underline cursor-pointer'
                >
                  <span>Tất cả</span>
                  <ChevronRight className='size-3.5' />
                </button>
              }
              className='h-full'
            >
              {nearStudios.length === 0 ? (
                <div className='text-sm text-admin-muted py-2'>Không có Studio sắp hết hạn mức</div>
              ) : (
                <div className='grid grid-cols-1 sm:grid-cols-3 gap-3'>
                  {nearStudios.slice(0, 3).map((f) => {
                    const used = f.used;
                    const quota = f.quota;
                    return (
                      <button
                        key={f.workspaceId}
                        type='button'
                        onClick={() =>
                          navigate(`/admin/studios/${encodeURIComponent(f.workspaceId)}`)
                        }
                        className='rounded-xl border border-admin-line bg-admin-field p-3.5 text-left hover:border-admin-accent transition-colors cursor-pointer'
                      >
                        <div className='font-semibold text-sm text-admin-ink-strong truncate'>
                          {f.name}
                        </div>
                        <div className='text-xs text-admin-muted mb-2.5'>Dung lượng</div>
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
                        <div className='mt-2 flex items-center justify-between text-xs tabular-nums text-admin-muted'>
                          <span>
                            {formatBytes(used)} / {formatBytes(quota)}
                          </span>
                          <span className='font-medium text-admin-ink-strong'>
                            {f.daysRemaining !== null
                              ? `còn ${f.daysRemaining} ngày`
                              : `${Math.round(f.percent)}%`}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </AdminCard>
          </div>

          <div className='lg:col-span-5'>
            <AdminCard
              title='Giao dịch gần đây'
              actions={
                <button
                  type='button'
                  onClick={() => navigate('/admin/transactions')}
                  className='inline-flex items-center gap-1 text-xs font-semibold text-admin-accent-text hover:underline cursor-pointer'
                >
                  <span>Sổ giao dịch</span>
                  <ChevronRight className='size-3.5' />
                </button>
              }
              className='h-full'
            >
              {recentTx.length === 0 ? (
                <div className='text-sm text-admin-muted py-2'>Chưa có giao dịch</div>
              ) : (
                <ul className='divide-y divide-admin-line/60'>
                  {recentTx.slice(0, 5).map((tx) => {
                    const isTopup = tx.type === 'Topup';
                    const isRefund = tx.type === 'Refund';
                    return (
                      <li
                        key={tx.id}
                        className='flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0'
                      >
                        <div className='flex items-center gap-3 min-w-0'>
                          <span
                            className={cn(
                              'inline-flex size-8.5 shrink-0 items-center justify-center rounded-xl',
                              isTopup
                                ? 'bg-emerald-100 text-emerald-700'
                                : isRefund
                                  ? 'bg-amber-100 text-amber-700'
                                  : 'bg-admin-accent-soft text-admin-accent-text',
                            )}
                            aria-hidden='true'
                          >
                            {isTopup ? (
                              <ArrowDownLeft className='size-4' />
                            ) : (
                              <Package className='size-4' />
                            )}
                          </span>
                          <div className='min-w-0'>
                            <div className='text-sm font-semibold text-admin-ink-strong truncate'>
                              {isTopup
                                ? 'Nạp Ví'
                                : isRefund
                                  ? 'Hoàn vào Ví'
                                  : tx.type === 'StudioPackage'
                                    ? 'Mua gói Studio'
                                    : tx.type === 'StudioResources'
                                      ? 'Gói tài nguyên'
                                      : 'Mở khoá chương'}
                            </div>
                            <div className='text-xs text-admin-muted truncate'>
                              {tx.readerEmail || tx.readerName}
                            </div>
                          </div>
                        </div>
                        <div className='text-right shrink-0'>
                          <div className='text-sm font-bold tabular-nums text-admin-ink-strong'>
                            {isRefund ? '−' : '+'}
                            {formatVnd(tx.amountVnd)}
                          </div>
                          <div className='text-[11px] tabular-nums text-admin-muted'>
                            {new Date(tx.confirmedAt ?? tx.createdAt).toLocaleDateString('vi-VN')}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </AdminCard>
          </div>
        </div>
      </div>
    </div>
  );
};
