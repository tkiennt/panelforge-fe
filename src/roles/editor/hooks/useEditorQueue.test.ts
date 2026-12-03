import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  determineGridItemKind,
  fetchEditorDashboard,
  filterEditorSeries,
  invalidateEditorQueue,
  useEditorQueue,
  buildChangeRequestItems,
  buildTranslationItems,
  EDITOR_DASHBOARD_QUERY_KEY,
} from './useEditorQueue';
import { targetToHref } from '@/roles/editor/utils/targetToHref';
import { describeQueueItem } from './editorQueueText';
import { assignmentService } from '@/services/assignment.service';
import { bibleService } from '@/services/bible.service';
import { chapterService } from '@/services/chapter.service';
import { seriesService, type SeriesDto } from '@/services/series.service';
import { workspaceService } from '@/services/workspace.service';
import { pipelineService, type SeriesPipelineDto } from '@/services/pipeline.service';
import { formatPageRange, formatWaiting } from '@/shared/ui/dashboard/format';
import { translate } from '@/lib/i18n';
import * as pendingAdapter from '@/services/pending/editorDashboard.adapter';

describe('useEditorQueue & fetchEditorDashboard (studio-ui-0b-fix)', () => {
  const currentUserId = 'editor-001';
  const workspaceId = 'ws-test-1';

  const defaultPipeline: SeriesPipelineDto = {
    id: 'pipe-1',
    seriesId: 'series-001',
    name: 'Default Pipeline',
    transitions: [],
    stages: [
      {
        id: 'stg-layout',
        name: 'Phác thảo / Layout',
        slug: 'custom-stage-one',
        allowedRole: 'Artist',
        stageOrder: 1,
        isApprovalGate: true,
        isEnabled: true,
        isInitial: false,
        isTerminal: false,
      },
      {
        id: 'stg-pencil',
        name: 'Chỉnh sửa nét',
        slug: 'custom-stage-two',
        allowedRole: 'Artist',
        stageOrder: 2,
        isApprovalGate: false,
        isEnabled: true,
        isInitial: false,
        isTerminal: false,
      },
      {
        id: 'stg-letter',
        name: 'Hoàn thiện & Thoại',
        slug: 'custom-stage-final',
        allowedRole: 'Letterer',
        stageOrder: 3,
        isApprovalGate: true,
        isEnabled: true,
        isInitial: false,
        isTerminal: false,
      },
    ],
  };

  beforeEach(() => {
    vi.restoreAllMocks();

    vi.spyOn(seriesService, 'getSeriesList').mockResolvedValue([
      {
        id: 'series-001',
        workspaceId,
        title: 'Kiếm Sĩ Gió',
        readingDirection: 'RightToLeft',
        genre: 'Action',
        format: 'Webtoon',
        createdAt: '2026-11-20T00:00:00Z',
        chaptersCount: 4,
        currentUserRole: 'EDITOR',
      },
      {
        id: 'series-002',
        workspaceId,
        title: 'Tiệm Trà Đêm',
        readingDirection: 'LeftToRight',
        genre: 'Drama',
        format: 'Page',
        createdAt: '2026-11-21T00:00:00Z',
        chaptersCount: 2,
        currentUserRole: 'EDITOR',
      },
    ] as unknown as SeriesDto[]);

    vi.spyOn(workspaceService, 'getMembers').mockResolvedValue([
      {
        userId: 'artist-002',
        fullName: 'Minh Anh',
        email: 'minhanh@test.com',
      },
      {
        userId: 'artist-001',
        fullName: 'Thảo My',
        email: 'thaomy@test.com',
      },
      {
        userId: currentUserId,
        fullName: 'Trung Kiên',
        email: 'trungkien@test.com',
      },
    ] as unknown as any[]);

    vi.spyOn(pipelineService, 'getSeriesPipeline').mockResolvedValue(defaultPipeline);
    vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockResolvedValue([]);
    vi.spyOn(bibleService, 'getBibleDesignQueue').mockResolvedValue([]);
    vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValue(null);
    vi.spyOn(chapterService, 'getScriptComments').mockResolvedValue([]);
  });

  const createWrapper = () => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
    return ({ children }: { children: React.ReactNode }) =>
      React.createElement(QueryClientProvider, { client: queryClient }, children);
  };

  describe('Helper formatters (formatPageRange & formatWaiting)', () => {
    it('formats single page and consecutive range with i18n prefix', () => {
      expect(formatPageRange([7])).toBe('Tr.7');
      expect(formatPageRange([13, 14])).toBe('Tr.13–14');
      expect(formatPageRange([1, 2, 3, 5, 7, 8])).toBe('Tr.1–3, 5, 7–8');
      expect(formatPageRange([13, 14], 'en-US')).toBe('P.13–14');
      expect(formatPageRange([])).toBe('');
      expect(formatPageRange(null)).toBe('');
    });

    it('formats waiting time relatively via formatWaiting', () => {
      const now = new Date('2026-11-29T12:00:00Z');
      const wait2h = new Date('2026-11-29T10:00:00Z');
      const wait3d = new Date('2026-11-26T12:00:00Z');
      const wait20m = new Date('2026-11-29T11:40:00Z');

      expect(formatWaiting(wait20m, now, 'vi-VN')).toBe('chờ 20 phút');
      expect(formatWaiting(wait2h, now, 'vi-VN')).toBe('chờ 2 giờ');
      expect(formatWaiting(wait3d, now, 'vi-VN')).toBe('chờ 3 ngày');

      expect(formatWaiting(wait20m, now, 'en-US')).toBe('waiting 20m');
      expect(formatWaiting(wait2h, now, 'en-US')).toBe('waiting 2h');
      expect(formatWaiting(wait3d, now, 'en-US')).toBe('waiting 3d');
    });
  });

  describe('1. Series filtering and role rules', () => {
    it('excludes series where user is not Editor', () => {
      const list: SeriesDto[] = [
        { id: 's-editor', title: 'Series A', currentUserRole: 'EDITOR' } as unknown as SeriesDto,
        { id: 's-writer', title: 'Series B', currentUserRole: 'WRITER' } as unknown as SeriesDto,
        { id: 's-artist', title: 'Series C', currentUserRole: 'ARTIST' } as unknown as SeriesDto,
      ];

      const filtered = filterEditorSeries(list, currentUserId, 'EDITOR');
      expect(filtered).toHaveLength(1);
      expect(filtered[0].id).toBe('s-editor');
    });

    it('does not allow Producer or Admin to auto-become Editor for series', () => {
      const list: SeriesDto[] = [
        { id: 's-1', title: 'Series 1' } as SeriesDto,
        { id: 's-2', title: 'Series 2' } as SeriesDto,
      ];

      const asProducer = filterEditorSeries(list, currentUserId, 'PRODUCER');
      expect(asProducer).toEqual([]);

      const asAdmin = filterEditorSeries(list, currentUserId, 'ADMINISTRATOR');
      expect(asAdmin).toEqual([]);
    });

    it('keeps all workspace series if workspace role is EDITOR and no series-level roles exist', () => {
      const list: SeriesDto[] = [
        { id: 's-1', title: 'Series 1' } as SeriesDto,
        { id: 's-2', title: 'Series 2' } as SeriesDto,
      ];

      const result = filterEditorSeries(list, currentUserId, 'EDITOR');
      expect(result).toHaveLength(2);
    });
  });

  describe('2. Pipeline Gate mapping (derive review gates from pipeline)', () => {
    it('determines Pencil for the first Artist stage, Page for every later stage', () => {
      // defaultPipeline: Stage 1 Artist (gate), Stage 2 Artist, Stage 3 Letterer (gate)
      expect(determineGridItemKind(defaultPipeline, 'stg-layout')).toBe('Pencil');
      expect(determineGridItemKind(defaultPipeline, 'stg-pencil')).toBe('Page');
      expect(determineGridItemKind(defaultPipeline, 'stg-letter')).toBe('Page');
      expect(determineGridItemKind(undefined, 'stg-layout')).toBe('Page');
    });

    it('does not label a later gated art stage as Pencil when the first art stage has no gate', () => {
      // Mặc định: Pencil, Ink không cổng; Color, Letter có cổng → ô Color là duyệt trang, không phải Pencil
      const stage = (id: string, order: number, role: string, gate: boolean) => ({
        id,
        name: `Stage ${order}`,
        slug: `stage-${order}`,
        allowedRole: role,
        stageOrder: order,
        isApprovalGate: gate,
        isEnabled: true,
        isInitial: false,
        isTerminal: false,
      });
      const pipeline = {
        ...defaultPipeline,
        stages: [
          stage('pen', 1, 'Artist', false),
          stage('ink', 2, 'Artist', false),
          stage('col', 3, 'Artist', true),
          stage('let', 4, 'Letterer', true),
        ],
      } as SeriesPipelineDto;
      expect(determineGridItemKind(pipeline, 'pen')).toBe('Pencil');
      expect(determineGridItemKind(pipeline, 'col')).toBe('Page');
      expect(determineGridItemKind(pipeline, 'let')).toBe('Page');
    });

    it('maps TaskGrid review item kind strictly by pipeline stages without relying on slug names', async () => {
      vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockResolvedValue([
        {
          taskId: 'task-gate1',
          seriesId: 'series-001',
          seriesTitle: 'Kiếm Sĩ Gió',
          chapterId: 'ch-1',
          chapterNumber: 1,
          pipelineStageId: 'stg-layout',
          stageName: 'Custom Name A',
          pageNumber: 1,
          status: 'Submitted',
          submittedAt: '2026-11-28T10:00:00Z',
        },
        {
          taskId: 'task-gate2',
          seriesId: 'series-001',
          seriesTitle: 'Kiếm Sĩ Gió',
          chapterId: 'ch-1',
          chapterNumber: 1,
          pipelineStageId: 'stg-letter',
          stageName: 'Custom Name B',
          pageNumber: 2,
          status: 'Submitted',
          submittedAt: '2026-11-28T11:00:00Z',
        },
      ]);

      const res = await fetchEditorDashboard(workspaceId, { currentUserId });

      const layoutItem = res.queue.find((i) => i.kind === 'Pencil');
      const pageItem = res.queue.find((i) => i.kind === 'Page');

      expect(layoutItem).toBeDefined();
      expect(layoutItem?.pipelineStageId).toBe('stg-layout');

      expect(pageItem).toBeDefined();
      expect(pageItem?.pipelineStageId).toBe('stg-letter');
    });
  });

  describe('3. Error surfacing per source (no silent swallowing)', () => {
    it('surfaces source errors in result while keeping items from other sources', async () => {
      vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockRejectedValue(
        new Error('Network error on task grid'),
      );

      vi.spyOn(bibleService, 'getBibleDesignQueue').mockImplementation(async (sid) => {
        if (sid === 'series-001') {
          return [
            {
              entryId: 'entry-hero',
              code: 'CHAR-01',
              name: 'Kiếm Sĩ Kael',
              category: 'Character',
              revisionId: 'rev-kael-1',
              reviewStatus: 'ConceptSubmitted',
              artistUserId: 'artist-001',
              updatedAt: '2026-11-27T08:00:00Z',
            },
          ];
        }
        return [];
      });

      const res = await fetchEditorDashboard(workspaceId, { currentUserId });

      expect(res.errors.taskGrid).toBeDefined();
      expect((res.errors.taskGrid as Error).message).toBe('Network error on task grid');
      expect(res.queue).toHaveLength(1);
      expect(res.queue[0].kind).toBe('Bible');
    });

    it('sets isError to true in useEditorQueue hook when a partial source error occurs', async () => {
      vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockRejectedValue(
        new Error('Failed to load tasks'),
      );

      const { result } = renderHook(() => useEditorQueue(workspaceId, { currentUserId }), {
        wrapper: createWrapper(),
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.isError).toBe(true);
      expect(result.current.errors.taskGrid).toBeDefined();
    });
  });

  describe('4. Real timestamps and null waitingSince sorted to the end', () => {
    it('does not fabricate timestamps and sorts null waitingSince to the end', async () => {
      vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockResolvedValue([
        {
          taskId: 'task-no-time',
          seriesId: 'series-001',
          seriesTitle: 'Kiếm Sĩ Gió',
          chapterId: 'ch-1',
          chapterNumber: 1,
          pipelineStageId: 'stg-layout',
          stageName: 'Layout',
          pageNumber: 1,
          status: 'Submitted',
          submittedAt: null, // No timestamp available
        },
        {
          taskId: 'task-recent',
          seriesId: 'series-001',
          seriesTitle: 'Kiếm Sĩ Gió',
          chapterId: 'ch-2',
          chapterNumber: 2,
          pipelineStageId: 'stg-layout',
          stageName: 'Layout',
          pageNumber: 1,
          status: 'Submitted',
          submittedAt: '2026-11-29T10:00:00Z',
        },
        {
          taskId: 'task-oldest',
          seriesId: 'series-002',
          seriesTitle: 'Tiệm Trà Đêm',
          chapterId: 'ch-3',
          chapterNumber: 3,
          pipelineStageId: 'stg-layout',
          stageName: 'Layout',
          pageNumber: 1,
          status: 'Submitted',
          submittedAt: '2026-11-26T08:00:00Z',
        },
      ]);

      const res = await fetchEditorDashboard(workspaceId, { currentUserId });

      expect(res.queue).toHaveLength(3);
      expect(res.queue[0].waitingSince).toBe('2026-11-26T08:00:00Z'); // Oldest
      expect(res.queue[1].waitingSince).toBe('2026-11-29T10:00:00Z'); // Recent
      expect(res.queue[2].waitingSince).toBeNull(); // null sorted to the end
    });
  });

  describe('5. Member lookup for fromUserName and heldByName', () => {
    it('looks up fromUserName from workspace members by assigneeUserId and sets heldByName', async () => {
      vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockResolvedValue([
        {
          taskId: 'task-member-lookup',
          seriesId: 'series-001',
          seriesTitle: 'Kiếm Sĩ Gió',
          chapterId: 'ch-1',
          chapterNumber: 1,
          pipelineStageId: 'stg-layout',
          stageName: 'Layout',
          pageNumber: 1,
          status: 'Submitted',
          assigneeUserId: 'artist-002', // Minh Anh
          reviewerName: 'Editor Boss',
          submittedAt: '2026-11-28T09:00:00Z',
        },
        {
          taskId: 'task-unknown-member',
          seriesId: 'series-001',
          seriesTitle: 'Kiếm Sĩ Gió',
          chapterId: 'ch-2',
          chapterNumber: 2,
          pipelineStageId: 'stg-layout',
          stageName: 'Layout',
          pageNumber: 1,
          status: 'Submitted',
          assigneeUserId: 'non-existing-user',
          submittedAt: '2026-11-28T09:30:00Z',
        },
      ]);

      const res = await fetchEditorDashboard(workspaceId, { currentUserId });

      const item1 = res.queue.find((i) => i.chapterNumber === 1);
      const item2 = res.queue.find((i) => i.chapterNumber === 2);

      expect(item1?.fromUserName).toBe('Minh Anh');
      expect(item1?.heldByName).toBe('Editor Boss');

      expect(item2?.fromUserName).toBeNull();
    });
  });

  describe('6. Structured queue items and describeQueueItem helper (vi + en)', () => {
    it('produces localized title and subtitle in Vietnamese and English', () => {
      const tVi = (key: string, params?: any, fallback?: string) =>
        translate(key, params, 'vi', fallback);
      const tEn = (key: string, params?: any, fallback?: string) =>
        translate(key, params, 'en', fallback);

      // Bible
      const bibleDescVi = describeQueueItem(
        {
          kind: 'Bible',
          phase: 'PreProduction',
          seriesId: 's-1',
          entryName: 'Nhân vật Kael',
          entryCode: 'CHAR-01',
          category: 'Nhân vật',
          waitingSince: null,
          target: { screen: 'E05' },
        },
        tVi,
      );
      expect(bibleDescVi.title).toBe('Nhân vật Kael (CHAR-01)');
      expect(bibleDescVi.subtitle).toBe('Thiết lập Nhân vật');

      const bibleDescEn = describeQueueItem(
        {
          kind: 'Bible',
          phase: 'PreProduction',
          seriesId: 's-1',
          entryName: 'Character Kael',
          entryCode: 'CHAR-01',
          category: 'Character',
          waitingSince: null,
          target: { screen: 'E05' },
        },
        tEn,
      );
      expect(bibleDescEn.title).toBe('Character Kael (CHAR-01)');
      expect(bibleDescEn.subtitle).toBe('Character Configuration');

      // Script
      const scriptDescVi = describeQueueItem(
        {
          kind: 'Script',
          phase: 'PreProduction',
          seriesId: 's-1',
          chapterNumber: 12,
          chapterTitle: 'Cơn bão đầu mùa',
          waitingSince: null,
          target: { screen: 'E08' },
        },
        tVi,
      );
      expect(scriptDescVi.title).toBe('Ch.12 · Kịch bản');
      expect(scriptDescVi.subtitle).toBe('Cơn bão đầu mùa');

      const scriptDescEn = describeQueueItem(
        {
          kind: 'Script',
          phase: 'PreProduction',
          seriesId: 's-1',
          chapterNumber: 12,
          chapterTitle: 'First Storm',
          waitingSince: null,
          target: { screen: 'E08' },
        },
        tEn,
      );
      expect(scriptDescEn.title).toBe('Ch.12 · Script');
      expect(scriptDescEn.subtitle).toBe('First Storm');

      // Layout with page range
      const layoutDescVi = describeQueueItem(
        {
          kind: 'Pencil',
          phase: 'Production',
          seriesId: 's-1',
          chapterNumber: 12,
          pageNumbers: [13, 14],
          pageCount: 2,
          stageName: 'Đi nét',
          waitingSince: null,
          target: { screen: 'E11' },
        },
        tVi,
      );
      expect(layoutDescVi.title).toBe('Ch.12 · Tr.13–14');
      expect(layoutDescVi.subtitle).toBe('2 trang phác thảo · Đi nét đang chờ bạn duyệt');

      // Dispute
      const disputeDescVi = describeQueueItem(
        {
          kind: 'Dispute',
          phase: 'Production',
          seriesId: 's-1',
          chapterNumber: 12,
          pageNumbers: [7],
          disputeReason: 'Minh Anh: sẹo chỉ có từ Ch.12',
          waitingSince: null,
          target: { screen: 'E11' },
        },
        tVi,
      );
      expect(disputeDescVi.title).toBe('Ch.12 · Tr.7');
      expect(disputeDescVi.subtitle).toBe('Minh Anh: sẹo chỉ có từ Ch.12');
    });
  });

  describe('7. No double counting in countsByKind', () => {
    it('counts solely from queue items and does not add adapter KPI counts into countsByKind', async () => {
      vi.spyOn(pendingAdapter, 'getPendingEditorDashboardFields').mockResolvedValue({
        openChangeRequests: 4,
        resubmittedCount: 2,
        disputedCount: 3,
        avgReviewHours: 3.2,
        avgReviewHoursPrevWeek: 4.1,
        processedByDay: [],
      });

      vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockResolvedValue([
        {
          taskId: 't-1',
          seriesId: 'series-001',
          seriesTitle: 'Kiếm Sĩ Gió',
          chapterId: 'ch-1',
          chapterNumber: 1,
          pipelineStageId: 'stg-layout',
          stageName: 'Layout',
          pageNumber: 1,
          status: 'Submitted',
          submittedAt: '2026-11-28T08:00:00Z',
        },
      ]);

      const res = await fetchEditorDashboard(workspaceId, { currentUserId });

      // There are 0 Dispute items and 0 Resubmitted items in queue
      expect(res.countsByKind.dispute).toBe(0); // NOT 3
      expect(res.countsByKind.resubmitted).toBe(0); // NOT 2
      expect(res.countsByKind.pencil).toBe(1);

      // KPI counts remain separated
      expect(res.disputedCount).toBe(3);
      expect(res.resubmittedCount).toBe(2);
      expect(res.openChangeRequests).toBe(4);
    });
  });

  describe('8. Parallel execution and script comments handling', () => {
    it('places Script into waitingOnOthers when editor has open comments, otherwise into queue', async () => {
      vi.spyOn(chapterService, 'getChaptersBySeries').mockImplementation(async (seriesId) => {
        if (seriesId === 'series-001') {
          return {
            items: [
              {
                id: 'ch-with-comment',
                seriesId: 'series-001',
                chapterNumber: 10,
                title: 'Tia chớp',
                status: 'PreProduction',
                scriptStatus: 'InReview',
                createdAt: '2026-11-25T00:00:00Z',
              },
              {
                id: 'ch-clean',
                seriesId: 'series-001',
                chapterNumber: 11,
                title: 'Đêm trắng',
                status: 'PreProduction',
                scriptStatus: 'InReview',
                createdAt: '2026-11-26T00:00:00Z',
              },
            ],
            totalCount: 2,
            pageIndex: 1,
            pageSize: 100,
            totalPages: 1,
          } as never;
        }
        return null;
      });

      vi.spyOn(chapterService, 'getScriptComments').mockImplementation(async (chapterId) => {
        if (chapterId === 'ch-with-comment') {
          return [
            {
              id: 'comment-1',
              chapterId,
              body: 'Chỉnh thoại nhân vật Kael',
              authorUserId: currentUserId,
              isResolved: false,
              createdAt: '2026-11-27T00:00:00Z',
            },
          ] as never;
        }
        return [];
      });

      const res = await fetchEditorDashboard(workspaceId, { currentUserId });

      const waitingScript = res.waitingOnOthers.find((i) => i.chapterId === 'ch-with-comment');
      const queueScript = res.queue.find((i) => i.chapterId === 'ch-clean');

      expect(waitingScript).toBeDefined();
      expect(waitingScript?.kind).toBe('Script');
      expect(waitingScript?.target.screen).toBe('E08');

      expect(queueScript).toBeDefined();
      expect(queueScript?.kind).toBe('Script');
      expect(queueScript?.target.screen).toBe('E08');
    });
  });

  describe('React Hook and Invalidation', () => {
    it('provides query state and invalidates with invalidateEditorQueue', async () => {
      const { result } = renderHook(() => useEditorQueue(workspaceId, { currentUserId }), {
        wrapper: createWrapper(),
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.queue).toBeDefined();
      expect(result.current.countsByKind).toBeDefined();

      const queryClient = new QueryClient();
      const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

      await invalidateEditorQueue(queryClient, workspaceId);
      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: [EDITOR_DASHBOARD_QUERY_KEY, workspaceId],
      });
    });
  });

  describe('Queue items refinement: resubmissions, heldByOthers, translations', () => {
    it('(a) CR Resolved có stageTaskId không tạo mục riêng mà gắn isResubmission vào mục lưới cùng task', () => {
      const crItems = buildChangeRequestItems(
        [
          {
            seriesId: 'series-001',
            seriesTitle: 'Kiếm Sĩ Gió',
            chapter: {
              chapterId: 'ch-1',
              chapterNumber: 1,
              title: null,
              status: 'InProduction',
              scriptStatus: 'Frozen',
              waitingReview: 0,
              inReview: 0,
              openChangeRequests: 0,
              resolvedChangeRequests: 1,
              verifiedChangeRequests: 0,
              overdueChangeRequests: 0,
              openFindings: 0,
              blockingFindings: 0,
              approved: 0,
              rejected: 0,
              firstPassApproved: 0,
              editionsInReview: 0,
            },
          },
        ],
        [
          [
            {
              id: 'cr-resolved-1',
              chapterId: 'ch-1',
              createdByUserId: currentUserId,
              status: 'Resolved',
              stageTaskId: 'task-grid-1',
              description: 'Đã vẽ lại mặt',
            } as any,
          ],
        ],
        currentUserId,
        {},
      );

      // Không tạo mục riêng trong queue
      expect(crItems.queue).toHaveLength(0);
      // Ghi nhận stageTaskId để gắn isResubmission vào mục lưới cùng task
      expect(crItems.resubmittedTaskIds.has('task-grid-1')).toBe(true);
    });

    it('(b) ô lưới do Editor khác giữ vào heldByOthers, không tính vào số chờ duyệt', async () => {
      vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockResolvedValue([
        {
          taskId: 'task-held',
          seriesId: 'series-001',
          seriesTitle: 'Kiếm Sĩ Gió',
          chapterId: 'ch-1',
          chapterNumber: 1,
          pipelineStageId: 'stg-layout',
          stageName: 'Layout',
          pageNumber: 5,
          status: 'UnderReview',
          reviewerUserId: 'other-editor-999',
          reviewerName: 'Biên tập viên khác',
          submittedAt: '2026-11-28T08:00:00Z',
        },
      ]);

      const res = await fetchEditorDashboard(workspaceId, { currentUserId });

      // Ô lưới do Editor khác giữ vào heldByOthers
      expect(res.heldByOthers).toHaveLength(1);
      expect(res.heldByOthers[0].heldByUserId).toBe('other-editor-999');
      expect(res.heldByOthers[0].taskIds).toContain('task-held');

      // Không tính vào số chờ duyệt (queue trống)
      expect(res.queue).toHaveLength(0);
      expect(res.countsByKind.pencil).toBe(0);
    });

    it('(c) edition InReview tạo mục Translation dẫn tới tab=translations&lang=', () => {
      const translationItems = buildTranslationItems(
        [
          {
            seriesId: 'series-001',
            seriesTitle: 'Kiếm Sĩ Gió',
            chapter: {
              chapterId: 'ch-1',
              chapterNumber: 1,
              title: 'Hồi 1',
              status: 'InProduction',
              scriptStatus: 'Frozen',
              waitingReview: 0,
              inReview: 0,
              openChangeRequests: 0,
              resolvedChangeRequests: 0,
              verifiedChangeRequests: 0,
              overdueChangeRequests: 0,
              openFindings: 0,
              blockingFindings: 0,
              approved: 0,
              rejected: 0,
              firstPassApproved: 0,
              editionsInReview: 1,
            },
          },
        ],
        [
          [
            {
              id: 'ed-en',
              chapterId: 'ch-1',
              languageCode: 'en',
              status: 'InReview',
              translatorUserId: 'translator-1',
              translatorName: 'John Doe',
              updatedAt: '2026-11-28T10:00:00Z',
            } as any,
          ],
        ],
        currentUserId,
      );

      expect(translationItems).toHaveLength(1);
      const item = translationItems[0];
      expect(item.kind).toBe('Translation');
      expect(item.language).toBe('en');
      expect(item.target.screen).toBe('E12');
      expect(item.target.lang).toBe('en');

      const href = targetToHref(item.target, workspaceId, item.seriesId);
      expect(href).toContain('tab=translations&lang=en');
    });
  });
});
