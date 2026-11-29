import type { ChapterDto, ChapterStatus, ChapterReadinessDto } from '@/services/chapter.service';
import type { ChapterProgressDto } from '@/services/series.service';
import type {
  ChapterReviewStatsDto,
  TaskGridDto,
  TaskGridStageDto,
  StageTaskDto,
} from '@/types/pipeline';
import type { PipelineStageDto } from '@/services/pipeline.service';
import type { TaskStatus } from '@/shared/ui/dashboard/statusTokens';
import {
  chapterStatusToPhase,
  isReadyForSignOff,
  type ChapterProductionPhase,
} from '@/shared/lib/productionPhase';
import type { ProductionTab } from '@/app/routePaths';

export interface ProducerChapterInfo {
  chapter: ChapterDto;
  progress?: ChapterProgressDto;
  reviewStats?: ChapterReviewStatsDto;
  phase: ChapterProductionPhase;
  locked: boolean;
  prog: [number, number, number];
  pageCount: number;
  targetReleaseDate?: string | null;
}

/**
 * Tính toán tiến độ 3 giai đoạn [Tiền SX, Sản xuất, Hậu kỳ] theo quy tắc P01 §3 / P11 §3.11.1:
 * - Tiền SX: 20 (kịch bản nháp) / 60 (đã nộp, chờ duyệt) / 80 (Editor đã duyệt), đoạn 2-3 = 0.
 * - Sản xuất: đoạn 1 = 100, đoạn 2 = % sản xuất (percentComplete), đoạn 3 = 0.
 * - Hậu kỳ: 100/100/50 khi chưa chốt, 100/100/100 khi đã chốt.
 * - Đã phát hành: 100/100/100.
 */
export function calculatePhaseProgress(
  phase: ChapterProductionPhase,
  chapter: ChapterDto,
  progress?: ChapterProgressDto,
  locked = false,
): [number, number, number] {
  if (phase === 'published') {
    return [100, 100, 100];
  }

  if (phase === 'postProduction') {
    return locked ? [100, 100, 100] : [100, 100, 50];
  }

  if (phase === 'production') {
    const rawPercent = progress?.percentComplete ?? 0;
    const clampedPercent = Math.max(0, Math.min(100, Math.round(rawPercent)));
    return [100, clampedPercent, 0];
  }

  // PreProduction: 20/60/80 theo trạng thái kịch bản
  const isApproved =
    chapter.scriptStatus === 'Frozen' ||
    chapter.isScriptFrozen === true ||
    chapter.status === 'InProduction' ||
    chapter.status === 'ChapterApproved' ||
    chapter.status === 'HandedOffAndPublished';

  const isSubmitted =
    chapter.scriptStatus === 'InReview' ||
    Boolean(chapter.scriptSubmittedAt) ||
    Boolean(chapter.lastSubmittedVersionId);

  const prePercent = isApproved ? 80 : isSubmitted ? 60 : 20;
  return [prePercent, 0, 0];
}

/**
 * Gộp chapter DTO + progress + reviewStats thành ProducerChapterInfo { phase, locked, prog }
 */
export function computeProducerChapterInfo(
  chapter: ChapterDto,
  progress?: ChapterProgressDto,
  reviewStats?: ChapterReviewStatsDto,
): ProducerChapterInfo {
  let phase: ChapterProductionPhase = chapterStatusToPhase(chapter.status);

  // Kiểm tra Gate 3 (Sign-off) nếu đang InProduction nhưng đã đủ điều kiện chốt
  if (chapter.status === 'InProduction' && reviewStats && isReadyForSignOff(reviewStats)) {
    phase = 'postProduction';
  }
  // Hand-off keeps status ChapterApproved and only sets isHandedOff (D1).
  if (chapter.isHandedOff) {
    phase = 'published';
  }

  // “Đã chốt” = ChapterApproved
  const locked = chapter.status === 'ChapterApproved' || chapter.status === 'HandedOffAndPublished';

  const prog = calculatePhaseProgress(phase, chapter, progress, locked);
  const pageCount = chapter.pagesCount || progress?.pageCount || 0;
  const targetReleaseDate = chapter.targetReleaseDate || progress?.targetReleaseDate || null;

  return {
    chapter,
    progress,
    reviewStats,
    phase,
    locked,
    prog,
    pageCount,
    targetReleaseDate,
  };
}

