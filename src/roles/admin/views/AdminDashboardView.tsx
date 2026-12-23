import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownLeft,
  CheckCircle2,
  ChevronRight,
  Cpu,
  HardDrive,
  Package,
  RefreshCw,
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
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { SummaryBand, Button, Card, PageHeader } from '@/shared/ui';
import { SalesInflowCard } from './components/SalesCharts';
import { BulletBar, DashboardErrorState } from '@/shared/ui/dashboard';

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(Math.abs(bytes)) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

type NeedTone = 'danger' | 'warning';

interface NeedItem {
  key: string;
  count: number;
  href: string;
  tone: NeedTone;
  /** Đếm trong 24 giờ gần nhất thay vì tồn đọng hiện tại. */
  recent?: boolean;
}

const linkClass =
  'inline-flex items-center gap-1 text-xs font-semibold text-studio-accent-text hover:underline cursor-pointer';

export const AdminDashboardView: React.FC<{ onNavigateToPayments?: () => void }> = () => {
  const navigate = useNavigate();
  const { t, lang } = useTranslation();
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

  const num = (v: number) => v.toLocaleString(lang);
  const vnd = (v: number) => `${num(v)} ₫`;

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
      setError(e?.message ?? t('admin.home.loadError'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const title = t('admin.nav.items.dashboard');

  if (error) {
    return (
      <div className='space-y-6'>
        <PageHeader accentRule={false} title={title} />
        <DashboardErrorState description={error} onRetry={() => load()} />
      </div>
    );
  }

  const sig = (key: string) => health?.signals.find((s) => s.key === key)?.count ?? 0;

  // Việc tồn đọng và sự cố 24 giờ chung một danh sách: Admin chỉ thấy dòng nào cần mở để xử lý.
  const needs: NeedItem[] = (
    [
      {
        key: 'paymentExceptions',
        count: sig('paymentExceptions'),
        href: '/admin/transactions?view=exceptions',
        tone: 'danger',
      },
      {
        key: 'aiAuthFailing',
        count: sig('aiAuthFailing'),
        href: '/admin/ai/providers',
        tone: 'danger',
      },
      {
        key: 'aiCallsFailed24h',
        count: sig('aiCallsFailed24h'),
        href: '/admin/ai/usage',
        tone: 'danger',
        recent: true,
      },
      {
        key: 'exports',
        count: sig('exportsFailed24h') + sig('exportsStuck'),
        href: '/admin/health',
        tone: 'danger',
        recent: true,
      },
      {
        key: 'emailsFailed24h',
        count: sig('emailsFailed24h'),
        href: '/admin/email-logs?result=failed',
        tone: 'danger',
        recent: true,
      },
      {
        key: 'sepayReconciliationMismatch',
        count: sig('sepayReconciliationMismatch'),
        href: '/admin/transactions?view=reconciliation',
        tone: 'warning',
      },
      {
        key: 'paymentDisputes',
        count: sig('paymentDisputes'),
        href: '/admin/transactions?view=exceptions',
        tone: 'warning',
      },
      {
        key: 'aiRoutesMissing',
        count: sig('aiRoutesMissing'),
        href: '/admin/ai/routes',
        tone: 'warning',
      },
      { key: 'aiRunsStuck', count: sig('aiRunsStuck'), href: '/admin/ai/usage', tone: 'warning' },
      {
        key: 'aiFallback24h',
        count: sig('aiFallback24h'),
        href: '/admin/ai/routes',
        tone: 'warning',
        recent: true,
      },
      {
        key: 'studiosExhausted',
        count: resources?.exhaustedStudios ?? 0,
        href: '/admin/studios',
        tone: 'warning',
      },
    ] satisfies NeedItem[]
  ).filter((item) => item.count > 0);

  const currentMonth = monthly.find((m) => m.isCurrentMonth) ?? monthly[monthly.length - 1];

  const txLabel = (tx: PaymentTransactionDto) => t(`admin.details.user.txType.${tx.type}`, tx.type);

  return (
    <div className='space-y-6'>
      <PageHeader
        accentRule={false}
        title={title}
        actions={
          <Button
            radius='xl'
            density='comfortable'
            variant='secondary'
            size='sm'
            onClick={() => void load()}
            loading={loading}
            leadingIcon={<RefreshCw className='size-3.5' />}
          >
            {t('admin.home.reload')}
          </Button>
        }
      />

      <div className='grid grid-cols-1 lg:grid-cols-12 gap-5 items-start'>
        <Card
          radius='2xl'
          title={t('admin.home.needsTitle')}
          actions={
            <button type='button' onClick={() => navigate('/admin/health')} className={linkClass}>
              <span>{t('admin.nav.items.systemHealth')}</span>
              <ChevronRight className='size-3.5' />
            </button>
          }
          className='lg:col-span-7'
          bodyClassName='p-0'
        >
          {loading && !health ? (
            <p className='px-5 py-4 text-sm text-studio-ink-subtle'>{t('admin.details.loading')}</p>
          ) : needs.length === 0 ? (
            <p className='flex items-center gap-2.5 px-5 py-4 text-sm text-studio-success'>
              <CheckCircle2 className='size-4 shrink-0' aria-hidden />
              {t('admin.home.needsEmpty')}
            </p>
          ) : (
            <ul className='divide-y divide-studio-line/70'>
              {needs.map((item) => (
                <li key={item.key}>
                  <button
                    type='button'
                    onClick={() => navigate(item.href)}
                    className={cn(
                      'w-full flex items-center gap-3 border-l-4 px-5 py-3 text-left cursor-pointer hover:bg-studio-accent-soft transition-colors',
                      item.tone === 'danger' ? 'border-l-studio-danger' : 'border-l-studio-warning',
                    )}
                  >
                    <AlertTriangle
                      className={cn(
                        'size-4 shrink-0',
                        item.tone === 'danger' ? 'text-studio-danger' : 'text-studio-warning',
                      )}
                      aria-hidden
                    />
                    <span className='min-w-0 flex-1'>
                      <span className='block text-sm font-semibold text-studio-ink'>
                        {t(`admin.home.needs.${item.key}`)}
                      </span>
                      {item.recent && (
                        <span className='block text-xs text-studio-ink-subtle'>
                          {t('admin.home.last24h')}
                        </span>
                      )}
                    </span>
                    <span className='text-lg font-bold tabular-nums text-studio-ink'>
                      {num(item.count)}
                    </span>
                    <ChevronRight className='size-4 shrink-0 text-studio-ink-subtle' aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card
          radius='2xl'
          title={t('admin.home.nearTitle')}
          actions={
            <button type='button' onClick={() => navigate('/admin/studios')} className={linkClass}>
              <span>{t('admin.home.all')}</span>
              <ChevronRight className='size-3.5' />
            </button>
          }
          className='lg:col-span-5'
          bodyClassName='p-0'
        >
          {nearStudios.length === 0 ? (
            <p className='px-5 py-4 text-sm text-studio-ink-subtle'>{t('admin.home.nearEmpty')}</p>
          ) : (
            <ul className='divide-y divide-studio-line/70'>
              {nearStudios.slice(0, 5).map((f) => (
                <li key={f.workspaceId}>
                  <button
                    type='button'
                    onClick={() => navigate(`/admin/studios/${encodeURIComponent(f.workspaceId)}`)}
                    className='w-full px-5 py-3 text-left cursor-pointer hover:bg-studio-accent-soft transition-colors'
                  >
                    <span className='flex items-baseline justify-between gap-3'>
                      <span className='truncate text-sm font-semibold text-studio-ink'>
                        {f.name}
                      </span>
                      <span className='shrink-0 text-xs font-medium tabular-nums text-studio-ink'>
                        {f.daysRemaining !== null
                          ? t('admin.home.daysLeft', { count: f.daysRemaining })
                          : `${Math.round(f.percent)}%`}
                      </span>
                    </span>
                    <span className='mt-2 flex items-center gap-3'>
                      <span className='min-w-0 flex-1'>
                        <BulletBar
                          trackClassName='pf-admin-meter-track'
                          segments={[
                            {
                              value: f.used,
                              className: 'bg-studio-accent',
                            },
                          ]}
                          target={Math.max(f.quota, 1)}
                          max={Math.max(f.quota, f.used, 1)}
                          label={t('admin.home.storageOf', { name: f.name })}
                        />
                      </span>
                      <span className='shrink-0 text-xs tabular-nums text-studio-ink-subtle'>
                        {formatBytes(f.used)} / {formatBytes(f.quota)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <SummaryBand
        layout='anchor'
        title={
          currentMonth
            ? t('admin.home.monthTitle', { month: currentMonth.month.slice(5) })
            : t('admin.home.thisMonth')
        }
        items={[
          {
            label: t('admin.home.topups'),
            value: vnd(currentMonth?.topupsVnd ?? 0),
            icon: <Wallet className='size-5' />,
          },
          {
            label: t('admin.home.packages'),
            value: vnd(currentMonth?.packagesVnd ?? 0),
            icon: <Package className='size-5' />,
          },
          {
            label: t('admin.home.ai'),
            value: t('admin.home.aiCalls', { count: num(aiMonth.calls) }),
            hint: t('admin.home.aiHint', {
              tokens: num(aiMonth.tokens),
              cost: aiMonth.costUsd.toFixed(2),
            }),
            icon: <Cpu className='size-5' />,
          },
          {
            label: t('admin.home.r2'),
            value: storage ? formatBytes(storage.totalBytes) : t('admin.home.notMeasured'),
            hint: storage?.measuredAtUtc
              ? t('admin.home.measuredAt', {
                  time: new Date(storage.measuredAtUtc).toLocaleTimeString(lang, {
                    hour: '2-digit',
                    minute: '2-digit',
                  }),
                })
              : undefined,
            icon: <HardDrive className='size-5' />,
          },
        ]}
      />

      <div className='grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch'>
        <div className='lg:col-span-8'>
          <SalesInflowCard className='h-full' />
        </div>

        <Card
          radius='2xl'
          title={t('admin.home.txTitle')}
          actions={
            <button
              type='button'
              onClick={() => navigate('/admin/transactions')}
              className={linkClass}
            >
              <span>{t('admin.home.ledger')}</span>
              <ChevronRight className='size-3.5' />
            </button>
          }
          className='lg:col-span-4 h-full'
        >
          {recentTx.length === 0 ? (
            <p className='text-sm text-studio-ink-subtle'>{t('admin.home.txEmpty')}</p>
          ) : (
            <ul className='divide-y divide-studio-line/60'>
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
                            ? 'bg-studio-mint-soft text-studio-success'
                            : isRefund
                              ? 'bg-studio-warning-soft text-studio-warning'
                              : 'bg-studio-accent-soft text-studio-accent-text',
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
                        <div className='text-sm font-semibold text-studio-ink truncate'>
                          {txLabel(tx)}
                        </div>
                        <div className='text-xs text-studio-ink-subtle truncate'>
                          {tx.readerEmail || tx.readerName}
                        </div>
                      </div>
                    </div>
                    <div className='text-right shrink-0'>
                      <div className='text-sm font-bold tabular-nums text-studio-ink'>
                        {isRefund ? '−' : '+'}
                        {vnd(tx.amountVnd)}
                      </div>
                      <div className='text-xs tabular-nums text-studio-ink-subtle'>
                        {new Date(tx.confirmedAt ?? tx.createdAt).toLocaleDateString(lang)}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
};
