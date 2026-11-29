import React, { forwardRef } from 'react';
import { cn } from '@/lib/utils';
import { Card, type CardProps } from '@/shared/ui/Surface';

export interface PanelProps extends Omit<CardProps, 'title'> {
  title?: React.ReactNode;
  note?: React.ReactNode;
  actions?: React.ReactNode;
  headerClassName?: string;
}

export const Panel = forwardRef<HTMLDivElement, PanelProps>(function Panel(
  { title, note, actions, headerClassName, className, children, ...props },
  ref,
) {
  const hasHeader = Boolean(title || note || actions);

  return (
    <Card ref={ref} className={cn('p-4 min-w-0', className)} {...props}>
      {hasHeader && (
        <div className={cn('flex items-center justify-between gap-2 mb-3', headerClassName)}>
          <div className='flex items-baseline gap-2 min-w-0'>
            {title && (
              <h3 className='text-sm font-bold text-stone-900 dark:text-stone-100 truncate'>
                {title}
              </h3>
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
      {children}
    </Card>
  );
});
