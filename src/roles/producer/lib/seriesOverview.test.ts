import { describe, it, expect } from 'vitest';
import type { ChapterDto, ChapterReadinessDto } from '@/services/chapter.service';
import type { TaskGridDto } from '@/types/pipeline';
import type { ProducerChapterInfo } from './chapterProduction';
import {
  calculateInProgressKpi,
  selectPagesDoneChapter,
  calculatePagesDoneKpi,
  calculateOpenCrKpi,
  calculateReaderKpi,
  getRecentPublishedChaptersForChart,
  formatReaderLayout,
  formatReadingDirection,
  isChapterTrulyPublished,
  isChapterScheduledRelease,
  isChapterPhaseUncertain,
  normalizeOverviewChapters,
  getAcceptanceState,
  getBibleRemaining,
  getProductionPageProgress,
  getScriptState,
} from './seriesOverview';

const createMockChapterInfo = (
  chapterNumber: number,
  phase: ProducerChapterInfo['phase'],
  overrides?: Partial<ProducerChapterInfo>,
): ProducerChapterInfo => {
  const chapter: ChapterDto = {
    id: `chap-${chapterNumber}`,
    seriesId: 'ser-1',
    chapterNumber,
    title: `Chương ${chapterNumber}`,
    status: phase === 'published' ? 'HandedOffAndPublished' : 'InProduction',
    publishedAt: phase === 'published' ? '2026-01-05T00:00:00Z' : undefined,
    createdAt: '2026-01-01T00:00:00Z',
    scenesCount: 0,
    pagesCount: 20,
    versionVector: 1,
  };

  return {
    chapter,
    phase,
    locked: phase === 'published',
    prog: [100, 50, 0],
    pageCount: 20,
    ...overrides,
  };
};

