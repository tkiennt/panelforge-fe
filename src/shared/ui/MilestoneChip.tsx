import React from 'react';
import { cn } from '@/lib/utils';

export interface MilestoneItem {
  /** Chữ cái của dấu mốc: S, H, E, P, R. */
  letter: string;
  label: string;
}

export interface MilestoneChipProps extends Omit<
  React.HTMLAttributes<HTMLSpanElement>,
  'children'
> {
  item: MilestoneItem;
  size?: 'sm' | 'md';
  /** Dấu mốc đã rút: chữ gạch ngang. */
  retracted?: boolean;
  /** Dấu mốc chưa gắn: viền đứt. */
  planned?: boolean;
}

const sizeClasses = { sm: 'size-5 text-xs', md: 'size-7 text-base' };

/** Ô chữ cái của một dấu mốc tuyến truyện. Nhãn đầy đủ đọc được qua title và trình đọc màn hình. */
export function MilestoneChip({
  item,
  size = 'sm',
  retracted = false,
  planned = false,
  className,
  ...props
}: MilestoneChipProps) {
  return (
    <span
      role='img'
      aria-label={item.label}
      title={item.label}
      className={cn(
        'inline-grid shrink-0 place-items-center rounded-md bg-studio-zone font-mono font-bold text-studio-ink',
        sizeClasses[size],
        retracted && 'text-studio-ink-subtle line-through',
        planned && 'border border-dashed border-studio-line-control bg-transparent',
        className,
      )}
      {...props}
    >
      {item.letter}
    </span>
  );
}

export interface MilestoneLegendProps extends React.HTMLAttributes<HTMLUListElement> {
  items: MilestoneItem[];
  'aria-label': string;
}

/** Chú giải chữ cái dấu mốc, đặt một lần ở đầu mỗi màn có `MilestoneChip`. */
export function MilestoneLegend({ items, className, ...props }: MilestoneLegendProps) {
  return (
    <ul
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-studio-ink-muted',
        className,
      )}
      {...props}
    >
      {items.map((item) => (
        <li key={item.letter} className='inline-flex items-center gap-1.5'>
          <span aria-hidden='true' className='font-mono font-bold text-studio-ink'>
            {item.letter}
          </span>
          {item.label}
        </li>
      ))}
    </ul>
  );
}
