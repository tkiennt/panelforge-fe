import React from 'react';
import { Hourglass, PenLine, Play, RotateCcw } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { SummaryBand } from '@/shared/ui/dashboard/SummaryBand';
import { MY_TODO_STATES, type MyTodoState } from '@/shared/lib/myTodos';

const ICONS: Record<MyTodoState, React.ReactNode> = {
  rework: <RotateCcw />,
  inProgress: <PenLine />,
  ready: <Play />,
  waiting: <Hourglass />,
};

/**
 * Dải mực 4 trạng thái (plan 27 §4): mỗi việc thuộc đúng một ô nên các ô cộng lại bằng tổng.
 * Bấm ô để lọc, bấm lại ô đang chọn để bỏ lọc.
 */
export const MyTodoStateBand: React.FC<{
  counts: Record<MyTodoState, number>;
  selected: MyTodoState | null;
  onChange: (state: MyTodoState | null) => void;
}> = ({ counts, selected, onChange }) => {
  const { t } = useTranslation();
  return (
    <SummaryBand
      aria-label={t('workspace.myTodos.filter.label')}
      data-testid='my-todo-states'
      selected={selected ?? undefined}
      onSelect={(id) => {
        const state = id as MyTodoState;
        onChange(state === selected ? null : state);
      }}
      items={MY_TODO_STATES.map((state) => ({
        id: state,
        label: t(`workspace.myTodos.state.${state}`),
        value: counts[state],
        icon: ICONS[state],
        tone: state === 'rework' && counts.rework > 0 ? 'danger' : 'default',
        muted: counts[state] === 0,
        testId: `my-todo-state-${state}`,
      }))}
    />
  );
};
