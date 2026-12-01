import type { StageTaskDto } from '@/types';
import type { ChangeRequestDto } from '@/types/pipeline';

export type PageReviewAggregateStatus = 'done' | 'rework' | 'review' | 'inProgress' | 'todo';

export interface PageReviewTaskLike {
  pipelineStageId?: string;
  stageOrder?: number;
  stageSlug?: string;
  isApprovalGate?: boolean;
  status: string;
  lastDecisionComment?: string | null;
}

export interface ResolvePageReviewStatusParams {
  pageNumber: number;
  tasks?: PageReviewTaskLike[];
  openCrCount?: number;
  gate1StageId?: string | null;
  isGate1Stage?: (task: PageReviewTaskLike) => boolean;
}

export interface PageReviewStatusResult {
  status: PageReviewAggregateStatus;
  isGate1Review: boolean;
  openCrCount: number;
  pageNumber: number;
}

/**
 * Kiểm tra task có phải cổng duyệt Gate 1 (Bố cục) dựa trên dữ liệu pipeline thật.
 * Tuyệt đối không đoán mò theo chuỗi slug/tên tự do.
 */
export function isGate1Task(
  task: PageReviewTaskLike,
  gate1StageId?: string | null,
  customMatcher?: (t: PageReviewTaskLike) => boolean,
): boolean {
  if (customMatcher && customMatcher(task)) return true;
  if (gate1StageId && task.pipelineStageId === gate1StageId) return true;
  if (task.isApprovalGate && task.stageOrder === 1) return true;
  return false;
}

/**
 * Phân giải trạng thái gộp của một trang theo đúng thứ tự ưu tiên của đặc tả:
 * 1. Cần sửa (rework): có CR đang mở (openCrCount > 0) hoặc ô ReworkRequired.
 * 2. Chờ duyệt (review): có ô Submitted hoặc UnderReview (Gate 1 -> isGate1Review = true).
 * 3. Đang làm (inProgress): có ô InProgress.
 * 4. Xong (done): có ô hợp lệ (bỏ qua Cancelled) và MỌI ô hợp lệ đều Approved.
 *    Trang chỉ có ô Cancelled thì KHÔNG phải Xong.
 * 5. Chưa làm (todo): các trường hợp còn lại hoặc chưa có ô hợp lệ nào.
 *
 * Hàm thuần tuý trả khoá trạng thái và cờ logic, không trả chuỗi tiếng Việt hay class CSS.
 */
export function resolvePageReviewStatus({
  pageNumber,
  tasks = [],
  openCrCount = 0,
  gate1StageId,
  isGate1Stage: customGateMatcher,
}: ResolvePageReviewStatusParams): PageReviewStatusResult {
  // Lọc bỏ các ô Cancelled
  const activeTasks = tasks.filter((t) => t.status !== 'Cancelled');

  const hasReworkTask = activeTasks.some((t) => t.status === 'ReworkRequired');
  const isRework = openCrCount > 0 || hasReworkTask;

  const reviewTasks = activeTasks.filter(
    (t) => t.status === 'Submitted' || t.status === 'UnderReview',
  );
  const inProgressTasks = activeTasks.filter((t) => t.status === 'InProgress');
  const allApproved = activeTasks.length > 0 && activeTasks.every((t) => t.status === 'Approved');

  let status: PageReviewAggregateStatus = 'todo';
  let isGate1Review = false;

  if (isRework) {
    status = 'rework';
  } else if (reviewTasks.length > 0) {
    status = 'review';
    isGate1Review = reviewTasks.some((t) => isGate1Task(t, gate1StageId, customGateMatcher));
  } else if (inProgressTasks.length > 0) {
    status = 'inProgress';
  } else if (allApproved) {
    status = 'done';
  } else {
    status = 'todo';
  }

  return {
    status,
    isGate1Review,
    openCrCount,
    pageNumber,
  };
}

export interface ComputePagesReviewStatusParams {
  pages: Array<{ id: string; pageNumber: number }>;
  tasks?: StageTaskDto[];
  changeRequests?: ChangeRequestDto[];
  gate1StageId?: string | null;
}

export function computePagesReviewStatus({
  pages,
  tasks = [],
  changeRequests = [],
  gate1StageId,
}: ComputePagesReviewStatusParams): PageReviewStatusResult[] {
  const tasksByPageId = new Map<string, StageTaskDto[]>();
  for (const task of tasks) {
    if (!task.pageId) continue;
    const list = tasksByPageId.get(task.pageId) || [];
    list.push(task);
    tasksByPageId.set(task.pageId, list);
  }

  const changeRequestsByPageId = new Map<string, ChangeRequestDto[]>();
  for (const p of pages) {
    changeRequestsByPageId.set(p.id, []);
  }

  const panelToPageMap = new Map<string, string>();
  for (const task of tasks) {
    if (task.pageId && task.flaggedPanelIds) {
      for (const pid of task.flaggedPanelIds) {
        panelToPageMap.set(pid, task.pageId);
      }
    }
  }

  for (const cr of changeRequests) {
    let targetPageId: string | undefined;
    if (cr.pageId) {
      if (changeRequestsByPageId.has(cr.pageId)) {
        targetPageId = cr.pageId;
      }
    } else {
      if (cr.stageTaskId) {
        const matchedTask = tasks.find((task) => task.id === cr.stageTaskId);
        if (matchedTask?.pageId && changeRequestsByPageId.has(matchedTask.pageId)) {
          targetPageId = matchedTask.pageId;
        }
      }
      if (!targetPageId && cr.panelId && panelToPageMap.has(cr.panelId)) {
        targetPageId = panelToPageMap.get(cr.panelId);
      }
    }
    if (targetPageId && changeRequestsByPageId.has(targetPageId)) {
      changeRequestsByPageId.get(targetPageId)!.push(cr);
    }
  }

  return pages.map((p) => {
    const pTasks = tasksByPageId.get(p.id) || [];
    const pCrs = changeRequestsByPageId.get(p.id) || [];
    const openCrs = pCrs.filter((cr) => cr.status === 'Open');

    const v3ReworkTasks = pTasks.filter(
      (t) =>
        t.status === 'ReworkRequired' &&
        !pCrs.some(
          (cr) => cr.status === 'Open' && (cr.stageTaskId === t.id || cr.assignmentId === t.id),
        ),
    );

    const totalOpenCount = openCrs.length + v3ReworkTasks.length;

    return resolvePageReviewStatus({
      pageNumber: p.pageNumber,
      tasks: pTasks,
      openCrCount: totalOpenCount,
      gate1StageId,
    });
  });
}