describe('seriesOverview.ts', () => {
  describe('isChapterTrulyPublished', () => {
    const now = new Date('2026-06-01T12:00:00Z');

    it('chương có status HandedOffAndPublished và publishedAt ở quá khứ: được tính là đã phát hành', () => {
      const chapter: ChapterDto = {
        id: 'chap-1',
        seriesId: 'ser-1',
        chapterNumber: 1,
        title: 'Chương 1',
        status: 'HandedOffAndPublished',
        isHandedOff: true,
        publishedAt: '2026-05-01T00:00:00Z',
        createdAt: '2026-01-01T00:00:00Z',
        scenesCount: 0,
        pagesCount: 20,
        versionVector: 1,
      };

      expect(isChapterTrulyPublished(chapter, now)).toBe(true);
    });

    it('chương có status HandedOffAndPublished nhưng publishedAt ở tương lai: không được tính là đã phát hành', () => {
      const chapter: ChapterDto = {
        id: 'chap-2',
        seriesId: 'ser-1',
        chapterNumber: 2,
        title: 'Chương 2',
        status: 'HandedOffAndPublished',
        isHandedOff: true,
        publishedAt: '2026-07-01T00:00:00Z',
        createdAt: '2026-01-01T00:00:00Z',
        scenesCount: 0,
        pagesCount: 20,
        versionVector: 1,
      };

      expect(isChapterTrulyPublished(chapter, now)).toBe(false);
    });

    it('chương thiếu publishedAt: không được tính là đã phát hành', () => {
      const chapter: ChapterDto = {
        id: 'chap-3',
        seriesId: 'ser-1',
        chapterNumber: 3,
        title: 'Chương 3',
        status: 'HandedOffAndPublished',
        isHandedOff: true,
        publishedAt: null,
        createdAt: '2026-01-01T00:00:00Z',
        scenesCount: 0,
        pagesCount: 20,
        versionVector: 1,
      };

      expect(isChapterTrulyPublished(chapter, now)).toBe(false);
    });

    it('chương không phải status HandedOffAndPublished: không được tính là đã phát hành', () => {
      const chapter: ChapterDto = {
        id: 'chap-4',
        seriesId: 'ser-1',
        chapterNumber: 4,
        title: 'Chương 4',
        status: 'ChapterApproved',
        isHandedOff: true,
        publishedAt: '2026-05-01T00:00:00Z',
        createdAt: '2026-01-01T00:00:00Z',
        scenesCount: 0,
        pagesCount: 20,
        versionVector: 1,
      };

      expect(isChapterTrulyPublished(chapter, now)).toBe(false);
    });
  });

  describe('calculatePagesDoneKpi', () => {
    const targetChapter = createMockChapterInfo(12, 'production');

    it('lưới trả về 0 trang thì hiện null (không 0/0 hay 0%)', () => {
      const grid: Partial<TaskGridDto> = {
        pages: [],
        tasks: [],
      };

      const result = calculatePagesDoneKpi(targetChapter, grid);
      expect(result.donePages).toBeNull();
      expect(result.totalPages).toBeNull();
      expect(result.percent).toBeNull();
    });

    it('trang không có ô nào thì không được tính là xong', () => {
      const grid: Partial<TaskGridDto> = {
        pages: [{ id: 'p1', pageNumber: 1 }],
        tasks: [],
      };

      const result = calculatePagesDoneKpi(targetChapter, grid);
      expect(result.donePages).toBe(0);
      expect(result.totalPages).toBe(1);
      expect(result.percent).toBe(0);
    });

    it('trang có mọi ô đều Cancelled thì không được tính là xong', () => {
      const grid: Partial<TaskGridDto> = {
        pages: [{ id: 'p1', pageNumber: 1 }],
        tasks: [
          {
            id: 't1',
            pipelineStageId: 's1',
            pageId: 'p1',
            status: 'Cancelled',
            isInputOutdated: false,
            isStartable: false,
            rowVersion: 1,
          },
          {
            id: 't2',
            pipelineStageId: 's2',
            pageId: 'p1',
            status: 'Cancelled',
            isInputOutdated: false,
            isStartable: false,
            rowVersion: 1,
          },
        ],
      };

      const result = calculatePagesDoneKpi(targetChapter, grid);
      expect(result.donePages).toBe(0);
      expect(result.totalPages).toBe(1);
      expect(result.percent).toBe(0);
    });

    it('trang có 1 ô Cancelled và 1 ô Approved thì được tính là xong', () => {
      const grid: Partial<TaskGridDto> = {
        pages: [{ id: 'p1', pageNumber: 1 }],
        tasks: [
          {
            id: 't1',
            pipelineStageId: 's1',
            pageId: 'p1',
            status: 'Cancelled',
            isInputOutdated: false,
            isStartable: false,
            rowVersion: 1,
          },
          {
            id: 't2',
            pipelineStageId: 's2',
            pageId: 'p1',
            status: 'Approved',
            isInputOutdated: false,
            isStartable: false,
            rowVersion: 1,
          },
        ],
      };

      const result = calculatePagesDoneKpi(targetChapter, grid);
      expect(result.donePages).toBe(1);
      expect(result.totalPages).toBe(1);
      expect(result.percent).toBe(100);
    });
  });

  describe('selectPagesDoneChapter', () => {
    it('ưu tiên chương Sản xuất đầu tiên', () => {
      const chapters = [
        createMockChapterInfo(1, 'preProduction'),
        createMockChapterInfo(2, 'production'),
        createMockChapterInfo(3, 'production'),
        createMockChapterInfo(4, 'postProduction'),
      ];

      const selected = selectPagesDoneChapter(chapters);
      expect(selected?.chapter.chapterNumber).toBe(2);
    });

    it('nếu không có Sản xuất, chọn Hậu kỳ đầu tiên', () => {
      const chapters = [
        createMockChapterInfo(1, 'preProduction'),
        createMockChapterInfo(4, 'postProduction'),
        createMockChapterInfo(5, 'postProduction'),
      ];

      const selected = selectPagesDoneChapter(chapters);
      expect(selected?.chapter.chapterNumber).toBe(4);
    });

    it('nếu không có Sản xuất lẫn Hậu kỳ, trả về null', () => {
      const chapters = [
        createMockChapterInfo(1, 'preProduction'),
        createMockChapterInfo(2, 'published'),
      ];

      const selected = selectPagesDoneChapter(chapters);
      expect(selected).toBeNull();
    });
  });

  describe('calculateReaderKpi', () => {
    it('chỉ ghép theo chapterId, ẩn phần trăm so sánh khi chương trước bằng 0 lượt đọc', () => {
      const pub12 = createMockChapterInfo(12, 'published');
      const pub11 = createMockChapterInfo(11, 'published');

      const map = new Map<string, number>([
        ['chap-12', 1500],
        ['chap-11', 0],
      ]);

      const res = calculateReaderKpi([pub12, pub11], map);
      expect(res.latestChapterNumber).toBe(12);
      expect(res.views).toBe(1500);
      expect(res.percentChange).toBeNull();
      expect(res.prevChapterNumber).toBeNull();
    });

    it('ẩn phần trăm so sánh khi thiếu số liệu chương trước', () => {
      const pub12 = createMockChapterInfo(12, 'published');
      const pub11 = createMockChapterInfo(11, 'published');

      const map = new Map<string, number>([['chap-12', 1500]]);

      const res = calculateReaderKpi([pub12, pub11], map);
      expect(res.latestChapterNumber).toBe(12);
      expect(res.views).toBe(1500);
      expect(res.percentChange).toBeNull();
    });

    it('tính phần trăm so sánh dương kèm isPositive = true', () => {
      const pub12 = createMockChapterInfo(12, 'published');
      const pub11 = createMockChapterInfo(11, 'published');

      const map = new Map<string, number>([
        ['chap-12', 1200],
        ['chap-11', 1000],
      ]);

      const res = calculateReaderKpi([pub12, pub11], map);
      expect(res.latestChapterNumber).toBe(12);
      expect(res.views).toBe(1200);
      expect(res.prevChapterNumber).toBe(11);
      expect(res.percentChange).toBe(20);
      expect(res.isPositive).toBe(true);
    });

    it('tính phần trăm so sánh âm kèm isPositive = false', () => {
      const pub12 = createMockChapterInfo(12, 'published');
      const pub11 = createMockChapterInfo(11, 'published');

      const map = new Map<string, number>([
        ['chap-12', 800],
        ['chap-11', 1000],
      ]);

      const res = calculateReaderKpi([pub12, pub11], map);
      expect(res.latestChapterNumber).toBe(12);
      expect(res.views).toBe(800);
      expect(res.prevChapterNumber).toBe(11);
      expect(res.percentChange).toBe(-20);
      expect(res.isPositive).toBe(false);
    });

    it('trả về null khi chưa có chương phát hành nào', () => {
      const res = calculateReaderKpi([], new Map());
      expect(res.latestChapterNumber).toBeNull();
      expect(res.views).toBeNull();
      expect(res.percentChange).toBeNull();
    });
  });

  describe('getRecentPublishedChaptersForChart', () => {
    it('chương thiếu số lượt đọc không thành 0 (bỏ qua, không vẽ cột)', () => {
      const published = [
        createMockChapterInfo(1, 'published'),
        createMockChapterInfo(2, 'published'),
        createMockChapterInfo(3, 'published'),
      ];

      // Chỉ có chap-1 và chap-3 có số liệu, chap-2 không có
      const statsMap = new Map<string, { views: number }>([
        ['chap-1', { views: 500 }],
        ['chap-3', { views: 800 }],
      ]);

      const result = getRecentPublishedChaptersForChart(published, statsMap, 10);
      expect(result.length).toBe(2);
      expect(result.map((r) => r.chapterNumber)).toEqual([1, 3]);
      expect(result.find((r) => r.chapterNumber === 2)).toBeUndefined();
    });

    it('lấy tối đa 10 chương phát hành gần nhất có số liệu, xếp từ cũ đến mới', () => {
      const published = Array.from({ length: 15 }, (_, i) =>
        createMockChapterInfo(i + 1, 'published'),
      );

      const statsMap = new Map<string, { views: number }>(
        published.map((c) => [c.chapter.id, { views: c.chapter.chapterNumber * 100 }]),
      );

      const result = getRecentPublishedChaptersForChart(published, statsMap, 10);
      expect(result.length).toBe(10);
      expect(result[0].chapterNumber).toBe(6);
      expect(result[0].views).toBe(600);
      expect(result[9].chapterNumber).toBe(15);
      expect(result[9].views).toBe(1500);
    });
  });

  describe('calculateInProgressKpi', () => {
    it('đếm đúng các giai đoạn và tổng đang làm', () => {
      const chapters = [
        createMockChapterInfo(1, 'preProduction'),
        createMockChapterInfo(2, 'preProduction'),
        createMockChapterInfo(3, 'production'),
        createMockChapterInfo(4, 'postProduction'),
        createMockChapterInfo(5, 'published'),
      ];

      const res = calculateInProgressKpi(chapters);
      expect(res.inProgressCount).toBe(4);
      expect(res.preProductionCount).toBe(2);
      expect(res.productionCount).toBe(1);
      expect(res.postProductionCount).toBe(1);
    });
  });

  describe('calculateOpenCrKpi', () => {
    it('không có reviewStats nào thì trả null', () => {
      const chapters = [
        createMockChapterInfo(1, 'production'),
        createMockChapterInfo(2, 'production'),
      ];

      const res = calculateOpenCrKpi(chapters, null);
      expect(res.openCount).toBeNull();
      expect(res.disputedCount).toBeNull();
      expect(res.hasDisputedData).toBe(false);
    });

    it('series không có chương (API trả rỗng) thì trả về 0', () => {
      const res = calculateOpenCrKpi([], null);
      expect(res.openCount).toBe(0);
      expect(res.disputedCount).toBeNull();
      expect(res.hasDisputedData).toBe(false);
    });

    it('tổng hợp openChangeRequests khi có reviewStats', () => {
      const chapters = [
        createMockChapterInfo(1, 'production', {
          reviewStats: {
            chapterId: 'chap-1',
            chapterNumber: 1,
            status: 'InProduction',
            scriptStatus: 'Approved',
            waitingReview: 1,
            inReview: 0,
            openChangeRequests: 3,
            resolvedChangeRequests: 0,
            verifiedChangeRequests: 0,
            overdueChangeRequests: 0,
            openFindings: 0,
            blockingFindings: 0,
            approved: 0,
            rejected: 0,
            firstPassApproved: 0,
          },
        }),
        createMockChapterInfo(2, 'production', {
          reviewStats: {
            chapterId: 'chap-2',
            chapterNumber: 2,
            status: 'InProduction',
            scriptStatus: 'Approved',
            waitingReview: 0,
            inReview: 0,
            openChangeRequests: 2,
            resolvedChangeRequests: 0,
            verifiedChangeRequests: 0,
            overdueChangeRequests: 0,
            openFindings: 0,
            blockingFindings: 0,
            approved: 0,
            rejected: 0,
            firstPassApproved: 0,
          },
        }),
      ];

      const res = calculateOpenCrKpi(chapters, 1);
      expect(res.openCount).toBe(5);
      expect(res.disputedCount).toBe(1);
      expect(res.hasDisputedData).toBe(true);
    });
  });

  describe('formatReadingDirection', () => {
    it('nhận RightToLeft hoặc 0 và trả về key dịch (0 = RightToLeft)', () => {
      expect(formatReadingDirection('RightToLeft')).toBe(
        'producerOverview.readingDirection.rightToLeft',
      );
      expect(formatReadingDirection(0)).toBe('producerOverview.readingDirection.rightToLeft');
      expect(formatReadingDirection('0')).toBe('producerOverview.readingDirection.rightToLeft');
    });

    it('nhận LeftToRight hoặc 1 và trả về key dịch (1 = LeftToRight)', () => {
      expect(formatReadingDirection('LeftToRight')).toBe(
        'producerOverview.readingDirection.leftToRight',
      );
      expect(formatReadingDirection(1)).toBe('producerOverview.readingDirection.leftToRight');
      expect(formatReadingDirection('1')).toBe('producerOverview.readingDirection.leftToRight');
    });

    it('không còn coi Vertical là hướng đọc', () => {
      expect(formatReadingDirection('Vertical')).toBeNull();
      expect(formatReadingDirection(2)).toBeNull();
    });

    it('cuộn dọc lấy từ readerLayout', () => {
      expect(formatReaderLayout('VerticalScroll')).toBe(
        'producerOverview.readingDirection.vertical',
      );
      expect(formatReaderLayout('Paged')).toBeNull();
      expect(formatReaderLayout(undefined)).toBeNull();
    });

    it('trả về null khi không xác định', () => {
      expect(formatReadingDirection(null)).toBeNull();
      expect(formatReadingDirection(undefined)).toBeNull();
      expect(formatReadingDirection('unknown')).toBeNull();
    });
  });

  describe('isChapterScheduledRelease', () => {
    const fixedNow = new Date('2026-06-01T12:00:00Z').getTime();

    it('trả về true khi publishedAt ở tương lai so với now', () => {
      const chapter: ChapterDto = {
        id: 'c1',
        seriesId: 's1',
        chapterNumber: 1,
        title: 'Ch 1',
        status: 'HandedOffAndPublished',
        publishedAt: '2026-06-02T00:00:00Z',
        createdAt: '2026-01-01T00:00:00Z',
        scenesCount: 0,
        pagesCount: 20,
        versionVector: 1,
      };
      expect(isChapterScheduledRelease(chapter, fixedNow)).toBe(true);
    });

    it('trả về false khi publishedAt ở quá khứ hoặc thiếu', () => {
      const pastChapter: ChapterDto = {
        id: 'c2',
        seriesId: 's1',
        chapterNumber: 2,
        title: 'Ch 2',
        status: 'HandedOffAndPublished',
        publishedAt: '2026-05-31T00:00:00Z',
        createdAt: '2026-01-01T00:00:00Z',
        scenesCount: 0,
        pagesCount: 20,
        versionVector: 1,
      };
      const noPubChapter: ChapterDto = {
        id: 'c3',
        seriesId: 's1',
        chapterNumber: 3,
        title: 'Ch 3',
        status: 'InProduction',
        createdAt: '2026-01-01T00:00:00Z',
        scenesCount: 0,
        pagesCount: 20,
        versionVector: 1,
      };
      expect(isChapterScheduledRelease(pastChapter, fixedNow)).toBe(false);
      expect(isChapterScheduledRelease(noPubChapter, fixedNow)).toBe(false);
    });
  });

  describe('isChapterPhaseUncertain', () => {
    it('trả về true khi status là InProduction, chưa bàn giao và review stats đang tải hoặc lỗi', () => {
      const chapter: ChapterDto = {
        id: 'c1',
        seriesId: 's1',
        chapterNumber: 1,
        title: 'Ch 1',
        status: 'InProduction',
        isHandedOff: false,
        createdAt: '2026-01-01T00:00:00Z',
        scenesCount: 0,
        pagesCount: 20,
        versionVector: 1,
      };
      expect(isChapterPhaseUncertain(chapter, true)).toBe(true);
      expect(isChapterPhaseUncertain(chapter, false)).toBe(false);
    });

    it('trả về false khi đã bàn giao hoặc status khác InProduction', () => {
      const handedOff: ChapterDto = {
        id: 'c2',
        seriesId: 's1',
        chapterNumber: 2,
        title: 'Ch 2',
        status: 'InProduction',
        isHandedOff: true,
        createdAt: '2026-01-01T00:00:00Z',
        scenesCount: 0,
        pagesCount: 20,
        versionVector: 1,
      };
      const approved: ChapterDto = {
        id: 'c3',
        seriesId: 's1',
        chapterNumber: 3,
        title: 'Ch 3',
        status: 'ChapterApproved',
        isHandedOff: false,
        createdAt: '2026-01-01T00:00:00Z',
        scenesCount: 0,
        pagesCount: 20,
        versionVector: 1,
      };
      expect(isChapterPhaseUncertain(handedOff, true)).toBe(false);
      expect(isChapterPhaseUncertain(approved, true)).toBe(false);
    });
  });

  describe('normalizeOverviewChapters', () => {
    const fixedNow = new Date('2026-06-01T12:00:00Z');

    it('chuyển chapter phase published nhưng chưa thật sự phát hành sang postProduction', () => {
      const scheduledChapter = createMockChapterInfo(1, 'published', {
        chapter: {
          id: 'c1',
          seriesId: 's1',
          chapterNumber: 1,
          title: 'Ch 1',
          status: 'HandedOffAndPublished',
          publishedAt: '2026-07-01T00:00:00Z', // tương lai
          isHandedOff: true,
          createdAt: '2026-01-01T00:00:00Z',
          scenesCount: 0,
          pagesCount: 20,
          versionVector: 1,
        },
      });

      const trulyPublishedChapter = createMockChapterInfo(2, 'published', {
        chapter: {
          id: 'c2',
          seriesId: 's1',
          chapterNumber: 2,
          title: 'Ch 2',
          status: 'HandedOffAndPublished',
          publishedAt: '2026-05-01T00:00:00Z', // quá khứ
          isHandedOff: true,
          createdAt: '2026-01-01T00:00:00Z',
          scenesCount: 0,
          pagesCount: 20,
          versionVector: 1,
        },
      });

      const normalized = normalizeOverviewChapters(
        [scheduledChapter, trulyPublishedChapter],
        fixedNow,
      );

      expect(normalized[0].phase).toBe('postProduction');
      expect(normalized[1].phase).toBe('published');
    });
  });
});

