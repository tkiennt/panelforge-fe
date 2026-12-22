import axios from 'axios';
import { translate } from '@/lib/i18n';

interface ApiErrorResponse {
  code?: string;
  error?: string;
  message?: string;
  details?: unknown;
}

/**
 * Trích xuất và bản địa hóa thông báo lỗi từ API response hoặc generic error.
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
      const candidateKeys = [
        `errors.${code}`,
        `errors.ERR_${code}`,
        `errors.${code.replace(/^ERR_/, '')}`,
      ];

      const backendMessage =
        typeof data.error === 'string' && data.error.trim()
          ? data.error
          : typeof data.message === 'string' && data.message.trim()
            ? data.message
            : undefined;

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
    if (typeof data.error === 'string' && data.error.trim()) {
      return data.error;
    }
    if (typeof data.message === 'string' && data.message.trim()) {
      return data.message;
    }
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
