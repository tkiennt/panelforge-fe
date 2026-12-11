import type { TaskGridDto, TaskGridStageDto, StageTaskDto } from '@/types/pipeline';
import type { PipelineStageDto } from '@/services/pipeline.service';
import type { ChapterProductionPhase } from '@/shared/lib/productionPhase';
import { mapGridTaskStatus, progressStatusOfGridTask } from '@/shared/lib/taskGridSelection';

export interface PipelineStageSummary {
  id: string;
  name: string;
  stageOrder: number;
  done: number;
  review: number;
  doing: number;
  fix: number;
  todo: number;
  total: number;
  hasAccentBorder: boolean;
}

export interface PipelineGateSummary {
  name: string;
  subTitle: string;
  approvedCount: number;
  total: number;
  waitingReviewCount: number;
  hasAccentBorder: boolean;
}

export interface FinalReviewSummary {
  name: string;
  approvedCount: number;
  total: number;
  hasAccentBorder: boolean;
}

export interface ProducerSignOffSummary {
  name: string;
  state: 'not_ready' | 'pending_signoff' | 'signed_off' | 'handed_off';
  hasAccentBorder: boolean;
}

export interface PipelineSummary {
  totalPages: number;
  stage1: PipelineStageSummary | null;
  layoutGate: PipelineGateSummary | null;
  remainingStages: PipelineStageSummary[];
  /** Stages up to and including the gate stage (all stages when there is no gate). */
  stagesBeforeGate: PipelineStageSummary[];
  stagesAfterGate: PipelineStageSummary[];
  finalReview: FinalReviewSummary;
  producerSignOff: ProducerSignOffSummary;
  allStages: PipelineStageSummary[];
}

/** PipelineStageDto (the fallback when the grid has no stages) carries no granularity: treat as per page. */
function isChapterScoped(stage: PipelineStageDto | TaskGridStageDto): boolean {
  return 'granularity' in stage && stage.granularity === 'Chapter';
}

/**
 * Hàm thuần tính toán số liệu và trạng thái các thẻ trong tab Pipeline (P13).
 * `gateStageId`: undefined → cổng duyệt bố cục sau công đoạn đầu; null hoặc id không có → không có cổng.
 */
