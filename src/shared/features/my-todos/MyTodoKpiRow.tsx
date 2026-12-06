import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { KpiCard, KpiRow } from '@/shared/ui';
import type { DashboardTone } from '@/shared/ui/dashboard/statusTokens';
import { countTodoKpis, MY_TODO_KPIS, type MyTodo, type MyTodoKpi } from '@/shared/lib/myTodos';
import { cn } from '@/lib/utils';

const KPI_TONE: Record<MyTodoKpi, DashboardTone> = {
  rework: 'bad',
  inProgress: 'doing',
  startable: 'ok',
  overdue: 'bad',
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
            subLine={selected ? t('workspace.myTodos.kpiFiltering') : undefined}
            subLineTone={KPI_TONE[kpi]}
            onClick={() => onChange(selected ? null : kpi)}
            aria-pressed={selected}
            data-testid={`my-todo-kpi-${kpi}`}
            className={cn(selected && 'border-studio-accent-text ring-1 ring-studio-accent-text')}
          />
        );
      })}
    </KpiRow>
  );
};
