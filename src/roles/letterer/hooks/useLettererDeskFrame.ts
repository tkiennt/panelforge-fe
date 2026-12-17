import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { authService } from '@/services/auth.service';
import { seriesService } from '@/services/series.service';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { assignmentService } from '@/services/assignment.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { isLettererLot } from '@/roles/letterer/hooks/useLettererTodos';

export function useOpenedLettererEditions(chapterId: string | null) {
  return useQuery({
    queryKey: ['chapter-editions', chapterId],
    queryFn: () => chapterEditionService.getChapterEditions(chapterId!),
    enabled: Boolean(chapterId),
    select: (editions) => editions.filter((edition) => edition.isOpened === true),
    refetchInterval: 15_000,
  });
}

/** Khung chung của bàn chữ L09/L12: tài khoản, series, chương có việc chữ/dịch của tôi, bản dịch của chương. */
export function useLettererDeskFrame(
  workspaceId: string,
  seriesId: string,
  chapterId: string | null,
) {
  const meQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: () => authService.getMe(),
    staleTime: 5 * 60 * 1000,
  });
  const seriesQuery = useQuery({
    queryKey: ['series', seriesId],
    queryFn: () => seriesService.getSeriesById(seriesId),
    enabled: Boolean(seriesId),
  });
  const chaptersQuery = useQuery({
    queryKey: ['chapters', seriesId],
    queryFn: () => chapterService.getChaptersBySeries(seriesId, 1, 100),
    enabled: Boolean(seriesId),
  });
  const lotsQuery = useQuery({
    queryKey: ['letterer-series-lots', workspaceId, seriesId],
    queryFn: () =>
      assignmentService.getMyTaskLots(workspaceId, { seriesId, includeCompleted: true }),
    enabled: Boolean(workspaceId && seriesId),
    staleTime: 30 * 1000,
  });
  const editionsQuery = useQuery({
    queryKey: ['letterer-edition-tasks'],
    queryFn: () => chapterEditionService.getMyEditionTasks(),
    staleTime: 30 * 1000,
    refetchOnMount: 'always',
  });

  const chapters: ChapterDto[] = useMemo(() => {
    const data = chaptersQuery.data;
    if (!data) return [];
    return Array.isArray(data) ? data : (data.items ?? []);
  }, [chaptersQuery.data]);

  const myEditions = useMemo(
    () => (editionsQuery.data ?? []).filter((ed) => ed.seriesId === seriesId),
    [editionsQuery.data, seriesId],
  );
  /** Chương có việc chữ hoặc bản dịch của tôi (cho `<select>` chương trên header). */
  const myChapters = useMemo(() => {
    const ids = new Set<string>();
    (lotsQuery.data ?? [])
      .filter((lot) => lot.seriesId === seriesId && isLettererLot(lot))
      .forEach((lot) => ids.add(lot.chapterId));
    myEditions.forEach((ed) => ids.add(ed.chapterId));
    return chapters
      .filter((ch) => ids.has(ch.id))
      .sort((a, b) => a.chapterNumber - b.chapterNumber);
  }, [lotsQuery.data, myEditions, chapters, seriesId]);
  /** Hạn gần nhất của các lô chữ còn mở trong chương đang mở (hiện ở header như bàn vẽ). */
  const chapterDueDate = useMemo(() => {
    const dates = (lotsQuery.data ?? [])
      .filter(
        (lot) =>
          lot.chapterId === chapterId &&
          lot.status === 'Active' &&
          isLettererLot(lot) &&
          Boolean(lot.dueDate),
      )
      .map((lot) => lot.dueDate as string)
      .sort((a, b) => new Date(a).getTime() - new Date(b).getTime());
    return dates[0] ?? null;
  }, [lotsQuery.data, chapterId]);
  const chapterEditionsQuery = useOpenedLettererEditions(chapterId);

  const frameQueries = [seriesQuery, chaptersQuery, lotsQuery, editionsQuery, chapterEditionsQuery];
  const series = seriesQuery.data;

  return {
    meQuery,
    me: meQuery.data ?? null,
    series,
    seriesTitle: series?.title ?? '',
    chapter: chapters.find((ch) => ch.id === chapterId) ?? null,
    myChapters,
    chapterDueDate,
    chapterEditions: chapterEditionsQuery.data ?? [],
    isFrameLoading: frameQueries.some((q) => q.isLoading),
    frameError: frameQueries.find((q) => q.isError)?.error ?? null,
    retryFrame: () => frameQueries.filter((q) => q.isError).forEach((q) => void q.refetch()),
  };
}
