import { describe, expect, it } from 'vitest';
import type { BibleEntryDto } from '@/services/bible.service';
import type { ChapterDto, ScriptVersionRow } from '@/services/chapter.service';
import type { PipelineStageDto } from '@/services/pipeline.service';
import type { StageTaskDto, TaskGridDto, TaskGridReviewItemDto } from '@/types';
import {
  buildStageChapterCards,
  buildUnifiedChapterCards,
  classifyChapterDeskPhase,
  classifyScrollPageState,
  filterBibleEntriesForPage,
  groupScriptRowsByPage,
  pickDefaultChapterGateStage,
  pickDefaultDeskPhase,
  resolveApprovalGateStages,
} from './scrollReviewUtils';

const stage = (
  over: Partial<PipelineStageDto> & { id: string; name: string; stageOrder: number },
): PipelineStageDto => ({
  slug: over.name.toLowerCase(),
  allowedRole: 'Artist',
  isApprovalGate: false,
  isInitial: false,
  isTerminal: false,
  isEnabled: true,
  ...over,
});

const task = (
  over: Partial<StageTaskDto> & {
    id: string;
    pipelineStageId: string;
    status: StageTaskDto['status'];
  },
): StageTaskDto => ({
  pageId: 'p1',
  lotId: 'lot-1',
  assigneeUserId: 'artist-1',
  isInputOutdated: false,
  isStartable: true,
  rowVersion: 1,
  ...over,
});

