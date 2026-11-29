import { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { assignmentService } from '@/services/assignment.service';
import { EDITOR_DASHBOARD_QUERY_KEY } from './useEditorQueue';
import {
  getApprovablePageTasks,
  getTargetTaskForLayer,
  getApprovalBlockReason,
  getRequestChangesBlockReason,
  formatBlockReason,
  type ReviewLayer,
  type BlockReason,
} from '@/roles/editor/views/production/pageReviewRules';
import { readDrafts, writeDrafts } from '@/shared/features/script-review/reviewModel';
import type { StageTaskDto, TaskGridDto, TaskGridStageDto, StageTaskSubmissionDto } from '@/types';
import { useTranslation } from '@/lib/i18n';

export interface PageReviewDraft {
  selectedPanelIds: string[];
  layer: ReviewLayer;
  comment: string;
}

export function loadPageDraft(taskId: string, submissionId: string | null): PageReviewDraft | null {
  const drafts = readDrafts<PageReviewDraft>('pageReview', taskId, submissionId);
  if (drafts.length > 0) return drafts[0];
  if (submissionId !== null) {
    const fallbackDrafts = readDrafts<PageReviewDraft>('pageReview', taskId, null);
    if (fallbackDrafts.length > 0) return fallbackDrafts[0];
  }
  return null;
}

export function savePageDraft(
  taskId: string,
  submissionId: string | null,
  draft: PageReviewDraft,
): void {
  writeDrafts('pageReview', taskId, submissionId, [draft]);
  if (submissionId !== null) {
    writeDrafts('pageReview', taskId, null, [draft]);
  }
}

export function clearPageDraft(taskId: string, submissionId: string | null): void {
  writeDrafts('pageReview', taskId, submissionId, []);
  if (submissionId !== null) {
    writeDrafts('pageReview', taskId, null, []);
  }
}

export interface UseStageTaskPageReviewParams {
  chapterId: string;
  pageId: string | null;
  pageNumber: number;
  workspaceId?: string;
  seriesId?: string;
  currentUserId?: string | null;
  workspaceRole?: string | null;
  activeTab?: string;
  chapterPhase?: string;
  taskGrid: TaskGridDto | null;
  isTaskGridLoading?: boolean;
  isTaskGridError?: boolean;
  pipelineStages?: TaskGridStageDto[];
  gate1StageId?: string | null;
  openCrCount?: number;
  onPageChange?: (page: number) => void;
  nextReviewPage?: number;
  onShowToast?: (
    title: string,
    desc?: string,
    tone?: 'success' | 'danger' | 'warning' | 'info',
  ) => void;
}

export function useStageTaskPageReview({
  chapterId,
  pageId,
  pageNumber,
  workspaceId,
  seriesId,
  currentUserId,
  workspaceRole,
  activeTab = 'review',
  chapterPhase = 'production',
  taskGrid,
  isTaskGridLoading = false,
  isTaskGridError = false,
  pipelineStages = [],
  gate1StageId,
  openCrCount = 0,
  onPageChange,
  nextReviewPage,
  onShowToast,
}: UseStageTaskPageReviewParams) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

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

  // Hàng đợi duyệt để tra cứu tên Editor khác đang duyệt
  const { data: reviewQueue = [] } = useQuery({
    queryKey: ['task-grid-review-queue', workspaceId, seriesId],
    queryFn: () =>
      workspaceId && typeof assignmentService.getTaskGridReviewQueue === 'function'
        ? assignmentService
            .getTaskGridReviewQueue(workspaceId, seriesId ? { seriesId } : undefined)
            .catch(() => [])
        : [],
    enabled: Boolean(workspaceId),
    staleTime: 30 * 1000,
  });

  const reviewerNamesMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const item of reviewQueue) {
      if (item.reviewerUserId && item.reviewerName) {
        map[item.reviewerUserId] = item.reviewerName;
      }
    }
    return map;
  }, [reviewQueue]);

  // Map các lần nộp đang chờ (Pending) của các ô trên trang
  const [pendingSubmissionsMap, setPendingSubmissionsMap] = useState<
    Record<string, { submittedByUserId?: string | null; submissionId?: string | null }>
  >({});
  const [isSubmissionsLoading, setIsSubmissionsLoading] = useState(false);

  // Tải danh sách lần nộp cho các ô Submitted trên trang
  useEffect(() => {
    let isCancelled = false;
    const candidateTasks = currentPageTasks.filter(
      (t) => t.status === 'Submitted' || t.status === 'UnderReview',
    );

    if (!chapterId || candidateTasks.length === 0) {
      setPendingSubmissionsMap({});
      return;
    }

    setIsSubmissionsLoading(true);
    Promise.all(
      candidateTasks.map(async (task) => {
        try {
          const subs =
            typeof assignmentService.getStageTaskSubmissions === 'function'
              ? await assignmentService.getStageTaskSubmissions(chapterId, task.id)
              : [];
          const pending = subs.find((s) => s.status === 'Pending' || (s.status as any) === 0);
          return {
            taskId: task.id,
            submittedByUserId: pending?.submittedByUserId ?? null,
            submissionId: pending?.id ?? null,
          };
        } catch {
          return {
            taskId: task.id,
            submittedByUserId: null,
            submissionId: null,
          };
        }
      }),
    ).then((results) => {
      if (isCancelled) return;
      const map: Record<
        string,
        { submittedByUserId?: string | null; submissionId?: string | null }
      > = {};
      for (const r of results) {
        map[r.taskId] = {
          submittedByUserId: r.submittedByUserId,
          submissionId: r.submissionId,
        };
      }
      setPendingSubmissionsMap(map);
      setIsSubmissionsLoading(false);
    });

    return () => {
      isCancelled = true;
    };
  }, [chapterId, currentPageTasks]);

  // Quản lý phiên mở trang và tự nhận ô (claim) một lần / nhả khi đổi trang
  const sessionCounterRef = useRef(0);
  const currentSessionRef = useRef({
    id: 0,
    isCancelled: false,
    claimedTaskIds: new Set<string>(),
  });
  const attemptedTaskIdsRef = useRef<Set<string>>(new Set());

  // Lưu vết các ô người dùng đã giữ từ trước khi mở trang (không tự nhả)
  const preExistingHeldTaskIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const preExisting = new Set<string>();
    for (const t of currentPageTasks) {
      if (t.status === 'UnderReview' && t.reviewerUserId === currentUserId) {
        preExisting.add(t.id);
      }
    }
    preExistingHeldTaskIdsRef.current = preExisting;
  }, [pageId, currentPageTasks, currentUserId]);

  // Điều kiện đủ để nhận ô:
  // Editor, tab review, chương Production, dữ liệu đã tải xong
  const isEligibleToClaim =
    isEditor &&
    activeTab === 'review' &&
    chapterPhase === 'production' &&
    !isTaskGridLoading &&
    !isTaskGridError &&
    !isSubmissionsLoading &&
    Boolean(taskGrid && pageId);

  // Nhận ô khi mở trang
  useEffect(() => {
    const session = {
      id: ++sessionCounterRef.current,
      isCancelled: false,
      claimedTaskIds: new Set<string>(),
    };
    currentSessionRef.current = session;
    attemptedTaskIdsRef.current.clear();

    if (!isEligibleToClaim) {
      return () => {
        session.isCancelled = true;
        for (const taskId of session.claimedTaskIds) {
          assignmentService.releaseStageTaskReview(chapterId, taskId).catch(() => {});
        }
        session.claimedTaskIds.clear();
      };
    }

    const lotMap = new Map<string, string | null>();
    if (taskGrid?.lots) {
      for (const l of taskGrid.lots) {
        lotMap.set(l.id, l.assigneeUserId ?? null);
      }
    }

    // Tìm các ô Submitted đủ điều kiện nhận
    const claimCandidates = currentPageTasks.filter((t) => {
      if (t.status !== 'Submitted') return false;
      if (t.isInputOutdated) return false;

      // Kiểm tra người làm (lot assignee hoặc task assignee)
      const lotAssignee = t.lotId ? lotMap.get(t.lotId) : null;
      const isSelfLot =
        currentUserId && (t.assigneeUserId === currentUserId || lotAssignee === currentUserId);
      if (isSelfLot) return false;

      // Chưa biết người nộp thì chưa nhận ô
      const subInfo = pendingSubmissionsMap[t.id];
      if (!subInfo) return false;
      if (currentUserId && subInfo.submittedByUserId === currentUserId) return false;

      return true;
    });

    for (const candidate of claimCandidates) {
      if (attemptedTaskIdsRef.current.has(candidate.id)) continue;
      attemptedTaskIdsRef.current.add(candidate.id);

      if (typeof assignmentService.openStageTaskReview === 'function') {
        assignmentService
          .openStageTaskReview(chapterId, candidate.id)
          .then(() => {
            if (session.isCancelled) {
              // Đã rời trang trong lúc yêu cầu nhận đang bay -> nhả ngay
              assignmentService
                .releaseStageTaskReview?.(chapterId, candidate.id)
                ?.catch?.(() => {});
              return;
            }
            session.claimedTaskIds.add(candidate.id);
            queryClient.invalidateQueries({ queryKey: ['task-grid', chapterId] });
          })
          .catch(() => {
            // Bỏ qua lỗi nhận ô, không nhận lại liên tục
          });
      }
    }

    return () => {
      session.isCancelled = true;
      for (const taskId of session.claimedTaskIds) {
        if (typeof assignmentService.releaseStageTaskReview === 'function') {
          assignmentService.releaseStageTaskReview(chapterId, taskId).catch(() => {});
        }
      }
      session.claimedTaskIds.clear();
    };
  }, [
    chapterId,
    pageId,
    activeTab,
    isEligibleToClaim,
    currentPageTasks,
    pendingSubmissionsMap,
    currentUserId,
    queryClient,
    taskGrid?.lots,
  ]);

  // Quản lý lớp sửa hiện tại: mặc định 'Artwork' hoặc 'Layout' nếu Gate 1
  const isGate1Review = useMemo(() => {
    return currentPageTasks.some((t) => {
      const st = pipelineStages.find((s) => s.id === t.pipelineStageId);
      return Boolean(st?.isApprovalGate && st?.stageOrder === 1);
    });
  }, [currentPageTasks, pipelineStages]);

  const defaultLayer: ReviewLayer = isGate1Review ? 'Layout' : 'Artwork';
  const [selectedLayer, setSelectedLayer] = useState<ReviewLayer>(defaultLayer);
  const [selectedPanelIds, setSelectedPanelIds] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  // Xác định ô nhận yêu cầu sửa theo lớp
  const targetTaskResult = useMemo(() => {
    return getTargetTaskForLayer({
      pageTasks: currentPageTasks,
      stages: pipelineStages,
      layer: selectedLayer,
      isGate1Review,
      gate1StageId,
    });
  }, [currentPageTasks, pipelineStages, selectedLayer, isGate1Review, gate1StageId]);

  const targetTask = targetTaskResult.task;
  const targetTaskSubmissionId = targetTask
    ? (pendingSubmissionsMap[targetTask.id]?.submissionId ?? null)
    : null;

  // Khôi phục nháp theo targetTask và submissionId đang chờ
  const lastLoadedDraftKeyRef = useRef<string | null>(null);
  const hasUserEditedRef = useRef(false);
  const currentTaskIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!targetTask) {
      currentTaskIdRef.current = null;
      hasUserEditedRef.current = false;
      return;
    }

    const taskId = targetTask.id;
    const isNewTask = currentTaskIdRef.current !== taskId;
    currentTaskIdRef.current = taskId;

    const submissionId = targetTaskSubmissionId;
    const key = `${taskId}:${submissionId ?? 'none'}`;
    if (lastLoadedDraftKeyRef.current === key) return;
    lastLoadedDraftKeyRef.current = key;

    // Nếu cùng một task và người dùng đã gõ dữ liệu, không ghi đè
    if (!isNewTask && hasUserEditedRef.current) {
      return;
    }

    hasUserEditedRef.current = false;
    const saved = loadPageDraft(taskId, submissionId);
    if (saved) {
      setSelectedPanelIds(saved.selectedPanelIds || []);
      setSelectedLayer(saved.layer || defaultLayer);
      setComment(saved.comment || '');
    } else {
      setSelectedPanelIds([]);
      setComment('');
    }
  }, [targetTask, targetTaskSubmissionId, defaultLayer]);

  // Tự động lưu nháp khi người dùng thay đổi dữ liệu
  useEffect(() => {
    if (!targetTask || !hasUserEditedRef.current) return;
    savePageDraft(targetTask.id, targetTaskSubmissionId, {
      selectedPanelIds,
      layer: selectedLayer,
      comment,
    });
  }, [selectedPanelIds, selectedLayer, comment, targetTask, targetTaskSubmissionId]);

  const handleSelectPanel = useCallback((panelId: string) => {
    hasUserEditedRef.current = true;
    setSelectedPanelIds((prev) =>
      prev.includes(panelId) ? prev.filter((id) => id !== panelId) : [...prev, panelId],
    );
  }, []);

  const handleLayerChange = useCallback((layer: ReviewLayer) => {
    hasUserEditedRef.current = true;
    setSelectedLayer(layer);
  }, []);

  const handleCommentChange = useCallback((text: string) => {
    hasUserEditedRef.current = true;
    setComment(text);
  }, []);

  const hasUnsubmittedDraft = useMemo(() => {
    return selectedPanelIds.length > 0 || comment.trim().length > 0;
  }, [selectedPanelIds, comment]);

  // Kiểm tra lý do chặn Duyệt trang
  const approvalBlockReason = useMemo<BlockReason | null>(() => {
    return getApprovalBlockReason({
      chapterPhase,
      isDataLoading: isTaskGridLoading,
      isDataError: isTaskGridError,
      pageTasks: currentPageTasks,
      stages: pipelineStages,
      chapterTasks: taskGrid?.tasks,
      currentUserId,
      openCrCount,
      hasUnsubmittedDraft,
      lots: taskGrid?.lots,
      pendingSubmissionsMap,
      reviewerNamesMap,
    });
  }, [
    chapterPhase,
    isTaskGridLoading,
    isTaskGridError,
    currentPageTasks,
    pipelineStages,
    taskGrid?.tasks,
    taskGrid?.lots,
    currentUserId,
    openCrCount,
    hasUnsubmittedDraft,
    pendingSubmissionsMap,
    reviewerNamesMap,
  ]);

  // Kiểm tra lý do chặn Yêu cầu sửa
  const requestChangesBlockReason = useMemo<BlockReason | null>(() => {
    return getRequestChangesBlockReason({
      chapterPhase,
      isDataLoading: isTaskGridLoading,
      isDataError: isTaskGridError,
      selectedPanelIds,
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
    isTaskGridLoading,
    isTaskGridError,
    selectedPanelIds,
    comment,
    targetTask,
    targetTaskResult.disabledReason,
    currentUserId,
    taskGrid?.lots,
    pendingSubmissionsMap,
    reviewerNamesMap,
  ]);

  // Duyệt trang
  const approvePage = useCallback(async () => {
    if (isSubmittingRef.current || isSubmitting || approvalBlockReason) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      const approvable = getApprovablePageTasks({
        tasks: currentPageTasks,
        pageId: pageId!,
        stages: pipelineStages,
      });

      if (approvable.length === 0) return;

      if (approvable.length === 1) {
        await assignmentService.approveStageTask(chapterId, approvable[0].id);
        currentSessionRef.current.claimedTaskIds.delete(approvable[0].id);
      } else {
        await assignmentService.approveStageTasks(
          chapterId,
          approvable.map((t) => t.id),
        );
        for (const t of approvable) {
          currentSessionRef.current.claimedTaskIds.delete(t.id);
        }
      }

      await queryClient.invalidateQueries({ queryKey: ['task-grid', chapterId] });
      await queryClient.invalidateQueries({ queryKey: ['chapters', chapterId, 'changeRequests'] });
      await queryClient.invalidateQueries({ queryKey: ['chapters', chapterId] });
      await queryClient.invalidateQueries({ queryKey: [EDITOR_DASHBOARD_QUERY_KEY] });
      await queryClient.invalidateQueries({ queryKey: ['task-grid-review-queue'] });

      onShowToast?.(
        t('production.review.approveSuccessTitle', 'Đã duyệt trang thành công'),
        undefined,
        'success',
      );

      // Chuyển sang trang chờ duyệt tiếp theo nếu có
      if (nextReviewPage && onPageChange) {
        onPageChange(nextReviewPage);
      }
    } catch (error: any) {
      if (error?.status === 409 || error?.response?.status === 409) {
        await queryClient.invalidateQueries({ queryKey: ['task-grid', chapterId] });
        await queryClient.invalidateQueries({
          queryKey: ['chapters', chapterId, 'changeRequests'],
        });
        const msg = error.message || error.response?.data?.message || '';
        onShowToast?.(
          t('production.review.dataChangedReloaded', 'Dữ liệu vừa thay đổi, đã tải lại'),
          msg,
          'warning',
        );
      } else {
        const msg = error.message || error.response?.data?.message || '';
        onShowToast?.(t('common.error', 'Lỗi'), msg, 'danger');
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
    pipelineStages,
    chapterId,
    queryClient,
    onShowToast,
    t,
    nextReviewPage,
    onPageChange,
  ]);

  // Gửi yêu cầu sửa
  const requestChanges = useCallback(async () => {
    if (isSubmittingRef.current || isSubmitting || requestChangesBlockReason || !targetTask) {
      return;
    }
    if (selectedPanelIds.length === 0) return;

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      const items = selectedPanelIds.map((pid) => ({
        panelId: pid,
        layer: targetTaskResult.backendLayer,
        comment: comment.trim(),
      }));

      await assignmentService.requestStageTaskChanges(chapterId, targetTask.id, {
        comment: comment.trim(),
        items,
      });

      // Quyết định xong: không tự nhả ô nữa
      currentSessionRef.current.claimedTaskIds.delete(targetTask.id);

      // Xoá nháp khi gửi thành công
      clearPageDraft(targetTask.id, targetTaskSubmissionId);
      setSelectedPanelIds([]);
      setComment('');

      await queryClient.invalidateQueries({ queryKey: ['task-grid', chapterId] });
      await queryClient.invalidateQueries({ queryKey: ['chapters', chapterId, 'changeRequests'] });
      await queryClient.invalidateQueries({ queryKey: ['chapters', chapterId] });
      await queryClient.invalidateQueries({ queryKey: [EDITOR_DASHBOARD_QUERY_KEY] });
      await queryClient.invalidateQueries({ queryKey: ['task-grid-review-queue'] });

      onShowToast?.(
        t('production.review.requestChangesSuccessTitle', 'Đã gửi yêu cầu sửa'),
        undefined,
        'success',
      );
    } catch (error: any) {
      if (error?.status === 409 || error?.response?.status === 409) {
        await queryClient.invalidateQueries({ queryKey: ['task-grid', chapterId] });
        await queryClient.invalidateQueries({
          queryKey: ['chapters', chapterId, 'changeRequests'],
        });
        const msg = error.message || error.response?.data?.message || '';
        onShowToast?.(
          t('production.review.dataChangedReloaded', 'Dữ liệu vừa thay đổi, đã tải lại'),
          msg,
          'warning',
        );
      } else {
        const msg = error.message || error.response?.data?.message || '';
        onShowToast?.(t('common.error', 'Lỗi'), msg, 'danger');
      }
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  }, [
    isSubmitting,
    requestChangesBlockReason,
    targetTask,
    selectedPanelIds,
    targetTaskResult.backendLayer,
    comment,
    chapterId,
    targetTaskSubmissionId,
    queryClient,
    onShowToast,
    t,
  ]);

  // Các công đoạn sẽ được duyệt khi bấm Duyệt
  const approvableStagesText = useMemo(() => {
    const approvable = getApprovablePageTasks({
      tasks: currentPageTasks,
      pageId: pageId || '',
      stages: pipelineStages,
    });
    const names = approvable
      .map((t) => pipelineStages.find((s) => s.id === t.pipelineStageId)?.name)
      .filter(Boolean);
    return names.join(', ');
  }, [currentPageTasks, pageId, pipelineStages]);

  return {
    isEditor,
    isSubmitting,
    selectedLayer,
    setSelectedLayer: handleLayerChange,
    selectedPanelIds,
    setSelectedPanelIds,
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
    approvePage,
    requestChanges,
  };
}
