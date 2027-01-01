import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { translate } from '@/lib/i18n';
import { getApiErrorMessage } from '@/lib/api-error';

export const REFRESH_TOKEN_KEY = 'refreshToken';

/**
 * Xóa sạch token cũ trong localStorage khi khởi động (chuyển sang cookie HttpOnly pf_access và pf_refresh).
 */
export function clearLegacyTokens() {
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    // Tạm thời KHÔNG xoá token trong localStorage vì nếu cookie bị lỗi (CORS, SameSite),
    // chúng ta vẫn cần token làm fallback để tránh bị văng đăng nhập khi tải lại trang.
    localStorage.removeItem('jwt_token');
    // localStorage.removeItem(REFRESH_TOKEN_KEY);
  }
}

// Chạy dọn dẹp token legacy ngay khi module được nạp
clearLegacyTokens();

/**
 * Mức chờ của web (TASK-98.10), đều trên mức máy chủ (BE 30 s, AI ảnh 100 s, REPORT §2.3).
 * Upload và tải file không đặt tổng thời gian: tệp lớn trên mạng chậm vẫn chạy được.
 */
export const REQUEST_TIMEOUT_MS = 40_000;
export const AI_TIMEOUT_MS = 120_000;
/**
 * Kiên chốt 2026-12-30: chỉ các route gọi model mới được chờ lâu, liệt kê từng route thay vì đoán theo từ khoá.
 * Khớp danh sách miễn ở BE (`ApiErrorPipeline.LongActions`, controller AiAgents và AiImageDrafts).
 */
const AI_ROUTES = [
  /\/ai\/(workflows\/run|thumbnail|copilot(\/[\w-]+)?|bible\/entries\/[^/]+\/stub-draft)$/,
  /\/story\/chapters\/[^/]+\/summary\/draft$/,
  /\/ai-image-drafts(\/(patch|preview|batch|[^/]+\/(regenerate|check-consistency)))?$/,
  /\/pages\/[^/]+\/ai-review$/,
  /\/editions\/[^/]+\/(auto-translate|pages\/[^/]+\/suggestions\/[^/]+(\/sfx)?)$/,
  /\/(consistency-check|visual-consistency-check|split-artwork|visual-continuity|check-image-consistency)$/,
  /(^|\/)translations\/translate$/,
];

/** Nhóm của request: chỉ đổi khi người gọi chưa tự đặt `timeout`. */
export function timeoutFor(config: { data?: unknown; responseType?: string; url?: string }) {
  if (config.data instanceof FormData || config.responseType === 'blob') return 0;
  const path = (config.url ?? '').split('?')[0];
  if (AI_ROUTES.some((route) => route.test(path))) return AI_TIMEOUT_MS;
  return REQUEST_TIMEOUT_MS;
}

const axiosClient = axios.create({
  baseURL:
    import.meta.env.VITE_API_URL ||
    import.meta.env.VITE_API_BASE_URL ||
    'http://localhost:5044/api',
  timeout: REQUEST_TIMEOUT_MS,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  },
});

// 401 ở các endpoint này là lỗi nghiệp vụ (sai mật khẩu, sai mã...), không phải hết phiên → không refresh / không đăng xuất
const AUTH_ENDPOINTS =
  /\/Auth\/(login|register|verify-email|verify-2fa|external-login|forgot-password|reset-password|resend-verification|refresh|logout)/i;

// Cần đăng nhập và còn đòi nhập lại mật khẩu / mã: 401 kèm message là nhập sai, 401 rỗng mới là access token hết hạn
const REAUTH_ENDPOINTS = /\/Auth\/(change-password|disable-2fa|2fa\/recovery-codes)/i;

// Các endpoint công khai (AllowAnonymous) như catalog, preview reader... không yêu cầu đăng nhập và không bị chặn khi sessionEnded
const PUBLIC_ENDPOINTS = /(?:^|\/)(catalog|preview)(\/|$)/i;

type RetriableConfig = InternalAxiosRequestConfig & { _retry?: boolean };

