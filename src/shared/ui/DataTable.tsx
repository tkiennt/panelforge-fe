import React, { forwardRef } from 'react';
import { cn } from '@/lib/utils';

export type DataTableDensity = 'compact' | 'default';

const densityClasses: Record<DataTableDensity, string> = {
  compact: 'text-xs [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2',
  default: 'text-sm [&_td]:px-4 [&_td]:py-3 [&_th]:px-4 [&_th]:py-3',
};

export interface DataTableProps extends React.TableHTMLAttributes<HTMLTableElement> {
  density?: DataTableDensity;
  /** Chiều rộng tối thiểu (px) trước khi bảng cuộn ngang trong khung. */
  minWidth?: number;
  wrapperClassName?: string;
}

/**
 * Bảng dữ liệu dùng chung: chỉ là `<table>` thường có sẵn kiểu chữ, viền, hover theo token studio.
 * Dùng `<thead>/<tbody>/<tr>/<th>/<td>` bình thường bên trong; không có sắp xếp hay phân trang.
 */
export const DataTable = forwardRef<HTMLTableElement, DataTableProps>(function DataTable(
  { density = 'default', minWidth, wrapperClassName, className, style, children, ...props },
  ref,
) {
  return (
    <div className={cn('overflow-x-auto', wrapperClassName)}>
      <table
        ref={ref}
        className={cn(
          'w-full border-collapse text-left text-studio-ink',
          '[&_thead]:border-b [&_thead]:border-studio-line-soft [&_thead]:bg-studio-paper-warm',
          '[&_th]:whitespace-nowrap [&_th]:text-xs [&_th]:font-semibold [&_th]:text-studio-ink-subtle',
          '[&_tbody]:divide-y [&_tbody]:divide-studio-line-soft [&_td]:align-top',
          '[&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-studio-hover',
          densityClasses[density],
          className,
        )}
        style={minWidth ? { minWidth, ...style } : style}
        {...props}
      >
        {children}
      </table>
    </div>
  );
});
