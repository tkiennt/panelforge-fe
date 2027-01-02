import React from 'react';
import { cn } from '@/lib/utils';

const STAT_TONES = {
  neutral: {
    icon: 'bg-studio-paper-warm text-studio-ink-subtle',
  },
  accent: {
    icon: 'bg-studio-accent-soft text-studio-accent-text',
  },
  warning: {
    icon: 'bg-studio-warning-soft text-studio-warning',
  },
  danger: {
    icon: 'bg-studio-danger-soft text-studio-danger',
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
    <div className={cn('border-l border-studio-line py-1 pl-4', className)}>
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
