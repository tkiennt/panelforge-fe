// src/roles/editor/views/production/pageReviewRules.ts
import type { StageTaskDto, TaskGridStageDto } from '@/types';
import { isGate1Task, type PageReviewTaskLike } from './pageReviewStatus';

export type ReviewLayer = 'Artwork' | 'Lettering' | 'Layout';

export type BlockReasonCode =
  | 'DATA_LOADING'
  | 'DATA_ERROR'
  | 'CHAPTER_NOT_IN_PRODUCTION'
  | 'HELD_BY_OTHER'
  | 'SELF_REVIEW'
  | 'INPUT_OUTDATED'
  | 'AWAITING_SIBLING_STAGE'
  | 'BALLOON_CHECK_PENDING'
  | 'OPEN_CHANGE_REQUESTS'
  | 'UNSUBMITTED_DRAFTS'
  | 'NOT_SUBMITTED'
  | 'ALREADY_APPROVED'
  | 'NO_PANELS_ON_PAGE'
  | 'NO_PANELS_SELECTED'
  | 'EMPTY_COMMENT'
  | 'NO_TARGET_TASK_FOR_LAYER'
  /** UHC-08: người nộp đã rời, Editor chọn "Người khác" nhưng chưa chọn người. */
  | 'NO_REWORK_RECEIVER';

export interface BlockReason {
  code: BlockReasonCode;
  params?: Record<string, string | number>;
}

export function isLetteringStage(
  stage?: TaskGridStageDto | null,
  pipelineStages?: Array<{ id: string; slug?: string | null }> | null,
): boolean {
  if (!stage) return false;
  const roleStr = String(stage.allowedRole ?? '').toLowerCase();
  if (roleStr === 'letterer' || roleStr === '3') return true;

  if (pipelineStages) {
    const pipeStage = pipelineStages.find((ps) => ps.id === stage.id);
    const slugStr = String(pipeStage?.slug ?? '').toLowerCase();
    if (slugStr === 'letter' || slugStr === 'lettering') return true;
  }
  return false;
}

export interface FilterApprovableTasksParams {
  tasks: StageTaskDto[];
  pageId: string;
  stages?: TaskGridStageDto[] | null;
  isGate1Review?: boolean;
  gate1StageId?: string | null;
}

/**
 * Các ô của trang có thể duyệt:
 * - Thuộc đúng trang (task.pageId === pageId)
 * - Công đoạn đang bật (stage.isEnabled !== false)
 * - Chưa huỷ (task.status !== 'Cancelled')
 * - Ở trạng thái Submitted hoặc UnderReview
 * - Nếu đang ở chế độ duyệt bố cục Gate 1: CHỈ duyệt ô Gate 1
 */
export function getApprovablePageTasks({
  tasks,
  pageId,
  stages,
  isGate1Review,
  gate1StageId,
}: FilterApprovableTasksParams): StageTaskDto[] {
  const stageMap = new Map<string, TaskGridStageDto>();
  if (stages) {
    for (const s of stages) {
      stageMap.set(s.id, s);
    }
  }

  const approvable = tasks.filter((t) => {
    if (t.pageId !== pageId) return false;
    if (t.status !== 'Submitted' && t.status !== 'UnderReview') return false;
    const stage = stageMap.get(t.pipelineStageId);
    if (stage && stage.isEnabled === false) return false;
    return true;
  });

  if (isGate1Review) {
    return approvable.filter((t) => {
      const st = stageMap.get(t.pipelineStageId);
      const taskLike: PageReviewTaskLike = {
        pipelineStageId: t.pipelineStageId,
        isApprovalGate: st?.isApprovalGate,
        stageOrder: st?.stageOrder,
        status: t.status,
      };
      return isGate1Task(taskLike, gate1StageId);
    });
  }

  return approvable;
}

/** Lấy ô công đoạn Chữ/Bóng thoại đang chờ duyệt trên trang (Submitted / UnderReview). */
export function getApprovableLetteringTask({
  tasks,
  pageId,
  stages,
  pipelineStages,
  gate1StageId,
}: {
  tasks: StageTaskDto[];
  pageId: string;
  stages?: TaskGridStageDto[] | null;
  pipelineStages?: Array<{ id: string; slug?: string | null }>;
  gate1StageId?: string | null;
}): StageTaskDto | null {
  const stageMap = new Map<string, TaskGridStageDto>();
  if (stages) {
    for (const s of stages) stageMap.set(s.id, s);
  }
  return (
    tasks.find((t) => {
      if (t.pageId !== pageId) return false;
      if (t.pipelineStageId === gate1StageId) return false;
      if (t.status !== 'Submitted' && t.status !== 'UnderReview') return false;
      const st = stageMap.get(t.pipelineStageId);
      if (st && st.isEnabled === false) return false;
      return isLetteringStage(st, pipelineStages);
    }) ?? null
  );
}

