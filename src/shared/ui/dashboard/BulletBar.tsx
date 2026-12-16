import React from 'react';
import { cn } from '@/lib/utils';
import '@/styles/modules/lucian/lucian-163.css';

export interface BulletBarSegment {
  value: number;
  className: string;
}

export interface BulletBarProps {
  /** Stacked from the left; their sum is the actual value. */
  segments: BulletBarSegment[];
  /** Target mark position, in the same unit as the segments. */
  target: number;
  /** Full scale of the track. Defaults to the larger of target × 1.5 and the actual value. */
  max?: number;
  /** Accessible description, e.g. "12 việc mở, ngưỡng 8". */
  label: string;
  className?: string;
  trackClassName?: string;
}

/** Lucian #163: actual value and target on one line, so crossing the threshold is visible at a glance. */
export const BulletBar: React.FC<BulletBarProps> = ({
  segments,
  target,
  max,
  label,
  className,
  trackClassName,
}) => {
  const actual = segments.reduce((sum, s) => sum + Math.max(0, s.value), 0);
  const scale = Math.max(max ?? target * 1.5, actual, target, 1);
  const pct = (v: number) => `${(Math.max(0, v) / scale) * 100}%`;

  return (
    <div
      role='img'
      aria-label={label}
      className={cn('relative h-2 flex-1', className)}
      data-testid='bullet-bar'
    >
      <div
        className={cn(
          'absolute inset-0 flex overflow-hidden rounded-full bg-studio-hover dark:bg-stone-800',
          trackClassName,
        )}
      >
        {segments.map((s, i) =>
          s.value > 0 ? (
            <div
              key={i}
              className={cn('u163-fill h-full', s.className)}
              style={{ width: pct(s.value), ['--u163-i' as string]: i }}
            />
          ) : null,
        )}
      </div>
      <span
        aria-hidden='true'
        data-testid='bullet-bar-target'
        className='u163-mark absolute -top-1 -bottom-1 w-0.5 -translate-x-1/2 rounded-full bg-stone-700 dark:bg-stone-300'
        style={{ left: pct(target) }}
      />
    </div>
  );
};
