import React, { forwardRef } from 'react';
import { cn } from '@/lib/utils';

export interface KpiRowProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
}

export const KpiRow = forwardRef<HTMLDivElement, KpiRowProps>(function KpiRow(
  { children, className, ...props },
  ref,
) {
  const validChildren = React.Children.toArray(children).filter(Boolean);
  const count = validChildren.length;

  let colsClass = 'grid-cols-4 max-md:grid-cols-2';
  if (count === 1) {
    colsClass = 'grid-cols-1';
  } else if (count === 2) {
    colsClass = 'grid-cols-2';
  } else if (count === 3) {
    colsClass = 'grid-cols-3 max-md:grid-cols-2';
  }

  return (
    <div
      ref={ref}
      data-testid='kpi-row'
      className={cn('grid gap-3.5', colsClass, className)}
      {...props}
    >
      {validChildren}
    </div>
  );
});
