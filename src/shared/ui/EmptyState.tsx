import React, { forwardRef } from 'react';
import { cn } from '@/lib/utils';
import { Button } from './Button';

export interface EmptyStateProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  /** Cách gọn thay cho `action`: nút chính với nhãn này, bấm gọi `onAction`. Bỏ qua khi có `action`. */
  actionLabel?: React.ReactNode;
  onAction?: () => void;
  actionIcon?: React.ReactNode;
  /** Hình minh hoạ lớn thay cho ô icon (ví dụ trạng thái trống lần đầu của dashboard). */
  illustration?: React.ReactNode;
}

export const EmptyState = forwardRef<HTMLDivElement, EmptyStateProps>(function EmptyState(
  {
    icon,
    title,
    description,
    action,
    actionLabel,
    onAction,
    actionIcon,
    illustration,
    className,
    ...props
  },
  ref,
) {
  const resolvedAction =
    action ??
    (actionLabel ? (
      <Button variant='primary' leadingIcon={actionIcon} onClick={onAction}>
        {actionLabel}
      </Button>
    ) : undefined);
  return (
    <div
      ref={ref}
      className={cn(
        'flex flex-col items-center rounded-xl border border-dashed border-studio-line bg-studio-paper-pure px-6 py-10 text-center',
        className,
      )}
      {...props}
    >
      {illustration && <div className='mb-4'>{illustration}</div>}
      {!illustration && icon && (
        <div className='mb-4 grid size-11 place-items-center rounded-xl bg-studio-accent-soft text-orange-700 [&_svg]:size-5'>
          {icon}
        </div>
      )}
      <h3 className='font-serif text-lg font-bold text-studio-ink'>{title}</h3>
      {description && <p className='mt-1 max-w-md text-sm text-studio-ink-muted'>{description}</p>}
      {resolvedAction && <div className='mt-4'>{resolvedAction}</div>}
    </div>
  );
});
