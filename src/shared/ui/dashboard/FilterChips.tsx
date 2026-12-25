import React, { forwardRef } from 'react';
import { cn } from '@/lib/utils';

export interface FilterChipOption {
  id: string;
  label: string;
  count?: number;
  disabled?: boolean;
  /** Lý do khi chip bị khoá (hiện ở tooltip). */
  title?: string;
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
            disabled={opt.disabled}
            title={opt.title}
            onClick={() => onChange(opt.id)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || opt.disabled) return;
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onChange(opt.id);
              }
            }}
            className={cn(
              'inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-full panel:rounded-none border transition-all cursor-pointer whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-orange-500 focus-visible:outline-offset-1',
              selected
                ? 'border-stone-800 dark:border-stone-200 bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 font-semibold shadow-xs v3:border-studio-accent-border v3:bg-studio-accent-soft v3:text-studio-accent-text v3:dark:border-studio-accent-border v3:dark:bg-studio-accent-soft v3:dark:text-studio-accent-text panel:border-studio-ink panel:bg-studio-ink panel:text-studio-paper-pure panel:dark:border-studio-ink panel:dark:bg-studio-ink panel:dark:text-studio-paper-pure'
                : 'border-studio-line-soft dark:border-stone-700 bg-transparent text-studio-ink-muted dark:text-stone-400 hover:border-stone-400 dark:hover:border-stone-500 font-medium',
            )}
          >
            <span>{opt.label}</span>
            {opt.count !== undefined && (
              <span
                className={cn(
                  'text-xs tabular-nums',
                  selected
                    ? 'text-studio-ink-subtle dark:text-stone-600 font-normal v3:text-inherit v3:dark:text-inherit'
                    : 'text-studio-ink-subtle',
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