export function computeProducerChaptersList(
  chapters: ChapterDto[],
  progressList?: ChapterProgressDto[],
  reviewStatsList?: ChapterReviewStatsDto[],
): ProducerChapterInfo[] {
  const progressMap = new Map((progressList || []).map((p) => [p.chapterId, p]));
  const reviewStatsMap = new Map((reviewStatsList || []).map((r) => [r.chapterId, r]));

  return chapters.map((c) =>
    computeProducerChapterInfo(c, progressMap.get(c.id), reviewStatsMap.get(c.id)),
  );
}

/**
 * Chương mặc định khi thiếu chapter:
 * 1. Chương Sản xuất đầu tiên
 * 2. Chương chưa phát hành đầu tiên
 * 3. Chương phát hành mới nhất (chương có chapterNumber cao nhất)
 */
export function getDefaultChapter(chapters: ProducerChapterInfo[]): ProducerChapterInfo | null {
  if (chapters.length === 0) return null;

  const inProduction = chapters.find((c) => c.phase === 'production');
  if (inProduction) return inProduction;

  const unpublished = chapters.find((c) => c.phase !== 'published');
  if (unpublished) return unpublished;

  // Published: chọn chương có chapterNumber lớn nhất
  return [...chapters].sort((a, b) => b.chapter.chapterNumber - a.chapter.chapterNumber)[0] || null;
}

/**
 * Tab mặc định theo giai đoạn (§3.11.1):
 * - Tiền SX -> pre
 * - Sản xuất -> pipeline
 * - Hậu kỳ -> postproduction
 * - Đã phát hành -> read
 */
export function getDefaultTabForPhase(phase: ChapterProductionPhase): ProductionTab {
  switch (phase) {
    case 'preProduction':
      return 'pre';
    case 'production':
      return 'pipeline';
    case 'postProduction':
      return 'postproduction';
    case 'published':
      return 'read';
    default:
      return 'pre';
  }
}

export const VALID_PRODUCTION_TABS: ProductionTab[] = [
  'pre',
  'script',
  'pipeline',
  'grid',
  'read',
  'postproduction',
  'languages',
];

export function isValidProductionTab(tab: string | null | undefined): tab is ProductionTab {
  return VALID_PRODUCTION_TABS.includes(tab as ProductionTab);
}

export interface ResolveProductionSelectionParams {
  chapters: ProducerChapterInfo[];
  selectedChapterId?: string | null;
  currentTab?: string | null;
  action?: 'initial' | 'select-card' | 'select-published';
  targetChapterId?: string | null;
}

export interface ResolvedProductionSelection {
  chapter: ProducerChapterInfo | null;
  tab: ProductionTab;
  shouldClearPageAndStage?: boolean;
}

/**
 * Quy tắc chọn chương và tab theo bảng §3.11.1:
 * - Vào từ nơi khác không chỉ tab: mặc định theo giai đoạn
 * - Bấm thẻ chương: giữ tab hiện tại; riêng tab 'pre' và chương mới đã qua Tiền SX -> tab mặc định của chương đó
 * - Chọn trong “Đã phát hành”: giữ tab; nếu đang 'pre' -> 'read'
 * - Đổi chương: bỏ page, stage
 */
