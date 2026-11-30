import { describe, it, expect } from 'vitest';
import {
  calculateTimelineWindow,
  getPreviousWeekMonday,
  getTimelinePercent,
  getTimelineBarBounds,
  isChapterOverdue,
  isChapterDueSoon,
  getChapterStartDate,
  formatScheduleWaitText,
  sortAttentionChapters,
  formatDayMonth,
  type AttentionChapterItem,
} from './schedule';
import { ChapterDto } from '@/services/chapter.service';

describe('schedule.ts (P02)', () => {
  // Cố định mốc `now`: Chủ nhật 29/11/2026
  const fixedNow = new Date(2026, 10, 29); // month index 10 is November

  it('calculates 42-day window starting from Monday of previous week with fixed now', () => {
    // 29/11/2026 is Sunday. Current week's Monday is 23/11/2026.
    // Previous week's Monday is 16/11/2026.
    const prevMonday = getPreviousWeekMonday(fixedNow);
    expect(prevMonday.getFullYear()).toBe(2026);
    expect(prevMonday.getMonth()).toBe(10);
    expect(prevMonday.getDate()).toBe(16);

    const window = calculateTimelineWindow(fixedNow);
    expect(window.start.getDate()).toBe(16);
    expect(window.windowDays).toBe(42);
    expect(window.weeks).toHaveLength(6);
    expect(window.weeks[0].getDate()).toBe(16);
    expect(window.weeks[1].getDate()).toBe(23);
    expect(window.weeks[2].getDate()).toBe(30);
    expect(window.today.getDate()).toBe(29);
  });

  it('clamps timeline percentage between 0 and 100', () => {
    const windowStart = new Date(2026, 10, 16);

    // Ngày trước window -> 0%
    const beforeDate = new Date(2026, 10, 10);
    expect(getTimelinePercent(beforeDate, windowStart)).toBe(0);

    // Ngày bắt đầu window -> 0%
    expect(getTimelinePercent(windowStart, windowStart)).toBe(0);

    // Ngày giữa window (21 ngày sau 16/11 là 7/12) -> 50%
    const midDate = new Date(2026, 11, 7);
    expect(getTimelinePercent(midDate, windowStart)).toBe(50);

    // Ngày sau 42 ngày -> 100%
    const afterDate = new Date(2027, 0, 15);
    expect(getTimelinePercent(afterDate, windowStart)).toBe(100);
  });

  it('computes bar bounds with minimum 1.5% width', () => {
    const windowStart = new Date(2026, 10, 16);

    // start == due -> width tối thiểu 1.5%
    const sameDate = new Date(2026, 10, 20);
    const bounds = getTimelineBarBounds(sameDate, sameDate, windowStart);
    expect(bounds.width).toBeGreaterThanOrEqual(1.5);
    expect(bounds.left).toBeGreaterThan(0);
    expect(bounds.left + bounds.width).toBeLessThanOrEqual(100);
  });

  it('correctly classifies overdue and due soon (<= 7 days)', () => {
    // now = 29/11/2026
    const overdueDate = new Date(2026, 10, 28);
    const todayDate = new Date(2026, 10, 29);
    const soonDate3Days = new Date(2026, 11, 2);
    const soonDate7Days = new Date(2026, 11, 6);
    const farDate8Days = new Date(2026, 11, 7);

    // Overdue
    expect(isChapterOverdue(overdueDate, fixedNow)).toBe(true);
    expect(isChapterOverdue(todayDate, fixedNow)).toBe(false);
    expect(isChapterOverdue(soonDate3Days, fixedNow)).toBe(false);
    expect(isChapterOverdue(null, fixedNow)).toBe(false);

    // Due soon (<= 7 days and not overdue)
    expect(isChapterDueSoon(overdueDate, fixedNow)).toBe(false);
    expect(isChapterDueSoon(todayDate, fixedNow)).toBe(true);
    expect(isChapterDueSoon(soonDate3Days, fixedNow)).toBe(true);
    expect(isChapterDueSoon(soonDate7Days, fixedNow)).toBe(true);
    expect(isChapterDueSoon(farDate8Days, fixedNow)).toBe(false);
    expect(isChapterDueSoon(null, fixedNow)).toBe(false);
  });

  it('handles chapters without targetReleaseDate (chương không hạn)', () => {
    expect(isChapterOverdue(null, fixedNow)).toBe(false);
    expect(isChapterDueSoon(null, fixedNow)).toBe(false);

    const chapterWithoutDue: Pick<ChapterDto, 'createdAt' | 'targetReleaseDate'> = {
      createdAt: '2026-11-10T00:00:00Z',
      targetReleaseDate: null,
    };
    const start = getChapterStartDate(chapterWithoutDue, null);
    expect(start.getDate()).toBe(10);
  });

  it('formats schedule wait text according to spec', () => {
    expect(formatScheduleWaitText({ phase: 'preProduction', missingConditionsCount: 2 })).toBe(
      'Còn 2 điều kiện trước khi sản xuất',
    );
    expect(formatScheduleWaitText({ phase: 'preProduction', missingConditionsCount: 0 })).toBe(
      'Sẵn sàng bắt đầu sản xuất',
    );
    expect(formatScheduleWaitText({ phase: 'production', openCr: 4, waitingReview: 3 })).toBe(
      '4 yêu cầu sửa · 3 trang chờ duyệt',
    );
    expect(formatScheduleWaitText({ phase: 'postProduction', isLocked: true })).toBe(
      'Đã chốt · chờ bàn giao',
    );
    expect(formatScheduleWaitText({ phase: 'postProduction', isLocked: false })).toBe(
      'Chờ bạn chốt',
    );
  });

  it('sorts attention chapters by due date ascending', () => {
    const item1: AttentionChapterItem = {
      seriesId: 's1',
      seriesName: 'Series 1',
      chapter: { id: 'c1', chapterNumber: 1 } as ChapterDto,
      dueDate: new Date(2026, 11, 5),
      isOverdue: false,
      isDueSoon: true,
      phase: 'production',
      waitText: 'Đang làm',
    };
    const item2: AttentionChapterItem = {
      seriesId: 's1',
      seriesName: 'Series 1',
      chapter: { id: 'c2', chapterNumber: 2 } as ChapterDto,
      dueDate: new Date(2026, 10, 25), // trễ hơn
      isOverdue: true,
      isDueSoon: false,
      phase: 'production',
      waitText: 'Trễ',
    };
    const item3: AttentionChapterItem = {
      seriesId: 's1',
      seriesName: 'Series 1',
      chapter: { id: 'c3', chapterNumber: 3 } as ChapterDto,
      dueDate: new Date(2026, 11, 2),
      isOverdue: false,
      isDueSoon: true,
      phase: 'preProduction',
      waitText: 'Sẵn sàng',
    };

    const sorted = sortAttentionChapters([item1, item2, item3]);
    expect(sorted.map((x) => x.chapter.id)).toEqual(['c2', 'c3', 'c1']);
  });

  it('formats day and month as dd/MM', () => {
    expect(formatDayMonth(new Date(2026, 10, 5))).toBe('05/11');
    expect(formatDayMonth(new Date(2026, 11, 25))).toBe('25/12');
  });
});