export function buildPipelineSummary(
  grid: Partial<TaskGridDto> | null | undefined,
  stages: (PipelineStageDto | TaskGridStageDto)[],
  phase: ChapterProductionPhase,
  locked = false,
  gateStageId?: string | null,
): PipelineSummary {
  const sortedStages = (stages || [])
    .filter((s) => !('isEnabled' in s) || s.isEnabled !== false)
    .sort((a, b) => a.stageOrder - b.stageOrder);
  const enabledStageIds = new Set(sortedStages.map((s) => s.id));
  const totalPages = grid?.pages?.length ?? 0;
  const tasks = grid?.tasks ?? [];

  // Group tasks by stageId
  const tasksByStage = new Map<string, StageTaskDto[]>();
  for (const t of tasks) {
    const list = tasksByStage.get(t.pipelineStageId) || [];
    list.push(t);
    tasksByStage.set(t.pipelineStageId, list);
  }

  // Build stage summaries
  let firstIncompleteFound = false;
  const allStages: PipelineStageSummary[] = sortedStages.map((stage) => {
    const stageTasks = (tasksByStage.get(stage.id) || []).filter((t) => t.status !== 'Cancelled');
    let done = 0;
    let review = 0;
    let doing = 0;
    let fix = 0;
    let todo = 0;

    for (const t of stageTasks) {
      const st = progressStatusOfGridTask(t);
      if (st === 'done') done++;
      else if (st === 'review') review++;
      else if (st === 'doing') doing++;
      else if (st === 'fix') fix++;
      else todo++;
    }

    // A chapter-scoped stage (e.g. Review) has one task for the whole chapter, not one per page.
    const expectedTasks = isChapterScoped(stage) ? 1 : totalPages;
    if (stageTasks.length < expectedTasks) {
      todo += expectedTasks - stageTasks.length;
    }
    const total = done + review + doing + fix + todo;

    const isDone = total > 0 && done === total;
    let hasAccentBorder = false;
    if (!firstIncompleteFound && !isDone && phase === 'production') {
      hasAccentBorder = true;
      firstIncompleteFound = true;
    }

    return {
      id: stage.id,
      name: stage.name,
      stageOrder: stage.stageOrder,
      done,
      review,
      doing,
      fix,
      todo,
      total,
      hasAccentBorder,
    };
  });

  const stage1 = allStages[0] || null;
  const remainingStages = allStages.slice(1);
  const gateIndex =
    gateStageId === undefined
      ? allStages.length > 0
        ? 0
        : -1
      : allStages.findIndex((s) => s.id === gateStageId);
  const stagesBeforeGate = gateIndex >= 0 ? allStages.slice(0, gateIndex + 1) : allStages;
  const stagesAfterGate = gateIndex >= 0 ? allStages.slice(gateIndex + 1) : [];

  // Layout gate: Editor duyệt bố cục
  let layoutGate: PipelineGateSummary | null = null;
  if (gateIndex >= 0) {
    const gateStage = allStages[gateIndex];
    const nextStage = stagesAfterGate[0];
    const waitingReviewCount = gateStage.review;
    layoutGate = {
      name: 'Editor duyệt bố cục',
      subTitle: nextStage ? `Cổng trước ${nextStage.name}` : 'Cổng duyệt bố cục',
      approvedCount: gateStage.done,
      total: gateStage.total,
      waitingReviewCount,
      hasAccentBorder: waitingReviewCount > 0,
    };
  }

  // Final review: Editor duyệt trang cuối
  let pagesAllStagesDone = 0;
  if (phase === 'postProduction' || phase === 'published') {
    pagesAllStagesDone = totalPages;
  } else if (totalPages > 0 && sortedStages.length > 0) {
    const pages = grid?.pages ?? [];
    // Công đoạn tắt và ô đã huỷ không tính; công đoạn chưa có ô nào ở trang thì trang chưa xong.
    for (const page of pages) {
      const pageTasks = tasks.filter(
        (t) => t.pageId === page.id && enabledStageIds.has(t.pipelineStageId),
      );
      const isPageDone = sortedStages.every((s) => {
        const stageTasks = isChapterScoped(s)
          ? tasks.filter((t) => t.pipelineStageId === s.id)
          : pageTasks.filter((t) => t.pipelineStageId === s.id);
        const active = stageTasks.filter((t) => t.status !== 'Cancelled');
        if (stageTasks.length === 0) return false;
        return active.every((t) => mapGridTaskStatus(t.status) === 'done');
      });
      if (isPageDone) pagesAllStagesDone++;
    }
  }

  const allStagesDone =
    allStages.length > 0 && allStages.every((s) => s.total > 0 && s.done === s.total);
  const finalReview: FinalReviewSummary = {
    name: 'Editor duyệt trang cuối',
    approvedCount: pagesAllStagesDone,
    total: totalPages,
    hasAccentBorder: allStagesDone && phase === 'production',
  };

  // Producer sign-off
  let signOffState: ProducerSignOffSummary['state'] = 'not_ready';
  if (phase === 'published') {
    signOffState = 'handed_off';
  } else if (phase === 'postProduction') {
    signOffState = locked ? 'signed_off' : 'pending_signoff';
  } else {
    signOffState = 'not_ready';
  }

  const producerSignOff: ProducerSignOffSummary = {
    name: 'Producer chốt',
    state: signOffState,
    hasAccentBorder: phase === 'postProduction',
  };

  return {
    totalPages,
    stage1,
    layoutGate,
    remainingStages,
    stagesBeforeGate,
    stagesAfterGate,
    finalReview,
    producerSignOff,
    allStages,
  };
}
