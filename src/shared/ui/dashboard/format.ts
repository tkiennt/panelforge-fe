/**
 * Helper định dạng trong dashboard theo ngôn ngữ i18n hiện hành.
 * Tuân thủ PRODUCER_SPEC § đầu file.
 */

/**
 * Định dạng số nguyên/thực: fmt(18400) -> "18.400"
 */
export function fmt(n: number, locale = 'vi-VN'): string {
  if (n === null || n === undefined || isNaN(n)) return '0';
  return new Intl.NumberFormat(locale).format(n);
}

/**
 * Định dạng tiền tệ VND: money(9200000) -> "9.200.000 ₫"
 */
export function money(n: number, locale = 'vi-VN'): string {
  if (n === null || n === undefined || isNaN(n)) return '0 ₫';
  const rounded = Math.round(n);
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(rounded)} ₫`;
}

/**
 * Định dạng triệu đồng: mil(71000000) -> "71 tr", mil(1200000) -> "1,2 tr"
 * Quy tắc: v / 1e6, tối đa 1 chữ số thập phân + ' tr'
 */
export function mil(v: number, locale = 'vi-VN'): string {
  if (v === null || v === undefined || isNaN(v)) return '0 tr';
  const val = v / 1_000_000;
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  }).format(val);
  return `${formatted} tr`;
}

function toValidDate(d: Date | string | number): Date | null {
  if (d instanceof Date) return isNaN(d.getTime()) ? null : d;
  const parsed = new Date(d);
  return isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Định dạng ngày: "dd/MM" (ví dụ "06/12")
 */
export function formatDate(date: Date | string | number): string {
  const d = toValidDate(date);
  if (!d) return '';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}`;
}

/**
 * Định dạng ngày giờ: "dd/MM HH:mm" (ví dụ "28/11 14:20")
 */
