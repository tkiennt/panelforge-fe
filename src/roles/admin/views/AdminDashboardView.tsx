import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  adminService,
  type PlatformMonthlyRevenueDto,
  type StorageUsageDto,
} from '@/services/admin.service';
import { adminDetailService, type SystemHealthDto } from '@/services/adminDetail.service';
import { quotaService, type AdminResourceOverviewDto } from '@/services/quota.service';
import { Button, Card, CardBody, CardHeader, PageHeader } from '@/shared/ui';
import {
  BulletBar,
  DashboardErrorState,
  KpiCard,
  KpiRow,
  StackedBarChart,
} from '@/shared/ui/dashboard';

function formatVnd(n: number): string {
  return `${n.toLocaleString('vi-VN')} ₫`;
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
  const [forecasts, setForecasts] = useState<{ workspaceId: string; name: string; daysRemaining: number }[]>([]);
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
        <PageHeader title='Bảng điều khiển' />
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
    },
    {
      key: 'sepayReconciliationMismatch',
      label: 'Lệch đối soát SePay',
      count: sig('sepayReconciliationMismatch'),
      href: '/admin/transactions?tab=reconciliation',
    },
    {
      key: 'paymentDisputes',
      label: 'Báo lỗi giao dịch',
      count: sig('paymentDisputes'),
      href: '/admin/transactions?tab=exceptions',
    },
    {
      key: 'aiRoutesMissing',
      label: 'Chức năng AI chưa có tuyến',
      count: sig('aiRoutesMissing'),
      href: '/admin/ai/routes',
    },
    {
      key: 'aiAuthFailing',
      label: 'API AI lỗi xác thực',
      count: sig('aiAuthFailing'),
      href: '/admin/ai/providers',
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
    { label: 'Lỗi gọi AI', value: sig('aiCallsFailed24h'), bad: sig('aiCallsFailed24h') > 0 },
    { label: 'Run AI kẹt', value: sig('aiRunsStuck'), bad: sig('aiRunsStuck') > 0 },
    { label: 'Dùng API dự phòng', value: sig('aiFallback24h'), bad: sig('aiFallback24h') > 0 },
    {
      label: 'Export lỗi/kẹt',
      value: sig('exportsFailed24h') + sig('exportsStuck'),
      bad: sig('exportsFailed24h') + sig('exportsStuck') > 0,
    },
    { label: 'Email lỗi', value: sig('emailsFailed24h'), bad: sig('emailsFailed24h') > 0 },
    { label: 'Studio hết hạn mức', value: exhaustedCount, bad: exhaustedCount > 0 },
  ];

  return (
    <div className='space-y-6'>
      <PageHeader title='Bảng điều khiển' />

      <div className='grid grid-cols-1 lg:grid-cols-12 gap-6'>
        <div className='lg:col-span-8'>
          <Card className='h-full'>
            <CardHeader title='Việc chờ bạn' titleAs='h2' />
            <CardBody>
              {loading ? (
                <div className='text-xs text-admin-muted'>Đang tải...</div>
              ) : pendingItems.length === 0 ? (
                <div className='text-sm text-admin-muted py-4'>Không có việc chờ</div>
              ) : (
                <ul className='divide-y divide-admin-line/60'>
                  {pendingItems.map((item) => (
                    <li
                      key={item.key}
                      className='flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0'
                    >
                      <span className='text-sm text-admin-ink'>{item.label}</span>
                      <div className='flex items-center gap-3'>
                        <span className='text-sm font-semibold tabular-nums text-admin-ink'>
                          {item.count.toLocaleString('vi-VN')}
                        </span>
                        <Button variant='secondary' size='sm' onClick={() => navigate(item.href)}>
                          Xử lý
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>

        <div className='lg:col-span-4 space-y-3'>
          <KpiCard
            label='Tiền nạp Ví'
            value={formatVnd(currentMonth?.topupsVnd ?? 0)}
            subLine='Tháng này'
          />
          <KpiCard
            label='Doanh thu bán gói'
            value={formatVnd(currentMonth?.packagesVnd ?? 0)}
            subLine='Tháng này'
          />
          <KpiCard
            label='Token AI chữ'
            value={aiTokensMonth.toLocaleString('vi-VN')}
            subLine={`${aiCostUsd.toFixed(2)} USD`}
          />
          <KpiCard
            label='Dung lượng R2'
            value={storage ? formatBytes(storage.totalBytes) : 'Chưa đo'}
            subLine={r2Note}
          />
        </div>
      </div>

      <Card>
        <CardHeader title='Sự cố 24 giờ' titleAs='h2' />
        <CardBody>
          <KpiRow className='grid-cols-6 max-lg:grid-cols-3 max-sm:grid-cols-2'>
            {incidentCells.map((cell) => (
              <KpiCard
                key={cell.label}
                label={cell.label}
                value={cell.value}
                subLineTone={cell.bad ? 'blocked' : 'neutral'}
                className={cell.value === 0 ? 'opacity-60' : undefined}
              />
            ))}
          </KpiRow>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title='Doanh thu theo tháng'
          subtitle={
            currentMonthLabel ? `VNĐ, 12 tháng (${currentMonthLabel})` : 'VNĐ, 12 tháng gần nhất'
          }
          titleAs='h2'
        />
        <CardBody>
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
              formatValue={formatVnd}
              height={220}
            />
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title='Sắp hết hạn mức' subtitle='Dự báo theo 28 ngày gần nhất' titleAs='h2' />
        <CardBody>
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
                      className='text-sm font-medium text-admin-ink hover:underline cursor-pointer min-w-[160px] text-left'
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
                    <span className='text-xs tabular-nums text-admin-muted'>
                      Còn {f.daysRemaining} ngày
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
};
