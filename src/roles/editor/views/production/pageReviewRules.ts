import type { StageTaskDto, TaskGridStageDto } from '@/types';
import { isGate1Task, type PageReviewTaskLike } from './pageReviewStatus';

export type ReviewLayer = 'Artwork' | 'Lettering' | 'Layout';

export interface BlockReason {
  code: string;
  params?: Record<string, string | number>;
}

export function isLetteringStage(
  stage?: { allowedRole?: string | number | null; slug?: string | null } | null,
): boolean {
  if (!stage) return false;
  const roleStr = String(stage.allowedRole ?? '').toLowerCase();
  const slugStr = String(stage.slug ?? '').toLowerCase();
  return (
    roleStr === 'letterer' || roleStr === '3' || slugStr === 'letter' || slugStr === 'lettering'
  );
}

export interface FilterApprovableTasksParams {
  tasks: StageTaskDto[];
  pageId: string;
  stages?: TaskGridStageDto[] | null;
}

/**
 * Các ô của trang có thể duyệt:
 * - Thuộc đúng trang (task.pageId === pageId)
 * - Công đoạn đang bật (stage.isEnabled !== false)
 * - Chưa huỷ (task.status !== 'Cancelled')
 * - Ở trạng thái Submitted hoặc UnderReview
 */
export function getApprovablePageTasks({
  tasks,
  pageId,
  stages,
}: FilterApprovableTasksParams): StageTaskDto[] {
  const stageMap = new Map<string, TaskGridStageDto>();
  if (stages) {
    for (const s of stages) {
      stageMap.set(s.id, s);
    }
  }

  return tasks.filter((t) => {
    if (t.pageId !== pageId) return false;
    if (t.status !== 'Submitted' && t.status !== 'UnderReview') return false;
    const stage = stageMap.get(t.pipelineStageId);
    if (stage && stage.isEnabled === false) return false;
    return true;
  });
}

export interface ResolveTargetTaskForLayerParams {
  pageTasks: StageTaskDto[];
  stages: TaskGridStageDto[];
  layer: ReviewLayer;
  isGate1Review?: boolean;
  gate1StageId?: string | null;
}

export interface TargetTaskResult {
  task: StageTaskDto | null;
  backendLayer: 'Artwork' | 'Lettering';
  disabledReason?: BlockReason;
}

/**
 * Xác định ô nhận yêu cầu sửa theo lớp:
 * - Tranh -> ô vẽ đang chờ duyệt (Submitted / UnderReview)
 * - Chữ -> ô Chữ đang chờ duyệt (Submitted / UnderReview)
 * - Trang chờ bố cục -> chỉ có lớp "Bố cục" và gửi Artwork cho ô Gate 1
 * Xác định công đoạn Chữ theo dữ liệu pipeline thật (allowedRole/slug), không đoán theo tên.
 */
export function getTargetTaskForLayer({
  pageTasks,
  stages,
  layer,
  isGate1Review,
  gate1StageId,
}: ResolveTargetTaskForLayerParams): TargetTaskResult {
  const stageById = new Map<string, TaskGridStageDto>();
  for (const s of stages) {
    stageById.set(s.id, s);
  }

  const activePageTasks = pageTasks.filter(
    (t) => t.status !== 'Cancelled' && stageById.get(t.pipelineStageId)?.isEnabled !== false,
  );

  // Trang chờ bố cục (Gate 1)
  if (isGate1Review || layer === 'Layout') {
    const gate1Task = activePageTasks.find((t) => {
      const st = stageById.get(t.pipelineStageId);
      const taskLike: PageReviewTaskLike = {
        pipelineStageId: t.pipelineStageId,
        isApprovalGate: st?.isApprovalGate,
        stageOrder: st?.stageOrder,
        status: t.status,
      };
      return isGate1Task(taskLike, gate1StageId);
    });

    if (!gate1Task) {
      return {
        task: null,
        backendLayer: 'Artwork',
        disabledReason: {
          code: 'NO_TARGET_TASK_FOR_LAYER',
          params: { layer: 'Layout' },
        },
      };
    }

    return {
      task: gate1Task,
      backendLayer: 'Artwork',
    };
  }

  if (layer === 'Lettering') {
    const letteringTasks = activePageTasks.filter((t) =>
      isLetteringStage(stageById.get(t.pipelineStageId)),
    );
    const target =
      letteringTasks.find((t) => t.status === 'Submitted' || t.status === 'UnderReview') ||
      letteringTasks[0] ||
      null;

    if (!target) {
      return {
        task: null,
        backendLayer: 'Lettering',
        disabledReason: {
          code: 'NO_TARGET_TASK_FOR_LAYER',
          params: { layer: 'Lettering' },
        },
      };
    }

    return {
      task: target,
      backendLayer: 'Lettering',
    };
  }

  // layer === 'Artwork'
  const artTasks = activePageTasks.filter(
    (t) => !isLetteringStage(stageById.get(t.pipelineStageId)),
  );
  // Ưu tiên công đoạn có stageOrder lớn nhất
  const sortedArtTasks = [...artTasks].sort((a, b) => {
    const orderA = stageById.get(a.pipelineStageId)?.stageOrder ?? 0;
    const orderB = stageById.get(b.pipelineStageId)?.stageOrder ?? 0;
    return orderB - orderA;
  });

  const target =
    sortedArtTasks.find((t) => t.status === 'Submitted' || t.status === 'UnderReview') ||
    sortedArtTasks[0] ||
    null;

  if (!target) {
    return {
      task: null,
      backendLayer: 'Artwork',
      disabledReason: {
        code: 'NO_TARGET_TASK_FOR_LAYER',
        params: { layer: 'Artwork' },
      },
    };
  }

  return {
    task: target,
    backendLayer: 'Artwork',
  };
}

