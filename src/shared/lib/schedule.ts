import { ChapterDto } from '@/services/chapter.service';
import { chapterStatusToPhase, type ChapterProductionPhase } from '@/shared/lib/productionPhase';

export const DAY_MS = 86_400_000;
export const DEFAULT_WINDOW_DAYS = 42;

/**
 * Phân tích chuỗi ngày (YYYY-MM-DD hoặc ISO) thành Date ở 00:00 giờ địa phương.
 */
export function parseScheduleDate(value?: string | null): Date | null {
  if (!value) return null;
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const [, y, m, d] = match;
    const date = new Date(Number(y), Number(m) - 1, Number(d));
    date.setHours(0, 0, 0, 0);
    return date;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  parsed.setHours(0, 0, 0, 0);
  return parsed;
}

export function startOfDay(d: Date): Date {
  const result = new Date(d);
  result.setHours(0, 0, 0, 0);
  return result;
}

/**
 * Tìm thứ Hai của tuần trước so với ngày mốc `now`.
 * Ví dụ: Chủ nhật 29/11/2026 -> Thứ Hai tuần này là 23/11 -> Thứ Hai tuần trước là 16/11/2026.
 */
export function getPreviousWeekMonday(now: Date = new Date()): Date {
  const day = startOfDay(now);
  const dayOfWeek = day.getDay(); // 0 = CN, 1 = T2, ..., 6 = T7
  const daysSinceMonday = (dayOfWeek + 6) % 7; // Mon=0, Tue=1, ..., Sun=6
  const currentWeekMonday = new Date(day.getTime() - daysSinceMonday * DAY_MS);
  return new Date(currentWeekMonday.getTime() - 7 * DAY_MS);
}

export interface TimelineWindow {
  start: Date;
  end: Date;
  weeks: Date[];
  today: Date;
  windowDays: number;
}

/**
 * Tính cửa sổ 42 ngày (6 tuần) bắt đầu từ thứ Hai tuần trước.
 */
export function calculateTimelineWindow(
  now: Date = new Date(),
  windowDays: number = DEFAULT_WINDOW_DAYS,
): TimelineWindow {
  const start = getPreviousWeekMonday(now);
  const end = new Date(start.getTime() + windowDays * DAY_MS);
  const today = startOfDay(now);
  const weeks: Date[] = [];
  for (let i = 0; i < 6; i++) {
    weeks.push(new Date(start.getTime() + i * 7 * DAY_MS));
  }
  return { start, end, weeks, today, windowDays };
}

/**
 * Tính vị trí phần trăm trong cửa sổ timeline, kẹp trong khoảng [0, 100].
 */
export function getTimelinePercent(
  date: Date,
  windowStart: Date,
  windowDays: number = DEFAULT_WINDOW_DAYS,
): number {
  const diffMs = date.getTime() - windowStart.getTime();
  const rawPct = (diffMs / (windowDays * DAY_MS)) * 100;
  return Math.max(0, Math.min(100, rawPct));
}

export interface TimelineBarBounds {
  left: number;
  width: number;
}

/**
 * Tính toạ độ thanh Gantt (left % và width %), kẹp 0–100, rộng tối thiểu 1.5%.
 */
export function getTimelineBarBounds(
  startDate: Date,
  dueDate: Date,
  windowStart: Date,
  windowDays: number = DEFAULT_WINDOW_DAYS,
): TimelineBarBounds {
  const startPct = getTimelinePercent(startDate, windowStart, windowDays);
  const duePct = getTimelinePercent(dueDate, windowStart, windowDays);

  const left = Math.min(startPct, duePct);
  const rawWidth = Math.abs(duePct - startPct);
  const width = Math.max(1.5, Math.min(100 - left, rawWidth));

  return {
    left: Math.round(left * 100) / 100,
    width: Math.round(width * 100) / 100,
  };
}

/**
 * Kiểm tra chương có bị trễ hạn so với ngày mốc `now`.
 */
export function isChapterOverdue(dueDate: Date | null, now: Date = new Date()): boolean {
  if (!dueDate) return false;
  return startOfDay(dueDate).getTime() < startOfDay(now).getTime();
}

/**
 * Kiểm tra chương có sắp đến hạn trong vòng 7 ngày (0 <= due - now <= 7 ngày, chưa trễ).
 */
export function isChapterDueSoon(dueDate: Date | null, now: Date = new Date()): boolean {
  if (!dueDate) return false;
  if (isChapterOverdue(dueDate, now)) return false;
  const diffDays = (startOfDay(dueDate).getTime() - startOfDay(now).getTime()) / DAY_MS;
  return diffDays >= 0 && diffDays <= 7;
}

/**
 * Xác định ngày bắt đầu của chương:
 * MIN startedAt nếu có, không thì createdAt của chương, fallback về (hạn - 21 ngày).
 */
export function getChapterStartDate(
  chapter: Pick<ChapterDto, 'createdAt' | 'targetReleaseDate'>,
  dueDate: Date | null,
): Date {
  const created = parseScheduleDate(chapter.createdAt);
  if (created) return created;

  if (dueDate) {
    return new Date(dueDate.getTime() - 21 * DAY_MS);
  }

  return startOfDay(new Date());
}

export interface FormatWaitTextOptions {
  phase: ChapterProductionPhase;
  openCr?: number;
  waitingReview?: number;
  isLocked?: boolean;
  isHandedOff?: boolean;
  missingConditionsCount?: number;
}

/**
 * Định dạng waitText theo đặc tả §3 P02, P06.
 */
export function formatScheduleWaitText(options: FormatWaitTextOptions): string {
  const {
    phase,
    openCr = 0,
    waitingReview = 0,
    isLocked = false,
    isHandedOff = false,
    missingConditionsCount = 0,
  } = options;

  if (phase === 'preProduction') {
    if (missingConditionsCount > 0) {
      return `Còn ${missingConditionsCount} điều kiện trước khi sản xuất`;
    }
    return 'Sẵn sàng bắt đầu sản xuất';
  }

  if (phase === 'production') {
    return `${openCr} yêu cầu sửa · ${waitingReview} trang chờ duyệt`;
  }

  if (phase === 'postProduction') {
    if (isHandedOff || isLocked) {
      return 'Đã chốt · chờ bàn giao';
    }
    return 'Chờ bạn chốt';
  }

  return '—';
}

export interface AttentionChapterItem {
  seriesId: string;
  seriesName: string;
  chapter: ChapterDto;
  dueDate: Date;
  isOverdue: boolean;
  isDueSoon: boolean;
  phase: ChapterProductionPhase;
  waitText: string;
}

/**
 * Sắp xếp các chương cần chú ý (trễ hoặc <= 7 ngày) theo hạn tăng dần.
 */
export function sortAttentionChapters(items: AttentionChapterItem[]): AttentionChapterItem[] {
  return [...items].sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
}

/**
 * Định dạng ngày dd/MM.
 */
export function formatDayMonth(d: Date): string {
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}`;
}
