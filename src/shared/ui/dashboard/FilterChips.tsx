import React, { forwardRef } from 'react';
import { cn } from '@/lib/utils';

export interface FilterChipOption {
  id: string;
  label: string;
  count?: number;
}

export interface FilterChipsProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'onChange'> {
  options: FilterChipOption[];
  value: string;
  onChange: (id: string) => void;
  'aria-label'?: string;
}

export const FilterChips = forwardRef<HTMLDivElement, FilterChipsProps>(function FilterChips(
  { options, value, onChange, className, 'aria-label': ariaLabel, ...props },
  ref,
) {
  return (
    <div
      ref={ref}
      role='group'
      aria-label={ariaLabel}
      className={cn('inline-flex flex-wrap items-center gap-1.5', className)}
      {...props}
    >
      {options.map((opt) => {
        const selected = opt.id === value;

        return (
          <button
            key={opt.id}
            type='button'
            aria-pressed={selected}
            onClick={() => onChange(opt.id)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onChange(opt.id);
              }
            }}
            className={cn(
              'inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-full border transition-all cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-orange-500 focus-visible:outline-offset-1',
              selected
                ? 'border-stone-800 dark:border-stone-200 bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 font-semibold shadow-xs'
                : 'border-stone-200 dark:border-stone-700 bg-transparent text-stone-600 dark:text-stone-400 hover:border-stone-400 dark:hover:border-stone-500 font-medium',
            )}
          >
            <span>{opt.label}</span>
            {opt.count !== undefined && (
              <span
                className={cn(
                  'text-[11px] tabular-nums',
                  selected
                    ? 'text-stone-300 dark:text-stone-600 font-normal'
                    : 'text-stone-400 dark:text-stone-500',
                )}
              >
                ({opt.count})
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
});
