import React, { useState } from 'react';
import type { ReworkCandidatesDto } from '@/types/pipeline';
import type { ReworkReceiverChoice } from '@/roles/editor/hooks/useStageTaskPageReview';
import { DepartedHolderChoice } from './DepartedHolderChoice';
import { isStaleDataError } from '@/lib/api-error';
import { useQueryClient } from '@tanstack/react-query';
import type { PanelDto, StageTaskDto, TaskGridStageDto } from '@/types';
import type { ChangeRequestDto } from '@/types/pipeline';
import type { ConsistencyFindingDto } from '@/types/pipeline';
import type { ReviewLayer, BlockReason } from './pageReviewRules';
import {
  ConsistencyChecks,
  PageStageList,
  ReturnTaskForm,
  ReviewChecklist,
} from './PageReviewTools';
import { Button, ButtonLink } from '@/shared/ui/Button';
import { Field, Textarea } from '@/shared/ui/Field';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { StatusText } from '@/shared/ui/dashboard/StatusText';
import { findingTone } from '@/roles/editor/views/review-shared/statusTone';
import { ReasonForm } from '@/shared/components/ReasonForm';
import { assignmentService, extractError } from '@/services/assignment.service';
import { getDisputeInfo } from '@/services/pending/changeRequestDispute.adapter';
import { features } from '@/config/features';
import {
  EDITOR_DASHBOARD_QUERY_KEY,
  getSeriesReviewStatsQueryKey,
} from '@/roles/editor/hooks/useEditorQueue';
import type { DraftRegion } from '@/roles/editor/hooks/useStageTaskPageReview';
import { useToast } from '@/shared/context/ToastContext';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';

export interface PageReviewPanelProps {
  pageNumber: number;
  panels: PanelDto[];
  selectedPanelIds: string[];
  onSelectPanel: (panelId: string) => void;
  selectedLayer: ReviewLayer;
  onLayerChange: (layer: ReviewLayer) => void;
  comment: string;
  onCommentChange: (text: string) => void;
  isGate1Review: boolean;
  canReview: boolean;
  /** Trang có bài nộp đang chờ duyệt hoặc đang sửa; false thì ẩn form yêu cầu sửa và nút Duyệt. */
  hasSubmission?: boolean;
  noSubmissionNotice?: string | null;
  isSubmitting: boolean;
  approvalBlockText: string | null;
  approvalBlockReason: BlockReason | null;
  requestChangesBlockText: string | null;
  requestChangesBlockReason: BlockReason | null;
  approvableStagesText: string;
  onApprove: () => void;
  /** Duyệt riêng công đoạn Chữ / Bóng thoại (độc lập với Tranh). */
  canApproveLettering?: boolean;
  letteringApprovalBlockReason?: BlockReason | null;
  letteringApprovalBlockText?: string | null;
  onApproveLettering?: () => void;
  onRequestChanges: () => void;
  /** ASG-12: hạn sửa (yyyy-mm-dd) gửi kèm yêu cầu sửa; không truyền thì ẩn ô chọn hạn. */
  reworkDue?: string;
  onReworkDueChange?: (value: string) => void;
  /** TASK-425.36: đánh dấu lý do "Lệch so với bước trước (AI)"; không truyền thì ẩn ô chọn. */
  aiDeviates?: boolean;
  /** UHC-08: người giữ ô đã rời; hỏi người sửa thay. */
  departedHolder?: ReworkCandidatesDto | null;
  reworkReceiver?: ReworkReceiverChoice | null;
  onReworkReceiverChange?: (next: ReworkReceiverChoice) => void;
  onAiDeviatesChange?: (value: boolean) => void;
  changeRequests: ChangeRequestDto[];
  v3ReworkTasks: StageTaskDto[];
  totalPageOpenCount: number;
  isCrLoading: boolean;
  isCrError: boolean;
  isTaskGridLoading?: boolean;
  isTaskGridError: boolean;
  onRetryCr: () => void;
  onRetryTaskGrid?: () => void;
  isMeError?: boolean;
  onRetryMe?: () => void;
  isSubmissionsError?: boolean;
  onRetrySubmissions?: () => void;
  isPanelsError?: boolean;
  onRetryPanels?: () => void;
  panelNumberMap: Map<string, number>;
  onOpenHistory: () => void;
  /** Mục "Ghi chú trang" đặt trên nút lịch sử. */
  pageNotesSlot?: React.ReactNode;
  currentPhase: string;
  reviewerNotice?: string | null;
  backendError?: string | null;
  onClearBackendError?: () => void;
  isV2Chapter?: boolean;
  v2LegacyTaskUrl?: string | null;
  isNoProductionTasks?: boolean;
  chapterId?: string;
  workspaceId?: string;
  seriesId?: string;
  currentUserId?: string | null;
  workspaceRole?: string | null;
  memberNamesMap?: Map<string, string>;
  taskAttemptMap?: Map<string, number>;
  consistencyFindings?: ConsistencyFindingDto[];
  findingFrameMap?: Map<string, number>;
  /** Các ô của trang: hiện trạng thái công đoạn, mở lại ô đã duyệt, trả một ô đang chờ duyệt. */
  pageTasks?: StageTaskDto[];
  stages?: TaskGridStageDto[];
  pageImageUrl?: string | null;
  regions?: DraftRegion[];
  /** Editor được mở lại ô đã duyệt và chạy kiểm tra nhất quán, kể cả khi trang không còn chờ duyệt. */
  canUseTools?: boolean;
  defaultConsistencyOpen?: boolean;
  onOpenPage?: (pageNumber: number) => void;
  onReturnDraftChange?: (dirty: boolean) => void;
  onVerifyCr?: (crId: string) => Promise<void>;
  onReopenCr?: (crId: string, reason: string) => Promise<void>;
  onRejectCr?: (crId: string, reason: string) => Promise<void>;
  onKeepCr?: (crId: string, reply: string) => Promise<void>;
  onTriageFinding?: (
    findingId: string,
    decision: 'Confirmed' | 'Rejected' | 'Ignored' | 'NeedsClarification',
    note?: string,
  ) => Promise<void>;
}

