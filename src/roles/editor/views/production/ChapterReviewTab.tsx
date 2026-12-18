import React, { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  Keyboard,
  Sparkles,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { elementService } from '@/services/element.service';
import { pageService } from '@/services/page.service';
import { SfxHighlightOverlay } from './SfxHighlightOverlay';
import { BalloonPickOverlay } from './BalloonPickOverlay';
import { isSameBox, reviewBalloons, type ReviewBalloon } from './reviewBalloons';
import { useSearchParams } from 'react-router-dom';
import type { ChapterDto } from '@/services/chapter.service';
import type { TaskGridDto, StageTaskDto, TaskGridPageDto } from '@/types';
import type { ChangeRequestDto, ConsistencyFindingDto } from '@/types/pipeline';
import type { ScriptWorkingCopyDto } from '@/services/chapter.service';
import type { PageDto } from '@/services/page.service';
import { artworkService } from '@/services/artwork.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { panelService } from '@/services/panel.service';
import { assignmentService } from '@/services/assignment.service';
import { workspaceService } from '@/services/workspace.service';
import { pageCommentService } from '@/services/pageComment.service';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import { Badge } from '@/shared/ui/Badge';
import { PagePanelOverlay } from './PagePanelOverlay';
import { ArtworkCanvas } from '@/roles/editor/views/artwork-review/ArtworkCanvas';
import {
  parseRegion,
  type Box,
  type CanvasRegion,
} from '@/roles/editor/views/artwork-review/artworkModel';
import { FilterChips } from '@/shared/ui/dashboard/FilterChips';
import { parseBoundingBox } from '@/shared/utils/panelBoundingBox';
import { isLetteringStage, isValidBoundingBox } from './pageReviewRules';
import { PageReviewPanel } from './PageReviewPanel';
import { AiVersionGraphModal } from '@/shared/features/ai-agents/AiVersionGraphModal';
import { AI_IMAGE_UI_ENABLED } from '@/shared/features/ai-agents/aiImageFeature';
import { ChapterAiMarksModal } from '@/roles/editor/views/scroll-review/ChapterAiMarksModal';
import { CanvasChangedConfirmModal } from '@/roles/editor/views/review-shared/CanvasChangedConfirmModal';
import { PageNotesSection } from '@/shared/features/page-comments/PageNotesSection';
import { PageCommentPins } from '@/shared/features/page-comments/PageCommentPins';
import { useStageTaskPageReview } from '@/roles/editor/hooks/useStageTaskPageReview';
import type { TaskGridStageDto } from '@/types';
import { taskStatusTokens } from '@/shared/ui/dashboard/statusTokens';
import {
  resolvePageReviewStatus,
  computePagesReviewStatus,
  type PageReviewStatusResult,
} from './pageReviewStatus';
import { resolveChapterPhase } from './chapterPhaseUtils';
import type { StageOrderInfo } from '@/services/selectPageArtwork';
import { findNextReviewPage } from './pageReviewRules';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';

type PageViewMode = 'full' | 'art' | 'compare';

export interface ChapterReviewTabProps {
  chapter: ChapterDto;
  taskGrid: TaskGridDto | null;
  pipelineStages?: (StageOrderInfo & { slug?: string | null })[];
  isTaskGridLoading: boolean;
  isTaskGridError: boolean;
  taskGridError?: unknown;
  onRetryTaskGrid: () => void;
  isPipelineLoading?: boolean;
  isPipelineError?: boolean;
  pipelineError?: unknown;
  onRetryPipeline?: () => void;
  pages?: (PageDto | TaskGridPageDto)[];
  isPagesLoading?: boolean;
  isPagesError?: boolean;
  pagesError?: unknown;
  onRetryPages?: () => void;
  gate1StageId?: string | null;
  changeRequests: ChangeRequestDto[];
  isCrLoading: boolean;
  isCrError: boolean;
  crError?: unknown;
  onRetryCr: () => void;
  scriptWorkingCopy: ScriptWorkingCopyDto | null;
  isScriptLoading: boolean;
  isScriptError: boolean;
  scriptError?: unknown;
  onRetryScript: () => void;
  activePage: number;
  onPageChange: (page: number) => void;
  onOpenPageHistory?: (pageNumber: number) => void;
  /** Báo cho khung chương biết trang còn nháp yêu cầu sửa, để hỏi trước khi đổi chương hoặc trang. */
  onDirtyChange?: (dirty: boolean) => void;
  workspaceId?: string;
  seriesId?: string;
  currentUserId?: string | null;
  isMeLoading?: boolean;
  isMeError?: boolean;
  onRetryMe?: () => void;
  workspaceRole?: string | null;
  hasV2Evidence?: boolean;
  v2LegacyTaskUrl?: string | null;
}

export const ChapterReviewTab: React.FC<ChapterReviewTabProps> = ({
  chapter,
  taskGrid,
  pipelineStages,
  isTaskGridLoading,
  isTaskGridError,
  taskGridError,
  onRetryTaskGrid,
  isPipelineLoading = false,
  isPipelineError = false,
  pipelineError,
  onRetryPipeline,
  pages: externalPages,
  isPagesLoading = false,
  isPagesError = false,
  pagesError,
  onRetryPages,
  gate1StageId,
  changeRequests,
  isCrLoading,
  isCrError,
  onRetryCr,
  scriptWorkingCopy,
  isScriptLoading,
  isScriptError,
  scriptError,
  onRetryScript,
  activePage,
  onPageChange,
  onOpenPageHistory,
  onDirtyChange,
  workspaceId,
  seriesId,
  currentUserId,
  isMeLoading = false,
  isMeError = false,
  onRetryMe,
  workspaceRole,
  hasV2Evidence = false,
  v2LegacyTaskUrl,
}) => {
  const { t } = useTranslation();

  // Danh sách trang thật sắp xếp theo pageNumber (không dùng MOCK_PAGES)
  const realPages = useMemo(() => {
    if (externalPages && externalPages.length > 0) {
      return [...externalPages].sort((a, b) => a.pageNumber - b.pageNumber);
    }
    if (taskGrid?.pages && taskGrid.pages.length > 0) {
      return [...taskGrid.pages].sort((a, b) => a.pageNumber - b.pageNumber);
    }
    return [];
  }, [externalPages, taskGrid?.pages]);

  const totalPages = realPages.length;

  // Tìm trang hiện tại theo pageNumber
  const currentPageObj = useMemo(() => {
    if (realPages.length === 0) return null;
    const match = realPages.find((p) => p.pageNumber === activePage);
    return match || realPages[0];
  }, [realPages, activePage]);

  // TASK-425: cờ AI của trang (ảnh AI trong bản cuối / ảnh AI chưa chỉnh) và đồ thị phiên bản AI
  const currentPageAiFlags = useMemo(() => {
    const p = AI_IMAGE_UI_ENABLED ? (currentPageObj as Partial<PageDto> | null) : null;
    return { hasAiInFinal: Boolean(p?.hasAiInFinal), hasUneditedAi: Boolean(p?.hasUneditedAi) };
  }, [currentPageObj]);
  const [aiGraphPanelId, setAiGraphPanelId] = useState<string | null>(null);
  const [aiMarksModalOpen, setAiMarksModalOpen] = useState(false);

  const currentIndex = useMemo(() => {
    if (!currentPageObj) return -1;
    return realPages.findIndex((p) => p.id === currentPageObj.id);
  }, [realPages, currentPageObj]);

  const prevPage = currentIndex > 0 ? realPages[currentIndex - 1] : null;
  const nextPage =
    currentIndex >= 0 && currentIndex < realPages.length - 1 ? realPages[currentIndex + 1] : null;

  const currentPhase = resolveChapterPhase(chapter.status);
  const isPostProdOrPublished = currentPhase === 'postProduction' || currentPhase === 'published';

  // Lỗi lưới và lỗi phiếu dùng chung biến trạng thái
  const isReviewDataLoading = isTaskGridLoading || isCrLoading;
  const isReviewDataError = isTaskGridError || isCrError;
  const isReviewDataPending = isReviewDataLoading || isReviewDataError;

  const effectiveStages = useMemo<StageOrderInfo[]>(() => {
    if (taskGrid?.stages && taskGrid.stages.length > 0) return taskGrid.stages;
    return pipelineStages || [];
  }, [taskGrid?.stages, pipelineStages]);

  const pageTasksForPreview = (taskGrid?.tasks ?? []).filter(
    (task) => task.pageId === currentPageObj?.id,
  );
  const laterArtworkStageIds = useMemo(
    () =>
      new Set(
        [...(pipelineStages ?? []), ...(taskGrid?.stages ?? [])]
          .filter((stage) => ['ink', 'color'].includes(stage.slug?.toLowerCase() ?? ''))
          .map((stage) => stage.id),
      ),
    [pipelineStages, taskGrid?.stages],
  );
  const letteringStageIds = useMemo(
    () =>
      new Set(
        (taskGrid?.stages ?? [])
          .filter((stage) => isLetteringStage(stage, pipelineStages))
          .map((stage) => stage.id),
      ),
    [pipelineStages, taskGrid?.stages],
  );
  const isReviewable = (task: StageTaskDto) =>
    task.status === 'Submitted' || task.status === 'UnderReview' || task.status === 'Approved';
  const isPencilReview = pageTasksForPreview.some(
    (task) =>
      task.pipelineStageId === gate1StageId &&
      (task.status === 'Submitted' || task.status === 'UnderReview'),
  );
  const stagesForPreview = effectiveStages.filter((stage) =>
    isPencilReview
      ? stage.id === gate1StageId
      : !laterArtworkStageIds.has(stage.id) ||
        pageTasksForPreview.some((task) => task.pipelineStageId === stage.id && isReviewable(task)),
  );
  const drawLettering =
    !isPencilReview &&
    pageTasksForPreview.some(
      (task) => isReviewable(task) && letteringStageIds.has(task.pipelineStageId),
    );
  const artOnlyStages = stagesForPreview.filter((stage) => !letteringStageIds.has(stage.id));
  const fullPreviewStages = drawLettering ? artOnlyStages : stagesForPreview;
  const stagesKey = fullPreviewStages.map((s) => `${s.id}:${s.stageOrder}`).join(',');

  const artworkSubmissionKey = pageTasksForPreview
    .map((task) => `${task.id}:${task.attemptCount ?? 0}`)
    .sort()
    .join(',');

  const hasStages = effectiveStages.length > 0;
  const isStagesLoading = !hasStages && (isTaskGridLoading || isPipelineLoading);
  const isStagesError = !hasStages && !isStagesLoading && (isTaskGridError || isPipelineError);

  const stagesError = useMemo(() => {
    if (!isStagesError) return null;
    if (isTaskGridError && isPipelineError) return taskGridError || pipelineError;
    if (isTaskGridError) return taskGridError;
    return pipelineError;
  }, [isStagesError, isTaskGridError, isPipelineError, taskGridError, pipelineError]);

  const handleRetryStages = useCallback(() => {
    if (isTaskGridError && isPipelineError) {
      onRetryTaskGrid();
      onRetryPipeline?.();
    } else if (isTaskGridError) {
      onRetryTaskGrid();
    } else if (isPipelineError) {
      onRetryPipeline?.();
    }
  }, [isTaskGridError, isPipelineError, onRetryTaskGrid, onRetryPipeline]);

  // 1. Nếu là chương Hậu kỳ hoặc đã phát hành: dùng GET /chapters/{chapterId}/pages/{pageId}/edition-art (fetchPageArtBlob)
  const {
    data: editionArtBlob,
    isLoading: isEditionArtLoading,
    isError: isEditionArtError,
    error: editionArtError,
    refetch: refetchEditionArt,
  } = useQuery({
    queryKey: ['chapters', chapter.id, 'pages', currentPageObj?.id, 'edition-art-blob'],
    queryFn: () =>
      chapter.id && currentPageObj?.id
        ? chapterEditionService.fetchPageArtBlob(chapter.id, currentPageObj.id)
        : null,
    enabled: Boolean(isPostProdOrPublished && chapter.id && currentPageObj?.id),
    staleTime: 60 * 1000,
  });

  const [editionArtObjectUrl, setEditionArtObjectUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!editionArtBlob) {
      setEditionArtObjectUrl(null);
      return;
    }
    const url = URL.createObjectURL(editionArtBlob);
    setEditionArtObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [editionArtBlob]);

  // 2. Chương đang sản xuất: lấy ảnh cả trang hoặc ghép ảnh các khung ở công đoạn cao nhất.
  const {
    data: prodArtUrl,
    isLoading: isProdArtLoading,
    isError: isProdArtError,
    error: prodArtError,
    refetch: refetchProdArt,
  } = useQuery({
    queryKey: [
      'chapters',
      chapter.id,
      'pages',
      currentPageObj?.id,
      'prod-artwork',
      stagesKey,
      artworkSubmissionKey,
      drawLettering,
    ],
    queryFn: () =>
      chapter.id && currentPageObj?.id && fullPreviewStages.length > 0
        ? drawLettering
          ? artworkService.fetchPageArtUrl(chapter.id, currentPageObj.id, fullPreviewStages, {
              drawText: true,
            })
          : artworkService.fetchPageArtUrl(chapter.id, currentPageObj.id, fullPreviewStages)
        : null,
    enabled: Boolean(
      !isPostProdOrPublished && chapter.id && currentPageObj?.id && effectiveStages.length > 0,
    ),
    staleTime: 60 * 1000,
  });

  const artUrl = isPostProdOrPublished ? editionArtObjectUrl : prodArtUrl;
  const isArtBlobWaitingUrl = Boolean(
    isPostProdOrPublished && editionArtBlob && !editionArtObjectUrl,
  );
  const isArtLoading = isPostProdOrPublished
    ? isEditionArtLoading || isArtBlobWaitingUrl
    : hasStages
      ? isProdArtLoading
      : isStagesLoading;
  const isArtError = isPostProdOrPublished
    ? isEditionArtError
    : hasStages
      ? isProdArtError
      : isStagesError;
  const artError = isPostProdOrPublished ? editionArtError : hasStages ? prodArtError : stagesError;
  const refetchArt = isPostProdOrPublished
    ? refetchEditionArt
    : hasStages
      ? refetchProdArt
      : handleRetryStages;

  // Lấy danh sách khung cho trang đang xem
  const {
    data: pagePanels = [],
    isLoading: isPanelsLoading,
    isError: isPanelsError,
    refetch: refetchPanels,
  } = useQuery({
    queryKey: ['pages', currentPageObj?.id, 'panels'],
    queryFn: () => (currentPageObj?.id ? panelService.getPanelsByPage(currentPageObj.id) : []),
    enabled: Boolean(currentPageObj?.id),
    staleTime: 60 * 1000,
  });

  const panelNumberMap = useMemo(() => {
    const map = new Map<string, number>();
    if (pagePanels && Array.isArray(pagePanels)) {
      for (const p of pagePanels) {
        if (p.id && typeof p.panelNumber === 'number') {
          map.set(p.id, p.panelNumber);
        }
      }
    }
    return map;
  }, [pagePanels]);

  // 3. Thông tin thành viên workspace để hiện tên người nhận yêu cầu sửa
  const { data: workspaceMembers = [] } = useQuery({
    queryKey: ['workspace-members', workspaceId],
    queryFn: () => (workspaceId ? workspaceService.getMembers(workspaceId) : Promise.resolve([])),
    enabled: Boolean(workspaceId),
    staleTime: 60 * 1000,
  });

  const memberNamesMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of workspaceMembers) {
      const name = m.fullName || m.email || m.userId;
      map.set(m.userId, name);
    }
    return map;
  }, [workspaceMembers]);

  // 4. Các phát hiện nhất quán (BR-21) của chương
  const { data: consistencyFindings = [] } = useQuery<ConsistencyFindingDto[]>({
    queryKey: ['consistency-findings', chapter.id],
    queryFn: () =>
      chapter.id ? assignmentService.getConsistencyFindings(chapter.id) : Promise.resolve([]),
    enabled: Boolean(chapter.id),
    staleTime: 30 * 1000,
  });

  const findingFrameMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!consistencyFindings || !scriptWorkingCopy?.rows) return map;
    for (const f of consistencyFindings) {
      if (f.scriptLineId) {
        const row = scriptWorkingCopy.rows.find((r) => r.key === f.scriptLineId);
        if (row?.panel != null && row.panel > 0) {
          map.set(f.id, row.panel);
        }
      }
    }
    return map;
  }, [consistencyFindings, scriptWorkingCopy?.rows]);

  const currentPageFindings = useMemo(() => {
    if (!consistencyFindings || consistencyFindings.length === 0) return [];
    const OPEN_FINDINGS = ['Open', 'Confirmed', 'NeedsClarification'];
    const open = consistencyFindings.filter((f) => OPEN_FINDINGS.includes(String(f.status)));
    if (!currentPageObj || !scriptWorkingCopy?.rows) return open;
    return open.filter((f) => {
      if (!f.scriptLineId) return true;
      const row = scriptWorkingCopy.rows.find((r) => r.key === f.scriptLineId);
      if (!row || row.page == null) return true;
      return row.page === currentPageObj.pageNumber;
    });
  }, [consistencyFindings, currentPageObj, scriptWorkingCopy?.rows]);

  // 5. Bản đồ lần thử/attempt của từng ô
  const taskAttemptMap = useMemo(() => {
    const map = new Map<string, number>();
    if (taskGrid?.tasks) {
      for (const t of taskGrid.tasks) {
        if (t.attemptCount != null && t.attemptCount > 0) {
          map.set(t.id, t.attemptCount);
        }
      }
    }
    return map;
  }, [taskGrid?.tasks]);

  // Bản đồ số lượng CR đang mở (Open + Resolved) theo từng panelId
  const panelOpenCrMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!changeRequests) return map;
    for (const cr of changeRequests) {
      const s = String(cr.status);
      if (cr.panelId && (s === 'Open' || s === 'Resolved')) {
        map.set(cr.panelId, (map.get(cr.panelId) || 0) + 1);
      }
    }
    return map;
  }, [changeRequests]);

  // Lập bản đồ taskGrid.tasks theo pageId
  const tasksByPageId = useMemo(() => {
    const map = new Map<string, StageTaskDto[]>();
    if (!taskGrid?.tasks) return map;
    for (const task of taskGrid.tasks) {
      if (!task.pageId) continue;
      const list = map.get(task.pageId) || [];
      list.push(task);
      map.set(task.pageId, list);
    }
    return map;
  }, [taskGrid]);

  // Ghép ChangeRequest theo trang: ưu tiên cr.pageId trước, rồi stageTaskId, rồi panelId
  const changeRequestsByPageId = useMemo(() => {
    const map = new Map<string, ChangeRequestDto[]>();
    for (const p of realPages) {
      map.set(p.id, []);
    }
    if (!changeRequests || changeRequests.length === 0) return map;

    // Quan hệ flaggedPanelIds -> pageId
    const panelToPageMap = new Map<string, string>();
    if (taskGrid?.tasks) {
      for (const task of taskGrid.tasks) {
        if (task.pageId && task.flaggedPanelIds) {
          for (const pid of task.flaggedPanelIds) {
            panelToPageMap.set(pid, task.pageId);
          }
        }
      }
    }

    for (const cr of changeRequests) {
      let targetPageId: string | undefined;

      // 1. Ưu tiên cr.pageId trước: nếu có giá trị nhưng không thuộc danh sách trang thì KHÔNG thử ghép bằng cách khác
      if (cr.pageId) {
        if (map.has(cr.pageId)) {
          targetPageId = cr.pageId;
        }
      } else {
        // 2. Không có cr.pageId thì mới dùng stageTaskId
        if (cr.stageTaskId && taskGrid?.tasks) {
          const matchedTask = taskGrid.tasks.find((task) => task.id === cr.stageTaskId);
          if (matchedTask?.pageId && map.has(matchedTask.pageId)) {
            targetPageId = matchedTask.pageId;
          }
        }

        // 3. Khớp qua panelId (khung của trang)
        if (!targetPageId && cr.panelId && panelToPageMap.has(cr.panelId)) {
          targetPageId = panelToPageMap.get(cr.panelId);
        }
      }

      // Phiếu không xác định được trang thì không gán cho trang nào
      if (targetPageId && map.has(targetPageId)) {
        map.get(targetPageId)!.push(cr);
      }
    }
    return map;
  }, [realPages, changeRequests, taskGrid?.tasks]);

  // Trạng thái cho từng trang trong dải số trang
  const pagesStatusList: PageReviewStatusResult[] = useMemo(() => {
    return computePagesReviewStatus({
      pages: realPages,
      tasks: taskGrid?.tasks || [],
      changeRequests: changeRequests || [],
      gate1StageId,
    });
  }, [realPages, taskGrid?.tasks, changeRequests, gate1StageId]);

  const currentPageStatus = useMemo(() => {
    if (!currentPageObj) {
      return {
        status: 'todo' as const,
        isGate1Review: false,
        openCrCount: 0,
        pageNumber: activePage,
      };
    }
    const idx = realPages.findIndex((p) => p.id === currentPageObj.id);
    return (
      pagesStatusList[idx] || {
        status: 'todo' as const,
        isGate1Review: false,
        openCrCount: 0,
        pageNumber: currentPageObj.pageNumber,
      }
    );
  }, [currentPageObj, realPages, pagesStatusList, activePage]);

  // Chỉ coi là V2 khi chương ở Sản xuất và có bằng chứng thật từ assignment V2
  const isV2Chapter = useMemo(() => {
    if (currentPhase !== 'production') return false;
    if (isTaskGridLoading || isTaskGridError || !taskGrid) return false;
    const activeTasks = (taskGrid.tasks || []).filter((t) => t.status !== 'Cancelled');
    return activeTasks.length === 0 && Boolean(hasV2Evidence || v2LegacyTaskUrl);
  }, [currentPhase, isTaskGridLoading, isTaskGridError, taskGrid, hasV2Evidence, v2LegacyTaskUrl]);

  // Không có ô và không có bằng chứng V2 thì ghi "Chương chưa có việc sản xuất" và chỉ xem
  const isNoProductionTasks = useMemo(() => {
    if (currentPhase !== 'production') return false;
    if (isTaskGridLoading || isTaskGridError || !taskGrid) return false;
    const activeTasks = (taskGrid.tasks || []).filter((t) => t.status !== 'Cancelled');
    return activeTasks.length === 0 && !hasV2Evidence && !v2LegacyTaskUrl;
  }, [currentPhase, isTaskGridLoading, isTaskGridError, taskGrid, hasV2Evidence, v2LegacyTaskUrl]);

  // Ghi chú trang (Producer gửi Editor): cùng query key với tab Đọc của Producer
  const commentsSeriesId = chapter.seriesId || seriesId || '';
  const {
    data: pageComments = [],
    isLoading: isCommentsLoading,
    isError: isCommentsError,
    refetch: refetchComments,
  } = useQuery({
    queryKey: ['series', commentsSeriesId, 'pageComments', chapter.id],
    queryFn: () => pageCommentService.listBySeries(commentsSeriesId, { chapterId: chapter.id }),
    enabled: Boolean(commentsSeriesId && chapter.id),
  });

  const canManagePageNotes = ['EDITOR', '4', 'PRODUCER', '1'].includes(
    String(workspaceRole ?? '').toUpperCase(),
  );

  const openCommentCountByPageId = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of pageComments) {
      if (c.pageId && c.status === 'Open') map.set(c.pageId, (map.get(c.pageId) ?? 0) + 1);
    }
    return map;
  }, [pageComments]);

  const currentPageComments = useMemo(
    () => (currentPageObj ? pageComments.filter((c) => c.pageId === currentPageObj.id) : []),
    [pageComments, currentPageObj],
  );

  // Trang chờ duyệt tiếp theo (tính theo số trang và quay vòng qua findNextReviewPage)
  const nextReviewPage = useMemo(() => {
    if (isReviewDataPending || !currentPageObj) return undefined;
    return findNextReviewPage(realPages, currentPageObj.pageNumber, (p) => {
      const idx = realPages.findIndex((rp) => rp.id === p.id);
      return pagesStatusList[idx]?.status === 'review';
    });
  }, [realPages, currentPageObj, pagesStatusList, isReviewDataPending]);

  // Lấy kịch bản của đúng trang hiện tại
  const currentPageScriptRows = useMemo(() => {
    if (!scriptWorkingCopy?.rows || !currentPageObj) return [];
    return scriptWorkingCopy.rows.filter((r) => r.page === currentPageObj.pageNumber);
  }, [scriptWorkingCopy?.rows, currentPageObj]);

  // Các yêu cầu sửa của trang hiện tại
  const currentPageCrs = useMemo(() => {
    if (!currentPageObj) return [];
    return changeRequestsByPageId.get(currentPageObj.id) || [];
  }, [currentPageObj, changeRequestsByPageId]);

  const currentPageTasks = useMemo(() => {
    if (!currentPageObj) return [];
    return tasksByPageId.get(currentPageObj.id) || [];
  }, [currentPageObj, tasksByPageId]);

  const currentPageV3ReworkTasks = useMemo(() => {
    return currentPageTasks.filter(
      (t) =>
        t.status === 'ReworkRequired' &&
        !currentPageCrs.some((cr) => {
          const s = String(cr.status);
          return s === 'Open' && cr.stageTaskId === t.id;
        }),
    );
  }, [currentPageTasks, currentPageCrs]);

  const totalPageOpenCount = currentPageStatus.openCrCount;
  const isPublished = currentPhase === 'published';

  // Nút duyệt chỉ bị khoá khi còn phiếu Open (hoặc ô ReworkRequired chưa có phiếu Open) trên trang;
  // phiếu Resolved (Đã nộp lại) được BE tự động xác minh (Verified) khi duyệt (REV-02).
  const approvalBlockingCrCount = useMemo(() => {
    const deferredArtworkTasks = new Set(
      currentPageTasks
        .filter((task) => laterArtworkStageIds.has(task.pipelineStageId) && !isReviewable(task))
        .map((task) => task.id),
    );
    const openCrs = currentPageCrs.filter((cr) => {
      if (deferredArtworkTasks.has(cr.stageTaskId ?? '')) return false;
      return String(cr.status) === 'Open';
    });
    return (
      openCrs.length +
      currentPageV3ReworkTasks.filter((task) => !deferredArtworkTasks.has(task.id)).length
    );
  }, [currentPageCrs, currentPageTasks, currentPageV3ReworkTasks, laterArtworkStageIds]);

  const letteringOpenCrCount = useMemo(() => {
    const letteringTaskIds = new Set(
      currentPageTasks
        .filter((task) => letteringStageIds.has(task.pipelineStageId))
        .map((task) => task.id),
    );
    const openLetteringCrs = currentPageCrs.filter((cr) => {
      if (String(cr.status) !== 'Open') return false;
      const crTaskId = cr.stageTaskId ?? '';
      return cr.layer === 'Lettering' || letteringTaskIds.has(crTaskId);
    });
    const reworkLetteringWithoutCr = currentPageV3ReworkTasks.filter((task) =>
      letteringStageIds.has(task.pipelineStageId),
    );
    return openLetteringCrs.length + reworkLetteringWithoutCr.length;
  }, [currentPageCrs, currentPageTasks, currentPageV3ReworkTasks, letteringStageIds]);

  // Cổng duyệt của trang đang mở: Pencil (bố cục) hoặc Final (Ink · Color · Letter).
  // Bản dịch duyệt ở tab riêng.
  const pencilTask = currentPageTasks.find(
    (task) => task.pipelineStageId === gate1StageId && task.status !== 'Cancelled',
  );
  const reviewGate: 'pencil' | 'final' = currentPageStatus.isGate1Review
    ? 'pencil'
    : currentPageStatus.status === 'review' || !pencilTask || pencilTask.status === 'Approved'
      ? 'final'
      : 'pencil';
  const gateState: 'awaiting' | 'rework' | 'notSubmitted' | 'done' =
    currentPageStatus.status === 'review'
      ? 'awaiting'
      : currentPageStatus.status === 'rework'
        ? 'rework'
        : currentPageStatus.status === 'done'
          ? 'done'
          : 'notSubmitted';
  // Trang chưa nộp (hoặc đã duyệt xong) thì không có gì để yêu cầu sửa hay duyệt.
  const hasSubmission = gateState === 'awaiting' || gateState === 'rework';
  const gateDescKey = `${reviewGate}${gateState.charAt(0).toUpperCase()}${gateState.slice(1)}`;
  const gateDesc = t(`production.review.gate.desc.${gateDescKey}`);

  // Luồng duyệt trang V3
  const stageReview = useStageTaskPageReview({
    chapterId: chapter.id,
    pageId: currentPageObj?.id || null,
    pageNumber: currentPageObj?.pageNumber || activePage,
    workspaceId,
    seriesId,
    currentUserId,
    isMeLoading,
    isMeError,
    onRetryMe,
    workspaceRole,
    activeTab: 'review',
    chapterPhase: currentPhase,
    taskGrid,
    isTaskGridLoading,
    isTaskGridError,
    pipelineStages,
    gate1StageId,
    isGate1Review: currentPageStatus.isGate1Review,
    openCrCount: approvalBlockingCrCount,
    letteringOpenCrCount,
    isCrLoading,
    isCrError,
    panels: pagePanels,
    isPanelsLoading,
    isPanelsError,
    allPages: realPages,
    isPageWaitingReview: (p) => {
      const idx = realPages.findIndex((rp) => rp.id === p.id);
      return pagesStatusList[idx]?.status === 'review';
    },
    onPageChange,
  });

  const isOtherEditorReviewing =
    stageReview.approvalBlockReason?.code === 'HELD_BY_OTHER' ||
    stageReview.requestChangesBlockReason?.code === 'HELD_BY_OTHER';
  const canReview =
    stageReview.isEditor &&
    currentPhase === 'production' &&
    !isPublished &&
    !isOtherEditorReviewing &&
    !isV2Chapter &&
    !isNoProductionTasks;

  // Chế độ xem ảnh trang (?view=full|art|compare), giữ khi đổi trang
  const [searchParams, setSearchParams] = useSearchParams();
  const rawView = searchParams.get('view');
  const requestedView: PageViewMode = rawView === 'art' || rawView === 'compare' ? rawView : 'full';

  const sketchStage = useMemo(
    () => effectiveStages.find((st) => st.id === gate1StageId) ?? null,
    [effectiveStages, gate1StageId],
  );
  const isSketchApproved = Boolean(
    sketchStage &&
    currentPageTasks.some(
      (task) => task.pipelineStageId === sketchStage.id && task.status === 'Approved',
    ),
  );
  const canUseProductionModes = !isPostProdOrPublished && hasStages;
  // Duyệt phác thảo chỉ xem bố cục: trang chưa có chữ, SFX hay bản phác thảo đã duyệt để so.
  const showViewModes = canUseProductionModes && !isPencilReview;
  const viewMode: PageViewMode =
    !showViewModes ||
    (requestedView === 'compare' && !isSketchApproved) ||
    (requestedView === 'art' && letteringStageIds.size === 0)
      ? 'full'
      : requestedView;

  const setViewMode = (mode: string) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (mode === 'full') next.delete('view');
        else next.set('view', mode);
        return next;
      },
      { replace: true },
    );

  const [sfxOnlyPref, setSfxOnly] = useState(false);
  const sfxOnly = sfxOnlyPref && showViewModes;
  // Trả sửa lớp Chữ: chọn đúng bóng thoại trên ảnh trang (dùng chung snapshot với bộ lọc SFX)
  const canPickBalloons =
    canReview &&
    hasSubmission &&
    viewMode !== 'compare' &&
    stageReview.selectedLayer === 'Lettering';
  const sfxElementsQuery = useQuery({
    queryKey: ['pages', currentPageObj?.id, 'elements', 'review-overlay'],
    queryFn: async () => {
      const id = currentPageObj!.id;
      const [snapshot, page] = await Promise.all([
        elementService.fetchPageSnapshot(id),
        pageService.getPageById(id),
      ]);
      return {
        elements: snapshot.elements ?? [],
        width: page.widthPx || 1200,
        height: page.heightPx || 1800,
      };
    },
    enabled: Boolean((sfxOnly || canPickBalloons) && currentPageObj?.id),
    staleTime: 30 * 1000,
  });

  const artOnlyQuery = useQuery({
    queryKey: [
      'chapters',
      chapter.id,
      'pages',
      currentPageObj?.id,
      'prod-artwork',
      artOnlyStages.map((st) => st.id).join(','),
      artworkSubmissionKey,
    ],
    queryFn: () =>
      chapter.id && currentPageObj?.id
        ? artworkService.fetchPageArtUrl(chapter.id, currentPageObj.id, artOnlyStages)
        : null,
    enabled: Boolean(viewMode === 'art' && currentPageObj?.id && artOnlyStages.length > 0),
    staleTime: 60 * 1000,
  });

  const sketchQuery = useQuery({
    queryKey: [
      'chapters',
      chapter.id,
      'pages',
      currentPageObj?.id,
      'sketch',
      sketchStage?.id,
      artworkSubmissionKey,
    ],
    queryFn: () =>
      chapter.id && currentPageObj?.id && sketchStage
        ? artworkService.fetchPageArtUrl(chapter.id, currentPageObj.id, [sketchStage])
        : null,
    enabled: Boolean(viewMode === 'compare' && currentPageObj?.id && sketchStage),
    staleTime: 60 * 1000,
  });

  const viewModeOptions = [
    { id: 'full', label: t('production.review.viewMode.full', 'Tranh + chữ') },
    {
      id: 'art',
      label: t('production.review.viewMode.art', 'Chỉ tranh'),
      disabled: letteringStageIds.size === 0,
      title:
        letteringStageIds.size === 0
          ? t('production.review.viewMode.noLettering', 'Pipeline không có công đoạn chữ')
          : undefined,
    },
    {
      id: 'compare',
      label: t('production.review.viewMode.compare', 'So với phác thảo'),
      disabled: !isSketchApproved,
      title: !isSketchApproved
        ? t('production.review.viewMode.noSketch', 'Chưa có phác thảo đã duyệt cho trang này')
        : undefined,
    },
  ];

  const displayedArtUrl = viewMode === 'art' ? artOnlyQuery.data : artUrl;
  const isDisplayedArtLoading =
    viewMode === 'art'
      ? artOnlyQuery.isLoading
      : isArtLoading || (viewMode === 'compare' && sketchQuery.isLoading);
  const displayedArtError =
    viewMode === 'art'
      ? artOnlyQuery.error
      : isArtError
        ? (artError ?? true)
        : viewMode === 'compare'
          ? sketchQuery.error
          : null;
  const retryDisplayedArt =
    viewMode === 'art'
      ? artOnlyQuery.refetch
      : viewMode === 'compare' && !isArtError
        ? sketchQuery.refetch
        : refetchArt;
  const canMarkRegion =
    canReview && hasSubmission && !stageReview.isSubmitting && viewMode !== 'compare';

  const isDirty = stageReview.isDirty;
  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [onDirtyChange, isDirty]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  // Phím tắt: ←/K trang trước, →/J trang sau, N trang chờ duyệt tiếp, 1/2/3 chế độ xem.
  // Đổi trang đi qua onPageChange nên vẫn hỏi khi còn nháp.
  const shortcutHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  shortcutHandlerRef.current = (e: KeyboardEvent) => {
    if (e.isComposing || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target instanceof HTMLElement ? e.target : null;
    if (
      target &&
      (target.isContentEditable ||
        target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]'))
    ) {
      return;
    }
    if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;

    const key = e.key.toLowerCase();
    if ((key === 'arrowleft' || key === 'k') && prevPage) {
      e.preventDefault();
      onPageChange(prevPage.pageNumber);
    } else if ((key === 'arrowright' || key === 'j') && nextPage) {
      e.preventDefault();
      onPageChange(nextPage.pageNumber);
    } else if (key === 'n' && nextReviewPage) {
      e.preventDefault();
      onPageChange(nextReviewPage);
    } else if (showViewModes && (key === '1' || key === '2' || key === '3')) {
      const option = viewModeOptions[Number(key) - 1];
      if (option && !option.disabled) {
        e.preventDefault();
        setViewMode(option.id);
      }
    }
  };
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => shortcutHandlerRef.current(e);
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Vùng khoanh: vùng nháp + vùng của phiếu đã có trên trang
  const [activeRegionId, setActiveRegionId] = useState<string | null>(null);
  const [regionError, setRegionError] = useState<string | null>(null);
  const panelNumberById = useMemo(
    () => new Map((pagePanels ?? []).map((p) => [p.id, p.panelNumber])),
    [pagePanels],
  );
  const canvasRegions = useMemo<CanvasRegion[]>(() => {
    const crRegions: CanvasRegion[] = currentPageCrs.flatMap((cr) => {
      const box = parseRegion(cr.regionJson);
      if (!box) return [];
      const num = cr.panelId ? panelNumberById.get(cr.panelId) : undefined;
      return [
        {
          id: `cr-${cr.id}`,
          box,
          label: num != null ? `K${num}` : '!',
          kind: String(cr.status) as CanvasRegion['kind'],
        },
      ];
    });
    const draftRegions: CanvasRegion[] = stageReview.regions.map((r) => ({
      id: r.id,
      box: r.box,
      label: `K${panelNumberById.get(r.panelId) ?? '?'}`,
      kind: 'draft',
    }));
    return [...crRegions, ...draftRegions];
  }, [currentPageCrs, stageReview.regions, panelNumberById]);

  // Bấm khung ngay sau khi vẽ vùng không được bỏ chọn khung vừa gắn
  const lastDrawAtRef = React.useRef(0);
  const findPanelAt = (box: Box) => {
    const cx = (box.x + box.w / 2) * 100;
    const cy = (box.y + box.h / 2) * 100;
    return (pagePanels ?? []).find((p) => {
      if (!isValidBoundingBox(p.boundingBox)) return false;
      const b = parseBoundingBox(p.boundingBox);
      return (
        cx >= b.percentX &&
        cx <= b.percentX + b.percentW &&
        cy >= b.percentY &&
        cy <= b.percentY + b.percentH
      );
    });
  };
  const handleRegionDrawn = (box: Box) => {
    lastDrawAtRef.current = Date.now();
    const panel = findPanelAt(box);
    if (!panel) {
      setRegionError(
        t('production.review.regionOutsidePanel', 'Vùng khoanh phải nằm trong một khung'),
      );
      return;
    }
    setRegionError(null);
    stageReview.onAddRegion(panel.id, box);
  };
  const pageBalloons = useMemo(
    () =>
      canPickBalloons && sfxElementsQuery.data
        ? reviewBalloons(
            sfxElementsQuery.data.elements,
            sfxElementsQuery.data.width,
            sfxElementsQuery.data.height,
          )
        : [],
    [canPickBalloons, sfxElementsQuery.data],
  );
  const pickedBalloonIds = useMemo(
    () =>
      new Set(
        pageBalloons
          .filter((b) => stageReview.regions.some((r) => isSameBox(r.box, b.box)))
          .map((b) => b.id),
      ),
    [pageBalloons, stageReview.regions],
  );
  // Bóng được chọn thành một vùng khoanh trùng khung bóng, gắn vào khung tranh chứa bóng (BR-39: panelId bắt buộc)
  const handlePickBalloon = (balloon: ReviewBalloon) => {
    const existing = stageReview.regions.find((r) => isSameBox(r.box, balloon.box));
    if (existing) {
      stageReview.onRemoveRegion(existing.id);
      return;
    }
    const panel =
      (balloon.panelId && (pagePanels ?? []).find((p) => p.id === balloon.panelId)) ||
      findPanelAt(balloon.box);
    if (!panel) {
      setRegionError(
        t('production.review.balloonPick.outsidePanel', 'Bóng thoại không nằm trong khung nào'),
      );
      return;
    }
    setRegionError(null);
    lastDrawAtRef.current = Date.now();
    stageReview.onAddRegion(panel.id, balloon.box);
  };
  const handleSelectPanelFromCanvas = (panelId: string) => {
    if (Date.now() - lastDrawAtRef.current < 300) return;
    stageReview.onSelectPanel(panelId);
  };

  const reviewerNotice = useMemo(() => {
    if (!isOtherEditorReviewing) return null;
    const blockReason =
      stageReview.approvalBlockReason?.code === 'HELD_BY_OTHER'
        ? stageReview.approvalBlockReason
        : stageReview.requestChangesBlockReason;
    if (blockReason?.params?.reviewerName) {
      return t(
        'production.review.reviewerIsReviewingPage',
        { name: blockReason.params.reviewerName },
        `${blockReason.params.reviewerName} đang duyệt trang này`,
      );
    }
    return t('production.review.otherReviewer', 'Người khác đang duyệt');
  }, [
    isOtherEditorReviewing,
    stageReview.approvalBlockReason,
    stageReview.requestChangesBlockReason,
    t,
  ]);

  const getStatusToken = (status: PageReviewStatusResult['status'], isGate1: boolean) => {
    if (status === 'done') return taskStatusTokens.done;
    if (status === 'rework') return taskStatusTokens.fix;
    if (status === 'review') {
      if (isGate1) {
        return {
          ...taskStatusTokens.review,
          defaultLabel: t('production.review.gate1ReviewLabel', 'Chờ duyệt bố cục'),
          dot: 'bg-orange-500 dark:bg-orange-400',
          chip: 'bg-studio-accent-soft text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/60',
        };
      }
      return taskStatusTokens.review;
    }
    if (status === 'inProgress') return taskStatusTokens.doing;
    return taskStatusTokens.todo;
  };

  if (isPagesLoading) {
    return (
      <div className='p-6 space-y-4' data-testid='review-tab-loading'>
        <Skeleton className='h-10 w-full rounded-lg' />
        <Skeleton className='h-96 w-full rounded-xl' />
      </div>
    );
  }

  if (isPagesError) {
    return (
      <div className='p-6' data-testid='pages-error'>
        <Alert
          tone='danger'
          title={t('production.review.errorPagesTitle', 'Không thể tải danh sách trang')}
          action={
            onRetryPages && (
              <button
                type='button'
                onClick={onRetryPages}
                className='text-xs font-bold underline hover:no-underline'
              >
                {t('production.retry', 'Thử lại')}
              </button>
            )
          }
        >
          {pagesError instanceof Error
            ? pagesError.message
            : typeof pagesError === 'string'
              ? pagesError
              : t('common.errorOccurred', 'Đã có lỗi xảy ra.')}
        </Alert>
      </div>
    );
  }

  if (totalPages === 0) {
    return (
      <div className='p-6' data-testid='empty-pages'>
        <EmptyState
          title={t('production.review.emptyPagesTitle', 'Chương chưa có trang nào')}
          description={t(
            'production.review.emptyPagesDesc',
            'Chương này chưa được tạo trang hoặc chưa nạp danh sách trang từ hệ thống.',
          )}
        />
      </div>
    );
  }

  const currentToken = getStatusToken(currentPageStatus.status, currentPageStatus.isGate1Review);

  return (
    <div className='space-y-4'>
      {/* Một hàng điều hướng trang: ‹ dải số trang › · trạng thái trang · trang chờ duyệt tiếp */}
      <div className='flex flex-wrap items-center justify-between gap-2.5'>
        <div className='flex min-w-0 items-center gap-1.5'>
          <button
            type='button'
            disabled={!prevPage}
            onClick={() => prevPage && onPageChange(prevPage.pageNumber)}
            aria-keyshortcuts='ArrowLeft K'
            aria-label={t('production.review.prevPage', 'Trang trước')}
            title={t('production.review.prevPage', 'Trang trước')}
            className='focus-ring inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-studio-line-soft dark:border-stone-700 text-studio-ink-muted dark:text-stone-300 hover:bg-studio-paper-warm dark:hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-40'
          >
            <ChevronLeft className='size-4' aria-hidden='true' />
          </button>
          <div
            className='flex min-w-0 items-center gap-1.5 overflow-x-auto py-1.5 pstrip'
            role='region'
            aria-label={t('production.review.pageStripAria', 'Dải số trang')}
          >
            {pagesStatusList.map((stInfo) => {
              const pNum = stInfo.pageNumber;
              const isSelected = pNum === currentPageObj?.pageNumber;
              const token = getStatusToken(stInfo.status, stInfo.isGate1Review);

              const isDataPending = isReviewDataPending;
              const stripPageId = realPages.find((p) => p.pageNumber === pNum)?.id;
              const openNotes = stripPageId ? (openCommentCountByPageId.get(stripPageId) ?? 0) : 0;
              const notesText =
                openNotes > 0
                  ? t(
                      'production.review.pageNotes.stripOpen',
                      { count: openNotes },
                      ` · ${openNotes} ghi chú mở`,
                    )
                  : '';
              const crText =
                !isDataPending && stInfo.openCrCount > 0
                  ? t(
                      'production.review.pageStripCr',
                      { count: stInfo.openCrCount },
                      ` · ${stInfo.openCrCount} yêu cầu sửa`,
                    )
                  : '';

              const statusText = isReviewDataLoading
                ? t('production.loading', 'Đang tải...')
                : isReviewDataError
                  ? t('production.review.unknownStatus', 'Chưa rõ')
                  : stInfo.isGate1Review
                    ? t('production.review.gate1ReviewLabel', 'Chờ duyệt bố cục')
                    : t(token.labelKey, token.defaultLabel);

              const tooltipText = t(
                'production.review.pageTooltip',
                { page: pNum, status: statusText, crText: `${crText}${notesText}` },
                `Trang ${pNum} · ${statusText}${crText}${notesText}`,
              );

              return (
                <button
                  key={pNum}
                  type='button'
                  onClick={() => onPageChange(pNum)}
                  aria-current={isSelected ? 'page' : undefined}
                  aria-label={`${t(
                    'production.review.pageAria',
                    { page: pNum, status: statusText },
                    `Trang ${pNum} ${statusText}`,
                  )}${notesText}`}
                  title={tooltipText}
                  className={cn(
                    'relative flex flex-col items-center justify-between size-9 rounded-lg border text-xs font-bold shrink-0 transition-all cursor-pointer p-1',
                    isSelected
                      ? 'border-orange-500 bg-studio-paper-pure dark:bg-stone-900 ring-2 ring-orange-200/60 dark:ring-orange-950/60 text-studio-ink dark:text-stone-100 shadow-xs'
                      : 'border-studio-line-soft dark:border-stone-800 bg-studio-paper-warm/60 dark:bg-stone-800/60 hover:bg-studio-paper-pure dark:hover:bg-studio-paper-pure text-studio-ink-muted dark:text-stone-400',
                  )}
                >
                  <span>{pNum}</span>
                  {openNotes > 0 && (
                    <span
                      className='absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 rounded-full bg-amber-500 dark:bg-amber-600 text-white text-xs leading-4 font-bold'
                      data-testid={`page-strip-notes-${pNum}`}
                      aria-hidden='true'
                    >
                      {openNotes}
                    </span>
                  )}
                  <span
                    className={cn(
                      'h-1 w-full rounded-full',
                      isDataPending ? 'bg-stone-300 dark:bg-stone-700' : token.dot,
                    )}
                    aria-hidden='true'
                  />
                </button>
              );
            })}
          </div>
          <button
            type='button'
            disabled={!nextPage}
            onClick={() => nextPage && onPageChange(nextPage.pageNumber)}
            aria-keyshortcuts='ArrowRight J'
            aria-label={t('production.review.nextPage', 'Trang sau')}
            title={t('production.review.nextPage', 'Trang sau')}
            className='focus-ring inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-studio-line-soft dark:border-stone-700 text-studio-ink-muted dark:text-stone-300 hover:bg-studio-paper-warm dark:hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-40'
          >
            <ChevronRight className='size-4' aria-hidden='true' />
          </button>
          <span className='sr-only'>
            {t(
              'production.review.pageIndicator',
              { page: currentPageObj?.pageNumber },
              `Trang ${currentPageObj?.pageNumber}`,
            )}
          </span>
          {isReviewDataLoading ? (
            <Skeleton className='h-5 w-16 rounded-full' />
          ) : isReviewDataError ? (
            <Badge tone='neutral' size='sm'>
              {t('production.review.unknownStatus', 'Chưa rõ')}
            </Badge>
          ) : isV2Chapter ? (
            <Badge tone='neutral' size='sm'>
              {t('production.review.legacyVersion', 'Phân công cũ')}
            </Badge>
          ) : currentPageStatus.status === 'review' ? (
            <span
              className={cn(
                'whitespace-nowrap px-2 py-0.5 rounded-full text-xs font-medium border',
                currentToken.chip,
              )}
            >
              {currentPageStatus.isGate1Review
                ? t('production.review.gate1ReviewLabel', 'Chờ duyệt bố cục')
                : t(currentToken.labelKey, currentToken.defaultLabel)}
            </span>
          ) : null}

          {currentPageAiFlags.hasAiInFinal && (
            <Badge
              tone='ai'
              size='sm'
              icon={<Sparkles aria-hidden='true' />}
              data-testid='review-page-ai-final-badge'
            >
              {t('review.scrollReview.page.pageAiFinalBadge')}
            </Badge>
          )}
          {currentPageAiFlags.hasUneditedAi && (
            <Badge
              tone='warning'
              size='sm'
              icon={<AlertTriangle aria-hidden='true' />}
              data-testid='review-page-ai-unedited-badge'
              title={t('review.scrollReview.page.pageUneditedAiTitle')}
            >
              {t('review.scrollReview.page.pageUneditedAiBadge')}
            </Badge>
          )}
          {(currentPageAiFlags.hasAiInFinal || currentPageAiFlags.hasUneditedAi) &&
            commentsSeriesId &&
            pagePanels.length > 0 && (
              <button
                type='button'
                data-testid='review-ai-version-graph-btn'
                onClick={() =>
                  setAiGraphPanelId(stageReview.selectedPanelIds[0] ?? pagePanels[0].id)
                }
                className='focus-ring inline-flex cursor-pointer items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 text-xs font-semibold text-violet-800 hover:bg-violet-100'
              >
                <GitBranch className='h-3.5 w-3.5' aria-hidden='true' />
                {t('review.scrollReview.page.openAiVersionGraphBtn')}
              </button>
            )}

          <span
            className='inline-flex text-studio-ink-faint dark:text-stone-500'
            title={t(
              'production.review.shortcutsHint',
              'Phím tắt: ←/→ hoặc K/J đổi trang · N trang chờ duyệt tiếp · 1/2/3 chế độ xem',
            )}
            aria-label={t(
              'production.review.shortcutsHint',
              'Phím tắt: ←/→ hoặc K/J đổi trang · N trang chờ duyệt tiếp · 1/2/3 chế độ xem',
            )}
            role='img'
          >
            <Keyboard className='w-4 h-4' aria-hidden='true' />
          </span>
        </div>

        {nextReviewPage && (
          <Button
            variant='secondary'
            size='sm'
            onClick={() => onPageChange(nextReviewPage)}
            aria-keyshortcuts='N'
            className='bg-studio-accent-soft dark:bg-orange-950/30 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800 hover:bg-orange-100 dark:hover:bg-orange-900/40 transition-colors'
          >
            {t(
              'production.review.nextReviewPage',
              { page: nextReviewPage },
              `Trang chờ duyệt tiếp: Tr.${nextReviewPage} ›`,
            )}
            <kbd
              aria-hidden='true'
              className='ml-1.5 rounded border border-studio-line dark:border-stone-600 bg-studio-paper-warm dark:bg-stone-800 px-1 font-mono text-xs font-normal text-studio-ink-subtle dark:text-stone-400'
            >
              N
            </kbd>
          </Button>
        )}
      </div>

      {stageReview.aiMarksConflict && (
        <div data-testid='review-ai-marks-409-banner'>
          <Alert
            tone='warning'
            title={t('production.review.aiMarksConflictTitle')}
            action={
              <Button
                variant='secondary'
                size='sm'
                data-testid='review-ai-marks-409-link'
                onClick={() => setAiMarksModalOpen(true)}
              >
                <Sparkles className='h-3.5 w-3.5 text-violet-600' aria-hidden='true' />
                {t('production.review.openAiMarks')}
              </Button>
            }
          >
            {stageReview.aiMarksConflict}
          </Alert>
        </div>
      )}

      {currentPhase === 'production' &&
        hasStages &&
        !isV2Chapter &&
        !isNoProductionTasks &&
        !isReviewDataPending && (
          <div
            className='flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-studio-line-soft dark:border-stone-800 bg-studio-paper-pure dark:bg-studio-paper-pure px-3 py-2'
            data-testid='review-gate-header'
            data-gate={reviewGate}
            data-gate-state={gateState}
          >
            <ol
              className='flex items-center gap-1.5 text-xs font-semibold'
              aria-label={t('production.review.gate.aria')}
            >
              {(['pencil', 'final'] as const).map((gate, idx) => {
                const isActive = gate === reviewGate;
                const isDone =
                  (gate === 'pencil' && reviewGate === 'final') ||
                  (gate === 'final' && gateState === 'done');
                return (
                  <li key={gate} className='flex items-center gap-1.5'>
                    {idx > 0 && (
                      <ChevronRight
                        className='size-3.5 text-studio-ink-faint dark:text-stone-600'
                        aria-hidden='true'
                      />
                    )}
                    <span
                      aria-current={isActive ? 'step' : undefined}
                      className={cn(
                        'inline-flex items-center gap-1',
                        isDone
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : isActive
                            ? 'text-studio-accent-text'
                            : 'font-medium text-studio-ink-faint dark:text-stone-500',
                      )}
                    >
                      {isDone && <Check className='size-3.5' aria-hidden='true' />}
                      {t(`production.review.gate.${gate}`)}
                    </span>
                  </li>
                );
              })}
            </ol>
            {/* Khi trang chưa nộp hoặc đã duyệt xong, khung bên phải đã ghi đúng câu này. */}
            {gateState !== 'done' && gateState !== 'notSubmitted' && (
              <p className='text-xs text-studio-ink-muted dark:text-stone-400'>{gateDesc}</p>
            )}
          </div>
        )}

      {/* Cảnh báo lỗi lưới sản xuất kèm nút thử lại */}
      {isTaskGridError && (
        <div data-testid='taskgrid-error'>
          <Alert
            tone='danger'
            title={t('production.review.taskGridErrorTitle', 'Không thể tải lưới sản xuất')}
            action={
              <button
                type='button'
                onClick={onRetryTaskGrid}
                className='text-xs font-bold underline hover:no-underline'
              >
                {t('production.retry', 'Thử lại')}
              </button>
            }
          >
            {taskGridError instanceof Error
              ? taskGridError.message
              : typeof taskGridError === 'string'
                ? taskGridError
                : t(
                    'production.review.taskGridErrorDesc',
                    'Lỗi tải lưới công việc. Thử lại.',
                  )}
          </Alert>
        </div>
      )}

      {/* Lưới 2 cột E10 */}
      <div className='grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start'>
        {/* Cột trái: Ảnh trang thật + Kịch bản thật */}
        <div className='min-w-0 bg-studio-paper-warm dark:bg-studio-paper-pure border border-studio-line-soft/90 dark:border-stone-800 rounded-xl p-4 space-y-4'>
          {/* Vùng hiển thị ảnh trang thật */}
          {canUseProductionModes && (showViewModes || canMarkRegion) && (
            <div className='flex flex-wrap items-center justify-between gap-2'>
              {showViewModes && (
                <>
                  <FilterChips
                    options={viewModeOptions}
                    value={viewMode}
                    onChange={setViewMode}
                    aria-label={t('production.review.viewMode.label', 'Chế độ xem')}
                  />
                  <button
                    type='button'
                    aria-pressed={sfxOnly}
                    onClick={() => setSfxOnly((v) => !v)}
                    className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      sfxOnly
                        ? 'border-amber-400 bg-amber-50 text-amber-800'
                        : 'border-studio-line-soft bg-studio-paper-pure text-studio-ink-muted hover:bg-studio-hover'
                    }`}
                  >
                    {t('production.review.sfxOnly')}
                  </button>
                </>
              )}
              {canMarkRegion && (
                <span className='text-xs text-studio-ink-subtle dark:text-stone-400'>
                  {t('production.review.markHint', 'Bấm khung hoặc kéo để khoanh vùng')}
                </span>
              )}
            </div>
          )}
          <div
            className='flex justify-center p-2 min-h-[300px] items-center'
            data-testid='page-artwork-container'
          >
            {isDisplayedArtLoading && (
              <div
                className='flex flex-col items-center justify-center p-12 min-h-[300px] w-full'
                data-testid='page-artwork-loading'
              >
                <Skeleton className='h-72 w-full max-w-[360px] rounded-xl' />
                <p className='text-xs text-studio-ink-faint dark:text-stone-500 mt-3'>
                  {t('production.review.loadingArtwork', 'Đang tải ảnh trang...')}
                </p>
              </div>
            )}

            {displayedArtError && (
              <div className='p-6 w-full' data-testid='page-artwork-error'>
                <Alert
                  tone='danger'
                  title={t('production.review.artworkErrorTitle', 'Không thể tải ảnh trang')}
                  action={
                    <button
                      type='button'
                      onClick={() => retryDisplayedArt()}
                      className='text-xs font-bold underline hover:no-underline'
                    >
                      {t('production.retry', 'Thử lại')}
                    </button>
                  }
                >
                  {displayedArtError instanceof Error
                    ? displayedArtError.message
                    : typeof displayedArtError === 'string'
                      ? displayedArtError
                      : t('common.errorOccurred', 'Đã có lỗi xảy ra.')}
                </Alert>
              </div>
            )}

            {!isDisplayedArtLoading && !displayedArtError && !displayedArtUrl && (
              <div
                className='w-full max-w-[440px] py-12 px-4 border border-dashed border-studio-line dark:border-stone-700 rounded-lg bg-studio-paper-pure dark:bg-studio-paper-pure text-center flex flex-col items-center justify-center'
                data-testid='page-artwork-empty'
              >
                <EmptyState
                  title={t('production.review.noArtworkTitle', 'Chưa có ảnh')}
                  description={t(
                    'production.review.noArtworkDesc',
                    'Trang này chưa được tải lên bản vẽ nào.',
                  )}
                />
              </div>
            )}

            {!isDisplayedArtLoading && !displayedArtError && displayedArtUrl && (
              <div className='w-full overflow-x-auto'>
                <ArtworkCanvas
                  currentUrl={displayedArtUrl}
                  currentCaption={t(
                    'production.review.pageArtAlt',
                    { page: currentPageObj?.pageNumber },
                    `Trang ${currentPageObj?.pageNumber}`,
                  )}
                  previousUrl={viewMode === 'compare' ? (sketchQuery.data ?? undefined) : undefined}
                  previousCaption={
                    viewMode === 'compare'
                      ? t('production.review.sketchCaption', 'Phác thảo đã duyệt')
                      : undefined
                  }
                  zoom={0.8}
                  canDraw={canMarkRegion}
                  regions={viewMode === 'compare' ? [] : canvasRegions}
                  activeRegionId={activeRegionId}
                  onSelectRegion={setActiveRegionId}
                  onDrawn={handleRegionDrawn}
                  emptyText={t('production.review.noArtworkTitle', 'Chưa có ảnh')}
                  overlay={
                    viewMode === 'compare' ? undefined : (
                      <>
                        {sfxOnly && sfxElementsQuery.data && (
                          <SfxHighlightOverlay
                            elements={sfxElementsQuery.data.elements}
                            pageWidth={sfxElementsQuery.data.width}
                            pageHeight={sfxElementsQuery.data.height}
                          />
                        )}
                        <PagePanelOverlay
                          panels={pagePanels || []}
                          selectedPanelIds={stageReview.selectedPanelIds}
                          onSelectPanel={handleSelectPanelFromCanvas}
                          panelOpenCrMap={panelOpenCrMap}
                          isReviewDataPending={isReviewDataPending}
                          canSelect={canReview && hasSubmission && !stageReview.isSubmitting}
                        />
                        {canPickBalloons && pageBalloons.length > 0 && (
                          <BalloonPickOverlay
                            balloons={pageBalloons}
                            pickedIds={pickedBalloonIds}
                            onPick={handlePickBalloon}
                            disabled={stageReview.isSubmitting}
                          />
                        )}
                        {/* Góp ý ghim khi đọc liền cả chương hiện lại đúng vị trí (Q31) */}
                        <PageCommentPins comments={currentPageComments} />
                      </>
                    )
                  }
                />
                {regionError && (
                  <p className='mt-1 text-center text-xs text-rose-600' role='alert'>
                    {regionError}
                  </p>
                )}
                {canMarkRegion && stageReview.regions.length > 0 && (
                  <div className='mt-2 flex flex-wrap justify-center gap-1.5'>
                    {stageReview.regions.map((r) => {
                      const num = panelNumberById.get(r.panelId) ?? '?';
                      return (
                        <button
                          key={r.id}
                          type='button'
                          onClick={() => stageReview.onRemoveRegion(r.id)}
                          className='rounded-full border border-studio-accent-border dark:border-orange-800 bg-studio-accent-soft dark:bg-orange-950/30 px-2 py-0.5 text-xs text-orange-700 dark:text-orange-300 hover:bg-orange-100 dark:hover:bg-orange-900/40'
                          aria-label={t(
                            'production.review.removeRegion',
                            { panel: num },
                            `Xoá vùng ở khung ${num}`,
                          )}
                        >
                          {t('production.review.regionChip', { panel: num }, `Vùng K${num} ×`)}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Kịch bản trang thật */}
          <details
            className='mt-3 pt-3 border-t border-studio-line-soft dark:border-stone-800 text-xs'
            data-testid='page-script-details'
          >
            <summary className='font-semibold text-studio-ink-muted dark:text-stone-300 cursor-pointer hover:text-studio-ink dark:hover:text-stone-100'>
              {t(
                'production.review.scriptPageTitle',
                { page: currentPageObj?.pageNumber },
                `Kịch bản trang ${currentPageObj?.pageNumber}`,
              )}
            </summary>

            <div className='mt-2 space-y-2 pl-2'>
              {isScriptLoading && (
                <div className='py-2 space-y-1.5' data-testid='script-loading'>
                  <Skeleton className='h-4 w-3/4' />
                  <Skeleton className='h-4 w-1/2' />
                </div>
              )}

              {isScriptError && (
                <div
                  className='py-2 text-rose-600 dark:text-rose-400 text-xs flex items-center justify-between'
                  data-testid='script-error'
                >
                  <span>
                    {(scriptError as Error)?.message ||
                      t('production.review.scriptError', 'Không thể tải kịch bản.')}
                  </span>
                  <button
                    type='button'
                    onClick={onRetryScript}
                    className='underline font-bold hover:no-underline'
                  >
                    {t('production.retry', 'Thử lại')}
                  </button>
                </div>
              )}

              {!isScriptLoading && !isScriptError && (
                <>
                  {currentPageScriptRows.length === 0 ? (
                    <p
                      className='text-studio-ink-faint dark:text-stone-500 italic py-1'
                      data-testid='no-script-rows'
                    >
                      {t('production.review.noScript', 'Chưa có kịch bản cho trang này.')}
                    </p>
                  ) : (
                    <div
                      className='space-y-1.5 text-studio-ink-muted dark:text-stone-400'
                      data-testid='script-rows-list'
                    >
                      {currentPageScriptRows.map((r, i) => (
                        <div key={r.key || i} className='flex gap-2 items-baseline'>
                          {r.panel != null && r.panel > 0 && (
                            <span className='inline-flex items-center rounded bg-stone-900 dark:bg-stone-100 text-white dark:text-studio-paper-pure px-1.5 py-0.5 text-xs font-bold shrink-0'>
                              {t(
                                'production.review.panelBadge',
                                { n: r.panel },
                                `Khung ${r.panel}`,
                              )}
                            </span>
                          )}
                          <div className='min-w-0'>
                            {r.label && (
                              <strong className='text-studio-ink dark:text-stone-100 mr-1.5'>
                                {r.label}:
                              </strong>
                            )}
                            <span
                              className={cn(
                                r.type === 'Action' &&
                                  'italic text-studio-ink-subtle dark:text-stone-400',
                              )}
                            >
                              {r.text}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </details>
        </div>

        {/* Cột phải: Panel duyệt trang V3 */}
        <PageReviewPanel
          pageNumber={currentPageObj?.pageNumber || activePage}
          panels={pagePanels || []}
          selectedPanelIds={stageReview.selectedPanelIds}
          onSelectPanel={stageReview.onSelectPanel}
          selectedLayer={stageReview.selectedLayer}
          onLayerChange={stageReview.setSelectedLayer}
          comment={stageReview.comment}
          onCommentChange={stageReview.setComment}
          isGate1Review={stageReview.isGate1Review}
          canReview={canReview}
          hasSubmission={hasSubmission}
          noSubmissionNotice={gateDesc}
          isSubmitting={stageReview.isSubmitting}
          approvalBlockText={stageReview.approvalBlockText}
          approvalBlockReason={stageReview.approvalBlockReason}
          requestChangesBlockText={stageReview.requestChangesBlockText}
          requestChangesBlockReason={stageReview.requestChangesBlockReason}
          approvableStagesText={stageReview.approvableStagesText}
          onApprove={stageReview.approvePage}
          canApproveLettering={stageReview.canApproveLettering}
          letteringApprovalBlockReason={stageReview.letteringApprovalBlockReason}
          letteringApprovalBlockText={stageReview.letteringApprovalBlockText}
          onApproveLettering={stageReview.approveLettering}
          onRequestChanges={stageReview.requestChanges}
          reworkDue={stageReview.reworkDue}
          onReworkDueChange={stageReview.setReworkDue}
          aiDeviates={stageReview.aiDeviates}
          onAiDeviatesChange={stageReview.setAiDeviates}
          changeRequests={currentPageCrs}
          v3ReworkTasks={currentPageV3ReworkTasks}
          totalPageOpenCount={totalPageOpenCount}
          isCrLoading={isCrLoading}
          isCrError={isCrError}
          isTaskGridLoading={isTaskGridLoading}
          isTaskGridError={isTaskGridError}
          onRetryCr={onRetryCr}
          onRetryTaskGrid={onRetryTaskGrid}
          isMeError={isMeError}
          onRetryMe={onRetryMe}
          isSubmissionsError={stageReview.isSubmissionsError}
          onRetrySubmissions={stageReview.onRetrySubmissions}
          isPanelsError={isPanelsError}
          onRetryPanels={refetchPanels}
          panelNumberMap={panelNumberMap}
          onOpenHistory={() => onOpenPageHistory?.(currentPageObj?.pageNumber ?? activePage)}
          pageNotesSlot={
            <PageNotesSection
              chapterId={chapter.id}
              seriesId={commentsSeriesId}
              comments={currentPageComments}
              isLoading={isCommentsLoading}
              isError={isCommentsError}
              onRetry={() => void refetchComments()}
              pageTasks={currentPageTasks}
              stages={taskGrid?.stages ?? []}
              canManage={canManagePageNotes}
              canRework={canManagePageNotes && currentPhase === 'production' && !isV2Chapter}
            />
          }
          currentPhase={currentPhase}
          reviewerNotice={reviewerNotice}
          backendError={stageReview.backendError}
          onClearBackendError={stageReview.clearBackendError}
          isV2Chapter={isV2Chapter}
          v2LegacyTaskUrl={v2LegacyTaskUrl}
          isNoProductionTasks={isNoProductionTasks}
          chapterId={chapter.id}
          workspaceId={workspaceId}
          seriesId={seriesId}
          currentUserId={currentUserId}
          workspaceRole={workspaceRole}
          memberNamesMap={memberNamesMap}
          taskAttemptMap={taskAttemptMap}
          consistencyFindings={currentPageFindings}
          findingFrameMap={findingFrameMap}
        />
      </div>

      {aiGraphPanelId && commentsSeriesId && (
        <AiVersionGraphModal
          isOpen
          onClose={() => setAiGraphPanelId(null)}
          seriesId={commentsSeriesId}
          chapterId={chapter.id}
          panelId={aiGraphPanelId}
          panelLabel={t('production.review.aiGraphPanelLabel', {
            page: currentPageObj?.pageNumber ?? activePage,
            panel: panelNumberMap.get(aiGraphPanelId) ?? 1,
          })}
          panels={[...pagePanels]
            .sort((a, b) => a.panelNumber - b.panelNumber)
            .map((p) => ({
              id: p.id,
              label: t('production.review.aiGraphPanelLabel', {
                page: currentPageObj?.pageNumber ?? activePage,
                panel: p.panelNumber,
              }),
            }))}
          onSelectPanel={setAiGraphPanelId}
          nameById={Object.fromEntries(memberNamesMap ?? [])}
          canClearAiMarks
          onAiMarkCleared={async () => {
            await Promise.all([refetchPanels(), onRetryTaskGrid()]);
          }}
        />
      )}

      {aiMarksModalOpen && (
        <ChapterAiMarksModal
          isOpen
          onClose={() => setAiMarksModalOpen(false)}
          chapterId={chapter.id}
          chapterLabel={t('review.scriptReview.header.title', { number: chapter.chapterNumber })}
          memberNames={memberNamesMap}
          onChanged={() => {
            stageReview.clearAiMarksConflict();
            onRetryTaskGrid();
          }}
        />
      )}

      {stageReview.canvasChangedPrompt && (
        <CanvasChangedConfirmModal
          isOpen
          mode={stageReview.canvasChangedPrompt.mode}
          changedPages={stageReview.canvasChangedPrompt.changedPages}
          busy={stageReview.isSubmitting}
          onClose={stageReview.clearCanvasChangedPrompt}
          onAcceptCurrentCanvas={() => void stageReview.confirmCanvasChangedApprove()}
          onReturnForChanges={() => {
            stageReview.returnFromCanvasChanged();
            const commentEl = document.querySelector<HTMLElement>(
              '[data-testid="review-comment-input"], textarea',
            );
            commentEl?.focus?.();
          }}
        />
      )}
    </div>
  );
};
