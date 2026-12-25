import { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { useQuery, useQueries, useQueryClient } from '@tanstack/react-query';
import { assignmentService, extractError } from '@/services/assignment.service';
import { EDITOR_DASHBOARD_QUERY_KEY, getSeriesReviewStatsQueryKey } from './useEditorQueue';
import {
  getApprovableLetteringTask,
  getApprovablePageTasks,
  getTargetTaskForLayer,
  getApprovalBlockReason,
  getRequestChangesBlockReason,
  formatBlockReason,
  findNextReviewPage,
  type ReviewLayer,
  type BlockReason,
} from '@/roles/editor/views/production/pageReviewRules';
import { computePagesReviewStatus } from '@/roles/editor/views/production/pageReviewStatus';
import {
  ClaimSessionManager,
  ClaimSession,
  defaultClaimSessionManager,
} from './stageTaskClaimSession';
import { readDrafts, writeDrafts } from '@/shared/features/script-review/reviewModel';
import type { StageTaskDto, TaskGridDto, PanelDto, TaskGridReviewItemDto } from '@/types';
import type { ChangeRequestDto } from '@/types/pipeline';
import { useTranslation } from '@/lib/i18n';
import { useToast } from '@/shared/context/ToastContext';
import {
  extractSubmissionChangedPages,
  isSubmissionCanvasChangedError,
  type SubmissionChangedPage,
} from '@/lib/api-error';
import type { Box } from '@/roles/editor/views/artwork-review/artworkModel';
import type { StageTaskChangeItemRequest } from '@/types/pipeline';
import { suggestReworkDue } from '@/shared/lib/handover';
import { isAiMarksBlockingConflict } from '@/roles/editor/views/scroll-review/ChapterAiMarksModal';

/** UHC-08: người sửa thay khi người giữ ô đã rời (spec V3 §12.2). */
export type ReworkReceiverChoice = { kind: 'suggested' | 'other' | 'producer'; userId: string };

/** Vùng khoanh tự do, toạ độ chuẩn hoá 0–1 theo ảnh trang, luôn gắn với một khung. */
export interface DraftRegion {
  id: string;
  panelId: string;
  box: Box;
}

export interface PageReviewDraft {
  selectedPanelIds: string[];
  layer: ReviewLayer;
  comment: string;
  regions?: DraftRegion[];
}

interface MemoryDraft {
  selectedPanelIds: string[];
  comment: string;
  regions: DraftRegion[];
}

const EMPTY_DRAFT: MemoryDraft = { selectedPanelIds: [], comment: '', regions: [] };

const toMemoryDraft = (saved: PageReviewDraft): MemoryDraft => ({
  selectedPanelIds: saved.selectedPanelIds || [],
  comment: saved.comment || '',
  regions: saved.regions || [],
});

export function loadPageDraft(taskId: string, submissionId: string | null): PageReviewDraft | null {
  if (!submissionId) return null;
  const drafts = readDrafts<PageReviewDraft>('pageReview', taskId, submissionId);
  return drafts.length > 0 ? drafts[0] : null;
}

export function savePageDraft(
  taskId: string,
  submissionId: string | null,
  draft: PageReviewDraft,
): void {
  if (!submissionId) return;
  writeDrafts('pageReview', taskId, submissionId, [draft]);
}

export function clearPageDraft(taskId: string, submissionId: string | null): void {
  if (!submissionId) return;
  writeDrafts('pageReview', taskId, submissionId, []);
}

export interface UseStageTaskPageReviewParams {
  chapterId: string;
  pageId: string | null;
  pageNumber: number;
  workspaceId?: string;
  seriesId?: string;
  currentUserId?: string | null;
  isMeLoading?: boolean;
  isMeError?: boolean;
  onRetryMe?: () => void;
  workspaceRole?: string | null;
  activeTab?: string;
  chapterPhase?: string;
  taskGrid: TaskGridDto | null;
  isTaskGridLoading?: boolean;
  isTaskGridError?: boolean;
  pipelineStages?: Array<{ id: string; slug?: string | null }>;
  gate1StageId?: string | null;
  isGate1Review?: boolean;
  openCrCount?: number;
  letteringOpenCrCount?: number;
  isCrLoading?: boolean;
  isCrError?: boolean;
  panels?: PanelDto[];
  isPanelsLoading?: boolean;
  isPanelsError?: boolean;
  allPages?: Array<{ id: string; pageNumber: number }>;
  isPageWaitingReview?: (page: { id: string; pageNumber: number }) => boolean;
  onPageChange?: (page: number) => void;
  claimManager?: ClaimSessionManager;
}

export interface CanvasChangedPrompt {
  mode: 'single' | 'batch';
  taskId?: string;
  submissionId?: string;
  isLettering?: boolean;
  changedPages: SubmissionChangedPage[];
}

export function useStageTaskPageReview({
  chapterId,
  pageId,
  pageNumber,
  workspaceId,
  seriesId,
  currentUserId,
  isMeLoading = false,
  isMeError = false,
  workspaceRole,
  activeTab = 'review',
  chapterPhase = 'production',
  taskGrid,
  isTaskGridLoading = false,
  isTaskGridError = false,
  pipelineStages = [],
  gate1StageId,
  isGate1Review = false,
  openCrCount = 0,
  letteringOpenCrCount = 0,
  isCrLoading = false,
  isCrError = false,
  panels,
  isPanelsLoading = false,
  isPanelsError = false,
  allPages = [],
  onPageChange,
  claimManager = defaultClaimSessionManager,
}: UseStageTaskPageReviewParams) {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [backendError, setBackendError] = useState<string | null>(null);
  // TASK-425.22: 409 khi duyệt bị chặn vì còn dấu AI chưa xác nhận ở bước trước
  const [aiMarksConflict, setAiMarksConflict] = useState<string | null>(null);
  // UHC-C2: 409 khi canvas thay đổi kể từ lần nộp -> mở hộp thoại xác nhận duyệt bản hiện tại hoặc trả về
  const [canvasChangedPrompt, setCanvasChangedPrompt] = useState<CanvasChangedPrompt | null>(null);
  // TASK-425.36: lý do "Lệch so với bước trước" cho lớp Artwork có ảnh AI
  const [aiDeviates, setAiDeviates] = useState(false);

  // Vai trò Editor: nếu thiếu workspaceRole thì là false (chỉ xem)
  const isEditor = useMemo(() => {
    if (!workspaceRole) return false;
    const r = String(workspaceRole).toUpperCase();
    return r === 'EDITOR' || r === '4';
  }, [workspaceRole]);

  // Các ô của trang hiện tại
  const currentPageTasks = useMemo(() => {
    if (!taskGrid?.tasks || !pageId) return [];
    return taskGrid.tasks.filter((t) => t.pageId === pageId);
  }, [taskGrid?.tasks, pageId]);

  // Các ô ứng viên cần tải lần nộp trên trang
  const candidateTasks = useMemo(() => {
    return currentPageTasks.filter((t) => t.status === 'Submitted' || t.status === 'UnderReview');
  }, [currentPageTasks]);

  // Dùng useQueries với key theo ô và attemptCount để không dùng nhầm dữ liệu trang trước
  const submissionQueries = useQueries({
    queries: candidateTasks.map((task) => ({
      queryKey: ['stage-task-submissions', chapterId, task.id, task.attemptCount ?? 0],
      queryFn: () => assignmentService.getStageTaskSubmissions(chapterId, task.id),
      enabled: Boolean(chapterId && task.id),
      staleTime: 30 * 1000,
    })),
  });

  const isSubmissionsLoading = submissionQueries.some((q) => q.isLoading || q.isPending);
  const isSubmissionsError = submissionQueries.some((q) => q.isError);

  // Phân biệt rõ ba trạng thái: đang tải, lỗi, và đã biết (known)
  const pendingSubmissionsMap = useMemo(() => {
    const map: Record<
      string,
      {
        status: 'known' | 'loading' | 'error';
        submittedByUserId?: string | null;
        submissionId?: string | null;
        hasPending: boolean;
      }
    > = {};

    candidateTasks.forEach((task, index) => {
      const q = submissionQueries[index];
      if (!q || q.isLoading || q.isPending) {
        map[task.id] = { status: 'loading', hasPending: false };
      } else if (q.isError) {
        map[task.id] = { status: 'error', hasPending: false };
      } else {
        const subs = q.data || [];
        const pending = subs.find((s) => s.status === 'Pending');
        map[task.id] = {
          status: 'known',
          submittedByUserId: pending?.submittedByUserId ?? null,
          submissionId: pending?.id ?? null,
          hasPending: Boolean(pending),
        };
      }
    });

    return map;
  }, [candidateTasks, submissionQueries]);

  // Hàng đợi duyệt để tra cứu tên Editor khác đang duyệt và awaitingStageName
  const { data: reviewQueue = [] } = useQuery<TaskGridReviewItemDto[]>({
    queryKey: ['task-grid-review-queue', workspaceId, seriesId],
    queryFn: () =>
      workspaceId
        ? assignmentService.getTaskGridReviewQueue(workspaceId, seriesId ? { seriesId } : undefined)
        : Promise.resolve([]),
    enabled: Boolean(workspaceId),
    staleTime: 30 * 1000,
  });

  // Không có tên người duyệt thì không đưa câu "Người khác đang duyệt" vào map tên
  const reviewerNamesMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const item of reviewQueue) {
      if (item.reviewerUserId && item.reviewerName) {
        map[item.reviewerUserId] = item.reviewerName;
      }
    }
    return map;
  }, [reviewQueue]);

  // Các ô của trang sẽ được duyệt
  const approvablePageTasks = useMemo(() => {
    if (!pageId) return [];
    return getApprovablePageTasks({
      tasks: currentPageTasks,
      pageId,
      stages: taskGrid?.stages,
      isGate1Review,
      gate1StageId,
    });
  }, [currentPageTasks, pageId, taskGrid?.stages, isGate1Review, gate1StageId]);

  // awaitingStageName chỉ lấy từ các ô SẼ ĐƯỢC DUYỆT (ô khác trên trang không chặn duyệt bố cục)
  const awaitingSiblingStageName = useMemo(() => {
    for (const task of approvablePageTasks) {
      const qItem = reviewQueue.find((q) => q.taskId === task.id);
      if (qItem?.awaitingStageName) {
        return qItem.awaitingStageName;
      }
    }
    return null;
  }, [approvablePageTasks, reviewQueue]);

  // Lắng nghe khi nhả ô xong -> làm mới lưới và hàng đợi duyệt
  useEffect(() => {
    claimManager.setOnTaskReleased((chId) => {
      queryClient.invalidateQueries({ queryKey: ['task-grid', chId] });
      queryClient.invalidateQueries({ queryKey: ['task-grid-review-queue'] });
    });
    return () => {
      claimManager.setOnTaskReleased(undefined);
    };
  }, [claimManager, queryClient]);

  // 1. Quản lý Phiên mở trang (Session Lifecycle)
  const sessionRef = useRef<ClaimSession | null>(null);

  const isStableEligible =
    isEditor &&
    activeTab === 'review' &&
    chapterPhase === 'production' &&
    Boolean(chapterId && pageId && currentUserId && !isMeLoading && !isMeError);

  useEffect(() => {
    if (!isStableEligible || !pageId) {
      if (sessionRef.current) {
        sessionRef.current.end();
        sessionRef.current = null;
      }
      return;
    }

    const session = claimManager.startSession(chapterId, pageId);
    sessionRef.current = session;

    return () => {
      session.end();
      if (sessionRef.current === session) {
        sessionRef.current = null;
      }
    };
  }, [chapterId, pageId, currentUserId, isStableEligible, claimManager]);

  // 2. Thử nhận ô khi dữ liệu sẵn sàng (không có cleanup nhả ô)
  useEffect(() => {
    const session = sessionRef.current;
    if (!session || session.isEnded) return;
    if (isTaskGridLoading || isTaskGridError || isSubmissionsLoading || isSubmissionsError) return;
    if (!taskGrid || !pageId || !currentUserId) return;

    // Chỉ thử nhận khi lưới phản ánh trạng thái sau lần nhả gần nhất
    const lastReleaseTime = claimManager.getLastReleaseTime(chapterId);
    if (lastReleaseTime > 0) {
      const gridState = queryClient.getQueryState(['task-grid', chapterId]);
      if (gridState?.fetchStatus === 'fetching') return;
      if (gridState?.dataUpdatedAt && gridState.dataUpdatedAt < lastReleaseTime) {
        return;
      }
    }

    const lotMap = new Map<string, string | null>();
    if (taskGrid.lots) {
      for (const l of taskGrid.lots) {
        lotMap.set(l.id, l.assigneeUserId ?? null);
      }
    }

    // Tìm các ô Submitted đủ điều kiện nhận
    // Ô mà phiên trước của màn này đã nhả không được coi là "đã giữ từ trước" -> chỉ xét Submitted
    const claimCandidates = currentPageTasks.filter((t) => {
      if (t.status !== 'Submitted') return false;
      if (t.isInputOutdated) return false;
      if (session.hasAttempted(t.id)) return false;

      // Không tự nhận ô do mình làm
      const lotAssignee = t.lotId ? lotMap.get(t.lotId) : null;
      if (t.assigneeUserId === currentUserId || lotAssignee === currentUserId) return false;

      // Chỉ nhận khi ĐÃ BIẾT có bản Pending và người nộp
      const subInfo = pendingSubmissionsMap[t.id];
      if (!subInfo || subInfo.status !== 'known' || !subInfo.hasPending) return false;
      if (!subInfo.submittedByUserId || subInfo.submittedByUserId === currentUserId) return false;

      return true;
    });

    for (const candidate of claimCandidates) {
      session.claimTask(candidate.id, () => {
        queryClient.invalidateQueries({ queryKey: ['task-grid', chapterId] });
      });
    }
  }, [
    currentPageTasks,
    pendingSubmissionsMap,
    isTaskGridLoading,
    isTaskGridError,
    isSubmissionsLoading,
    isSubmissionsError,
    taskGrid,
    pageId,
    currentUserId,
    chapterId,
    queryClient,
    claimManager,
  ]);

  // Quản lý lớp sửa hiện tại: mặc định 'Layout' nếu Gate 1, ngược lại 'Artwork'
  const defaultLayer: ReviewLayer = isGate1Review ? 'Layout' : 'Artwork';
  const [selectedLayer, setSelectedLayer] = useState<ReviewLayer>(defaultLayer);

  // Khi isGate1Review đổi, đồng bộ layer mặc định
  useEffect(() => {
    setSelectedLayer(isGate1Review ? 'Layout' : 'Artwork');
  }, [isGate1Review]);

  // Xác định ô nhận yêu cầu sửa theo lớp
  const targetTaskResult = useMemo(() => {
    return getTargetTaskForLayer({
      pageTasks: currentPageTasks,
      stages: taskGrid?.stages || [],
      pipelineStages,
      layer: selectedLayer,
      isGate1Review,
      gate1StageId,
    });
  }, [
    currentPageTasks,
    taskGrid?.stages,
    pipelineStages,
    selectedLayer,
    isGate1Review,
    gate1StageId,
  ]);

  // Tự động chuyển sang lớp hợp lệ nếu lớp đang chọn bị tắt mà không làm mất nháp
  useEffect(() => {
    if (isGate1Review) return;
    if (!targetTaskResult.disabledReason) return;

    const otherLayer: ReviewLayer = selectedLayer === 'Artwork' ? 'Lettering' : 'Artwork';
    const otherResult = getTargetTaskForLayer({
      pageTasks: currentPageTasks,
      stages: taskGrid?.stages || [],
      pipelineStages,
      layer: otherLayer,
      isGate1Review: false,
      gate1StageId,
    });

    if (otherResult.task && !otherResult.disabledReason) {
      setSelectedLayer(otherLayer);
    }
  }, [
    targetTaskResult.disabledReason,
    isGate1Review,
    selectedLayer,
    currentPageTasks,
    taskGrid?.stages,
    pipelineStages,
    gate1StageId,
  ]);

  const targetTask = targetTaskResult.task;
  const targetTaskSubmissionId = targetTask
    ? (pendingSubmissionsMap[targetTask.id]?.submissionId ?? null)
    : null;

  // Quản lý nháp trong bộ nhớ theo khoá `taskId:submissionId:lớp`
  // Không dùng effect để xoá khi đổi trang
  const [draftsByTaskSubLayer, setDraftsByTaskSubLayer] = useState<Record<string, MemoryDraft>>({});
  const draftsRef = useRef(draftsByTaskSubLayer);
  draftsRef.current = draftsByTaskSubLayer;

  // Nháp nạp lại từ localStorage không tính là "đang sửa": chỉ hỏi khi người dùng sửa nháp trong lần mở trang này
  const [isDraftTouched, setIsDraftTouched] = useState(false);
  useEffect(() => {
    setIsDraftTouched(false);
  }, [chapterId, pageId]);

  const currentDraftKey =
    targetTask && targetTaskSubmissionId
      ? `${targetTask.id}:${targetTaskSubmissionId}:${selectedLayer}`
      : null;

  // Tự động nạp nháp từ localStorage vào bộ nhớ nếu chưa có trong bộ nhớ
  useEffect(() => {
    if (!currentDraftKey || !targetTask || !targetTaskSubmissionId) return;
    if (draftsByTaskSubLayer[currentDraftKey]) return;
    const saved = loadPageDraft(targetTask.id, targetTaskSubmissionId);
    if (saved) {
      setDraftsByTaskSubLayer((prev) => {
        if (prev[currentDraftKey]) return prev;
        return {
          ...prev,
          [currentDraftKey]: toMemoryDraft(saved),
        };
      });
    }
  }, [currentDraftKey, targetTask, targetTaskSubmissionId, draftsByTaskSubLayer]);

  // Lấy nháp hiện tại: không biết ID bản nộp thì không có nháp
  const currentDraft = useMemo<MemoryDraft>(() => {
    if (!currentDraftKey || !targetTask || !targetTaskSubmissionId) return EMPTY_DRAFT;
    if (draftsByTaskSubLayer[currentDraftKey]) return draftsByTaskSubLayer[currentDraftKey];
    const saved = loadPageDraft(targetTask.id, targetTaskSubmissionId);
    return saved ? toMemoryDraft(saved) : EMPTY_DRAFT;
  }, [currentDraftKey, targetTask, targetTaskSubmissionId, draftsByTaskSubLayer]);

  const rawSelectedPanelIds = currentDraft.selectedPanelIds;
  const comment = currentDraft.comment;

  const updateDraft = useCallback(
    (mutate: (current: MemoryDraft) => MemoryDraft) => {
      setBackendError(null);
      if (!targetTask || !targetTaskSubmissionId || !currentDraftKey) return;
      const nextDraft = mutate(draftsRef.current[currentDraftKey] || currentDraft);
      draftsRef.current = { ...draftsRef.current, [currentDraftKey]: nextDraft };
      // Ghi localStorage ngoài hàm cập nhật state
      savePageDraft(targetTask.id, targetTaskSubmissionId, { ...nextDraft, layer: selectedLayer });
      setIsDraftTouched(true);
      setDraftsByTaskSubLayer((prev) => ({ ...prev, [currentDraftKey]: nextDraft }));
    },
    [targetTask, targetTaskSubmissionId, currentDraftKey, currentDraft, selectedLayer],
  );

  const handleSelectPanel = useCallback(
    (panelId: string) =>
      updateDraft((current) => {
        const isSelected = current.selectedPanelIds.includes(panelId);
        return {
          ...current,
          selectedPanelIds: isSelected
            ? current.selectedPanelIds.filter((id) => id !== panelId)
            : [...current.selectedPanelIds, panelId],
          // Bỏ chọn khung thì bỏ luôn vùng khoanh trong khung đó
          regions: isSelected
            ? current.regions.filter((r) => r.panelId !== panelId)
            : current.regions,
        };
      }),
    [updateDraft],
  );

  const handleLayerChange = useCallback((newLayer: ReviewLayer) => {
    setBackendError(null);
    setSelectedLayer(newLayer);
  }, []);

  const handleCommentChange = useCallback(
    (text: string) => updateDraft((current) => ({ ...current, comment: text })),
    [updateDraft],
  );

  const handleSetSelectedPanelIds = useCallback(
    (ids: string[]) =>
      updateDraft((current) => ({
        ...current,
        selectedPanelIds: ids,
        regions: current.regions.filter((r) => ids.includes(r.panelId)),
      })),
    [updateDraft],
  );

  const handleAddRegion = useCallback(
    (panelId: string, box: Box) =>
      updateDraft((current) => ({
        ...current,
        selectedPanelIds: current.selectedPanelIds.includes(panelId)
          ? current.selectedPanelIds
          : [...current.selectedPanelIds, panelId],
        regions: [...current.regions, { id: crypto.randomUUID(), panelId, box }],
      })),
    [updateDraft],
  );

  const handleRemoveRegion = useCallback(
    (regionId: string) =>
      updateDraft((current) => ({
        ...current,
        regions: current.regions.filter((r) => r.id !== regionId),
      })),
    [updateDraft],
  );

  // "Còn nháp chưa gửi" phải tính cả nháp đã lưu của lớp chưa mở sau khi tải lại trang.
  // Nháp của lớp hoặc ô không còn chờ duyệt thì không chặn duyệt.
  // Nháp chỉ có khung không còn tồn tại, không có nội dung, thì không chặn duyệt.
  const hasUnsubmittedDraft = useMemo(() => {
    const layers: ReviewLayer[] = isGate1Review ? ['Layout'] : ['Artwork', 'Lettering'];
    for (const l of layers) {
      const targetResult = getTargetTaskForLayer({
        pageTasks: currentPageTasks,
        stages: taskGrid?.stages || [],
        pipelineStages,
        layer: l,
        isGate1Review,
        gate1StageId,
      });
      const tTask = targetResult.task;
      if (!tTask || (tTask.status !== 'Submitted' && tTask.status !== 'UnderReview')) {
        continue;
      }
      const subId = pendingSubmissionsMap[tTask.id]?.submissionId;
      if (!subId) continue;

      const key = `${tTask.id}:${subId}:${l}`;
      const draft = draftsByTaskSubLayer[key] || loadPageDraft(tTask.id, subId);
      if (!draft) continue;

      const existingPanelsCount =
        panels && panels.length > 0
          ? draft.selectedPanelIds.filter((pid) => panels.some((p) => p.id === pid)).length
          : panels && panels.length === 0
            ? 0
            : draft.selectedPanelIds.length;
      const hasComment = Boolean(draft.comment && draft.comment.trim().length > 0);

      if (existingPanelsCount > 0 || hasComment) {
        return true;
      }
    }
    return false;
  }, [
    isGate1Review,
    currentPageTasks,
    taskGrid?.stages,
    pipelineStages,
    gate1StageId,
    pendingSubmissionsMap,
    draftsByTaskSubLayer,
    panels,
  ]);

  // Trạng thái chung của dữ liệu
  const isOverallDataLoading =
    isTaskGridLoading || isCrLoading || isSubmissionsLoading || isPanelsLoading || isMeLoading;
  const isOverallDataError =
    isTaskGridError || isCrError || isSubmissionsError || isPanelsError || isMeError;

  // Lọc selectedPanelIds theo danh sách khung đã tải của trang (không xét toạ độ boundingBox)
  // Danh sách khung đã tải nhưng rỗng: không khung nào hợp lệ
  const validSelectedPanelIds = useMemo(() => {
    if (panels === undefined) return rawSelectedPanelIds;
    if (panels.length === 0) return [];
    const validSet = new Set(panels.map((p) => p.id));
    return rawSelectedPanelIds.filter((pid) => validSet.has(pid));
  }, [rawSelectedPanelIds, panels]);

  const hasNoPanels = Boolean(
    !isPanelsLoading && !isPanelsError && panels !== undefined && panels.length === 0,
  );

  const balloonCheckCount = useMemo(
    () => (panels ?? []).filter((p) => p.balloonCheckRequired).length,
    [panels],
  );

  // Kiểm tra lý do chặn Duyệt trang
  const approvalBlockReason = useMemo<BlockReason | null>(() => {
    return getApprovalBlockReason({
      chapterPhase,
      isDataLoading: isOverallDataLoading,
      isDataError: isOverallDataError,
      pageTasks: currentPageTasks,
      stages: taskGrid?.stages || [],
      currentUserId,
      openCrCount,
      hasUnsubmittedDraft,
      lots: taskGrid?.lots,
      pendingSubmissionsMap,
      reviewerNamesMap,
      awaitingSiblingStageName,
      balloonCheckCount,
      isGate1Review,
      gate1StageId,
    });
  }, [
    chapterPhase,
    isOverallDataLoading,
    isOverallDataError,
    currentPageTasks,
    taskGrid?.stages,
    taskGrid?.lots,
    currentUserId,
    openCrCount,
    hasUnsubmittedDraft,
    pendingSubmissionsMap,
    reviewerNamesMap,
    awaitingSiblingStageName,
    balloonCheckCount,
    isGate1Review,
    gate1StageId,
  ]);

  // Duyệt riêng công đoạn Chữ / Bóng thoại (độc lập với Tranh)
  const letteringApprovableTask = useMemo(() => {
    if (!pageId) return null;
    return getApprovableLetteringTask({
      tasks: currentPageTasks,
      pageId,
      stages: taskGrid?.stages,
      pipelineStages,
      gate1StageId,
    });
  }, [currentPageTasks, pageId, taskGrid?.stages, pipelineStages, gate1StageId]);

  const hasLetteringUnsubmittedDraft = useMemo(() => {
    if (!letteringApprovableTask) return false;
    const subId = pendingSubmissionsMap[letteringApprovableTask.id]?.submissionId;
    if (!subId) return false;
    const key = `${letteringApprovableTask.id}:${subId}:Lettering`;
    const draft = draftsByTaskSubLayer[key] || loadPageDraft(letteringApprovableTask.id, subId);
    if (!draft) return false;
    const panelsCount =
      panels && panels.length > 0
        ? draft.selectedPanelIds.filter((pid) => panels.some((p) => p.id === pid)).length
        : panels && panels.length === 0
          ? 0
          : draft.selectedPanelIds.length;
    return panelsCount > 0 || Boolean(draft.comment && draft.comment.trim().length > 0);
  }, [letteringApprovableTask, pendingSubmissionsMap, draftsByTaskSubLayer, panels]);

  const letteringApprovalBlockReason = useMemo<BlockReason | null>(() => {
    if (!letteringApprovableTask) return null;
    // Q41: Letter không duyệt riêng khi nhánh tranh chưa nộp; tên công đoạn đang chờ lấy từ hàng đợi BE
    const letteringAwaitingStageName =
      reviewQueue.find((q) => q.taskId === letteringApprovableTask.id)?.awaitingStageName ?? null;
    return getApprovalBlockReason({
      chapterPhase,
      isDataLoading: isOverallDataLoading,
      isDataError: isOverallDataError,
      pageTasks: [letteringApprovableTask],
      stages: taskGrid?.stages || [],
      currentUserId,
      openCrCount: letteringOpenCrCount,
      hasUnsubmittedDraft: hasLetteringUnsubmittedDraft,
      lots: taskGrid?.lots,
      pendingSubmissionsMap,
      reviewerNamesMap,
      awaitingSiblingStageName: letteringAwaitingStageName,
      balloonCheckCount,
      isGate1Review: false,
      gate1StageId,
    });
  }, [
    letteringApprovableTask,
    reviewQueue,
    chapterPhase,
    isOverallDataLoading,
    isOverallDataError,
    taskGrid?.stages,
    taskGrid?.lots,
    currentUserId,
    letteringOpenCrCount,
    hasLetteringUnsubmittedDraft,
    pendingSubmissionsMap,
    reviewerNamesMap,
    balloonCheckCount,
    gate1StageId,
  ]);

  // UHC-08 (spec V3 §12.2): người giữ ô đã rời Studio thì Editor chọn người sửa thay
  const reworkLayer = targetTaskResult.backendLayer;
  const { data: reworkCandidates } = useQuery({
    queryKey: ['rework-candidates', chapterId, targetTask?.id, reworkLayer],
    queryFn: () => assignmentService.getReworkCandidates(chapterId, targetTask!.id, reworkLayer),
    enabled: Boolean(chapterId && targetTask && targetTaskSubmissionId),
    retry: false,
  });
  const departedHolder = reworkCandidates?.holderLeft ? reworkCandidates : null;
  const [pickedReceiver, setReworkReceiver] = useState<ReworkReceiverChoice | null>(null);
  useEffect(() => setReworkReceiver(null), [targetTask?.id, reworkLayer]);
  const reworkReceiver: ReworkReceiverChoice | null = departedHolder
    ? (pickedReceiver ??
      (departedHolder.suggestions[0]
        ? { kind: 'suggested', userId: departedHolder.suggestions[0].userId }
        : { kind: 'producer', userId: '' }))
    : null;

  // Kiểm tra lý do chặn Yêu cầu sửa
  const requestChangesBlockReason = useMemo<BlockReason | null>(() => {
    const base = getRequestChangesBlockReason({
      chapterPhase,
      isDataLoading: isOverallDataLoading,
      isDataError: isOverallDataError,
      selectedPanelIds: validSelectedPanelIds,
      comment,
      targetTask,
      targetTaskDisabledReason: targetTaskResult.disabledReason,
      currentUserId,
      lots: taskGrid?.lots,
      pendingSubmissionsMap,
      reviewerNamesMap,
      hasNoPanels,
    });
    if (base) return base;
    return reworkReceiver?.kind === 'other' && !reworkReceiver.userId
      ? { code: 'NO_REWORK_RECEIVER' }
      : null;
  }, [
    reworkReceiver?.kind,
    reworkReceiver?.userId,
    chapterPhase,
    isOverallDataLoading,
    isOverallDataError,
    validSelectedPanelIds,
    comment,
    targetTask,
    targetTaskResult.disabledReason,
    currentUserId,
    taskGrid?.lots,
    pendingSubmissionsMap,
    reviewerNamesMap,
    hasNoPanels,
  ]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  // ASG-12: hạn sửa người trả về chọn (yyyy-mm-dd), gợi ý sau 2 ngày
  const [reworkDue, setReworkDue] = useState(() => suggestReworkDue(new Date()));
  const isSubmittingRef = useRef(false);

  // Không gán ref.current trong lúc render
  const currentPageRef = useRef(pageNumber);
  useEffect(() => {
    currentPageRef.current = pageNumber;
  }, [pageNumber]);

  // Duyệt trang
  const approvePage = useCallback(async () => {
    if (isSubmittingRef.current || isSubmitting || approvalBlockReason) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setBackendError(null);
    setAiMarksConflict(null);

    const submittingSession = sessionRef.current;
    const initialPageNumber = currentPageRef.current;

    const approvable = getApprovablePageTasks({
      tasks: currentPageTasks,
      pageId: pageId!,
      stages: taskGrid?.stages,
      isGate1Review,
      gate1StageId,
    });

    if (approvable.length === 0) {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      return;
    }

    const approvableTaskIds = approvable.map((t) => t.id);
    // BR-27: gửi đúng lần nộp đang xem; Artist vừa nộp bản mới thì BE trả 409 thay vì duyệt nhầm bản cũ
    const viewedSubmissionIds = approvable
      .map((t) => pendingSubmissionsMap[t.id]?.submissionId ?? t.currentSubmissionId ?? null)
      .filter((id): id is string => Boolean(id));
    if (viewedSubmissionIds.length !== approvable.length) {
      const missingMsg = t(
        'production.review.missingSubmissionId',
        'Không tìm thấy lần nộp để duyệt. Hãy tải lại trang hoặc mở lại ô.',
      );
      setBackendError(missingMsg);
      toast.danger(t('common.error', 'Lỗi'), missingMsg);
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      return;
    }
    submittingSession?.markDecisionInFlight(approvableTaskIds);

    try {
      if (approvable.length === 1) {
        await assignmentService.approveStageTask(
          chapterId,
          approvable[0].id,
          viewedSubmissionIds[0],
        );
      } else {
        await assignmentService.approveStageTasks(
          chapterId,
          approvableTaskIds,
          viewedSubmissionIds,
        );
      }

      for (const t of approvable) {
        submittingSession?.untrackTask(t.id);
      }
      submittingSession?.unmarkDecisionInFlight(approvableTaskIds);

      const isStillOnInitialPage = currentPageRef.current === initialPageNumber;

      const successTitle = isStillOnInitialPage
        ? t('production.review.approveSuccessTitle', 'Đã duyệt trang thành công')
        : t(
            'production.review.approveSuccessTitleWithPage',
            { page: initialPageNumber },
            `Đã duyệt trang ${initialPageNumber} thành công`,
          );
      toast.success(successTitle);

      // Tải lại dữ liệu sau duyệt có throwOnError để nhận biết lỗi
      try {
        await Promise.all([
          queryClient.refetchQueries(
            { queryKey: ['task-grid', chapterId], exact: true },
            { throwOnError: true },
          ),
          queryClient.refetchQueries(
            { queryKey: ['chapters', chapterId, 'changeRequests', 'strict'], exact: true },
            { throwOnError: true },
          ),
          seriesId
            ? queryClient.invalidateQueries({ queryKey: ['series-progress', seriesId] })
            : Promise.resolve(),
          seriesId
            ? queryClient.invalidateQueries({ queryKey: getSeriesReviewStatsQueryKey(seriesId) })
            : Promise.resolve(),
          workspaceId
            ? queryClient.invalidateQueries({ queryKey: [EDITOR_DASHBOARD_QUERY_KEY, workspaceId] })
            : Promise.resolve(),
          queryClient.invalidateQueries({ queryKey: ['task-grid-review-queue'] }),
          queryClient.invalidateQueries({ queryKey: ['stage-task-submissions', chapterId] }),
        ]);

        // Nếu người dùng chưa chuyển trang khác trong lúc chờ -> tính trạng thái trang từ dữ liệu vừa trả về
        if (currentPageRef.current === initialPageNumber && onPageChange && allPages.length > 0) {
          const freshGrid = queryClient.getQueryData<TaskGridDto>(['task-grid', chapterId]);
          const freshCrs = queryClient.getQueryData<ChangeRequestDto[]>([
            'chapters',
            chapterId,
            'changeRequests',
            'strict',
          ]);

          if (freshGrid?.tasks) {
            const freshStatusList = computePagesReviewStatus({
              pages: allPages,
              tasks: freshGrid.tasks,
              changeRequests: freshCrs || [],
              gate1StageId,
            });
            const statusMap = new Map(freshStatusList.map((s) => [s.pageNumber, s.status]));
            const nextTarget = findNextReviewPage(
              allPages,
              initialPageNumber,
              (p) => statusMap.get(p.pageNumber) === 'review',
            );
            if (nextTarget && nextTarget !== initialPageNumber) {
              onPageChange(nextTarget);
            }
          }
        }
      } catch (refetchErr) {
        // Một trong hai nguồn lỗi thì không chuyển trang và không báo là duyệt thất bại
        console.warn('Lỗi làm mới dữ liệu sau duyệt:', refetchErr);
      }
    } catch (error: unknown) {
      submittingSession?.unmarkDecisionInFlight(approvableTaskIds);
      if (submittingSession?.isEnded) {
        submittingSession.releaseTasks(approvableTaskIds);
      }

      const isStillOnInitialPage = currentPageRef.current === initialPageNumber;
      const errorMsg = extractError(error, '');

      const isConflict =
        typeof error === 'object' &&
        error !== null &&
        (('status' in error && (error as { status: unknown }).status === 409) ||
          ('response' in error &&
            (error as { response: { status?: unknown } }).response?.status === 409));

      const failTitle = isStillOnInitialPage
        ? t('common.error', 'Lỗi')
        : t(
            'production.review.approveFailedWithPage',
            { page: initialPageNumber },
            `Duyệt trang ${initialPageNumber} thất bại`,
          );

      if (isAiMarksBlockingConflict(error)) {
        setAiMarksConflict(errorMsg || failTitle);
        toast.danger(failTitle, errorMsg);
      } else if (isSubmissionCanvasChangedError(error)) {
        setCanvasChangedPrompt({
          mode: approvable.length === 1 ? 'single' : 'batch',
          taskId: approvable.length === 1 ? approvable[0].id : undefined,
          submissionId: approvable.length === 1 ? viewedSubmissionIds[0] : undefined,
          isLettering: false,
          changedPages: extractSubmissionChangedPages(error),
        });
      } else if (isConflict) {
        queryClient.invalidateQueries({ queryKey: ['task-grid', chapterId] });
        queryClient.invalidateQueries({ queryKey: ['stage-task-submissions', chapterId] });
        queryClient.invalidateQueries({
          queryKey: ['chapters', chapterId, 'changeRequests', 'strict'],
        });
        toast.warning(
          t('production.review.conflictNotice', 'Dữ liệu vừa thay đổi, đã tải lại'),
          errorMsg,
        );
      } else {
        if (isStillOnInitialPage) {
          setBackendError(errorMsg || failTitle);
        }
        toast.danger(failTitle, errorMsg);
      }
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  }, [
    isSubmitting,
    approvalBlockReason,
    currentPageTasks,
    pageId,
    taskGrid?.stages,
    isGate1Review,
    gate1StageId,
    chapterId,
    queryClient,
    seriesId,
    workspaceId,
    toast,
    t,
    onPageChange,
    allPages,
    pendingSubmissionsMap,
  ]);

  // Duyệt riêng bóng thoại / chữ (không chờ công đoạn Tranh)
  const approveLettering = useCallback(async () => {
    if (
      isSubmittingRef.current ||
      isSubmitting ||
      !letteringApprovableTask ||
      letteringApprovalBlockReason
    ) {
      return;
    }
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setBackendError(null);
    setAiMarksConflict(null);

    const submittingSession = sessionRef.current;
    const initialPageNumber = currentPageRef.current;
    const taskId = letteringApprovableTask.id;
    const submissionId =
      pendingSubmissionsMap[taskId]?.submissionId ??
      letteringApprovableTask.currentSubmissionId ??
      null;
    if (!submissionId) {
      const missingMsg = t(
        'production.review.missingSubmissionId',
        'Không tìm thấy lần nộp để duyệt. Hãy tải lại trang hoặc mở lại ô.',
      );
      setBackendError(missingMsg);
      toast.danger(t('common.error', 'Lỗi'), missingMsg);
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      return;
    }
    submittingSession?.markDecisionInFlight([taskId]);

    try {
      await assignmentService.approveStageTask(chapterId, taskId, submissionId);
      submittingSession?.untrackTask(taskId);
      submittingSession?.unmarkDecisionInFlight([taskId]);

      const isStillOnInitialPage = currentPageRef.current === initialPageNumber;
      toast.success(
        isStillOnInitialPage
          ? t('production.review.approveLetteringSuccessTitle', 'Đã duyệt bóng thoại thành công')
          : t(
              'production.review.approveLetteringSuccessWithPage',
              { page: initialPageNumber },
              `Đã duyệt bóng thoại trang ${initialPageNumber}`,
            ),
      );

      await Promise.all([
        queryClient.refetchQueries({ queryKey: ['task-grid', chapterId], exact: true }),
        queryClient.refetchQueries({
          queryKey: ['chapters', chapterId, 'changeRequests', 'strict'],
          exact: true,
        }),
        seriesId
          ? queryClient.invalidateQueries({ queryKey: ['series-progress', seriesId] })
          : Promise.resolve(),
        seriesId
          ? queryClient.invalidateQueries({ queryKey: getSeriesReviewStatsQueryKey(seriesId) })
          : Promise.resolve(),
        workspaceId
          ? queryClient.invalidateQueries({ queryKey: [EDITOR_DASHBOARD_QUERY_KEY, workspaceId] })
          : Promise.resolve(),
        queryClient.invalidateQueries({ queryKey: ['task-grid-review-queue'] }),
        queryClient.invalidateQueries({ queryKey: ['stage-task-submissions', chapterId] }),
      ]);
    } catch (error: unknown) {
      submittingSession?.unmarkDecisionInFlight([taskId]);
      if (submittingSession?.isEnded) {
        submittingSession.releaseTasks([taskId]);
      }
      const errorMsg = extractError(error, '');
      if (isSubmissionCanvasChangedError(error)) {
        setCanvasChangedPrompt({
          mode: 'single',
          taskId,
          submissionId,
          isLettering: true,
          changedPages: extractSubmissionChangedPages(error),
        });
      } else {
        if (currentPageRef.current === initialPageNumber) {
          setBackendError(errorMsg || t('common.error', 'Lỗi'));
        }
        toast.danger(t('common.error', 'Lỗi'), errorMsg);
      }
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  }, [
    isSubmitting,
    letteringApprovableTask,
    letteringApprovalBlockReason,
    pendingSubmissionsMap,
    chapterId,
    t,
    toast,
    queryClient,
    seriesId,
    workspaceId,
  ]);

  // Gửi yêu cầu sửa
  const requestChanges = useCallback(async () => {
    if (isSubmittingRef.current || isSubmitting || requestChangesBlockReason || !targetTask) {
      return;
    }
    if (validSelectedPanelIds.length === 0) return;

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setBackendError(null);

    const submittingSession = sessionRef.current;
    const initialPageNumber = currentPageRef.current;
    const targetTaskId = targetTask.id;
    submittingSession?.markDecisionInFlight([targetTaskId]);

    try {
      // Mỗi vùng khoanh là một item có region; khung không có vùng là một item cả khung
      const items: StageTaskChangeItemRequest[] = validSelectedPanelIds.flatMap((pid) => {
        const base: StageTaskChangeItemRequest = {
          panelId: pid,
          layer: targetTaskResult.backendLayer,
          comment: comment.trim(),
          ...(aiDeviates && targetTaskResult.backendLayer === 'Artwork'
            ? { reason: 'AiDeviatesFromPreviousStage' as const }
            : {}),
        };
        const panelRegions = currentDraft.regions.filter((r) => r.panelId === pid);
        return panelRegions.length === 0
          ? [base]
          : panelRegions.map((r) => ({ ...base, region: r.box }));
      });

      await assignmentService.requestStageTaskChanges(chapterId, targetTaskId, {
        comment: comment.trim(),
        items,
        reworkDueDate: reworkDue ? new Date(`${reworkDue}T23:59:59`).toISOString() : null,
        ...(reworkReceiver?.kind === 'producer'
          ? { leaveForProducer: true }
          : reworkReceiver
            ? { reassignToUserId: reworkReceiver.userId }
            : {}),
      });
      setReworkDue(suggestReworkDue(new Date()));
      setReworkReceiver(null);
      setAiDeviates(false);

      submittingSession?.untrackTask(targetTaskId);
      submittingSession?.unmarkDecisionInFlight([targetTaskId]);

      const isStillOnInitialPage = currentPageRef.current === initialPageNumber;

      if (isStillOnInitialPage) {
        setIsDraftTouched(false);
        if (targetTaskSubmissionId) {
          clearPageDraft(targetTaskId, targetTaskSubmissionId);
        }
        if (currentDraftKey) {
          setDraftsByTaskSubLayer((prev) => {
            const next = { ...prev };
            delete next[currentDraftKey];
            return next;
          });
        }
      }

      const successTitle = isStillOnInitialPage
        ? t('production.review.requestChangesSuccessTitle', 'Đã gửi yêu cầu sửa')
        : t(
            'production.review.requestChangesSuccessTitleWithPage',
            { page: initialPageNumber },
            `Đã gửi yêu cầu sửa trang ${initialPageNumber}`,
          );
      if (reworkReceiver?.kind === 'producer') {
        toast.info(t('production.review.departed.toastLeftForProducer'));
      } else if (reworkReceiver && departedHolder) {
        const name =
          departedHolder.receivers.find((r) => r.userId === reworkReceiver.userId)?.fullName ??
          departedHolder.suggestions.find((r) => r.userId === reworkReceiver.userId)?.fullName ??
          '';
        toast.success(
          t('production.review.departed.toastAssigned', { name, page: initialPageNumber }),
        );
      } else {
        toast.success(successTitle);
      }

      try {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['task-grid', chapterId] }),
          queryClient.invalidateQueries({
            queryKey: ['chapters', chapterId, 'changeRequests', 'strict'],
          }),
          seriesId
            ? queryClient.invalidateQueries({ queryKey: ['series-progress', seriesId] })
            : Promise.resolve(),
          seriesId
            ? queryClient.invalidateQueries({ queryKey: getSeriesReviewStatsQueryKey(seriesId) })
            : Promise.resolve(),
          workspaceId
            ? queryClient.invalidateQueries({ queryKey: [EDITOR_DASHBOARD_QUERY_KEY, workspaceId] })
            : Promise.resolve(),
          queryClient.invalidateQueries({ queryKey: ['task-grid-review-queue'] }),
          queryClient.invalidateQueries({ queryKey: ['stage-task-submissions', chapterId] }),
        ]);
      } catch (refetchErr) {
        console.warn('Lỗi làm mới dữ liệu sau gửi yêu cầu sửa:', refetchErr);
      }
    } catch (error: unknown) {
      submittingSession?.unmarkDecisionInFlight([targetTaskId]);
      if (submittingSession?.isEnded) {
        submittingSession.releaseTasks([targetTaskId]);
      }

      const isStillOnInitialPage = currentPageRef.current === initialPageNumber;
      const errorMsg = extractError(error, '');

      const isConflict =
        typeof error === 'object' &&
        error !== null &&
        (('status' in error && (error as { status: unknown }).status === 409) ||
          ('response' in error &&
            (error as { response: { status?: unknown } }).response?.status === 409));

      const failTitle = isStillOnInitialPage
        ? t('common.error', 'Lỗi')
        : t(
            'production.review.requestChangesFailedWithPage',
            { page: initialPageNumber },
            `Gửi yêu cầu sửa trang ${initialPageNumber} thất bại`,
          );

      if (isConflict) {
        queryClient.invalidateQueries({ queryKey: ['task-grid', chapterId] });
        queryClient.invalidateQueries({
          queryKey: ['chapters', chapterId, 'changeRequests', 'strict'],
        });
        toast.warning(
          t('production.review.conflictNotice', 'Dữ liệu vừa thay đổi, đã tải lại'),
          errorMsg,
        );
      } else {
        if (isStillOnInitialPage) {
          setBackendError(errorMsg || failTitle);
        }
        toast.danger(failTitle, errorMsg);
      }
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  }, [
    isSubmitting,
    requestChangesBlockReason,
    targetTask,
    validSelectedPanelIds,
    targetTaskResult.backendLayer,
    comment,
    aiDeviates,
    reworkDue,
    reworkReceiver,
    departedHolder,
    chapterId,
    targetTaskSubmissionId,
    currentDraftKey,
    queryClient,
    seriesId,
    workspaceId,
    toast,
    t,
  ]);

  // Các công đoạn sẽ được duyệt khi bấm Duyệt
  const approvableStagesText = useMemo(() => {
    const approvable = getApprovablePageTasks({
      tasks: currentPageTasks,
      pageId: pageId || '',
      stages: taskGrid?.stages,
      isGate1Review,
      gate1StageId,
    });
    const names = approvable
      .map((t) => (taskGrid?.stages || []).find((s) => s.id === t.pipelineStageId)?.name)
      .filter(Boolean);
    return names.join(', ');
  }, [currentPageTasks, pageId, taskGrid?.stages, isGate1Review, gate1StageId]);

  return {
    isEditor,
    isSubmitting,
    selectedLayer,
    setSelectedLayer: handleLayerChange,
    selectedPanelIds: validSelectedPanelIds,
    setSelectedPanelIds: handleSetSelectedPanelIds,
    onSelectPanel: handleSelectPanel,
    regions: currentDraft.regions.filter((r) => validSelectedPanelIds.includes(r.panelId)),
    onAddRegion: handleAddRegion,
    onRemoveRegion: handleRemoveRegion,
    comment,
    setComment: handleCommentChange,
    reworkDue,
    setReworkDue,
    /** UHC-08: có giá trị khi người giữ ô đã rời; FE hỏi người sửa thay. */
    departedHolder,
    reworkReceiver,
    setReworkReceiver,
    /** Nháp yêu cầu sửa của trang được sửa trong lần mở này và chưa gửi (hỏi trước khi rời trang). */
    isDirty: isDraftTouched && hasUnsubmittedDraft,
    targetTask,
    targetTaskResult,
    targetTaskSubmissionId,
    isGate1Review,
    approvalBlockReason,
    approvalBlockText: formatBlockReason(approvalBlockReason, t),
    requestChangesBlockReason,
    requestChangesBlockText: formatBlockReason(requestChangesBlockReason, t),
    approvableStagesText,
    reviewerNamesMap,
    backendError,
    clearBackendError: () => setBackendError(null),
    aiMarksConflict,
    clearAiMarksConflict: () => setAiMarksConflict(null),
    canvasChangedPrompt,
    clearCanvasChangedPrompt: () => setCanvasChangedPrompt(null),
    confirmCanvasChangedApprove: async () => {
      const prompt = canvasChangedPrompt;
      if (
        !prompt ||
        prompt.mode !== 'single' ||
        !prompt.taskId ||
        !prompt.submissionId ||
        isSubmittingRef.current ||
        isSubmitting
      ) {
        return;
      }
      isSubmittingRef.current = true;
      setIsSubmitting(true);
      setBackendError(null);
      const submittingSession = sessionRef.current;
      const initialPageNumber = currentPageRef.current;
      const targetId = prompt.taskId;
      submittingSession?.markDecisionInFlight([targetId]);
      try {
        await assignmentService.approveStageTask(chapterId, targetId, prompt.submissionId, true);
        setCanvasChangedPrompt(null);
        submittingSession?.untrackTask(targetId);
        submittingSession?.unmarkDecisionInFlight([targetId]);
        toast.success(
          prompt.isLettering
            ? t('production.review.approveLetteringSuccessTitle', 'Đã duyệt bóng thoại thành công')
            : t('production.review.approveSuccessTitle', 'Đã duyệt trang thành công'),
        );
        await Promise.all([
          queryClient.refetchQueries({ queryKey: ['task-grid', chapterId], exact: true }),
          queryClient.refetchQueries({
            queryKey: ['chapters', chapterId, 'changeRequests', 'strict'],
            exact: true,
          }),
          seriesId
            ? queryClient.invalidateQueries({ queryKey: ['series-progress', seriesId] })
            : Promise.resolve(),
          seriesId
            ? queryClient.invalidateQueries({ queryKey: getSeriesReviewStatsQueryKey(seriesId) })
            : Promise.resolve(),
          workspaceId
            ? queryClient.invalidateQueries({ queryKey: [EDITOR_DASHBOARD_QUERY_KEY, workspaceId] })
            : Promise.resolve(),
          queryClient.invalidateQueries({ queryKey: ['task-grid-review-queue'] }),
          queryClient.invalidateQueries({ queryKey: ['stage-task-submissions', chapterId] }),
        ]);
        if (
          !prompt.isLettering &&
          currentPageRef.current === initialPageNumber &&
          onPageChange &&
          allPages.length > 0
        ) {
          const freshGrid = queryClient.getQueryData<TaskGridDto>(['task-grid', chapterId]);
          const freshCrs = queryClient.getQueryData<ChangeRequestDto[]>([
            'chapters',
            chapterId,
            'changeRequests',
            'strict',
          ]);
          if (freshGrid?.tasks) {
            const freshStatusList = computePagesReviewStatus({
              pages: allPages,
              tasks: freshGrid.tasks,
              changeRequests: freshCrs || [],
              gate1StageId,
            });
            const statusMap = new Map(freshStatusList.map((s) => [s.pageNumber, s.status]));
            const nextTarget = findNextReviewPage(
              allPages,
              initialPageNumber,
              (p) => statusMap.get(p.pageNumber) === 'review',
            );
            if (nextTarget && nextTarget !== initialPageNumber) {
              onPageChange(nextTarget);
            }
          }
        }
      } catch (err: unknown) {
        submittingSession?.unmarkDecisionInFlight([targetId]);
        if (submittingSession?.isEnded) {
          submittingSession.releaseTasks([targetId]);
        }
        const errorMsg = extractError(err, '');
        setCanvasChangedPrompt(null);
        if (currentPageRef.current === initialPageNumber) {
          setBackendError(errorMsg || t('common.error', 'Lỗi'));
        }
        toast.danger(t('common.error', 'Lỗi'), errorMsg);
      } finally {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    returnFromCanvasChanged: () => {
      const prompt = canvasChangedPrompt;
      setCanvasChangedPrompt(null);
      if (prompt?.isLettering) {
        handleLayerChange('Lettering');
      } else if (isGate1Review) {
        handleLayerChange('Layout');
      } else {
        handleLayerChange('Artwork');
      }
    },
    aiDeviates,
    setAiDeviates,
    approvePage,
    canApproveLettering: Boolean(letteringApprovableTask),
    letteringApprovalBlockReason,
    letteringApprovalBlockText: formatBlockReason(letteringApprovalBlockReason, t),
    approveLettering,
    requestChanges,
    onRetrySubmissions: () => {
      submissionQueries.forEach((q) => q.refetch());
    },
    isSubmissionsLoading,
    isSubmissionsError,
  };
}
