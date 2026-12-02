import type { TaskGridDto, TaskGridStageDto, StageTaskDto } from '@/types/pipeline';
import type { PipelineStageDto } from '@/services/pipeline.service';
import type { ChapterProductionPhase } from '@/shared/lib/productionPhase';
import { mapGridTaskStatus } from '@/shared/lib/taskGridSelection';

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
  finalReview: FinalReviewSummary;
  producerSignOff: ProducerSignOffSummary;
  allStages: PipelineStageSummary[];
}

/**
 * Hàm thuần tính toán số liệu và trạng thái các thẻ trong tab Pipeline (P13).
 */
export function buildPipelineSummary(
  grid: Partial<TaskGridDto> | null | undefined,
  stages: (PipelineStageDto | TaskGridStageDto)[],
  phase: ChapterProductionPhase,
  locked = false,
): PipelineSummary {
  const sortedStages = [...(stages || [])].sort((a, b) => a.stageOrder - b.stageOrder);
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
      const st = mapGridTaskStatus(t.status);
      if (st === 'done') done++;
      else if (st === 'review') review++;
      else if (st === 'doing') doing++;
      else if (st === 'fix') fix++;
      else todo++;
    }

    // If tasks are missing for some pages, count them as todo
    const total = totalPages > 0 ? totalPages : done + review + doing + fix + todo;
    if (stageTasks.length < totalPages) {
      todo += totalPages - stageTasks.length;
    }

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
  const stage2 = sortedStages[1] || null;
  const remainingStages = allStages.slice(1);

  // Layout gate: Editor duyệt bố cục
  let layoutGate: PipelineGateSummary | null = null;
  if (stage1) {
    const waitingReviewCount = stage1.review;
    layoutGate = {
      name: 'Editor duyệt bố cục',
      subTitle: stage2 ? `Cổng trước ${stage2.name}` : 'Cổng duyệt bố cục',
      approvedCount: stage1.done,
      total: stage1.total,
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
    for (const page of pages) {
      const pageTasks = tasks.filter((t) => t.pageId === page.id);
      const isPageDone = sortedStages.every((s) => {
        const pt = pageTasks.find((t) => t.pipelineStageId === s.id);
        return pt && mapGridTaskStatus(pt.status) === 'done';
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
    finalReview,
    producerSignOff,
    allStages,
  };
}
