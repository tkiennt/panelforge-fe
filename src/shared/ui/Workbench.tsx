import React from 'react';
import { cn } from '@/lib/utils';

export interface WorkbenchProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'children'> {
  /** Thanh công cụ ngang trên ba cột: tên chương, trạng thái, chế độ xem, hành động. */
  toolbar?: React.ReactNode;
  /** Cột trái 272px: cây trang và khung, danh sách trang. */
  left?: React.ReactNode;
  leftLabel?: string;
  leftFooter?: React.ReactNode;
  /** Cột phải 320px: Bible, góp ý, thuộc tính. */
  right?: React.ReactNode;
  rightLabel?: string;
  children: React.ReactNode;
}

/** Khung ba cột chung của bàn viết, bàn đọc duyệt và bàn sản xuất. Mỗi cột tự cuộn. */
export function Workbench({
  toolbar,
  left,
  leftLabel,
  leftFooter,
  right,
  rightLabel,
  className,
  children,
  ...props
}: WorkbenchProps) {
  return (
    <div className={cn('flex h-full min-h-0 w-full flex-col', className)} {...props}>
      {toolbar && (
        <div className='flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-studio-line bg-studio-raised px-6 py-3'>
          {toolbar}
        </div>
      )}
      <div className='flex min-h-0 flex-1'>
        {left && (
          <aside
            aria-label={leftLabel}
            className='flex w-68 shrink-0 flex-col border-r border-studio-line bg-studio-raised'
          >
            <div className='min-h-0 flex-1 overflow-y-auto p-3'>{left}</div>
            {leftFooter && (
              <div className='shrink-0 border-t border-studio-line p-3'>{leftFooter}</div>
            )}
          </aside>
        )}
        <div className='min-w-0 flex-1 overflow-y-auto bg-studio-canvas'>{children}</div>
        {right && (
          <aside
            aria-label={rightLabel}
            className='flex w-80 shrink-0 flex-col overflow-y-auto border-l border-studio-line bg-studio-raised'
          >
            {right}
          </aside>
        )}
      </div>
    </div>
  );
}
