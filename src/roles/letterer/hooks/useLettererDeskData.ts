import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { pipelineService } from '@/services/pipeline.service';
import { assignmentService } from '@/services/assignment.service';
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
import { useLettererDeskFrame } from '@/roles/letterer/hooks/useLettererDeskFrame';
import { resolveLetterStageIds } from '@/roles/letterer/lib/letterPageState';
import { aiImageDraftsService } from '@/services/aiImageDrafts.service';
import { aiSubmissionKey } from '@/roles/editor/views/ai-studio/aiStudioModel';

interface DeskPagesData {
  pages: PageDto[];
  panelsByPageId: Record<string, PanelDto[]>;
}

const isOpenCell = (task: StageTaskDto) =>
  task.status === 'InProgress' || task.status === 'ReworkRequired';

export type LettererReadOnlyReason =
  'noCell' | 'notMine' | 'locked' | 'notStarted' | 'submitted' | 'done' | 'aiSubmitted';

const getReadOnlyReason = (
  cell: { task: StageTaskDto; isMine: boolean } | null,
): LettererReadOnlyReason | null => {
  if (!cell) return 'noCell';
  if (!cell.isMine) return 'notMine';
  switch (cell.task.status) {
    case 'InProgress':
    case 'ReworkRequired':
      return null;
    case 'Submitted':
    case 'UnderReview':
      return 'submitted';
    case 'Approved':
    case 'Cancelled':
      return 'done';
    default:
      // Ô chưa mở được (vd chờ Editor duyệt bố cục) thì không tự bắt đầu, nêu đúng lý do khoá.
      return cell.task.isStartable === false ? 'locked' : 'notStarted';
  }
};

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
  pageId?: string | null,
  options?: { isEditor?: boolean },
) {
  const { t } = useTranslation('pipeline');
  const queryClient = useQueryClient();

  const frame = useLettererDeskFrame(workspaceId, seriesId, chapterId);
  const { meQuery } = frame;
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
    () =>
      pages.find((p) => (pageId ? p.id === pageId : p.pageNumber === pageNumber)) ??
      pages[0] ??
      null,
    [pages, pageId, pageNumber],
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
  // Plan 19 §6.4: Series bật AI không có ô Chữ; Editor đặt lớp chữ khi chương đang sản xuất và chưa nộp (BE vẫn kiểm quyền)
  const aiEditor =
    Boolean(options?.isEditor) &&
    !!frame.series?.aiImageLevel &&
    frame.series.aiImageLevel !== 'Off';
  const aiSubmissionQuery = useQuery({
    queryKey: aiSubmissionKey(chapterId ?? ''),
    queryFn: () => aiImageDraftsService.getAiSubmission(chapterId ?? ''),
    enabled: aiEditor && Boolean(chapterId),
  });
  const aiEditable =
    frame.chapter?.status === 'InProduction' && aiSubmissionQuery.data?.state === 'Editing';
  const canEditSelectedPage = aiEditor
    ? aiEditable
    : Boolean(selectedCell?.isMine && isOpenCell(selectedCell.task));
  const readOnlyReason: LettererReadOnlyReason | null = aiEditor
    ? aiEditable
      ? null
      : 'aiSubmitted'
    : getReadOnlyReason(selectedCell);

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

  const { series } = frame;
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

  /** Chỉ trang/khung và lưới ô mới chặn canvas; nguồn phụ lỗi thì báo tại chỗ dùng. */
  const blockingQueries = [taskGridQuery, pagesQuery];
  const sourceIssue = (query: { isError: boolean; error: unknown; refetch: () => unknown }) =>
    query.isError ? { error: query.error, retry: () => void query.refetch() } : null;

  return {
    me: frame.me,
    series,
    seriesTitle: frame.seriesTitle,
    chapter: frame.chapter,
    myChapters: frame.myChapters,
    chapterEditions: frame.chapterEditions,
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
    readOnlyReason,
    artworks: artworksQuery.data ?? null,
    isArtworksLoading: artworksQuery.isLoading,
    originalLang,
    isRTL,
    reloadPages,
    markBalloonCheckDone,
    isFrameLoading: frame.isFrameLoading,
    frameError: frame.frameError,
    retryFrame: frame.retryFrame,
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
