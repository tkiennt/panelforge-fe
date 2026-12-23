import { describe, it, expect } from 'vitest';
import {
  buildStudioTodos,
  buildStudioSeriesRisks,
  calculateStudioTotals,
  countTaskGridStages,
  sumStageCounts,
  computeAttentionKpis,
  findSingleHighestFixChapter,
  formatWorkspaceRole,
  isMemberPending,
  type SeriesDataStatus,
} from './studioOverview';
import type { ProducerChapterInfo } from './chapterProduction';
import type { ChapterProgressDto, SeriesDto, SeriesProgressDto } from '@/services/series.service';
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
  const dummyT = (_key: string, _opt?: Record<string, string | number>, def?: string) =>
    def || _key;

  it('prioritizes overdue series and excludes completed releases and distant dates', () => {
    const closed = createMockChapterInfo(4, 'published', { targetReleaseDate: '2026-12-01' });
    const progress = (chapters: Partial<ChapterProgressDto>[]): SeriesProgressDto => ({
      seriesId: 'late',
      generatedAt: '2026-12-06T08:00:00Z',
      chapters: chapters as ChapterProgressDto[],
      workload: [],
      overdue: [],
      burndown: [],
    });
    const risks = buildStudioSeriesRisks(
      [
        {
          seriesId: 'soon',
          title: 'Soon',
          chapters: [createMockChapterInfo(1, 'production', { targetReleaseDate: '2026-12-06' })],
        },
        {
          seriesId: 'late',
          title: 'Late',
          chapters: [
            createMockChapterInfo(2, 'production', { targetReleaseDate: '2026-12-04' }),
            closed,
          ],
          progress: progress([
            {
              chapterId: 'chap-2',
              status: 'InProduction',
              overdueAssignments: 2,
              overdueChangeRequests: 1,
            },
            { chapterId: 'chap-4', status: 'InProduction', overdueAssignments: 10 },
          ]),
        },
        {
          seriesId: 'quiet',
          title: 'Quiet',
          chapters: [
            closed,
            createMockChapterInfo(3, 'production', { targetReleaseDate: '2026-12-31' }),
          ],
        },
      ],
      new Date('2026-12-06T08:00:00Z'),
    );

    expect(risks.map((risk) => risk.seriesId)).toEqual(['late', 'soon']);
    expect(risks[0]).toMatchObject({
      overdueChapters: 1,
      overdueTasks: 2,
      overdueChanges: 1,
      dueSoon: 0,
    });
    expect(risks[1]).toMatchObject({ overdueCount: 0, dueSoon: 1 });
  });

  describe('isMemberPending', () => {
    it('nhận diện thành viên pending theo status hoặc email confirmation', () => {
      expect(isMemberPending({ status: 0, isEmailConfirmed: true } as any)).toBe(true);
      expect(isMemberPending({ status: 'pending', isEmailConfirmed: true } as any)).toBe(true);
      expect(isMemberPending({ status: 'active', isEmailConfirmed: false } as any)).toBe(true);
      expect(isMemberPending({ status: 'active', isEmailConfirmed: true } as any)).toBe(false);
    });
  });

  describe('formatWorkspaceRole', () => {
    it('nhận diện role dạng chuỗi và dạng số', () => {
      expect(formatWorkspaceRole('WRITER', dummyT)).toBe('Writer');
      expect(formatWorkspaceRole(1, dummyT)).toBe('Writer');
      expect(formatWorkspaceRole(0, dummyT)).toBe('Producer');
      expect(formatWorkspaceRole(2, dummyT)).toBe('Artist');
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
      expect(inviteTodo?.description).toBe('Gia Huy (Writer)');
      expect(inviteTodo?.description).not.toContain('gửi');
    });

    it('điều kiện không bắt buộc không bị liệt kê', () => {
      const preChap = createMockChapterInfo(1, 'preProduction');
      const seriesDataMap = new Map();
      const readinessMap = new Map();
      readinessMap.set('chap-1', {
        canStartProduction: false,
        checks: [
          { group: 'SCRIPT', code: 'SCRIPT_APPROVAL', mandatory: true, passed: false },
          { group: 'BIBLE', code: 'BIBLE_CANON', mandatory: false, passed: false }, // optional không đạt
          { group: 'SETUP', code: 'TASK_ASSIGNMENT', mandatory: true, passed: true }, // mandatory đã đạt
        ],
        blockers: [],
      });
      seriesDataMap.set('ser-1', {
        chapters: [preChap],
        readinessMap,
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

      const startTodo = todos.find((t) => t.kind === 'start-production');
      expect(startTodo).toBeDefined();
      expect(startTodo?.description).toContain('Kịch bản');
      expect(startTodo?.description).not.toContain('Series Bible');
    });

    it('gom hơn 3 chương cùng chờ bắt đầu sản xuất thành một việc, giữ riêng chương lỗi tải', () => {
      const chapters = [1, 2, 3, 4, 5].map((n) => createMockChapterInfo(n, 'preProduction'));
      const build = (count: number, failedId?: string) =>
        buildStudioTodos({
          workspaceId: 'ws-1',
          seriesList: mockSeries,
          seriesDataMap: new Map([
            [
              'ser-1',
              {
                chapters: chapters.slice(0, count),
                readinessErrorMap: new Map(failedId ? [[failedId, true]] : []),
              },
            ],
          ]),
          totalOverdueAssignments: 0,
          workspaceUsage: null,
          members: [],
          t: dummyT,
        }).filter((todo) => todo.kind === 'start-production');

      expect(build(3)).toHaveLength(3);
      expect(build(4).map((todo) => todo.id)).toEqual(['start-production-group-ser-1']);
      const withFailed = build(5, 'chap-2');
      expect(withFailed).toHaveLength(2);
      expect(withFailed.some((todo) => todo.readinessFailed && todo.chapterId === 'chap-2')).toBe(
        true,
      );
    });

    it('thành viên không có userId thì không có nút gửi lại', () => {
      const members: WorkspaceMemberDto[] = [
        {
          userId: '',
          email: 'anonymous@example.com',
          fullName: 'Người Dùng Ẩn',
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
        seriesDataMap: new Map(),
        totalOverdueAssignments: 0,
        workspaceUsage: null,
        members,
        t: dummyT,
      });

      const inviteTodo = todos.find((t) => t.kind === 'invite');
      expect(inviteTodo).toBeDefined();
      expect(inviteTodo?.buttonText).toBe('');
      expect(inviteTodo?.action).toBeUndefined();
    });

    it('ngưỡng dung lượng 79,6% không tạo việc storage', () => {
      const usage: WorkspaceUsageDto = {
        workspaceId: 'ws-1',
        storage: {
          used: 796 * 1024 * 1024 * 1024,
          quota: 1000 * 1024 * 1024 * 1024,
          isUnlimited: false,
          percentUsed: 80, // Làm tròn là 80 nhưng ratio = 0.796 < 0.8
        },
        aiTokens: null,
        images: null,
      };

      const todos = buildStudioTodos({
        workspaceId: 'ws-1',
        seriesList: mockSeries,
        seriesDataMap: new Map(),
        totalOverdueAssignments: 0,
        workspaceUsage: usage,
        members: [],
        t: dummyT,
      });

      expect(todos.filter((t) => t.kind === 'storage')).toHaveLength(0);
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

    it('openCrCount bằng null làm tổng openCrCount là null', () => {
      const seriesList: SeriesDataStatus[] = [
        {
          seriesId: 'ser-1',
          hasError: false,
          chapters: [createMockChapterInfo(1, 'production')],
          openCrCount: 2,
        },
        {
          seriesId: 'ser-2',
          hasError: false,
          chapters: [createMockChapterInfo(2, 'production')],
          openCrCount: null, // Chưa rõ openCrCount
        },
      ];

      const totals = calculateStudioTotals(seriesList);
      expect(totals.missingSeriesCount).toBe(0);
      expect(totals.inProgressCount).toBe(2);
      expect(totals.openCrCount).toBeNull();
    });
  });

  describe('computeAttentionKpis', () => {
    it('cộng việc trễ, chờ duyệt, chương sắp đến hạn và chưa đặt hạn; bỏ chương đã phát hành', () => {
      const now = new Date('2026-12-02T09:00:00');
      const chap = (phase: string, due: string | null) =>
        ({ phase, targetReleaseDate: due, chapter: { targetReleaseDate: due } }) as never;
      const progress = [
        {
          chapters: [
            { overdueAssignments: 2, overdueChangeRequests: 1 },
            { overdueAssignments: 1 },
          ],
          workload: [
            { waitingReview: 3, open: 6 },
            { waitingReview: 1, open: 2 },
          ],
        },
        undefined,
      ] as never;

      expect(
        computeAttentionKpis(
          progress,
          [
            chap('production', '2026-12-05'),
            chap('production', '2026-12-20'),
            chap('preProduction', null),
            chap('published', null),
            chap('postProduction', '2026-12-01'),
          ],
          now,
        ),
      ).toEqual({
        overdueTasks: 3,
        overdueCr: 1,
        waitingReview: 4,
        dueSoon: 1,
        noDue: 1,
        openTasks: 8,
        activeChapters: 4,
      });
    });
  });

  describe('sumStageCounts', () => {
    it('cộng việc của mọi chương sản xuất trong series, chương rỗng không xoá số của chương khác', () => {
      expect(sumStageCounts([{}, { doing: 4, todo: 2 }, { doing: 1, fix: 1 }])).toEqual({
        doing: 5,
        todo: 2,
        fix: 1,
      });
    });
  });

  describe('countTaskGridStages', () => {
    it('bỏ qua ô Cancelled và chỉ đếm công đoạn đang bật', () => {
      const grid = {
        stages: [
          { id: 'stg-1', isEnabled: true },
          { id: 'stg-2', isEnabled: false },
        ],
        tasks: [
          { id: 't1', pipelineStageId: 'stg-1', status: 'Approved' },
          { id: 't2', pipelineStageId: 'stg-1', status: 'Cancelled' }, // Bỏ qua Cancelled
          { id: 't3', pipelineStageId: 'stg-1', status: 'ReworkRequired' },
          { id: 't4', pipelineStageId: 'stg-2', status: 'InProgress' }, // Bỏ qua vì stage tắt
        ],
      };

      const counts = countTaskGridStages(grid as any);
      expect(counts.done).toBe(1);
      expect(counts.fix).toBe(1);
      expect(counts.todo).toBe(0);
      expect(counts.doing).toBe(0);
    });

    it('tính ô đã giao là đang làm như làn của bảng việc, ô chưa giao vẫn là chưa làm', () => {
      const grid = {
        stages: [{ id: 'stg-1', isEnabled: true }],
        tasks: [
          { id: 't1', pipelineStageId: 'stg-1', status: 'Assigned', assigneeUserId: 'u1' },
          { id: 't2', pipelineStageId: 'stg-1', status: 'Unassigned', assigneeUserId: null },
        ],
      };

      expect(countTaskGridStages(grid as any)).toMatchObject({ doing: 1, todo: 1 });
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