export interface CheckApprovalBlockReasonParams {
  chapterPhase: string;
  isDataLoading?: boolean;
  isDataError?: boolean;
  pageTasks: StageTaskDto[];
  stages: TaskGridStageDto[];
  chapterTasks?: StageTaskDto[];
  currentUserId?: string | null;
  openCrCount?: number;
  hasUnsubmittedDraft?: boolean;
  lots?: Array<{ id: string; assigneeUserId?: string | null }>;
  pendingSubmissionsMap?: Record<string, { submittedByUserId?: string | null }>;
  reviewerNamesMap?: Record<string, string>;
  awaitingSiblingStageName?: string | null;
}

/**
 * Kiểm tra các lý do chặn Duyệt trang (trả mã lý do và tham số).
 */
export function getApprovalBlockReason({
  chapterPhase,
  isDataLoading,
  isDataError,
  pageTasks,
  stages,
  chapterTasks,
  currentUserId,
  openCrCount = 0,
  hasUnsubmittedDraft = false,
  lots,
  pendingSubmissionsMap,
  reviewerNamesMap,
  awaitingSiblingStageName,
}: CheckApprovalBlockReasonParams): BlockReason | null {
  if (isDataLoading) return { code: 'DATA_LOADING' };
  if (isDataError) return { code: 'DATA_ERROR' };
  if (chapterPhase !== 'production') {
    return { code: 'CHAPTER_NOT_IN_PRODUCTION', params: { phase: chapterPhase } };
  }
  if (openCrCount > 0) {
    return { code: 'OPEN_CHANGE_REQUESTS', params: { count: openCrCount } };
  }
  if (hasUnsubmittedDraft) {
    return { code: 'UNSUBMITTED_DRAFTS' };
  }

  const stageById = new Map<string, TaskGridStageDto>();
  for (const s of stages) {
    stageById.set(s.id, s);
  }

  const activeTasks = pageTasks.filter(
    (t) => t.status !== 'Cancelled' && stageById.get(t.pipelineStageId)?.isEnabled !== false,
  );

  if (activeTasks.length === 0) {
    return { code: 'NOT_SUBMITTED' };
  }

  if (activeTasks.every((t) => t.status === 'Approved')) {
    return { code: 'ALREADY_APPROVED' };
  }

  const approvableTasks = activeTasks.filter(
    (t) => t.status === 'Submitted' || t.status === 'UnderReview',
  );

  if (approvableTasks.length === 0) {
    return { code: 'NOT_SUBMITTED' };
  }

  const lotMap = new Map<string, string | null>();
  if (lots) {
    for (const l of lots) {
      lotMap.set(l.id, l.assigneeUserId ?? null);
    }
  }

  // Kiểm tra từng ô chờ duyệt
  for (const task of approvableTasks) {
    const lotAssignee = task.lotId ? lotMap.get(task.lotId) : null;
    const taskAssignee = task.assigneeUserId || lotAssignee;
    const pendingSub = pendingSubmissionsMap?.[task.id];
    const submitter = pendingSub?.submittedByUserId;

    // Tự duyệt (BR-06): người duyệt là người giữ lô hoặc người nộp bản đang chờ
    if (currentUserId && (taskAssignee === currentUserId || submitter === currentUserId)) {
      return { code: 'SELF_REVIEW' };
    }

    // Người khác đang giữ khoá duyệt
    if (
      task.status === 'UnderReview' &&
      task.reviewerUserId &&
      currentUserId &&
      task.reviewerUserId !== currentUserId
    ) {
      const name = reviewerNamesMap?.[task.reviewerUserId];
      return {
        code: 'HELD_BY_OTHER',
        params: name ? { reviewerName: name } : undefined,
      };
    }

    // Đầu vào lỗi thời
    if (task.isInputOutdated) {
      return { code: 'INPUT_OUTDATED' };
    }

    // Chờ công đoạn khác (Gate 2 sibling branch)
    if (awaitingSiblingStageName) {
      return {
        code: 'AWAITING_SIBLING_STAGE',
        params: { stageName: awaitingSiblingStageName },
      };
    }

    // Tự tính Gate 2 nếu có chapterTasks và stages
    if (chapterTasks && chapterTasks.length > 0 && stages.length > 0) {
      const currentStage = stageById.get(task.pipelineStageId);
      if (currentStage && currentStage.prerequisiteStageIds) {
        // Tìm sibling branch nếu có
        const sibling = stages.find(
          (s) =>
            s.id !== currentStage.id &&
            s.isEnabled &&
            isLetteringStage(s) !== isLetteringStage(currentStage) &&
            s.stageOrder === currentStage.stageOrder,
        );
        if (sibling) {
          const siblingCells = chapterTasks.filter(
            (t) =>
              t.pipelineStageId === sibling.id &&
              t.status !== 'Cancelled' &&
              (task.pageId == null || t.pageId === task.pageId || t.pageId == null),
          );
          if (
            siblingCells.length === 0 ||
            siblingCells.some(
              (c) =>
                c.status !== 'Submitted' && c.status !== 'UnderReview' && c.status !== 'Approved',
            )
          ) {
            return {
              code: 'AWAITING_SIBLING_STAGE',
              params: { stageName: sibling.name },
            };
          }
        }
      }
    }
  }

  return null;
}

