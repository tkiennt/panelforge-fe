import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { authService } from '@/services/auth.service';
import { seriesService } from '@/services/series.service';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { pipelineService } from '@/services/pipeline.service';
import { assignmentService } from '@/services/assignment.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { pageService, type PageDto } from '@/services/page.service';
import { panelService } from '@/services/panel.service';
import { scriptLineService } from '@/services/scriptLine.service';
import { bibleService } from '@/services/bible.service';
import { chapterCastService } from '@/services/chapterCast.service';
import type { PanelDto, StageTaskDto } from '@/types';
import { buildCastVariantLookup } from '@/shared/lib/castVariant';
import {
  buildCharacterLookup,
  buildScriptLinesFromScenes,
  panelPageRefs,
  resolveScriptLines,
  sortPanelsByReadingOrder,
  type PanelPageRef,
} from '@/shared/features/lettering/deskScript';
import { fetchPageArtworks } from '@/shared/features/lettering/pageArtworks';
import { isLettererLot } from '@/roles/letterer/hooks/useLettererTodos';
import { resolveLetterStageIds } from '@/roles/letterer/lib/letterPageState';

interface DeskPagesData {
  pages: PageDto[];
  panelsByPageId: Record<string, PanelDto[]>;
}

const isOpenCell = (task: StageTaskDto) =>
  task.status === 'InProgress' || task.status === 'ReworkRequired';

export const lettererDeskKeys = {
  pages: (chapterId: string) => ['letterer-desk', 'pages', chapterId] as const,
  script: (chapterId: string) => ['letterer-desk', 'script', chapterId] as const,
  artworks: (chapterId: string, pageId: string) =>
    ['letterer-desk', 'artworks', chapterId, pageId] as const,
  taskGrid: (chapterId: string) => ['task-grid', chapterId] as const,
};

