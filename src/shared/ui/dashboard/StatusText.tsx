import React from 'react';
import { cn } from '@/lib/utils';

export type StatusTextTone = 'todo' | 'waiting' | 'done' | 'rework';

const DOT: Record<StatusTextTone, string> = {
  todo: 'bg-studio-accent',
  waiting: 'bg-studio-line-control',
  done: 'bg-studio-ink',
  rework: 'bg-studio-danger',
};

/** Trạng thái bằng chữ kèm chấm vuông: cam là cần xử lý, xám đang chờ, đen đã xong, đỏ phải sửa lại. */
export function StatusText({
  tone,
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone: StatusTextTone }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-xs font-medium text-studio-ink-muted',
        className,
      )}
      {...props}
    >
      <span aria-hidden='true' className={cn('size-2 shrink-0', DOT[tone])} />
      {children}
    </span>
  );
}