export interface CheckRequestChangesBlockReasonParams {
  chapterPhase: string;
  isDataLoading?: boolean;
  isDataError?: boolean;
  selectedPanelIds: string[];
  comment: string;
  targetTask: StageTaskDto | null;
  targetTaskDisabledReason?: BlockReason;
  currentUserId?: string | null;
  lots?: Array<{ id: string; assigneeUserId?: string | null }>;
  pendingSubmissionsMap?: Record<string, { submittedByUserId?: string | null }>;
  reviewerNamesMap?: Record<string, string>;
}

/**
 * Kiểm tra các lý do chặn Gửi yêu cầu sửa (trả mã lý do và tham số).
 */
export function getRequestChangesBlockReason({
  chapterPhase,
  isDataLoading,
  isDataError,
  selectedPanelIds,
  comment,
  targetTask,
  targetTaskDisabledReason,
  currentUserId,
  lots,
  pendingSubmissionsMap,
  reviewerNamesMap,
}: CheckRequestChangesBlockReasonParams): BlockReason | null {
  if (isDataLoading) return { code: 'DATA_LOADING' };
  if (isDataError) return { code: 'DATA_ERROR' };
  if (chapterPhase !== 'production') {
    return { code: 'CHAPTER_NOT_IN_PRODUCTION', params: { phase: chapterPhase } };
  }
  if (!selectedPanelIds || selectedPanelIds.length === 0) {
    return { code: 'NO_PANELS_SELECTED' };
  }
  if (!comment || !comment.trim()) {
    return { code: 'EMPTY_COMMENT' };
  }
  if (targetTaskDisabledReason) {
    return targetTaskDisabledReason;
  }
  if (!targetTask) {
    return { code: 'NO_TARGET_TASK_FOR_LAYER' };
  }

  if (targetTask.status !== 'Submitted' && targetTask.status !== 'UnderReview') {
    return { code: 'NOT_SUBMITTED' };
  }

  const lotMap = new Map<string, string | null>();
  if (lots) {
    for (const l of lots) {
      lotMap.set(l.id, l.assigneeUserId ?? null);
    }
  }

  const lotAssignee = targetTask.lotId ? lotMap.get(targetTask.lotId) : null;
  const taskAssignee = targetTask.assigneeUserId || lotAssignee;
  const pendingSub = pendingSubmissionsMap?.[targetTask.id];
  const submitter = pendingSub?.submittedByUserId;

  if (currentUserId && (taskAssignee === currentUserId || submitter === currentUserId)) {
    return { code: 'SELF_REVIEW' };
  }

  if (
    targetTask.status === 'UnderReview' &&
    targetTask.reviewerUserId &&
    currentUserId &&
    targetTask.reviewerUserId !== currentUserId
  ) {
    const name = reviewerNamesMap?.[targetTask.reviewerUserId];
    return {
      code: 'HELD_BY_OTHER',
      params: name ? { reviewerName: name } : undefined,
    };
  }

  if (targetTask.isInputOutdated) {
    return { code: 'INPUT_OUTDATED' };
  }

  return null;
}

