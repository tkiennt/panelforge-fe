import React, { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { resolveLocale } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';
import {
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { paymentService, type WorkspacePaymentSummaryDto } from '@/services/payment.service';
import { DashboardErrorState, SkeletonBone } from '@/shared/ui/dashboard';
import { Card } from '@/shared/ui';
import { adminChartColors, adminFieldClass } from './adminUiStyles';

const TOPUP_STROKE = 'var(--studio-accent)';
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

const vnd = (n: number) => `${n.toLocaleString(resolveLocale())} ₫`;
const compactVnd = (n: number) =>
  new Intl.NumberFormat(resolveLocale(), { notation: 'compact', maximumFractionDigits: 1 }).format(
    n,
  );

interface MonthPoint {
  month: number;
  topupsVnd: number;
  /** Chỉ gói Studio; tiền mua tài nguyên lẻ tách riêng ở `resourcesVnd`. */
  packagesVnd: number;
  resourcesVnd: number;
}

function byMonth(summary: WorkspacePaymentSummaryDto | null): MonthPoint[] {
  const points = MONTHS.map((month) => ({ month, topupsVnd: 0, packagesVnd: 0, resourcesVnd: 0 }));
  for (const d of summary?.dailySeries ?? []) {
    const p = points[Number(d.day.slice(5, 7)) - 1];
    if (p) p.topupsVnd += d.topupsVnd;
  }
  // dailySeries gộp gói và tài nguyên vào packagesVnd; tách bằng packageSales (có loại giao dịch).
  for (const s of summary?.packageSales ?? []) {
    const p = points[Number(s.day.slice(5, 7)) - 1];
    if (!p || s.status !== 'Approved') continue;
    if (s.type === 'StudioPackage') p.packagesVnd += s.revenueVnd;
    else if (s.type === 'StudioResources') p.resourcesVnd += s.revenueVnd;
  }
  return points;
}

function planShare(
  summary: WorkspacePaymentSummaryDto | null,
  month: number | null,
  unnamedPlan = 'Không tên',
) {
  const plans = new Map<string, { orders: number; revenue: number }>();
  for (const s of summary?.packageSales ?? []) {
    if (s.status !== 'Approved' || s.type !== 'StudioPackage') continue;
    if (month !== null && Number(s.day.slice(5, 7)) !== month) continue;
    const key = s.plan || unnamedPlan;
    const cur = plans.get(key) ?? { orders: 0, revenue: 0 };
    plans.set(key, { orders: cur.orders + s.orders, revenue: cur.revenue + s.revenueVnd });
  }
  return [...plans].map(([plan, v]) => ({ plan, ...v })).sort((a, b) => b.orders - a.orders);
}

export function useYearSummary(year: number) {
  const { t } = useTranslation();
  const [summary, setSummary] = useState<WorkspacePaymentSummaryDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (year < 0) return;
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
          alive && setError(e instanceof Error ? e.message : t('admin.salesCharts.loadError')),
      )
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [year, reload, t]);
  return { summary, loading, error, retry: () => setReload((n) => n + 1) };
}

const PeriodFilter: React.FC<{
  idPrefix: string;
  year: number;
  month: number | null;
  onYear: (y: number) => void;
  onMonth: (m: number | null) => void;
}> = ({ idPrefix, year, month, onYear, onMonth }) => {
  const { t } = useTranslation();
  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: 5 }, (_, i) => thisYear - i);
  const field = cn(adminFieldClass, 'w-auto min-w-[7.5rem] pr-8');
  return (
    <div className='flex flex-wrap items-center gap-2'>
      <label className='sr-only' htmlFor={`${idPrefix}-month`}>
        {t('admin.salesCharts.monthLabel')}
      </label>
      <select
        id={`${idPrefix}-month`}
        value={month ?? ''}
        onChange={(e) => onMonth(e.target.value ? Number(e.target.value) : null)}
        className={field}
      >
        <option value=''>{t('admin.salesCharts.allYear')}</option>
        {MONTHS.map((m) => (
          <option key={m} value={m}>
            {t('admin.salesCharts.monthOption', { month: m })}
          </option>
        ))}
      </select>
      <label className='sr-only' htmlFor={`${idPrefix}-year`}>
        {t('admin.salesCharts.yearLabel')}
      </label>
      <select
        id={`${idPrefix}-year`}
        value={year}
        onChange={(e) => onYear(Number(e.target.value))}
        className={`${field} min-w-[6.5rem] tabular-nums`}
      >
        {years.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </div>
  );
};

