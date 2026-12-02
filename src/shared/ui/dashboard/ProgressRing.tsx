import React, { forwardRef } from 'react';
import { cn } from '@/lib/utils';
import { toneTokens, type DashboardTone } from './statusTokens';

export interface ProgressRingProps extends Omit<React.SVGAttributes<SVGSVGElement>, 'children'> {
  /** 0..100 */
  value: number;
  size?: number;
  strokeWidth?: number;
  tone?: DashboardTone;
  label: string;
}

export const ProgressRing = forwardRef<SVGSVGElement, ProgressRingProps>(function ProgressRing(
  { value, size = 44, strokeWidth = 5, tone = 'brand', label, className, ...props },
  ref,
) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;

  return (
    <svg
      ref={ref}
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role='progressbar'
      aria-label={label}
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn('shrink-0 -rotate-90', className)}
      {...props}
    >
      <circle
        cx={center}
        cy={center}
        r={radius}
        fill='none'
        strokeWidth={strokeWidth}
        className='stroke-stone-100 dark:stroke-stone-800'
      />
      <circle
        cx={center}
        cy={center}
        r={radius}
        fill='none'
        strokeWidth={strokeWidth}
        strokeLinecap='round'
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - clamped / 100)}
        className={cn('transition-[stroke-dashoffset] duration-300', toneTokens[tone].stroke)}
      />
    </svg>
  );
});
