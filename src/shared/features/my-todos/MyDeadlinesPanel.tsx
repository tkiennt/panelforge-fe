import React, { useMemo } from 'react';
import { CalendarClock } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { assignmentService } from '@/services/assignment.service';
import { filterTodos, todosFromMyWork } from '@/shared/lib/myTodos';
import { MyTodoList } from './MyTodoList';
import { BlockError } from './BlockError';

export interface MyDeadlinesPanelProps {
  workspaceId: string;
  /** Lọc một series khi Lịch đang mở với `?series=`. */
  seriesId?: string;
}

/**
 * CTR-03 #5 (plan 17 §3.3, K2): "Hạn của tôi" trên Lịch hạn chung. Gộp hạn kịch bản (Writer) và hạn
 * lô lưới (Artist/Letterer) theo vai của tôi ở từng series (D10), cùng nguồn `GET /api/me/work`
 * với Bàn việc nên số việc khớp nhau. Hàng chờ duyệt không có hạn nên không vào khối này.
 */
export const MyDeadlinesPanel: React.FC<MyDeadlinesPanelProps> = ({ workspaceId, seriesId }) => {
  const { t } = useTranslation();
  const workQuery = useQuery({
    queryKey: ['me', 'work'],
    queryFn: () => assignmentService.getMyWork(),
    staleTime: 30 * 1000,
  });

  const todos = useMemo(
    () =>
      filterTodos(todosFromMyWork(workQuery.data ?? []), {
        workspaceId,
        seriesId,
        kind: ['script', 'lot'],
      }).filter((todo) => todo.dueDate),
    [workQuery.data, workspaceId, seriesId],
  );

  return (
    <Panel
      title={t('workspace.producer.schedule.myDeadlinesTitle')}
      note={t('workspace.producer.schedule.myDeadlinesNote')}
      icon={CalendarClock}
      count={workQuery.isLoading || workQuery.isError ? undefined : todos.length}
      loading={workQuery.isLoading}
      data-testid='schedule-my-deadlines'
    >
      {workQuery.isError ? (
        <BlockError
          message={t('workspace.producer.schedule.myDeadlinesLoadError')}
          onRetry={() => void workQuery.refetch()}
          testId='schedule-my-deadlines-error'
        />
      ) : (
        <MyTodoList
          todos={todos}
          showRole={new Set(todos.map((todo) => todo.role)).size > 1}
          emptyTitle={t('workspace.producer.schedule.myDeadlinesEmpty')}
        />
      )}
    </Panel>
  );
};
