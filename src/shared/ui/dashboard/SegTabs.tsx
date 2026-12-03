import React, { forwardRef, useId, useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { CountChip } from '@/shared/ui/CountChip';
import '@/styles/modules/lucian/lucian-416-tab-panel.css';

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
  /**
   * Lucian #047: the selected pill slides and stretches to the new tab instead of jumping.
   * Off by default so existing tab bars keep their behaviour.
   */
  sliding?: boolean;
}

export const SegTabs = forwardRef<HTMLDivElement, SegTabsProps>(function SegTabs(
  { items, value, onChange, className, 'aria-label': ariaLabel, sliding = false, ...props },
  ref,
) {
  const generatedId = useId();
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const [thumb, setThumb] = useState<{ left: number; width: number; moved: boolean } | null>(null);
  const selectedIndex = items.findIndex((item) => item.id === value);

  useLayoutEffect(() => {
    if (!sliding) return;
    const node = buttons.current[selectedIndex];
    if (!node) return;
    setThumb((prev) => ({
      left: node.offsetLeft,
      width: node.offsetWidth,
      moved: prev !== null,
    }));
  }, [sliding, selectedIndex, items.length]);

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
        'relative inline-flex max-w-full overflow-x-auto bg-studio-hover dark:bg-stone-800 rounded-[9px] p-[3px] gap-0.5',
        className,
      )}
      {...props}
    >
      {sliding && thumb && (
        <span
          aria-hidden='true'
          data-testid='segtabs-thumb'
          className={cn(
            'absolute top-[3px] bottom-[3px] rounded-[7px] bg-studio-paper-pure dark:bg-stone-900 shadow-[0_1px_2px_rgba(0,0,0,0.06)] motion-reduce:transition-none',
            thumb.moved &&
              'transition-[left,width] duration-300 ease-[cubic-bezier(0.34,1.45,0.64,1)]',
          )}
          style={{ left: thumb.left, width: thumb.width }}
        />
      )}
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
                ? cn(
                    'text-studio-ink dark:text-stone-100 font-semibold',
                    !(sliding && thumb) &&
                      'bg-studio-paper-pure dark:bg-stone-900 shadow-[0_1px_2px_rgba(0,0,0,0.06)]',
                  )
                : 'text-studio-ink-muted dark:text-stone-400 hover:text-studio-ink dark:hover:text-stone-200 font-medium',
            )}
          >
            {item.icon && <span className='[&_svg]:size-3.5'>{item.icon}</span>}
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
  /** The selected tab id; the panel replays its entrance when it changes. */
  value: string;
  /** Tab ids in bar order, used to glide in from the side the selection moved to. */
  order: readonly string[];
}

/**
 * Lucian #416: content of the selected tab glides in from the direction of the switch.
 * The first render shows without motion.
 */
export function SegTabPanel({
  value,
  order,
  style,
  className,
  children,
  ...props
}: SegTabPanelProps) {
  const [shown, setShown] = useState(value);
  const [dir, setDir] = useState(1);
  const [moved, setMoved] = useState(false);
  if (shown !== value) {
    setDir(order.indexOf(value) >= order.indexOf(shown) ? 1 : -1);
    setShown(value);
    setMoved(true);
  }
  return (
    <div
      key={value}
      data-moved={moved}
      style={{ ...style, '--d': dir } as React.CSSProperties}
      {...props}
      className={cn('u416p', className)}
    >
      {children}
    </div>
  );
}
