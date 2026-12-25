// src/shared/features/collaboration/chapterReviewStatus.ts
// Tính toán trạng thái tiến độ 1 → 7 của từng trang và cảnh báo các trang chưa hoàn tất cho màn Review cấp Chapter.

import { workStageLabel } from '@/shared/lib/workDisplay';
import type { PipelineStageDto } from '@/services/pipeline.service';
import type { ReviewTask } from '@/types';
import { translate } from '@/lib/i18n';

export type PageStageStatus =
  'Approved' | 'InReview' | 'InProgress' | 'ChangesRequested' | 'NotStarted';

export interface StageStatusStyle {
  label: string;
  dotColor: string;
  badgeClass: string;
}

export const STAGE_STATUS_CONFIG: Record<PageStageStatus, StageStatusStyle> = {
  Approved: {
    get label() {
      return translate('collaboration.stageStatus.Approved');
    },
    dotColor: '#10B981', // green
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-300 font-semibold',
  },
  InReview: {
    get label() {
      return translate('collaboration.stageStatus.InReview');
    },
    dotColor: '#F59E0B', // amber/yellow
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-300 font-medium',
  },
  InProgress: {
    get label() {
      return translate('collaboration.stageStatus.InProgress');
    },
    dotColor: '#3B82F6', // blue
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-300 font-medium',
  },
  ChangesRequested: {
    get label() {
      return translate('collaboration.stageStatus.ChangesRequested');
    },
    dotColor: '#EF4444', // red
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-300 font-semibold',
  },
  NotStarted: {
    get label() {
      return translate('collaboration.stageStatus.NotStarted');
    },
    dotColor: '#9CA3AF', // gray
    badgeClass: 'bg-studio-hover text-studio-ink-subtle border-studio-line-soft',
  },
};

/** Lấy các stage đang bật (bỏ isEnabled === false), sắp xếp theo stageOrder tăng dần. */
export function getActivePipelineStages(stages: PipelineStageDto[]): PipelineStageDto[] {
  return stages.filter((s) => s.isEnabled !== false).sort((a, b) => a.stageOrder - b.stageOrder);
}

/** Phần của ô lưới đủ để tính trạng thái một trang theo công đoạn. */
export type StageStatusTask = Pick<
  ReviewTask,
  'pageId' | 'pipelineStageId' | 'status' | 'assignedRole'
>;

/**
 * Stage có phải việc cấp Chương (vd Script, Review) không: có ô cả chương cho stage đó,
 * hoặc chưa có ô nào mà là initial/terminal hay slug script/review.
 */
export function isChapterLevelStage(stage: PipelineStageDto, tasks?: StageStatusTask[]): boolean {
  if (tasks?.some((t) => t.pipelineStageId === stage.id && t.pageId == null)) return true;
  // Phác thảo có thể là công đoạn đầu (isInitial) nhưng vẫn giao theo trang.
  if (tasks?.some((t) => t.pipelineStageId === stage.id)) return false;
  const slug = (stage.slug || stage.name).toLowerCase();
  if (slug === 'script' || slug === 'review') return true;
  if (stage.isInitial || stage.isTerminal) return true;
  return false;
}

/** Chuẩn hoá trạng thái ô lưới về PageStageStatus. */
function normalizeStatus(statusRaw?: string | null): PageStageStatus {
  switch (statusRaw) {
    case 'Approved':
      return 'Approved';
    case 'Submitted':
    case 'UnderReview':
      return 'InReview';
    case 'InProgress':
      return 'InProgress';
    case 'ReworkRequired':
      return 'ChangesRequested';
    default:
      return 'NotStarted';
  }
}

/**
 * Trạng thái của một trang tại một stage:
 * - Stage cấp Chương (Script, Review): theo ô cả chương của stage đó.
 * - Stage cấp Trang: theo ô (trang × stage); chưa có ô thì "Chưa làm".
 */
