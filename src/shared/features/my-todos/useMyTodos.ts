import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { assignmentService } from '@/services/assignment.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { todosFromEditions, todosFromMyWork } from '@/shared/lib/myTodos';

export function useMyTodos(enabled = true) {
  const workQuery = useQuery({
    queryKey: ['me', 'work'],
    queryFn: () => assignmentService.getMyWork(),
    staleTime: 30 * 1000,
    enabled,
  });
  const editionQuery = useQuery({
    queryKey: ['letterer-edition-tasks'],
    queryFn: () => chapterEditionService.getMyEditionTasks(),
    staleTime: 30 * 1000,
    enabled,
  });

  const todos = useMemo(() => {
    const studios = workQuery.data ?? [];
    const now = new Date();
    return [
      ...todosFromMyWork(studios, now),
      ...todosFromEditions(
        editionQuery.data ?? [],
        Object.fromEntries(studios.map((studio) => [studio.workspaceId, studio.workspaceName])),
        now,
      ),
    ];
  }, [workQuery.data, editionQuery.data]);

  return {
    todos,
    workQuery,
    editionQuery,
    isLoading: workQuery.isLoading || editionQuery.isLoading,
    isError: workQuery.isError || editionQuery.isError,
  };
}
