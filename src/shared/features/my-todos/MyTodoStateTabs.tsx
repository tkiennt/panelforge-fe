import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { MyTodoState } from '@/shared/lib/myTodos';
import { Pressable } from '@/shared/ui/Pressable';

const ORDER: readonly MyTodoState[] = ['inProgress', 'ready', 'waiting', 'rework'];

/** Lọc việc theo trạng thái ở Tổng quan. Mỗi việc thuộc đúng một trạng thái nên các số cộng lại bằng "Tất cả". */
export const MyTodoStateTabs: React.FC<{
  counts: Record<MyTodoState, number>;
  selected: MyTodoState | null;
  onChange: (state: MyTodoState | null) => void;
  /** `flat`: gạch chân mực đen, ẩn trạng thái 0 việc (trừ trạng thái đang chọn). */
  flat?: boolean;
}> = ({ counts, selected, onChange, flat = false }) => {
  const { t } = useTranslation();
  const total = ORDER.reduce((sum, state) => sum + counts[state], 0);
  const visibleStates = flat
    ? ORDER.filter((state) => counts[state] > 0 || selected === state)
    : ORDER;
  // Chỉ có một trạng thái thì bộ lọc không lọc được gì.
  if (flat && !selected && visibleStates.length <= 1) return null;
  const tab = (state: MyTodoState | null, label: string, count: number) => {
    const active = selected === state;
    if (flat) {
      return (
        <Pressable
          key={state ?? 'all'}
          type='button'
          aria-pressed={active}
          onClick={() => onChange(active ? null : state)}
          data-testid={`my-todo-state-${state ?? 'all'}`}
          className={cn(
            '-mb-px inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-0.5 text-sm transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--studio-focus-ring)]',
            active
              ? 'border-studio-ink font-bold text-studio-ink'
              : 'border-transparent font-medium text-studio-ink-muted hover:text-studio-ink',
          )}
        >
          <span>{label}</span>
          <span
            className={cn(
              'text-xs tabular-nums',
              state === 'rework' && count > 0 && !active
                ? 'font-semibold text-studio-danger'
                : active
                  ? 'text-studio-ink'
                  : 'text-studio-ink-muted',
            )}
          >
            {count}
          </span>
        </Pressable>
      );
    }
    return (
      <Pressable
        key={state ?? 'all'}
        type='button'
        aria-pressed={active}
        onClick={() => onChange(active ? null : state)}
        data-testid={`my-todo-state-${state ?? 'all'}`}
        className={cn(
          '-mb-px inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 border-b-[3px] px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--studio-focus-ring)]',
          active
            ? 'border-[var(--studio-action)] font-bold text-studio-accent-text'
            : 'border-transparent font-medium text-studio-ink hover:border-studio-line-strong',
        )}
      >
        {label}
        <span className={cn('tabular-nums', !active && 'text-studio-ink-muted')}>{count}</span>
      </Pressable>
    );
  };
  return (
    <div
      role='group'
      aria-label={t('workspace.myTodos.filter.label')}
      className={
        flat
          ? 'flex flex-wrap items-center gap-x-5 gap-y-0'
          : 'flex gap-2 overflow-x-auto border-b border-studio-line-strong pb-px sm:gap-5'
      }
    >
      {tab(null, t('workspace.myTodos.filter.all'), total)}
      {visibleStates.map((state) =>
        tab(
          state,
          t(`workspace.myTodos.${state === 'ready' ? 'filter.ready' : `state.${state}`}`),
          counts[state],
        ),
      )}
    </div>
  );
};
