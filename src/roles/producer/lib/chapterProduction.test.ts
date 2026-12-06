import { describe, it, expect } from 'vitest';
import type { ChapterDto } from '@/services/chapter.service';
import type { ChapterProgressDto } from '@/services/series.service';
import type { ChapterReviewStatsDto } from '@/types/pipeline';
import {
  calculatePhaseProgress,
  computeProducerChapterInfo,
  computeProducerChaptersList,
  evaluateChapterPreProductionConditions,
  getDefaultChapter,
  getDefaultTabForPhase,
  resolveProductionSelection,
  isValidProductionTab,
  mapGridTaskStatus,
  type ProducerChapterInfo,
} from './chapterProduction';
import { buildPipelineSummary } from '@/shared/features/production/pipelineSummary';

describe('chapterProduction lib (§3.11.1 & P01 §3)', () => {
  const makeChapter = (overrides: Partial<ChapterDto> = {}): ChapterDto => ({
    id: 'chap-1',
    seriesId: 'ser-1',
    chapterNumber: 1,
    title: 'Chương 1',
    status: 'PreProduction',
    versionVector: 1,
    createdAt: '2026-11-01T00:00:00Z',
    scenesCount: 1,
    pagesCount: 20,
    ...overrides,
  });

  describe('calculatePhaseProgress (P01 §3 prog rules)', () => {
    it('Tiền SX: 20% khi kịch bản nháp, 60% khi đã nộp, 80% khi Editor duyệt', () => {
      // Nháp
      const draft = makeChapter({ status: 'PreProduction', scriptStatus: 'Draft' });
      expect(calculatePhaseProgress('preProduction', draft)).toEqual([20, 0, 0]);

      // Đã nộp
      const submitted = makeChapter({
        status: 'PreProduction',
        scriptStatus: 'InReview',
        scriptSubmittedAt: '2026-11-02T00:00:00Z',
      });
      expect(calculatePhaseProgress('preProduction', submitted)).toEqual([60, 0, 0]);

      // Editor duyệt
      const approved = makeChapter({
        status: 'PreProduction',
        scriptStatus: 'Frozen',
        isScriptFrozen: true,
      });
      expect(calculatePhaseProgress('preProduction', approved)).toEqual([80, 0, 0]);
    });

    it('Sản xuất: [100, percentComplete, 0]', () => {
      const chapter = makeChapter({ status: 'InProduction' });
      const progress: ChapterProgressDto = {
        chapterId: 'chap-1',
        chapterNumber: 1,
        title: 'Chương 1',
        status: 'InProduction',
        targetReleaseDate: '2026-12-01',
        pageCount: 24,
        panelCount: 96,
        percentComplete: 62.5,
        stages: [],
        assignmentsByStatus: {},
        overdueAssignments: 0,
      };

      expect(calculatePhaseProgress('production', chapter, progress)).toEqual([100, 63, 0]);
    });

    it('Hậu kỳ: 100/100/50 khi chưa chốt, 100/100/100 khi đã chốt', () => {
      const chapter = makeChapter({ status: 'InProduction' });
      expect(calculatePhaseProgress('postProduction', chapter, undefined, false)).toEqual([
        100, 100, 50,
      ]);
      expect(calculatePhaseProgress('postProduction', chapter, undefined, true)).toEqual([
        100, 100, 100,
      ]);
    });

    it('Đã phát hành: 100/100/100', () => {
      const chapter = makeChapter({ status: 'HandedOffAndPublished' });
      expect(calculatePhaseProgress('published', chapter)).toEqual([100, 100, 100]);
    });
  });

  describe('computeProducerChapterInfo', () => {
    it('nhận diện Gate 3 sẵn sàng chốt (isReadyForSignOff) chuyển sang postProduction', () => {
      const chapter = makeChapter({ status: 'InProduction' });
      const reviewStats: ChapterReviewStatsDto = {
        chapterId: 'chap-1',
        chapterNumber: 1,
        title: 'Chương 1',
        status: 'InProduction',
        scriptStatus: 'Frozen',
        tasksTotal: 10,
        tasksApproved: 10,
        openChangeRequests: 0,
        resolvedChangeRequests: 0,
        verifiedChangeRequests: 0,
        overdueChangeRequests: 0,
        openFindings: 0,
        blockingFindings: 0,
        waitingReview: 0,
        inReview: 0,
        approved: 10,
        rejected: 0,
        firstPassApproved: 0,
      };

      const info = computeProducerChapterInfo(chapter, undefined, reviewStats);
      expect(info.phase).toBe('postProduction');
      expect(info.locked).toBe(false);
      expect(info.prog).toEqual([100, 100, 50]);
    });

    it('đã chốt (ChapterApproved) có locked = true và prog = 100/100/100', () => {
      const chapter = makeChapter({ status: 'ChapterApproved' });
      const info = computeProducerChapterInfo(chapter);
      expect(info.phase).toBe('postProduction');
      expect(info.locked).toBe(true);
      expect(info.prog).toEqual([100, 100, 100]);
    });
  });

  describe('getDefaultChapter', () => {
    it('ưu tiên: Sản xuất đầu tiên -> chưa phát hành đầu tiên -> phát hành mới nhất', () => {
      const c1 = computeProducerChapterInfo(
        makeChapter({ id: 'c1', chapterNumber: 1, status: 'HandedOffAndPublished' }),
      );
      const c2 = computeProducerChapterInfo(
        makeChapter({ id: 'c2', chapterNumber: 2, status: 'PreProduction' }),
      );
      const c3 = computeProducerChapterInfo(
        makeChapter({ id: 'c3', chapterNumber: 3, status: 'InProduction' }),
      );
      const c4 = computeProducerChapterInfo(
        makeChapter({ id: 'c4', chapterNumber: 4, status: 'InProduction' }),
      );

      // Có Sản xuất: chọn c3
      expect(getDefaultChapter([c1, c2, c3, c4])?.chapter.id).toBe('c3');

      // Không có Sản xuất nhưng có Tiền SX: chọn c2
      expect(getDefaultChapter([c1, c2])?.chapter.id).toBe('c2');

      // Chỉ có phát hành: chọn chương có chapterNumber lớn nhất
      const cPublished1 = computeProducerChapterInfo(
        makeChapter({ id: 'cp1', chapterNumber: 10, status: 'HandedOffAndPublished' }),
      );
      const cPublished2 = computeProducerChapterInfo(
        makeChapter({ id: 'cp2', chapterNumber: 15, status: 'HandedOffAndPublished' }),
      );
      expect(getDefaultChapter([cPublished1, cPublished2])?.chapter.id).toBe('cp2');
    });

    it('trả về null nếu danh sách rỗng', () => {
      expect(getDefaultChapter([])).toBeNull();
    });
  });

  describe('getDefaultTabForPhase', () => {
    it('trả về đúng tab theo 4 giai đoạn', () => {
      expect(getDefaultTabForPhase('preProduction')).toBe('pre');
      expect(getDefaultTabForPhase('production')).toBe('grid');
      expect(getDefaultTabForPhase('postProduction')).toBe('postproduction');
      expect(getDefaultTabForPhase('published')).toBe('read');
    });
  });

  describe('resolveProductionSelection (Bảng quy tắc §3.11.1)', () => {
    const chapPre = computeProducerChapterInfo(
      makeChapter({ id: 'pre1', chapterNumber: 13, status: 'PreProduction' }),
    );
    const chapIn = computeProducerChapterInfo(
      makeChapter({ id: 'in1', chapterNumber: 12, status: 'InProduction' }),
    );
    const chapPost = computeProducerChapterInfo(
      makeChapter({ id: 'post1', chapterNumber: 11, status: 'ChapterApproved' }),
    );
    const chapPub = computeProducerChapterInfo(
      makeChapter({ id: 'pub1', chapterNumber: 10, status: 'HandedOffAndPublished' }),
    );
    const chapters = [chapPre, chapIn, chapPost, chapPub];

    it('vào từ nơi khác không chỉ tab: mặc định theo giai đoạn chương được chọn', () => {
      // Không có tab, không có chapter -> chọn chương mặc định (in1) và tab mặc định (grid)
      const res1 = resolveProductionSelection({ chapters });
      expect(res1.chapter?.chapter.id).toBe('in1');
      expect(res1.tab).toBe('grid');

      // Chỉ có chapter=pre1, không có tab -> tab mặc định của pre1 (pre)
      const res2 = resolveProductionSelection({ chapters, selectedChapterId: 'pre1' });
      expect(res2.chapter?.chapter.id).toBe('pre1');
      expect(res2.tab).toBe('pre');

      // Chỉ có chapter=post1, không có tab -> tab mặc định (postproduction)
      const res3 = resolveProductionSelection({ chapters, selectedChapterId: 'post1' });
      expect(res3.tab).toBe('postproduction');

      // Chỉ có chapter=pub1, không có tab -> tab mặc định (read)
      const res4 = resolveProductionSelection({ chapters, selectedChapterId: 'pub1' });
      expect(res4.tab).toBe('read');
    });

    it('bấm thẻ chương: giữ tab hiện tại trừ khi đang pre và chương mới đã qua Tiền SX', () => {
      // Đang ở tab grid, bấm sang chương Tiền SX -> vẫn giữ tab grid
      const res1 = resolveProductionSelection({
        chapters,
        selectedChapterId: 'in1',
        currentTab: 'grid',
        action: 'select-card',
        targetChapterId: 'pre1',
      });
      expect(res1.chapter?.chapter.id).toBe('pre1');
      expect(res1.tab).toBe('grid');
      expect(res1.shouldClearPageAndStage).toBe(true);

      // Đang ở tab pre, bấm sang chương Sản xuất (đã qua Tiền SX) -> chuyển sang tab mặc định của chương đó (grid)
      const res2 = resolveProductionSelection({
        chapters,
        selectedChapterId: 'pre1',
        currentTab: 'pre',
        action: 'select-card',
        targetChapterId: 'in1',
      });
      expect(res2.chapter?.chapter.id).toBe('in1');
      expect(res2.tab).toBe('grid');

      // Đang ở tab pre, bấm sang chương Hậu kỳ -> chuyển sang postproduction
      const res3 = resolveProductionSelection({
        chapters,
        selectedChapterId: 'pre1',
        currentTab: 'pre',
        action: 'select-card',
        targetChapterId: 'post1',
      });
      expect(res3.tab).toBe('postproduction');

      // Đang ở tab pre, bấm sang một chương Tiền SX khác -> giữ nguyên tab pre
      const chapPre2 = computeProducerChapterInfo(
        makeChapter({ id: 'pre2', chapterNumber: 14, status: 'PreProduction' }),
      );
      const res4 = resolveProductionSelection({
        chapters: [chapPre, chapPre2, chapIn],
        selectedChapterId: 'pre1',
        currentTab: 'pre',
        action: 'select-card',
        targetChapterId: 'pre2',
      });
      expect(res4.tab).toBe('pre');
    });

    it('link cũ tab languages mở tab Bản dịch (translations)', () => {
      const res = resolveProductionSelection({
        chapters,
        selectedChapterId: 'in1',
        currentTab: 'languages',
        action: 'initial',
      });
      expect(res.tab).toBe('translations');
      expect(isValidProductionTab('translations')).toBe(true);
      expect(isValidProductionTab('languages')).toBe(false);
    });

    it('chọn trong “Đã phát hành”: giữ tab; nếu đang pre -> read', () => {
      // Link cũ tab pipeline, chọn chương đã phát hành -> đổi sang tab grid
      const res1 = resolveProductionSelection({
        chapters,
        selectedChapterId: 'in1',
        currentTab: 'pipeline',
        action: 'select-published',
        targetChapterId: 'pub1',
      });
      expect(res1.chapter?.chapter.id).toBe('pub1');
      expect(res1.tab).toBe('grid');

      // Đang ở tab pre, chọn chương đã phát hành -> chuyển sang tab read
      const res2 = resolveProductionSelection({
        chapters,
        selectedChapterId: 'pre1',
        currentTab: 'pre',
        action: 'select-published',
        targetChapterId: 'pub1',
      });
      expect(res2.chapter?.chapter.id).toBe('pub1');
      expect(res2.tab).toBe('read');
    });
  });

  describe('mapGridTaskStatus (P13 / prod-03 & prod-04)', () => {
    it('ánh xạ đúng các trạng thái StageTaskStatus sang TaskStatus', () => {
      expect(mapGridTaskStatus('Approved')).toBe('done');
      expect(mapGridTaskStatus('Submitted')).toBe('review');
      expect(mapGridTaskStatus('UnderReview')).toBe('review');
      expect(mapGridTaskStatus('InProgress')).toBe('doing');
      expect(mapGridTaskStatus('ReworkRequired')).toBe('fix');
      expect(mapGridTaskStatus('Unassigned')).toBe('todo');
      expect(mapGridTaskStatus('Assigned')).toBe('todo');
      expect(mapGridTaskStatus('Cancelled')).toBe('todo');
      expect(mapGridTaskStatus(null)).toBe('todo');
      expect(mapGridTaskStatus(undefined)).toBe('todo');
    });
  });

  describe('buildPipelineSummary (P13)', () => {
    const mockStages: any = [
      { id: 'stg-1', name: 'Phác thảo', stageOrder: 1 },
      { id: 'stg-2', name: 'Đi nét', stageOrder: 2 },
      { id: 'stg-3', name: 'Tô màu', stageOrder: 3 },
      { id: 'stg-4', name: 'Chữ', stageOrder: 4 },
    ];

    const mockPages = [
      { id: 'p-1', pageNumber: 1 },
      { id: 'p-2', pageNumber: 2 },
      { id: 'p-3', pageNumber: 3 },
    ];

    it('đếm đúng các trạng thái done, review, doing, fix, todo theo công đoạn', () => {
      const grid = {
        chapterId: 'chap-1',
        stages: mockStages,
        pages: mockPages,
        lots: [],
        tasks: [
          // stg-1: 1 done, 1 review, 1 doing
          {
            id: 't1',
            pipelineStageId: 'stg-1',
            pageId: 'p-1',
            status: 'Approved' as const,
            rowVersion: 1,
            isInputOutdated: false,
            isStartable: true,
          },
          {
            id: 't2',
            pipelineStageId: 'stg-1',
            pageId: 'p-2',
            status: 'Submitted' as const,
            rowVersion: 1,
            isInputOutdated: false,
            isStartable: true,
          },
          {
            id: 't3',
            pipelineStageId: 'stg-1',
            pageId: 'p-3',
            status: 'InProgress' as const,
            rowVersion: 1,
            isInputOutdated: false,
            isStartable: true,
          },
          // stg-2: 1 fix, 1 unassigned, 1 thiếu task
          {
            id: 't4',
            pipelineStageId: 'stg-2',
            pageId: 'p-1',
            status: 'ReworkRequired' as const,
            rowVersion: 1,
            isInputOutdated: false,
            isStartable: true,
          },
          {
            id: 't5',
            pipelineStageId: 'stg-2',
            pageId: 'p-2',
            status: 'Unassigned' as const,
            rowVersion: 1,
            isInputOutdated: false,
            isStartable: true,
          },
        ],
      };

      const summary = buildPipelineSummary(grid, mockStages, 'production', false);
      expect(summary.totalPages).toBe(3);

      const stg1 = summary.stage1;
      expect(stg1).toBeDefined();
      expect(stg1?.done).toBe(1);
      expect(stg1?.review).toBe(1);
      expect(stg1?.doing).toBe(1);
      expect(stg1?.fix).toBe(0);
      expect(stg1?.todo).toBe(0);

      const stg2 = summary.remainingStages[0];
      expect(stg2).toBeDefined();
      expect(stg2.fix).toBe(1);
      expect(stg2.todo).toBe(2); // 1 unassigned + 1 missing
    });

    it('cổng bố cục: tính approvedCount, waitingReviewCount và viền accent khi k > 0', () => {
      const grid = {
        chapterId: 'chap-1',
        stages: mockStages,
        pages: mockPages,
        lots: [],
        tasks: [
          {
            id: 't1',
            pipelineStageId: 'stg-1',
            pageId: 'p-1',
            status: 'Approved' as const,
            rowVersion: 1,
            isInputOutdated: false,
            isStartable: true,
          },
          {
            id: 't2',
            pipelineStageId: 'stg-1',
            pageId: 'p-2',
            status: 'UnderReview' as const,
            rowVersion: 1,
            isInputOutdated: false,
            isStartable: true,
          },
          {
            id: 't3',
            pipelineStageId: 'stg-1',
            pageId: 'p-3',
            status: 'InProgress' as const,
            rowVersion: 1,
            isInputOutdated: false,
            isStartable: true,
          },
        ],
      };

      const summary = buildPipelineSummary(grid, mockStages, 'production', false);
      const gate = summary.layoutGate;

      expect(gate).toBeDefined();
      expect(gate?.name).toBe('Editor duyệt bố cục');
      expect(gate?.subTitle).toBe('Cổng trước Đi nét');
      expect(gate?.approvedCount).toBe(1);
      expect(gate?.waitingReviewCount).toBe(1);
      expect(gate?.hasAccentBorder).toBe(true);
    });

    it('viền accent đúng thẻ: công đoạn đầu tiên chưa xong hết', () => {
      // Stage 1 xong hết, Stage 2 chưa xong -> Stage 2 có viền accent
      const grid = {
        chapterId: 'chap-1',
        stages: mockStages,
        pages: mockPages,
        lots: [],
        tasks: [
          {
            id: 't1',
            pipelineStageId: 'stg-1',
            pageId: 'p-1',
            status: 'Approved' as const,
            rowVersion: 1,
            isInputOutdated: false,
            isStartable: true,
          },
          {
            id: 't2',
            pipelineStageId: 'stg-1',
            pageId: 'p-2',
            status: 'Approved' as const,
            rowVersion: 1,
            isInputOutdated: false,
            isStartable: true,
          },
          {
            id: 't3',
            pipelineStageId: 'stg-1',
            pageId: 'p-3',
            status: 'Approved' as const,
            rowVersion: 1,
            isInputOutdated: false,
            isStartable: true,
          },
          {
            id: 't4',
            pipelineStageId: 'stg-2',
            pageId: 'p-1',
            status: 'InProgress' as const,
            rowVersion: 1,
            isInputOutdated: false,
            isStartable: true,
          },
        ],
      };

      const summary = buildPipelineSummary(grid, mockStages, 'production', false);
      expect(summary.stage1?.hasAccentBorder).toBe(false);
      expect(summary.remainingStages[0].hasAccentBorder).toBe(true);
      expect(summary.remainingStages[1].hasAccentBorder).toBe(false);
    });

    it('viền accent Editor duyệt trang cuối: khi mọi công đoạn xong và chương ở Sản xuất', () => {
      const allApprovedTasks = mockStages.flatMap((s) =>
        mockPages.map((p, idx) => ({
          id: `t-${s.id}-${p.id}`,
          pipelineStageId: s.id,
          pageId: p.id,
          status: 'Approved' as const,
          rowVersion: 1,
          isInputOutdated: false,
          isStartable: true,
        })),
      );

      const grid = {
        chapterId: 'chap-1',
        stages: mockStages,
        pages: mockPages,
        lots: [],
        tasks: allApprovedTasks,
      };

      const summary = buildPipelineSummary(grid, mockStages, 'production', false);
      expect(summary.finalReview.approvedCount).toBe(3);
      expect(summary.finalReview.hasAccentBorder).toBe(true);
      expect(summary.producerSignOff.hasAccentBorder).toBe(false);
    });

    it('Hậu kỳ: Producer chốt có viền accent, nút Chốt chương (chưa chốt) và Bàn giao (đã chốt)', () => {
      const grid = {
        chapterId: 'chap-1',
        stages: mockStages,
        pages: mockPages,
        lots: [],
        tasks: [],
      };

      // Chưa chốt
      const unconfirmed = buildPipelineSummary(grid, mockStages, 'postProduction', false);
      expect(unconfirmed.producerSignOff.state).toBe('pending_signoff');
      expect(unconfirmed.producerSignOff.hasAccentBorder).toBe(true);
      expect(unconfirmed.finalReview.approvedCount).toBe(3);

      // Đã chốt
      const confirmed = buildPipelineSummary(grid, mockStages, 'postProduction', true);
      expect(confirmed.producerSignOff.state).toBe('signed_off');
      expect(confirmed.producerSignOff.hasAccentBorder).toBe(true);
    });

    it('công đoạn cấp chương (Review) có 1 việc, không đếm theo số trang', () => {
      const stages: any = [
        { id: 'stg-1', name: 'Phác thảo', stageOrder: 1, granularity: 'Page' },
        { id: 'stg-rv', name: 'Review', stageOrder: 2, granularity: 'Chapter' },
      ];
      const task = (id: string, stageId: string, pageId: string | null, status: string) => ({
        id,
        pipelineStageId: stageId,
        pageId,
        status: status as any,
        rowVersion: 1,
        isInputOutdated: false,
        isStartable: true,
      });
      const pageTasks = mockPages.map((p) => task(`t-${p.id}`, 'stg-1', p.id, 'Approved'));
      const grid = { chapterId: 'chap-1', stages, pages: mockPages, lots: [], tasks: pageTasks };

      const missing = buildPipelineSummary(
        grid,
        stages,
        'production',
        false,
        null,
      ).allStages.find((s) => s.id === 'stg-rv');
      expect(missing).toMatchObject({ todo: 1, total: 1 });

      const inProgress = buildPipelineSummary(
        { ...grid, tasks: [...pageTasks, task('t-rv', 'stg-rv', null, 'InProgress')] },
        stages,
        'production',
        false,
        null,
      );
      const review = inProgress.allStages.find((s) => s.id === 'stg-rv');
      expect(review).toMatchObject({ doing: 1, todo: 0, total: 1 });
      expect(inProgress.finalReview.approvedCount).toBe(0);

      const approved = buildPipelineSummary(
        { ...grid, tasks: [...pageTasks, task('t-rv', 'stg-rv', null, 'Approved')] },
        stages,
        'production',
        false,
        null,
      );
      expect(approved.allStages.find((s) => s.id === 'stg-rv')).toMatchObject({
        done: 1,
        total: 1,
      });
      expect(approved.finalReview.approvedCount).toBe(3);
    });

    it('Đã phát hành: Producer chốt ở trạng thái handed_off và không có viền accent', () => {
      const grid = {
        chapterId: 'chap-1',
        stages: mockStages,
        pages: mockPages,
        lots: [],
        tasks: [],
      };

      const summary = buildPipelineSummary(grid, mockStages, 'published', true);
      expect(summary.producerSignOff.state).toBe('handed_off');
      expect(summary.producerSignOff.hasAccentBorder).toBe(false);
    });
  });

  describe('ASG-07/09: mục Phân công trước Gate 1', () => {
    const readiness = (setupPassed: boolean) =>
      ({
        checks: [
          { code: 'CHAPTER_PAGES_READY', group: 'SETUP', passed: true },
          { code: 'PIPELINE_STAGE_READY', group: 'SETUP', passed: setupPassed },
        ],
        production: { totalTasks: 0, unassignedTasks: 0, stages: [] },
      }) as never;
    const assignmentOf = (setupPassed: boolean) =>
      evaluateChapterPreProductionConditions(makeChapter(), readiness(setupPassed)).conditions.find(
        (c) => c.id === 'assignment',
      )!;

    it('đạt khi trang và công đoạn sẵn sàng, dù chưa có việc nào', () => {
      expect(assignmentOf(true)).toMatchObject({ passed: true, chipTone: 'ok' });
    });

    it('không đạt khi thiếu công đoạn Artist', () => {
      expect(assignmentOf(false)).toMatchObject({ passed: false, chipTone: 'warn' });
    });
  });
});