// Đã hết phiên (refresh bị từ chối): chặn các request khác để không lần lượt báo 401, chỉ phát sự kiện một lần.
// Mọi endpoint BE cấp cookie phiên mới (AuthController.AuthOk) sẽ mở lại, kể cả verify-email: đăng ký xong nhập PIN là đăng nhập luôn.
let sessionEnded = false;
const SESSION_RESTORE_ENDPOINTS = /\/Auth\/(login|refresh|verify-2fa|verify-email|external-login)/i;

export function resetSessionEnded() {
  sessionEnded = false;
}

export function clearSession() {
  const alreadyEnded = sessionEnded;
  sessionEnded = true;
  clearLegacyTokens();
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    // Chỉ coi là hết phiên nếu trước đó ĐÃ TỪNG có phiên làm việc thật (có cờ pf_has_session, user, role hoặc token)
    const token = localStorage.getItem('token');
    const hadSession = Boolean(
      localStorage.getItem('pf_has_session') === 'true' ||
      localStorage.getItem('user') ||
      localStorage.getItem('userRole') ||
      token ||
      localStorage.getItem(REFRESH_TOKEN_KEY),
    );
    // Phiên đã kết thúc: bỏ cả token fallback trong localStorage
    localStorage.removeItem('token');
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem('user');
    localStorage.removeItem('userRole');
    localStorage.removeItem('activeWorkspace');
    localStorage.removeItem('workspaceRole');
    localStorage.removeItem('activeProject');
    localStorage.removeItem('pf_has_session');
    if (!alreadyEnded && hadSession) {
      // Trang đăng nhập đọc cờ này để nói lý do ngay trong hộp đăng nhập (TASK-98.6)
      sessionStorage.setItem(SESSION_EXPIRED_FLAG, '1');
      window.dispatchEvent(new CustomEvent('auth:unauthorized', { detail: { hadSession: true } }));
    }
  }
}

/**
 * storeRefreshToken được giữ cho tương thích ngược nhưng không lưu vào localStorage
 * (refresh token được lưu an toàn trong cookie HttpOnly pf_refresh do BE cấp).
 */
export function storeRefreshToken(_data?: { refreshToken?: string | null } | null | undefined) {
  // Không lưu refreshToken vào localStorage nữa
}

export const SESSION_EXPIRED_FLAG = 'pf_session_expired';

let refreshing: Promise<string | null> | null = null;

async function doRefresh(): Promise<string | null> {
  try {
    // Dùng axios trần (không interceptor) để tránh vòng lặp refresh
    // Không gửi body, BE đọc cookie HttpOnly pf_refresh (bắt buộc header X-Requested-With và withCredentials)
    const { data } = await axios.post(
      `${axiosClient.defaults.baseURL}/Auth/refresh`,
      {},
      {
        withCredentials: true,
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
        },
      },
    );
    sessionEnded = false;
    return (data?.token as string) ?? 'ok';
  } catch (error) {
    // Chỉ khi máy chủ từ chối refresh token (401/403) mới hết phiên. 429, 5xx, mất mạng, hết giờ: giữ phiên (TASK-98.6).
    const status = axios.isAxiosError(error) ? error.response?.status : undefined;
    if (status === 401 || status === 403) clearSession();
    return null;
  }
}

