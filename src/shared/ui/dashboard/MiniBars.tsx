import React, { forwardRef } from 'react';
import { cn } from '@/lib/utils';
import { toneTokens, type DashboardTone } from './statusTokens';

export interface MiniBarsDatum {
  value: number;
  /** Hiện khi rê chuột, ví dụ "Ch.12: 1.204 lượt". */
  title: string;
}

export interface MiniBarsProps extends React.HTMLAttributes<HTMLDivElement> {
  data: MiniBarsDatum[];
  /** Mô tả cả dãy cho trình đọc màn hình. */
  label: string;
  tone?: DashboardTone;
  /** Tô đậm cột cuối (giá trị mới nhất). */
  highlightLast?: boolean;
  height?: number;
}

/** Dãy cột nhỏ không trục, đặt cạnh số KPI để thấy xu hướng. */
export const MiniBars = forwardRef<HTMLDivElement, MiniBarsProps>(function MiniBars(
  { data, label, tone = 'brand', highlightLast = true, height = 32, className, ...props },
  ref,
) {
  const max = Math.max(0, ...data.map((d) => d.value));
  const fill = toneTokens[tone].dot;

  return (
    <div
      ref={ref}
      role='img'
      aria-label={label}
      className={cn('flex shrink-0 items-end gap-[3px]', className)}
      style={{ height }}
      {...props}
    >
      {data.map((d, i) => {
        const isLast = i === data.length - 1;
        const pct = max > 0 ? Math.max(8, (d.value / max) * 100) : 8;
        return (
          <span
            key={i}
            title={d.title}
            className={cn('w-1.5 rounded-sm', fill, highlightLast && !isLast && 'opacity-40')}
            style={{ height: `${pct}%` }}
          />
        );
      })}
    </div>
  );
});
