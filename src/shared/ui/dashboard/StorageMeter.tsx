// Ported from Lucian UX/UI (#472 Storage meter) under MIT License.
import React from 'react';
import { cn } from '@/lib/utils';

export interface StorageMeterProps {
  used: number;
  allocated: number;
  total: number;
  formatValue?: (v: number) => string;
  usedLabel: string;
  allocatedLabel: string;
  freeLabel: string;
  ariaLabel: string;
  className?: string;
}

export const StorageMeter: React.FC<StorageMeterProps> = ({
  used,
  allocated,
  total,
  formatValue = (v) => String(v),
  usedLabel,
  allocatedLabel,
  freeLabel,
  ariaLabel,
  className,
}) => {
  const safeTotal = Math.max(total, allocated, used, 1);
  const safeUsed = Math.max(0, used);
  const safeAllocatedUnused = Math.max(0, allocated - safeUsed);
  const safeFree = Math.max(0, safeTotal - safeUsed - safeAllocatedUnused);

  const pct = (v: number) => `${Math.min(100, (v / safeTotal) * 100)}%`;

  return (
    <div className={cn('space-y-2', className)}>
      <div
        role='img'
        aria-label={ariaLabel}
        className='flex h-2.5 w-full overflow-hidden rounded-sm bg-studio-line/60 gap-0.5'
      >
        {safeUsed > 0 && (
          <div
            className='h-full bg-[var(--studio-accent,#F97316)] transition-[width] duration-200 motion-reduce:transition-none'
            style={{ width: pct(safeUsed) }}
          />
        )}
        {safeAllocatedUnused > 0 && (
          <div
            className='h-full bg-studio-ink-subtle/50 transition-[width] duration-200 motion-reduce:transition-none'
            style={{ width: pct(safeAllocatedUnused) }}
          />
        )}
      </div>

      <div className='flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-studio-ink-muted tabular-nums'>
        <span className='inline-flex items-center gap-1.5'>
          <span
            aria-hidden='true'
            className='size-2 rounded-xs bg-[var(--studio-accent,#F97316)]'
          />
          <span className='text-studio-ink-subtle'>{usedLabel}:</span>
          <span className='font-medium'>{formatValue(safeUsed)}</span>
        </span>
        <span className='inline-flex items-center gap-1.5'>
          <span aria-hidden='true' className='size-2 rounded-xs bg-studio-ink-subtle/50' />
          <span className='text-studio-ink-subtle'>{allocatedLabel}:</span>
          <span className='font-medium'>{formatValue(safeAllocatedUnused)}</span>
        </span>
        <span className='inline-flex items-center gap-1.5'>
          <span aria-hidden='true' className='size-2 rounded-xs bg-studio-line/60' />
          <span className='text-studio-ink-subtle'>{freeLabel}:</span>
          <span className='font-medium'>{formatValue(safeFree)}</span>
        </span>
      </div>
    </div>
  );
};