/** Đổi refresh token lấy access token mới qua cookie HttpOnly. Nhiều request 401 cùng lúc chỉ gọi /Auth/refresh một lần. */
export function refreshAccessToken(): Promise<string | null> {
  refreshing ??= doRefresh().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

// Interceptor để tự động gắn header X-Requested-With và withCredentials
axiosClient.interceptors.request.use(
  (config) => {
    // Hết phiên rồi thì huỷ các request cần đăng nhập (tránh chuỗi 401 notifications, workspace...)
    // Ngoại lệ: Auth endpoints, Public endpoints (catalog, preview)
    if (
      sessionEnded &&
      !AUTH_ENDPOINTS.test(config.url ?? '') &&
      !PUBLIC_ENDPOINTS.test(config.url ?? '')
    ) {
      return Promise.reject(new axios.CanceledError(translate('shared.api.sessionEnded')));
    }

    // Tránh bị duplicate /api/api khi url đầu vào đã có tiền tố /api
    if (config.url) {
      if (config.url.startsWith('/api/')) {
        config.url = config.url.substring(4);
      } else if (config.url.startsWith('api/')) {
        config.url = config.url.substring(3);
      } else if (config.url.includes('/api/api/')) {
        config.url = config.url.replace(/\/api\/api\//g, '/api/');
      }
    }

    if (config.timeout === REQUEST_TIMEOUT_MS) config.timeout = timeoutFor(config);

    config.withCredentials = true;
    if (config.headers) {
      if (!config.headers['X-Requested-With']) {
        config.headers['X-Requested-With'] = 'XMLHttpRequest';
      }
      // Token fallback trong localStorage khi cookie HttpOnly bị chặn (CORS, SameSite)
      const token = localStorage.getItem('token') || localStorage.getItem('jwt_token');
      if (token && !config.headers.Authorization) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  },
);

/**
 * File vượt giới hạn upload: Backend trả FILE_TOO_LARGE (413), máy chủ web có thể trả 413 không kèm nội dung.
 * Đổi nội dung lỗi sang câu theo ngôn ngữ đang dùng để mọi service hiển thị giống nhau.
 */
function localizeFileTooLarge(error: AxiosError) {
  const response = error.response;
  if (!response) return;
  const data = (response.data && typeof response.data === 'object' ? response.data : {}) as Record<
    string,
    unknown
  >;
  if (response.status !== 413 && data.code !== 'FILE_TOO_LARGE') return;
  const message = translate('errors.FILE_TOO_LARGE');
  response.data = { ...data, code: 'FILE_TOO_LARGE', error: message, message };
}

/** Tải file (`responseType: 'blob'`) nhận lỗi JSON dưới dạng Blob: đọc ra để biết mã và câu (F4). */
async function readBlobError(error: AxiosError) {
  const data = error.response?.data;
  if (!(data instanceof Blob) || !/json/i.test(data.type)) return;
  try {
    error.response!.data = JSON.parse(await data.text());
  } catch {
    // Không phải JSON hợp lệ: giữ Blob, câu lỗi đi theo mã HTTP
  }
}

axiosClient.interceptors.response.use(
  (response) => {
    if (SESSION_RESTORE_ENDPOINTS.test(response.config?.url ?? '')) sessionEnded = false;
    return response;
  },
  async (error: AxiosError) => {
    await readBlobError(error);
    localizeFileTooLarge(error);
    // Mọi nơi hiện `err.message` đều nhận câu đã dịch, không phải "Request failed with status code 409".
    if (!axios.isCancel(error)) error.message = getApiErrorMessage(error);
    const original = error.config as RetriableConfig | undefined;
    if (
      error.response?.status !== 401 ||
      !original ||
      AUTH_ENDPOINTS.test(original.url ?? '') ||
      (REAUTH_ENDPOINTS.test(original.url ?? '') &&
        (error.response.data as { message?: string } | undefined)?.message) ||
      PUBLIC_ENDPOINTS.test(original.url ?? '')
    ) {
      return Promise.reject(error);
    }

    // Phiên đã kết thúc: không thử refresh lại cho từng request đang bay
    if (sessionEnded) {
      return Promise.reject(error);
    }

    // Access token (60 phút, Jwt__AccessTokenMinutes) hết hạn: thử đổi refresh token qua cookie HttpOnly một lần rồi gửi lại request
    if (!original._retry) {
      original._retry = true;
      const newToken = await refreshAccessToken();
      if (newToken) {
        original.withCredentials = true;
        if (original.headers) {
          original.headers['X-Requested-With'] = 'XMLHttpRequest';
          if (newToken !== 'ok') {
            original.headers.Authorization = `Bearer ${newToken}`;
          }
        }
        return axiosClient(original);
      }
      return Promise.reject(error); // refreshAccessToken đã dọn phiên nếu refresh bị từ chối
    }

    // Đã thử refresh mà vẫn 401 → hết phiên
    clearSession();
    return Promise.reject(error);
  },
);

export default axiosClient;
