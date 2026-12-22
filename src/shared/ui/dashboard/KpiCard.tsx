import React, { forwardRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { toneTokens, type DashboardTone } from './statusTokens';
import { isOdometerValue } from './format';
import { Odometer } from './Odometer';
import { SkeletonBone } from './Skeleton';

export interface KpiCardProps extends React.HTMLAttributes<HTMLDivElement> {
  label: React.ReactNode;
  value: React.ReactNode;
  subValue?: React.ReactNode;
  subLine?: React.ReactNode;
  subLineTone?: DashboardTone;
  /** Allow long labels and source notes to wrap inside narrow overview cards. */
  wrapText?: boolean;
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
  /** Lucian #439: giữ chỗ bằng khung xương đúng bố cục thẻ; khi dữ liệu về, nội dung hiện dần. */
  loading?: boolean;
}

export const KpiCard = forwardRef<HTMLDivElement, KpiCardProps>(function KpiCard(
  {
    label,
    value,
    subValue,
    subLine,
    subLineTone,
    wrapText = false,
    bar,
    interactive = false,
    visual,
    footer,
    loading = false,
    className,
    onClick,
    ...props
  },
  ref,
) {
  const toneClass = subLineTone
    ? toneTokens[subLineTone]?.text
    : 'text-studio-ink-subtle dark:text-stone-400';
  const barToneClass = bar?.tone ? toneTokens[bar.tone]?.dot : 'bg-emerald-500 dark:bg-emerald-400';

  let barWidth = 0;
  if (bar) {
    const max = bar.max ?? 100;
    barWidth = max > 0 ? Math.min(100, Math.max(0, (bar.value / max) * 100)) : 0;
  }

  const isClickable = interactive || !!onClick;
  // Fade-in only runs when content replaces a skeleton, not on every first render.
  const [hadSkeleton, setHadSkeleton] = useState(loading);
  if (loading && !hadSkeleton) setHadSkeleton(true);
  const revealed = hadSkeleton && !loading;
  const reveal = (delay: string) =>
    revealed ? { className: 'u439-in', style: { '--d': delay } as React.CSSProperties } : {};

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
        'rounded-xl border border-studio-line-soft/90 dark:border-stone-800 bg-studio-paper-pure dark:bg-studio-paper-pure p-4 min-w-0 transition-colors',
        isClickable &&
          'cursor-pointer hover:border-stone-400 dark:hover:border-stone-600 focus-visible:outline-2 focus-visible:outline-[var(--studio-focus-ring)]',
        className,
      )}
      aria-busy={loading || undefined}
      {...props}
    >
      <div
        className={cn(
          'text-xs font-medium text-studio-ink-subtle dark:text-stone-400 mb-1.5',
          wrapText ? 'break-words' : 'truncate',
        )}
      >
        {label}
      </div>

      {loading ? (
        <div aria-hidden='true' data-testid='kpi-card-skeleton'>
          <SkeletonBone className='h-[26px] w-20' />
          {(subLine || footer || bar) && <SkeletonBone className='mt-2.5 h-3 w-3/5' />}
        </div>
      ) : (
        <>
          <div
            className={cn(
              'flex items-center justify-between gap-3 min-w-0',
              reveal('0s').className,
            )}
            style={reveal('0s').style}
          >
            <div className='flex items-baseline gap-1.5 min-w-0'>
              <span className='text-[26px] font-bold tracking-[-0.02em] text-studio-ink dark:text-stone-100 leading-none'>
                {isOdometerValue(value) ? <Odometer value={value} /> : value}
              </span>
              {subValue && (
                <span className='text-sm text-studio-ink-subtle dark:text-stone-400 font-normal truncate'>
                  {subValue}
                </span>
              )}
            </div>
            {visual}
          </div>

          {subLine && (
            <div
              className={cn(
                'text-xs mt-2',
                wrapText ? 'break-words' : 'truncate',
                toneClass,
                reveal('.12s').className,
              )}
              style={reveal('.12s').style}
            >
              {subLine}
            </div>
          )}

          {footer && (
            <div className={cn('mt-2.5', reveal('.22s').className)} style={reveal('.22s').style}>
              {footer}
            </div>
          )}

          {bar && (
            <div
              className='mt-2.5 h-2 w-full rounded-full bg-studio-hover dark:bg-stone-800 overflow-hidden'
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
        </>
      )}
    </div>
  );
});