export function computePageStageStatus(
  pageId: string,
  stage: PipelineStageDto,
  tasks: StageStatusTask[],
): PageStageStatus {
  if (isChapterLevelStage(stage, tasks)) {
    const role = (t: StageStatusTask) => String(t.assignedRole).toUpperCase();
    const chapterTask = tasks.find(
      (t) =>
        t.pageId == null &&
        (t.pipelineStageId === stage.id ||
          (stage.slug === 'script' && role(t) === 'WRITER') ||
          (stage.slug === 'review' && role(t) === 'EDITOR')),
    );
    return normalizeStatus(chapterTask?.status);
  }

  const pageTask = tasks.find((t) => t.pageId === pageId && t.pipelineStageId === stage.id);
  return normalizeStatus(pageTask?.status);
}

export interface PageProgressSummary {
  panelCount: number;
  approvedStageCount: number;
  totalActiveStages: number;
  summaryText: string;
  stageStatuses: Record<string, PageStageStatus>;
}

/**
 * Tính toán tóm tắt tiến độ cho một trang:
 * Trả về chuỗi dạng "N khung · đủ X/Y công đoạn".
 */
export function computePageProgressSummary(
  pageId: string,
  pagePanelIds: string[],
  activeStages: PipelineStageDto[],
  tasks: StageStatusTask[],
): PageProgressSummary {
  const stageStatuses: Record<string, PageStageStatus> = {};
  let approvedStageCount = 0;

  for (const stage of activeStages) {
    const status = computePageStageStatus(pageId, stage, tasks);
    stageStatuses[stage.id] = status;
    if (status === 'Approved') {
      approvedStageCount++;
    }
  }

  const panelCount = pagePanelIds.length;
  const totalActiveStages = activeStages.length;
  const summaryText = translate('collaboration.stageStatus.pageProgressSummary', {
    panelCount,
    approved: approvedStageCount,
    total: totalActiveStages,
  });

  return {
    panelCount,
    approvedStageCount,
    totalActiveStages,
    summaryText,
    stageStatuses,
  };
}

export interface UnfinishedPageItem {
  pageId: string;
  pageNumber: number;
  incompleteStageNames: string[];
}

/**
 * Tìm các trang chưa hoàn tất các công đoạn trước Review:
 * Trả về danh sách cảnh báo, vd: "Trang 2 chưa xong: Pencil, Ink, Color, Letter".
 */
export function computeUnfinishedPagesWarning(
  pages: Array<{ id: string; pageNumber: number }>,
  activeStages: PipelineStageDto[],
  tasks: StageStatusTask[],
): UnfinishedPageItem[] {
  // Tìm stage Review hoặc terminal stage để chỉ xét các công đoạn đứng trước nó
  const reviewStage = activeStages.find((s) => s.slug?.toLowerCase() === 'review' || s.isTerminal);
  const stagesToComplete = reviewStage
    ? activeStages.filter((s) => s.stageOrder < reviewStage.stageOrder)
    : activeStages.filter((s) => !s.isTerminal);

  const unfinishedList: UnfinishedPageItem[] = [];

  for (const page of pages) {
    const incompleteStageNames: string[] = [];

    for (const stage of stagesToComplete) {
      const status = computePageStageStatus(page.id, stage, tasks);
      if (status !== 'Approved') {
        incompleteStageNames.push(stage.name);
      }
    }

    if (incompleteStageNames.length > 0) {
      unfinishedList.push({
        pageId: page.id,
        pageNumber: page.pageNumber,
        incompleteStageNames,
      });
    }
  }

  return unfinishedList;
}

/** Định dạng chuỗi cảnh báo cho UI, vd "Trang 2: Phác thảo, Đi nét". */
export function formatUnfinishedWarningText(item: UnfinishedPageItem): string {
  return translate('collaboration.stageStatus.unfinishedPageWarning', {
    page: item.pageNumber,
    stages: item.incompleteStageNames.map((name) => workStageLabel(name)).join(', '),
  });
}
