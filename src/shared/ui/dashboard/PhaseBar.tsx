import React, { forwardRef, useRef } from 'react';
import { useInView } from 'motion/react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { phaseTokens } from './statusTokens';
import '@/styles/modules/lucian/lucian-472.css';

export interface PhaseBarProps extends React.HTMLAttributes<HTMLDivElement> {
  /**
   * Tiến độ 3 giai đoạn (0..100): [Tiền SX, Sản xuất, Hậu kỳ]
   * hoặc đối tượng { pre, in, post }. Với `mode='counts'` là số lượng của mỗi giai đoạn.
   */
  phases: [number, number, number] | { pre: number; in: number; post: number };
  showLabels?: boolean;
  /** `percent`: mỗi giai đoạn chiếm 1/3 thanh; `counts`: độ dài theo tỉ lệ số lượng. */
  mode?: 'percent' | 'counts';
}

const PHASE_KEYS = ['preProduction', 'production', 'postProduction'] as const;

export const PhaseBar = forwardRef<HTMLDivElement, PhaseBarProps>(function PhaseBar(
  { phases, showLabels = false, mode = 'percent', className, ...props },
  ref,
) {
  const { t } = useTranslation('shared');
  const trackRef = useRef<HTMLDivElement>(null);
  const inView = useInView(trackRef, { once: true, amount: 0.4 });
  const values: [number, number, number] = Array.isArray(phases)
    ? phases
    : [phases.pre, phases.in, phases.post];

  const total = values.reduce((sum, v) => sum + Math.max(0, v ?? 0), 0);
  const widths = values.map((v) => {
    if (mode === 'counts') return total > 0 ? (Math.max(0, v ?? 0) / total) * 100 : 0;
    return Math.max(0, Math.min(100, v ?? 0)) / 3;
  });
  const describe = (index: number) => {
    const token = phaseTokens[PHASE_KEYS[index]];
    const label = t(token.shortLabelKey, token.defaultShortLabel);
    const amount = mode === 'counts' ? `${values[index]}` : `${Math.round(values[index])}%`;
    return `${label} ${amount}`;
  };

  return (
    <div ref={ref} className={cn('w-full', className)} {...props}>
      <div
        ref={trackRef}
        data-in={inView}
        className={cn(
          'u472-bar h-2 w-full rounded-full bg-studio-hover dark:bg-stone-800 flex overflow-hidden',
        )}
        role='progressbar'
        aria-label={values.map((_, i) => describe(i)).join(' · ')}
      >
        {PHASE_KEYS.map((key, i) => (
          <div
            key={key}
            className={cn('u472-s h-full transition-all duration-300', phaseTokens[key].dot)}
            style={{ width: `${widths[i]}%`, '--u472-i': i } as React.CSSProperties}
            title={describe(i)}
          />
        ))}
      </div>

      {showLabels && (
        <div className='flex items-center justify-between mt-1 text-xs text-studio-ink-subtle dark:text-stone-400 max-md:hidden'>
          {PHASE_KEYS.map((key, i) => (
            <span key={key}>{describe(i)}</span>
          ))}
        </div>
      )}
    </div>
  );
});
