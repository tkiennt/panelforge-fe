import React, { forwardRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { Card, type CardProps } from '@/shared/ui/Surface';
import { SkeletonBone } from './Skeleton';

export interface PanelProps extends Omit<CardProps, 'title'> {
  title?: React.ReactNode;
  note?: React.ReactNode;
  actions?: React.ReactNode;
  headerClassName?: string;
  /** Lucian #439: thân panel thành các hàng khung xương; khi hết loading, nội dung hiện dần. */
  loading?: boolean;
  /** Số hàng khung xương khi `loading`. */
  skeletonRows?: number;
}

export const Panel = forwardRef<HTMLDivElement, PanelProps>(function Panel(
  {
    title,
    note,
    actions,
    headerClassName,
    loading = false,
    skeletonRows = 3,
    className,
    children,
    ...props
  },
  ref,
) {
  const hasHeader = Boolean(title || note || actions);
  const [hadSkeleton, setHadSkeleton] = useState(loading);
  if (loading && !hadSkeleton) setHadSkeleton(true);

  let body = children;
  if (loading) {
    body = (
      <div aria-hidden='true' className='flex flex-col gap-2.5' data-testid='panel-skeleton'>
        {Array.from({ length: skeletonRows }, (_, i) => (
          <SkeletonBone key={i} className={cn('h-4', i % 3 === 2 ? 'w-3/5' : 'w-full')} />
        ))}
      </div>
    );
  } else if (hadSkeleton) {
    body = <div className='u439-in min-w-0'>{children}</div>;
  }

  return (
    <Card
      ref={ref}
      className={cn('p-4 min-w-0', className)}
      aria-busy={loading || undefined}
      {...props}
    >
      {hasHeader && (
        <div className={cn('flex items-center justify-between gap-2 mb-3', headerClassName)}>
          {/* Wraps instead of truncating, so a narrow panel moves its note below a full title. */}
          <div className='flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0'>
            {title && (
              <h3 className='text-sm font-bold text-stone-900 dark:text-stone-100'>{title}</h3>
            )}
            {note && (
              <span className='text-xs font-normal text-stone-500 dark:text-stone-400 truncate'>
                {note}
              </span>
            )}
          </div>
          {actions && <div className='flex items-center gap-2 shrink-0'>{actions}</div>}
        </div>
      )}
      {body}
    </Card>
  );
});
