import React, { forwardRef } from 'react';
import { cn } from '@/lib/utils';
import { Badge } from './Badge';
import type { SurfaceTone } from './Surface';

export type DataTableDensity = 'compact' | 'default';

const densityClasses: Record<DataTableDensity, string> = {
  compact: 'text-xs [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2',
  default: 'text-sm [&_td]:px-4 [&_td]:py-3 [&_th]:px-4 [&_th]:py-3',
};

/**
 * Đánh dấu hàng qua `data-emphasis` trên `<tr>`: `turn` = tới lượt người xem (nền cam nhạt, vạch cam
 * bên trái), `blocked` = đang kẹt/bị trả về (nền hồng, vạch hồng).
 */
export type DataTableRowEmphasis = 'turn' | 'blocked';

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
          '[&_thead]:border-b [&_thead]:border-head-line [&_thead]:bg-head-wash v3:[&_thead]:bg-studio-zone',
          '[&_th]:whitespace-nowrap [&_th]:text-xs [&_th]:font-semibold [&_th]:text-kraft-ink',
          '[&_tbody]:divide-y [&_tbody]:divide-studio-line-soft [&_td]:align-top',
          '[&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-studio-hover',
          '[&_tbody_tr[data-emphasis=turn]]:bg-studio-turn [&_tbody_tr[data-emphasis=turn]>:first-child]:shadow-[inset_3px_0_0_var(--studio-accent-dark)]',
          '[&_tbody_tr[data-emphasis=blocked]]:bg-rose-50 dark:[&_tbody_tr[data-emphasis=blocked]]:bg-rose-950/30 [&_tbody_tr[data-emphasis=blocked]>:first-child]:shadow-[inset_3px_0_0_var(--color-rose-500)]',
          '[&_tr[data-group]>*]:bg-studio-paper-warm [&_tr[data-group]>*]:!py-2 [&_tr[data-group]>*]:text-studio-ink',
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

export interface DataTableGroupRowProps extends React.HTMLAttributes<HTMLTableRowElement> {
  label: React.ReactNode;
  count?: number;
  tone?: SurfaceTone;
  /** Số cột của bảng, để hàng nhóm trải hết chiều ngang. */
  colSpan: number;
}

/** Hàng tiêu đề nhóm trong `DataTable` (vd Sẵn sàng, Chờ Bible, Cần Writer). */
export function DataTableGroupRow({
  label,
  count,
  tone = 'neutral',
  colSpan,
  ...props
}: DataTableGroupRowProps) {
  return (
    <tr data-group='' {...props}>
      <th scope='rowgroup' colSpan={colSpan}>
        <span className='inline-flex items-center gap-2'>
          {label}
          {count !== undefined && (
            <Badge tone={tone} size='sm' className='tabular-nums'>
              {count}
            </Badge>
          )}
        </span>
      </th>
    </tr>
  );
}
