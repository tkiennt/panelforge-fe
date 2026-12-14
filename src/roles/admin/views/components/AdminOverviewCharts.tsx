import { useTranslation } from '@/lib/i18n';
import type { PackageSalesBucket } from '@/services/payment.service';
import { StatBarChart } from '@/shared/ui/charts/StatBarChart';
import { Button, Card } from '@/shared/ui';

interface AdminOverviewChartsProps {
  packageSales?: PackageSalesBucket[] | null;
  monthDay: number;
  salesLoading: boolean;
  salesFailed: boolean;
  onRetrySales: () => void;
}

export function AdminOverviewCharts({
  packageSales,
  monthDay,
  salesLoading,
  salesFailed,
  onRetrySales,
}: AdminOverviewChartsProps) {
  const { t, lang } = useTranslation('admin');
  const locale = lang === 'vi' ? 'vi-VN' : 'en-US';
  const currency = new Intl.NumberFormat(locale, { style: 'currency', currency: 'VND' });
  const compact = new Intl.NumberFormat(locale, {
    notation: 'compact',
    maximumFractionDigits: 1,
  });
  if (salesLoading || salesFailed || !packageSales) {
    return (
      <Card radius='2xl'>
        {salesLoading ? (
          <p role='status' className='text-sm text-studio-ink-subtle'>
            {t('overview.attention.loading')}
          </p>
        ) : (
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <p role='alert' className='text-sm text-studio-ink-subtle'>
              {t('overview.charts.revenueUnavailable')}
            </p>
            <Button radius='xl' density='comfortable' size='sm' onClick={onRetrySales}>
              {t('overview.retry')}
            </Button>
          </div>
        )}
      </Card>
    );
  }

  const salesByPeriod = Array.from({ length: Math.ceil(monthDay / 7) }, () => 0);
  const salesByPlan = new Map<string, number>();
  let addOnRevenue = 0;
  for (const sale of packageSales) {
    if (sale.status !== 'Approved') continue;
    const day = Number(sale.day.slice(8, 10));
    if (day >= 1 && day <= monthDay) {
      salesByPeriod[Math.floor((day - 1) / 7)] += sale.revenueVnd;
    }
    if (sale.type === 'StudioPackage') {
      const plan = sale.plan || t('overview.charts.unnamedPlan');
      salesByPlan.set(plan, (salesByPlan.get(plan) ?? 0) + sale.revenueVnd);
    } else if (sale.type === 'StudioResources') {
      addOnRevenue += sale.revenueVnd;
    }
  }
  const planBars = Array.from(salesByPlan, ([label, value]) => ({ key: label, label, value }))
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value);
  const revenueBars = salesByPeriod.map((value, i) => {
    const start = i * 7 + 1;
    const end = Math.min((i + 1) * 7, monthDay);
    return { key: String(start), label: start === end ? String(start) : start + '–' + end, value };
  });

  return (
    <div className='grid gap-4 lg:grid-cols-2'>
      <Card radius='2xl'
        title={t('overview.charts.revenueTitle')}
        description={t('overview.charts.revenueDescription')}
      >
        {salesByPeriod.some((amount) => amount > 0) ? (
          <div className='min-w-0 space-y-2' data-testid='admin-revenue-chart'>
            <StatBarChart
              ariaLabel={t('overview.charts.revenueTitle')}
              valueLabel='VND'
              data={revenueBars}
              height={180}
              formatValue={(amount) => compact.format(amount)}
            />
            <details className='text-sm text-studio-ink-subtle'>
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
          <p className='text-sm text-studio-ink-subtle'>{t('overview.charts.revenueEmpty')}</p>
        )}
      </Card>
      <Card radius='2xl'
        title={t('overview.charts.plansTitle')}
        description={t('overview.charts.plansDescription')}
      >
        {planBars.length > 0 ? (
          <>
            <div data-testid='admin-plan-revenue-chart'>
              <StatBarChart
                ariaLabel={t('overview.charts.plansTitle')}
                valueLabel='VND'
                data={planBars.slice(0, 5)}
                variant='ranked'
                formatValue={(amount) => compact.format(amount)}
              />
            </div>
            <dl className='mt-2 divide-y divide-studio-line text-sm'>
              {planBars.map(({ key, label, value }) => (
                <div key={key} className='flex flex-wrap justify-between gap-x-3 gap-y-1 py-2'>
                  <dt className='min-w-0 break-words text-studio-ink-subtle'>{label}</dt>
                  <dd className='font-medium tabular-nums text-studio-ink-muted'>
                    {currency.format(value)}
                  </dd>
                </div>
              ))}
            </dl>
          </>
        ) : (
          <p className='text-sm text-studio-ink-subtle'>{t('overview.charts.plansEmpty')}</p>
        )}
        {addOnRevenue > 0 && (
          <p className='mt-3 border-t border-studio-line pt-3 text-sm text-studio-ink-subtle'>
            {t('overview.charts.addOnRevenue', { amount: currency.format(addOnRevenue) })}
          </p>
        )}
      </Card>
    </div>
  );
}
