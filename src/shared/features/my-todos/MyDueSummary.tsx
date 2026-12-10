import React from 'react';
import { CalendarClock } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Panel } from '@/shared/ui';
import type { MyTodo, MyTodoDueGroup } from '@/shared/lib/myTodos';

export const MY_DUE_GROUPS: readonly MyTodoDueGroup[] = ['overdue', 'today', 'week', 'later', 'none'];

export interface MyDueSummaryProps {
  todos: readonly MyTodo[];
  selected: MyTodoDueGroup | null;
  onChange: (group: MyTodoDueGroup | null) => void;
}

/** Số việc theo mốc hạn; bấm một mốc để lọc danh sách, bấm lại để bỏ lọc. */
export const MyDueSummary: React.FC<MyDueSummaryProps> = ({ todos, selected, onChange }) => {
  const { t } = useTranslation();
  const counts = new Map<MyTodoDueGroup, number>();
  for (const todo of todos) counts.set(todo.dueGroup, (counts.get(todo.dueGroup) ?? 0) + 1);

  return (
    <Panel title={t('workspace.myWorkHub.dueTitle')} icon={CalendarClock} data-testid='my-due-summary'>
      <ul className='space-y-1'>
        {MY_DUE_GROUPS.map((group) => {
          const count = counts.get(group) ?? 0;
          const active = selected === group;
          return (
            <li key={group}>
              <button
                type='button'
                aria-pressed={active}
                disabled={count === 0 && !active}
                onClick={() => onChange(active ? null : group)}
                className={cn(
                  'focus-ring flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-sm',
                  'cursor-pointer disabled:cursor-default disabled:opacity-50',
                  active ? 'bg-studio-accent-soft font-semibold text-studio-ink' : 'hover:bg-studio-hover',
                )}
                data-testid={`my-due-${group}`}
              >
                <span className={cn(group === 'overdue' && count > 0 && 'font-semibold text-rose-700')}>
                  {t(`workspace.myTodos.group.${group}`)}
                </span>
                <span className='tabular-nums font-semibold text-studio-ink'>{count}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
};
