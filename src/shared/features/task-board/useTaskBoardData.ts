import { useMemo } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { getSeriesToken } from '@/roles/producer/lib/seriesTokens';
import { assignmentService } from '@/services/assignment.service';
import { seriesService } from '@/services/series.service';
import { columnOf, type BoardScope, type BoardSeries, type BoardTask } from './taskBoardModel';

export interface SeriesLoadError {
  series: BoardSeries;
  message: string;
  retry: () => void;
}

export interface TaskBoardData {
  series: BoardSeries[];
  tasks: BoardTask[];
  isLoading: boolean;
  seriesListError: { message: string; retry: () => void } | null;
  seriesErrors: SeriesLoadError[];
  forbiddenCount: number;
}

const errorStatus = (error: unknown): number | undefined =>
  typeof error === 'object' && error !== null && 'status' in error
    ? Number((error as { status?: unknown }).status)
    : undefined;

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export function useTaskBoardData(
  workspaceId: string,
  scope: BoardScope,
  lockedSeriesId?: string,
): TaskBoardData {
  const seriesListQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'seriesList'],
    queryFn: () => seriesService.fetchSeriesList(workspaceId),
    enabled: Boolean(workspaceId),
  });

  const series = useMemo<BoardSeries[]>(() => {
    const list = seriesListQuery.data ?? [];
    const orderedIds = list.map((s) => s.id);
    const all = list.map((s) => ({
      id: s.id,
      title: s.title,
      colorClass: getSeriesToken(s.id, orderedIds).bgClass,
    }));
    if (scope === 'studio') return all;
    const locked = all.find((s) => s.id === lockedSeriesId);
    return lockedSeriesId
      ? [
          locked ?? {
            id: lockedSeriesId,
            title: '',
            colorClass: getSeriesToken(lockedSeriesId).bgClass,
          },
        ]
      : [];
  }, [seriesListQuery.data, scope, lockedSeriesId]);

  const taskQueries = useQueries({
    queries: series.map((s) => ({
      queryKey: ['series', s.id, 'activeTasks'],
      queryFn: () => assignmentService.getSeriesActiveTasks(s.id),
      staleTime: 30 * 1000,
    })),
  });

  return useMemo<TaskBoardData>(() => {
    const tasks: BoardTask[] = [];
    const seriesErrors: SeriesLoadError[] = [];
    let forbiddenCount = 0;
    taskQueries.forEach((query, index) => {
      const s = series[index];
      if (query.isError) {
        if (scope === 'studio' && errorStatus(query.error) === 403) forbiddenCount += 1;
        else
          seriesErrors.push({
            series: s,
            message: errorMessage(query.error),
            retry: () => void query.refetch(),
          });
        return;
      }
      for (const task of query.data ?? []) {
        const columnId = columnOf(task.status);
        if (!columnId) continue;
        tasks.push({
          ...task,
          seriesId: s.id,
          seriesTitle: s.title,
          seriesColorClass: s.colorClass,
          columnId,
        });
      }
    });

    const listBlocksBoard = scope === 'studio';
    return {
      series,
      tasks,
      isLoading:
        (listBlocksBoard && seriesListQuery.isPending && !seriesListQuery.isError) ||
        taskQueries.some((q) => q.isPending),
      seriesListError:
        listBlocksBoard && seriesListQuery.isError
          ? {
              message: errorMessage(seriesListQuery.error),
              retry: () => void seriesListQuery.refetch(),
            }
          : null,
      seriesErrors,
      forbiddenCount,
    };
  }, [taskQueries, series, scope, seriesListQuery]);
}
