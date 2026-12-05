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
  /** `sm` fits narrow panels and inspectors: tighter padding, small icon, plain-sans title. */
  size?: 'md' | 'sm';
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
    size = 'md',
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
        'flex flex-col items-center rounded-xl border border-dashed border-studio-line bg-studio-paper-pure text-center',
        size === 'sm' ? 'px-4 py-6' : 'px-6 py-10',
        className,
      )}
      {...props}
    >
      {illustration && <div className='mb-4'>{illustration}</div>}
      {!illustration && icon && (
        <div
          className={cn(
            'grid place-items-center rounded-xl bg-studio-accent-soft text-orange-700',
            size === 'sm' ? 'mb-2 size-8 [&_svg]:size-4' : 'mb-4 size-11 [&_svg]:size-5',
          )}
        >
          {icon}
        </div>
      )}
      <h3
        className={
          size === 'sm'
            ? 'text-sm font-semibold text-studio-ink-muted'
            : 'font-serif text-lg font-bold text-studio-ink'
        }
      >
        {title}
      </h3>
      {description && (
        <p
          className={cn(
            'mt-1 max-w-md text-studio-ink-muted',
            size === 'sm' ? 'text-xs' : 'text-sm',
          )}
        >
          {description}
        </p>
      )}
      {resolvedAction && <div className={size === 'sm' ? 'mt-2' : 'mt-4'}>{resolvedAction}</div>}
    </div>
  );
});
