import React, { useEffect, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { paymentService, type WorkspacePaymentSummaryDto } from '@/services/payment.service';
import { DashboardErrorState, SkeletonBone } from '@/shared/ui/dashboard';
import { AdminCard } from './AdminUi';
import { adminFieldClass } from './adminUiStyles';

const TOPUP_STROKE = '#2563EB';
const PACKAGE_STROKE = '#EA580C';
const PLAN_COLORS = [
  'bg-orange-500',
  'bg-blue-500',
  'bg-emerald-500',
  'bg-violet-500',
  'bg-amber-400',
];
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

const vnd = (n: number) => `${n.toLocaleString('vi-VN')} ₫`;
const compactVnd = (n: number) =>
  new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

interface MonthPoint {
  month: number;
  topupsVnd: number;
  packagesVnd: number;
}

function byMonth(summary: WorkspacePaymentSummaryDto | null): MonthPoint[] {
  const points = MONTHS.map((month) => ({ month, topupsVnd: 0, packagesVnd: 0 }));
  for (const d of summary?.dailySeries ?? []) {
    const p = points[Number(d.day.slice(5, 7)) - 1];
    if (!p) continue;
    p.topupsVnd += d.topupsVnd;
    p.packagesVnd += d.packagesVnd;
  }
  return points;
}

function planShare(summary: WorkspacePaymentSummaryDto | null, month: number | null) {
  const plans = new Map<string, { orders: number; revenue: number }>();
  for (const s of summary?.packageSales ?? []) {
    if (s.status !== 'Approved' || s.type !== 'StudioPackage') continue;
    if (month !== null && Number(s.day.slice(5, 7)) !== month) continue;
    const key = s.plan || 'Không tên';
    const cur = plans.get(key) ?? { orders: 0, revenue: 0 };
    plans.set(key, { orders: cur.orders + s.orders, revenue: cur.revenue + s.revenueVnd });
  }
  return [...plans].map(([plan, v]) => ({ plan, ...v })).sort((a, b) => b.orders - a.orders);
}

/** Biểu đồ Kinh doanh theo tháng: tải riêng cả năm, không phụ thuộc bộ lọc của sổ giao dịch. */
export const SalesCharts: React.FC = () => {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [month, setMonth] = useState<number | null>(null);
  const [summary, setSummary] = useState<WorkspacePaymentSummaryDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    paymentService
      .getPayments(null, {
        from: `${year}-01-01T00:00:00Z`,
        to: `${year + 1}-01-01T00:00:00Z`,
        pageIndex: 1,
        pageSize: 1,
      })
      .then((res) => alive && setSummary(res.summary))
      .catch(
        (e: unknown) =>
          alive && setError(e instanceof Error ? e.message : 'Không tải được số liệu.'),
      )
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [year, reload]);

  const points = byMonth(summary);
  const plans = planShare(summary, month);
  const totalOrders = plans.reduce((n, r) => n + r.orders, 0);
  const years = Array.from({ length: 5 }, (_, i) => thisYear - i);

  const filters = (
    <div className='flex items-center gap-2'>
      <label className='sr-only' htmlFor='sales-chart-month'>
        Tháng
      </label>
      <select
        id='sales-chart-month'
        value={month ?? ''}
        onChange={(e) => setMonth(e.target.value ? Number(e.target.value) : null)}
        className={`${adminFieldClass} w-auto`}
      >
        <option value=''>Cả năm</option>
        {MONTHS.map((m) => (
          <option key={m} value={m}>
            Tháng {m}
          </option>
        ))}
      </select>
      <label className='sr-only' htmlFor='sales-chart-year'>
        Năm
      </label>
      <select
        id='sales-chart-year'
        value={year}
        onChange={(e) => setYear(Number(e.target.value))}
        className={`${adminFieldClass} w-auto tabular-nums`}
      >
        {years.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </div>
  );

  if (error) {
    return (
      <AdminCard title='Tiền vào theo tháng' actions={filters}>
        <DashboardErrorState description={error} onRetry={() => setReload((n) => n + 1)} />
      </AdminCard>
    );
  }

  return (
    <div className='grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]'>
      <AdminCard title={`Tiền vào theo tháng · ${year}`} actions={filters}>
        {loading ? (
          <SkeletonBone className='h-60 w-full rounded-lg' />
        ) : (
          <div
            role='img'
            aria-label={`Nạp Ví và mua gói theo tháng năm ${year}`}
            className='h-60 w-full'
          >
            <ResponsiveContainer width='100%' height='100%'>
              <LineChart data={points} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
                <CartesianGrid stroke='var(--studio-line-soft)' vertical={false} />
                {month !== null && (
                  <ReferenceArea
                    x1={month}
                    x2={month}
                    fill='#FFEDD5'
                    fillOpacity={0.7}
                    ifOverflow='extendDomain'
                  />
                )}
                <XAxis
                  dataKey='month'
                  tick={{ fill: 'var(--studio-ink-subtle)', fontSize: 12 }}
                  tickFormatter={(m: number) => `T${m}`}
                  axisLine={{ stroke: 'var(--studio-line)' }}
                  tickLine={false}
                  interval={0}
                />
                <YAxis
                  tick={{ fill: 'var(--studio-ink-subtle)', fontSize: 12 }}
                  tickFormatter={compactVnd}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                  allowDecimals={false}
                />
                <Tooltip
                  isAnimationActive={false}
                  cursor={{ stroke: 'var(--studio-line)', strokeDasharray: '3 3' }}
                  labelFormatter={(m) => `Tháng ${String(m)}/${year}`}
                  formatter={(v) => vnd(Number(v))}
                  contentStyle={{ borderRadius: 8, fontSize: 12 }}
                />
                <Legend iconType='plainline' wrapperStyle={{ fontSize: 12 }} />
                <Line
                  type='monotone'
                  dataKey='topupsVnd'
                  name='Nạp Ví'
                  stroke={TOPUP_STROKE}
                  strokeWidth={2}
                  dot={{ r: 2.5, fill: TOPUP_STROKE }}
                  isAnimationActive={false}
                />
                <Line
                  type='monotone'
                  dataKey='packagesVnd'
                  name='Mua gói'
                  stroke={PACKAGE_STROKE}
                  strokeWidth={2}
                  dot={{ r: 2.5, fill: PACKAGE_STROKE }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </AdminCard>

      <AdminCard title={`Tỉ lệ mua theo gói · ${month ? `T${month}/${year}` : year}`}>
        {loading ? (
          <SkeletonBone className='h-24 w-full rounded-lg' />
        ) : totalOrders === 0 ? (
          <p className='text-sm text-admin-muted'>Chưa có lượt mua gói.</p>
        ) : (
          <div data-testid='admin-plan-share'>
            <div className='flex h-3 w-full overflow-hidden rounded-full bg-admin-subtle'>
              {plans.map((r, i) => (
                <span
                  key={r.plan}
                  className={PLAN_COLORS[i % PLAN_COLORS.length]}
                  style={{ width: `${(r.orders / totalOrders) * 100}%` }}
                  title={`${r.plan}: ${r.orders} lượt`}
                />
              ))}
            </div>
            <ul className='mt-4 divide-y divide-admin-line text-sm'>
              {plans.map((r, i) => (
                <li key={r.plan} className='flex items-center gap-3 py-2'>
                  <span
                    aria-hidden
                    className={`size-2.5 shrink-0 rounded-full ${PLAN_COLORS[i % PLAN_COLORS.length]}`}
                  />
                  <span className='min-w-0 flex-1 truncate font-medium text-admin-ink-strong'>
                    {r.plan}
                  </span>
                  <span className='tabular-nums text-admin-muted'>{r.orders} lượt</span>
                  <span className='w-12 text-right font-semibold tabular-nums text-admin-ink-strong'>
                    {Math.round((r.orders / totalOrders) * 100)}%
                  </span>
                  <span className='hidden w-28 text-right tabular-nums text-admin-muted sm:block'>
                    {vnd(r.revenue)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </AdminCard>
    </div>
  );
};
