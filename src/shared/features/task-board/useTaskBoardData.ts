import { useMemo } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { getSeriesToken } from '@/roles/producer/lib/seriesTokens';
import { assignmentService } from '@/services/assignment.service';
import { bibleService } from '@/services/bible.service';
import { fetchAllChapters } from '@/shared/lib/fetchAllChapters';
import {
  chapterEditionService,
  type PageTranslationStatus,
} from '@/services/chapter-edition.service';
import { seriesService } from '@/services/series.service';
import { SERIES_QUERY_KEYS } from '@/hooks/queries/useSeries';
import type { SeriesActiveTaskDto, StageTaskStatus } from '@/types/pipeline';
import {
  boardTaskFromBibleCell,
  columnOf,
  type BoardScope,
  type BoardSeries,
  type BoardTask,
} from './taskBoardModel';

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

/** Chương đã có trang để dịch; chương nháp và lưu trữ không có ấn bản đang mở. */
const TRANSLATABLE_CHAPTERS = new Set(['InProduction', 'ChapterApproved', 'HandedOffAndPublished']);

const TRANSLATION_STATUS: Record<PageTranslationStatus, StageTaskStatus> = {
  NotStarted: 'Assigned',
  InProgress: 'InProgress',
  Submitted: 'Submitted',
  ReworkRequired: 'ReworkRequired',
  Approved: 'Approved',
};

type TranslationTask = SeriesActiveTaskDto & { languageCode: string };

/**
 * Việc dịch không nằm trong lưới công đoạn: mỗi trang chưa duyệt của ấn bản ngôn ngữ đang mở
 * là một việc. Ấn bản đã phát hành bỏ qua.
 */
async function fetchTranslationTasks(
  seriesId: string,
  includeApproved: boolean,
): Promise<TranslationTask[]> {
  const chapters = (await fetchAllChapters(seriesId)).filter(
    (c) => c.status && TRANSLATABLE_CHAPTERS.has(c.status),
  );
  const perChapter = await Promise.all(
    chapters.map(async (chapter) => {
      const editions = (await chapterEditionService.getChapterEditions(chapter.id)).filter(
        (e) => e.isOpened !== false && e.status !== 'Published',
      );
      if (editions.length === 0) return [];
      // BR-34: trang chỉ dịch được khi Editor duyệt Pencil và Letterer bản gốc nộp trang; chung mọi ngôn ngữ.
      const readiness = await chapterEditionService.getEditionReadiness(chapter.id);
      const awaiting = new Map(
        readiness.pages.map((p) => [p.pageId, p.lockReason ? (p.awaitingStageName ?? null) : null]),
      );
      const perEdition = await Promise.all(
        editions.map(async (edition) => {
          const lang = edition.languageCode.toUpperCase();
          const pages = await chapterEditionService.getEditionPages(
            chapter.id,
            edition.languageCode,
          );
          return pages.flatMap((page): TranslationTask[] => {
            const mapped = TRANSLATION_STATUS[page.status];
            if (mapped === 'Approved' && !includeApproved) return [];
            const assignee = page.assigneeUserId ?? edition.translatorUserId ?? null;
            return [
              {
                taskId: `${edition.id}:${page.pageId}`,
                chapterId: chapter.id,
                chapterNumber: chapter.chapterNumber,
                chapterTitle: chapter.title,
                pageId: page.pageId,
                pageNumber: page.pageNumber,
                pipelineStageId: `translate:${edition.languageCode}`,
                stageName: `Translate · ${lang}`,
                stageOrder: 1000,
                isApprovalGate: false,
                status: mapped === 'Assigned' && !assignee ? 'Unassigned' : mapped,
                assigneeUserId: assignee,
                assigneeName: page.assigneeName ?? edition.translatorName ?? null,
                dueDate: edition.dueDate ?? null,
                // Quá hạn chỉ khi trang chưa nộp: trang đã nộp chờ Editor không còn là việc của người dịch.
                isOverdue:
                  !!edition.dueDate &&
                  (mapped === 'Assigned' ||
                    mapped === 'InProgress' ||
                    mapped === 'ReworkRequired') &&
                  new Date(edition.dueDate).getTime() < Date.now(),
                submittedAt: page.submittedAt,
                openChangeRequests: 0,
                isInputOutdated: page.hasStaleBalloons,
                awaitingStageName: awaiting.get(page.pageId) ?? null,
                languageCode: edition.languageCode,
              },
            ];
          });
        }),
      );
      return perEdition.flat();
    }),
  );
  return perChapter.flat();
}

export interface TaskBoardDataOptions {
  /** Bảng vai sáng tác: lấy cả việc đã duyệt (làn Hoàn thành), thẻ nộp/duyệt ở lại cột công đoạn. */
  creator?: boolean;
  chapterWork?: boolean;
}

export function useTaskBoardData(
  workspaceId: string,
  scope: BoardScope,
  lockedSeriesId?: string,
  { creator = false, chapterWork = false }: TaskBoardDataOptions = {},
): TaskBoardData {
  const seriesListQuery = useQuery({
    queryKey: SERIES_QUERY_KEYS.all(workspaceId),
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
      queryKey: creator
        ? ['series', s.id, 'activeTasks', 'withApproved']
        : ['series', s.id, 'activeTasks'],
      queryFn: () =>
        assignmentService.getSeriesActiveTasks(
          s.id,
          creator ? { includeApproved: true } : undefined,
        ),
      staleTime: 30 * 1000,
    })),
  });

  const translationQueries = useQueries({
    queries: series.map((s) => ({
      queryKey:
        creator || chapterWork
          ? ['series', s.id, 'translationTasks', 'withApproved']
          : ['series', s.id, 'translationTasks'],
      queryFn: () => fetchTranslationTasks(s.id, creator || chapterWork),
      staleTime: 30 * 1000,
    })),
  });

  // TASK-44.4: thẻ Bible chỉ đọc, cùng nguồn ô việc với Việc của tôi và badge sidebar.
  const bibleQueries = useQueries({
    queries: series.map((s) => ({
      queryKey: ['bible-work-cells', s.id, 'all'],
      queryFn: () => bibleService.getBibleWorkCells(s.id, false),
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
      // Lỗi tải Bible không chặn bảng việc lưới; series đó chỉ thiếu cột Bible.
      for (const cell of bibleQueries[index]?.data ?? [])
        tasks.push(boardTaskFromBibleCell(cell, s));
      const translations = translationQueries[index]?.data ?? [];
      for (const task of [...(query.data ?? []), ...translations]) {
        tasks.push({
          ...task,
          seriesId: s.id,
          seriesTitle: s.title,
          seriesColorClass: s.colorClass,
          columnId: columnOf(task, { reviewByStatus: !creator }),
        });
      }
    });

    const listBlocksBoard = scope === 'studio';
    return {
      series,
      tasks,
      isLoading:
        (listBlocksBoard && seriesListQuery.isPending && !seriesListQuery.isError) ||
        taskQueries.some((q) => q.isPending) ||
        translationQueries.some((q) => q.isPending),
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
  }, [taskQueries, translationQueries, bibleQueries, series, scope, seriesListQuery, creator]);
}
