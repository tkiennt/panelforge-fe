import { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { useQuery, useQueries, useQueryClient } from '@tanstack/react-query';
import { assignmentService } from '@/services/assignment.service';
import { EDITOR_DASHBOARD_QUERY_KEY } from './useEditorQueue';
import {
  getApprovablePageTasks,
  getTargetTaskForLayer,
  getApprovalBlockReason,
  getRequestChangesBlockReason,
  formatBlockReason,
  findNextReviewPage,
  isValidBoundingBox,
  type ReviewLayer,
  type BlockReason,
} from '@/roles/editor/views/production/pageReviewRules';
import {
  ClaimSessionManager,
  ClaimSession,
  defaultClaimSessionManager,
} from './stageTaskClaimSession';
import { readDrafts, writeDrafts } from '@/shared/features/script-review/reviewModel';
import type { StageTaskDto, TaskGridDto, TaskGridStageDto, PanelDto } from '@/types';
import { useTranslation } from '@/lib/i18n';
import { useToast } from '@/shared/context/ToastContext';

export interface PageReviewDraft {
  selectedPanelIds: string[];
  layer: ReviewLayer;
  comment: string;
}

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
  isCrLoading?: boolean;
  isCrError?: boolean;
  panels?: PanelDto[];
  isPanelsLoading?: boolean;
  isPanelsError?: boolean;
  allPages?: Array<{ id: string; pageNumber: number }>;
  isPageWaitingReview?: (page: { id: string; pageNumber: number }) => boolean;
  onPageChange?: (page: number) => void;
  claimManager?: ClaimSessionManager;
  onShowToast?: (title: string, message: string, type: 'success' | 'warning' | 'danger') => void;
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
  isCrLoading = false,
  isCrError = false,
  panels = [],
  isPanelsLoading = false,
  isPanelsError = false,
  allPages = [],
  isPageWaitingReview,
  onPageChange,
  claimManager = defaultClaimSessionManager,
  onShowToast,
}: UseStageTaskPageReviewParams) {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [backendError, setBackendError] = useState<string | null>(null);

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
  const { data: reviewQueue = [] } = useQuery({
    queryKey: ['task-grid-review-queue', workspaceId, seriesId],
    queryFn: () =>
      workspaceId
        ? assignmentService.getTaskGridReviewQueue(workspaceId, seriesId ? { seriesId } : undefined)
        : [],
    enabled: Boolean(workspaceId),
    staleTime: 30 * 1000,
  });

  const reviewerNamesMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const item of reviewQueue) {
      if (item.reviewerUserId) {
        map[item.reviewerUserId] =
          item.reviewerName || t('production.review.otherReviewer', 'Người khác đang duyệt');
      }
    }
    return map;
  }, [reviewQueue, t]);

  // Awaiting stage name từ queue thật cho các ô trên trang (Gate 2)
  const awaitingSiblingStageName = useMemo(() => {
    for (const task of currentPageTasks) {
      const qItem = reviewQueue.find((q) => q.taskId === task.id || q.target?.taskId === task.id);
      if (qItem?.awaitingStageName) {
        return qItem.awaitingStageName;
      }
    }
    return null;
  }, [currentPageTasks, reviewQueue]);

  // 1. Quản lý Phiên mở trang (Session Lifecycle)
  // Chỉ phụ thuộc vào chapterId, pageId, currentUserId và điều kiện ổn định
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

    const lotMap = new Map<string, string | null>();
    if (taskGrid.lots) {
      for (const l of taskGrid.lots) {
        lotMap.set(l.id, l.assigneeUserId ?? null);
      }
    }

    // Tìm các ô Submitted đủ điều kiện nhận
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
  ]);

  // Quản lý lớp sửa hiện tại: mặc định 'Layout' nếu Gate 1, ngược lại 'Artwork'
  const defaultLayer: ReviewLayer = isGate1Review ? 'Layout' : 'Artwork';
  const [selectedLayer, setSelectedLayer] = useState<ReviewLayer>(defaultLayer);

  // Khi isGate1Review đổi, đồng bộ layer mặc định
  useEffect(() => {
    setSelectedLayer(isGate1Review ? 'Layout' : 'Artwork');
  }, [isGate1Review]);

  // Quản lý nháp riêng cho từng lớp trong bộ nhớ
  const [layerDrafts, setLayerDrafts] = useState<
    Record<ReviewLayer, { selectedPanelIds: string[]; comment: string }>
  >({
    Artwork: { selectedPanelIds: [], comment: '' },
    Lettering: { selectedPanelIds: [], comment: '' },
    Layout: { selectedPanelIds: [], comment: '' },
  });

  // Khi đổi trang, xoá nháp trong bộ nhớ của trang cũ
  useEffect(() => {
    setLayerDrafts({
      Artwork: { selectedPanelIds: [], comment: '' },
      Lettering: { selectedPanelIds: [], comment: '' },
      Layout: { selectedPanelIds: [], comment: '' },
    });
    setBackendError(null);
  }, [pageId]);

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

    // Lớp đang chọn bị tắt: kiểm tra xem lớp kia có ô hợp lệ không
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

  // Nạp nháp từ localStorage khi targetTask và submissionId đã sẵn sàng (chỉ khi có submissionId)
  const loadedDraftSubmissionKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!targetTask || !targetTaskSubmissionId) {
      loadedDraftSubmissionKeyRef.current = null;
      return;
    }

    const key = `${targetTask.id}:${targetTaskSubmissionId}:${selectedLayer}`;
    if (loadedDraftSubmissionKeyRef.current === key) return;
    loadedDraftSubmissionKeyRef.current = key;

    const saved = loadPageDraft(targetTask.id, targetTaskSubmissionId);
    if (saved) {
      setLayerDrafts((prev) => ({
        ...prev,
        [selectedLayer]: {
          selectedPanelIds: saved.selectedPanelIds || [],
          comment: saved.comment || '',
        },
      }));
    }
  }, [targetTask, targetTaskSubmissionId, selectedLayer]);

  // Lấy giá trị nháp hiện tại của lớp đang chọn
  const currentLayerDraft = layerDrafts[selectedLayer];
  const selectedPanelIds = currentLayerDraft.selectedPanelIds;
  const comment = currentLayerDraft.comment;

  const handleSelectPanel = useCallback(
    (panelId: string) => {
      setBackendError(null);
      setLayerDrafts((prev) => {
        const current = prev[selectedLayer];
        const nextIds = current.selectedPanelIds.includes(panelId)
          ? current.selectedPanelIds.filter((id) => id !== panelId)
          : [...current.selectedPanelIds, panelId];

        const nextDraft = { ...current, selectedPanelIds: nextIds };
        if (targetTask && targetTaskSubmissionId) {
          savePageDraft(targetTask.id, targetTaskSubmissionId, {
            selectedPanelIds: nextIds,
            layer: selectedLayer,
            comment: current.comment,
          });
        }
        return { ...prev, [selectedLayer]: nextDraft };
      });
    },
    [selectedLayer, targetTask, targetTaskSubmissionId],
  );

  const handleLayerChange = useCallback((newLayer: ReviewLayer) => {
    setBackendError(null);
    setSelectedLayer(newLayer);
  }, []);

  const handleCommentChange = useCallback(
    (text: string) => {
      setBackendError(null);
      setLayerDrafts((prev) => {
        const current = prev[selectedLayer];
        const nextDraft = { ...current, comment: text };
        if (targetTask && targetTaskSubmissionId) {
          savePageDraft(targetTask.id, targetTaskSubmissionId, {
            selectedPanelIds: current.selectedPanelIds,
            layer: selectedLayer,
            comment: text,
          });
        }
        return { ...prev, [selectedLayer]: nextDraft };
      });
    },
    [selectedLayer, targetTask, targetTaskSubmissionId],
  );

  // "Còn nháp chưa gửi" phải tính nháp của mọi lớp trên trang
  const hasUnsubmittedDraft = useMemo(() => {
    return (['Artwork', 'Lettering', 'Layout'] as const).some((l) => {
      const d = layerDrafts[l];
      return d.selectedPanelIds.length > 0 || d.comment.trim().length > 0;
    });
  }, [layerDrafts]);

  // Trạng thái chung của dữ liệu (truyền vào cả hai lý do chặn)
  const isOverallDataLoading =
    isTaskGridLoading || isCrLoading || isSubmissionsLoading || isPanelsLoading || isMeLoading;
  const isOverallDataError =
    isTaskGridError || isCrError || isSubmissionsError || isPanelsError || isMeError;

  // Lọc selectedPanelIds theo danh sách khung đã tải của trang
  const validSelectedPanelIds = useMemo(() => {
    if (!panels || panels.length === 0) return selectedPanelIds;
    const validSet = new Set(
      panels.filter((p) => !p.boundingBox || isValidBoundingBox(p.boundingBox)).map((p) => p.id),
    );
    return selectedPanelIds.filter((pid) => validSet.has(pid));
  }, [selectedPanelIds, panels]);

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
    isGate1Review,
    gate1StageId,
  ]);

  // Kiểm tra lý do chặn Yêu cầu sửa
  const requestChangesBlockReason = useMemo<BlockReason | null>(() => {
    return getRequestChangesBlockReason({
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
    });
  }, [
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
  ]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const currentPageRef = useRef(pageNumber);
  currentPageRef.current = pageNumber;

  // Duyệt trang
  const approvePage = useCallback(async () => {
    if (isSubmittingRef.current || isSubmitting || approvalBlockReason) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setBackendError(null);

    const initialPageNumber = currentPageRef.current;

    try {
      const approvable = getApprovablePageTasks({
        tasks: currentPageTasks,
        pageId: pageId!,
        stages: taskGrid?.stages,
        isGate1Review,
        gate1StageId,
      });

      if (approvable.length === 0) return;

      if (approvable.length === 1) {
        await assignmentService.approveStageTask(chapterId, approvable[0].id);
        sessionRef.current?.untrackTask(approvable[0].id);
      } else {
        await assignmentService.approveStageTasks(
          chapterId,
          approvable.map((t) => t.id),
        );
        for (const t of approvable) {
          sessionRef.current?.untrackTask(t.id);
        }
      }

      toast.success(t('production.review.approveSuccessTitle', 'Đã duyệt trang thành công'));

      // Tải lại các query liên quan (không làm thất bại quyết định nếu refetch lỗi)
      try {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['task-grid', chapterId] }),
          queryClient.invalidateQueries({
            queryKey: ['chapters', chapterId, 'changeRequests', 'strict'],
          }),
          seriesId
            ? queryClient.invalidateQueries({ queryKey: ['series-progress', seriesId] })
            : Promise.resolve(),
          workspaceId
            ? queryClient.invalidateQueries({ queryKey: [EDITOR_DASHBOARD_QUERY_KEY, workspaceId] })
            : Promise.resolve(),
          queryClient.invalidateQueries({ queryKey: ['task-grid-review-queue'] }),
          queryClient.invalidateQueries({ queryKey: ['stage-task-submissions', chapterId] }),
        ]);

        // Nếu người dùng chưa chuyển trang khác trong lúc chờ -> tự chuyển sang trang tiếp theo
        if (
          currentPageRef.current === initialPageNumber &&
          onPageChange &&
          allPages.length > 0 &&
          isPageWaitingReview
        ) {
          const nextTarget = findNextReviewPage(allPages, initialPageNumber, isPageWaitingReview);
          if (nextTarget && nextTarget !== initialPageNumber) {
            onPageChange(nextTarget);
          }
        }
      } catch (refetchErr) {
        console.warn('Lỗi làm mới dữ liệu sau duyệt:', refetchErr);
      }
    } catch (error: any) {
      const errorMsg = error?.response?.data?.message || error?.message || '';
      if (error?.status === 409 || error?.response?.status === 409) {
        queryClient.invalidateQueries({ queryKey: ['task-grid', chapterId] });
        queryClient.invalidateQueries({
          queryKey: ['chapters', chapterId, 'changeRequests', 'strict'],
        });
        const notice = t(
          'production.review.dataChangedReloaded',
          'Dữ liệu vừa thay đổi, đã tải lại',
        );
        setBackendError(`${notice}: ${errorMsg}`);
        toast.warning(notice, errorMsg);
        onShowToast?.(notice, errorMsg, 'warning');
      } else {
        const title = t('common.error', 'Lỗi');
        setBackendError(errorMsg || title);
        toast.danger(title, errorMsg);
        onShowToast?.(title, errorMsg, 'danger');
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
    onShowToast,
    t,
    onPageChange,
    allPages,
    isPageWaitingReview,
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

    try {
      const items = validSelectedPanelIds.map((pid) => ({
        panelId: pid,
        layer: targetTaskResult.backendLayer,
        comment: comment.trim(),
      }));

      await assignmentService.requestStageTaskChanges(chapterId, targetTask.id, {
        comment: comment.trim(),
        items,
      });

      // Quyết định xong: không tự nhả ô nữa
      sessionRef.current?.untrackTask(targetTask.id);

      // Xoá nháp khi gửi thành công
      if (targetTaskSubmissionId) {
        clearPageDraft(targetTask.id, targetTaskSubmissionId);
      }
      setLayerDrafts((prev) => ({
        ...prev,
        [selectedLayer]: { selectedPanelIds: [], comment: '' },
      }));

      const successTitle = t('production.review.requestChangesSuccessTitle', 'Đã gửi yêu cầu sửa');
      toast.success(successTitle);
      onShowToast?.(successTitle, '', 'success');

      try {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['task-grid', chapterId] }),
          queryClient.invalidateQueries({
            queryKey: ['chapters', chapterId, 'changeRequests', 'strict'],
          }),
          seriesId
            ? queryClient.invalidateQueries({ queryKey: ['series-progress', seriesId] })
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
    } catch (error: any) {
      const errorMsg = error?.response?.data?.message || error?.message || '';
      if (error?.status === 409 || error?.response?.status === 409) {
        queryClient.invalidateQueries({ queryKey: ['task-grid', chapterId] });
        queryClient.invalidateQueries({
          queryKey: ['chapters', chapterId, 'changeRequests', 'strict'],
        });
        const notice = t(
          'production.review.dataChangedReloaded',
          'Dữ liệu vừa thay đổi, đã tải lại',
        );
        setBackendError(`${notice}: ${errorMsg}`);
        toast.warning(notice, errorMsg);
        onShowToast?.(notice, errorMsg, 'warning');
      } else {
        const title = t('common.error', 'Lỗi');
        setBackendError(errorMsg || title);
        toast.danger(title, errorMsg);
        onShowToast?.(title, errorMsg, 'danger');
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
    chapterId,
    targetTaskSubmissionId,
    selectedLayer,
    queryClient,
    seriesId,
    workspaceId,
    toast,
    onShowToast,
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
    setSelectedPanelIds: (ids: string[]) => {
      setBackendError(null);
      setLayerDrafts((prev) => ({
        ...prev,
        [selectedLayer]: { ...prev[selectedLayer], selectedPanelIds: ids },
      }));
    },
    onSelectPanel: handleSelectPanel,
    comment,
    setComment: handleCommentChange,
    targetTask,
    targetTaskResult,
    isGate1Review,
    approvalBlockReason,
    approvalBlockText: formatBlockReason(approvalBlockReason, t),
    requestChangesBlockReason,
    requestChangesBlockText: formatBlockReason(requestChangesBlockReason, t),
    approvableStagesText,
    reviewerNamesMap,
    backendError,
    clearBackendError: () => setBackendError(null),
    approvePage,
    requestChanges,
  };
}