export function resolveProductionSelection({
  chapters,
  selectedChapterId,
  currentTab,
  action = 'initial',
  targetChapterId,
}: ResolveProductionSelectionParams): ResolvedProductionSelection {
  if (chapters.length === 0) {
    return {
      chapter: null,
      tab: isValidProductionTab(currentTab) ? currentTab : 'pre',
      shouldClearPageAndStage: false,
    };
  }

  // 1. Xác định chapter đích
  let nextChapter: ProducerChapterInfo | null = null;
  let isChapterChanged = false;

  if (targetChapterId) {
    nextChapter = chapters.find((c) => c.chapter.id === targetChapterId) || null;
    isChapterChanged = Boolean(selectedChapterId && targetChapterId !== selectedChapterId);
  } else if (selectedChapterId) {
    nextChapter = chapters.find((c) => c.chapter.id === selectedChapterId) || null;
  }

  if (!nextChapter) {
    nextChapter = getDefaultChapter(chapters);
    isChapterChanged = Boolean(selectedChapterId && nextChapter?.chapter.id !== selectedChapterId);
  }

  if (!nextChapter) {
    return {
      chapter: null,
      tab: isValidProductionTab(currentTab) ? currentTab : 'pre',
      shouldClearPageAndStage: false,
    };
  }

  // 2. Xác định tab theo hành động và bảng §3.11.1
  const defaultTab = getDefaultTabForPhase(nextChapter.phase);
  let nextTab: ProductionTab = defaultTab;

  if (action === 'select-card') {
    // Bấm thẻ chương: giữ tab hiện tại; riêng tab pre và chương mới đã qua Tiền SX -> tab mặc định của chương đó
    if (currentTab === 'pre' && nextChapter.phase !== 'preProduction') {
      nextTab = defaultTab;
    } else if (isValidProductionTab(currentTab)) {
      nextTab = currentTab;
    } else {
      nextTab = defaultTab;
    }
  } else if (action === 'select-published') {
    // Chọn trong “Đã phát hành”: giữ tab; nếu đang pre -> read
    if (currentTab === 'pre') {
      nextTab = 'read';
    } else if (isValidProductionTab(currentTab)) {
      nextTab = currentTab;
    } else {
      nextTab = 'read';
    }
  } else {
    // initial / từ nơi khác: nếu có currentTab hợp lệ thì tôn trọng URL, nếu không thì lấy mặc định theo giai đoạn
    if (isValidProductionTab(currentTab)) {
      nextTab = currentTab;
    } else {
      nextTab = defaultTab;
    }
  }

  return {
    chapter: nextChapter,
    tab: nextTab,
    shouldClearPageAndStage: isChapterChanged,
  };
}

/**
 * Ánh xạ trạng thái ô lưới (StageTaskStatus) -> TaskStatus (todo, doing, review, fix, done).
 * Được định nghĩa tập trung để prod-03 và prod-04 dùng lại.
 */
export function mapGridTaskStatus(status?: string | null): TaskStatus {
  if (!status) return 'todo';
  switch (status) {
    case 'Approved':
      return 'done';
    case 'Submitted':
    case 'UnderReview':
      return 'review';
    case 'InProgress':
      return 'doing';
    case 'ReworkRequired':
      return 'fix';
    case 'Unassigned':
    case 'Assigned':
    case 'Cancelled':
    default:
      return 'todo';
  }
}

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
    const stageTasks = tasksByStage.get(stage.id) || [];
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

export interface PreProductionEvaluatedCondition {
  id: 'script' | 'bible' | 'assignment';
  name: string;
  mandatory: boolean;
  passed: boolean;
  chipTone: 'ok' | 'warn' | 'todo';
  chipText: string;
}

export interface PreProductionReadinessSummary {
  conditions: PreProductionEvaluatedCondition[];
  allMandatoryPassed: boolean;
  passedCount: number;
  totalMandatoryCount: number;
}