/**
 * Định dạng lý do chặn thành chuỗi giao diện qua hàm t()
 */
export function formatBlockReason(
  reason: BlockReason | null,
  t: (key: string, ...args: any[]) => string,
): string | null {
  if (!reason) return null;

  switch (reason.code) {
    case 'DATA_LOADING':
      return t('production.review.blockReasons.dataLoading', 'Dữ liệu đang tải...');
    case 'DATA_ERROR':
      return t('production.review.blockReasons.dataError', 'Dữ liệu bị lỗi');
    case 'CHAPTER_NOT_IN_PRODUCTION':
      return t(
        'production.review.blockReasons.chapterNotInProduction',
        'Chương không ở giai đoạn Sản xuất',
      );
    case 'OPEN_CHANGE_REQUESTS':
      return t(
        'production.review.blockReasons.openChangeRequests',
        { count: reason.params?.count },
        `Còn ${reason.params?.count} yêu cầu sửa mở`,
      );
    case 'UNSUBMITTED_DRAFTS':
      return t('production.review.blockReasons.unsubmittedDrafts', 'Còn nháp chưa gửi');
    case 'ALREADY_APPROVED':
      return t('production.review.blockReasons.alreadyApproved', 'Trang đã duyệt');
    case 'NOT_SUBMITTED':
      return t('production.review.blockReasons.notSubmitted', 'Trang chưa nộp duyệt');
    case 'SELF_REVIEW':
      return t('production.review.blockReasons.selfReview', 'Bạn là người nộp trang này');
    case 'HELD_BY_OTHER':
      return reason.params?.reviewerName
        ? t(
            'production.review.reviewerIsReviewing',
            { name: reason.params.reviewerName },
            `${reason.params.reviewerName} đang duyệt`,
          )
        : t('production.review.otherReviewer', 'Người khác đang duyệt');
    case 'INPUT_OUTDATED':
      return t(
        'production.review.blockReasons.inputOutdated',
        'Đầu vào đã lỗi thời, cần xử lý Impact Review trước',
      );
    case 'AWAITING_SIBLING_STAGE':
      return t(
        'production.review.blockReasons.awaitingSiblingStage',
        { stageName: reason.params?.stageName },
        `Gate 2 chờ công đoạn '${reason.params?.stageName}' nộp xong`,
      );
    case 'NO_PANELS_SELECTED':
      return t('production.review.blockReasons.noPanelsSelected', 'Chọn khung trước');
    case 'EMPTY_COMMENT':
      return t('production.review.blockReasons.emptyComment', 'Cần nhập nội dung nhận xét');
    case 'NO_TARGET_TASK_FOR_LAYER':
      return t(
        'production.review.blockReasons.noTargetTaskForLayer',
        { layer: reason.params?.layer },
        `Không có ô công việc nào chờ duyệt cho lớp ${reason.params?.layer || ''}`,
      );
    default:
      return reason.code;
  }
}

export function isValidBoundingBox(boundingBox?: string | null): boolean {
  if (!boundingBox || typeof boundingBox !== 'string') return false;
  try {
    const p = JSON.parse(boundingBox);
    if (!p || typeof p !== 'object') return false;
    const x = typeof p.x === 'number' ? p.x : p.normalized?.x;
    const y = typeof p.y === 'number' ? p.y : p.normalized?.y;
    const w =
      typeof p.width === 'number' ? p.width : typeof p.w === 'number' ? p.w : p.normalized?.w;
    const h =
      typeof p.height === 'number' ? p.height : typeof p.h === 'number' ? p.h : p.normalized?.h;
    if (x == null || y == null || w == null || h == null) return false;
    if (isNaN(x) || isNaN(y) || isNaN(w) || isNaN(h)) return false;
    if (w <= 0 || h <= 0) return false;
    return true;
  } catch {
    return false;
  }
}
