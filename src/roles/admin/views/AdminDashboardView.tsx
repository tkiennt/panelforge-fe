import { useQuery } from '@tanstack/react-query';
import { Cpu, HardDrive, Landmark, RefreshCw } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { paymentService } from '@/services/payment.service';
import { formatBytes, quotaService } from '@/services/quota.service';
import { paymentsKey } from '@/shared/features/payments/paymentKeys';
import { AdminButton, AdminPageHeader, AdminStat } from './components/AdminUi';
import { AdminOverviewCharts } from './components/AdminOverviewCharts';

export function AdminDashboardView({ onNavigateToPayments }: { onNavigateToPayments: () => void }) {
  const { t, lang } = useTranslation('admin');
  const now = new Date();
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString();
  const locale = lang === 'vi' ? 'vi-VN' : 'en-US';
  const number = new Intl.NumberFormat(locale);
  const currency = new Intl.NumberFormat(locale, { style: 'currency', currency: 'VND' });

  const sales = useQuery({
    queryKey: [...paymentsKey(null), 'monthly', from],
    queryFn: () => paymentService.getPayments(null, { from, to, pageSize: 1 }),
    retry: false,
  });
  const inventory = useQuery({
    queryKey: ['admin-resource-summary'],
    queryFn: () => quotaService.getResourceSummary(),
    retry: false,
  });
  const month = sales.data?.summary;
  const resources = inventory.data;
  const lastRefreshed = Math.min(sales.dataUpdatedAt, inventory.dataUpdatedAt);
  const resourceStatus = inventory.isPending ? '…' : '—';

  return (
    <>
      <AdminPageHeader
        title={t('overview.title')}
        actions={
          <>
            {lastRefreshed > 0 && (
              <span className='text-xs text-admin-muted tabular-nums'>
                {t('overview.updatedAt', {
                  time: new Date(lastRefreshed).toLocaleTimeString(locale),
                })}
              </span>
            )}
            <AdminButton
              onClick={() => {
                void sales.refetch();
                void inventory.refetch();
              }}
              isLoading={sales.isFetching || inventory.isFetching}
              icon={<RefreshCw className='size-4' />}
            >
              {t('overview.refresh')}
            </AdminButton>
          </>
        }
      />
      <section aria-labelledby='admin-key-metrics' className='space-y-3'>
        <h2 id='admin-key-metrics' className='text-base font-semibold text-admin-ink-strong'>
          {t('overview.metrics.title')}
        </h2>
        {inventory.isError && (
          <div
            role='alert'
            className='flex flex-wrap items-center justify-between gap-2 text-sm text-admin-muted'
          >
            <span>{t('overview.inventory.unavailable')}</span>
            <AdminButton size='sm' onClick={() => void inventory.refetch()}>
              {t('overview.retry')}
            </AdminButton>
          </div>
        )}
        <div className='grid gap-3 md:grid-cols-3'>
          <AdminStat
            label={t('overview.metrics.packageRevenue')}
            value={month ? currency.format(month.totalRevenueVnd) : sales.isPending ? '…' : '—'}
            hint={
              month &&
              t('overview.metrics.approvedOrders', {
                count: number.format(month.paidTransactionsCount),
              })
            }
            icon={<Landmark className='size-5' />}
          />
          <AdminStat
            label={t('overview.inventory.tokensRemaining')}
            value={resources ? number.format(resources.tokensRemaining) : resourceStatus}
            hint={
              resources &&
              t('overview.inventory.tokenDetail', {
                granted: number.format(resources.tokensGranted),
                used: number.format(resources.tokensUsedOrReserved),
              })
            }
            icon={<Cpu className='size-5' />}
          />
          <AdminStat
            label={t('overview.inventory.storageUsed')}
            value={resources ? formatBytes(resources.storageUsedBytes, locale) : resourceStatus}
            hint={
              resources &&
              t('overview.inventory.storageEntitled', {
                amount: formatBytes(resources.storageEntitledBytes, locale),
              })
            }
            icon={<HardDrive className='size-5' />}
          />
        </div>
      </section>
      <section aria-labelledby='admin-revenue' className='space-y-3'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <h2 id='admin-revenue' className='text-base font-semibold text-admin-ink-strong'>
            {t('overview.charts.title')}
          </h2>
          <AdminButton size='sm' onClick={onNavigateToPayments}>
            {t('overview.charts.openPayments')}
          </AdminButton>
        </div>
        <AdminOverviewCharts
          packageSales={month?.packageSales}
          monthDay={now.getUTCDate()}
          salesLoading={sales.isPending}
          salesFailed={sales.isError}
          onRetrySales={() => void sales.refetch()}
        />
      </section>
    </>
  );
}
