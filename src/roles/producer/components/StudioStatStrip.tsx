import React from 'react';
import { cn } from '@/lib/utils';
import { Pressable } from '@/shared/ui/Pressable';

export interface StudioStat {
  id: string;
  label: string;
  value: React.ReactNode;
  tone?: 'default' | 'warning' | 'danger';
  muted?: boolean;
  onActivate: () => void;
  testId?: string;
}

const DESKTOP_COLS: Record<number, string> = {
  1: 'md:grid-cols-1',
  2: 'md:grid-cols-2',
  3: 'md:grid-cols-3',
  4: 'md:grid-cols-4',
};

const VALUE_TONE: Record<NonNullable<StudioStat['tone']>, string> = {
  default: 'text-studio-ink',
  warning: 'text-studio-warning',
  danger: 'text-studio-danger',
};

export const StudioStatStrip: React.FC<{
  items: StudioStat[];
  'aria-label': string;
  'data-testid'?: string;
}> = ({ items, 'aria-label': ariaLabel, 'data-testid': testId }) => {
  if (items.length === 0) return null;

  return (
    <section
      aria-label={ariaLabel}
      data-testid={testId}
      className={cn(
        'grid border border-studio-ink rounded-none bg-studio-paper-pure',
        items.length === 1 ? 'grid-cols-1' : 'grid-cols-2',
        DESKTOP_COLS[items.length] ?? 'md:grid-cols-4',
      )}
    >
      {items.map((item, idx) => (
        <Pressable
          key={item.id}
          onClick={item.onActivate}
          data-testid={item.testId}
          className={cn(
            'flex min-h-12 w-full min-w-0 items-center justify-start gap-2 rounded-none transition-colors px-3 py-2 text-left text-xs font-normal sm:px-4 hover:bg-studio-hover focus-visible:relative focus-visible:z-10 focus-visible:-outline-offset-2 focus-visible:outline-studio-focus-ring motion-reduce:transition-none',
            idx > 0 && 'border-studio-line',
            idx >= 2 && (idx < 4 ? 'border-t md:border-t-0' : 'border-t'),
            idx % 2 === 1 ? 'border-l' : idx > 0 && idx % 4 !== 0 && 'md:border-l',
          )}
        >
          <span
            className={cn(
              'shrink-0 text-lg font-bold tabular-nums leading-none sm:text-xl',
              item.muted ? 'text-studio-ink-subtle' : VALUE_TONE[item.tone ?? 'default'],
            )}
          >
            {item.value}
          </span>
          <span
            className='min-w-0 truncate text-xs font-medium text-studio-ink-muted'
            title={item.label}
          >
            {item.label}
          </span>
        </Pressable>
      ))}
    </section>
  );
};
