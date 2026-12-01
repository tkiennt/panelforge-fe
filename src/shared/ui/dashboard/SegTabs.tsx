import React, { forwardRef, useId, useRef } from 'react';
import { cn } from '@/lib/utils';
import { CountChip } from '@/shared/ui/CountChip';

export interface SegTabItem {
  id: string;
  label: React.ReactNode;
  icon?: React.ReactNode;
  count?: React.ReactNode;
  testId?: string;
}

export interface SegTabsProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'onChange'> {
  items: SegTabItem[];
  value: string;
  onChange: (id: string) => void;
  'aria-label': string;
}

export const SegTabs = forwardRef<HTMLDivElement, SegTabsProps>(function SegTabs(
  { items, value, onChange, className, 'aria-label': ariaLabel, ...props },
  ref,
) {
  const generatedId = useId();
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);

  const selectAt = (index: number) => {
    const item = items[index];
    if (!item) return;
    onChange(item.id);
    buttons.current[index]?.focus();
  };

  return (
    <div
      ref={ref}
      role='tablist'
      aria-label={ariaLabel}
      className={cn(
        'inline-flex max-w-full overflow-x-auto bg-stone-100 dark:bg-stone-800 rounded-[9px] p-[3px] gap-0.5',
        className,
      )}
      {...props}
    >
      {items.map((item, index) => {
        const selected = item.id === value;

        return (
          <button
            key={item.id}
            ref={(node) => {
              buttons.current[index] = node;
            }}
            type='button'
            role='tab'
            id={`${generatedId}-segtab-${item.id}`}
            data-testid={item.testId}
            aria-selected={selected}
            aria-controls={`${generatedId}-panel-${item.id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === 'ArrowRight') selectAt((index + 1) % items.length);
              else if (event.key === 'ArrowLeft')
                selectAt((index - 1 + items.length) % items.length);
              else if (event.key === 'Home') selectAt(0);
              else if (event.key === 'End') selectAt(items.length - 1);
              else return;
              event.preventDefault();
            }}
            className={cn(
              'relative inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-[13px] rounded-[7px] transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-orange-500 focus-visible:outline-offset-[-1px]',
              selected
                ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200 font-medium',
            )}
          >
            {item.icon && <span className='[&_svg]:size-3.5'>{item.icon}</span>}
            <span>{item.label}</span>
            {item.count !== undefined && item.count !== null && <CountChip>{item.count}</CountChip>}
          </button>
        );
      })}
    </div>
  );
});
