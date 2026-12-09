import React from 'react';
import { cn } from '@/lib/utils';

export interface OverviewLayoutProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Page heading row (usually `PageHeader`). */
  header?: React.ReactNode;
  /** Full-width "your turn" zone directly under the header. */
  turn?: React.ReactNode;
  /** Main column (2/3 on wide containers). */
  main?: React.ReactNode;
  /** Side column (1/3 on wide containers); stacks under `main` when narrow. */
  aside?: React.ReactNode;
  /** Full-width quiet zone at the bottom (progress, read-only lists). */
  reference?: React.ReactNode;
}

/**
 * Lưới chuẩn của màn tổng quan (plan 20 VHC §2.7): header → turn → main | aside → reference.
 * Chia cột theo bề rộng khung chứa (container query), không theo viewport, vì sidebar co giãn.
 */
export function OverviewLayout({
  header,
  turn,
  main,
  aside,
  reference,
  className,
  children,
  ...props
}: OverviewLayoutProps) {
  return (
    <div
      className={cn('@container flex flex-col gap-6 px-4 py-6 md:px-8 xl:px-10', className)}
      {...props}
    >
      {header}
      {turn}
      {(main || aside) && (
        <div className={cn('grid grid-cols-1 gap-6', aside && '@5xl:grid-cols-3')}>
          {main && (
            <div className={cn('flex min-w-0 flex-col gap-6', aside && '@5xl:col-span-2')}>
              {main}
            </div>
          )}
          {aside && <div className='flex min-w-0 flex-col gap-6'>{aside}</div>}
        </div>
      )}
      {reference}
      {children}
    </div>
  );
}
