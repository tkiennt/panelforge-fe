import { describe, it, expect } from 'vitest';
import {
  buildStudioTodos,
  calculateStudioTotals,
  countTaskGridStages,
  findSingleHighestFixChapter,
  isMemberPending,
  type SeriesDataStatus,
} from './studioOverview';
import type { ProducerChapterInfo } from './chapterProduction';
import type { SeriesDto } from '@/services/series.service';
import type { WorkspaceMemberDto, WorkspaceUsageDto } from '@/services/workspace.service';

const createMockChapterInfo = (
  chapterNumber: number,
  phase: ProducerChapterInfo['phase'],
  overrides?: Partial<ProducerChapterInfo>,
): ProducerChapterInfo => {
  return {
    chapter: {
      id: `chap-${chapterNumber}`,
      seriesId: 'ser-1',
      chapterNumber,
      title: `Chương ${chapterNumber}`,
      status:
        phase === 'published'
          ? 'HandedOffAndPublished'
          : phase === 'postProduction'
            ? 'ChapterApproved'
            : 'InProduction',
      publishedAt: phase === 'published' ? '2026-01-05T00:00:00Z' : undefined,
      isHandedOff: phase === 'published',
      createdAt: '2026-01-01T00:00:00Z',
      scenesCount: 0,
      pagesCount: 20,
      versionVector: 1,
    },
    phase,
    locked: phase === 'published' || phase === 'postProduction',
    prog: [100, 50, 0],
    pageCount: 20,
    ...overrides,
  };
};