export const PageReviewPanel: React.FC<PageReviewPanelProps> = ({
  pageNumber,
  panels = [],
  selectedPanelIds = [],
  onSelectPanel,
  selectedLayer,
  onLayerChange,
  comment = '',
  onCommentChange,
  isGate1Review = false,
  canReview = false,
  hasSubmission = true,
  noSubmissionNotice,
  isSubmitting = false,
  approvalBlockText,
  approvalBlockReason,
  requestChangesBlockText,
  requestChangesBlockReason,
  approvableStagesText = '',
  onApprove,
  canApproveLettering = false,
  letteringApprovalBlockReason = null,
  letteringApprovalBlockText = null,
  onApproveLettering,
  onRequestChanges,
  reworkDue,
  onReworkDueChange,
  aiDeviates = false,
  departedHolder,
  reworkReceiver,
  onReworkReceiverChange,
  onAiDeviatesChange,
  changeRequests = [],
  v3ReworkTasks = [],
  totalPageOpenCount = 0,
  isCrLoading = false,
  isCrError = false,
  isTaskGridLoading = false,
  isTaskGridError = false,
  onRetryCr,
  onRetryTaskGrid,
  isMeError = false,
  onRetryMe,
  isSubmissionsError = false,
  onRetrySubmissions,
  isPanelsError = false,
  onRetryPanels,
  panelNumberMap = new Map(),
  onOpenHistory,
  pageNotesSlot,
  currentPhase,
  reviewerNotice,
  backendError,
  onClearBackendError,
  isV2Chapter = false,
  v2LegacyTaskUrl,
  isNoProductionTasks = false,
  chapterId,
  workspaceId,
  seriesId,
  currentUserId,
  workspaceRole,
  memberNamesMap = new Map(),
  taskAttemptMap = new Map(),
  consistencyFindings = [],
  findingFrameMap = new Map(),
  pageTasks = [],
  stages = [],
  pageImageUrl,
  regions = [],
  canUseTools = false,
  defaultConsistencyOpen = false,
  onOpenPage,
  onReturnDraftChange,
  onVerifyCr,
  onReopenCr,
  onRejectCr,
  onKeepCr,
  onTriageFinding,
}) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [localBackendError, setLocalBackendError] = useState<string | null>(null);
  const [isConsistencyOpen, setIsConsistencyOpen] = useState(defaultConsistencyOpen);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [activeReasonPrompt, setActiveReasonPrompt] = useState<{
    type:
      'rejectCr' | 'agreeCloseDispute' | 'keepCr' | 'reopenCr' | 'triageIgnore' | 'triageClarify';
    crId?: string;
    findingId?: string;
  } | null>(null);

  const displayedBackendError = localBackendError || backendError;

  const handleClearError = () => {
    setLocalBackendError(null);
    onClearBackendError?.();
  };

  const isProducer = workspaceRole === 'Producer' || workspaceRole === '1';

  const canRejectCr = (cr: ChangeRequestDto) => {
    if (!canReview) return false;
    if (currentUserId && cr.responsibleUserId === currentUserId) return false;
    if (currentUserId && cr.createdByUserId !== currentUserId && !isProducer) return false;
    return true;
  };

  const canVerifyCr = (cr: ChangeRequestDto) => {
    if (!canReview) return false;
    if (currentUserId && cr.responsibleUserId === currentUserId) return false;
    return true;
  };

  const canReopenCr = (cr: ChangeRequestDto) => {
    if (!canReview) return false;
    if (currentUserId && cr.responsibleUserId === currentUserId) return false;
    return true;
  };

  const handleActionSuccess = (msg: string) => {
    if (chapterId) {
      queryClient.invalidateQueries({ queryKey: ['change-requests', chapterId] });
      queryClient.invalidateQueries({
        queryKey: ['chapters', chapterId, 'changeRequests', 'strict'],
      });
      queryClient.invalidateQueries({ queryKey: ['task-grid', chapterId] });
      queryClient.invalidateQueries({ queryKey: ['consistency-findings', chapterId] });
      queryClient.invalidateQueries({ queryKey: ['visual-consistency', chapterId] });
    }
    if (workspaceId) {
      queryClient.invalidateQueries({ queryKey: [EDITOR_DASHBOARD_QUERY_KEY, workspaceId] });
    }
    if (seriesId) {
      queryClient.invalidateQueries({ queryKey: ['series-progress', seriesId] });
      queryClient.invalidateQueries({ queryKey: getSeriesReviewStatsQueryKey(seriesId) });
    }
    onRetryCr?.();
    onRetryTaskGrid?.();
    toast.success(t('common.success', 'Thành công'), msg);
  };

  const handleActionError = (err: unknown, defaultMsg: string) => {
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? (err as { status?: number }).status
        : undefined;
    const is409 = status === 409;
    const is403 = status === 403;

    if (is409) {
      if (chapterId) {
        queryClient.invalidateQueries({ queryKey: ['change-requests', chapterId] });
        queryClient.invalidateQueries({ queryKey: ['task-grid', chapterId] });
      }
      onRetryCr?.();
      onRetryTaskGrid?.();
      const conflictMsg = isStaleDataError(err)
        ? t('production.review.conflictReloaded', 'Dữ liệu vừa thay đổi, đã tải lại')
        : extractError(err, defaultMsg);
      setLocalBackendError(conflictMsg);
      toast.warning(t('common.notice', 'Thông báo'), conflictMsg);
      return;
    }

    const msg = extractError(err, defaultMsg);
    if (is403) {
      setLocalBackendError(msg);
    }
    toast.danger(t('common.error', 'Lỗi'), msg);
  };

  const handleReject = async (crId: string, reason: string) => {
    if (actionBusyId) return;
    setActionBusyId(crId);
    setLocalBackendError(null);
    try {
      if (onRejectCr) {
        await onRejectCr(crId, reason);
      } else if (chapterId) {
        await assignmentService.rejectChangeRequest(chapterId, crId, reason);
      }
      handleActionSuccess(t('production.review.crRejectSuccess', 'Đã bỏ yêu cầu sửa'));
      setActiveReasonPrompt(null);
    } catch (err) {
      handleActionError(err, t('production.review.rejectCrError', 'Không thể bỏ yêu cầu sửa'));
    } finally {
      setActionBusyId(null);
    }
  };

  const handleVerify = async (crId: string) => {
    if (actionBusyId) return;
    setActionBusyId(crId);
    setLocalBackendError(null);
    try {
      if (onVerifyCr) {
        await onVerifyCr(crId);
      } else if (chapterId) {
        await assignmentService.verifyChangeRequest(
          chapterId,
          crId,
          t('production.review.verifyDefaultNote', 'Đạt'),
        );
      }
      handleActionSuccess(
        t('production.review.crVerifySuccess', 'Đã xác nhận đạt và đóng yêu cầu'),
      );
    } catch (err) {
      handleActionError(
        err,
        t('production.review.verifyCrError', 'Không thể xác minh yêu cầu sửa'),
      );
    } finally {
      setActionBusyId(null);
    }
  };

  const handleReopen = async (crId: string, reason: string) => {
    if (actionBusyId) return;
    setActionBusyId(crId);
    setLocalBackendError(null);
    try {
      if (onReopenCr) {
        await onReopenCr(crId, reason);
      } else if (chapterId) {
        await assignmentService.reopenChangeRequest(chapterId, crId, reason);
      }
      handleActionSuccess(t('production.review.crReopenSuccess', 'Đã mở lại yêu cầu sửa'));
      setActiveReasonPrompt(null);
    } catch (err) {
      handleActionError(err, t('production.review.reopenCrError', 'Không thể mở lại yêu cầu sửa'));
    } finally {
      setActionBusyId(null);
    }
  };

  const handleKeep = async (crId: string, reply: string) => {
    if (actionBusyId) return;
    setActionBusyId(crId);
    setLocalBackendError(null);
    try {
      if (onKeepCr) {
        await onKeepCr(crId, reply);
      } else {
        if (!chapterId) {
          throw new Error(t('production.review.keepCrError', 'Không thể giữ yêu cầu sửa'));
        }
        await assignmentService.keepChangeRequest(chapterId, crId, reply);
      }
      handleActionSuccess(t('production.review.keepCrSuccess', 'Đã giữ yêu cầu sửa'));
      setActiveReasonPrompt(null);
    } catch (err) {
      handleActionError(err, t('production.review.keepCrError', 'Không thể giữ yêu cầu sửa'));
    } finally {
      setActionBusyId(null);
    }
  };

  const handleTriage = async (
    findingId: string,
    decision: 'Confirmed' | 'Rejected' | 'Ignored' | 'NeedsClarification',
    note?: string,
  ) => {
    if (actionBusyId) return;
    setActionBusyId(findingId);
    setLocalBackendError(null);
    try {
      if (onTriageFinding) {
        await onTriageFinding(findingId, decision, note);
      } else if (chapterId) {
        await assignmentService.triageConsistencyFinding(chapterId, findingId, decision, note);
      }
      handleActionSuccess(t('production.review.triageSuccess', 'Đã cập nhật phân loại phát hiện'));
      setActiveReasonPrompt(null);
    } catch (err) {
      handleActionError(err, t('production.review.triageError', 'Lỗi phân loại phát hiện'));
    } finally {
      setActionBusyId(null);
    }
  };

  const resolveCrStatus = (cr: ChangeRequestDto, isDisputed: boolean) => {
    const s = String(cr.status);
    if (isDisputed) {
      return { tone: 'todo' as const, label: t('production.crStatus.disputed', 'Bị phản đối') };
    }
    if (s === 'Open') {
      return { tone: 'rework' as const, label: t('production.crStatus.inProgress', 'Đang sửa') };
    }
    if (s === 'Resolved') {
      return {
        tone: 'todo' as const,
        label: t('production.crStatus.resubmitted', 'Đã nộp lại'),
      };
    }
    if (s === 'Verified') {
      return { tone: 'done' as const, label: t('production.crStatus.verified', 'Đã xác nhận') };
    }
    if (s === 'Rejected') {
      return { tone: 'waiting' as const, label: t('production.crStatus.rejected', 'Đã từ chối') };
    }
    return { tone: 'waiting' as const, label: s };
  };

  const resolveFrameLabel = (cr: ChangeRequestDto) => {
    let frameStr = '';
    if (cr.panelId) {
      const panelNum = panelNumberMap.get(cr.panelId);
      frameStr = panelNum != null ? `K${panelNum}` : t('production.review.frame', 'Khung');
    } else {
      frameStr = t('production.review.fullPage', 'Cả trang');
    }

    const layerStr = cr.layer
      ? (cr.layer as string) === 'Layout'
        ? t('production.review.layerLayout', 'Bố cục')
        : cr.layer === 'Lettering'
          ? t('production.review.layerLettering', 'Chữ')
          : t('production.review.layerArtwork', 'Tranh')
      : null;

    return layerStr ? `${frameStr} · ${layerStr}` : frameStr;
  };

  const formatMeta = (
    responsibleUserId?: string | null,
    taskId?: string | null,
    dateStr?: string | null,
  ) => {
    const parts: string[] = [];
    if (responsibleUserId) {
      const name = memberNamesMap.get(responsibleUserId) || responsibleUserId;
      parts.push(name);
    }
    if (taskId) {
      const attempt = taskAttemptMap.get(taskId);
      if (attempt != null && attempt > 0) {
        parts.push(t('production.review.roundN', { round: attempt }, `vòng ${attempt}`));
      }
    }
    if (dateStr) {
      const d = new Date(dateStr);
      if (!isNaN(d.getTime())) {
        const dd = String(d.getDate()).padStart(2, '0');
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        parts.push(`${dd}/${mm}`);
      }
    }
    return parts.join(' · ');
  };

  const formatTaskMeta = (task: StageTaskDto) => {
    const parts: string[] = [];
    if (task.assigneeUserId) {
      const name = memberNamesMap.get(task.assigneeUserId) || task.assigneeUserId;
      parts.push(name);
    }
    if (task.attemptCount != null && task.attemptCount > 0) {
      parts.push(
        t('production.review.roundN', { round: task.attemptCount }, `vòng ${task.attemptCount}`),
      );
    }
    const dStr = task.startedAt;
    if (dStr) {
      const d = new Date(dStr);
      if (!isNaN(d.getTime())) {
        const dd = String(d.getDate()).padStart(2, '0');
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        parts.push(`${dd}/${mm}`);
      }
    }
    return parts.join(' · ');
  };

  const resolveTaskFrameLabel = (task: StageTaskDto) => {
    let frameStr = '';
    if (task.flaggedPanelIds && task.flaggedPanelIds.length > 0) {
      const nums = task.flaggedPanelIds
        .map((pid) => panelNumberMap.get(pid))
        .filter((n): n is number => n != null);
      frameStr =
        nums.length > 0
          ? nums.map((n) => `K${n}`).join(', ')
          : t('production.review.frame', 'Khung');
    } else {
      frameStr = t('production.review.fullPage', 'Cả trang');
    }
    return frameStr;
  };

  const layerLabel =
    selectedLayer === 'Layout'
      ? t('production.review.layerLayout', 'Bố cục')
      : selectedLayer === 'Lettering'
        ? t('production.review.layerLettering', 'Chữ')
        : t('production.review.layerArtwork', 'Tranh');

  const isReviewDataLoading = isCrLoading || isTaskGridLoading;
  const isReviewDataError = isCrError || isTaskGridError;
  const isReviewDataPending = isReviewDataLoading || isReviewDataError;
  const isPublished = currentPhase === 'published';

  // Gộp các nguồn tải lỗi vào một thông báo; Thử lại chỉ gọi lại những nguồn đang lỗi.
  const loadFailures = [
    isMeError && {
      label: t('production.review.meErrorTitle', 'Không tải được tài khoản'),
      retry: onRetryMe,
    },
    isSubmissionsError && {
      label: t('production.review.submissionsErrorTitle', 'Không thể tải lần nộp'),
      retry: onRetrySubmissions,
    },
    isPanelsError && {
      label: t('production.review.panelsErrorTitle', 'Không thể tải danh sách khung'),
      retry: onRetryPanels,
    },
    isTaskGridError && {
      label: t('production.review.taskGridErrorTitle', 'Không tải được lưới việc'),
      retry: onRetryTaskGrid,
    },
  ].filter((f): f is { label: string; retry: (() => void) | undefined } => Boolean(f));
  const retryableFailures = loadFailures.filter((f) => f.retry);

  const openCrs = changeRequests.filter((cr) => {
    const s = String(cr.status);
    return s !== 'Verified' && s !== 'Rejected';
  });

  const closedCrs = changeRequests.filter((cr) => {
    const s = String(cr.status);
    return s === 'Verified' || s === 'Rejected';
  });

  const baseLayer: ReviewLayer = isGate1Review ? 'Layout' : 'Artwork';
  // Mock 22: dòng "Trang 5 · Khung 2" cho biết yêu cầu sửa đang trỏ vào đâu.
  const showsRequestForm = canReview && !isV2Chapter && hasSubmission;
  // Form ở trên đã đủ thì không kẻ thêm một mục rỗng bên dưới.
  const hasListContent =
    !showsRequestForm ||
    isReviewDataLoading ||
    isCrError ||
    isTaskGridError ||
    openCrs.length + closedCrs.length + v3ReworkTasks.length > 0;

  return (
    <div className='space-y-4 lg:sticky lg:top-4'>
      {/* Thông báo lỗi backend (403, 409...) hiển thị trong panel cho tới khi thao tác lại */}
      {displayedBackendError && (
        <Alert
          tone='danger'
          title={t('common.error', 'Lỗi')}
          onDismiss={handleClearError}
          dismissLabel={t('common.close', 'Đóng')}
          data-testid='backend-error-notice'
        >
          {displayedBackendError}
        </Alert>
      )}

      {loadFailures.length > 0 && (
        <Alert
          tone='danger'
          title={t('production.review.loadErrorTitle', 'Một phần dữ liệu duyệt chưa tải được')}
          data-testid='load-error-notice'
          action={
            retryableFailures.length > 0 ? (
              <Button
                size='sm'
                variant='secondary'
                onClick={() => retryableFailures.forEach((f) => f.retry?.())}
              >
                {t('common.actions.retry', 'Thử lại')}
              </Button>
            ) : undefined
          }
        >
          <ul className='list-disc pl-4'>
            {loadFailures.map((f) => (
              <li key={f.label}>{f.label}</li>
            ))}
          </ul>
        </Alert>
      )}
      {/* Thông báo phân công cũ */}
      {isV2Chapter && (
        <Alert
          tone='warning'
          title={t(
            'production.review.v2ChapterNotice',
            'Chương này sử dụng quy trình phân công trước đây.',
          )}
          data-testid='v2-chapter-notice'
          action={
            v2LegacyTaskUrl ? (
              <ButtonLink to={v2LegacyTaskUrl} size='sm' variant='secondary'>
                {t('production.review.openV2Review', 'Mở màn duyệt việc')}
              </ButtonLink>
            ) : undefined
          }
        />
      )}

      {/* Thông báo chương chưa có việc sản xuất */}
      {isNoProductionTasks && (
        <Alert
          tone='neutral'
          title={t('production.review.noProductionTasks', 'Chương chưa có việc sản xuất')}
          data-testid='no-production-tasks-notice'
        />
      )}

      {/* Thông báo Editor khác đang duyệt */}
      {reviewerNotice && (
        <Alert tone='warning' data-testid='reviewer-notice'>
          {reviewerNotice}
        </Alert>
      )}

      {/* Chế độ chỉ xem: khi không có quyền duyệt hoặc chương V2/Hậu kỳ/Đã phát hành thì KHÔNG hiện form */}
      {canReview && !isV2Chapter && !hasSubmission && noSubmissionNotice && (
        <Alert tone='neutral' data-testid='no-submission-notice'>
          {noSubmissionNotice}
        </Alert>
      )}

      {chapterId && !isV2Chapter && (
        <PageStageList
          key={`stages-${pageNumber}`}
          chapterId={chapterId}
          tasks={pageTasks}
          stages={stages}
          panels={panels}
          pageNumber={pageNumber}
          pageImageUrl={pageImageUrl}
          memberNamesMap={memberNamesMap}
          canReopen={canUseTools}
          onSuccess={handleActionSuccess}
          onError={handleActionError}
        />
      )}

      {/* Quyết định duyệt đặt trước form yêu cầu sửa: việc chính của Editor ở trang này */}
      {canReview && !isV2Chapter && hasSubmission && (
        <div
          className='space-y-1.5 pb-3 border-b border-studio-line-soft'
          data-testid='approve-section'
        >
          {approvableStagesText && !approvalBlockReason && (
            <p className='text-xs text-studio-ink-subtle'>
              {t(
                'production.review.approvingStages',
                { stages: approvableStagesText },
                `Công đoạn sẽ duyệt: ${approvableStagesText}`,
              )}
            </p>
          )}
          {canApproveLettering && onApproveLettering && (
            <div className='space-y-1'>
              <Button
                size='sm'
                data-testid='approve-lettering-btn'
                disabled={Boolean(letteringApprovalBlockReason) || isSubmitting}
                onClick={onApproveLettering}
                className='w-full'
              >
                {t('production.review.approveLettering', 'Duyệt bóng thoại riêng')}
              </Button>
              {letteringApprovalBlockText && (
                <p
                  className='text-xs text-studio-ink-muted'
                  data-testid='lettering-approval-block-reason'
                >
                  {letteringApprovalBlockText}
                </p>
              )}
            </div>
          )}
          <Button
            variant='primary'
            disabled={Boolean(approvalBlockReason) || isSubmitting}
            onClick={onApprove}
            className='w-full'
          >
            {isGate1Review
              ? t('production.review.approveLayout', 'Duyệt bố cục · mở Đi nét')
              : t('production.review.approvePage', 'Duyệt trang')}
          </Button>
          {approvalBlockText && (
            <p className='text-xs text-studio-ink-muted mt-1' data-testid='approval-block-reason'>
              {approvalBlockText}
            </p>
          )}
        </div>
      )}

      {/* Tiêu đề & Số phiếu đang mở */}
      <div className='space-y-0.5'>
        <h3 className='text-base font-bold text-studio-ink flex items-center gap-1.5'>
          <span>{t('production.review.changeRequestsTitle', 'Yêu cầu sửa')}</span>
          {isReviewDataLoading ? (
            <small className='text-xs font-normal text-studio-ink-subtle'>
              · {t('production.loading', 'Đang tải...')}
            </small>
          ) : isReviewDataError ? (
            <small className='text-xs font-normal text-studio-danger'>
              · {t('production.error', 'Lỗi')}
            </small>
          ) : isV2Chapter || totalPageOpenCount === 0 ? null : (
            <small className='text-xs font-normal text-studio-ink-subtle'>
              ·{' '}
              {t(
                'production.review.openCount',
                { count: totalPageOpenCount },
                `${totalPageOpenCount} đang mở`,
              )}
            </small>
          )}
        </h3>
      </div>

      {canReview && !isV2Chapter && hasSubmission && (
        <>
          {/* 2. Khung đã chọn */}
          <div className='space-y-1.5' data-testid='selected-panels-container'>
            <div className='flex items-center justify-between text-xs font-semibold text-studio-ink-muted'>
              <span className='text-studio-ink'>
                {t('production.review.selectedPanels', 'Khung cần sửa')}
              </span>
              {selectedPanelIds.length > 0 && (
                <button
                  type='button'
                  disabled={isSubmitting}
                  onClick={() => {
                    for (const pid of [...selectedPanelIds]) {
                      onSelectPanel(pid);
                    }
                  }}
                  className={cn(
                    'text-studio-ink-subtle text-xs underline',
                    isSubmitting
                      ? 'cursor-not-allowed opacity-50'
                      : 'hover:text-studio-ink-muted cursor-pointer',
                  )}
                >
                  {t('common.clear', 'Bỏ chọn tất cả')}
                </button>
              )}
            </div>

            {/* Danh sách các khung để bấm chọn trực tiếp */}
            {panels.length > 0 && (
              <div className='flex flex-wrap items-center gap-1.5'>
                {panels.map((p) => {
                  const isSelected = selectedPanelIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type='button'
                      disabled={isSubmitting}
                      onClick={() => onSelectPanel(p.id)}
                      aria-pressed={isSelected}
                      className={cn(
                        'focus-ring h-8 min-w-9 border px-2 text-xs font-semibold tabular-nums transition-colors max-md:h-10 max-md:min-w-10',
                        isSubmitting && 'opacity-60 cursor-not-allowed',
                        !isSubmitting && 'cursor-pointer',
                        isSelected
                          ? 'border-studio-ink bg-studio-ink text-studio-paper-pure'
                          : 'border-studio-line bg-studio-paper-pure text-studio-ink hover:border-studio-ink',
                      )}
                    >
                      K{p.panelNumber}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Lớp: duyệt phác thảo chỉ có lớp Bố cục, trừ khi đang có bóng thoại chờ duyệt độc lập */}
          {(!isGate1Review || canApproveLettering) && (
            <div className='space-y-1.5' data-testid='layer-selection-container'>
              <span className='block text-xs font-semibold text-studio-ink'>
                {t('production.review.layer', 'Lớp cần sửa')}
              </span>
              <SegTabs
                aria-label={t('production.review.layer', 'Lớp cần sửa')}
                value={selectedLayer === 'Lettering' ? 'Lettering' : baseLayer}
                onChange={(id) => {
                  if (!isSubmitting) onLayerChange(id as ReviewLayer);
                }}
                items={[
                  {
                    id: baseLayer,
                    label: isGate1Review
                      ? t('production.review.layerLayout', 'Bố cục')
                      : t('production.review.layerArtwork', 'Tranh'),
                  },
                  { id: 'Lettering', label: t('production.review.layerLettering', 'Chữ thoại') },
                ]}
              />
              <p className='text-xs text-studio-ink-subtle' data-testid='layer-return-hint'>
                {t(
                  `production.review.layerReturnHint.${selectedLayer === 'Lettering' ? 'Lettering' : 'Artwork'}`,
                )}
              </p>
              {selectedLayer === 'Lettering' && (
                <p className='text-xs text-studio-ink-subtle' data-testid='balloon-pick-hint'>
                  {t('production.review.balloonPick.hint')}
                </p>
              )}
            </div>
          )}

          {/* 5. Cần sửa gì? + Nút Yêu cầu sửa N khung */}
          <div className='space-y-2' data-testid='request-changes-section'>
            <Field label={t('production.review.commentLabel', 'Ghi chú sửa')}>
              <Textarea
                rows={3}
                value={comment}
                disabled={isSubmitting}
                onChange={(e) => onCommentChange(e.target.value)}
                placeholder={t('production.review.commentPlaceholder', 'Cần sửa gì?')}
              />
            </Field>
            {onAiDeviatesChange && selectedLayer !== 'Lettering' && !isGate1Review && (
              <label className='flex cursor-pointer items-center gap-2 text-xs text-studio-ink-muted'>
                <input
                  type='checkbox'
                  checked={Boolean(aiDeviates)}
                  disabled={isSubmitting}
                  onChange={(e) => onAiDeviatesChange(e.target.checked)}
                  data-testid='review-ai-deviates-checkbox'
                  className='size-4 accent-studio-ink'
                />
                <span>{t('production.review.aiDeviatesLabel')}</span>
              </label>
            )}
            {onReworkDueChange && (
              <label className='flex items-center gap-2 text-xs font-semibold text-studio-ink-muted'>
                <span className='shrink-0'>{t('production.review.reworkDueLabel')}</span>
                <input
                  type='date'
                  value={reworkDue ?? ''}
                  disabled={isSubmitting}
                  min={new Date().toLocaleDateString('en-CA')}
                  onChange={(e) => onReworkDueChange(e.target.value)}
                  data-testid='review-rework-due'
                  className='focus-ring h-9 min-w-0 flex-1 border border-studio-ink bg-studio-paper-pure px-2 text-xs font-normal text-studio-ink disabled:opacity-60'
                />
              </label>
            )}
            {departedHolder && reworkReceiver && onReworkReceiverChange && (
              <DepartedHolderChoice
                candidates={departedHolder}
                value={reworkReceiver}
                onChange={onReworkReceiverChange}
                disabled={isSubmitting}
              />
            )}
            <div>
              <Button
                variant='secondary'
                disabled={Boolean(requestChangesBlockReason) || isSubmitting}
                onClick={onRequestChanges}
                className='w-full'
              >
                {selectedPanelIds.length === 0
                  ? t('production.review.changeRequestsTitle', 'Yêu cầu sửa')
                  : t(
                      'production.review.requestChangesBtn',
                      {
                        count: selectedPanelIds.length,
                        layer: layerLabel,
                      },
                      `Yêu cầu sửa ${selectedPanelIds.length} khung · ${layerLabel}`,
                    )}
              </Button>
              {requestChangesBlockText && (
                <p
                  className='text-xs text-studio-ink-muted mt-1'
                  data-testid='request-changes-block-reason'
                >
                  {requestChangesBlockText}
                </p>
              )}
            </div>
          </div>
        </>
      )}

      {/* 6. Danh sách yêu cầu sửa của trang */}
      {(hasListContent || consistencyFindings.length > 0 || chapterId) && (
        <div className='space-y-2 pt-3 border-t border-studio-line-soft'>
          {isReviewDataLoading && (
            <div className='py-2 space-y-2' data-testid='cr-loading'>
              <Skeleton className='h-12 w-full' />
              <Skeleton className='h-12 w-full' />
            </div>
          )}

          {isCrError && (
            <Alert
              tone='danger'
              data-testid='cr-error'
              action={
                <Button size='sm' variant='secondary' onClick={onRetryCr}>
                  {t('common.actions.retry', 'Thử lại')}
                </Button>
              }
            >
              {t('production.review.crError', 'Lỗi nạp yêu cầu sửa.')}
            </Alert>
          )}

          {!isReviewDataLoading && !isCrError && (
            <div
              className='max-h-[36vh] divide-y divide-studio-line-soft overflow-y-auto'
              data-testid='cr-list'
            >
              {isTaskGridError && (
                <Alert tone='warning' data-testid='grid-error-cr-notice'>
                  {t(
                    'production.review.crIncompleteDueToGrid',
                    'Danh sách yêu cầu sửa chưa đầy đủ do thiếu dữ liệu lưới công việc.',
                  )}
                </Alert>
              )}

              {isTaskGridError && changeRequests.length === 0 ? (
                <div
                  className='text-xs text-studio-ink-muted py-1'
                  data-testid='cr-grid-error-placeholder'
                >
                  {t(
                    'production.review.crGridErrorPlaceholder',
                    'Chưa thể xác định đầy đủ yêu cầu sửa.',
                  )}
                </div>
              ) : !isTaskGridError &&
                openCrs.length === 0 &&
                closedCrs.length === 0 &&
                v3ReworkTasks.length === 0 ? (
                // Form ở trên đã nói đủ; chỉ ghi khi đang xem.
                showsRequestForm ? null : (
                  <div className='text-xs text-studio-ink-muted py-1' data-testid='no-crs'>
                    {t('production.review.noCrForPage', 'Không có yêu cầu sửa cho trang này.')}
                  </div>
                )
              ) : (
                <>
                  {openCrs.map((cr) => {
                    const dispute = getDisputeInfo(cr);
                    const isDisputed = dispute.isDisputed;
                    const st = resolveCrStatus(cr, isDisputed);
                    const isBusy = actionBusyId === cr.id;
                    const isPromptOpen = activeReasonPrompt?.crId === cr.id;
                    const metaText = formatMeta(cr.responsibleUserId, cr.stageTaskId, cr.createdAt);

                    return (
                      <div
                        key={cr.id}
                        className='space-y-1.5 py-2.5 text-xs'
                        data-testid={`cr-item-${cr.id}`}
                      >
                        <div className='flex items-center justify-between gap-1'>
                          <span className='font-semibold text-studio-ink truncate'>
                            {resolveFrameLabel(cr)}
                          </span>
                          <StatusText tone={st.tone} className='shrink-0'>
                            {st.label}
                          </StatusText>
                        </div>

                        <p className='text-studio-ink-muted line-clamp-3'>{cr.description}</p>

                        {isDisputed && dispute.disputeReason && (
                          <Alert
                            tone='danger'
                            data-testid='dispute-note'
                            title={`${t('production.crStatus.disputed', 'Bị phản đối')}${
                              dispute.disputeRound
                                ? ` · ${t(
                                    'production.review.disputeRoundLabel',
                                    { round: dispute.disputeRound },
                                    `Vòng tranh luận ${dispute.disputeRound}`,
                                  )}`
                                : ''
                            }`}
                          >
                            {dispute.disputeReason}
                          </Alert>
                        )}

                        {cr.resolutionNote && (
                          <p className='text-xs text-studio-ink'>
                            {t(
                              'production.review.resolvedNote',
                              { note: cr.resolutionNote },
                              `Đã xử lý: ${cr.resolutionNote}`,
                            )}
                          </p>
                        )}

                        {metaText && (
                          <div className='text-xs text-studio-ink-subtle font-normal'>
                            {metaText}
                          </div>
                        )}

                        {/* Nút hành động theo trạng thái §4.1 */}
                        {canReview && !isPromptOpen && (
                          <div
                            className='flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5'
                            data-testid={`cr-actions-${cr.id}`}
                          >
                            {/* Open không tranh luận -> Bỏ yêu cầu */}
                            {String(cr.status) === 'Open' && !isDisputed && canRejectCr(cr) && (
                              <button
                                type='button'
                                disabled={isBusy}
                                onClick={() =>
                                  setActiveReasonPrompt({ type: 'rejectCr', crId: cr.id })
                                }
                                className='focus-ring cursor-pointer text-xs font-semibold text-studio-ink underline underline-offset-2 hover:text-studio-accent-text disabled:cursor-not-allowed disabled:opacity-50 max-md:min-h-10'
                              >
                                {t('production.review.rejectCrBtn', 'Bỏ yêu cầu')}
                              </button>
                            )}

                            {/* Open có tranh luận -> Đồng ý đóng / Giữ yêu cầu */}
                            {String(cr.status) === 'Open' && isDisputed && (
                              <>
                                {canRejectCr(cr) && (
                                  <button
                                    type='button'
                                    disabled={isBusy}
                                    onClick={() =>
                                      setActiveReasonPrompt({
                                        type: 'agreeCloseDispute',
                                        crId: cr.id,
                                      })
                                    }
                                    className='focus-ring cursor-pointer text-xs font-semibold text-studio-ink underline underline-offset-2 hover:text-studio-accent-text disabled:cursor-not-allowed disabled:opacity-50 max-md:min-h-10'
                                  >
                                    {t('production.review.agreeCloseDisputeBtn', 'Đồng ý, đóng')}
                                  </button>
                                )}
                                {canRejectCr(cr) && features.crKeep && (
                                  <button
                                    type='button'
                                    disabled={isBusy}
                                    onClick={() =>
                                      setActiveReasonPrompt({ type: 'keepCr', crId: cr.id })
                                    }
                                    className='focus-ring cursor-pointer text-xs font-semibold text-studio-ink underline underline-offset-2 hover:text-studio-accent-text disabled:cursor-not-allowed disabled:opacity-50 max-md:min-h-10'
                                  >
                                    {t('production.review.keepCrBtn', 'Giữ yêu cầu')}
                                  </button>
                                )}
                                {canRejectCr(cr) && !features.crKeep && !isProducer && (
                                  <p
                                    className='w-full text-xs text-studio-ink-subtle'
                                    data-testid='keep-cr-disabled-hint'
                                  >
                                    {t(
                                      'production.review.keepCrDisabledHint',
                                      'Muốn giữ yêu cầu: trả lời trong ghi chú, chờ Producer quyết định.',
                                    )}
                                  </p>
                                )}
                              </>
                            )}

                            {/* Resolved -> Đạt, đóng / Chưa đạt */}
                            {String(cr.status) === 'Resolved' && (
                              <>
                                {canVerifyCr(cr) && (
                                  <button
                                    type='button'
                                    disabled={isBusy}
                                    onClick={() => handleVerify(cr.id)}
                                    className='focus-ring cursor-pointer text-xs font-semibold text-studio-ink underline underline-offset-2 hover:text-studio-accent-text disabled:cursor-not-allowed disabled:opacity-50 max-md:min-h-10'
                                  >
                                    {t('production.review.verifyCrBtn', 'Đạt, đóng')}
                                  </button>
                                )}
                                {canReopenCr(cr) && (
                                  <button
                                    type='button'
                                    disabled={isBusy}
                                    onClick={() =>
                                      setActiveReasonPrompt({ type: 'reopenCr', crId: cr.id })
                                    }
                                    className='focus-ring cursor-pointer text-xs font-semibold text-studio-ink underline underline-offset-2 hover:text-studio-accent-text disabled:cursor-not-allowed disabled:opacity-50 max-md:min-h-10'
                                  >
                                    {t('production.review.reopenCrBtn', 'Chưa đạt')}
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        )}

                        {/* ReasonForm nhập lý do */}
                        {canReview && isPromptOpen && (
                          <ReasonForm
                            label={
                              activeReasonPrompt.type === 'rejectCr'
                                ? t('production.review.rejectCrPrompt', 'Lý do bỏ yêu cầu sửa')
                                : activeReasonPrompt.type === 'agreeCloseDispute'
                                  ? t(
                                      'production.review.agreeClosePrompt',
                                      'Lý do đồng ý đóng yêu cầu',
                                    )
                                  : activeReasonPrompt.type === 'keepCr'
                                    ? t('production.review.keepCrPrompt', 'Phản hồi giữ yêu cầu')
                                    : t(
                                        'production.review.reopenCrPrompt',
                                        'Lý do chưa đạt (mở lại yêu cầu sửa)',
                                      )
                            }
                            confirmLabel={
                              activeReasonPrompt.type === 'rejectCr'
                                ? t('production.review.rejectCrBtn', 'Bỏ yêu cầu')
                                : activeReasonPrompt.type === 'agreeCloseDispute'
                                  ? t('production.review.agreeCloseDisputeBtn', 'Đồng ý, đóng')
                                  : activeReasonPrompt.type === 'keepCr'
                                    ? t('production.review.keepCrBtn', 'Giữ yêu cầu')
                                    : t('production.review.reopenCrBtn', 'Chưa đạt')
                            }
                            initialValue={
                              activeReasonPrompt.type === 'agreeCloseDispute'
                                ? t(
                                    'production.review.agreeCloseDefaultReason',
                                    'Đồng ý với phản đối',
                                  )
                                : ''
                            }
                            busy={isBusy}
                            tone={
                              activeReasonPrompt.type === 'rejectCr' ||
                              activeReasonPrompt.type === 'keepCr'
                                ? 'danger'
                                : 'neutral'
                            }
                            onConfirm={(text) => {
                              if (
                                activeReasonPrompt.type === 'rejectCr' ||
                                activeReasonPrompt.type === 'agreeCloseDispute'
                              ) {
                                handleReject(cr.id, text);
                              } else if (activeReasonPrompt.type === 'keepCr') {
                                handleKeep(cr.id, text);
                              } else if (activeReasonPrompt.type === 'reopenCr') {
                                handleReopen(cr.id, text);
                              }
                            }}
                            onCancel={() => setActiveReasonPrompt(null)}
                          />
                        )}
                      </div>
                    );
                  })}

                  {/* Ô Rework V3 */}
                  {v3ReworkTasks.map((task) => {
                    const taskMetaText = formatTaskMeta(task);
                    return (
                      <div
                        key={task.id}
                        className='space-y-1 py-2.5 text-xs'
                        data-testid={`v3-rework-task-${task.id}`}
                      >
                        <div className='flex items-center justify-between gap-1'>
                          <span className='font-semibold text-studio-ink'>
                            {resolveTaskFrameLabel(task)}
                          </span>
                          <StatusText tone='rework' className='shrink-0'>
                            {t('production.crStatus.rework', 'Cần sửa')}
                          </StatusText>
                        </div>
                        {task.lastDecisionComment && (
                          <p className='text-studio-ink-muted'>{task.lastDecisionComment}</p>
                        )}
                        {taskMetaText && (
                          <div className='text-xs text-studio-ink-subtle font-normal'>
                            {taskMetaText}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Phiếu đã đóng gập trong <details> */}
                  {closedCrs.length > 0 && (
                    <details className='pt-2.5 text-xs' data-testid='closed-crs-details'>
                      <summary className='font-semibold text-studio-ink-muted cursor-pointer hover:text-studio-ink'>
                        {t(
                          'production.review.closedCrsHeading',
                          { count: closedCrs.length },
                          `Đã đóng (${closedCrs.length})`,
                        )}
                      </summary>
                      <div
                        className='mt-1 divide-y divide-studio-line-soft'
                        data-testid='closed-crs-list'
                      >
                        {closedCrs.map((cr) => {
                          const st = resolveCrStatus(cr, false);
                          const metaText = formatMeta(
                            cr.responsibleUserId,
                            cr.stageTaskId,
                            cr.createdAt,
                          );
                          return (
                            <div
                              key={cr.id}
                              className='space-y-1 py-2.5 text-xs'
                              data-testid={`closed-cr-item-${cr.id}`}
                            >
                              <div className='flex items-center justify-between gap-1'>
                                <span className='font-semibold text-studio-ink truncate'>
                                  {resolveFrameLabel(cr)}
                                </span>
                                <StatusText tone={st.tone} className='shrink-0'>
                                  {st.label}
                                </StatusText>
                              </div>
                              <p className='text-studio-ink-muted line-clamp-2'>{cr.description}</p>
                              {cr.resolutionNote && (
                                <p className='text-xs text-studio-ink'>
                                  {t(
                                    'production.review.resolvedNote',
                                    { note: cr.resolutionNote },
                                    `Đã xử lý: ${cr.resolutionNote}`,
                                  )}
                                </p>
                              )}
                              {metaText && (
                                <div className='text-xs text-studio-ink-subtle font-normal'>
                                  {metaText}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </details>
                  )}
                </>
              )}
            </div>
          )}

          {/* 4. Kiểm tra nhất quán (BR-21): dưới danh sách phiếu */}
          {(chapterId || consistencyFindings.length > 0) && (
            <details
              className={cn('text-xs', hasListContent && 'pt-2.5 border-t border-studio-line-soft')}
              data-testid='consistency-details'
              open={isConsistencyOpen}
              onToggle={(e) => setIsConsistencyOpen(e.currentTarget.open)}
            >
              <summary className='font-semibold text-studio-ink-muted cursor-pointer hover:text-studio-ink flex items-center justify-between'>
                <span>
                  {t(
                    'production.review.consistencyTitle',
                    { count: consistencyFindings.length },
                    `Kiểm tra nhất quán (${consistencyFindings.length})`,
                  )}
                </span>
              </summary>
              <div className='mt-1 divide-y divide-studio-line-soft' data-testid='consistency-list'>
                {chapterId && isConsistencyOpen && (
                  <ConsistencyChecks
                    chapterId={chapterId}
                    seriesId={seriesId}
                    canRun={canUseTools}
                    onOpenPage={onOpenPage}
                    onSuccess={handleActionSuccess}
                    onError={handleActionError}
                  />
                )}
                {consistencyFindings.map((f) => {
                  const isBusy = actionBusyId === f.id;
                  const isPromptOpen = activeReasonPrompt?.findingId === f.id;
                  const frameNum = findingFrameMap.get(f.id);
                  const frameStr = frameNum != null ? `K${frameNum}` : null;

                  return (
                    <div
                      key={f.id}
                      className='space-y-1.5 py-2.5 text-xs'
                      data-testid={`finding-item-${f.id}`}
                    >
                      <div className='flex items-center justify-between gap-1'>
                        <StatusText
                          tone={findingTone(f.severity)}
                          className='font-semibold text-studio-ink'
                          title={f.ruleCode}
                        >
                          {frameStr ?? t('production.review.wholePage', 'Cả trang')}
                        </StatusText>
                        <span className='text-studio-ink-subtle font-medium'>
                          {t(`chapterReview.findingStatus.${String(f.status)}`, String(f.status))}
                        </span>
                      </div>

                      <p className='text-studio-ink-muted'>{f.message}</p>

                      {f.evidence && !f.evidence.trim().startsWith('{') && (
                        <blockquote className='text-studio-ink-muted'>{f.evidence}</blockquote>
                      )}

                      {/* Hành động phân loại: chỉ hiện khi canReview */}
                      {canReview && !isPromptOpen && (
                        <div
                          className='flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5'
                          data-testid={`finding-actions-${f.id}`}
                        >
                          <button
                            type='button'
                            disabled={isBusy}
                            onClick={() => handleTriage(f.id, 'Confirmed')}
                            className='focus-ring cursor-pointer text-xs font-semibold text-studio-ink underline underline-offset-2 hover:text-studio-accent-text disabled:cursor-not-allowed disabled:opacity-50 max-md:min-h-10'
                          >
                            {t('production.review.triageConfirmTitle', 'Xác nhận')}
                          </button>
                          <button
                            type='button'
                            disabled={isBusy}
                            onClick={() => handleTriage(f.id, 'Rejected')}
                            className='focus-ring cursor-pointer text-xs font-semibold text-studio-ink underline underline-offset-2 hover:text-studio-accent-text disabled:cursor-not-allowed disabled:opacity-50 max-md:min-h-10'
                          >
                            {t('production.review.triageRejectTitle', 'Bác bỏ')}
                          </button>
                          <button
                            type='button'
                            disabled={isBusy}
                            onClick={() =>
                              setActiveReasonPrompt({ type: 'triageIgnore', findingId: f.id })
                            }
                            className='focus-ring cursor-pointer text-xs font-semibold text-studio-ink underline underline-offset-2 hover:text-studio-accent-text disabled:cursor-not-allowed disabled:opacity-50 max-md:min-h-10'
                          >
                            {t('production.review.triageIgnoreTitle', 'Bỏ qua')}
                          </button>
                          <button
                            type='button'
                            disabled={isBusy}
                            onClick={() =>
                              setActiveReasonPrompt({ type: 'triageClarify', findingId: f.id })
                            }
                            className='focus-ring cursor-pointer text-xs font-semibold text-studio-ink underline underline-offset-2 hover:text-studio-accent-text disabled:cursor-not-allowed disabled:opacity-50 max-md:min-h-10'
                          >
                            {t('production.review.triageClarifyTitle', 'Cần làm rõ')}
                          </button>
                        </div>
                      )}

                      {/* ReasonForm khi triage Ignored hoặc NeedsClarification */}
                      {canReview && isPromptOpen && (
                        <ReasonForm
                          label={
                            activeReasonPrompt.type === 'triageIgnore'
                              ? t('production.review.triageIgnorePrompt', 'Lý do bỏ qua phát hiện')
                              : t(
                                  'production.review.triageClarifyPrompt',
                                  'Nội dung cần làm rõ / câu hỏi',
                                )
                          }
                          confirmLabel={
                            activeReasonPrompt.type === 'triageIgnore'
                              ? t('production.review.triageIgnoreTitle', 'Bỏ qua')
                              : t('production.review.triageClarifyTitle', 'Cần làm rõ')
                          }
                          busy={isBusy}
                          tone='neutral'
                          onConfirm={(note) => {
                            const decision =
                              activeReasonPrompt.type === 'triageIgnore'
                                ? 'Ignored'
                                : 'NeedsClarification';
                            handleTriage(f.id, decision, note);
                          }}
                          onCancel={() => setActiveReasonPrompt(null)}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </details>
          )}
        </div>
      )}

      {chapterId && canUseTools && <ReviewChecklist key={chapterId} chapterId={chapterId} />}

      {chapterId && canReview && !isV2Chapter && (
        <ReturnTaskForm
          key={`return-${pageNumber}`}
          chapterId={chapterId}
          tasks={pageTasks}
          stages={stages}
          panels={panels}
          currentUserId={currentUserId}
          regions={regions}
          onRegionsSent={(ids) => ids.forEach(onSelectPanel)}
          onDirtyChange={onReturnDraftChange}
          onSuccess={handleActionSuccess}
          onError={handleActionError}
        />
      )}

      {/* Dòng trạng thái E10: chỉ hiện khi ở chế độ xem lại (không được duyệt) */}
      {!canReview && !isV2Chapter && (
        <div className='pt-2 border-t border-studio-line-soft text-xs text-studio-ink-subtle'>
          {currentPhase === 'postProduction' ? (
            <p>
              {t('production.review.postProdNotice', 'Chương đã qua duyệt — chờ Producer chốt.')}
            </p>
          ) : isPublished ? (
            <p>{t('production.review.publishedNotice', 'Chương đã phát hành — chỉ xem.')}</p>
          ) : (
            <p>{t('production.review.readOnlyNotice', 'Chế độ xem lại — chỉ xem.')}</p>
          )}
        </div>
      )}

      {pageNotesSlot}

      {/* Nút Lịch sử trang N */}
      <Button
        variant='secondary'
        size='sm'
        disabled={isSubmitting}
        onClick={onOpenHistory}
        className='w-full'
      >
        {t('production.review.pageHistoryBtn', { page: pageNumber }, `Lịch sử trang ${pageNumber}`)}
      </Button>
    </div>
  );
};
