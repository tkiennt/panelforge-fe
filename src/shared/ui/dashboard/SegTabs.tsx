import React, { forwardRef, useId, useLayoutEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { CountChip } from '@/shared/ui/CountChip';
import { useTabListKeyboard } from '@/shared/ui/useTabListKeyboard';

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
  /** The selected pill moves to the new tab instead of jumping. Pill appearance only. */
  sliding?: boolean;
  appearance?: 'pill' | 'underline';
  idPrefix?: string;
}

export const SegTabs = forwardRef<HTMLDivElement, SegTabsProps>(function SegTabs(
  {
    items,
    value,
    onChange,
    className,
    'aria-label': ariaLabel,
    sliding = false,
    appearance = 'pill',
    idPrefix,
    ...props
  },
  ref,
) {
  const generatedId = useId();
  const tabIdPrefix = idPrefix ?? generatedId;
  const underlined = appearance === 'underline';
  const showThumb = sliding && !underlined;
  const { buttons, setButtonRef, handleKeyDown } = useTabListKeyboard(items, onChange);
  const [thumb, setThumb] = useState<{ x: number; width: number } | null>(null);
  const selectedIndex = items.findIndex((item) => item.id === value);

  useLayoutEffect(() => {
    if (!showThumb) return;
    const node = buttons.current[selectedIndex];
    if (node) setThumb({ x: node.offsetLeft, width: node.offsetWidth });
  }, [showThumb, selectedIndex, items.length]);

  return (
    <div
      ref={ref}
      role='tablist'
      aria-label={ariaLabel}
      className={cn(
        'relative inline-flex max-w-full overflow-x-auto gap-0.5',
        underlined
          ? 'w-full border-b border-studio-line-soft'
          : 'bg-studio-hover dark:bg-stone-800 rounded-[9px] p-[3px] v3:rounded-full v3:border v3:border-studio-line v3:bg-studio-zone panel:rounded-none panel:border-studio-ink panel:bg-studio-paper-pure panel:p-0',
        className,
      )}
      {...props}
    >
      {showThumb && thumb && (
        <span
          aria-hidden='true'
          data-testid='segtabs-thumb'
          // The thumb mounts at its first position, so only later moves animate.
          className='absolute top-[3px] bottom-[3px] left-0 rounded-[7px] bg-studio-paper-pure dark:bg-stone-900 ring-1 ring-inset ring-studio-ink-subtle v3:rounded-full v3:ring-0 panel:inset-y-0 panel:rounded-none panel:bg-studio-ink motion-safe:transition-[translate,width] motion-safe:duration-200 motion-safe:ease-(--studio-ease-standard)'
          style={{ translate: `${thumb.x}px 0`, width: thumb.width }}
        />
      )}
      {items.map((item, index) => {
        const selected = item.id === value;

        return (
          <button
            key={item.id}
            ref={setButtonRef(index)}
            type='button'
            role='tab'
            id={`${tabIdPrefix}-segtab-${item.id}`}
            data-testid={item.testId}
            aria-selected={selected}
            aria-controls={`${tabIdPrefix}-panel-${item.id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={handleKeyDown(index)}
            className={cn(
              'relative inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-[13px] transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--studio-focus-ring)] focus-visible:outline-offset-[-2px]',
              underlined
                ? cn(
                    'min-h-9 border-b-2 rounded-t-md',
                    selected
                      ? 'border-studio-accent-text font-semibold text-studio-accent-text'
                      : 'border-transparent font-medium text-studio-ink-muted hover:text-studio-ink',
                  )
                : cn(
                    'rounded-[7px] v3:rounded-full panel:rounded-none',
                    selected
                      ? cn(
                          'text-studio-ink dark:text-stone-100 font-semibold v3:text-studio-accent-text panel:text-studio-paper-pure',
                          !(showThumb && thumb) &&
                            'bg-studio-paper-pure dark:bg-stone-900 ring-1 ring-inset ring-studio-ink-subtle v3:ring-0 panel:bg-studio-ink',
                        )
                      : 'text-studio-ink-muted dark:text-stone-400 hover:text-studio-ink dark:hover:text-stone-200 font-medium',
                  ),
            )}
          >
            {item.icon && (
              <span className='inline-flex shrink-0 items-center [&_svg]:size-3.5'>
                {item.icon}
              </span>
            )}
            <span
              // The selected tab turns semibold; reserving that width keeps the other tabs from
              // shifting sideways on every switch.
              data-label={typeof item.label === 'string' ? item.label : undefined}
              className={
                typeof item.label === 'string'
                  ? 'inline-flex flex-col after:invisible after:h-0 after:overflow-hidden after:select-none after:font-semibold after:content-[attr(data-label)]'
                  : undefined
              }
            >
              {item.label}
            </span>
            {item.count !== undefined && item.count !== null && <CountChip>{item.count}</CountChip>}
          </button>
        );
      })}
    </div>
  );
});

export interface SegTabPanelProps extends React.HTMLAttributes<HTMLDivElement> {
  /** The selected tab id; the panel remounts when it changes, so per-tab state resets. */
  value: string;
  /** Tab ids in bar order. */
  order?: readonly string[];
}

/** Content of the selected tab, shown in place without a transition. */
export function SegTabPanel({ value, order: _order, children, ...props }: SegTabPanelProps) {
  return (
    <div key={value} {...props}>
      {children}
    </div>
  );
}
