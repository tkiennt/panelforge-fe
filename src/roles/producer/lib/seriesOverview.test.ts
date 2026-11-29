import { describe, it, expect } from 'vitest';
import type { ChapterDto } from '@/services/chapter.service';
import type { TaskGridDto } from '@/types/pipeline';
import type { ProducerChapterInfo } from './chapterProduction';
import {
  calculateInProgressKpi,
  selectPagesDoneChapter,
  calculatePagesDoneKpi,
  calculateOpenCrKpi,
  calculateReaderKpi,
  getRecentPublishedChaptersForChart,
  formatReadingDirection,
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
  describe('trang không có ô và ô đã huỷ (calculatePagesDoneKpi)', () => {
    const targetChapter = createMockChapterInfo(12, 'production');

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

    it('trang có ô InReview hoặc ReworkRequired thì không xong', () => {
      const grid: Partial<TaskGridDto> = {
        pages: [
          { id: 'p1', pageNumber: 1 },
          { id: 'p2', pageNumber: 2 },
        ],
        tasks: [
          // p1: 1 Approved
          {
            id: 't1',
            pipelineStageId: 's1',
            pageId: 'p1',
            status: 'Approved',
            isInputOutdated: false,
            isStartable: false,
            rowVersion: 1,
          },
          // p2: 1 Approved + 1 InReview
          {
            id: 't2',
            pipelineStageId: 's1',
            pageId: 'p2',
            status: 'Approved',
            isInputOutdated: false,
            isStartable: false,
            rowVersion: 1,
          },
          {
            id: 't3',
            pipelineStageId: 's2',
            pageId: 'p2',
            status: 'UnderReview',
            isInputOutdated: false,
            isStartable: false,
            rowVersion: 1,
          },
        ],
      };

      const result = calculatePagesDoneKpi(targetChapter, grid);
      expect(result.donePages).toBe(1);
      expect(result.totalPages).toBe(2);
      expect(result.percent).toBe(50);
    });
  });

  describe('chọn chương cho KPI (selectPagesDoneChapter)', () => {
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

  describe('lượt đọc khi chương trước bằng 0 hoặc thiếu số liệu (calculateReaderKpi)', () => {
    it('ẩn phần trăm so sánh khi chương trước bằng 0 lượt đọc', () => {
      const pub12 = createMockChapterInfo(12, 'published');
      const pub11 = createMockChapterInfo(11, 'published');

      const map = new Map<string | number, number>([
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

      const map = new Map<string | number, number>([['chap-12', 1500]]);

      const res = calculateReaderKpi([pub12, pub11], map);
      expect(res.latestChapterNumber).toBe(12);
      expect(res.views).toBe(1500);
      expect(res.percentChange).toBeNull();
    });

    it('tính phần trăm so sánh dương kèm isPositive = true', () => {
      const pub12 = createMockChapterInfo(12, 'published');
      const pub11 = createMockChapterInfo(11, 'published');

      const map = new Map<string | number, number>([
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

      const map = new Map<string | number, number>([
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

  describe('10 chương gần nhất theo thứ tự cũ đến mới (getRecentPublishedChaptersForChart)', () => {
    it('lấy tối đa 10 chương phát hành gần nhất, xếp từ cũ đến mới', () => {
      const published = Array.from({ length: 15 }, (_, i) =>
        createMockChapterInfo(i + 1, 'published'),
      );

      const statsMap = new Map<string | number, { views: number; revenue?: number }>(
        published.map((c) => [c.chapter.id, { views: c.chapter.chapterNumber * 100 }]),
      );

      const result = getRecentPublishedChaptersForChart(published, statsMap, 10);
      expect(result.length).toBe(10);
      // Chương 6 đến chương 15 (cũ đến mới)
      expect(result[0].chapterNumber).toBe(6);
      expect(result[0].views).toBe(600);
      expect(result[9].chapterNumber).toBe(15);
      expect(result[9].views).toBe(1500);
    });

    it('nếu có ít hơn 10 chương, lấy hết và xếp cũ đến mới', () => {
      const published = [
        createMockChapterInfo(3, 'published'),
        createMockChapterInfo(1, 'published'),
        createMockChapterInfo(2, 'published'),
      ];

      const statsMap = new Map<string | number, { views: number }>([
        ['chap-1', { views: 100 }],
        ['chap-2', { views: 200 }],
        ['chap-3', { views: 300 }],
      ]);

      const result = getRecentPublishedChaptersForChart(published, statsMap, 10);
      expect(result.length).toBe(3);
      expect(result.map((r) => r.chapterNumber)).toEqual([1, 2, 3]);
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
    it('tổng hợp openChangeRequests từ reviewStats', () => {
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

    it('ẩn dispute khi API không có số liệu (null / undefined)', () => {
      const res = calculateOpenCrKpi([], null);
      expect(res.openCount).toBe(0);
      expect(res.disputedCount).toBeNull();
      expect(res.hasDisputedData).toBe(false);
    });
  });

  describe('formatReadingDirection', () => {
    it('nhận RightToLeft hoặc 1', () => {
      expect(formatReadingDirection('RightToLeft')?.defaultVi).toBe('đọc phải sang trái');
      expect(formatReadingDirection(1)?.defaultVi).toBe('đọc phải sang trái');
    });

    it('nhận LeftToRight hoặc 0', () => {
      expect(formatReadingDirection('LeftToRight')?.defaultVi).toBe('đọc trái sang phải');
      expect(formatReadingDirection(0)?.defaultVi).toBe('đọc trái sang phải');
    });

    it('nhận Vertical hoặc 2', () => {
      expect(formatReadingDirection('Vertical')?.defaultVi).toBe('cuộn dọc');
      expect(formatReadingDirection(2)?.defaultVi).toBe('cuộn dọc');
    });

    it('trả về null khi không xác định', () => {
      expect(formatReadingDirection(null)).toBeNull();
      expect(formatReadingDirection(undefined)).toBeNull();
      expect(formatReadingDirection('unknown')).toBeNull();
    });
  });
});
