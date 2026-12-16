import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import type { PanelDto, StageTaskDto } from '@/types';
import type { ChangeRequestDto } from '@/types/pipeline';
import type { ConsistencyFindingDto } from '@/types/pipeline';
import type { ReviewLayer, BlockReason } from './pageReviewRules';
import { Button } from '@/shared/ui/Button';
import { Badge } from '@/shared/ui/Badge';
import { Skeleton } from '@/shared/ui/Skeleton';
import { StatusPill } from '@/shared/ui/dashboard/StatusPill';
import { ReasonForm } from '@/shared/components/ReasonForm';
import { assignmentService, extractError } from '@/services/assignment.service';
import { getDisputeInfo } from '@/services/pending/changeRequestDispute.adapter';
import { features } from '@/config/features';
import {
  EDITOR_DASHBOARD_QUERY_KEY,
  getSeriesReviewStatsQueryKey,
} from '@/roles/editor/hooks/useEditorQueue';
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
      const conflictMsg = t(
        'production.review.conflictReloaded',
        'Dữ liệu vừa thay đổi, đã tải lại',
      );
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
      return { status: 'fix' as const, label: t('production.crStatus.disputed', 'Bị phản đối') };
    }
    if (s === 'Open') {
      return { status: 'doing' as const, label: t('production.crStatus.inProgress', 'Đang sửa') };
    }
    if (s === 'Resolved') {
      return {
        status: 'review' as const,
        label: t('production.crStatus.resubmitted', 'Đã nộp lại'),
      };
    }
    if (s === 'Verified') {
      return { status: 'done' as const, label: t('production.crStatus.verified', 'Đã xác nhận') };
    }
    if (s === 'Rejected') {
      return { status: 'todo' as const, label: t('production.crStatus.rejected', 'Đã từ chối') };
    }
    return { status: 'todo' as const, label: s };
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

  const getSeverityBadgeClass = (severity: string) => {
    const s = String(severity).toLowerCase();
    if (s === 'error' || s === '3') return 'bg-rose-100 text-rose-800 border border-rose-200';
    if (s === 'warning' || s === '2') return 'bg-amber-100 text-amber-800 border border-amber-200';
    return 'bg-studio-hover text-studio-ink-muted border border-studio-line-soft dark:bg-stone-800 dark:text-stone-300 dark:border-stone-700';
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

  const openCrs = changeRequests.filter((cr) => {
    const s = String(cr.status);
    return s !== 'Verified' && s !== 'Rejected';
  });

  const closedCrs = changeRequests.filter((cr) => {
    const s = String(cr.status);
    return s === 'Verified' || s === 'Rejected';
  });

  return (
    <div className='bg-studio-paper-pure dark:bg-studio-paper-pure border border-studio-line-soft/90 dark:border-stone-800 rounded-xl p-4 sticky top-4 space-y-3.5 shadow-xs'>
      {/* Thông báo lỗi backend (403, 409...) hiển thị trong panel cho tới khi thao tác lại */}
      {displayedBackendError && (
        <div
          className='p-2.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-300'
          data-testid='backend-error-notice'
        >
          <div className='flex items-center justify-between font-bold'>
            <span>{t('common.error', 'Lỗi')}</span>
            <button
              type='button'
              onClick={handleClearError}
              className='text-rose-500 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-200 text-xs font-bold cursor-pointer'
            >
              ×
            </button>
          </div>
          <p className='mt-1'>{displayedBackendError}</p>
        </div>
      )}

      {/* Thông báo lỗi từng nguồn với nút thử lại */}
      {isMeError && (
        <div
          className='p-2.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-300 flex items-center justify-between gap-2'
          data-testid='me-error-notice'
        >
          <span>{t('production.review.meErrorTitle', 'Không thể tải thông tin người dùng')}</span>
          {onRetryMe && (
            <button
              type='button'
              onClick={onRetryMe}
              className='text-xs font-bold underline hover:no-underline cursor-pointer shrink-0'
            >
              {t('production.retry', 'Thử lại')}
            </button>
          )}
        </div>
      )}

      {isSubmissionsError && (
        <div
          className='p-2.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-300 flex items-center justify-between gap-2'
          data-testid='submissions-error-notice'
        >
          <span>{t('production.review.submissionsErrorTitle', 'Không thể tải lần nộp')}</span>
          {onRetrySubmissions && (
            <button
              type='button'
              onClick={onRetrySubmissions}
              className='text-xs font-bold underline hover:no-underline cursor-pointer shrink-0'
            >
              {t('production.retry', 'Thử lại')}
            </button>
          )}
        </div>
      )}

      {isPanelsError && (
        <div
          className='p-2.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-300 flex items-center justify-between gap-2'
          data-testid='panels-error-notice'
        >
          <span>{t('production.review.panelsErrorTitle', 'Không thể tải danh sách khung')}</span>
          {onRetryPanels && (
            <button
              type='button'
              onClick={onRetryPanels}
              className='text-xs font-bold underline hover:no-underline cursor-pointer shrink-0'
            >
              {t('production.retry', 'Thử lại')}
            </button>
          )}
        </div>
      )}

      {isTaskGridError && (
        <div
          className='p-2.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-300 flex items-center justify-between gap-2'
          data-testid='grid-error-notice'
        >
          <span>{t('production.review.taskGridErrorTitle', 'Không thể tải lưới sản xuất')}</span>
          {onRetryTaskGrid && (
            <button
              type='button'
              onClick={onRetryTaskGrid}
              className='text-xs font-bold underline hover:no-underline cursor-pointer shrink-0'
            >
              {t('production.retry', 'Thử lại')}
            </button>
          )}
        </div>
      )}

      {/* Thông báo phân công cũ */}
      {isV2Chapter && (
        <div
          className='p-3 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 space-y-2'
          data-testid='v2-chapter-notice'
        >
          <p className='font-semibold'>
            {t(
              'production.review.v2ChapterNotice',
              'Chương này sử dụng quy trình phân công trước đây.',
            )}
          </p>
          {v2LegacyTaskUrl && (
            <Link
              to={v2LegacyTaskUrl}
              className='inline-block px-3 py-1.5 font-bold rounded-lg bg-amber-600 text-white hover:bg-amber-700 transition-colors'
            >
              {t('production.review.openV2Review', 'Mở màn duyệt việc')}
            </Link>
          )}
        </div>
      )}

      {/* Thông báo chương chưa có việc sản xuất */}
      {isNoProductionTasks && (
        <div
          className='p-3 rounded-lg border border-studio-line-soft dark:border-stone-800 bg-studio-paper-warm dark:bg-stone-800/50 text-xs text-studio-ink-muted dark:text-stone-300'
          data-testid='no-production-tasks-notice'
        >
          <p className='font-semibold'>
            {t('production.review.noProductionTasks', 'Chương chưa có việc sản xuất')}
          </p>
        </div>
      )}

      {/* Thông báo Editor khác đang duyệt */}
      {reviewerNotice && (
        <div
          className='p-2.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-300 font-semibold'
          data-testid='reviewer-notice'
        >
          {reviewerNotice}
        </div>
      )}

      {/* Chế độ chỉ xem: khi không có quyền duyệt hoặc chương V2/Hậu kỳ/Đã phát hành thì KHÔNG hiện form */}
      {canReview && !isV2Chapter && !hasSubmission && noSubmissionNotice && (
        <p
          className='rounded-lg border border-studio-line-soft dark:border-stone-800 bg-studio-paper-warm dark:bg-stone-800/50 p-2.5 text-xs text-studio-ink-muted dark:text-stone-300'
          data-testid='no-submission-notice'
        >
          {noSubmissionNotice}
        </p>
      )}

      {/* Quyết định duyệt đặt trước form yêu cầu sửa: việc chính của Editor ở trang này */}
      {canReview && !isV2Chapter && hasSubmission && (
        <div
          className='space-y-1.5 pb-3 border-b border-studio-line-soft dark:border-stone-800'
          data-testid='approve-section'
        >
          {approvableStagesText && !approvalBlockReason && (
            <p className='text-xs text-studio-ink-subtle dark:text-stone-400'>
              {t(
                'production.review.approvingStages',
                { stages: approvableStagesText },
                `Công đoạn sẽ duyệt: ${approvableStagesText}`,
              )}
            </p>
          )}
          {canApproveLettering && onApproveLettering && (
            <div className='space-y-1'>
              <button
                type='button'
                data-testid='approve-lettering-btn'
                disabled={Boolean(letteringApprovalBlockReason) || isSubmitting}
                onClick={onApproveLettering}
                className={cn(
                  'w-full py-2 px-3 rounded-lg text-xs font-bold border transition-colors',
                  Boolean(letteringApprovalBlockReason) || isSubmitting
                    ? 'border-studio-line-soft dark:border-stone-800 bg-studio-paper-warm dark:bg-stone-900 text-studio-ink-faint dark:text-stone-500 cursor-not-allowed'
                    : 'border-emerald-600 text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 cursor-pointer',
                )}
              >
                {t('production.review.approveLettering', 'Duyệt bóng thoại riêng')}
              </button>
              {letteringApprovalBlockText && (
                <p
                  className='text-xs text-studio-ink-subtle dark:text-stone-400 italic'
                  data-testid='lettering-approval-block-reason'
                >
                  {letteringApprovalBlockText}
                </p>
              )}
            </div>
          )}
          <button
            type='button'
            disabled={Boolean(approvalBlockReason) || isSubmitting}
            onClick={onApprove}
            className={cn(
              'w-full py-2.5 px-3 rounded-lg text-xs font-bold text-white transition-colors shadow-xs',
              Boolean(approvalBlockReason) || isSubmitting
                ? 'bg-studio-track dark:bg-stone-800 text-studio-ink-faint dark:text-stone-500 cursor-not-allowed'
                : 'bg-emerald-600 hover:bg-emerald-700 cursor-pointer',
            )}
          >
            {isGate1Review
              ? t('production.review.approveLayout', 'Duyệt bố cục · mở Đi nét')
              : t('production.review.approvePage', 'Duyệt trang')}
          </button>
          {approvalBlockText && (
            <p
              className='text-xs text-studio-ink-subtle dark:text-stone-400 mt-1 italic'
              data-testid='approval-block-reason'
            >
              {approvalBlockText}
            </p>
          )}
        </div>
      )}

      {/* Tiêu đề & Số phiếu đang mở */}
      <div className='flex items-center justify-between'>
        <h3 className='text-sm font-bold text-studio-ink dark:text-stone-100 flex items-center gap-1.5'>
          <span>{t('production.review.changeRequestsTitle', 'Yêu cầu sửa')}</span>
          {isReviewDataLoading ? (
            <small className='text-xs font-normal text-studio-ink-subtle dark:text-stone-400'>
              · {t('production.loading', 'Đang tải...')}
            </small>
          ) : isReviewDataError ? (
            <small className='text-xs font-normal text-rose-500 dark:text-rose-400'>
              · {t('production.error', 'Lỗi')}
            </small>
          ) : isV2Chapter ? null : (
            <small className='text-xs font-normal text-studio-ink-subtle dark:text-stone-400'>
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
            <div className='flex items-center justify-between text-xs font-semibold text-studio-ink-muted dark:text-stone-300'>
              <span>{t('production.review.selectedPanels', 'Khung đã chọn')}:</span>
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
                    'text-studio-ink-faint dark:text-stone-500 text-xs underline',
                    isSubmitting
                      ? 'cursor-not-allowed opacity-50'
                      : 'hover:text-studio-ink-muted dark:hover:text-stone-300 cursor-pointer',
                  )}
                >
                  {t('common.clear', 'Bỏ chọn tất cả')}
                </button>
              )}
            </div>

            {selectedPanelIds.length === 0 ? (
              <p
                className='text-xs text-studio-ink-faint dark:text-stone-500 italic'
                data-testid='no-panels-selected'
              >
                {t('production.review.noPanelsSelected', 'Chưa chọn khung nào')}
              </p>
            ) : (
              <div className='flex flex-wrap gap-1.5' data-testid='selected-panels-chips'>
                {selectedPanelIds.map((pid) => {
                  const p = panels.find((item) => item.id === pid);
                  const num = p?.panelNumber ?? panelNumberMap.get(pid);
                  return (
                    <Badge key={pid} tone='brand' size='sm'>
                      <span>
                        {num != null
                          ? t('production.review.frameWithNumber', { num }, `Khung ${num}`)
                          : t('production.review.frame', 'Khung')}
                      </span>
                      <button
                        type='button'
                        disabled={isSubmitting}
                        onClick={() => onSelectPanel(pid)}
                        className={cn(
                          'font-bold ml-0.5',
                          isSubmitting
                            ? 'text-orange-300 dark:text-orange-600 cursor-not-allowed'
                            : 'text-orange-500 hover:text-orange-800 dark:hover:text-orange-200 cursor-pointer',
                        )}
                        aria-label={t(
                          'production.review.deselectPanelAria',
                          { num: num != null ? num : '' },
                          `Bỏ chọn khung ${num != null ? num : ''}`,
                        )}
                      >
                        ×
                      </button>
                    </Badge>
                  );
                })}
              </div>
            )}

            {/* Danh sách các khung để bấm chọn trực tiếp */}
            {panels.length > 0 && (
              <div className='pt-1 flex flex-wrap gap-1 items-center'>
                <span className='text-xs text-studio-ink-faint dark:text-stone-500 mr-1'>
                  {t('production.review.clickPanelToSelect', 'Bấm khung để chọn')}:
                </span>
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
                        'px-2 py-0.5 rounded-md text-xs font-semibold border transition-colors',
                        isSubmitting && 'opacity-60 cursor-not-allowed',
                        !isSubmitting && 'cursor-pointer',
                        isSelected
                          ? 'bg-orange-500 text-white border-orange-600 shadow-xs'
                          : 'bg-studio-paper-warm dark:bg-stone-800/50 text-studio-ink-muted dark:text-stone-300 border-studio-line-soft dark:border-stone-800 hover:bg-studio-hover dark:hover:bg-stone-800',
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
              <label className='block text-xs font-semibold text-studio-ink-muted dark:text-stone-300'>
                {t('production.review.layer', 'Lớp')}:
              </label>
              <div className='flex rounded-lg border border-studio-line-soft dark:border-stone-800 p-0.5 bg-studio-paper-warm dark:bg-stone-800/50'>
                <button
                  type='button'
                  disabled={isSubmitting}
                  onClick={() => onLayerChange(isGate1Review ? 'Layout' : 'Artwork')}
                  className={cn(
                    'flex-1 py-1 text-xs font-semibold rounded-md transition-all',
                    isSubmitting ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
                    selectedLayer === (isGate1Review ? 'Layout' : 'Artwork')
                      ? 'bg-studio-paper-pure dark:bg-studio-paper-pure text-studio-ink dark:text-stone-100 shadow-xs'
                      : 'text-studio-ink-subtle dark:text-stone-400 hover:text-studio-ink-muted dark:hover:text-stone-200',
                  )}
                >
                  {isGate1Review
                    ? t('production.review.layerLayout', 'Bố cục')
                    : t('production.review.layerArtwork', 'Tranh')}
                </button>
                <button
                  type='button'
                  disabled={isSubmitting}
                  onClick={() => onLayerChange('Lettering')}
                  className={cn(
                    'flex-1 py-1 text-xs font-semibold rounded-md transition-all',
                    isSubmitting ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
                    selectedLayer === 'Lettering'
                      ? 'bg-studio-paper-pure dark:bg-studio-paper-pure text-studio-ink dark:text-stone-100 shadow-xs'
                      : 'text-studio-ink-subtle dark:text-stone-400 hover:text-studio-ink-muted dark:hover:text-stone-200',
                  )}
                >
                  {t('production.review.layerLettering', 'Chữ')}
                </button>
              </div>
              <p
                className='text-xs text-studio-ink-subtle dark:text-stone-400'
                data-testid='layer-return-hint'
              >
                {t(
                  `production.review.layerReturnHint.${selectedLayer === 'Lettering' ? 'Lettering' : 'Artwork'}`,
                )}
              </p>
              {selectedLayer === 'Lettering' && (
                <p
                  className='text-xs text-studio-ink-subtle dark:text-stone-400'
                  data-testid='balloon-pick-hint'
                >
                  {t('production.review.balloonPick.hint')}
                </p>
              )}
            </div>
          )}

          {/* 5. Cần sửa gì? + Nút Yêu cầu sửa N khung */}
          <div className='space-y-2' data-testid='request-changes-section'>
            <textarea
              rows={3}
              value={comment}
              disabled={isSubmitting}
              onChange={(e) => onCommentChange(e.target.value)}
              placeholder={t('production.review.commentPlaceholder', 'Cần sửa gì?')}
              className='w-full rounded-lg border border-studio-line-soft dark:border-stone-800 bg-studio-paper-pure dark:bg-studio-paper-pure p-2.5 text-xs text-studio-ink dark:text-stone-200 placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-200 dark:focus:ring-orange-900/40 resize-none disabled:bg-studio-paper-warm dark:disabled:bg-stone-800/50 disabled:opacity-60'
            />
            {onAiDeviatesChange && selectedLayer !== 'Lettering' && !isGate1Review && (
              <label className='flex cursor-pointer items-center gap-2 text-xs text-studio-ink-muted dark:text-stone-300'>
                <input
                  type='checkbox'
                  checked={Boolean(aiDeviates)}
                  disabled={isSubmitting}
                  onChange={(e) => onAiDeviatesChange(e.target.checked)}
                  data-testid='review-ai-deviates-checkbox'
                  className='h-3.5 w-3.5 rounded border-studio-line text-rose-600'
                />
                <span>{t('production.review.aiDeviatesLabel')}</span>
              </label>
            )}
            {onReworkDueChange && (
              <label className='flex items-center gap-2 text-xs font-semibold text-studio-ink-muted dark:text-stone-300'>
                <span className='shrink-0'>{t('production.review.reworkDueLabel')}</span>
                <input
                  type='date'
                  value={reworkDue ?? ''}
                  disabled={isSubmitting}
                  min={new Date().toLocaleDateString('en-CA')}
                  onChange={(e) => onReworkDueChange(e.target.value)}
                  data-testid='review-rework-due'
                  className='min-w-0 flex-1 rounded-lg border border-studio-line-soft dark:border-stone-800 bg-studio-paper-pure dark:bg-studio-paper-pure px-2 py-1 text-xs font-normal text-studio-ink dark:text-stone-200 focus:outline-none focus:border-orange-500 disabled:opacity-60'
                />
              </label>
            )}
            <div>
              <button
                type='button'
                disabled={Boolean(requestChangesBlockReason) || isSubmitting}
                onClick={onRequestChanges}
                className={cn(
                  'w-full py-2 px-3 rounded-lg text-xs font-bold text-white transition-colors shadow-xs',
                  Boolean(requestChangesBlockReason) || isSubmitting
                    ? 'bg-rose-300 dark:bg-rose-900/40 text-rose-100 cursor-not-allowed'
                    : 'bg-rose-600 hover:bg-rose-700 cursor-pointer',
                )}
              >
                {t(
                  'production.review.requestChangesBtn',
                  {
                    count: selectedPanelIds.length,
                    layer: layerLabel,
                  },
                  `Yêu cầu sửa ${selectedPanelIds.length} khung · ${layerLabel}`,
                )}
              </button>
              {requestChangesBlockText && (
                <p
                  className='text-xs text-studio-ink-subtle dark:text-stone-400 mt-1 italic'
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
      <div className='space-y-2 pt-2 border-t border-studio-line-soft dark:border-stone-800'>
        {canReview && !isV2Chapter && hasSubmission && (
          <h4 className='text-xs font-bold text-studio-ink-muted dark:text-stone-300'>
            {t('production.review.changeRequestsListHeading', 'Danh sách yêu cầu sửa')}
          </h4>
        )}

        {isReviewDataLoading && (
          <div className='py-2 space-y-2' data-testid='cr-loading'>
            <Skeleton className='h-12 w-full rounded-lg' />
            <Skeleton className='h-12 w-full rounded-lg' />
          </div>
        )}

        {isCrError && (
          <div
            className='p-2 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-lg text-xs text-rose-700 dark:text-rose-300'
            data-testid='cr-error'
          >
            <p>{t('production.review.crError', 'Lỗi nạp yêu cầu sửa.')}</p>
            <button
              type='button'
              onClick={onRetryCr}
              className='mt-1 text-xs font-bold underline hover:no-underline cursor-pointer'
            >
              {t('production.retry', 'Thử lại')}
            </button>
          </div>
        )}

        {!isReviewDataLoading && !isCrError && (
          <div className='space-y-2 max-h-[36vh] overflow-y-auto' data-testid='cr-list'>
            {isTaskGridError && (
              <div
                className='p-2 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg text-xs text-amber-800 dark:text-amber-300'
                data-testid='grid-error-cr-notice'
              >
                {t(
                  'production.review.crIncompleteDueToGrid',
                  'Danh sách yêu cầu sửa chưa đầy đủ do thiếu dữ liệu lưới công việc.',
                )}
              </div>
            )}

            {isTaskGridError && changeRequests.length === 0 ? (
              <div
                className='text-xs text-studio-ink-subtle dark:text-stone-400 py-1 italic'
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
              <div
                className='text-xs text-studio-ink-subtle dark:text-stone-400 py-1'
                data-testid='no-crs'
              >
                {t('production.review.noCrForPage', 'Không có yêu cầu sửa cho trang này.')}
              </div>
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
                      className={cn(
                        'p-2.5 rounded-lg border text-xs space-y-1.5 transition-colors',
                        isDisputed
                          ? 'border-rose-200 dark:border-rose-800 bg-rose-50/30 dark:bg-rose-950/20'
                          : 'border-studio-line-soft dark:border-stone-800 bg-studio-paper-warm/60 dark:bg-stone-800/40',
                      )}
                      data-testid={`cr-item-${cr.id}`}
                    >
                      <div className='flex items-center justify-between gap-1'>
                        <span className='font-semibold text-studio-ink dark:text-stone-200 truncate'>
                          {resolveFrameLabel(cr)}
                        </span>
                        <StatusPill status={st.status} label={st.label} />
                      </div>

                      <p className='text-studio-ink-muted dark:text-stone-300 line-clamp-3'>
                        {cr.description}
                      </p>

                      {isDisputed && dispute.disputeReason && (
                        <div
                          className='p-2 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-300 space-y-0.5'
                          data-testid='dispute-note'
                        >
                          <span className='font-bold block'>
                            {t('production.crStatus.disputed', 'Bị phản đối')}
                            {dispute.disputeRound
                              ? ` · ${t(
                                  'production.review.disputeRoundLabel',
                                  { round: dispute.disputeRound },
                                  `Vòng tranh luận ${dispute.disputeRound}`,
                                )}`
                              : ''}
                            :
                          </span>
                          <p>{dispute.disputeReason}</p>
                        </div>
                      )}

                      {cr.resolutionNote && (
                        <p className='text-emerald-700 dark:text-emerald-300 text-xs italic bg-emerald-50 dark:bg-emerald-950/30 p-1.5 rounded-lg border border-emerald-200/60 dark:border-emerald-800/60'>
                          {t(
                            'production.review.resolvedNote',
                            { note: cr.resolutionNote },
                            `Đã xử lý: ${cr.resolutionNote}`,
                          )}
                        </p>
                      )}

                      {metaText && (
                        <div className='text-xs text-studio-ink-faint dark:text-stone-500 font-normal'>
                          {metaText}
                        </div>
                      )}

                      {/* Nút hành động theo trạng thái §4.1 */}
                      {canReview && !isPromptOpen && (
                        <div
                          className='flex items-center gap-2 pt-1 border-t border-studio-line-soft/80 dark:border-stone-800 flex-wrap'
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
                              className='text-xs font-semibold text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-300 cursor-pointer disabled:opacity-50'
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
                                  className='text-xs font-semibold text-studio-ink-muted dark:text-stone-300 hover:text-studio-ink dark:hover:text-stone-100 cursor-pointer disabled:opacity-50'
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
                                  className='text-xs font-semibold text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-300 cursor-pointer disabled:opacity-50'
                                >
                                  {t('production.review.keepCrBtn', 'Giữ yêu cầu')}
                                </button>
                              )}
                              {canRejectCr(cr) && !features.crKeep && !isProducer && (
                                <p
                                  className='w-full text-xs text-studio-ink-subtle dark:text-stone-400'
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
                                  className='text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 cursor-pointer disabled:opacity-50'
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
                                  className='text-xs font-semibold text-amber-700 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-200 cursor-pointer disabled:opacity-50'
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
                      className='p-2.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50/40 dark:bg-rose-950/20 text-xs space-y-1'
                      data-testid={`v3-rework-task-${task.id}`}
                    >
                      <div className='flex items-center justify-between'>
                        <span className='font-semibold text-rose-900 dark:text-rose-200'>
                          {resolveTaskFrameLabel(task)}
                        </span>
                        <StatusPill
                          status='fix'
                          label={t('production.crStatus.rework', 'Cần sửa')}
                        />
                      </div>
                      {task.lastDecisionComment && (
                        <p className='text-studio-ink-muted dark:text-stone-300'>
                          {task.lastDecisionComment}
                        </p>
                      )}
                      {taskMetaText && (
                        <div className='text-xs text-studio-ink-faint dark:text-stone-500 font-normal'>
                          {taskMetaText}
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Phiếu đã đóng gập trong <details> */}
                {closedCrs.length > 0 && (
                  <details
                    className='mt-2 pt-2 border-t border-studio-line-soft dark:border-stone-800 text-xs'
                    data-testid='closed-crs-details'
                  >
                    <summary className='font-semibold text-studio-ink-muted dark:text-stone-400 cursor-pointer hover:text-studio-ink dark:hover:text-stone-200'>
                      {t(
                        'production.review.closedCrsHeading',
                        { count: closedCrs.length },
                        `Đã đóng (${closedCrs.length})`,
                      )}
                    </summary>
                    <div className='mt-2 space-y-2' data-testid='closed-crs-list'>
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
                            className='p-2.5 rounded-lg border border-studio-line-soft dark:border-stone-800 bg-studio-paper-warm/40 dark:bg-stone-800/30 text-xs space-y-1 opacity-80'
                            data-testid={`closed-cr-item-${cr.id}`}
                          >
                            <div className='flex items-center justify-between gap-1'>
                              <span className='font-semibold text-studio-ink dark:text-stone-200 truncate'>
                                {resolveFrameLabel(cr)}
                              </span>
                              <StatusPill status={st.status} label={st.label} />
                            </div>
                            <p className='text-studio-ink-muted dark:text-stone-400 line-clamp-2'>
                              {cr.description}
                            </p>
                            {cr.resolutionNote && (
                              <p className='text-emerald-700 dark:text-emerald-300 text-xs italic bg-emerald-50 dark:bg-emerald-950/30 p-1.5 rounded-lg border border-emerald-200/60 dark:border-emerald-800/60'>
                                {t(
                                  'production.review.resolvedNote',
                                  { note: cr.resolutionNote },
                                  `Đã xử lý: ${cr.resolutionNote}`,
                                )}
                              </p>
                            )}
                            {metaText && (
                              <div className='text-xs text-studio-ink-faint dark:text-stone-500 font-normal'>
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
        <details
          className='pt-2 border-t border-studio-line-soft dark:border-stone-800 text-xs'
          data-testid='consistency-details'
        >
          <summary className='font-semibold text-studio-ink-muted dark:text-stone-300 cursor-pointer hover:text-studio-ink dark:hover:text-stone-100 flex items-center justify-between'>
            <span>
              {t(
                'production.review.consistencyTitle',
                { count: consistencyFindings.length },
                `Kiểm tra nhất quán (${consistencyFindings.length})`,
              )}
            </span>
          </summary>
          <div className='mt-2 space-y-2' data-testid='consistency-list'>
            {consistencyFindings.length === 0 ? (
              <p
                className='text-xs text-studio-ink-faint dark:text-stone-500 italic py-1'
                data-testid='no-findings'
              >
                {t('production.review.noConsistencyFindings', 'Không có phát hiện nhất quán nào.')}
              </p>
            ) : (
              consistencyFindings.map((f) => {
                const isBusy = actionBusyId === f.id;
                const isPromptOpen = activeReasonPrompt?.findingId === f.id;
                const frameNum = findingFrameMap.get(f.id);
                const frameStr = frameNum != null ? `K${frameNum}` : null;

                return (
                  <div
                    key={f.id}
                    className='p-2.5 rounded-lg border border-studio-line-soft dark:border-stone-800 bg-studio-paper-warm/60 dark:bg-stone-800/40 text-xs space-y-1.5'
                    data-testid={`finding-item-${f.id}`}
                  >
                    <div className='flex items-center justify-between gap-1'>
                      <div className='flex items-center gap-1.5 flex-wrap'>
                        <span
                          className={cn(
                            'px-1.5 py-0.5 rounded text-xs font-bold',
                            getSeverityBadgeClass(String(f.severity)),
                          )}
                        >
                          {String(f.severity)}
                        </span>
                        {frameStr && (
                          <span className='font-bold text-studio-ink dark:text-stone-200'>
                            {frameStr}
                          </span>
                        )}
                        <span className='font-mono text-studio-ink-subtle dark:text-stone-400 font-semibold'>
                          {f.ruleCode}
                        </span>
                      </div>
                      <span className='text-studio-ink-subtle dark:text-stone-400 font-medium'>
                        {String(f.status)}
                      </span>
                    </div>

                    <p className='text-studio-ink-muted dark:text-stone-300'>{f.message}</p>

                    {f.evidence && (
                      <blockquote className='border-l-2 border-studio-line dark:border-stone-700 pl-2 text-studio-ink-subtle dark:text-stone-400 italic'>
                        {f.evidence}
                      </blockquote>
                    )}

                    {/* Hành động phân loại: chỉ hiện khi canReview */}
                    {canReview && !isPromptOpen && (
                      <div
                        className='flex items-center gap-2 pt-1 border-t border-studio-line-soft/80 dark:border-stone-800 flex-wrap'
                        data-testid={`finding-actions-${f.id}`}
                      >
                        <button
                          type='button'
                          disabled={isBusy}
                          onClick={() => handleTriage(f.id, 'Confirmed')}
                          className='text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:text-emerald-900 dark:hover:text-emerald-300 cursor-pointer disabled:opacity-50'
                        >
                          {t('production.review.triageConfirmTitle', 'Xác nhận')}
                        </button>
                        <button
                          type='button'
                          disabled={isBusy}
                          onClick={() => handleTriage(f.id, 'Rejected')}
                          className='text-xs font-semibold text-studio-ink-muted dark:text-stone-400 hover:text-studio-ink dark:hover:text-stone-200 cursor-pointer disabled:opacity-50'
                        >
                          {t('production.review.triageRejectTitle', 'Bác bỏ')}
                        </button>
                        <button
                          type='button'
                          disabled={isBusy}
                          onClick={() =>
                            setActiveReasonPrompt({ type: 'triageIgnore', findingId: f.id })
                          }
                          className='text-xs font-semibold text-purple-700 dark:text-purple-400 hover:text-purple-900 dark:hover:text-purple-300 cursor-pointer disabled:opacity-50'
                        >
                          {t('production.review.triageIgnoreTitle', 'Bỏ qua')}
                        </button>
                        <button
                          type='button'
                          disabled={isBusy}
                          onClick={() =>
                            setActiveReasonPrompt({ type: 'triageClarify', findingId: f.id })
                          }
                          className='text-xs font-semibold text-amber-700 dark:text-amber-400 hover:text-amber-900 dark:hover:text-amber-300 cursor-pointer disabled:opacity-50'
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
                            ? t(
                                'production.review.triageIgnorePrompt',
                                'Lý do bỏ qua phát hiện',
                              )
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
              })
            )}
          </div>
        </details>
      </div>

      {/* Dòng trạng thái E10: chỉ hiện khi ở chế độ xem lại (không được duyệt) */}
      {!canReview && !isV2Chapter && (
        <div className='pt-2 border-t border-studio-line-soft dark:border-stone-800 text-xs text-studio-ink-subtle dark:text-stone-400'>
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
