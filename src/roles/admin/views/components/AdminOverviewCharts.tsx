import { useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import type { PackageSalesBucket } from '@/services/payment.service';
import type { AdminResourceOverviewDto } from '@/services/quota.service';
import { HBarList, type HBarItem } from '@/shared/ui/dashboard';
import { StatBarChart } from '@/shared/ui/charts/StatBarChart';
import { AdminButton, AdminCard } from './AdminUi';
import { adminFieldClass } from './adminUiStyles';

interface AdminOverviewChartsProps {
  packageSales?: PackageSalesBucket[] | null;
  monthDay: number;
  salesLoading: boolean;
  salesFailed: boolean;
  onRetrySales: () => void;
  resources: AdminResourceOverviewDto | null;
  resourcesLoading: boolean;
  onRetryResources: () => void;
}

export function AdminOverviewCharts({
  packageSales,
  monthDay,
  salesLoading,
  salesFailed,
  onRetrySales,
  resources,
  resourcesLoading,
  onRetryResources,
}: AdminOverviewChartsProps) {
  const { t, lang } = useTranslation('admin');
  const locale = lang === 'vi' ? 'vi-VN' : 'en-US';
  const [quotaMetric, setQuotaMetric] = useState<'storage' | 'aiTokens'>('storage');
  const currency = new Intl.NumberFormat(locale, { style: 'currency', currency: 'VND' });
  const compactCurrency = new Intl.NumberFormat(locale, {
    notation: 'compact',
    maximumFractionDigits: 1,
  });
  const percentage = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const salesByPeriod = Array.from({ length: Math.ceil(monthDay / 7) }, () => 0);

  for (const sale of packageSales ?? []) {
    if (sale.status !== 'Approved') continue;
    const day = Number(sale.day.slice(8, 10));
    if (day >= 1 && day <= monthDay) {
      salesByPeriod[Math.floor((day - 1) / 7)] += sale.revenueVnd;
    }
  }

  const hasRevenue = salesByPeriod.some((amount) => amount > 0);
  const revenueBars = salesByPeriod.map((value, i) => {
    const start = i * 7 + 1;
    const end = Math.min((i + 1) * 7, monthDay);
    return {
      key: String(start),
      label: start === end ? String(start) : start + '–' + end,
      value,
    };
  });
  const threshold = resources?.warningThresholdPercent;
  const quotaRows: HBarItem[] = (resources?.studios ?? [])
    .flatMap((studio): HBarItem[] => {
      const meter = studio[quotaMetric];
      if (!meter || meter.isUnlimited || meter.percentUsed == null) return [];
      const value = meter.percentUsed;
      const countText = percentage.format(value) + '%';
      return [
        {
          label: studio.name,
          value,
          max: 100,
          countText,
          tooltip: studio.name + ' · ' + countText,
          tone: value >= 100 ? 'bad' : threshold != null && value >= threshold ? 'warn' : 'brand',
        },
      ];
    })
    .sort((a, b) => b.value - a.value)
    .slice(0, 5);

  return (
    <div className='grid gap-4 lg:grid-cols-2'>
      <AdminCard
        title={t('overview.charts.revenueTitle')}
        description={t('overview.charts.revenueDescription')}
      >
        {salesLoading ? (
          <p role='status' className='text-sm text-admin-muted'>
            {t('overview.attention.loading')}
          </p>
        ) : salesFailed || !packageSales ? (
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <p role='status' className='text-sm text-admin-muted'>
              {t('overview.charts.revenueUnavailable')}
            </p>
            <AdminButton size='sm' onClick={onRetrySales}>
              {t('overview.retry')}
            </AdminButton>
          </div>
        ) : hasRevenue ? (
          <div className='min-w-0 space-y-2' data-testid='admin-revenue-chart'>
            <StatBarChart
              ariaLabel={t('overview.charts.revenueTitle')}
              valueLabel='VND'
              data={revenueBars}
              height={180}
              formatValue={(amount) => compactCurrency.format(amount)}
            />
            <details className='text-sm text-admin-muted'>
              <summary className='focus-ring w-fit cursor-pointer rounded'>
                {t('overview.charts.revenueValues')}
              </summary>
              <ul className='mt-2 space-y-1 tabular-nums'>
                {revenueBars.map(({ key, label, value }) => (
                  <li key={key}>
                    {t('overview.charts.revenueBar', {
                      days: label,
                      amount: currency.format(value),
                    })}
                  </li>
                ))}
              </ul>
            </details>
          </div>
        ) : (
          <p className='text-sm text-admin-muted'>{t('overview.charts.revenueEmpty')}</p>
        )}
      </AdminCard>
      <AdminCard
        title={t('overview.charts.quotaTitle')}
        description={
          threshold != null
            ? t('overview.charts.quotaDescription', { threshold: percentage.format(threshold) })
            : undefined
        }
        actions={
          <select
            aria-label={t('overview.charts.quotaScope')}
            className={adminFieldClass}
            value={quotaMetric}
            onChange={(event) =>
              setQuotaMetric(event.target.value === 'aiTokens' ? 'aiTokens' : 'storage')
            }
          >
            <option value='storage'>{t('overview.charts.storage')}</option>
            <option value='aiTokens'>{t('overview.charts.tokens')}</option>
          </select>
        }
      >
        {resourcesLoading && !resources ? (
          <p role='status' className='text-sm text-admin-muted'>
            {t('overview.attention.loading')}
          </p>
        ) : !resources ? (
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <p role='status' className='text-sm text-admin-muted'>
              {t('overview.charts.quotaUnavailable')}
            </p>
            <AdminButton size='sm' onClick={onRetryResources}>
              {t('overview.retry')}
            </AdminButton>
          </div>
        ) : quotaRows.length ? (
          <HBarList items={quotaRows} data-testid='admin-quota-chart' />
        ) : (
          <p className='text-sm text-admin-muted'>{t('overview.charts.quotaEmpty')}</p>
        )}
      </AdminCard>
    </div>
  );
}
