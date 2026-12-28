import axios from 'axios';
import { translate } from '@/lib/i18n';

interface ApiErrorResponse {
  code?: string;
  error?: string;
  message?: string;
  details?: unknown;
  errorDetails?: { blockedReason?: string };
}

/** Mã theo loại lỗi, không nói được lý do: câu cụ thể của Backend phải thắng câu chung của mã. */
const GENERIC_CODES = new Set(['CONFLICT', 'FORBIDDEN', 'NOT_FOUND', 'VALIDATION_FAILED']);
const RAW_ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** Câu của Backend đọc được cho người dùng; câu chứa mã ID thì bỏ để dùng câu chung. */
function readableServerMessage(data: ApiErrorResponse): string | undefined {
  return [data.error, data.message].find(
    (text): text is string =>
      typeof text === 'string' && Boolean(text.trim()) && !RAW_ID.test(text),
  );
}

/**
 * Plan 41: 409 `WORK_CONFLICT` nói theo lý do chặn (`errorDetails.blockedReason`), để giao diện
 * tiếng Anh không hiện câu tiếng Việt của BE. Không phải lỗi này thì trả null.
 */
export function workConflictText(
  data?: { code?: unknown; errorDetails?: { blockedReason?: unknown } } | null,
): string | null {
  if (data?.code === 'REVIEWER_LOCKED_CHAPTER') {
    return translate('errors.WORK_CONFLICT_REVIEWER_LOCKED_CHAPTER');
  }
  if (data?.code !== 'WORK_CONFLICT') return null;
  if (data.errorDetails?.blockedReason === 'REVIEWER_LOCKED_CHAPTER') {
    return translate('errors.WORK_CONFLICT_REVIEWER_LOCKED_CHAPTER');
  }
  return translate(
    data.errorDetails?.blockedReason === 'REVIEWER_LOCKED'
      ? 'errors.WORK_CONFLICT_REVIEWER_LOCKED'
      : 'errors.WORK_CONFLICT_HOLDS_PRODUCTION_WORK',
  );
}

/**
 * AI_QUOTA_EXCEEDED gồm cả hết token, gọi quá nhanh, hết lượt tháng và hàng đợi đầy. Chỉ hết token dùng câu chung;
 * ba trường hợp còn lại giữ câu Backend vì mua token không giải quyết được.
 */
export function getAiQuotaError(serverMessage?: string | null): {
  message: string;
  outOfTokens: boolean;
} {
  const text = serverMessage?.trim() ?? '';
  const outOfTokens = !text || /token/i.test(text);
  return { message: outOfTokens ? translate('errors.AI_QUOTA_EXCEEDED') : text, outOfTokens };
}

/**
 * Trích xuất và bản địa hóa thông báo lỗi từ API response hoặc generic error.
 * 0. Mã chung (CONFLICT, FORBIDDEN…) kèm câu cụ thể của Backend: hiện đúng câu đó.
 * 1. Nếu có `code` từ Backend, ưu tiên tra cứu theo key `errors.${code}` hoặc biến thể `ERR_`.
 * 2. Nếu không có mã hoặc key chưa dịch, fallback về `error.response?.data?.error` hoặc `message`.
 * 3. Cuối cùng fallback về `translate(fallbackKey)`.
 */
const STATUS_KEYS: Record<number, string> = {
  400: 'errors.VALIDATION_FAILED',
  401: 'errors.UNAUTHORIZED',
  403: 'errors.FORBIDDEN',
  404: 'errors.NOT_FOUND',
  409: 'errors.CONFLICT',
  413: 'errors.FILE_TOO_LARGE',
  429: 'errors.RATE_LIMIT_EXCEEDED',
};