/** Dữ liệu bàn chữ (L09): chương có việc của tôi, trang + khung, kịch bản đã gắn, ô Chữ, nền trang. */
export function useLettererDeskData(
  workspaceId: string,
  seriesId: string,
  chapterId: string | null,
  pageNumber: number | null,
) {
  const { t } = useTranslation('pipeline');
  const queryClient = useQueryClient();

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
  });
  const pipelineQuery = useQuery({
    queryKey: ['series-pipeline', seriesId],
    queryFn: () => pipelineService.getSeriesPipeline(seriesId),
    enabled: Boolean(seriesId),
  });
  const taskGridQuery = useQuery({
    queryKey: lettererDeskKeys.taskGrid(chapterId ?? ''),
    queryFn: () => assignmentService.getTaskGrid(chapterId ?? ''),
    enabled: Boolean(chapterId),
  });
  const pagesQuery = useQuery({
    queryKey: lettererDeskKeys.pages(chapterId ?? ''),
    queryFn: async (): Promise<DeskPagesData> => {
      const fetched = await pageService.getPagesByChapter(chapterId ?? '');
      const pages = [...fetched].sort((a, b) => a.pageNumber - b.pageNumber);
      const panelLists = await Promise.all(pages.map((pg) => panelService.getPanelsByPage(pg.id)));
      const panelsByPageId: Record<string, PanelDto[]> = {};
      pages.forEach((pg, idx) => {
        panelsByPageId[pg.id] = sortPanelsByReadingOrder(panelLists[idx] ?? []);
      });
      return { pages, panelsByPageId };
    },
    enabled: Boolean(chapterId),
  });
  const scriptQuery = useQuery({
    queryKey: lettererDeskKeys.script(chapterId ?? ''),
    queryFn: async () => {
      const scenes = await scriptLineService.getScenesByChapter(chapterId ?? '');
      const sortedScenes = [...scenes].sort((a, b) => a.sceneNumber - b.sceneNumber);
      const details = await Promise.all(
        sortedScenes.map((s) => scriptLineService.getSceneById(s.id)),
      );
      return buildScriptLinesFromScenes(sortedScenes, details, (number) =>
        t('artist.deskView.sceneTitleFallback', { number }),
      );
    },
    enabled: Boolean(chapterId),
  });
  const bibleQuery = useQuery({
    queryKey: ['series-bible', seriesId],
    queryFn: () => bibleService.getSeriesBible(seriesId),
    enabled: Boolean(seriesId),
  });
  const castQuery = useQuery({
    queryKey: ['chapter-cast', chapterId],
    queryFn: () => chapterCastService.getChapterCast(chapterId ?? ''),
    enabled: Boolean(chapterId),
  });

  const pages = useMemo(() => pagesQuery.data?.pages ?? [], [pagesQuery.data]);
  const panelsByPageId = useMemo(() => pagesQuery.data?.panelsByPageId ?? {}, [pagesQuery.data]);
  const selectedPage = useMemo(
    () => pages.find((p) => p.pageNumber === pageNumber) ?? pages[0] ?? null,
    [pages, pageNumber],
  );
  const selectedPagePanels = useMemo(
    () => (selectedPage ? (panelsByPageId[selectedPage.id] ?? []) : []),
    [selectedPage, panelsByPageId],
  );

  const artworksQuery = useQuery({
    queryKey: lettererDeskKeys.artworks(chapterId ?? '', selectedPage?.id ?? ''),
    queryFn: () =>
      selectedPage
        ? fetchPageArtworks(chapterId ?? '', selectedPage, undefined, selectedPagePanels)
        : null,
    enabled: Boolean(chapterId && selectedPage),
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
  const chapterEditions = useMemo(
    () => myEditions.filter((ed) => ed.chapterId === chapterId),
    [myEditions, chapterId],
  );

  const taskGrid = taskGridQuery.data ?? null;
  const letterStageIds = useMemo(
    () => resolveLetterStageIds(pipelineQuery.data?.stages ?? [], taskGrid?.stages),
    [pipelineQuery.data, taskGrid?.stages],
  );
  const meId = meQuery.data?.id ?? null;
  const letterTasks = useMemo(
    () =>
      (taskGrid?.tasks ?? []).filter(
        (task) => task.status !== 'Cancelled' && letterStageIds.includes(task.pipelineStageId),
      ),
    [taskGrid?.tasks, letterStageIds],
  );
  const myLetterTasks = useMemo(
    () => letterTasks.filter((task) => Boolean(meId) && task.assigneeUserId === meId),
    [letterTasks, meId],
  );
  /** Ô Chữ hiển thị cho từng trang: của tôi trước, không thì ô của người khác. */
  const letterTaskByPageId = useMemo(() => {
    const map = new Map<string, { task: StageTaskDto; isMine: boolean }>();
    for (const task of letterTasks) {
      if (!task.pageId) continue;
      const isMine = myLetterTasks.includes(task);
      const existing = map.get(task.pageId);
      if (!existing || (isMine && !existing.isMine)) map.set(task.pageId, { task, isMine });
    }
    return map;
  }, [letterTasks, myLetterTasks]);

  const selectedCell = selectedPage ? (letterTaskByPageId.get(selectedPage.id) ?? null) : null;
  const canEditSelectedPage = Boolean(selectedCell?.isMine && isOpenCell(selectedCell.task));

  const panelPageMap = useMemo(() => {
    const map: Record<string, PanelPageRef> = {};
    pages.forEach((pg) =>
      Object.assign(map, panelPageRefs(pg.id, pg.pageNumber, panelsByPageId[pg.id] ?? [])),
    );
    return map;
  }, [pages, panelsByPageId]);
  const bibleEntries = useMemo(() => bibleQuery.data?.entries ?? [], [bibleQuery.data]);
  const characterById = useMemo(() => buildCharacterLookup(bibleEntries), [bibleEntries]);
  const castVariantOf = useMemo(() => buildCastVariantLookup(castQuery.data), [castQuery.data]);
  const scriptLines = useMemo(() => {
    if (!scriptQuery.data) return undefined;
    return resolveScriptLines(scriptQuery.data, {
      pages,
      panelPageMap,
      characterById,
      bibleEntries,
      castVariantOf,
      characterFallback: t('artist.deskView.characterFallback'),
      narratorFallback: t('artist.deskView.narratorFallback'),
    });
  }, [scriptQuery.data, pages, panelPageMap, characterById, bibleEntries, castVariantOf, t]);

  const series = seriesQuery.data;
  const originalLang = series?.originalLanguage || 'vi';
  const isRTL =
    series?.readingDirection === undefined || series?.readingDirection === null
      ? true
      : series.readingDirection === 0 || series.readingDirection === 'RightToLeft';

  const reloadPages = useCallback(async () => {
    if (!chapterId) return;
    await queryClient.invalidateQueries({ queryKey: lettererDeskKeys.pages(chapterId) });
  }, [queryClient, chapterId]);
  const markBalloonCheckDone = useCallback(
    (pageId: string) => {
      if (!chapterId) return;
      queryClient.setQueryData<DeskPagesData>(lettererDeskKeys.pages(chapterId), (prev) =>
        prev
          ? {
              ...prev,
              panelsByPageId: {
                ...prev.panelsByPageId,
                [pageId]: (prev.panelsByPageId[pageId] ?? []).map((p) => ({
                  ...p,
                  balloonCheckRequired: false,
                })),
              },
            }
          : prev,
      );
    },
    [queryClient, chapterId],
  );

  const chapter = chapters.find((ch) => ch.id === chapterId) ?? null;
  const isFrameLoading =
    seriesQuery.isLoading ||
    chaptersQuery.isLoading ||
    lotsQuery.isLoading ||
    editionsQuery.isLoading;
  const frameQueries = [seriesQuery, chaptersQuery, lotsQuery, editionsQuery];
  /** Chỉ trang/khung và lưới ô mới chặn canvas; nguồn phụ lỗi thì báo tại chỗ dùng. */
  const blockingQueries = [taskGridQuery, pagesQuery];
  const sourceIssue = (query: { isError: boolean; error: unknown; refetch: () => unknown }) =>
    query.isError ? { error: query.error, retry: () => void query.refetch() } : null;

  return {
    me: meQuery.data ?? null,
    series,
    seriesTitle: series?.title ?? '',
    chapter,
    myChapters,
    chapterEditions,
    pages,
    panelsByPageId,
    selectedPage,
    selectedPagePanels,
    scriptLines,
    hasLoadedScript: Boolean(scriptQuery.data),
    taskGrid,
    letterStageIds,
    myLetterTasks,
    letterTaskByPageId,
    selectedCell,
    canEditSelectedPage,
    artworks: artworksQuery.data ?? null,
    isArtworksLoading: artworksQuery.isLoading,
    originalLang,
    isRTL,
    reloadPages,
    markBalloonCheckDone,
    isFrameLoading,
    frameError: frameQueries.find((q) => q.isError)?.error ?? null,
    retryFrame: () => frameQueries.filter((q) => q.isError).forEach((q) => void q.refetch()),
    isDeskLoading: [...blockingQueries, meQuery, pipelineQuery].some((q) => q.isLoading),
    deskError: blockingQueries.find((q) => q.isError)?.error ?? null,
    retryDesk: () => blockingQueries.filter((q) => q.isError).forEach((q) => void q.refetch()),
    isScriptLoading: scriptQuery.isLoading,
    sourceErrors: {
      me: sourceIssue(meQuery),
      pipeline: sourceIssue(pipelineQuery),
      script: sourceIssue(scriptQuery),
      bible: sourceIssue(bibleQuery),
      cast: sourceIssue(castQuery),
    },
    bibleEntries,
  };
}

export type LettererDeskData = ReturnType<typeof useLettererDeskData>;
