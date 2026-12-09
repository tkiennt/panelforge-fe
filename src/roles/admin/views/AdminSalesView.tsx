import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { type PackageSalesBucket } from '@/services/payment.service';
import { PaymentLedger } from '@/shared/features/payments';
import { paymentsKey } from '@/shared/features/payments/paymentKeys';
import { StatLineChart } from '@/shared/ui/charts/StatLineChart';
import { HBarList, StackedBarChart } from '@/shared/ui/dashboard';
import { AdminPageHeader, AdminButton, AdminCard, AdminToast } from './components/AdminUi';
import { adminFieldClass, useAdminToast } from './components/adminUiStyles';

const DAY = 86400000;
const date = (ms: number) => new Date(ms).toISOString().slice(0, 10);
function period(days: number) {
  const now = Date.now();
  return { start: date(now - (days - 1) * DAY), end: date(now) };
}
export function AdminSalesView({ pending = false }: { pending?: boolean }) {
  const { t, lang } = useTranslation('payments');
  const vi = lang === 'vi';
  const client = useQueryClient();
  const { toast, show, clear } = useAdminToast();
  const [preset, setPreset] = useState(pending ? 'all' : '30');
  const [range, setRange] = useState(() => period(30));
  const [kind, setKind] = useState('');
  const { start, end } = range;
  const days = 1 + (Date.parse(end) - Date.parse(start)) / DAY;
  const all = preset === 'all';
  const valid = all || (days > 0 && days <= 366);
  const filters = {
    packageType: kind || undefined,
    from: valid && !all ? start + 'T00:00:00Z' : undefined,
    to: valid && !all ? new Date(Date.parse(end) + DAY).toISOString() : undefined,
  };
  return (
    <>
      <AdminToast toast={toast} onClose={clear} />
      <AdminPageHeader
        title={vi ? 'Doanh thu & giao dịch' : 'Revenue & orders'}
        description={
          vi
            ? 'Chỉ tính gói Studio và tài nguyên. Đơn đã xác nhận tính theo ngày xác nhận, các đơn khác theo ngày tạo (UTC).'
            : 'Studio and resource plans only. Dates use confirmation time when available, otherwise creation time (UTC).'
        }
        actions={
          <AdminButton
            onClick={() => void client.invalidateQueries({ queryKey: paymentsKey(null) })}
          >
            {vi ? 'Làm mới' : 'Refresh'}
          </AdminButton>
        }
      />
      <div className='flex flex-wrap items-end gap-3 text-sm'>
        <label className='grid gap-1'>
          {vi ? 'Kỳ báo cáo' : 'Period'}
          <select
            className={adminFieldClass}
            value={preset}
            onChange={(e) => {
              const v = e.target.value;
              setPreset(v);
              if (Number(v)) setRange(period(Number(v)));
            }}
          >
            {[7, 30, 90].map((n) => (
              <option key={n} value={n}>
                {n}
                {vi ? ' ngày' : ' days'}
              </option>
            ))}
            <option value='custom'>{vi ? 'Tùy chọn' : 'Custom'}</option>
            <option value='all'>{vi ? 'Tất cả đơn' : 'All orders'}</option>
          </select>
        </label>
        {!all &&
          (['start', 'end'] as const).map((k) => (
            <label key={k} className='grid gap-1'>
              {k === 'start' ? (vi ? 'Từ ngày' : 'From') : vi ? 'Đến ngày' : 'Through'}
              <input
                className={adminFieldClass}
                type='date'
                value={range[k]}
                onChange={(e) => {
                  setPreset('custom');
                  setRange({ ...range, [k]: e.target.value });
                }}
              />
            </label>
          ))}
        <label className='grid gap-1'>
          {vi ? 'Loại gói' : 'Plan type'}
          <select
            className={adminFieldClass}
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            <option value=''>{vi ? 'Tất cả gói' : 'All plans'}</option>
            <option value='StudioPackage'>{t('type.studioPackage')}</option>
            <option value='StudioResources'>{t('type.studioResources')}</option>
          </select>
        </label>
      </div>
      {!valid ? (
        <p role='alert'>{vi ? 'Chọn khoảng từ 1 đến 366 ngày.' : 'Select 1 to 366 days.'}</p>
      ) : (
        <>
          <PaymentLedger
            renderSales={(rows) =>
              rows.length ? (
                <SalesCharts rows={rows} days={days} start={start} />
              ) : (
                <p>{vi ? 'Chưa có giao dịch trong kỳ.' : 'No orders in this period.'}</p>
              )
            }
            key={JSON.stringify(filters)}
            workspaceId={null}
            filters={filters}
            initialStatus={pending ? 'Pending' : 'All'}
            canReview={(tx) => tx.type === 'StudioPackage' || tx.type === 'StudioResources'}
            onShowToast={(title, desc, variant) =>
              show(title + ' · ' + desc, variant === 'error' ? 'error' : 'success')
            }
          />
        </>
      )}
    </>
  );
}
function SalesCharts({
  rows,
  days,
  start,
}: {
  rows: PackageSalesBucket[];
  days: number;
  start: string;
}) {
  const { t, lang } = useTranslation('payments');
  const vi = lang === 'vi';
  const locale = vi ? 'vi-VN' : 'en-US';
  const fmt = (n: number) => n.toLocaleString(locale, { style: 'currency', currency: 'VND' });
  const sales = new Map<string, number>(),
    daily = new Map<string, number>();
  const types = ['StudioPackage', 'StudioResources'];
  const label = (type: string) =>
    t(type === 'StudioPackage' ? 'type.studioPackage' : 'type.studioResources');
  const byType = types.map((type) => ({
    label: label(type),
    values: {} as Record<string, number>,
    revenue: 0,
  }));
  for (const row of rows) {
    const bucket = byType[types.indexOf(row.type)];
    if (!bucket) continue;
    bucket.values[row.status] = (bucket.values[row.status] ?? 0) + row.orders;
    if (row.status !== 'Approved') continue;
    bucket.revenue += row.revenueVnd;
    const plan = row.plan || label(row.type);
    sales.set(plan, (sales.get(plan) ?? 0) + row.revenueVnd);
    daily.set(row.day, (daily.get(row.day) ?? 0) + row.revenueVnd);
  }
  const points = Array.from({ length: days }, (_, i) => {
    const day = date(Date.parse(start) + i * DAY);
    return { periodStart: day + 'T00:00:00Z', value: daily.get(day) ?? 0 };
  });
  const title = vi ? 'Doanh thu bán gói theo ngày' : 'Daily package revenue';
  const total = byType.reduce((s, b) => s + b.revenue, 0);
  const share = total ? (byType[0].revenue / total) * 100 : 0;
  return (
    <div className='grid min-w-0 gap-4 lg:grid-cols-2'>
      <AdminCard title={title} description={fmt(total)}>
        <StatLineChart
          data={points}
          granularity='Day'
          locale={locale}
          valueLabel={title}
          formatValue={fmt}
          ariaLabel={title}
          height={200}
        />
      </AdminCard>
      <AdminCard title={vi ? 'Doanh thu theo gói' : 'Revenue by plan'}>
        {sales.size ? (
          <HBarList
            items={Array.from(sales, ([label, value]) => ({
              label,
              value,
              countText: fmt(value),
            })).sort((a, b) => b.value - a.value)}
            formatValue={fmt}
          />
        ) : (
          <p>{vi ? 'Chưa có đơn đã thanh toán.' : 'No paid orders yet.'}</p>
        )}
      </AdminCard>
      <AdminCard title={vi ? 'Cơ cấu doanh thu' : 'Revenue mix'}>
        <div className='flex flex-wrap items-center gap-5'>
          {total > 0 && (
            <svg viewBox='0 0 40 40' className='size-28 shrink-0 -rotate-90' aria-hidden='true'>
              <circle
                cx='20'
                cy='20'
                r='15'
                fill='none'
                stroke='var(--admin-muted)'
                strokeWidth='6'
              />
              <circle
                cx='20'
                cy='20'
                r='15'
                fill='none'
                stroke='var(--admin-accent-text)'
                strokeWidth='6'
                pathLength='100'
                strokeDasharray={share + ' ' + (100 - share)}
              />
            </svg>
          )}
          <ul className='space-y-3 text-sm'>
            {byType.map((b, i) => (
              <li key={b.label}>
                <span className={i ? 'text-admin-muted' : 'text-admin-accent-text'}>{b.label}</span>
                <br />
                <strong>
                  {fmt(b.revenue)}{' '}
                  {total > 0 &&
                    ' · ' +
                      (b.revenue / total).toLocaleString(locale, {
                        style: 'percent',
                        maximumFractionDigits: 1,
                      })}
                </strong>
              </li>
            ))}
          </ul>
        </div>
      </AdminCard>
      <AdminCard title={vi ? 'Trạng thái đơn theo loại gói' : 'Orders by plan type'}>
        <StackedBarChart
          data={byType}
          series={[
            { key: 'Approved', label: t('status.approved'), tone: 'ok' },
            { key: 'Pending', label: t('status.pending'), tone: 'warn' },
            { key: 'Rejected', label: t('status.rejected'), tone: 'bad' },
            { key: 'Expired', label: t('status.expired'), tone: 'muted' },
          ]}
        />
      </AdminCard>
    </div>
  );
}
