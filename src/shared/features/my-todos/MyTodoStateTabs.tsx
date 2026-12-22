import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { MyTodoState } from '@/shared/lib/myTodos';

const ORDER: readonly MyTodoState[] = ['inProgress', 'ready', 'waiting', 'rework'];

/** Lọc việc theo trạng thái ở Tổng quan. Mỗi việc thuộc đúng một trạng thái nên các số cộng lại bằng "Tất cả". */
export const MyTodoStateTabs: React.FC<{
  counts: Record<MyTodoState, number>;
  selected: MyTodoState | null;
  onChange: (state: MyTodoState | null) => void;
}> = ({ counts, selected, onChange }) => {
  const { t } = useTranslation();
  const total = ORDER.reduce((sum, state) => sum + counts[state], 0);
  const tab = (state: MyTodoState | null, label: string, count: number) => {
    const active = selected === state;
    return (
      <button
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
      </button>
    );
  };
  return (
    <div
      role='group'
      aria-label={t('workspace.myTodos.filter.label')}
      className='flex gap-2 overflow-x-auto border-b border-studio-line-strong pb-px sm:gap-5'
    >
      {tab(null, t('workspace.myTodos.filter.all'), total)}
      {ORDER.map((state) =>
        tab(
          state,
          t(`workspace.myTodos.${state === 'ready' ? 'filter.ready' : `state.${state}`}`),
          counts[state],
        ),
      )}
    </div>
  );
};
