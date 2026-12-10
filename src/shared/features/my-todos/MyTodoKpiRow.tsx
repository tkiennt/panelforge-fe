import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { KpiCard, KpiRow } from '@/shared/ui';
import { countTodoKpis, MY_TODO_KPIS, type MyTodo, type MyTodoKpi } from '@/shared/lib/myTodos';
import { cn } from '@/lib/utils';

/** Màu nhận diện: quá hạn đỏ (nền đỏ khi có việc), có thể bắt đầu xanh lục, đang làm cam/vàng. */
const KPI_ACCENT: Record<MyTodoKpi, { base: string; active: string }> = {
  rework: { base: 'border-l-orange-500', active: 'bg-orange-50/60' },
  inProgress: { base: 'border-l-amber-400', active: 'bg-amber-50/60' },
  startable: { base: 'border-l-emerald-500', active: 'bg-emerald-50/60' },
  overdue: { base: 'border-l-rose-500', active: 'border-rose-300 bg-rose-50' },
};

export interface MyTodoKpiRowProps {
  todos: readonly MyTodo[];
  active: MyTodoKpi | null;
  /** Bấm ô đang chọn lần nữa để bỏ lọc (trả `null`). */
  onChange: (kpi: MyTodoKpi | null) => void;
  loading?: boolean;
}

/** CTR-03: 4 ô Cần sửa · Đang làm · Có thể bắt đầu · Quá hạn; bấm ô = lọc danh sách việc. */
export const MyTodoKpiRow: React.FC<MyTodoKpiRowProps> = ({ todos, active, onChange, loading }) => {
  const { t } = useTranslation();
  const counts = countTodoKpis(todos);
  return (
    <KpiRow data-testid='my-todo-kpis'>
      {MY_TODO_KPIS.map((kpi) => {
        const selected = active === kpi;
        return (
          <KpiCard
            key={kpi}
            loading={loading}
            label={t(`workspace.myTodos.kpi.${kpi}`)}
            value={counts[kpi]}
            onClick={() => onChange(selected ? null : kpi)}
            aria-pressed={selected}
            data-testid={`my-todo-kpi-${kpi}`}
            className={cn(
              'border-l-4 px-3.5 py-2 shadow-[0_2px_8px_rgba(0,0,0,0.04)]',
              counts[kpi] > 0 ? KPI_ACCENT[kpi].base : 'border-l-studio-line-soft opacity-75',
              counts[kpi] > 0 && KPI_ACCENT[kpi].active,
              selected && 'ring-2 ring-studio-accent-text',
            )}
          />
        );
      })}
    </KpiRow>
  );
};
