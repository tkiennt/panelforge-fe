import React, { forwardRef } from 'react';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import {
  getStatusBgClass,
  type DashboardTone,
  type TaskStatus,
  type ProductionPhaseKey,
} from './statusTokens';

export interface HBarItem {
  label: string;
  value: number;
  max?: number;
  countText?: string;
  tooltip?: string;
  tone?: DashboardTone | TaskStatus | ProductionPhaseKey;
  className?: string;
  onClick?: () => void;
}

export interface HBarListProps extends React.HTMLAttributes<HTMLDivElement> {
  items: HBarItem[];
  formatValue?: (v: number) => string;
}

export const HBarList = forwardRef<HTMLDivElement, HBarListProps>(function HBarList(
  { items, formatValue, className, ...props },
  ref,
) {
  const { t } = useTranslation('common');
  if (!items || items.length === 0) {
    return (
      <div
        ref={ref}
        className={cn('text-xs text-studio-ink-subtle py-3 text-center', className)}
        {...props}
      >
        {t('charts.noData')}
      </div>
    );
  }

  const globalMax = Math.max(...items.map((i) => i.max ?? i.value), 1);

  return (
    <div
      ref={ref}
      className={cn(
        'grid grid-cols-[150px_minmax(0,1fr)_minmax(34px,auto)] gap-x-2.5 gap-y-2 max-md:grid-cols-[110px_minmax(0,1fr)_minmax(30px,auto)]',
        className,
      )}
      {...props}
    >
      {items.map((item, index) => {
        const itemMax = item.max ?? globalMax;
        const widthPct = itemMax > 0 ? Math.min(100, Math.max(0, (item.value / itemMax) * 100)) : 0;
        const displayCount =
          item.countText ?? (formatValue ? formatValue(item.value) : String(item.value));
        const tooltipText = item.tooltip ?? `${item.label}\n${displayCount}`;
        const bgClass =
          item.className || (item.tone ? getStatusBgClass(item.tone) : 'bg-[var(--studio-accent)]');

        return (
          <div
            key={item.label + index}
            title={tooltipText}
            onClick={item.onClick}
            className={cn(
              'col-span-3 grid grid-cols-subgrid items-center py-1 text-xs group',
              item.onClick && 'cursor-pointer hover:opacity-90',
            )}
          >
            <span
              className='truncate text-studio-ink-muted dark:text-stone-300 font-medium'
              title={item.label}
            >
              {item.label}
            </span>

            <div className='h-2.5 w-full rounded-full bg-studio-hover dark:bg-stone-800 overflow-hidden'>
              <div
                className={cn(
                  'h-full rounded-full transition-all duration-300 group-hover:brightness-105',
                  bgClass,
                )}
                style={{ width: `${widthPct}%` }}
              />
            </div>

            <span className='whitespace-nowrap text-right font-semibold text-studio-ink dark:text-stone-100 tabular-nums'>
              {displayCount}
            </span>
          </div>
        );
      })}
    </div>
  );
});
