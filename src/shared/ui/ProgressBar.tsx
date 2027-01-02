import React, { forwardRef } from 'react';
import { cn } from '@/lib/utils';
import type { SurfaceTone } from './Surface';
const fillClasses: Record<SurfaceTone, string> = {
  brand: 'bg-studio-accent',
  ai: 'bg-studio-ai',
  success: 'bg-studio-success',
  warning: 'bg-studio-warning',
  danger: 'bg-studio-danger',
  info: 'bg-studio-info',
  neutral: 'bg-studio-ink-faint',
};
export interface ProgressBarProps extends React.HTMLAttributes<HTMLDivElement> {
  value: number;
  max: number;
  tone?: SurfaceTone;
  label: string;
}
export const ProgressBar = forwardRef<HTMLDivElement, ProgressBarProps>(function ProgressBar(
  { value, max, tone = 'brand', label, className, ...props },
  ref,
) {
  const safeMax = Number.isFinite(max) && max > 0 ? max : 0;
  const safeValue = safeMax > 0 ? Math.min(Math.max(value, 0), safeMax) : 0;
  const percentage = safeMax > 0 ? (safeValue / safeMax) * 100 : 0;
  return (
    <div
      ref={ref}
      role='progressbar'
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuenow={safeValue}
      className={cn('h-2 overflow-hidden rounded-full bg-studio-track', className)}
      {...props}
    >
      <div
        className={cn('h-full rounded-full transition-[width]', fillClasses[tone])}
        style={{
          width: `${percentage}%`,
          ...(safeValue > 0 ? { minWidth: '6px' } : {}),
        }}
      />
    </div>
  );
});
