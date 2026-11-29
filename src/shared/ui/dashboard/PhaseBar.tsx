import React, { forwardRef } from 'react';
import { cn } from '@/lib/utils';
import { phaseTokens } from './statusTokens';

export interface PhaseBarProps extends React.HTMLAttributes<HTMLDivElement> {
  /**
   * Tiến độ 3 giai đoạn (0..100): [Tiền SX, Sản xuất, Hậu kỳ]
   * hoặc đối tượng { pre, in, post }
   */
  phases: [number, number, number] | { pre: number; in: number; post: number };
  showLabels?: boolean;
}

export const PhaseBar = forwardRef<HTMLDivElement, PhaseBarProps>(function PhaseBar(
  { phases, showLabels = false, className, ...props },
  ref,
) {
  const values: [number, number, number] = Array.isArray(phases)
    ? phases
    : [phases.pre, phases.in, phases.post];

  const widths = values.map((v) => {
    const clamped = Math.max(0, Math.min(100, v ?? 0));
    return clamped / 3;
  });

  return (
    <div ref={ref} className={cn('w-full', className)} {...props}>
      <div
        className='h-2 w-full rounded-full bg-stone-100 dark:bg-stone-800 flex overflow-hidden'
        role='progressbar'
        aria-label='Tiến độ 3 giai đoạn'
      >
        <div
          className={cn('h-full transition-all duration-300', phaseTokens.preProduction.dot)}
          style={{ width: `${widths[0]}%` }}
          title={`Tiền sản xuất: ${Math.round(values[0])}%`}
        />
        <div
          className={cn('h-full transition-all duration-300', phaseTokens.production.dot)}
          style={{ width: `${widths[1]}%` }}
          title={`Sản xuất: ${Math.round(values[1])}%`}
        />
        <div
          className={cn('h-full transition-all duration-300', phaseTokens.postProduction.dot)}
          style={{ width: `${widths[2]}%` }}
          title={`Hậu kỳ: ${Math.round(values[2])}%`}
        />
      </div>

      {showLabels && (
        <div className='flex items-center justify-between mt-1 text-[11px] text-stone-500 dark:text-stone-400 max-md:hidden'>
          <span>Tiền SX {Math.round(values[0])}%</span>
          <span>Sản xuất {Math.round(values[1])}%</span>
          <span>Hậu kỳ {Math.round(values[2])}%</span>
        </div>
      )}
    </div>
  );
});