export function getApiErrorMessage(error: unknown, fallbackKey = 'common.errors.unknown'): string {
  // Không có phản hồi: mất mạng hoặc máy chủ không trả lời. Chữ gốc của axios ("Network Error") là tiếng Anh kỹ thuật.
  if (axios.isAxiosError(error) && !error.response && !axios.isCancel(error)) {
    return translate('errors.NETWORK_UNREACHABLE');
  }
  if (axios.isAxiosError(error) && error.response?.data) {
    const data = error.response.data as ApiErrorResponse;

    // 1. Kiểm tra mã lỗi máy đọc được (ví dụ ERR_SERIES_NOT_FOUND, NOT_FOUND, CONFLICT)
    if (data.code && typeof data.code === 'string') {
      const code = data.code.trim();
      const backendMessage = readableServerMessage(data);
      if (code === 'AI_QUOTA_EXCEEDED') return getAiQuotaError(backendMessage).message;
      const workConflict = workConflictText(data);
      if (workConflict) return workConflict;
      if (backendMessage && GENERIC_CODES.has(code.replace(/^ERR_/, ''))) return backendMessage;

      const candidateKeys = [
        `errors.${code}`,
        `errors.ERR_${code}`,
        `errors.${code.replace(/^ERR_/, '')}`,
      ];

      for (const k of candidateKeys) {
        const translated = translate(k);
        if (translated && translated !== k) {
          return translated;
        }
      }

      if (backendMessage) {
        return backendMessage;
      }
    }

    // 2. Không có code hoặc code chưa đăng ký: lấy message trực tiếp từ backend nếu có
    const serverMessage = readableServerMessage(data);
    if (serverMessage) return serverMessage;
  }
  // Phản hồi không kèm mã hay lời nhắn: nói theo mã HTTP thay vì "Request failed with status code …".
  if (axios.isAxiosError(error) && error.response) {
    const status = error.response.status;
    const key = STATUS_KEYS[status] ?? (status >= 500 ? 'errors.INTERNAL_SERVER_ERROR' : undefined);
    if (key) return translate(key);
  } else if (error instanceof Error && error.message) {
    return error.message;
  }

  // 3. Fallback cuối cùng theo key chỉ định (hoặc errors.unknown)
  const fallbackTranslation = translate(fallbackKey);
  if (fallbackTranslation && fallbackTranslation !== fallbackKey) {
    return fallbackTranslation;
  }

  return translate('errors.unknown');
}

/** BC-03: trang đã duyệt, phải mở lại trang (Editor/Producer) trước khi sửa. BE trả 409 với code PAGE_APPROVED. */
export function isPageApprovedError(error: unknown): boolean {
  const e = error as {
    code?: unknown;
    data?: { code?: unknown };
    response?: { data?: { code?: unknown } };
  } | null;
  return (
    e?.code === 'PAGE_APPROVED' ||
    e?.data?.code === 'PAGE_APPROVED' ||
    e?.response?.data?.code === 'PAGE_APPROVED'
  );
}

/** UHC-C1: trang đang chờ duyệt, mọi vai trò không được sửa canvas/panel/element cho đến khi trả về. BE trả 409 với code PAGE_AWAITING_REVIEW. */
export function isPageAwaitingReviewError(error: unknown): boolean {
  const e = error as {
    code?: unknown;
    data?: { code?: unknown };
    response?: { data?: { code?: unknown } };
  } | null;
  return (
    e?.code === 'PAGE_AWAITING_REVIEW' ||
    e?.data?.code === 'PAGE_AWAITING_REVIEW' ||
    e?.response?.data?.code === 'PAGE_AWAITING_REVIEW'
  );
}

export interface SubmissionChangedPage {
  pageId: string;
  pageNumber: number;
  submittedVersion?: number;
  currentVersion?: number;
}

/** UHC-C2: canvas đã thay đổi kể từ lần nộp đang duyệt. BE trả 409 với code SUBMISSION_CANVAS_CHANGED. */
export function isSubmissionCanvasChangedError(error: unknown): boolean {
  const e = error as {
    code?: unknown;
    data?: { code?: unknown };
    response?: { data?: { code?: unknown } };
  } | null;
  return (
    e?.code === 'SUBMISSION_CANVAS_CHANGED' ||
    e?.data?.code === 'SUBMISSION_CANVAS_CHANGED' ||
    e?.response?.data?.code === 'SUBMISSION_CANVAS_CHANGED'
  );
}

export function extractSubmissionChangedPages(error: unknown): SubmissionChangedPage[] {
  const e = error as {
    details?: { changedPages?: unknown };
    data?: { details?: { changedPages?: unknown } };
    response?: { data?: { details?: { changedPages?: unknown } } };
  } | null;
  const raw =
    e?.data?.details?.changedPages ??
    e?.response?.data?.details?.changedPages ??
    e?.details?.changedPages;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      pageId: String(item.pageId ?? ''),
      pageNumber: Number(item.pageNumber ?? 0),
      submittedVersion:
        typeof item.submittedVersion === 'number' ? item.submittedVersion : undefined,
      currentVersion: typeof item.currentVersion === 'number' ? item.currentVersion : undefined,
    }))
    .filter((item) => item.pageNumber > 0 || item.pageId.length > 0);
}
