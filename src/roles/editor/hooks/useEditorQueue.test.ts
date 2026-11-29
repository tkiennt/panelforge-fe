import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  fetchEditorDashboard,
  invalidateEditorQueue,
  useEditorQueue,
  EditorReviewGates,
  EDITOR_DASHBOARD_QUERY_KEY,
} from './useEditorQueue';
import { assignmentService } from '@/services/assignment.service';
import { bibleService } from '@/services/bible.service';
import { chapterService } from '@/services/chapter.service';
import { seriesService } from '@/services/series.service';
import { formatPageRange, formatWaiting } from '@/shared/ui/dashboard/format';

describe('useEditorQueue & fetchEditorDashboard (studio-ui-0b)', () => {
  const currentUserId = 'editor-001';
  const workspaceId = 'ws-test-1';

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
      },
    ]);

    vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockResolvedValue([]);
    vi.spyOn(assignmentService, 'getEditorReviewQueue').mockResolvedValue([]);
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

  describe('Gate1 vs Gate2 mapping', () => {
    it('detects Gate 1 slugs accurately via EditorReviewGates', () => {
      expect(EditorReviewGates.isGate1('Layout')).toBe(true);
      expect(EditorReviewGates.isGate1('pencil')).toBe(true);
      expect(EditorReviewGates.isGate1('Bố cục')).toBe(true);
      expect(EditorReviewGates.isGate1('Phác thảo')).toBe(true);
      expect(EditorReviewGates.isGate1('Ink')).toBe(false);
      expect(EditorReviewGates.isGate1('Letter')).toBe(false);
      expect(EditorReviewGates.isGate1('Approved')).toBe(false);
    });

    it('maps Gate 1 task to Layout and Gate 2 task to Page', async () => {
      vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockResolvedValue([
        {
          taskId: 'task-layout-1',
          seriesId: 'series-001',
          seriesTitle: 'Kiếm Sĩ Gió',
          chapterId: 'ch-1',
          chapterNumber: 1,
          pipelineStageId: 'stg-layout',
          stageName: 'Layout',
          pageNumber: 1,
          status: 'Submitted',
          submittedAt: '2026-11-28T10:00:00Z',
        },
        {
          taskId: 'task-page-1',
          seriesId: 'series-001',
          seriesTitle: 'Kiếm Sĩ Gió',
          chapterId: 'ch-1',
          chapterNumber: 1,
          pipelineStageId: 'stg-ink',
          stageName: 'Ink & Letter',
          pageNumber: 2,
          status: 'Submitted',
          submittedAt: '2026-11-28T11:00:00Z',
        },
      ]);

      const res = await fetchEditorDashboard(workspaceId, { currentUserId });

      const layoutItem = res.queue.find((i) => i.kind === 'Layout');
      const pageItem = res.queue.find((i) => i.kind === 'Page');

      expect(layoutItem).toBeDefined();
      expect(layoutItem?.phase).toBe('Production');
      expect(layoutItem?.target.screen).toBe('E11');

      expect(pageItem).toBeDefined();
      expect(pageItem?.phase).toBe('Production');
      expect(pageItem?.target.screen).toBe('E11');
    });
  });

  describe('Filtering: self-submission and other editor claiming', () => {
    it('excludes self-submitted tasks from queue', async () => {
      vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockResolvedValue([
        {
          taskId: 'task-self-1',
          seriesId: 'series-001',
          seriesTitle: 'Kiếm Sĩ Gió',
          chapterId: 'ch-1',
          chapterNumber: 1,
          pipelineStageId: 'stg-pencil',
          stageName: 'Pencil',
          pageNumber: 1,
          status: 'Submitted',
          assigneeUserId: currentUserId, // self-submission
          submittedAt: '2026-11-28T09:00:00Z',
        },
        {
          taskId: 'task-other-author',
          seriesId: 'series-001',
          seriesTitle: 'Kiếm Sĩ Gió',
          chapterId: 'ch-1',
          chapterNumber: 1,
          pipelineStageId: 'stg-pencil',
          stageName: 'Pencil',
          pageNumber: 2,
          status: 'Submitted',
          assigneeUserId: 'artist-002',
          submittedAt: '2026-11-28T09:30:00Z',
        },
      ]);

      const res = await fetchEditorDashboard(workspaceId, { currentUserId });

      expect(res.queue).toHaveLength(1);
      expect(res.queue[0].fromUserId).toBe('artist-002');
      expect(res.queue.some((i) => i.target.taskId === 'task-self-1')).toBe(false);
    });

    it('excludes tasks claimed by another editor', async () => {
      vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockResolvedValue([
        {
          taskId: 'task-claimed-other',
          seriesId: 'series-001',
          seriesTitle: 'Kiếm Sĩ Gió',
          chapterId: 'ch-1',
          chapterNumber: 1,
          pipelineStageId: 'stg-letter',
          stageName: 'Letter',
          pageNumber: 5,
          status: 'UnderReview',
          reviewerUserId: 'editor-other-999', // another editor claimed
          submittedAt: '2026-11-28T09:00:00Z',
        },
        {
          taskId: 'task-claimed-me',
          seriesId: 'series-001',
          seriesTitle: 'Kiếm Sĩ Gió',
          chapterId: 'ch-1',
          chapterNumber: 1,
          pipelineStageId: 'stg-letter',
          stageName: 'Letter',
          pageNumber: 6,
          status: 'UnderReview',
          reviewerUserId: currentUserId, // claimed by me -> kept
          submittedAt: '2026-11-28T09:30:00Z',
        },
      ]);

      const res = await fetchEditorDashboard(workspaceId, { currentUserId });

      expect(res.queue).toHaveLength(1);
      expect(res.queue[0].pageNumbers).toEqual([6]);
    });
  });

  describe('Sorting: oldest waitingSince first', () => {
    it('sorts queue items in ascending order of waitingSince (longest wait first)', async () => {
      vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockResolvedValue([
        {
          taskId: 'task-recent',
          seriesId: 'series-001',
          seriesTitle: 'Kiếm Sĩ Gió',
          chapterId: 'ch-1',
          chapterNumber: 1,
          pipelineStageId: 'stg-pencil',
          stageName: 'Pencil',
          pageNumber: 1,
          status: 'Submitted',
          submittedAt: '2026-11-29T10:00:00Z', // most recent
        },
        {
          taskId: 'task-oldest',
          seriesId: 'series-002',
          seriesTitle: 'Tiệm Trà Đêm',
          chapterId: 'ch-2',
          chapterNumber: 2,
          pipelineStageId: 'stg-pencil',
          stageName: 'Pencil',
          pageNumber: 1,
          status: 'Submitted',
          submittedAt: '2026-11-26T08:00:00Z', // oldest
        },
        {
          taskId: 'task-middle',
          seriesId: 'series-001',
          seriesTitle: 'Kiếm Sĩ Gió',
          chapterId: 'ch-3',
          chapterNumber: 3,
          pipelineStageId: 'stg-letter',
          stageName: 'Letter',
          pageNumber: 1,
          status: 'Submitted',
          submittedAt: '2026-11-28T08:00:00Z',
        },
      ]);

      const res = await fetchEditorDashboard(workspaceId, { currentUserId });

      expect(res.queue).toHaveLength(3);
      expect(res.queue[0].seriesId).toBe('series-002');
      expect(res.queue[0].waitingSince).toBe('2026-11-26T08:00:00Z');
      expect(res.queue[1].waitingSince).toBe('2026-11-28T08:00:00Z');
      expect(res.queue[2].waitingSince).toBe('2026-11-29T10:00:00Z');
    });
  });

  describe('Script and Bible handling', () => {
    it('adds ConceptSubmitted Bible items to queue with target E05', async () => {
      vi.spyOn(bibleService, 'getBibleDesignQueue').mockResolvedValue([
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
      ]);

      const res = await fetchEditorDashboard(workspaceId, { currentUserId });

      const bibleItem = res.queue.find((i) => i.kind === 'Bible');
      expect(bibleItem).toBeDefined();
      expect(bibleItem?.phase).toBe('PreProduction');
      expect(bibleItem?.title).toBe('Kiếm Sĩ Kael (CHAR-01)');
      expect(bibleItem?.target.screen).toBe('E05');
      expect(bibleItem?.target.entryId).toBe('entry-hero');
      expect(bibleItem?.target.revisionId).toBe('rev-kael-1');
    });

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
              authorUserId: currentUserId, // my comment
              isResolved: false, // still open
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

  describe('Counts aggregation', () => {
    it('aggregates countsByKind, countsBySeries, and countsByChapter', async () => {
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
        {
          taskId: 't-2',
          seriesId: 'series-001',
          seriesTitle: 'Kiếm Sĩ Gió',
          chapterId: 'ch-1',
          chapterNumber: 1,
          pipelineStageId: 'stg-layout',
          stageName: 'Layout',
          pageNumber: 2, // grouped into ch-1
          status: 'Submitted',
          submittedAt: '2026-11-28T09:00:00Z',
        },
        {
          taskId: 't-3',
          seriesId: 'series-002',
          seriesTitle: 'Tiệm Trà Đêm',
          chapterId: 'ch-2',
          chapterNumber: 1,
          pipelineStageId: 'stg-letter',
          stageName: 'Letter',
          pageNumber: 1,
          status: 'Submitted',
          submittedAt: '2026-11-28T10:00:00Z',
        },
      ]);

      const res = await fetchEditorDashboard(workspaceId, { currentUserId });

      expect(res.countsBySeries['series-001']).toBe(1); // 1 grouped item for ch-1
      expect(res.countsBySeries['series-002']).toBe(1);
      expect(res.countsByChapter['ch-1']).toBe(1);
      expect(res.countsByChapter['ch-2']).toBe(1);

      expect(res.queueCountsBySeries).toEqual(
        expect.arrayContaining([
          { seriesId: 'series-001', count: 1 },
          { seriesId: 'series-002', count: 1 },
        ]),
      );

      expect(res.countsByKind.layout).toBe(1);
      expect(res.countsByKind.page).toBe(1);
      expect(res.countsByKind.translation).toBe(0);
    });
  });

  describe('useEditorQueue React Hook and invalidation', () => {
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
});