export function evaluateChapterPreProductionConditions(
  chapter: ChapterDto,
  readiness?: ChapterReadinessDto | null,
  t?: (
    key: string,
    paramsOrFallback?: Record<string, string | number> | string,
    fallback?: string,
  ) => string,
): PreProductionReadinessSummary {
  const translate =
    t ||
    ((_k: string, _opts?: Record<string, string | number> | string, def?: string) => def || '');

  // 1. Kịch bản
  const scriptCheck = readiness?.checks?.find(
    (c) => c.group === 'SCRIPT' || c.code.toLowerCase().includes('script'),
  );
  const scriptStatus = readiness?.script?.scriptStatus || chapter.scriptStatus || 'Draft';
  const isScriptApproved =
    scriptCheck?.passed ??
    (Boolean(readiness?.script?.isScriptFrozen) ||
      scriptStatus === 'Approved' ||
      scriptStatus === 'Frozen');
  const isScriptSubmitted =
    scriptStatus === 'InReview' ||
    scriptStatus === 'Submitted' ||
    Boolean(chapter.lastSubmittedVersionId);

  let scriptChipText = translate('production.preTab.scriptDraft', undefined, 'Writer đang viết');
  let scriptChipTone: 'ok' | 'warn' | 'todo' = 'todo';
  if (isScriptApproved) {
    scriptChipText = translate('production.preTab.scriptApproved', undefined, 'Editor đã duyệt');
    scriptChipTone = 'ok';
  } else if (isScriptSubmitted) {
    scriptChipText = translate(
      'production.preTab.scriptSubmitted',
      undefined,
      'Đã nộp · chờ Editor duyệt',
    );
    scriptChipTone = 'warn';
  }

  // 2. Series Bible
  const bibleCheck = readiness?.checks?.find(
    (c) => c.group === 'BIBLE' || c.code.toLowerCase().includes('bible'),
  );
  const isBibleMandatory = bibleCheck ? bibleCheck.mandatory : true;
  const isBiblePassed = bibleCheck
    ? bibleCheck.passed
    : Boolean(
        readiness?.bible &&
        readiness.bible.readyCount >= readiness.bible.requiredTotal &&
        readiness.bible.requiredTotal > 0,
      );

  let bibleChipText = translate('production.preTab.bibleCanonLocked', undefined, 'Canon đã khoá');
  let bibleChipTone: 'ok' | 'warn' | 'todo' = 'ok';
  if (!isBiblePassed) {
    let unconfirmedCount = 0;
    if (readiness?.bible) {
      unconfirmedCount =
        readiness.bible.requiredTotal > 0
          ? readiness.bible.requiredTotal - readiness.bible.readyCount
          : (readiness.bible.pendingApprovalCount || 0) +
            (readiness.bible.missingDefinitionCount || 0) +
            (readiness.bible.missingArtCount || 0) +
            (readiness.bible.reworkCount || 0);
    }
    const count = unconfirmedCount > 0 ? unconfirmedCount : 1;
    bibleChipText = translate(
      'production.preTab.bibleUnconfirmedCount',
      { count },
      `${count} mục chưa xác nhận`,
    );
    bibleChipTone = 'warn';
  }

  // 3. Phân công
  const assignCheck = readiness?.checks?.find(
    (c) =>
      c.group === 'SETUP' ||
      c.code.toLowerCase().includes('assign') ||
      c.code.toLowerCase().includes('stage'),
  );
  const unassignedTasks = readiness?.production?.unassignedTasks ?? 0;
  const totalTasks = readiness?.production?.totalTasks ?? 0;
  const isAssignmentPassed = assignCheck
    ? assignCheck.passed
    : unassignedTasks === 0 && totalTasks > 0;

  let assignChipText = translate('production.preTab.assignNone', undefined, 'Chưa phân công');
  let assignChipTone: 'ok' | 'warn' | 'todo' = 'todo';
  if (isAssignmentPassed) {
    const stageCount = readiness?.production?.stages?.length || 4;
    assignChipText = translate(
      'production.preTab.assignFull',
      { count: stageCount },
      `Đủ ${stageCount} công đoạn`,
    );
    assignChipTone = 'ok';
  } else if (unassignedTasks > 0 || totalTasks > 0) {
    const missingStages = (readiness?.production?.stages || [])
      .filter((s) => s.unassignedTasks > 0)
      .map((s) => s.stageName);
    assignChipText =
      missingStages.length > 0
        ? translate(
            'production.preTab.assignMissing',
            { names: missingStages.join(', ') },
            `Thiếu ${missingStages.join(', ')}`,
          )
        : translate('production.preTab.assignIncomplete', undefined, 'Chưa đủ công đoạn');
    assignChipTone = 'warn';
  }

  const conditions: PreProductionEvaluatedCondition[] = [
    {
      id: 'script',
      name: translate('production.preTab.conditionScript', undefined, 'Kịch bản'),
      mandatory: true,
      passed: isScriptApproved,
      chipTone: scriptChipTone,
      chipText: scriptChipText,
    },
    {
      id: 'bible',
      name: translate('production.preTab.conditionBible', undefined, 'Series Bible'),
      mandatory: isBibleMandatory,
      passed: isBiblePassed,
      chipTone: bibleChipTone,
      chipText: bibleChipText,
    },
    {
      id: 'assignment',
      name: translate('production.preTab.conditionAssignment', undefined, 'Phân công'),
      mandatory: true,
      passed: isAssignmentPassed,
      chipTone: assignChipTone,
      chipText: assignChipText,
    },
  ];

  const mandatoryConditions = conditions.filter((c) => c.mandatory);
  const passedCount = mandatoryConditions.filter((c) => c.passed).length;
  const totalMandatoryCount = mandatoryConditions.length;
  const allMandatoryPassed = passedCount === totalMandatoryCount;

  return {
    conditions,
    allMandatoryPassed,
    passedCount,
    totalMandatoryCount,
  };
}
