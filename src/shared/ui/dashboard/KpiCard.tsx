import React, { forwardRef } from 'react';
import { cn } from '@/lib/utils';
import { toneTokens, type DashboardTone } from './statusTokens';

export interface KpiCardProps extends React.HTMLAttributes<HTMLDivElement> {
  label: React.ReactNode;
  value: React.ReactNode;
  subValue?: React.ReactNode;
  subLine?: React.ReactNode;
  subLineTone?: DashboardTone;
  bar?: {
    value: number;
    max?: number;
    tone?: DashboardTone;
  };
  interactive?: boolean;
  /** Hình minh hoạ nhỏ cạnh số (vòng %, thanh giai đoạn…). */
  visual?: React.ReactNode;
  /** Nội dung đặt dưới số, sau subLine (ví dụ thanh giai đoạn). */
  footer?: React.ReactNode;
}

export const KpiCard = forwardRef<HTMLDivElement, KpiCardProps>(function KpiCard(
  {
    label,
    value,
    subValue,
    subLine,
    subLineTone,
    bar,
    interactive = false,
    visual,
    footer,
    className,
    onClick,
    ...props
  },
  ref,
) {
  const toneClass = subLineTone
    ? toneTokens[subLineTone]?.text
    : 'text-stone-500 dark:text-stone-400';
  const barToneClass = bar?.tone ? toneTokens[bar.tone]?.dot : 'bg-emerald-500 dark:bg-emerald-400';

  let barWidth = 0;
  if (bar) {
    const max = bar.max ?? 100;
    barWidth = max > 0 ? Math.min(100, Math.max(0, (bar.value / max) * 100)) : 0;
  }

  const isClickable = interactive || !!onClick;

  return (
    <div
      ref={ref}
      onClick={onClick}
      role={isClickable ? 'button' : undefined}
      tabIndex={isClickable ? 0 : undefined}
      onKeyDown={
        isClickable
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick?.(e as unknown as React.MouseEvent<HTMLDivElement>);
              }
            }
          : undefined
      }
      className={cn(
        'rounded-xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 min-w-0 transition-colors',
        isClickable &&
          'cursor-pointer hover:border-stone-400 dark:hover:border-stone-600 focus-visible:outline-2 focus-visible:outline-orange-500',
        className,
      )}
      {...props}
    >
      <div className='text-xs font-medium text-stone-500 dark:text-stone-400 truncate mb-1.5'>
        {label}
      </div>

      <div className='flex items-center justify-between gap-3 min-w-0'>
        <div className='flex items-baseline gap-1.5 min-w-0'>
          <span className='text-[26px] font-bold tracking-[-0.02em] text-stone-900 dark:text-stone-100 leading-none'>
            {value}
          </span>
          {subValue && (
            <span className='text-sm text-stone-500 dark:text-stone-400 font-normal truncate'>
              {subValue}
            </span>
          )}
        </div>
        {visual}
      </div>

      {subLine && <div className={cn('text-xs mt-2 truncate', toneClass)}>{subLine}</div>}

      {footer && <div className='mt-2.5'>{footer}</div>}

      {bar && (
        <div
          className='mt-2.5 h-2 w-full rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden'
          role='progressbar'
          aria-valuenow={bar.value}
          aria-valuemin={0}
          aria-valuemax={bar.max ?? 100}
        >
          <div
            className={cn('h-full rounded-full transition-all duration-300', barToneClass)}
            style={{ width: `${barWidth}%` }}
          />
        </div>
      )}
    </div>
  );
});