describe('studioOverview.ts', () => {
  const dummyT = (_key: string, _opt?: any, def?: string) => def || _key;

  describe('isMemberPending', () => {
    it('nhận diện thành viên pending theo status hoặc email confirmation', () => {
      expect(isMemberPending({ status: 0, isEmailConfirmed: true } as any)).toBe(true);
      expect(isMemberPending({ status: 'pending', isEmailConfirmed: true } as any)).toBe(true);
      expect(isMemberPending({ status: 'active', isEmailConfirmed: false } as any)).toBe(true);
      expect(isMemberPending({ status: 'active', isEmailConfirmed: true } as any)).toBe(false);
    });
  });

  describe('buildStudioTodos', () => {
    const mockSeries: SeriesDto[] = [
      {
        id: 'ser-1',
        workspaceId: 'ws-1',
        title: 'Kiếm Sĩ Gió',
        format: 'MANGA',
        readingDirection: 0,
        genre: 'Action',
        chaptersCount: 3,
        createdAt: '2026-01-01T00:00:00Z',
      },
    ];

    it('từng loại việc được tạo đúng điều kiện', () => {
      // 1. start-production: chương Tiền SX
      const preChap = createMockChapterInfo(1, 'preProduction', {
        locked: false,
      });

      // 2. lock: chương Hậu kỳ chưa chốt nhưng reviewStats đã duyệt đủ
      const postChapNotLocked = createMockChapterInfo(2, 'postProduction', {
        locked: false,
        reviewStats: {
          chapterId: 'chap-2',
          chapterNumber: 2,
          status: 'InProduction',
          scriptStatus: 'Approved',
          waitingReview: 0,
          inReview: 0,
          openChangeRequests: 0,
          resolvedChangeRequests: 0,
          verifiedChangeRequests: 0,
          overdueChangeRequests: 0,
          openFindings: 0,
          blockingFindings: 0,
          approved: 20,
          rejected: 0,
          firstPassApproved: 0,
          tasksTotal: 20,
          tasksApproved: 20,
        } as any,
      });

      // 3. handoff: chương đã chốt nhưng chưa bàn giao
      const postChapLocked = createMockChapterInfo(3, 'postProduction', {
        locked: true,
        chapter: {
          id: 'chap-3',
          seriesId: 'ser-1',
          chapterNumber: 3,
          title: 'Chương 3',
          status: 'ChapterApproved',
          isHandedOff: false,
          publishedAt: null,
          createdAt: '2026-01-01T00:00:00Z',
          scenesCount: 0,
          pagesCount: 20,
          versionVector: 1,
        },
      });

      const seriesDataMap = new Map();
      seriesDataMap.set('ser-1', {
        chapters: [preChap, postChapNotLocked, postChapLocked],
        readinessMap: new Map(),
      });

      // 4. overdue
      const totalOverdue = 3;

      // 5. storage: 85%
      const usage: WorkspaceUsageDto = {
        workspaceId: 'ws-1',
        storage: {
          used: 85 * 1024 * 1024 * 1024,
          quota: 100 * 1024 * 1024 * 1024,
          isUnlimited: false,
          percentUsed: 85,
        },
        aiTokens: null,
        aiEnabled: null,
        images: null,
      };

      // 6. invite: 1 pending
      const members: WorkspaceMemberDto[] = [
        {
          userId: 'user-1',
          email: 'writer@example.com',
          fullName: 'Gia Huy',
          role: 'WRITER',
          isOwner: false,
          status: 'pending',
          isEmailConfirmed: false,
          joinedAt: '',
        },
      ];

      const todos = buildStudioTodos({
        workspaceId: 'ws-1',
        seriesList: mockSeries,
        seriesDataMap,
        totalOverdueAssignments: totalOverdue,
        workspaceUsage: usage,
        members,
        t: dummyT,
      });

      const kinds = todos.map((t) => t.kind);
      expect(kinds).toContain('start-production');
      expect(kinds).toContain('lock');
      expect(kinds).toContain('handoff');
      expect(kinds).toContain('overdue');
      expect(kinds).toContain('storage');
      expect(kinds).toContain('invite');

      const inviteTodo = todos.find((t) => t.kind === 'invite');
      expect(inviteTodo?.description).toBe('Gia Huy (WRITER)');
      expect(inviteTodo?.description).not.toContain('gửi');
    });

    it('chương đã bàn giao không có việc handoff', () => {
      // Chapter has isHandedOff: true
      const handedOffChap = createMockChapterInfo(4, 'postProduction', {
        locked: true,
        chapter: {
          id: 'chap-4',
          seriesId: 'ser-1',
          chapterNumber: 4,
          title: 'Chương 4',
          status: 'HandedOffAndPublished',
          isHandedOff: true,
          publishedAt: '2026-01-01T00:00:00Z',
          createdAt: '2026-01-01T00:00:00Z',
          scenesCount: 0,
          pagesCount: 20,
          versionVector: 1,
        },
      });

      // Chapter has scheduled publishedAt
      const scheduledChap = createMockChapterInfo(5, 'postProduction', {
        locked: true,
        chapter: {
          id: 'chap-5',
          seriesId: 'ser-1',
          chapterNumber: 5,
          title: 'Chương 5',
          status: 'ChapterApproved',
          isHandedOff: false,
          publishedAt: '2099-01-01T00:00:00Z',
          createdAt: '2026-01-01T00:00:00Z',
          scenesCount: 0,
          pagesCount: 20,
          versionVector: 1,
        },
      });

      const seriesDataMap = new Map();
      seriesDataMap.set('ser-1', {
        chapters: [handedOffChap, scheduledChap],
      });

      const todos = buildStudioTodos({
        workspaceId: 'ws-1',
        seriesList: mockSeries,
        seriesDataMap,
        totalOverdueAssignments: 0,
        workspaceUsage: null,
        members: [],
        t: dummyT,
      });

      expect(todos.filter((t) => t.kind === 'handoff')).toHaveLength(0);
    });

    it('thứ tự: sắp xếp nghiêm ngặt theo bad -> warn -> todo', () => {
      const preChap = createMockChapterInfo(1, 'preProduction');
      const lockChap = createMockChapterInfo(2, 'postProduction', {
        locked: false,
        reviewStats: {
          chapterId: 'chap-2',
          chapterNumber: 2,
          status: 'InProduction',
          scriptStatus: 'Approved',
          waitingReview: 0,
          inReview: 0,
          openChangeRequests: 0,
          resolvedChangeRequests: 0,
          verifiedChangeRequests: 0,
          overdueChangeRequests: 0,
          openFindings: 0,
          blockingFindings: 0,
          approved: 20,
          rejected: 0,
          firstPassApproved: 0,
          tasksTotal: 20,
          tasksApproved: 20,
        } as any,
      });

      const seriesDataMap = new Map();
      seriesDataMap.set('ser-1', {
        chapters: [preChap, lockChap],
      });

      const members: WorkspaceMemberDto[] = [
        {
          userId: 'user-1',
          email: 'writer@example.com',
          fullName: 'Writer',
          role: 'WRITER',
          isOwner: false,
          status: 'pending',
          isEmailConfirmed: false,
          joinedAt: '',
        },
      ];

      const todos = buildStudioTodos({
        workspaceId: 'ws-1',
        seriesList: mockSeries,
        seriesDataMap,
        totalOverdueAssignments: 1,
        workspaceUsage: null,
        members,
        t: dummyT,
      });

      const severities = todos.map((t) => t.severity);
      // bad (start-production) must come before warn (lock, overdue) which must come before todo (invite)
      expect(severities[0]).toBe('bad');
      expect(severities[1]).toBe('warn');
      expect(severities[severities.length - 1]).toBe('todo');
    });
  });

  describe('calculateStudioTotals', () => {
    it('tính đúng tổng khi tất cả series đều có đủ dữ liệu', () => {
      const seriesList: SeriesDataStatus[] = [
        {
          seriesId: 'ser-1',
          hasError: false,
          chapters: [
            createMockChapterInfo(1, 'preProduction'),
            createMockChapterInfo(2, 'production'),
          ],
          openCrCount: 2,
        },
        {
          seriesId: 'ser-2',
          hasError: false,
          chapters: [createMockChapterInfo(3, 'postProduction')],
          openCrCount: 1,
        },
      ];

      const totals = calculateStudioTotals(seriesList);
      expect(totals.missingSeriesCount).toBe(0);
      expect(totals.inProgressCount).toBe(3);
      expect(totals.preProductionCount).toBe(1);
      expect(totals.productionCount).toBe(1);
      expect(totals.postProductionCount).toBe(1);
      expect(totals.openCrCount).toBe(3);
    });

    it('một series thiếu dữ liệu hoặc bị lỗi thì tổng là null', () => {
      const seriesList: SeriesDataStatus[] = [
        {
          seriesId: 'ser-1',
          hasError: false,
          chapters: [createMockChapterInfo(1, 'production')],
          openCrCount: 2,
        },
        {
          seriesId: 'ser-2',
          hasError: true, // Lỗi series này
          chapters: undefined,
          openCrCount: null,
        },
      ];

      const totals = calculateStudioTotals(seriesList);
      expect(totals.missingSeriesCount).toBe(1);
      expect(totals.inProgressCount).toBeNull();
      expect(totals.preProductionCount).toBeNull();
      expect(totals.productionCount).toBeNull();
      expect(totals.postProductionCount).toBeNull();
      expect(totals.openCrCount).toBeNull();
    });
  });

  describe('findSingleHighestFixChapter', () => {
    it('chỉ hiện khi có 1 chương có số fix cao nhất (> 0)', () => {
      const chapters = [
        { seriesId: 's1', seriesTitle: 'Kiếm Sĩ', chapterNumber: 12, fixCount: 4 },
        { seriesId: 's2', seriesTitle: 'Robot 9', chapterNumber: 5, fixCount: 1 },
      ];

      const top = findSingleHighestFixChapter(chapters, true);
      expect(top).not.toBeNull();
      expect(top?.seriesTitle).toBe('Kiếm Sĩ');
      expect(top?.chapterNumber).toBe(12);
    });

    it('trả về null nếu có hòa điểm hoặc fix = 0 hoặc chưa tải xong', () => {
      // Chưa tải xong
      expect(
        findSingleHighestFixChapter(
          [{ seriesId: 's1', seriesTitle: 'Kiếm Sĩ', chapterNumber: 1, fixCount: 3 }],
          false,
        ),
      ).toBeNull();

      // Fix = 0
      expect(
        findSingleHighestFixChapter(
          [{ seriesId: 's1', seriesTitle: 'Kiếm Sĩ', chapterNumber: 1, fixCount: 0 }],
          true,
        ),
      ).toBeNull();

      // Hòa điểm
      expect(
        findSingleHighestFixChapter(
          [
            { seriesId: 's1', seriesTitle: 'Kiếm Sĩ', chapterNumber: 1, fixCount: 2 },
            { seriesId: 's2', seriesTitle: 'Robot', chapterNumber: 2, fixCount: 2 },
          ],
          true,
        ),
      ).toBeNull();
    });
  });
});
