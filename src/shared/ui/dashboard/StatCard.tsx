import React from 'react';
import { cn } from '@/lib/utils';

const STAT_TONES = {
  neutral: {
    card: 'border-studio-line bg-studio-paper-card',
    icon: 'bg-studio-paper-warm text-studio-ink-subtle',
  },
  accent: {
    card: 'border-studio-accent/35 bg-studio-paper-card',
    icon: 'bg-studio-accent-soft text-studio-accent-text',
  },
  warning: {
    card: 'border-amber-200 bg-studio-paper-card',
    icon: 'bg-amber-50 text-amber-700',
  },
  danger: {
    card: 'border-red-200 bg-studio-paper-card',
    icon: 'bg-red-50 text-red-700',
  },
} as const;

export type StatCardTone = keyof typeof STAT_TONES;

export interface StatCardProps {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: StatCardTone;
  className?: string;
}

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  hint,
  icon,
  tone = 'neutral',
  className,
}) => {
  const styles = STAT_TONES[tone];
  return (
    <div className={cn('border rounded-2xl p-5 shadow-soft-sm', styles.card, className)}>
      <div className='flex items-center justify-between gap-2'>
        <span className='text-sm font-medium text-studio-ink-subtle'>{label}</span>
        {icon && (
          <span
            className={cn('inline-flex size-9 items-center justify-center rounded-xl', styles.icon)}
            aria-hidden
          >
            {icon}
          </span>
        )}
      </div>
      <div className='mt-2.5 text-2xl font-semibold text-studio-ink tabular-nums'>{value}</div>
      {hint && <div className='mt-1 text-xs text-studio-ink-subtle'>{hint}</div>}
    </div>
  );
};
