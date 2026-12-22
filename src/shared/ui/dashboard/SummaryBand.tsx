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

const ICON_TONE: Record<SummaryBandTone, string> = {
  default: 'bg-orange-400/15 text-orange-300 v3:bg-studio-hover v3:text-studio-ink-muted',
  warning: 'bg-amber-400/20 text-amber-300 v3:bg-studio-warning-soft v3:text-studio-warning',
  danger: 'bg-red-500/20 text-red-300 v3:bg-studio-danger-soft v3:text-studio-danger',
  info: 'bg-blue-400/20 text-blue-300 v3:bg-studio-info/10 v3:text-studio-info',
  success: 'bg-emerald-400/20 text-emerald-300 v3:bg-studio-mint-soft v3:text-studio-success',
  brand: 'bg-orange-400/15 text-orange-300 v3:bg-studio-accent-soft v3:text-studio-accent-text',
};

const TINT_CELL: Record<SummaryBandTone, string> = {
  default:
    'border-studio-line-soft bg-studio-paper-pure hover:border-studio-line-strong dark:bg-stone-900 v3:border-studio-line v3:bg-studio-paper-pure',
  warning:
    'border-amber-200/80 bg-amber-50 hover:border-amber-300 dark:border-amber-900/50 dark:bg-amber-950/30 v3:border-studio-warning-line v3:bg-studio-warning-soft',
  danger:
    'border-rose-200/80 bg-rose-50 hover:border-rose-300 dark:border-rose-900/50 dark:bg-rose-950/30 v3:border-studio-danger/30 v3:bg-studio-danger-soft',
  info: 'border-blue-200/80 bg-blue-50 hover:border-blue-300 dark:border-blue-900/50 dark:bg-blue-950/30 v3:border-studio-info/30 v3:bg-studio-info/10',
  success:
    'border-emerald-200/80 bg-emerald-50 hover:border-emerald-300 dark:border-emerald-900/50 dark:bg-emerald-950/30 v3:border-studio-success/30 v3:bg-studio-mint-soft',
  brand:
    'border-orange-200/80 bg-orange-50 hover:border-orange-300 dark:border-orange-900/50 dark:bg-orange-950/30 v3:border-studio-accent-border v3:bg-studio-accent-soft',
};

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
 * Plan 27 §4: dải tóm tắt nền mực ấm, 2–5 số lớn trong một khối (thay hàng KpiCard rời).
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
  const tinted = variant === 'tinted';
  const anchor = !tinted && layout === 'anchor';
  const mutedText = tinted
    ? 'text-studio-ink-muted dark:text-stone-400'
    : 'text-[var(--studio-surface-ink-muted)]';
  const colCount = columns ?? items.length;
  return (
    <section
      aria-label={ariaLabel}
      data-variant={variant}
      className={cn(
        !tinted &&
          'overflow-hidden rounded-2xl bg-[var(--studio-surface-ink)] text-[var(--studio-surface-ink-text)] shadow-[0_2px_8px_rgba(0,0,0,0.08)] v3:border v3:border-studio-line-card v3:shadow-none v3:[--studio-surface-ink-line:var(--studio-line)] v3:[--studio-surface-ink-muted:var(--studio-ink-muted)] v3:[--studio-surface-ink-selected:var(--studio-accent-soft)] v3:[--studio-surface-ink-text:var(--studio-ink)] v3:[--studio-surface-ink:var(--studio-paper-pure)]',
        anchor && 'shadow-soft-sm',
        className,
      )}
      {...props}
    >
      {title && !tinted && (
        <div className='px-6 pt-5 pb-1'>
          <h2
            className={cn(
              'text-sm font-semibold text-[#f5ebe0] v3:text-studio-ink',
              anchor && 'pf-admin-summary-title',
            )}
          >
            {title}
          </h2>
        </div>
      )}
      <div
        className={cn(
          'grid grid-cols-2',
          tinted ? 'gap-3' : 'divide-[var(--studio-surface-ink-line)] max-sm:gap-px sm:divide-x',
          anchor
            ? cn(
                'grid-cols-1 divide-y max-sm:gap-0 sm:grid-cols-2 sm:divide-y-0',
                colCount === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4',
              )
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
                    (tinted ? TINT_ICON : ICON_TONE)[
                      anchor && item.tone !== 'danger' && item.tone !== 'warning'
                        ? 'default'
                        : tinted && item.muted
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
                    anchor && 'mt-1 leading-normal pf-admin-summary-value',
                    tinted &&
                      (item.muted
                        ? 'text-studio-ink-subtle dark:text-stone-400'
                        : 'text-studio-ink dark:text-stone-50'),
                  )}
                >
                  {item.value}
                </span>
                {item.hint && (
                  <span
                    className={cn(
                      'mt-0.5 block text-xs',
                      mutedText,
                      anchor && 'mt-1 pf-admin-summary-hint',
                    )}
                  >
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
                    className={cn(
                      'mt-2 block h-1.5 w-full overflow-hidden rounded-full',
                      tinted ? 'bg-white/80 dark:bg-stone-800' : 'bg-white/10 v3:bg-studio-track',
                    )}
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
            'flex items-start gap-3 px-5 py-4',
            anchor && 'gap-3.5 px-6 py-5',
            tinted && [
              'rounded-xl border transition-colors max-sm:gap-2 max-sm:px-3 max-sm:py-3',
              TINT_CELL[item.muted ? 'default' : (item.tone ?? 'default')],
            ],
            item.muted && !isSelected && !tinted && 'opacity-60',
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
                  'transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2',
                  tinted
                    ? 'focus-visible:outline-[var(--studio-focus-ring)]'
                    : 'hover:bg-white/5 v3:hover:bg-studio-hover focus-visible:outline-orange-300',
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
                'relative transition-colors hover:bg-white/5 v3:hover:bg-studio-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-orange-300',
                isSelected &&
                  'bg-[var(--studio-surface-ink-selected)] after:absolute after:inset-x-5 after:bottom-0 after:h-0.5 after:bg-orange-400',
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
