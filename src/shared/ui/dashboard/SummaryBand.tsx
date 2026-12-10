import React from 'react';
import { cn } from '@/lib/utils';

export type SummaryBandTone = 'default' | 'warning' | 'danger';

export interface SummaryBandItem {
  id: string;
  label: React.ReactNode;
  value: React.ReactNode;
  icon?: React.ReactNode;
  /** Dòng nhỏ dưới số (vd "3 quá hạn"). */
  hint?: React.ReactNode;
  tone?: SummaryBandTone;
  /** Số bằng 0: làm mờ ô để mắt bỏ qua. */
  muted?: boolean;
  /** Ô mở màn khác (bảng việc, lịch…). Khác `onSelect` của dải: không phải nút lọc tại chỗ. */
  onActivate?: () => void;
  testId?: string;
}

export interface SummaryBandProps extends Omit<React.HTMLAttributes<HTMLElement>, 'onSelect'> {
  items: SummaryBandItem[];
  /** Có `onSelect` thì mỗi ô là nút lọc, ô đang chọn nổi nền. */
  selected?: string;
  onSelect?: (id: string) => void;
  'aria-label': string;
}

const ICON_TONE: Record<SummaryBandTone, string> = {
  default: 'bg-orange-400/15 text-orange-300',
  warning: 'bg-amber-400/20 text-amber-300',
  danger: 'bg-red-500/20 text-red-300',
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
  className,
  'aria-label': ariaLabel,
  ...props
}) => {
  const interactive = Boolean(onSelect);
  return (
    <section
      aria-label={ariaLabel}
      className={cn(
        'overflow-hidden rounded-2xl bg-[var(--studio-surface-ink)] text-[var(--studio-surface-ink-text)] shadow-[0_2px_8px_rgba(0,0,0,0.08)]',
        className,
      )}
      {...props}
    >
      <div
        className={cn(
          'grid grid-cols-2 divide-[var(--studio-surface-ink-line)] max-sm:gap-px sm:divide-x',
          COLS[items.length] ?? 'sm:grid-cols-4',
        )}
      >
        {items.map((item) => {
          const isSelected = interactive && selected === item.id;
          const body = (
            <>
              {item.icon && (
                <span
                  className={cn(
                    'inline-flex size-9 shrink-0 items-center justify-center rounded-xl [&_svg]:size-4',
                    ICON_TONE[item.tone ?? 'default'],
                  )}
                  aria-hidden='true'
                >
                  {item.icon}
                </span>
              )}
              <span className='min-w-0 text-left'>
                <span className='block text-xs text-[var(--studio-surface-ink-muted)]'>
                  {item.label}
                </span>
                <span className='mt-0.5 block text-2xl font-bold tabular-nums leading-tight'>
                  {item.value}
                </span>
                {item.hint && (
                  <span className='mt-0.5 block text-xs text-[var(--studio-surface-ink-muted)]'>
                    {item.hint}
                  </span>
                )}
              </span>
            </>
          );
          const cellClass = cn(
            'flex items-start gap-3 px-5 py-4',
            item.muted && !isSelected && 'opacity-60',
          );
          if (!interactive && item.onActivate) {
            return (
              <button
                key={item.id}
                type='button'
                onClick={item.onActivate}
                data-testid={item.testId}
                className={cn(
                  cellClass,
                  'transition-colors hover:bg-white/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-orange-300',
                )}
              >
                {body}
              </button>
            );
          }
          return interactive ? (
            <button
              key={item.id}
              type='button'
              aria-pressed={isSelected}
              onClick={() => onSelect?.(item.id)}
              data-testid={item.testId}
              className={cn(
                cellClass,
                'relative transition-colors hover:bg-white/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-orange-300',
                isSelected &&
                  'bg-[var(--studio-surface-ink-selected)] after:absolute after:inset-x-5 after:bottom-0 after:h-0.5 after:bg-orange-400',
              )}
            >
              {body}
            </button>
          ) : (
            <div key={item.id} className={cellClass} data-testid={item.testId}>
              {body}
            </div>
          );
        })}
      </div>
    </section>
  );
};