/** Nạp Ví và Mua gói theo tháng của một năm; chọn tháng sẽ tô nền tháng đó. */
export type YearSummary = ReturnType<typeof useYearSummary>;

/** Tổng của kỳ đang chọn (cả năm hoặc một tháng), cùng nguồn với biểu đồ. */
export function periodTotals(summary: WorkspacePaymentSummaryDto | null, month: number | null) {
  const inPeriod = (day: string) => month === null || Number(day.slice(5, 7)) === month;
  const days = (summary?.dailySeries ?? []).filter((d) => inPeriod(d.day));
  const points = byMonth(summary).filter((p) => month === null || p.month === month);
  return {
    topupsVnd: days.reduce((n, d) => n + d.topupsVnd, 0),
    packagesVnd: points.reduce((n, p) => n + p.packagesVnd, 0),
    resourcesVnd: points.reduce((n, p) => n + p.resourcesVnd, 0),
    unlocksVnd: days.reduce((n, d) => n + d.unlocksVnd, 0),
    paidCount: (summary?.packageSales ?? [])
      .filter((s) => s.status === 'Approved' && inPeriod(s.day))
      .reduce((n, s) => n + s.orders, 0),
  };
}

interface PeriodControl {
  year: number;
  month: number | null;
  onYear: (y: number) => void;
  onMonth: (m: number | null) => void;
  data: YearSummary;
}

