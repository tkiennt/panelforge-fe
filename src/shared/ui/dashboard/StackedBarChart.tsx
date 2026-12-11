import React, { forwardRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import {
  getStatusFillClass,
  toneTokens,
  type DashboardTone,
  type TaskStatus,
  type ProductionPhaseKey,
} from './statusTokens';

export interface StackedBarSeries {
  key: string;
  label: string;
  tone?: DashboardTone | TaskStatus | ProductionPhaseKey;
  className?: string;
}

export interface StackedBarDatum {
  label: string;
  values: Record<string, number>;
  total?: number;
}

export interface StackedBarChartProps extends React.HTMLAttributes<HTMLDivElement> {
  data: StackedBarDatum[];
  series: StackedBarSeries[];
  formatValue?: (v: number) => string;
  height?: number;
  showGridlines?: boolean;
}

export const StackedBarChart = forwardRef<HTMLDivElement, StackedBarChartProps>(
  function StackedBarChart(
    { data, series, formatValue, height = 150, showGridlines = false, className, ...props },
    ref,
  ) {
    const { t } = useTranslation('common');
    const [hoverIndex, setHoverIndex] = useState<number | null>(null);

    if (!data || data.length === 0) {
      return (
        <div
          ref={ref}
          className={cn(
            'flex items-center justify-center text-xs text-studio-ink-subtle',
            className,
          )}
          style={{ height }}
          {...props}
        >
          {t('charts.noData')}
        </div>
      );
    }

    const calculatedTotals = data.map((d) => {
      if (d.total !== undefined) return d.total;
      return series.reduce((sum, s) => sum + (d.values[s.key] ?? 0), 0);
    });

    const maxVal = Math.max(...calculatedTotals, 1);
    const yMax = maxVal * 1.15;

    const width = 520;
    const paddingLeft = 24;
    const paddingRight = 32;
    const paddingTop = 22;
    const paddingBottom = 25;

    const plotWidth = width - paddingLeft - paddingRight;
    const plotHeight = height - paddingTop - paddingBottom;
    const baseY = paddingTop + plotHeight;

    const step = plotWidth / data.length;
    const barWidth = Math.min(24, step * 0.6);

    return (
      <div
        ref={ref}
        className={cn('relative w-full overflow-hidden select-none', className)}
        {...props}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className='w-full h-auto overflow-visible'
          aria-label={t('charts.stackedAria')}
        >
          {/* Subtle horizontal gridlines */}
          {showGridlines &&
            [0.25, 0.5, 0.75, 1].map((ratio) => {
              const y = baseY - plotHeight * ratio;
              return (
                <line
                  key={ratio}
                  x1={paddingLeft}
                  y1={y}
                  x2={width - paddingRight}
                  y2={y}
                  stroke='currentColor'
                  strokeDasharray='3 3'
                  className='text-stone-200/80 dark:text-stone-700/60'
                  strokeWidth='1'
                />
              );
            })}

          {/* Baseline */}
          <line
            x1={paddingLeft}
            y1={baseY}
            x2={width - paddingRight}
            y2={baseY}
            stroke='currentColor'
            className='text-stone-200 dark:text-stone-700'
            strokeWidth='1'
          />

          {data.map((item, index) => {
            const centerX = paddingLeft + step * (index + 0.5);
            const barX = centerX - barWidth / 2;
            const itemTotal = calculatedTotals[index];

            let currentY = baseY;

            return (
              <g
                key={item.label + index}
                onMouseEnter={() => setHoverIndex(index)}
                onMouseLeave={() => setHoverIndex(null)}
                className='cursor-pointer'
              >
                {/* Hit area */}
                <rect
                  x={centerX - step / 2}
                  y={paddingTop}
                  width={step}
                  height={plotHeight + paddingBottom}
                  fill='transparent'
                />

                {/* Stacked segments from bottom up */}
                {series.map((s, sIdx) => {
                  const val = item.values[s.key] ?? 0;
                  if (val <= 0) return null;
                  const segH = Math.max(2, (val / yMax) * plotHeight);
                  const segY = currentY - segH;
                  currentY = segY;

                  const isTopSegment = sIdx === series.length - 1;
                  const fillClass =
                    s.className || (s.tone ? getStatusFillClass(s.tone) : toneTokens.doing.fill);

                  return (
                    <rect
                      key={s.key}
                      x={barX}
                      y={segY}
                      width={barWidth}
                      height={segH}
                      rx={isTopSegment ? 4 : 0}
                      ry={isTopSegment ? 4 : 0}
                      className={cn('transition-all duration-200', fillClass)}
                    >
                      <title>{`${s.label}: ${val}`}</title>
                    </rect>
                  );
                })}

                {/* Total label on top of bar */}
                {itemTotal > 0 && (
                  <text
                    x={centerX}
                    y={Math.max(14, currentY - 5)}
                    textAnchor='middle'
                    className={cn(
                      'text-xs font-semibold fill-stone-900 dark:fill-stone-100 transition-opacity',
                      hoverIndex === index ? 'opacity-100' : 'opacity-80',
                    )}
                  >
                    {formatValue ? formatValue(itemTotal) : itemTotal}
                  </text>
                )}

                {/* X axis label */}
                <text
                  x={centerX}
                  y={baseY + 16}
                  textAnchor='middle'
                  className='text-xs fill-stone-500 dark:fill-stone-400'
                >
                  {item.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    );
  },
);
