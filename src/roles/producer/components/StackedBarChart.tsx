import React from 'react';
import { getSeriesToken } from '../lib/seriesTokens';
import { mil } from '@/shared/ui/dashboard/format';

export interface StackedBarSeriesItem {
  id: string;
  title: string;
}

export interface StackedBarColumn {
  label: string; // e.g. "T6", "T7", "T11"
  seriesAmounts: Record<string, number>;
  totalAmount: number;
}

export interface StackedBarChartProps {
  columns: StackedBarColumn[];
  seriesList: StackedBarSeriesItem[];
  height?: number;
  className?: string;
}

export const StackedBarChart: React.FC<StackedBarChartProps> = ({
  columns,
  seriesList,
  height = 200,
  className = '',
}) => {
  const maxTotal = Math.max(1, ...columns.map((c) => c.totalAmount));
  const orderedIds = seriesList.map((s) => s.id);

  if (columns.length === 0) {
    return null;
  }

  return (
    <div className={`w-full ${className}`} data-testid='stacked-bar-chart'>
      {/* Bars container */}
      <div
        className='flex items-end justify-between gap-2 pt-6 pb-2 px-2 border-b border-studio-line-soft dark:border-stone-800'
        style={{ height: `${height}px` }}
      >
        {columns.map((col, idx) => {
          const colHeightPct = (col.totalAmount / maxTotal) * 100;

          return (
            <div
              key={col.label || idx}
              className='flex-1 flex flex-col items-center justify-end h-full max-w-[60px]'
            >
              {/* Total label above bar */}
              <span className='text-xs text-studio-ink-subtle dark:text-stone-400 mb-1 tabular-nums font-mono whitespace-nowrap'>
                {col.totalAmount > 0 ? mil(col.totalAmount) : '0'}
              </span>

              {/* Stacked bar */}
              <div
                className='w-full transition-[height] duration-500 ease-[var(--studio-ease-standard)] motion-reduce:transition-none max-w-[44px] flex flex-col-reverse rounded-xs overflow-hidden bg-studio-hover dark:bg-stone-800'
                style={{ height: `${Math.max(colHeightPct, 4)}%` }}
              >
                {seriesList.map((series) => {
                  const amt = col.seriesAmounts[series.id] || 0;
                  if (amt <= 0 || col.totalAmount <= 0) return null;
                  const segPct = (amt / col.totalAmount) * 100;
                  const token = getSeriesToken(series.id, orderedIds);

                  return (
                    <div
                      key={series.id}
                      className={`w-full transition-[height] duration-500 ease-[var(--studio-ease-standard)] motion-reduce:transition-none ${token.bgClass}`}
                      style={{ height: `${segPct}%` }}
                      title={`${series.title}: ${mil(amt)}`}
                    />
                  );
                })}
              </div>

              {/* Month label below bar */}
              <span className='text-xs font-semibold text-studio-ink-muted dark:text-stone-300 mt-2'>
                {col.label}
              </span>
            </div>
          );
        })}
      </div>

      {/* Legend below chart */}
      <div className='flex flex-wrap items-center gap-3.5 pt-3 text-xs text-studio-ink-muted dark:text-stone-400'>
        {seriesList.map((series) => {
          const token = getSeriesToken(series.id, orderedIds);
          return (
            <div key={series.id} className='inline-flex items-center gap-1.5'>
              <span className={`w-2.5 h-2.5 rounded-xs ${token.bgClass}`} />
              <span className='font-medium text-studio-ink dark:text-stone-200'>
                {series.title}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
