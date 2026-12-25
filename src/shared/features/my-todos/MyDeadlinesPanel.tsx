import React, { useMemo } from 'react';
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
  /** Ẩn cả khối khi đã tải xong và không có hạn nào. */
  hideWhenEmpty?: boolean;
}

/**
 * CTR-03 #5 (plan 17 §3.3, K2): "Hạn của tôi" trên Lịch hạn chung. Gộp hạn kịch bản (Writer) và hạn
 * lô lưới (Artist/Letterer) theo vai của tôi ở từng series (D10), cùng nguồn `GET /api/me/work`
 * với Bàn việc nên số việc khớp nhau. Hàng chờ duyệt không có hạn nên không vào khối này.
 */
export const MyDeadlinesPanel: React.FC<MyDeadlinesPanelProps> = ({
  workspaceId,
  seriesId,
  hideWhenEmpty = false,
}) => {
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

  if (hideWhenEmpty && !workQuery.isLoading && !workQuery.isError && todos.length === 0) {
    return null;
  }

  return (
    <Panel
      emphasis='frame'
      flush
      title={t('workspace.producer.schedule.myDeadlinesTitle')}
      count={
        workQuery.isLoading || workQuery.isError || todos.length === 0 ? undefined : todos.length
      }
      loading={workQuery.isLoading}
      data-testid='schedule-my-deadlines'
    >
      {workQuery.isError ? (
        <div className='p-5'>
          <BlockError
            message={t('workspace.producer.schedule.myDeadlinesLoadError')}
            onRetry={() => void workQuery.refetch()}
            testId='schedule-my-deadlines-error'
          />
        </div>
      ) : (
        <MyTodoList
          flat
          className='px-5 pb-2 [&_h2]:text-xs [&_h2]:text-studio-ink-muted [&_ul]:border-b-0'
          todos={todos}
          showRole={new Set(todos.map((todo) => todo.role)).size > 1}
          compactEmpty
          emptyTitle={t('workspace.producer.schedule.myDeadlinesEmpty')}
        />
      )}
    </Panel>
  );
};
