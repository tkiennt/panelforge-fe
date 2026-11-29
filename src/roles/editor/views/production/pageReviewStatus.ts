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
  chapterPhase?: 'preProduction' | 'production' | 'postProduction' | 'published';
}

export interface PageReviewStatusInfo {
  status: PageReviewAggregateStatus;
  isGate1Review: boolean;
  label: string;
  tooltip: string;
  dotColorClass: string;
  chipClass: string;
}

export function isGate1Task(
  task: PageReviewTaskLike,
  gate1StageId?: string | null,
  customMatcher?: (t: PageReviewTaskLike) => boolean,
): boolean {
  if (customMatcher && customMatcher(task)) return true;
  if (gate1StageId && task.pipelineStageId === gate1StageId) return true;
  if (task.isApprovalGate && task.stageOrder === 1) return true;
  if (task.stageSlug) {
    const slug = task.stageSlug.toLowerCase();
    if (
      slug.includes('layout') ||
      slug.includes('phac-thao') ||
      slug.includes('pencil') ||
      slug.includes('sketch')
    ) {
      return true;
    }
  }
  return false;
}

export function resolvePageReviewStatus({
  pageNumber,
  tasks = [],
  openCrCount = 0,
  gate1StageId,
  isGate1Stage: customGateMatcher,
  chapterPhase,
}: ResolvePageReviewStatusParams): PageReviewStatusInfo {
  // 1. Phân giải trạng thái theo thứ tự ưu tiên:
  // - Nếu có CR đang mở hoặc ô ReworkRequired -> 'rework' (Cần sửa)
  // - Nếu có ô Submitted hoặc UnderReview -> 'review' (Chờ duyệt)
  //   (nếu là Gate 1 layout -> 'Chờ duyệt bố cục')
  // - Nếu có ô InProgress -> 'inProgress' (Đang làm)
  // - Nếu mọi ô đều Approved -> 'done' (Xong)
  // - Nếu chương đã Hậu kỳ hoặc Đã phát hành -> 'done' (Xong)
  // - Còn lại -> 'todo' (Chưa làm)

  let status: PageReviewAggregateStatus = 'todo';
  let isGate1Review = false;

  const hasReworkTask = tasks.some((t) => t.status === 'ReworkRequired' || t.status === 'Rejected');
  const isRework = openCrCount > 0 || hasReworkTask;

  const reviewTasks = tasks.filter((t) => t.status === 'Submitted' || t.status === 'UnderReview');

  const inProgressTasks = tasks.filter((t) => t.status === 'InProgress');

  const allApproved =
    tasks.length > 0 && tasks.every((t) => t.status === 'Approved' || t.status === 'Cancelled');

  if (isRework) {
    status = 'rework';
  } else if (reviewTasks.length > 0) {
    status = 'review';
    isGate1Review = reviewTasks.some((t) => isGate1Task(t, gate1StageId, customGateMatcher));
  } else if (inProgressTasks.length > 0) {
    status = 'inProgress';
  } else if (allApproved || chapterPhase === 'published' || chapterPhase === 'postProduction') {
    status = 'done';
  } else {
    status = 'todo';
  }

  // Nhãn hiển thị
  let label = 'Chưa làm';
  if (status === 'done') {
    label = 'Xong';
  } else if (status === 'rework') {
    label = 'Cần sửa';
  } else if (status === 'review') {
    label = isGate1Review ? 'Chờ duyệt bố cục' : 'Chờ duyệt';
  } else if (status === 'inProgress') {
    label = 'Đang làm';
  }

  // Tooltip
  const stateText = isGate1Review ? 'Chờ duyệt bố cục' : label;
  const crSuffix = openCrCount > 0 ? ` · ${openCrCount} yêu cầu sửa` : '';
  const tooltip = `Trang ${pageNumber} · ${stateText}${crSuffix}`;

  // Styling classes
  let dotColorClass = 'bg-stone-300 dark:bg-stone-600';
  let chipClass =
    'bg-stone-50 text-stone-600 border-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:border-stone-700';

  if (status === 'done') {
    dotColorClass = 'bg-emerald-500 dark:bg-emerald-400';
    chipClass =
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60';
  } else if (status === 'rework') {
    dotColorClass = 'bg-rose-500 dark:bg-rose-400';
    chipClass =
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60';
  } else if (status === 'review') {
    if (isGate1Review) {
      dotColorClass = 'bg-orange-500 dark:bg-orange-400';
      chipClass =
        'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/60';
    } else {
      dotColorClass = 'bg-amber-500 dark:bg-amber-400';
      chipClass =
        'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60';
    }
  } else if (status === 'inProgress') {
    dotColorClass = 'bg-blue-500 dark:bg-blue-400';
    chipClass =
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60';
  }

  return {
    status,
    isGate1Review,
    label,
    tooltip,
    dotColorClass,
    chipClass,
  };
}
