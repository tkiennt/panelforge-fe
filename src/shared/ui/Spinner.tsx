import React, { forwardRef } from 'react';
import { LoaderCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

export type SpinnerSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type SpinnerTone = 'current' | 'brand' | 'ai' | 'muted';

const sizeClasses: Record<SpinnerSize, string> = {
  xs: 'size-3',
  sm: 'size-4',
  md: 'size-5',
  lg: 'size-6',
  xl: 'size-8',
};

const toneClasses: Record<SpinnerTone, string> = {
  current: 'text-current',
  brand: 'text-studio-accent',
  ai: 'text-violet-600 dark:text-violet-400',
  muted: 'text-studio-ink-subtle',
};

export interface SpinnerProps extends Omit<React.HTMLAttributes<HTMLSpanElement>, 'children'> {
  size?: SpinnerSize;
  tone?: SpinnerTone;
  /**
   * Nhãn cho trình đọc màn hình (đã dịch). Có nhãn thì spinner là `role="status"`;
   * không có thì chỉ trang trí (`aria-hidden`), dùng khi chữ bên cạnh đã nói đang tải.
   */
  label?: string;
}

/** Vòng tải dùng chung; không quay khi người dùng bật giảm chuyển động. Trong nút dùng `Button loading`. */
export const Spinner = forwardRef<HTMLSpanElement, SpinnerProps>(function Spinner(
  { size = 'sm', tone = 'current', label, className, ...props },
  ref,
) {
  return (
    <span
      ref={ref}
      role={label ? 'status' : undefined}
      aria-hidden={label ? undefined : true}
      className={cn('inline-flex shrink-0 items-center justify-center', className)}
      {...props}
    >
      <LoaderCircle
        aria-hidden='true'
        className={cn(
          'animate-spin motion-reduce:animate-none',
          sizeClasses[size],
          toneClasses[tone],
        )}
      />
      {label && <span className='sr-only'>{label}</span>}
    </span>
  );
});
