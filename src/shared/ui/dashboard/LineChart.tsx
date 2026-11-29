import React, { forwardRef, useState } from 'react';
import { cn } from '@/lib/utils';
import {
  getStatusFillClass,
  getStatusStrokeClass,
  toneTokens,
  type DashboardTone,
  type TaskStatus,
  type ProductionPhaseKey,
} from './statusTokens';

export interface LineChartDatum {
  label: string;
  value: number;
}

export interface LineChartProps extends React.HTMLAttributes<HTMLDivElement> {
  data: LineChartDatum[];
  unit?: string;
  formatValue?: (v: number) => string;
  height?: number;
  tone?: DashboardTone | TaskStatus | ProductionPhaseKey;
  lineClassName?: string;
}

export const LineChart = forwardRef<HTMLDivElement, LineChartProps>(function LineChart(
  { data, unit = '', formatValue, height = 140, tone, lineClassName, className, ...props },
  ref,
) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <div
        ref={ref}
        className={cn(
          'flex items-center justify-center text-xs text-stone-400 dark:text-stone-500',
          className,
        )}
        style={{ height }}
        {...props}
      >
        Chưa có số liệu
      </div>
    );
  }

  const values = data.map((d) => d.value);
  const maxVal = Math.max(...values, 1);
  const minVal = Math.min(...values, 0);
  const range = maxVal - minVal || 1;
  const yMax = maxVal + range * 0.15;
  const yMin = Math.max(0, minVal - range * 0.05);

  const width = 520;
  const paddingLeft = 24;
  const paddingRight = 44;
  const paddingTop = 20;
  const paddingBottom = 25;

  const plotWidth = width - paddingLeft - paddingRight;
  const plotHeight = height - paddingTop - paddingBottom;
  const baseY = paddingTop + plotHeight;

  const step = data.length > 1 ? plotWidth / (data.length - 1) : plotWidth;

  const points = data.map((d, i) => {
    const x = paddingLeft + (data.length > 1 ? step * i : plotWidth / 2);
    const normalizedY = (d.value - yMin) / (yMax - yMin || 1);
    const y = baseY - normalizedY * plotHeight;
    return { x, y, ...d };
  });

  const pathD = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const lastPoint = points[points.length - 1];
  const lastDisplayVal = formatValue ? formatValue(lastPoint.value) : `${lastPoint.value}${unit}`;

  const strokeClass =
    lineClassName || (tone ? getStatusStrokeClass(tone) : toneTokens.brand.stroke);
  const fillClass = lineClassName || (tone ? getStatusFillClass(tone) : toneTokens.brand.fill);

  return (
    <div
      ref={ref}
      className={cn('relative w-full overflow-hidden select-none', className)}
      {...props}
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className='w-full h-auto overflow-visible'
        aria-label='Biểu đồ đường'
      >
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

        {/* Line */}
        <path
          d={pathD}
          fill='none'
          strokeWidth='2'
          strokeLinecap='round'
          strokeLinejoin='round'
          className={strokeClass}
        />

        {/* Hover zones and points */}
        {points.map((p, i) => {
          const isLast = i === points.length - 1;
          const isHovered = hoverIndex === i;
          const displayVal = formatValue ? formatValue(p.value) : `${p.value}${unit}`;

          return (
            <g
              key={p.label + i}
              onMouseEnter={() => setHoverIndex(i)}
              onMouseLeave={() => setHoverIndex(null)}
              className='cursor-pointer'
            >
              {/* Hit zone */}
              <rect
                x={p.x - step / 2}
                y={paddingTop}
                width={step}
                height={plotHeight + paddingBottom}
                fill='transparent'
              />

              {/* Point circle */}
              <circle
                cx={p.x}
                cy={p.y}
                r={isLast ? 5 : 4}
                strokeWidth='2'
                className={cn(
                  'stroke-white dark:stroke-stone-900 transition-all duration-200',
                  fillClass,
                )}
              />

              {/* Label for last point or hovered point */}
              {(isLast || isHovered) && (
                <text
                  x={p.x}
                  y={Math.max(12, p.y - 8)}
                  textAnchor='middle'
                  className='text-xs font-semibold fill-stone-900 dark:fill-stone-100'
                >
                  {isLast ? lastDisplayVal : displayVal}
                </text>
              )}

              {/* X Axis label */}
              <text
                x={p.x}
                y={baseY + 16}
                textAnchor='middle'
                className='text-[11px] fill-stone-500 dark:fill-stone-400'
              >
                {p.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
});
