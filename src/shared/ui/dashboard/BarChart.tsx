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

export interface BarChartDatum {
  label: string;
  value: number;
  tone?: DashboardTone | TaskStatus | ProductionPhaseKey;
  className?: string;
  tooltip?: string;
}

export interface BarChartProps extends React.HTMLAttributes<HTMLDivElement> {
  data: BarChartDatum[];
  goal?: number;
  formatValue?: (v: number) => string;
  height?: number;
}

export const BarChart = forwardRef<HTMLDivElement, BarChartProps>(function BarChart(
  { data, goal, formatValue, height = 150, className, ...props },
  ref,
) {
  const { t } = useTranslation('common');
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <div
        ref={ref}
        className={cn('flex items-center justify-center text-xs text-studio-ink-subtle', className)}
        style={{ height }}
        {...props}
      >
        {t('charts.noData')}
      </div>
    );
  }

  const values = data.map((d) => d.value);
  const maxVal = Math.max(...values, goal ?? 0, 1);
  const yMax = maxVal * 1.15;

  const width = 520;
  const paddingLeft = 16;
  const paddingRight = 16;
  const paddingTop = 22;
  const paddingBottom = 25;

  const plotWidth = width - paddingLeft - paddingRight;
  const plotHeight = height - paddingTop - paddingBottom;
  const baseY = paddingTop + plotHeight;

  const step = plotWidth / data.length;
  const barWidth = Math.min(36, step * 0.6);

  const goalY = goal !== undefined && goal > 0 ? baseY - (goal / yMax) * plotHeight : null;

  return (
    <div
      ref={ref}
      className={cn('relative w-full overflow-hidden select-none', className)}
      {...props}
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className='w-full h-auto overflow-visible'
        aria-label={t('charts.barAria')}
      >
        {/* Bottom baseline */}
        <line
          x1={paddingLeft}
          y1={baseY}
          x2={width - paddingRight}
          y2={baseY}
          stroke='currentColor'
          className='text-stone-200 dark:text-stone-700'
          strokeWidth='1'
        />

        {/* Goal line */}
        {goalY !== null && (
          <g>
            <line
              x1={paddingLeft}
              y1={goalY}
              x2={width - paddingRight}
              y2={goalY}
              stroke='currentColor'
              strokeDasharray='4 4'
              strokeWidth='1'
              className='text-studio-ink-faint dark:text-stone-500'
            />
            <text
              x={paddingLeft + 4}
              y={Math.max(14, goalY - 4)}
              className='text-xs font-normal fill-stone-500 dark:fill-stone-400'
            >
              {`Mục tiêu ${goal}`}
            </text>
          </g>
        )}

        {/* Bars */}
        {data.map((item, index) => {
          const isLast = index === data.length - 1;
          const centerX = paddingLeft + step * (index + 0.5);
          const barX = centerX - barWidth / 2;
          const barH = item.value > 0 ? Math.max(3, (item.value / yMax) * plotHeight) : 0;
          const barY = baseY - barH;

          const defaultFill = isLast ? toneTokens.brand.fill : toneTokens.doing.fill;
          const fillClass =
            item.className || (item.tone ? getStatusFillClass(item.tone) : defaultFill);

          const displayVal = formatValue ? formatValue(item.value) : String(item.value);

          return (
            <g
              key={item.label + index}
              onMouseEnter={() => setHoverIndex(index)}
              onMouseLeave={() => setHoverIndex(null)}
              className='cursor-pointer'
            >
              {/* Invisible wider hover hit area */}
              <rect
                x={centerX - step / 2}
                y={paddingTop}
                width={step}
                height={plotHeight + paddingBottom}
                fill='transparent'
              />

              {/* Bar rect */}
              {barH > 0 && (
                <rect
                  x={barX}
                  y={barY}
                  width={barWidth}
                  height={barH}
                  rx={4}
                  ry={4}
                  className={cn('transition-all duration-200 hover:opacity-90', fillClass)}
                />
              )}

              {/* Top value on last bar or hover */}
              {(isLast || hoverIndex === index) && (
                <text
                  x={centerX}
                  y={Math.max(14, barY - 5)}
                  textAnchor='middle'
                  className='text-xs font-semibold fill-stone-900 dark:fill-stone-100'
                >
                  {displayVal}
                </text>
              )}

              {/* X Axis label */}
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
});