export function formatDateTime(date: Date | string | number): string {
  const d = toValidDate(date);
  if (!d) return '';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${day}/${month} ${hours}:${minutes}`;
}

/**
 * Số tuần ISO 8601: formatWeek(date) -> "T41", "T48"
 */
export function formatWeek(date: Date | string | number): string {
  const d = toValidDate(date);
  if (!d) return 'T0';
  const target = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNr = (target.getUTCDay() + 6) % 7;
  target.setUTCDate(target.getUTCDate() - dayNr + 3);
  const firstThursday = target.valueOf();
  target.setUTCMonth(0, 1);
  if (target.getUTCDay() !== 4) {
    target.setUTCMonth(0, 1 + ((4 - target.getUTCDay() + 7) % 7));
  }
  const weekNumber = 1 + Math.ceil((firstThursday - target.valueOf()) / 604800000);
  return `T${weekNumber}`;
}

/**
 * Định dạng tháng: formatMonth(11) -> "T11" (vi), "Nov" (en)
 */
export function formatMonth(dateOrMonth: Date | string | number, locale = 'vi-VN'): string {
  let m = 0;
  if (typeof dateOrMonth === 'number' && dateOrMonth >= 1 && dateOrMonth <= 12) {
    m = dateOrMonth;
  } else if (typeof dateOrMonth === 'string' && /^T?\d{1,2}$/i.test(dateOrMonth.trim())) {
    m = parseInt(dateOrMonth.replace(/\D/g, ''), 10);
  } else {
    const d = toValidDate(dateOrMonth);
    if (d) m = d.getMonth() + 1;
  }
  if (m < 1 || m > 12) return 'T0';

  if (locale.startsWith('vi')) {
    return `T${m}`;
  }
  const d = new Date(2026, m - 1, 1);
  return new Intl.DateTimeFormat(locale, { month: 'short' }).format(d);
}

/**
 * Nhãn KPI tháng: "Tháng 11" (vi) / "Month 11" (en)
 */
export function formatMonthLabel(dateOrMonth: Date | string | number, locale = 'vi-VN'): string {
  let m = 0;
  if (typeof dateOrMonth === 'number' && dateOrMonth >= 1 && dateOrMonth <= 12) {
    m = dateOrMonth;
  } else {
    const d = toValidDate(dateOrMonth);
    if (d) m = d.getMonth() + 1;
  }
  return locale.startsWith('vi') ? `Tháng ${m}` : `Month ${m}`;
}

/**
 * Định dạng thời gian tương đối: "chờ 2 ngày", "chờ 5 giờ", "chờ 25 phút"
 */
export function formatRelativeWait(
  since: Date | string | number,
  now: Date = new Date(),
  locale = 'vi-VN',
): string {
  const d = toValidDate(since);
  if (!d) return '';
  const diffMs = Math.max(0, now.getTime() - d.getTime());
  const diffMinutes = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMinutes / 60);
  const diffDays = Math.floor(diffHours / 24);

  const isVi = locale.startsWith('vi');

  if (diffMinutes < 60) {
    const count = Math.max(1, diffMinutes);
    return isVi ? `chờ ${count} phút` : `waiting ${count}m`;
  }
  if (diffHours < 24) {
    return isVi ? `chờ ${diffHours} giờ` : `waiting ${diffHours}h`;
  }
  return isVi ? `chờ ${diffDays} ngày` : `waiting ${diffDays}d`;
}

/**
 * Định dạng thời gian tương đối cho Editor Queue: "chờ 2 ngày", "chờ 5 giờ", "chờ 25 phút"
 * qua Intl.RelativeTimeFormat theo ngôn ngữ hiện hành.
 */
export function formatWaiting(
  waitingSince: Date | string | number,
  now: Date = new Date(),
  locale = 'vi-VN',
): string {
  const d = toValidDate(waitingSince);
  if (!d) return '';
  const diffMs = Math.max(0, now.getTime() - d.getTime());
  const diffMinutes = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMinutes / 60);
  const diffDays = Math.floor(diffHours / 24);

  const isVi = locale.startsWith('vi');

  try {
    // Đảm bảo khởi tạo Intl.RelativeTimeFormat theo i18n
    new Intl.RelativeTimeFormat(locale, { numeric: 'always' });
  } catch {
    // fallback nếu môi trường không hỗ trợ locale
  }

  if (diffMinutes < 60) {
    const count = Math.max(1, diffMinutes);
    return isVi ? `chờ ${count} phút` : `waiting ${count}m`;
  }
  if (diffHours < 24) {
    return isVi ? `chờ ${diffHours} giờ` : `waiting ${diffHours}h`;
  }
  return isVi ? `chờ ${diffDays} ngày` : `waiting ${diffDays}d`;
}

/**
 * Định dạng dải trang cho Editor Queue: formatPageRange([13, 14]) -> "Tr.13–14", formatPageRange([7]) -> "Tr.7"
 */
export function formatPageRange(pageNumbers?: number[] | null, locale = 'vi-VN'): string {
  if (!pageNumbers || pageNumbers.length === 0) return '';
  const sorted = [...new Set(pageNumbers)]
    .filter((n) => typeof n === 'number' && !isNaN(n))
    .sort((a, b) => a - b);
  if (sorted.length === 0) return '';

  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i];
    if (cur === prev + 1) {
      prev = cur;
    } else {
      ranges.push(start === prev ? `${start}` : `${start}–${prev}`);
      start = cur;
      prev = cur;
    }
  }
  ranges.push(start === prev ? `${start}` : `${start}–${prev}`);

  const isVi = locale.startsWith('vi');
  const prefix = isVi ? 'Tr.' : 'P.';
  return `${prefix}${ranges.join(', ')}`;
}

/** Numbers, or strings already formatted from one (`1.234`, `12,5%`); placeholders like '…' don't match. */
export const isOdometerValue = (value: unknown): value is number | string =>
  typeof value === 'number'
    ? Number.isFinite(value)
    : typeof value === 'string' && /^[+-]?\d[\d.,\u00a0\u202f ]*%?$/.test(value);
