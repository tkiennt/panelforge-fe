import React from 'react';
import { cn } from '@/lib/utils';

export type SummaryBandTone = 'default' | 'warning' | 'danger' | 'info' | 'success' | 'brand';

export interface SummaryBandItem {
  id?: string;
  label: React.ReactNode;
  value: React.ReactNode;
  icon?: React.ReactNode;
  /** Dòng nhỏ dưới số (vd "3 quá hạn"). */
  hint?: React.ReactNode;
  tone?: SummaryBandTone;
  /** Số bằng 0: làm mờ ô để mắt bỏ qua. */
  muted?: boolean;
  /**
   * Thanh tỉ lệ dưới số, màu theo `tone` (vd việc trễ trên tổng việc đang mở).
   * `label` mô tả tỉ lệ cho trình đọc màn hình.
   */
  meter?: { value: number; max: number; label: string };
  /** Hình nhỏ tuỳ ý dưới số (vd `MiniBars`, `PhaseBar`), chiếm hết bề ngang ô. */
  visual?: React.ReactNode;
  /** Ô mở màn khác (bảng việc, lịch…). Khác `onSelect` của dải: không phải nút lọc tại chỗ. */
  onActivate?: () => void;
  testId?: string;
}

export interface SummaryBandProps extends Omit<
  React.HTMLAttributes<HTMLElement>,
  'onSelect' | 'title'
> {
  items: SummaryBandItem[];
  /** Có `onSelect` thì mỗi ô là nút lọc, ô đang chọn nổi nền. */
  selected?: string;
  onSelect?: (id: string) => void;
  'aria-label'?: string;
  /**
   * `ink` (mặc định): một khối nền mực ấm, ô chia bằng vạch.
   * `tinted`: mỗi ô là một thẻ nền nhạt theo màu ngữ nghĩa của `tone` (rose lỗi, amber chờ, xanh lam
   * đang làm, ngọc xong, cam thương hiệu), dùng khi màn đã có khối mực khác hoặc cần phân biệt từng số.
   */
  variant?: 'ink' | 'tinted';
  layout?: 'default' | 'anchor';
  /** Tiêu đề tuỳ chọn đặt phía trên dải tóm tắt (dùng cho Admin anchor strip). */
  title?: React.ReactNode;
  /** Số cột tối đa trên desktop, mặc định tự tính theo số ô. */
  columns?: 2 | 3 | 4 | 5;
}

const METER_FILL: Record<SummaryBandTone, string> = {
  default: 'bg-stone-400 dark:bg-stone-500',
  warning: 'bg-amber-500 dark:bg-amber-400',
  danger: 'bg-rose-500 dark:bg-rose-400',
  info: 'bg-blue-500 dark:bg-blue-400',
  success: 'bg-emerald-500 dark:bg-emerald-400',
  brand: 'bg-orange-500 dark:bg-orange-400',
};

const TINT_ICON: Record<SummaryBandTone, string> = {
  default: 'bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300',
  warning: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  danger: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300',
  info: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  success: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  brand: 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300',
};

const COLS: Record<number, string> = {
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-3',
  4: 'sm:grid-cols-2 lg:grid-cols-4',
  5: 'sm:grid-cols-3 lg:grid-cols-5',
};

/**
 * Hàng 2–5 số lớn, không khung không nền: các ô tách nhau bằng vạch dọc, tông chỉ đổi màu ô icon.
 * Dùng chung với dải neo của Admin; các ô nên cộng lại thành một tổng có nghĩa.
 */
