import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface StageGateMarkerProps {
  label: string;
  approved: number;
  waiting: number;
  total: number;
}

/** Vạch cổng duyệt giữa hai nhóm công đoạn: emerald khi đã duyệt hết, amber khi còn trang chờ duyệt. */
export const StageGateMarker: React.FC<StageGateMarkerProps> = ({
  label,
  approved,
  waiting,
  total,
}) => {
  const tone =
    total > 0 && approved >= total
      ? 'text-emerald-700 dark:text-emerald-300'
      : waiting > 0
        ? 'text-amber-700 dark:text-amber-300'
        : 'text-studio-ink-subtle dark:text-stone-400';
  return (
    <div
      className={cn('flex items-center gap-2 py-0.5 text-xs', tone)}
      data-testid='stage-gate-layout'
    >
      <ShieldCheck className='size-3.5 shrink-0' aria-hidden='true' />
      <span className='font-medium'>{label}</span>
      <span
        className='h-0 flex-1 border-t border-dashed border-current opacity-40'
        aria-hidden='true'
      />
      <span className='tabular-nums'>
        {approved}/{total}
      </span>
    </div>
  );
};