export interface ResolveTargetTaskForLayerParams {
  pageTasks: StageTaskDto[];
  stages: TaskGridStageDto[];
  pipelineStages?: Array<{ id: string; slug?: string | null }>;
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
 * - Trang chờ bố cục -> chỉ có lớp "Bố cục" và gửi Artwork cho ô Gate 1 (ở Submitted / UnderReview)
 * Xác định công đoạn Chữ theo trường allowedRole có thật của TaskGridStageDto,
 * hoặc slug từ pipeline stages thật.
 * Tuyệt đối không chọn ô không chờ duyệt (bỏ fallback [0]).
 * Duyệt Final: lớp không có ô chờ duyệt (vd Ink đã tự duyệt, Letter đang chờ) thì gửi qua ô chờ duyệt của lớp kia,
 * backend chuyển phiếu sang ô cuối nhánh đúng lớp và chỉ ô đó phải nộp lại.
 */
export function getTargetTaskForLayer({
  pageTasks,
  stages,
  pipelineStages,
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
  const isAwaiting = (t: StageTaskDto) => t.status === 'Submitted' || t.status === 'UnderReview';
  const finalCarrier = (lettering: boolean) =>
    activePageTasks.find((t) => {
      if (!isAwaiting(t) || t.pipelineStageId === gate1StageId) return false;
      return isLetteringStage(stageById.get(t.pipelineStageId), pipelineStages) === lettering;
    });

  // Trang chờ bố cục (Gate 1): chỉ ép về Layout khi người dùng không chủ động chọn lớp Chữ (Lettering)
  if (layer === 'Layout' || (isGate1Review && layer !== 'Lettering')) {
    const gate1Task = activePageTasks.find((t) => {
      if (t.status !== 'Submitted' && t.status !== 'UnderReview') return false;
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
      isLetteringStage(stageById.get(t.pipelineStageId), pipelineStages),
    );
    const target = letteringTasks.find(isAwaiting) ?? finalCarrier(false);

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
    (t) => !isLetteringStage(stageById.get(t.pipelineStageId), pipelineStages),
  );
  // Ưu tiên công đoạn có stageOrder lớn nhất
  const sortedArtTasks = [...artTasks].sort((a, b) => {
    const orderA = stageById.get(a.pipelineStageId)?.stageOrder ?? 0;
    const orderB = stageById.get(b.pipelineStageId)?.stageOrder ?? 0;
    return orderB - orderA;
  });

  const target = sortedArtTasks.find(isAwaiting) ?? finalCarrier(true);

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
  currentUserId?: string | null;
  openCrCount?: number;
  hasUnsubmittedDraft?: boolean;
  lots?: Array<{ id: string; assigneeUserId?: string | null }>;
  pendingSubmissionsMap?: Record<
    string,
    { status?: 'known' | 'loading' | 'error'; submittedByUserId?: string | null }
  >;
  reviewerNamesMap?: Record<string, string>;
  awaitingSiblingStageName?: string | null;
  /** BR-27.2: số khung của trang còn cờ Check Balloon Fit (BE chặn duyệt mọi ô của trang khi > 0). */
  balloonCheckCount?: number;
  isGate1Review?: boolean;
  gate1StageId?: string | null;
}

/**
 * Kiểm tra các lý do chặn Duyệt trang (trả mã lý do và tham số).
 * HELD_BY_OTHER phải được kiểm tra trước unsubmitted draft và open CRs.
 */
export function getApprovalBlockReason({
  chapterPhase,
  isDataLoading,
  isDataError,
  pageTasks,
  stages,
  currentUserId,
  openCrCount = 0,
  hasUnsubmittedDraft = false,
  lots,
  pendingSubmissionsMap,
  reviewerNamesMap,
  awaitingSiblingStageName,
  balloonCheckCount = 0,
  isGate1Review,
  gate1StageId,
}: CheckApprovalBlockReasonParams): BlockReason | null {
  if (isDataLoading) return { code: 'DATA_LOADING' };
  if (isDataError) return { code: 'DATA_ERROR' };
  if (chapterPhase !== 'production') {
    return { code: 'CHAPTER_NOT_IN_PRODUCTION', params: { phase: chapterPhase } };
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

  // Nếu là duyệt bố cục Gate 1, chỉ xét ô Gate 1
  const reviewableTasks = isGate1Review
    ? activeTasks.filter((t) => {
        const st = stageById.get(t.pipelineStageId);
        return isGate1Task(
          {
            pipelineStageId: t.pipelineStageId,
            isApprovalGate: st?.isApprovalGate,
            stageOrder: st?.stageOrder,
            status: t.status,
          },
          gate1StageId,
        );
      })
    : activeTasks;

  if (reviewableTasks.length === 0) {
    return { code: 'NOT_SUBMITTED' };
  }

  if (reviewableTasks.every((t) => t.status === 'Approved')) {
    return { code: 'ALREADY_APPROVED' };
  }

  const approvableTasks = reviewableTasks.filter(
    (t) => t.status === 'Submitted' || t.status === 'UnderReview',
  );

  if (approvableTasks.length === 0) {
    return { code: 'NOT_SUBMITTED' };
  }

  // HELD_BY_OTHER được kiểm tra trước các lý do khác để không bị che
  for (const task of approvableTasks) {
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
  }

  const lotMap = new Map<string, string | null>();
  if (lots) {
    for (const l of lots) {
      lotMap.set(l.id, l.assigneeUserId ?? null);
    }
  }

  // Kiểm tra từng ô chờ duyệt: tự duyệt, lỗi thời, chờ sibling
  for (const task of approvableTasks) {
    const lotAssignee = task.lotId ? lotMap.get(task.lotId) : null;
    const taskAssignee = task.assigneeUserId || lotAssignee;
    const pendingSub = pendingSubmissionsMap?.[task.id];
    const submitter = pendingSub?.submittedByUserId;

    // Tự duyệt (BR-06): người duyệt là người giữ lô hoặc người nộp bản đang chờ
    if (currentUserId && (taskAssignee === currentUserId || submitter === currentUserId)) {
      return { code: 'SELF_REVIEW' };
    }

    // Đầu vào lỗi thời
    if (task.isInputOutdated) {
      return { code: 'INPUT_OUTDATED' };
    }

    // Chờ công đoạn khác (Gate 2 sibling branch lấy từ queue thật, không tự đoán)
    if (awaitingSiblingStageName) {
      return {
        code: 'AWAITING_SIBLING_STAGE',
        params: { stageName: awaitingSiblingStageName },
      };
    }
  }

  if (balloonCheckCount > 0) {
    return { code: 'BALLOON_CHECK_PENDING', params: { count: balloonCheckCount } };
  }
  if (openCrCount > 0) {
    return { code: 'OPEN_CHANGE_REQUESTS', params: { count: openCrCount } };
  }
  if (hasUnsubmittedDraft) {
    return { code: 'UNSUBMITTED_DRAFTS' };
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
  pendingSubmissionsMap?: Record<
    string,
    { status?: 'known' | 'loading' | 'error'; submittedByUserId?: string | null }
  >;
  reviewerNamesMap?: Record<string, string>;
  hasNoPanels?: boolean;
}

/**
 * Kiểm tra các lý do chặn Gửi yêu cầu sửa (trả mã lý do và tham số).
 * HELD_BY_OTHER phải được kiểm tra trước NO_PANELS_SELECTED và EMPTY_COMMENT.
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
  hasNoPanels = false,
}: CheckRequestChangesBlockReasonParams): BlockReason | null {
  if (isDataLoading) return { code: 'DATA_LOADING' };
  if (isDataError) return { code: 'DATA_ERROR' };
  if (chapterPhase !== 'production') {
    return { code: 'CHAPTER_NOT_IN_PRODUCTION', params: { phase: chapterPhase } };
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

  // HELD_BY_OTHER kiểm tra trước để không bị che bởi NO_PANELS_SELECTED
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

  if (targetTask.isInputOutdated) {
    return { code: 'INPUT_OUTDATED' };
  }

  if (hasNoPanels) {
    return { code: 'NO_PANELS_ON_PAGE' };
  }

  if (!selectedPanelIds || selectedPanelIds.length === 0) {
    return { code: 'NO_PANELS_SELECTED' };
  }
  if (!comment || !comment.trim()) {
    return { code: 'EMPTY_COMMENT' };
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
    case 'NO_REWORK_RECEIVER':
      return t('production.review.blockReasons.noReworkReceiver');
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
    case 'BALLOON_CHECK_PENDING':
      return t(
        'production.review.blockReasons.balloonCheckPending',
        { count: reason.params?.count },
        `Còn ${reason.params?.count} khung chờ kiểm tra lại bóng thoại`,
      );
    case 'NO_PANELS_ON_PAGE':
      return t('production.review.blockReasons.noPanelsOnPage', 'Trang không có khung');
    case 'NO_PANELS_SELECTED':
      return t('production.review.blockReasons.noPanelsSelected', 'Chọn khung trước');
    case 'EMPTY_COMMENT':
      return t('production.review.blockReasons.emptyComment', 'Cần nhập nội dung nhận xét');
    case 'NO_TARGET_TASK_FOR_LAYER': {
      const rawLayer = reason.params?.layer;
      const layer =
        rawLayer === 'Layout'
          ? t('production.review.layerLayout', 'Bố cục')
          : rawLayer === 'Lettering'
            ? t('production.review.layerLettering', 'Chữ')
            : rawLayer === 'Artwork'
              ? t('production.review.layerArtwork', 'Tranh')
              : rawLayer;
      return t(
        'production.review.blockReasons.noTargetTaskForLayer',
        { layer },
        `Không có ô công việc nào chờ duyệt cho lớp ${layer || ''}`,
      );
    }
    default:
      return reason.code;
  }
}

export interface PageReviewNavTarget {
  id: string;
  pageNumber: number;
}

/**
 * Tìm trang chờ duyệt tiếp theo theo số trang và quay vòng:
 * - Tìm các trang sau trang hiện tại trước (p.pageNumber > currentPageNumber)
 * - Rồi mới quay về đầu (p.pageNumber < currentPageNumber)
 */
export function findNextReviewPage<T extends PageReviewNavTarget>(
  pages: T[],
  currentPageNumber: number,
  isWaitingReview: (page: T) => boolean,
): number | undefined {
  if (!pages || pages.length === 0) return undefined;
  const sorted = [...pages].sort((a, b) => a.pageNumber - b.pageNumber);

  // 1. Tìm các trang sau trang hiện tại
  const afterCurrent = sorted.find((p) => p.pageNumber > currentPageNumber && isWaitingReview(p));
  if (afterCurrent) return afterCurrent.pageNumber;

  // 2. Quay vòng về đầu (trang trước trang hiện tại)
  const fromStart = sorted.find((p) => p.pageNumber < currentPageNumber && isWaitingReview(p));
  if (fromStart) return fromStart.pageNumber;

  return undefined;
}

/**
 * Kiểm tra tính hợp lệ của boundingBox khớp chính xác với parseBoundingBox.
 * Ưu tiên normalized khi có, và không chấp nhận toạ độ rỗng/hỏng.
 */
export function isValidBoundingBox(boundingBox?: string | null): boolean {
  if (!boundingBox || typeof boundingBox !== 'string') return false;
  try {
    const p = JSON.parse(boundingBox);
    if (!p || typeof p !== 'object') return false;

    // Ưu tiên 1: normalized { x, y, w, h }
    if (p.normalized && typeof p.normalized === 'object') {
      const norm = p.normalized;
      const x = typeof norm.x === 'number' ? norm.x : null;
      const y = typeof norm.y === 'number' ? norm.y : null;
      const w = typeof norm.w === 'number' ? norm.w : null;
      const h = typeof norm.h === 'number' ? norm.h : null;
      if (
        x != null &&
        y != null &&
        w != null &&
        h != null &&
        !isNaN(x) &&
        !isNaN(y) &&
        !isNaN(w) &&
        !isNaN(h) &&
        w > 0 &&
        h > 0
      ) {
        return true;
      }
      return false;
    }

    // Ưu tiên 2, 3, 4: raw coordinates { x, y, width/w, height/h }
    const x = typeof p.x === 'number' ? p.x : null;
    const y = typeof p.y === 'number' ? p.y : null;
    const w = typeof p.width === 'number' ? p.width : typeof p.w === 'number' ? p.w : null;
    const h = typeof p.height === 'number' ? p.height : typeof p.h === 'number' ? p.h : null;

    if (
      x != null &&
      y != null &&
      w != null &&
      h != null &&
      !isNaN(x) &&
      !isNaN(y) &&
      !isNaN(w) &&
      !isNaN(h) &&
      w > 0 &&
      h > 0
    ) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
}