/** Không truyền `period` thì thẻ tự giữ kỳ và tự tải; truyền vào khi màn cần dùng chung kỳ với số liệu khác. */
export const SalesInflowCard: React.FC<{ className?: string; period?: PeriodControl }> = ({
  className,
  period,
}) => {
  const { t } = useTranslation();
  const [ownYear, setOwnYear] = useState(new Date().getFullYear());
  const [ownMonth, setOwnMonth] = useState<number | null>(null);
  const ownData = useYearSummary(period ? -1 : ownYear);
  const year = period?.year ?? ownYear;
  const month = period ? period.month : ownMonth;
  const setYear = period?.onYear ?? setOwnYear;
  const setMonth = period?.onMonth ?? setOwnMonth;
  const { summary, loading, error, retry } = period?.data ?? ownData;
  const points = byMonth(summary);
  const picked = month ? points[month - 1] : null;
  // Gói và tài nguyên lẻ được trả bằng số dư Ví, nên tiền thật vào nền tảng chỉ là tiền nạp Ví.
  const total = picked ? picked.topupsVnd : points.reduce((n, p) => n + p.topupsVnd, 0);

  return (
    <Card
      className={cn('admin-frame', className)}
      title={t('admin.salesCharts.inflowTitle')}
      actions={
        <PeriodFilter
          idPrefix='inflow'
          year={year}
          month={month}
          onYear={setYear}
          onMonth={setMonth}
        />
      }
    >
      {error ? (
        <DashboardErrorState description={error} onRetry={retry} />
      ) : loading ? (
        <SkeletonBone className='h-60 w-full rounded-none' />
      ) : (
        <>
          <div className='mb-2 flex flex-wrap items-baseline gap-x-5 gap-y-1'>
            <span className='text-2xl font-bold tabular-nums text-studio-ink'>{vnd(total)}</span>
            <span className='text-xs text-studio-ink-subtle'>
              {month
                ? t('admin.salesCharts.periodMonth', { month, year })
                : t('admin.salesCharts.periodYear', { year })}
            </span>
          </div>
          {points.some((p) => p.topupsVnd || p.packagesVnd || p.resourcesVnd) && (
            <div
              role='img'
              aria-label={t('admin.salesCharts.inflowChartAria', { year })}
              className='h-60 w-full'
            >
              <ResponsiveContainer width='100%' height='100%'>
                <LineChart data={points} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
                  <CartesianGrid stroke='var(--studio-line-soft)' vertical={false} />
                  {month !== null && (
                    <ReferenceArea
                      x1={month}
                      x2={month}
                      fill='var(--studio-accent-soft)'
                      fillOpacity={0.7}
                      ifOverflow='extendDomain'
                    />
                  )}
                  <XAxis
                    dataKey='month'
                    tick={{ fill: 'var(--studio-ink-subtle)', fontSize: 12 }}
                    tickFormatter={(m: number) => t('admin.salesCharts.monthShort', { month: m })}
                    axisLine={{ stroke: 'var(--studio-line)' }}
                    tickLine={false}
                    interval='preserveStartEnd'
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
                    labelFormatter={(m) =>
                      t('admin.salesCharts.periodMonth', { month: String(m), year })
                    }
                    formatter={(v) => vnd(Number(v))}
                    contentStyle={{
                      borderRadius: 0,
                      backgroundColor: 'var(--studio-paper-pure)',
                      color: 'var(--studio-ink)',
                      border: '1px solid var(--studio-ink)',
                      fontSize: 12,
                    }}
                  />
                  <Legend iconType='plainline' wrapperStyle={{ fontSize: 12 }} />
                  <Line
                    type='monotone'
                    dataKey='topupsVnd'
                    name={t('admin.salesCharts.seriesTopups')}
                    stroke={TOPUP_STROKE}
                    strokeWidth={2}
                    dot={{ r: 2.5, fill: TOPUP_STROKE }}
                    isAnimationActive={false}
                  />
                  <Line
                    type='monotone'
                    dataKey='packagesVnd'
                    name={t('admin.salesCharts.seriesPackages')}
                    stroke={'var(--studio-ink)'}
                    strokeWidth={2}
                    dot={{ r: 2.5, fill: 'var(--studio-ink)' }}
                    isAnimationActive={false}
                  />
                  <Line
                    type='monotone'
                    dataKey='resourcesVnd'
                    name={t('admin.salesCharts.seriesResources')}
                    stroke={'var(--studio-ink-subtle)'}
                    strokeWidth={2}
                    strokeDasharray='4 3'
                    dot={{ r: 2.5, fill: 'var(--studio-ink-subtle)' }}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </>
      )}
    </Card>
  );
};

/** Doanh thu theo gói từng tháng, mỗi gói một đường. */
function planMonthly(
  summary: WorkspacePaymentSummaryDto | null,
  plans: string[],
  unnamedPlan = 'Không tên',
) {
  const rows = MONTHS.map((month) => {
    const row: Record<string, number> = { month };
    for (const p of plans) row[p] = 0;
    return row;
  });
  for (const s of summary?.packageSales ?? []) {
    if (s.status !== 'Approved' || s.type !== 'StudioPackage') continue;
    const key = s.plan || unnamedPlan;
    const row = rows[Number(s.day.slice(5, 7)) - 1];
    if (row && key in row) row[key] += s.revenueVnd;
  }
  return rows;
}

/** Doanh thu gói: tròn cho tỉ lệ lượt mua, đường cho doanh thu từng gói theo tháng. */
export const PlanShareCard: React.FC = () => {
  const { t } = useTranslation();
  const [year, setYear] = useState(new Date().getFullYear());
  const [month, setMonth] = useState<number | null>(null);
  const { summary, loading, error, retry } = useYearSummary(year);
  const unnamedPlan = t('admin.salesCharts.unnamedPlan');
  const plans = planShare(summary, month, unnamedPlan);
  const yearPlans = planShare(summary, null, unnamedPlan).map((p) => p.plan);
  const colorOf = (plan: string) =>
    adminChartColors[Math.max(0, yearPlans.indexOf(plan)) % adminChartColors.length];
  const totalOrders = plans.reduce((n, r) => n + r.orders, 0);
  const totalRevenue = plans.reduce((n, r) => n + r.revenue, 0);
  const lines = planMonthly(summary, yearPlans, unnamedPlan);
  const period = month
    ? t('admin.salesCharts.periodMonthLower', { month, year })
    : t('admin.salesCharts.periodYearLower', { year });

  return (
    <Card
      className='admin-frame'
      title={t('admin.salesCharts.planShareTitle')}
      actions={
        <PeriodFilter
          idPrefix='plan-share'
          year={year}
          month={month}
          onYear={setYear}
          onMonth={setMonth}
        />
      }
    >
      {error ? (
        <DashboardErrorState description={error} onRetry={retry} />
      ) : loading ? (
        <SkeletonBone className='h-64 w-full rounded-none' />
      ) : yearPlans.length === 0 ? (
        <p className='text-sm text-studio-ink-subtle'>
          {t('admin.salesCharts.emptyYearPlans', { year })}
        </p>
      ) : (
        <div className='grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]'>
          <div data-testid='admin-plan-share'>
            <div className='flex flex-wrap items-baseline gap-x-4 text-sm'>
              <span>
                <b className='text-2xl tabular-nums text-studio-ink'>{totalOrders}</b>{' '}
                <span className='text-studio-ink-subtle'>
                  {t('admin.salesCharts.ordersInPeriod', { period })}
                </span>
              </span>
              <span className='tabular-nums text-studio-ink-subtle'>{vnd(totalRevenue)}</span>
            </div>
            {totalOrders === 0 ? (
              <p className='mt-6 text-sm text-studio-ink-subtle'>
                {t('admin.salesCharts.emptyPeriodOrders', { period })}
              </p>
            ) : (
              <>
                <div
                  role='img'
                  aria-label={t('admin.salesCharts.planSharePieAria', { period })}
                  className='h-48'
                >
                  <ResponsiveContainer width='100%' height='100%'>
                    <PieChart>
                      <Pie
                        data={plans}
                        dataKey='orders'
                        nameKey='plan'
                        innerRadius='55%'
                        outerRadius='90%'
                        paddingAngle={2}
                        stroke='none'
                        isAnimationActive={false}
                      >
                        {plans.map((r) => (
                          <Cell key={r.plan} fill={colorOf(r.plan)} />
                        ))}
                      </Pie>
                      <Tooltip
                        isAnimationActive={false}
                        formatter={(v, name) => [
                          t('admin.salesCharts.ordersCount', { count: String(v) }),
                          String(name),
                        ]}
                        contentStyle={{
                          borderRadius: 0,
                          backgroundColor: 'var(--studio-paper-pure)',
                          color: 'var(--studio-ink)',
                          border: '1px solid var(--studio-ink)',
                          fontSize: 12,
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <ul className='divide-y divide-studio-line text-sm'>
                  {plans.map((r) => (
                    <li key={r.plan} className='flex items-center gap-3 py-2'>
                      <span
                        aria-hidden
                        className='size-2.5 shrink-0 rounded-none'
                        style={{ background: colorOf(r.plan) }}
                      />
                      <span className='min-w-0 flex-1 truncate font-medium text-studio-ink'>
                        {r.plan}
                      </span>
                      <span className='tabular-nums text-studio-ink-subtle'>
                        {t('admin.salesCharts.ordersCount', { count: r.orders })}
                      </span>
                      <span className='w-12 text-right font-semibold tabular-nums text-studio-ink'>
                        {Math.round((r.orders / totalOrders) * 100)}%
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>

          <div
            role='img'
            aria-label={t('admin.salesCharts.planMonthlyChartAria', { year })}
            className='h-72 min-w-0'
          >
            <ResponsiveContainer width='100%' height='100%'>
              <LineChart data={lines} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
                <CartesianGrid stroke='var(--studio-line-soft)' vertical={false} />
                {month !== null && (
                  <ReferenceArea
                    x1={month}
                    x2={month}
                    fill='var(--studio-accent-soft)'
                    fillOpacity={0.7}
                    ifOverflow='extendDomain'
                  />
                )}
                <XAxis
                  dataKey='month'
                  tick={{ fill: 'var(--studio-ink-subtle)', fontSize: 12 }}
                  tickFormatter={(m: number) => t('admin.salesCharts.monthShort', { month: m })}
                  axisLine={{ stroke: 'var(--studio-line)' }}
                  tickLine={false}
                  interval='preserveStartEnd'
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
                  labelFormatter={(m) =>
                    t('admin.salesCharts.periodMonth', { month: String(m), year })
                  }
                  formatter={(v) => vnd(Number(v))}
                  contentStyle={{
                    borderRadius: 0,
                    backgroundColor: 'var(--studio-paper-pure)',
                    color: 'var(--studio-ink)',
                    border: '1px solid var(--studio-ink)',
                    fontSize: 12,
                  }}
                />
                <Legend iconType='plainline' wrapperStyle={{ fontSize: 12 }} />
                {yearPlans.map((plan) => (
                  <Line
                    key={plan}
                    type='monotone'
                    dataKey={plan}
                    name={plan}
                    stroke={colorOf(plan)}
                    strokeWidth={2}
                    dot={{ r: 2.5, fill: colorOf(plan) }}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </Card>
  );
};
