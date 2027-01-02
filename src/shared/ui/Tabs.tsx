import React, { forwardRef, useId } from 'react';
import { cn } from '@/lib/utils';
import { CountChip } from './CountChip';
import { useTabListKeyboard } from './useTabListKeyboard';

export interface TabItem {
  id: string;
  label: React.ReactNode;
  icon?: React.ReactNode;
  count?: React.ReactNode;
  testId?: string;
}
export interface TabsProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'onChange'> {
  items: TabItem[];
  value: string;
  onChange: (id: string) => void;
  'aria-label': string;
  /** Đặt khi trang tự dựng tabpanel: id tab là `<idPrefix>-tab-<id>`, panel là `<idPrefix>-panel-<id>`. */
  idPrefix?: string;
}

export const Tabs = forwardRef<HTMLDivElement, TabsProps>(function Tabs(
  { items, value, onChange, className, idPrefix, 'aria-label': ariaLabel, ...props },
  ref,
) {
  const ownId = useId();
  const generatedId = idPrefix ?? ownId;
  const { setButtonRef, handleKeyDown } = useTabListKeyboard(items, onChange);
  return (
    <div
      ref={ref}
      role='tablist'
      aria-label={ariaLabel}
      className={cn(
        'flex max-w-full overflow-x-auto border-b border-studio-line-soft v3:gap-6 panel:flex-wrap panel:gap-y-0 panel:overflow-visible',
        className,
      )}
      {...props}
    >
      {items.map((item, index) => {
        const selected = item.id === value;
        return (
          <button
            key={item.id}
            ref={setButtonRef(index)}
            type='button'
            role='tab'
            id={`${generatedId}-tab-${item.id}`}
            data-testid={item.testId}
            aria-selected={selected}
            aria-controls={`${generatedId}-panel-${item.id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={handleKeyDown(index)}
            className={cn(
              'relative inline-flex min-h-10 shrink-0 items-center gap-2 px-3 py-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:outline-offset-[-2px] after:absolute after:inset-x-2 after:bottom-0 after:border-b-2 after:border-transparent v3:min-h-11 v3:px-1 v3:text-sm v3:after:inset-x-0 panel:cursor-pointer panel:focus-visible:outline-studio-focus-ring',
              selected
                ? 'text-studio-ink after:border-accent v3:text-studio-accent-text panel:text-studio-ink panel:after:border-studio-ink'
                : 'text-studio-ink-muted hover:text-studio-ink',
            )}
          >
            {item.icon && (
              <span className='inline-flex shrink-0 items-center [&_svg]:size-4'>{item.icon}</span>
            )}
            <span>{item.label}</span>
            {item.count !== undefined && <CountChip>{item.count}</CountChip>}
          </button>
        );
      })}
    </div>
  );
});