export const SummaryBand: React.FC<SummaryBandProps> = ({
  items,
  selected,
  onSelect,
  variant = 'ink',
  layout = 'default',
  title,
  columns,
  className,
  'aria-label': ariaLabel,
  ...props
}) => {
  const interactive = Boolean(onSelect);
  const anchor = layout === 'anchor';
  const mutedText = 'text-studio-ink-muted dark:text-stone-400';
  const colCount = columns ?? items.length;
  return (
    <section aria-label={ariaLabel} data-variant={variant} className={className} {...props}>
      {title && (
        <div className='mb-3 border-b border-studio-line pb-2'>
          <h2 className='text-sm font-semibold text-studio-ink'>{title}</h2>
        </div>
      )}
      <div
        className={cn(
          'grid grid-cols-2 gap-x-4 gap-y-3',
          anchor
            ? cn('grid-cols-1 sm:grid-cols-2', colCount === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4')
            : (COLS[colCount] ?? 'sm:grid-cols-4'),
        )}
      >
        {items.map((item, idx) => {
          const itemId = item.id ?? String(idx);
          const isSelected = interactive && selected === itemId;
          const body = (
            <>
              {item.icon && (
                <span
                  className={cn(
                    'inline-flex size-9 shrink-0 items-center justify-center rounded-xl [&_svg]:size-4',
                    anchor && 'size-10 [&_svg]:size-5',
                    TINT_ICON[
                      anchor && item.tone !== 'danger' && item.tone !== 'warning'
                        ? 'default'
                        : item.muted
                          ? 'default'
                          : (item.tone ?? 'default')
                    ],
                  )}
                  aria-hidden='true'
                >
                  {item.icon}
                </span>
              )}
              <span className='min-w-0 flex-1 text-left'>
                <span className={cn('block text-xs', mutedText)}>{item.label}</span>
                <span
                  className={cn(
                    'mt-0.5 block text-2xl font-bold tabular-nums leading-tight',
                    anchor && 'mt-1 leading-normal',
                    item.muted
                      ? 'text-studio-ink-subtle dark:text-stone-400'
                      : 'text-studio-ink dark:text-stone-50',
                  )}
                >
                  {item.value}
                </span>
                {item.hint && (
                  <span className={cn('mt-0.5 block text-xs', mutedText, anchor && 'mt-1')}>
                    {item.hint}
                  </span>
                )}
                {item.meter && (
                  <span
                    role='meter'
                    aria-label={item.meter.label}
                    aria-valuemin={0}
                    aria-valuemax={item.meter.max}
                    aria-valuenow={item.meter.value}
                    className='mt-2 block h-1.5 w-full overflow-hidden rounded-full bg-studio-hover dark:bg-stone-800'
                  >
                    <span
                      className={cn(
                        'block h-full rounded-full',
                        METER_FILL[item.tone ?? 'default'],
                      )}
                      style={{
                        width: `${
                          item.meter.max > 0
                            ? Math.min(100, (item.meter.value / item.meter.max) * 100)
                            : 0
                        }%`,
                      }}
                    />
                  </span>
                )}
                {item.visual && <span className='mt-2 block w-full'>{item.visual}</span>}
              </span>
            </>
          );
          const cellClass = cn(
            'flex items-start gap-3 border-l border-studio-line py-1 pl-4 max-sm:gap-2 max-sm:pl-3',
            anchor && 'gap-3.5',
          );
          if (!interactive && item.onActivate) {
            return (
              <button
                key={itemId}
                type='button'
                onClick={item.onActivate}
                data-testid={item.testId}
                className={cn(
                  cellClass,
                  'cursor-pointer transition-colors hover:bg-studio-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--studio-focus-ring)]',
                )}
              >
                {body}
              </button>
            );
          }
          return interactive ? (
            <button
              key={itemId}
              type='button'
              aria-pressed={isSelected}
              onClick={() => onSelect?.(itemId)}
              data-testid={item.testId}
              className={cn(
                cellClass,
                'cursor-pointer transition-colors hover:bg-studio-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--studio-focus-ring)]',
                isSelected && 'border-l-2 border-studio-accent-dark bg-studio-accent-soft',
              )}
            >
              {body}
            </button>
          ) : (
            <div key={itemId} className={cellClass} data-testid={item.testId}>
              {body}
            </div>
          );
        })}
      </div>
    </section>
  );
};