describe('scrollReviewUtils (TASK-387)', () => {
  it('resolves default 2026-11-29 pipeline strictly to Pencil and Letter approval gates', () => {
    const pipeline: PipelineStageDto[] = [
      stage({
        id: 'stg-pencil',
        name: 'Pencil',
        slug: 'pencil',
        stageOrder: 1,
        isApprovalGate: true,
        isInitial: true,
      }),
      stage({ id: 'stg-ink', name: 'Ink', slug: 'ink', stageOrder: 2, isApprovalGate: false }),
      stage({
        id: 'stg-color',
        name: 'Color',
        slug: 'color',
        stageOrder: 3,
        isApprovalGate: false,
        isEnabled: false,
      }),
      stage({
        id: 'stg-letter',
        name: 'Letter',
        slug: 'letter',
        stageOrder: 4,
        allowedRole: 'Letterer',
        track: 'B',
        isApprovalGate: true,
      }),
      stage({
        id: 'stg-review',
        name: 'Review',
        slug: 'review',
        stageOrder: 5,
        isApprovalGate: true,
        isEnabled: false,
      }),
      stage({
        id: 'stg-approved',
        name: 'Approved',
        slug: 'approved',
        stageOrder: 6,
        isApprovalGate: false,
        isTerminal: true,
      }),
    ];

    const gates = resolveApprovalGateStages(pipeline);
    expect(gates.map((g) => g.id)).toEqual(['stg-pencil', 'stg-letter']);
  });

  it('derives tabs dynamically for custom pipelines without hardcoding stage names', () => {
    const pipeline: PipelineStageDto[] = [
      stage({ id: 's1', name: 'Layout', slug: 'layout', stageOrder: 1, isApprovalGate: true }),
      stage({ id: 's2', name: 'Lineart', slug: 'lineart', stageOrder: 2, isApprovalGate: false }),
      stage({ id: 's3', name: 'Coloring', slug: 'coloring', stageOrder: 3, isApprovalGate: true }),
      stage({
        id: 's4',
        name: 'Typeset',
        slug: 'typeset',
        stageOrder: 4,
        allowedRole: 'Letterer',
        track: 'B',
        isApprovalGate: true,
      }),
    ];

    const gates = resolveApprovalGateStages(pipeline);
    expect(gates.map((g) => g.name)).toEqual(['Layout', 'Coloring', 'Typeset']);
  });

  it('classifies page visual states accurately', () => {
    expect(
      classifyScrollPageState(task({ id: 't1', pipelineStageId: 's1', status: 'Submitted' })),
    ).toBe('pending');
    expect(
      classifyScrollPageState(task({ id: 't2', pipelineStageId: 's1', status: 'UnderReview' })),
    ).toBe('pending');
    expect(
      classifyScrollPageState(task({ id: 't3', pipelineStageId: 's1', status: 'Approved' })),
    ).toBe('approved');
    expect(
      classifyScrollPageState(task({ id: 't4', pipelineStageId: 's1', status: 'ReworkRequired' })),
    ).toBe('rework');
    expect(
      classifyScrollPageState(task({ id: 't5', pipelineStageId: 's1', status: 'InProgress' })),
    ).toBe('not_submitted');
    expect(
      classifyScrollPageState(task({ id: 't6', pipelineStageId: 's1', status: 'Assigned' })),
    ).toBe('not_submitted');
    expect(
      classifyScrollPageState(task({ id: 't7', pipelineStageId: 's1', status: 'Unassigned' })),
    ).toBe('not_submitted');
    expect(classifyScrollPageState(null)).toBe('not_submitted');
  });

  it('builds chapter summary cards per gate stage with pending, approved/total, rework, and oldest wait', () => {
    const chapters: ChapterDto[] = [
      {
        id: 'ch-1',
        seriesId: 'ser-1',
        chapterNumber: 1,
        title: 'Mở đầu',
        status: 'InProduction',
        versionVector: 1,
        scenesCount: 1,
        pagesCount: 1,
        createdAt: '2026-11-20T00:00:00Z',
      },
      {
        id: 'ch-3',
        seriesId: 'ser-1',
        chapterNumber: 3,
        title: 'Cao trào',
        status: 'InProduction',
        versionVector: 1,
        scenesCount: 1,
        pagesCount: 5,
        createdAt: '2026-11-25T00:00:00Z',
      },
    ];

    const grids = new Map<string, TaskGridDto>([
      [
        'ch-3',
        {
          chapterId: 'ch-3',
          stages: [],
          pages: [
            { id: 'p1', pageNumber: 1 },
            { id: 'p2', pageNumber: 2 },
            { id: 'p3', pageNumber: 3 },
            { id: 'p4', pageNumber: 4 },
            { id: 'p5', pageNumber: 5 },
          ],
          lots: [],
          tasks: [
            task({
              id: 't1',
              pageId: 'p1',
              pipelineStageId: 'stg-pencil',
              status: 'Approved',
            }),
            task({
              id: 't2',
              pageId: 'p2',
              pipelineStageId: 'stg-pencil',
              status: 'ReworkRequired',
            }),
            task({
              id: 't3',
              pageId: 'p3',
              pipelineStageId: 'stg-pencil',
              status: 'Submitted',
            }),
            task({
              id: 't4',
              pageId: 'p4',
              pipelineStageId: 'stg-pencil',
              status: 'UnderReview',
            }),
            task({
              id: 't5',
              pageId: 'p5',
              pipelineStageId: 'stg-pencil',
              status: 'InProgress',
            }),
          ],
        },
      ],
      [
        'ch-1',
        {
          chapterId: 'ch-1',
          stages: [],
          pages: [{ id: 'c1p1', pageNumber: 1 }],
          lots: [],
          tasks: [
            task({
              id: 'c1t1',
              pageId: 'c1p1',
              pipelineStageId: 'stg-pencil',
              status: 'Approved',
            }),
          ],
        },
      ],
    ]);

    const queue: TaskGridReviewItemDto[] = [
      {
        taskId: 't4',
        seriesId: 'ser-1',
        seriesTitle: 'Demo',
        chapterId: 'ch-3',
        chapterNumber: 3,
        chapterTitle: 'Cao trào',
        pipelineStageId: 'stg-pencil',
        stageName: 'Pencil',
        pageId: 'p4',
        pageNumber: 4,
        status: 'UnderReview',
        submittedAt: '2026-11-28T09:00:00Z',
      },
      {
        taskId: 't3',
        seriesId: 'ser-1',
        seriesTitle: 'Demo',
        chapterId: 'ch-3',
        chapterNumber: 3,
        chapterTitle: 'Cao trào',
        pipelineStageId: 'stg-pencil',
        stageName: 'Pencil',
        pageId: 'p3',
        pageNumber: 3,
        status: 'Submitted',
        submittedAt: '2026-11-27T08:00:00Z',
      },
    ];

    const cards = buildStageChapterCards(chapters, grids, queue, 'stg-pencil');
    // Chương 3 có bài chờ phải lên đầu, trước Chương 1 không có bài chờ
    expect(cards.map((c) => c.chapterId)).toEqual(['ch-3', 'ch-1']);
    expect(cards[0]).toMatchObject({
      chapterId: 'ch-3',
      pendingCount: 2,
      approvedCount: 1,
      reworkCount: 1,
      totalPages: 5,
      oldestSubmittedAt: '2026-11-27T08:00:00Z',
      oldestPageNumber: 3,
    });
    expect(cards[1]).toMatchObject({
      chapterId: 'ch-1',
      pendingCount: 0,
      approvedCount: 1,
      totalPages: 1,
      oldestSubmittedAt: null,
    });
  });

  it('pickDefaultChapterGateStage picks earliest gate with pending items, or final gate when none pending (TASK-390)', () => {
    const gates = [
      { id: 'stg-pencil', name: 'Pencil', slug: 'pencil', stageOrder: 1, isApprovalGate: true },
      { id: 'stg-color', name: 'Color', slug: 'color', stageOrder: 3, isApprovalGate: true },
      { id: 'stg-letter', name: 'Letter', slug: 'letter', stageOrder: 4, isApprovalGate: true },
    ];

    // Cả Pencil và Letter đều có bài chờ → ưu tiên cổng sớm nhất (Pencil)
    expect(
      pickDefaultChapterGateStage(
        gates,
        new Map([
          ['stg-pencil', 1],
          ['stg-color', 0],
          ['stg-letter', 2],
        ]),
      )?.id,
    ).toBe('stg-pencil');

    // Pencil không có bài chờ, Letter có bài chờ → chọn Letter
    expect(
      pickDefaultChapterGateStage(
        gates,
        new Map([
          ['stg-pencil', 0],
          ['stg-color', 0],
          ['stg-letter', 2],
        ]),
      )?.id,
    ).toBe('stg-letter');

    // Không cổng nào có bài chờ → chọn cổng cuối (Letter)
    expect(
      pickDefaultChapterGateStage(
        gates,
        new Map([
          ['stg-pencil', 0],
          ['stg-color', 0],
          ['stg-letter', 0],
        ]),
      )?.id,
    ).toBe('stg-letter');
  });

  it('buildUnifiedChapterCards aggregates per-gate counts, final done pages, and default stage (TASK-390)', () => {
    const gates = [
      { id: 'stg-pencil', name: 'Pencil', slug: 'pencil', stageOrder: 1, isApprovalGate: true },
      { id: 'stg-letter', name: 'Letter', slug: 'letter', stageOrder: 4, isApprovalGate: true },
    ];
    const chapters: ChapterDto[] = [
      {
        id: 'ch-1',
        seriesId: 'ser-1',
        chapterNumber: 1,
        title: 'Đã xong Pencil',
        status: 'InProduction',
        versionVector: 1,
        scenesCount: 1,
        pagesCount: 2,
        createdAt: '2026-11-20T00:00:00Z',
      },
      {
        id: 'ch-2',
        seriesId: 'ser-1',
        chapterNumber: 2,
        title: 'Đã duyệt hết',
        status: 'ChapterApproved',
        versionVector: 1,
        scenesCount: 1,
        pagesCount: 2,
        createdAt: '2026-11-21T00:00:00Z',
      },
    ];
    const grids = new Map<string, TaskGridDto>([
      [
        'ch-1',
        {
          chapterId: 'ch-1',
          stages: [],
          pages: [
            { id: 'c1p1', pageNumber: 1 },
            { id: 'c1p2', pageNumber: 2 },
          ],
          lots: [],
          tasks: [
            task({ id: 't1', pageId: 'c1p1', pipelineStageId: 'stg-pencil', status: 'Approved' }),
            task({ id: 't2', pageId: 'c1p2', pipelineStageId: 'stg-pencil', status: 'Approved' }),
            task({ id: 't3', pageId: 'c1p1', pipelineStageId: 'stg-letter', status: 'Approved' }),
            task({ id: 't4', pageId: 'c1p2', pipelineStageId: 'stg-letter', status: 'Submitted' }),
          ],
        },
      ],
      [
        'ch-2',
        {
          chapterId: 'ch-2',
          stages: [],
          pages: [
            { id: 'c2p1', pageNumber: 1 },
            { id: 'c2p2', pageNumber: 2 },
          ],
          lots: [],
          tasks: [
            task({ id: 't5', pageId: 'c2p1', pipelineStageId: 'stg-pencil', status: 'Approved' }),
            task({ id: 't6', pageId: 'c2p2', pipelineStageId: 'stg-pencil', status: 'Approved' }),
            task({ id: 't7', pageId: 'c2p1', pipelineStageId: 'stg-letter', status: 'Approved' }),
            task({ id: 't8', pageId: 'c2p2', pipelineStageId: 'stg-letter', status: 'Approved' }),
          ],
        },
      ],
    ]);

    const cards = buildUnifiedChapterCards(chapters, grids, [], gates);
    expect(cards.map((c) => c.chapterId)).toEqual(['ch-1', 'ch-2']);
    expect(cards[0]).toMatchObject({
      chapterId: 'ch-1',
      totalPendingCount: 1,
      completedPages: 1,
      totalPages: 2,
      defaultStageId: 'stg-letter',
    });
    expect(cards[0].gateSummaries.map((g) => `${g.stageName}:${g.pendingCount}`)).toEqual([
      'Pencil:0',
      'Letter:1',
    ]);
    // Chương 2 không còn bài chờ → mở cổng cuối (Letter)
    expect(cards[1]).toMatchObject({
      chapterId: 'ch-2',
      totalPendingCount: 0,
      completedPages: 2,
      totalPages: 2,
      defaultStageId: 'stg-letter',
    });
  });

  it('classifies chapters into preprod, production, and acceptance phases per readiness (TASK-394)', () => {
    expect(
      classifyChapterDeskPhase({
        chapterStatus: 'PreProduction',
        completedPages: 0,
        totalPages: 0,
      }),
    ).toEqual({ phase: 'preprod', acceptanceStatus: null });

    expect(
      classifyChapterDeskPhase({
        chapterStatus: 'InProduction',
        completedPages: 2,
        totalPages: 5,
      }),
    ).toEqual({ phase: 'production', acceptanceStatus: null });

    expect(
      classifyChapterDeskPhase({
        chapterStatus: 'InProduction',
        completedPages: 5,
        totalPages: 5,
      }),
    ).toEqual({ phase: 'acceptance', acceptanceStatus: 'waiting_producer' });

    expect(
      classifyChapterDeskPhase({
        chapterStatus: 'ChapterApproved',
        completedPages: 5,
        totalPages: 5,
      }),
    ).toEqual({ phase: 'acceptance', acceptanceStatus: 'approved_waiting_handoff' });

    expect(
      classifyChapterDeskPhase({
        chapterStatus: 'HandedOffAndPublished',
        completedPages: 5,
        totalPages: 5,
      }),
    ).toEqual({ phase: 'acceptance', acceptanceStatus: 'handed_off' });

    // Tab mặc định: Tiền kỳ nếu có việc chờ, không có thì Sản xuất
    expect(pickDefaultDeskPhase({ preprodWaitingCount: 1, productionWaitingCount: 3 })).toBe(
      'preprod',
    );
    expect(pickDefaultDeskPhase({ preprodWaitingCount: 0, productionWaitingCount: 2 })).toBe(
      'production',
    );
    expect(pickDefaultDeskPhase({ preprodWaitingCount: 0, productionWaitingCount: 0 })).toBe(
      'production',
    );
  });

  it('groups production script rows by page/panel and filters Series Bible entries per active page (TASK-394)', () => {
    const scriptRows: ScriptVersionRow[] = [
      { key: 'page:1', type: 'page', page: 1, panel: 0, text: '', entityId: 'p1' },
      {
        key: 'panel:1.1',
        type: 'panel',
        page: 1,
        panel: 1,
        text: 'Toàn cảnh phố đêm',
        entityId: 'pnl-1',
        castRevisions: [{ entryId: 'loc-city', revisionId: 'rev-loc' }],
      },
      {
        key: 'line:1',
        type: 'Dialogue',
        page: 1,
        panel: 1,
        label: 'Kai',
        text: 'Tiến lên!',
        refs: [{ entryId: 'char-kai', surfaceText: 'Kai' }],
      },
      { key: 'page:2', type: 'page', page: 2, panel: 0, text: '', entityId: 'p2' },
      { key: 'panel:2.1', type: 'panel', page: 2, panel: 1, text: 'Cận cảnh thanh kiếm' },
      {
        key: 'line:2',
        type: 'Action',
        page: 2,
        panel: 1,
        text: 'Lina rút kiếm.',
        refs: [
          { entryId: 'prop-sword', surfaceText: 'kiếm' },
          { entryId: 'term-magic', surfaceText: 'Ma pháp' },
        ],
      },
    ];

    const tree = groupScriptRowsByPage(scriptRows);
    expect(tree).toHaveLength(2);
    expect(tree[0].panels[0]).toMatchObject({
      pageNumber: 1,
      panelNumber: 1,
      panelId: 'pnl-1',
      direction: 'Toàn cảnh phố đêm',
    });
    expect(tree[0].panels[0].lines).toHaveLength(1);

    const bibleEntries: BibleEntryDto[] = [
      {
        id: 'char-kai',
        seriesBibleId: 'b1',
        category: 'Character',
        code: 'CHR-01',
        name: 'Kai',
        description: 'Nhân vật chính',
        detailsJson: '{}',
        createdAt: '2026-11-20T00:00:00Z',
      },
      {
        id: 'loc-city',
        seriesBibleId: 'b1',
        category: 'Location',
        code: 'LOC-01',
        name: 'Phố đêm',
        description: 'Khu chợ',
        detailsJson: '{}',
        createdAt: '2026-11-20T00:00:00Z',
      },
      {
        id: 'prop-sword',
        seriesBibleId: 'b1',
        category: 'Prop',
        code: 'PRP-01',
        name: 'Thanh kiếm cổ',
        description: 'Đạo cụ',
        detailsJson: '{}',
        createdAt: '2026-11-20T00:00:00Z',
      },
      {
        id: 'term-magic',
        seriesBibleId: 'b1',
        category: 'Terminology',
        code: 'TRM-01',
        name: 'Ma pháp',
        description: 'Thuật ngữ (không thuộc nhân vật/bối cảnh/đạo cụ)',
        detailsJson: '{}',
        createdAt: '2026-11-20T00:00:00Z',
      },
    ];

    expect(filterBibleEntriesForPage(bibleEntries, scriptRows, 1).map((e) => e.id)).toEqual([
      'char-kai',
      'loc-city',
    ]);
    expect(filterBibleEntriesForPage(bibleEntries, scriptRows, 2).map((e) => e.id)).toEqual([
      'prop-sword',
    ]);
  });

  it('includes non-gate stages (e.g. Ink) when they have Submitted/UnderReview tasks held for AI review (BR-06, TASK-425.10)', () => {
    const pipeline: PipelineStageDto[] = [
      stage({ id: 'stg-pencil', name: 'Pencil', stageOrder: 1, isApprovalGate: true }),
      stage({
        id: 'stg-ink',
        name: 'Ink',
        stageOrder: 2,
        isApprovalGate: false,
        aiImageTool: 'LineArt',
      }),
      stage({ id: 'stg-letter', name: 'Letter', stageOrder: 3, isApprovalGate: true }),
    ];
    const grid: TaskGridDto = {
      chapterId: 'ch-1',
      stages: [],
      pages: [{ id: 'p1', pageNumber: 1 }],
      lots: [],
      tasks: [task({ id: 'tk-ink', pipelineStageId: 'stg-ink', status: 'Submitted' })],
    };

    const gates = resolveApprovalGateStages(pipeline, [grid]);
    expect(gates.map((g) => g.id)).toEqual(['stg-pencil', 'stg-ink', 'stg-letter']);
    expect(gates.find((g) => g.id === 'stg-ink')?.heldForAiReview).toBe(true);
    expect(gates.find((g) => g.id === 'stg-pencil')?.heldForAiReview).toBe(false);
  });
});
