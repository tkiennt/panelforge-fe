import React from 'react';
import {
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

const AXIS_TICK = { fill: 'var(--studio-ink-subtle)', fontSize: 12 };
const TOOLTIP_STYLE = { borderRadius: 8, fontSize: 12 };
const TOTAL_STROKE = 'var(--studio-ink)';

export interface RevenueTrendLine {
  key: string;
  label: string;
  color: string;
  values: number[];
}

export interface RevenueTrendChartProps {
  months: string[];
  lines: RevenueTrendLine[];
  /** Đường tổng nét đứt, để so từng bộ với cả Studio. */
  totalLabel?: string;
  formatValue: (n: number) => string;
  formatAxis: (n: number) => string;
  ariaLabel: string;
  height?: number;
}

/** Đường doanh thu theo tháng, mỗi bộ truyện một đường: thấy tăng giảm và so giữa các bộ. */
export const RevenueTrendChart: React.FC<RevenueTrendChartProps> = ({
  months,
  lines,
  totalLabel,
  formatValue,
  formatAxis,
  ariaLabel,
  height = 240,
}) => {
  const rows = months.map((month, i) => {
    const row: Record<string, string | number> = { month };
    let total = 0;
    for (const l of lines) {
      const v = l.values[i] ?? 0;
      row[l.key] = v;
      total += v;
    }
    row.__total = total;
    return row;
  });
  const showTotal = Boolean(totalLabel) && lines.length > 1;

  return (
    <div role='img' aria-label={ariaLabel} className='min-w-0' style={{ height }}>
      <ResponsiveContainer width='100%' height='100%'>
        <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
          <CartesianGrid stroke='var(--studio-line-soft)' vertical={false} />
          <XAxis
            dataKey='month'
            tick={AXIS_TICK}
            axisLine={{ stroke: 'var(--studio-line)' }}
            tickLine={false}
            interval={0}
          />
          <YAxis
            tick={AXIS_TICK}
            tickFormatter={formatAxis}
            axisLine={false}
            tickLine={false}
            width={52}
            allowDecimals={false}
          />
          <Tooltip
            isAnimationActive={false}
            formatter={(v) => formatValue(Number(v))}
            contentStyle={TOOLTIP_STYLE}
          />
          <Legend iconType='plainline' wrapperStyle={{ fontSize: 12 }} />
          {showTotal && (
            <Line
              type='monotone'
              dataKey='__total'
              name={totalLabel}
              stroke={TOTAL_STROKE}
              strokeWidth={1.5}
              strokeDasharray='4 4'
              dot={false}
              isAnimationActive={false}
            />
          )}
          {lines.map((l) => (
            <Line
              key={l.key}
              type='monotone'
              dataKey={l.key}
              name={l.label}
              stroke={l.color}
              strokeWidth={2}
              dot={{ r: 2.5, fill: l.color }}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};

export interface ShareSlice {
  key: string;
  label: string;
  value: number;
  color: string;
}

export interface ShareDonutProps {
  slices: ShareSlice[];
  formatValue: (n: number) => string;
  ariaLabel: string;
  testId?: string;
  /** Tắt danh sách khi bảng bên cạnh đã liệt kê giá trị. */
  showList?: boolean;
}

/** Bánh tỉ trọng kèm danh sách giá trị và phần trăm (màu không phải kênh duy nhất). */
export const ShareDonut: React.FC<ShareDonutProps> = ({
  slices,
  formatValue,
  ariaLabel,
  testId,
  showList = true,
}) => {
  const visible = slices.filter((s) => s.value > 0);
  const total = visible.reduce((n, s) => n + s.value, 0);
  return (
    <div
      className={
        showList ? 'grid items-center gap-4 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]' : ''
      }
      data-testid={testId}
    >
      <div role='img' aria-label={ariaLabel} className='mx-auto h-40 w-40'>
        <ResponsiveContainer width='100%' height='100%'>
          <PieChart>
            <Pie
              data={visible}
              dataKey='value'
              nameKey='label'
              innerRadius='58%'
              outerRadius='95%'
              paddingAngle={visible.length > 1 ? 2 : 0}
              stroke='none'
              isAnimationActive={false}
            >
              {visible.map((s) => (
                <Cell key={s.key} fill={s.color} />
              ))}
            </Pie>
            <Tooltip
              isAnimationActive={false}
              formatter={(v, name) => [formatValue(Number(v)), String(name)]}
              contentStyle={TOOLTIP_STYLE}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
      {showList && (
        <ul className='min-w-0 divide-y divide-studio-line-soft text-xs dark:divide-stone-800'>
          {slices.map((s) => (
            <li key={s.key} className='flex items-center gap-2.5 py-1.5'>
              <span
                aria-hidden='true'
                className='size-2.5 shrink-0 rounded-full'
                style={{ background: s.color }}
              />
              <span className='min-w-0 flex-1 truncate font-medium text-studio-ink dark:text-stone-200'>
                {s.label}
              </span>
              <span className='tabular-nums text-studio-ink-muted'>{formatValue(s.value)}</span>
              <span className='w-10 text-right font-semibold tabular-nums text-studio-ink dark:text-stone-100'>
                {total > 0 ? Math.round((s.value / total) * 100) : 0}%
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