describe('tab chương Tổng quan series', () => {
  const readiness = (patch: Record<string, unknown>) => patch as unknown as ChapterReadinessDto;

  it('kịch bản: Đang viết / Đã nộp / Đã chốt theo readiness', () => {
    expect(
      getScriptState(readiness({ script: { scriptStatus: 'Draft', isScriptFrozen: false } })),
    ).toBe('draft');
    expect(
      getScriptState(readiness({ script: { scriptStatus: 'InReview', isScriptFrozen: false } })),
    ).toBe('inReview');
    expect(
      getScriptState(readiness({ script: { scriptStatus: 'InReview', isScriptFrozen: true } })),
    ).toBe('frozen');
  });

  it('Bible còn phải chốt = cần - đã sẵn sàng, không âm', () => {
    expect(getBibleRemaining(readiness({ bible: { requiredTotal: 5, readyCount: 3 } }))).toBe(2);
    expect(getBibleRemaining(readiness({ bible: { requiredTotal: 2, readyCount: 4 } }))).toBe(0);
  });

  it('trang xong công đoạn đầu lấy theo stageOrder, trang xong hết lấy completedPages', () => {
    const p = getProductionPageProgress(
      readiness({
        production: {
          totalPages: 10,
          completedPages: 2,
          stages: [
            { stageName: 'Ink', stageOrder: 2, approvedTasks: 2 },
            { stageName: 'Pencil', stageOrder: 1, approvedTasks: 12 },
          ],
        },
      }),
    );
    expect(p).toEqual({ firstStage: { name: 'Pencil', done: 10 }, allDone: 2, totalPages: 10 });
    expect(
      getProductionPageProgress(
        readiness({ production: { totalPages: 0, completedPages: 0, stages: [] } }),
      ).firstStage,
    ).toBeNull();
  });

  it('nghiệm thu: chờ Producer chốt / đã chốt chờ bàn giao / đã bàn giao', () => {
    expect(getAcceptanceState(createMockChapterInfo(1, 'postProduction', { locked: false }))).toBe(
      'waitingProducer',
    );
    expect(getAcceptanceState(createMockChapterInfo(1, 'postProduction', { locked: true }))).toBe(
      'approvedWaitingHandoff',
    );
    const handed = createMockChapterInfo(1, 'postProduction', { locked: true });
    handed.chapter = { ...handed.chapter, isHandedOff: true };
    expect(getAcceptanceState(handed)).toBe('handedOff');
  });
});
