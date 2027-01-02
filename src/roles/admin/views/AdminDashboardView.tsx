import { Panel } from '@/shared/ui/dashboard/Panel';
import { StatusText } from '@/shared/ui/dashboard/StatusText';
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, RefreshCw } from 'lucide-react';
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
import { SummaryBand, Button, Alert } from '@/shared/ui';
import { AiCallsCard } from './components/AiCallsCard';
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
  'inline-flex items-center gap-1 text-xs font-semibold text-studio-ink-muted hover:underline cursor-pointer';

export const AdminDashboardView: React.FC<{ onNavigateToPayments?: () => void }> = () => {
  const navigate = useNavigate();
  const { t, lang } = useTranslation();
  const [health, setHealth] = useState<SystemHealthDto | null>(null);
  const [monthly, setMonthly] = useState<PlatformMonthlyRevenueDto[]>([]);
  const [storage, setStorage] = useState<StorageUsageDto | null>(null);
  const [resources, setResources] = useState<AdminResourceOverviewDto | null>(null);
  const [forecasts, setForecasts] = useState<
    { workspaceId: string; name: string; daysLeft: number }[]
  >([]);
  const [aiMonth, setAiMonth] = useState<{
    calls: number;
    tokens: number;
    costUsd: number | null;
  }>({ calls: 0, tokens: 0, costUsd: null });
  const [recentTx, setRecentTx] = useState<PaymentTransactionDto[]>([]);
  // Khối phụ tải lỗi phải khác "chưa có số liệu" (TASK-98.12, N10)
  const [failedParts, setFailedParts] = useState<string[]>([]);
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
      daysRemaining: forecasts.find((f) => f.workspaceId === s.workspaceId)?.daysLeft ?? null,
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
        adminService.getStorageUsage().catch(() => undefined),
        quotaService.getResources().catch(() => undefined),
        adminService.getSystemStats().catch(() => undefined),
        adminService.getAiUsage({ from: monthStart }).catch(() => undefined),
        paymentService.getPayments(null, { pageIndex: 1, pageSize: 5 }).catch(() => undefined),
      ]);
      setFailedParts(
        (
          [
            ['storage', st],
            ['resources', res],
            ['stats', stats],
            ['ai', aiUsage],
            ['tx', payments],
          ] as const
        )
          .filter(([, v]) => v === undefined)
          .map(([k]) => k),
      );
      setHealth(h);
      setMonthly(m);
      setStorage(st ?? null);
      setResources(res ?? null);
      setForecasts(stats?.forecasts ?? []);
      // Gộp mọi API (chữ, ảnh, dịch) của mọi Studio: đây là mức sử dụng AI chung của nền tảng.
      setAiMonth(
        (aiUsage ?? []).reduce(
          (acc, row) => ({
            calls: acc.calls + row.callCount,
            tokens: acc.tokens + row.totalTokens,
            costUsd: row.totalCostUsd == null ? acc.costUsd : (acc.costUsd ?? 0) + row.totalCostUsd,
          }),
          { calls: 0, tokens: 0, costUsd: null as number | null },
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
      <div className='space-y-4'>
        <h1 className='text-xl font-bold'>{title}</h1>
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
    <div className='space-y-4'>
      <header className='flex flex-wrap items-center gap-2 justify-between'>
        <h1 className='text-xl font-bold'>{title}</h1>
        <Button
          variant='secondary'
          size='sm'
          onClick={() => void load()}
          loading={loading}
          leadingIcon={<RefreshCw className='size-3.5' />}
        >
          {t('admin.home.reload')}
        </Button>
      </header>

      {failedParts.length > 0 && (
        <Alert
          tone='warning'
          data-testid='admin-home-partial-error'
          title={t('admin.home.partialLoadError', {
            parts: failedParts.map((k) => t(`admin.home.parts.${k}`)).join(', '),
          })}
          action={
            <Button size='sm' variant='secondary' onClick={() => void load()}>
              {t('admin.home.reload')}
            </Button>
          }
        />
      )}

      <div className='grid grid-cols-1 xl:grid-cols-2 gap-4'>
        <Panel
          emphasis='frame'
          title={t('admin.home.needsTitle')}
          actions={
            <button type='button' onClick={() => navigate('/admin/health')} className={linkClass}>
              <span>{t('admin.nav.items.systemHealth')}</span>
              <ChevronRight className='size-3.5' />
            </button>
          }
          flush
        >
          {loading && !health ? (
            <p className='px-5 py-4 text-sm text-studio-ink-subtle'>{t('admin.details.loading')}</p>
          ) : needs.length === 0 ? (
            <p className='px-5 py-4 text-sm text-studio-ink-muted'>{t('admin.home.needsEmpty')}</p>
          ) : (
            <ul className='divide-y divide-studio-line/70'>
              {needs.map((item) => (
                <li key={item.key}>
                  <button
                    type='button'
                    onClick={() => navigate(item.href)}
                    className='flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-studio-hover'
                  >
                    <span
                      aria-hidden
                      className={cn(
                        'size-2 shrink-0',
                        item.tone === 'danger' ? 'bg-studio-danger' : 'bg-studio-accent',
                      )}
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
        </Panel>

        <Panel
          emphasis='frame'
          title={t('admin.home.nearTitle')}
          actions={
            <button type='button' onClick={() => navigate('/admin/studios')} className={linkClass}>
              <span>{t('admin.home.all')}</span>
              <ChevronRight className='size-3.5' />
            </button>
          }
          flush
        >
          {loading && !health ? (
            <p className='px-5 py-4 text-sm text-studio-ink-subtle'>{t('admin.details.loading')}</p>
          ) : nearStudios.length === 0 ? (
            <p className='px-5 py-4 text-sm text-studio-ink-subtle'>{t('admin.home.nearEmpty')}</p>
          ) : (
            <ul className='divide-y divide-studio-line/70'>
              {nearStudios.slice(0, 5).map((f) => (
                <li key={f.workspaceId}>
                  <button
                    type='button'
                    onClick={() => navigate(`/admin/studios/${encodeURIComponent(f.workspaceId)}`)}
                    className='w-full px-5 py-3 text-left cursor-pointer hover:bg-studio-hover transition-colors'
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
        </Panel>
      </div>

      {health && (
        <SummaryBand
          className='admin-metrics'
          title={
            currentMonth
              ? t('admin.home.monthTitle', { month: currentMonth.month.slice(5) })
              : t('admin.home.thisMonth')
          }
          items={[
            {
              visible: Boolean(currentMonth?.topupsVnd),
              label: t('admin.home.topups'),
              value: vnd(currentMonth?.topupsVnd ?? 0),
            },
            {
              visible: Boolean(currentMonth?.packagesVnd),
              label: t('admin.home.packages'),
              value: vnd(currentMonth?.packagesVnd ?? 0),
            },
            {
              visible: Boolean(
                aiMonth.calls || aiMonth.tokens || aiMonth.costUsd || failedParts.includes('ai'),
              ),
              label: t('admin.home.ai'),
              value: failedParts.includes('ai')
                ? t('admin.home.notLoaded')
                : t('admin.home.aiCalls', { count: num(aiMonth.calls) }),
              hint: failedParts.includes('ai')
                ? undefined
                : aiMonth.costUsd == null
                  ? t('admin.home.aiHintUnpriced', { tokens: num(aiMonth.tokens) })
                  : t('admin.home.aiHint', {
                      tokens: num(aiMonth.tokens),
                      cost: aiMonth.costUsd.toFixed(2),
                    }),
            },
            {
              visible: Boolean(storage?.totalBytes || !storage),
              label: t('admin.home.r2'),
              value: storage
                ? formatBytes(storage.totalBytes)
                : failedParts.includes('storage')
                  ? t('admin.home.notLoaded')
                  : t('admin.home.notMeasured'),
              hint: storage?.measuredAtUtc
                ? t('admin.home.measuredAt', {
                    time: new Date(storage.measuredAtUtc).toLocaleTimeString(lang, {
                      hour: '2-digit',
                      minute: '2-digit',
                    }),
                  })
                : undefined,
            },
          ].filter((item) => item.visible)}
        />
      )}

      <div className='grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]'>
        <AiCallsCard />

        <Panel
          emphasis='frame'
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
          className='h-full'
        >
          {loading && !health ? (
            <p className='text-sm text-studio-ink-subtle'>{t('admin.details.loading')}</p>
          ) : failedParts.includes('tx') ? (
            <p className='text-sm text-studio-danger'>{t('admin.home.txLoadError')}</p>
          ) : recentTx.length === 0 ? (
            <p className='text-sm text-studio-ink-subtle'>{t('admin.home.txEmpty')}</p>
          ) : (
            <ul className='divide-y divide-studio-line/60'>
              {recentTx.slice(0, 5).map((tx) => {
                const isRefund = tx.type === 'Refund';
                return (
                  <li
                    key={tx.id}
                    className='flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0'
                  >
                    <div className='flex items-center gap-3 min-w-0'>
                      <div className='min-w-0'>
                        <div className='text-sm font-semibold text-studio-ink truncate'>
                          {txLabel(tx)}
                        </div>
                        <div className='text-xs text-studio-ink-subtle truncate'>
                          {tx.readerEmail || tx.readerName}
                        </div>
                        {(tx.status === 'Rejected' || tx.status === 'Expired') && (
                          <StatusText tone='rework'>
                            {t(`admin.details.user.txStatus.${tx.status}`, tx.status)}
                            {tx.rejectionReason && ' · ' + tx.rejectionReason}
                          </StatusText>
                        )}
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
        </Panel>
      </div>

      <SalesInflowCard />
    </div>
  );
};
