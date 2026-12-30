import axios from 'axios';
import { translate } from '@/lib/i18n';

interface ApiErrorResponse {
  code?: string;
  error?: string;
  message?: string;
  details?: unknown;
  errorDetails?: { blockedReason?: string };
}

/** Mã gộp nhiều lý do: câu cụ thể của Backend phải thắng câu chung của mã. */
const GENERIC_CODES = new Set([
  'CONFLICT',
  'FORBIDDEN',
  'NOT_FOUND',
  'VALIDATION_FAILED',
  'AI_QUOTA_EXCEEDED',
  // Câu Backend có con số cụ thể
  'INSUFFICIENT_STUDIO_RESOURCES',
  'STUDIO_LIMIT_REACHED',
]);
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

const WRITE_METHODS = new Set(['post', 'put', 'patch', 'delete']);

/**
 * Hết giờ (web tự dừng, hoặc máy chủ trả 504/REQUEST_TIMEOUT) khác mất mạng. Thao tác ghi có thể đã xong
 * ở máy chủ, nên câu nhắc kiểm tra trước khi gửi lại (TASK-98.10).
 */
function timeoutMessage(error: unknown): string | undefined {
  if (!axios.isAxiosError(error)) return undefined;
  const clientTimeout =
    !error.response && (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT');
  const serverTimeout =
    error.response?.status === 504 ||
    (error.response?.data as ApiErrorResponse | undefined)?.code === 'REQUEST_TIMEOUT';
  if (!clientTimeout && !serverTimeout) return undefined;
  const isWrite = WRITE_METHODS.has((error.config?.method ?? 'get').toLowerCase());
  return translate(isWrite ? 'errors.REQUEST_TIMEOUT_WRITE' : 'errors.REQUEST_TIMEOUT');
}

export function getApiErrorMessage(error: unknown, fallbackKey = 'common.errors.unknown'): string {
  const timedOut = timeoutMessage(error);
  if (timedOut) return timedOut;
  // Không có phản hồi: mất mạng hoặc máy chủ không trả lời. Chữ gốc của axios ("Network Error") là tiếng Anh kỹ thuật.
  if (axios.isAxiosError(error) && !error.response && !axios.isCancel(error)) {
    return translate('errors.NETWORK_UNREACHABLE');
  }
  if (axios.isAxiosError(error) && error.response?.data) {
    const fromBody = messageFromBody(error.response.data as ApiErrorResponse);
    if (fromBody) return fromBody;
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

/** Câu từ thân lỗi của máy chủ: mã có bản dịch, hoặc câu cụ thể của Backend. Không có thì undefined. */
function messageFromBody(data: ApiErrorResponse): string | undefined {
  if (!data || typeof data !== 'object') return undefined;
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
  return readableServerMessage(data);
}

/**
 * Câu lỗi cho tầng service (TASK-98.9, F1). Mất mạng, hết giờ, 5xx, 429 và lỗi có mã hay câu của máy chủ
 * nói đúng nguyên nhân; 4xx trống thì dùng câu của màn gọi (vd "Không thể lưu kịch bản.").
 */
export function getServiceErrorMessage(error: unknown, defaultMsg: string): string {
  if (axios.isCancel(error)) return defaultMsg;
  const timedOut = timeoutMessage(error);
  if (timedOut) return timedOut;
  const response = (error as { response?: { status: number; data?: unknown } } | null)?.response;
  if (!response) {
    return axios.isAxiosError(error) ? translate('errors.NETWORK_UNREACHABLE') : defaultMsg;
  }
  const fromBody = messageFromBody(response.data as ApiErrorResponse);
  if (fromBody) return fromBody;
  if (response.status >= 500) return translate('errors.INTERNAL_SERVER_ERROR');
  if (response.status === 429) return translate('errors.RATE_LIMIT_EXCEEDED');
  return defaultMsg;
}

function hasErrorCode(error: unknown, code: string): boolean {
  const e = error as {
    code?: unknown;
    data?: { code?: unknown };
    response?: { data?: { code?: unknown } };
  } | null;
  return e?.code === code || e?.data?.code === code || e?.response?.data?.code === code;
}

/** Người khác vừa đổi dữ liệu: chỉ lỗi này mới bảo người dùng tải lại. Các 409 khác tải lại không giúp được. */
export const isStaleDataError = (error: unknown) => hasErrorCode(error, 'STALE_DATA');

/** BC-03: trang đã duyệt, phải mở lại trang (Editor/Producer) trước khi sửa. BE trả 409 với code PAGE_APPROVED. */
export const isPageApprovedError = (error: unknown) => hasErrorCode(error, 'PAGE_APPROVED');

/** UHC-C1: trang đang chờ duyệt, mọi vai trò không được sửa canvas/panel/element cho đến khi trả về. BE trả 409 với code PAGE_AWAITING_REVIEW. */
export const isPageAwaitingReviewError = (error: unknown) =>
  hasErrorCode(error, 'PAGE_AWAITING_REVIEW');

export interface SubmissionChangedPage {
  pageId: string;
  pageNumber: number;
  submittedVersion?: number;
  currentVersion?: number;
}

/** UHC-C2: canvas đã thay đổi kể từ lần nộp đang duyệt. BE trả 409 với code SUBMISSION_CANVAS_CHANGED. */
export const isSubmissionCanvasChangedError = (error: unknown) =>
  hasErrorCode(error, 'SUBMISSION_CANVAS_CHANGED');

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
