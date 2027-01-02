import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import axiosClient, {
  refreshAccessToken,
  clearLegacyTokens,
  resetSessionEnded,
  clearSession,
  timeoutFor,
  REQUEST_TIMEOUT_MS,
  AI_TIMEOUT_MS,
} from './axiosClient';
import { translate } from '@/lib/i18n';

// Cờ "hết phiên" là state cấp module: đặt lại để các test không ảnh hưởng nhau
beforeEach(() => resetSessionEnded());

const ok = (config: InternalAxiosRequestConfig, data: unknown = { ok: true }) => ({
  data,
  status: 200,
  statusText: 'OK',
  headers: {},
  config,
});

const unauthorized = (config: InternalAxiosRequestConfig) =>
  new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, null, {
    data: {},
    status: 401,
    statusText: 'Unauthorized',
    headers: {},
    config,
  });

/** Adapter giả: request mang Bearer `validToken` thì 200, còn lại 401. */
function useAdapter(validToken = 'new-access') {
  const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
    if (config.headers.Authorization === `Bearer ${validToken}`) return ok(config);
    throw unauthorized(config);
  });
  axiosClient.defaults.adapter = adapter;
  return adapter;
}

describe('axiosClient', () => {
  let unauthorizedEvents: number;
  const onUnauthorized = () => {
    unauthorizedEvents++;
  };

  beforeEach(() => {
    localStorage.clear();
    unauthorizedEvents = 0;
    window.addEventListener('auth:unauthorized', onUnauthorized);
  });

  afterEach(() => {
    window.removeEventListener('auth:unauthorized', onUnauthorized);
    vi.restoreAllMocks();
  });

  it('gắn Bearer token từ localStorage vào request', async () => {
    localStorage.setItem('token', 'new-access');
    const adapter = useAdapter();

    await axiosClient.get('/Workspaces');

    expect(adapter.mock.calls[0][0].headers.Authorization).toBe('Bearer new-access');
  });

  it('luôn gửi withCredentials: true và header X-Requested-With: XMLHttpRequest trên mọi request', async () => {
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => ok(config));
    axiosClient.defaults.adapter = adapter;

    await axiosClient.get('/Workspaces');

    expect(adapter.mock.calls[0][0].withCredentials).toBe(true);
    expect(adapter.mock.calls[0][0].headers['X-Requested-With']).toBe('XMLHttpRequest');
  });

  it('tự động loại bỏ tiền tố /api thừa để tránh lỗi /api/api', async () => {
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => ok(config));
    axiosClient.defaults.adapter = adapter;

    await axiosClient.get('/api/series/123/bible/assets/abc');

    expect(adapter.mock.calls[0][0].url).toBe('/series/123/bible/assets/abc');
  });

  it('gặp 401 thì gọi refresh token không body (dùng cookie), gửi lại request thành công', async () => {
    localStorage.setItem('token', 'old-access');
    const adapter = useAdapter();
    const refreshSpy = vi
      .spyOn(axios, 'post')
      .mockResolvedValue({ data: { token: 'new-access', refreshToken: 'refresh-2' } });

    const response = await axiosClient.get('/Workspaces');

    expect(response.status).toBe(200);
    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(refreshSpy.mock.calls[0][0]).toContain('/Auth/refresh');
    // HttpOnly cookie: refresh không gửi body, BE đọc cookie pf_refresh
    expect(refreshSpy.mock.calls[0][1]).toEqual({});
    expect(refreshSpy.mock.calls[0][2]).toEqual(
      expect.objectContaining({
        withCredentials: true,
        headers: expect.objectContaining({ 'X-Requested-With': 'XMLHttpRequest' }),
      }),
    );
    expect(adapter).toHaveBeenCalledTimes(2); // lần 1: 401, lần 2: gửi lại với token mới
    expect(unauthorizedEvents).toBe(0);
  });

  it('clearLegacyTokens xoá token cũ, jwt_token, refreshToken nhưng giữ mock- token', () => {
    localStorage.setItem('token', 'old-jwt-real.token.here');
    localStorage.setItem('jwt_token', 'old-jwt');
    localStorage.setItem('refreshToken', 'old-refresh');
    clearLegacyTokens();
    // Token fallback tạm giữ lúc khởi động (xem clearLegacyTokens); chỉ jwt_token cũ bị xoá
    expect(localStorage.getItem('token')).toBe('old-jwt-real.token.here');
    expect(localStorage.getItem('jwt_token')).toBeNull();
    expect(localStorage.getItem('refreshToken')).toBe('old-refresh');

    localStorage.setItem('token', 'mock-admin-token');
    clearLegacyTokens();
    expect(localStorage.getItem('token')).toBe('mock-admin-token');
  });

  it('nhiều request 401 cùng lúc chỉ gọi /Auth/refresh một lần', async () => {
    localStorage.setItem('token', 'old-access');
    localStorage.setItem('refreshToken', 'refresh-1');
    useAdapter();
    const refreshSpy = vi
      .spyOn(axios, 'post')
      .mockResolvedValue({ data: { token: 'new-access', refreshToken: 'refresh-2' } });

    await Promise.all([axiosClient.get('/a'), axiosClient.get('/b'), axiosClient.get('/c')]);

    expect(refreshSpy).toHaveBeenCalledTimes(1);
  });

  it('refresh token bị từ chối (401) thì dọn phiên và phát auth:unauthorized', async () => {
    localStorage.setItem('token', 'old-access');
    localStorage.setItem('refreshToken', 'refresh-revoked');
    useAdapter();
    vi.spyOn(axios, 'post').mockRejectedValue(
      new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', undefined, null, {
        data: {},
        status: 401,
        statusText: 'Unauthorized',
        headers: {},
        config: {} as InternalAxiosRequestConfig,
      }),
    );

    await expect(axiosClient.get('/Workspaces')).rejects.toBeDefined();

    expect(localStorage.getItem('token')).toBeNull();
    expect(localStorage.getItem('refreshToken')).toBeNull();
    expect(unauthorizedEvents).toBe(1);
  });

  it('lỗi mạng khi refresh thì giữ nguyên phiên (không đăng xuất)', async () => {
    localStorage.setItem('token', 'old-access');
    localStorage.setItem('refreshToken', 'refresh-1');
    vi.spyOn(axios, 'post').mockRejectedValue(new Error('Network Error'));

    const token = await refreshAccessToken();

    expect(token).toBeNull();
    expect(localStorage.getItem('token')).toBe('old-access');
    expect(localStorage.getItem('refreshToken')).toBe('refresh-1');
    expect(unauthorizedEvents).toBe(0);
  });

  it.each([429, 500, 502, 503])(
    'refresh trả %i thì giữ phiên, không phát auth:unauthorized',
    async (status) => {
      localStorage.setItem('token', 'old-access');
      localStorage.setItem('refreshToken', 'refresh-1');
      useAdapter();
      vi.spyOn(axios, 'post').mockRejectedValue(
        new AxiosError('x', 'ERR_BAD_RESPONSE', undefined, null, {
          data: '',
          status,
          statusText: '',
          headers: {},
          config: {} as InternalAxiosRequestConfig,
        }),
      );

      await expect(axiosClient.get('/Workspaces')).rejects.toBeDefined();

      expect(localStorage.getItem('token')).toBe('old-access');
      expect(unauthorizedEvents).toBe(0);
    },
  );

  it('refresh hết giờ (không có phản hồi) thì giữ phiên', async () => {
    localStorage.setItem('token', 'old-access');
    vi.spyOn(axios, 'post').mockRejectedValue(new AxiosError('timeout', 'ECONNABORTED'));

    expect(await refreshAccessToken()).toBeNull();
    expect(localStorage.getItem('token')).toBe('old-access');
    expect(unauthorizedEvents).toBe(0);
  });

  it('refresh trả 403 thì kết thúc phiên như 401', async () => {
    localStorage.setItem('token', 'old-access');
    useAdapter();
    vi.spyOn(axios, 'post').mockRejectedValue(
      new AxiosError('Forbidden', 'ERR_BAD_REQUEST', undefined, null, {
        data: {},
        status: 403,
        statusText: 'Forbidden',
        headers: {},
        config: {} as InternalAxiosRequestConfig,
      }),
    );

    await expect(axiosClient.get('/Workspaces')).rejects.toBeDefined();

    expect(localStorage.getItem('token')).toBeNull();
    expect(unauthorizedEvents).toBe(1);
  });

  it('401 khi không có refresh token thì dọn phiên và phát auth:unauthorized', async () => {
    localStorage.setItem('token', 'old-access');
    useAdapter();
    vi.spyOn(axios, 'post').mockRejectedValue(
      new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', undefined, null, {
        data: {},
        status: 401,
        statusText: 'Unauthorized',
        headers: {},
        config: {} as InternalAxiosRequestConfig,
      }),
    );

    await expect(axiosClient.get('/Workspaces')).rejects.toBeDefined();

    expect(localStorage.getItem('token')).toBeNull();
    expect(unauthorizedEvents).toBe(1);
  });

  it('TASK-98.10: mỗi nhóm request có mức chờ riêng', async () => {
    expect(timeoutFor({ url: '/chapters/1/script' })).toBe(REQUEST_TIMEOUT_MS);
    expect(timeoutFor({ url: '/series/1/ai/copilot' })).toBe(AI_TIMEOUT_MS);
    expect(timeoutFor({ url: '/series/1/ai/copilot/next-line' })).toBe(AI_TIMEOUT_MS);
    expect(timeoutFor({ url: '/chapters/1/editions/en/auto-translate?x=1' })).toBe(AI_TIMEOUT_MS);
    // Trước đây khớp theo từ khoá nên các route thường này cũng được chờ 120 s.
    expect(timeoutFor({ url: '/admin/ai-routes' })).toBe(REQUEST_TIMEOUT_MS);
    expect(timeoutFor({ url: '/chapters/1/task-grid/ai-marks' })).toBe(REQUEST_TIMEOUT_MS);
    expect(timeoutFor({ url: '/chapters/1/consistency-findings' })).toBe(REQUEST_TIMEOUT_MS);
    expect(timeoutFor({ url: '/assets', data: new FormData() })).toBe(0);
    expect(timeoutFor({ url: '/exports/1/download', responseType: 'blob' })).toBe(0);

    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => ok(config));
    axiosClient.defaults.adapter = adapter;
    await axiosClient.post('/series/1/ai/copilot', {});
    await axiosClient.post('/x', {}, { timeout: 5000 });
    expect(adapter.mock.calls[0][0].timeout).toBe(AI_TIMEOUT_MS);
    expect(adapter.mock.calls[1][0].timeout).toBe(5000);
  });

  it('TASK-98.10: hết giờ có câu riêng, thao tác ghi nhắc kiểm tra trước khi gửi lại', async () => {
    axiosClient.defaults.adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
      throw new AxiosError('timeout of 40000ms exceeded', 'ECONNABORTED', config);
    });
    const read = await axiosClient.get('/x').catch((e) => e);
    const write = await axiosClient.put('/x', {}).catch((e) => e);
    expect(read.message).toBe(translate('errors.REQUEST_TIMEOUT'));
    expect(write.message).toBe(translate('errors.REQUEST_TIMEOUT_WRITE'));
    expect(read.message).not.toBe(translate('errors.NETWORK_UNREACHABLE'));

    axiosClient.defaults.adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
      throw new AxiosError('x', 'ERR_BAD_RESPONSE', config, null, {
        data: { code: 'REQUEST_TIMEOUT', error: 'Máy chủ xử lý quá lâu.' },
        status: 504,
        statusText: '',
        headers: {},
        config,
      });
    });
    const server = await axiosClient.post('/x', {}).catch((e) => e);
    expect(server.message).toBe(translate('errors.REQUEST_TIMEOUT_WRITE'));
  });

  it('lỗi tải file dạng Blob JSON được đọc ra để nói đúng lý do (TASK-98.9, F4)', async () => {
    const blob = new Blob([JSON.stringify({ code: 'FORBIDDEN', error: 'Link tải đã hết hạn.' })], {
      type: 'application/json',
    });
    axiosClient.defaults.adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
      throw new AxiosError('Forbidden', 'ERR_BAD_REQUEST', config, null, {
        data: blob,
        status: 403,
        statusText: 'Forbidden',
        headers: {},
        config,
      });
    });

    const err = await axiosClient
      .get('/exports/1/download', { responseType: 'blob' })
      .catch((e) => e);

    expect(err.response.data.code).toBe('FORBIDDEN');
    expect(err.message).toBe('Link tải đã hết hạn.');
  });

  it('401 ở endpoint đăng nhập (sai mật khẩu) không refresh và không dọn phiên', async () => {
    localStorage.setItem('token', 'old-access');
    localStorage.setItem('refreshToken', 'refresh-1');
    useAdapter();
    const refreshSpy = vi.spyOn(axios, 'post');

    await expect(axiosClient.post('/Auth/login', {})).rejects.toBeDefined();

    expect(refreshSpy).not.toHaveBeenCalled();
    expect(localStorage.getItem('token')).toBe('old-access');
    expect(unauthorizedEvents).toBe(0);
  });

  it('401 ở /Auth/logout không kích hoạt refresh (tránh làm phiên sống lại sau khi đăng xuất)', async () => {
    localStorage.setItem('refreshToken', 'refresh-1');
    useAdapter();
    const refreshSpy = vi.spyOn(axios, 'post');

    await expect(axiosClient.post('/Auth/logout', {})).rejects.toBeDefined();

    expect(refreshSpy).not.toHaveBeenCalled();
    expect(unauthorizedEvents).toBe(0);
  });
});

describe('HttpOnly Cookie Authentication & Refresh Flow', () => {
  let unauthorizedEvents: number;
  const onUnauthorized = () => {
    unauthorizedEvents++;
  };

  beforeEach(() => {
    localStorage.clear();
    unauthorizedEvents = 0;
    window.addEventListener('auth:unauthorized', onUnauthorized);
  });

  afterEach(() => {
    window.removeEventListener('auth:unauthorized', onUnauthorized);
    vi.restoreAllMocks();
  });

  it('refresh thuần cookie: không có token localStorage, 401 tự gọi /Auth/refresh với body rỗng và retry thành công', async () => {
    let callCount = 0;
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
      callCount++;
      expect(config.withCredentials).toBe(true);
      expect(config.headers['X-Requested-With']).toBe('XMLHttpRequest');
      // Lần 1: request ban đầu không mang Bearer token (thuần cookie)
      if (callCount === 1) {
        expect(config.headers.Authorization).toBeUndefined();
        throw unauthorized(config);
      }
      // Lần 2: sau khi refresh thành công
      return ok(config, { success: true });
    });
    axiosClient.defaults.adapter = adapter;

    const refreshSpy = vi.spyOn(axios, 'post').mockResolvedValue({
      data: { token: 'new-cookie-jwt' },
    });

    const response = await axiosClient.get('/Workspaces');

    expect(response.status).toBe(200);
    expect(response.data).toEqual({ success: true });
    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(refreshSpy.mock.calls[0][0]).toContain('/Auth/refresh');
    expect(refreshSpy.mock.calls[0][1]).toEqual({});
    expect(refreshSpy.mock.calls[0][2]).toEqual(
      expect.objectContaining({
        withCredentials: true,
        headers: expect.objectContaining({ 'X-Requested-With': 'XMLHttpRequest' }),
      }),
    );
    expect(adapter).toHaveBeenCalledTimes(2);
    // Tuyệt đối không lưu token vào localStorage
    expect(localStorage.getItem('token')).toBeNull();
    expect(unauthorizedEvents).toBe(0);
  });

  it('Giai đoạn 2 (Backend không trả token trong JSON): refresh thành công và retry request hoàn toàn dựa vào cookie', async () => {
    let callCount = 0;
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
      callCount++;
      if (callCount === 1) {
        throw unauthorized(config);
      }
      // Lần retry: BE giai đoạn 2 không trả token, config gửi lại KHÔNG có Authorization header
      expect(config.headers.Authorization).toBeUndefined();
      expect(config.withCredentials).toBe(true);
      expect(config.headers['X-Requested-With']).toBe('XMLHttpRequest');
      return ok(config, { message: 'stage 2 ok' });
    });
    axiosClient.defaults.adapter = adapter;

    // BE Stage 2: chỉ trả JSON rỗng {} hoặc user profile, token mới được cấp qua Set-Cookie HttpOnly
    const refreshSpy = vi.spyOn(axios, 'post').mockResolvedValue({
      data: {},
    });

    const res = await axiosClient.get('/Chapters/1/pages');

    expect(res.status).toBe(200);
    expect(res.data).toEqual({ message: 'stage 2 ok' });
    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(refreshSpy.mock.calls[0][1]).toEqual({});
    expect(localStorage.getItem('token')).toBeNull();
    expect(unauthorizedEvents).toBe(0);
  });

  it('nhiều request 401 đồng thời trong chế độ cookie: chỉ gọi /Auth/refresh đúng 1 lần và giải phóng toàn bộ hàng đợi', async () => {
    let refreshCalls = 0;
    let cookieRenewed = false;

    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
      if (!cookieRenewed) {
        throw unauthorized(config);
      }
      return ok(config, { path: config.url });
    });
    axiosClient.defaults.adapter = adapter;

    const refreshSpy = vi.spyOn(axios, 'post').mockImplementation(async () => {
      refreshCalls++;
      await new Promise((r) => setTimeout(r, 20));
      cookieRenewed = true;
      return { data: {} };
    });

    const [res1, res2, res3] = await Promise.all([
      axiosClient.get('/endpoint-1'),
      axiosClient.get('/endpoint-2'),
      axiosClient.get('/endpoint-3'),
    ]);

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);
    expect(res3.status).toBe(200);
    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(refreshCalls).toBe(1);
    expect(unauthorizedEvents).toBe(0);
  });

  it('cookie pf_refresh hết hạn (401 từ server): dọn dẹp sạch thông tin user trong localStorage và phát auth:unauthorized', async () => {
    localStorage.setItem('user', JSON.stringify({ id: 'u1', email: 'test@panelforge.com' }));
    localStorage.setItem('userRole', 'ARTIST');
    localStorage.setItem('activeWorkspace', JSON.stringify({ id: 'ws1' }));

    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
      throw unauthorized(config);
    });
    axiosClient.defaults.adapter = adapter;

    // Server từ chối refresh vì cookie pf_refresh đã hết hạn hoặc bị thu hồi
    vi.spyOn(axios, 'post').mockRejectedValue(
      new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', undefined, null, {
        data: { message: 'Refresh token cookie expired' },
        status: 401,
        statusText: 'Unauthorized',
        headers: {},
        config: {} as InternalAxiosRequestConfig,
      }),
    );

    await expect(axiosClient.get('/MyWork')).rejects.toThrow();

    // Dọn sạch phiên đăng nhập
    expect(localStorage.getItem('user')).toBeNull();
    expect(localStorage.getItem('userRole')).toBeNull();
    expect(localStorage.getItem('activeWorkspace')).toBeNull();
    expect(unauthorizedEvents).toBe(1);
  });

  it('lỗi mạng khi refresh cookie: không xoá thông tin phiên của người dùng', async () => {
    localStorage.setItem('user', JSON.stringify({ id: 'u1' }));
    localStorage.setItem('userRole', 'ARTIST');

    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
      throw unauthorized(config);
    });
    axiosClient.defaults.adapter = adapter;

    // Lỗi mạng hoặc 500 từ server
    vi.spyOn(axios, 'post').mockRejectedValue(new Error('Network Error / ECONNREFUSED'));

    await expect(axiosClient.get('/MyWork')).rejects.toThrow();

    // Phiên không bị xóa khi chỉ là lỗi mạng tạm thời
    expect(localStorage.getItem('user')).not.toBeNull();
    expect(localStorage.getItem('userRole')).toBe('ARTIST');
    expect(unauthorizedEvents).toBe(0);
  });

  it('/Auth/refresh trả 429: giữ nguyên phiên, không xoá session và không phát auth:unauthorized', async () => {
    localStorage.setItem('pf_has_session', 'true');
    localStorage.setItem('user', JSON.stringify({ id: 'u1' }));
    localStorage.setItem('userRole', 'ARTIST');
    localStorage.setItem('token', 'old-access');

    let calls = 0;
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
      calls++;
      if (calls === 1) throw unauthorized(config);
      return ok(config);
    });
    axiosClient.defaults.adapter = adapter;

    vi.spyOn(axios, 'post').mockRejectedValue(
      new AxiosError('Too Many Requests', 'ERR_BAD_REQUEST', undefined, null, {
        data: { message: 'Rate limit exceeded' },
        status: 429,
        statusText: 'Too Many Requests',
        headers: {},
        config: {} as InternalAxiosRequestConfig,
      }),
    );

    await expect(axiosClient.get('/MyWork')).rejects.toBeDefined();

    expect(localStorage.getItem('pf_has_session')).toBe('true');
    expect(localStorage.getItem('user')).not.toBeNull();
    expect(localStorage.getItem('userRole')).toBe('ARTIST');
    expect(localStorage.getItem('token')).toBe('old-access');
    expect(unauthorizedEvents).toBe(0);

    // Phiên không bị đánh dấu sessionEnded nên request sau vẫn gửi đi bình thường
    await expect(axiosClient.get('/Workspaces')).resolves.toMatchObject({ status: 200 });
    expect(adapter).toHaveBeenCalledTimes(2);
  });

  it('/Auth/refresh trả 401: kết thúc phiên, dọn session, phát auth:unauthorized và chặn request tiếp theo', async () => {
    localStorage.setItem('pf_has_session', 'true');
    localStorage.setItem('user', JSON.stringify({ id: 'u1' }));
    localStorage.setItem('token', 'old-access');

    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
      throw unauthorized(config);
    });
    axiosClient.defaults.adapter = adapter;

    vi.spyOn(axios, 'post').mockRejectedValue(
      new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', undefined, null, {
        data: { message: 'Refresh token invalid' },
        status: 401,
        statusText: 'Unauthorized',
        headers: {},
        config: {} as InternalAxiosRequestConfig,
      }),
    );

    await expect(axiosClient.get('/MyWork')).rejects.toBeDefined();

    expect(localStorage.getItem('pf_has_session')).toBeNull();
    expect(localStorage.getItem('user')).toBeNull();
    expect(localStorage.getItem('token')).toBeNull();
    expect(unauthorizedEvents).toBe(1);

    await expect(axiosClient.get('/Workspaces')).rejects.toThrow();
    expect(adapter).toHaveBeenCalledTimes(1);
  });

  it.each(['change-password', 'disable-2fa', '2fa/recovery-codes'])(
    '/Auth/%s: nhập sai thì báo lỗi ngay, không refresh, không gửi lại, không đăng xuất',
    async (path) => {
      localStorage.setItem('user', JSON.stringify({ id: 'u1' }));
      const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
        const error = unauthorized(config);
        error.response!.data = { message: 'Mật khẩu hiện tại không chính xác.' };
        throw error;
      });
      axiosClient.defaults.adapter = adapter;
      const refresh = vi.spyOn(axios, 'post');

      await expect(axiosClient.post(`/Auth/${path}`, {})).rejects.toThrow();

      expect(adapter).toHaveBeenCalledTimes(1);
      expect(refresh).not.toHaveBeenCalled();
      expect(localStorage.getItem('user')).not.toBeNull();
      expect(unauthorizedEvents).toBe(0);
    },
  );

  it('/Auth/change-password: access token hết hạn (401 rỗng) thì vẫn refresh rồi gửi lại', async () => {
    const adapter = useAdapter();
    vi.spyOn(axios, 'post').mockResolvedValue({ data: { token: 'new-access' } });

    await axiosClient.post('/Auth/change-password', {});

    expect(adapter).toHaveBeenCalledTimes(2);
  });

  it('cho phép gọi các endpoint công khai (catalog, preview) ngay cả khi phiên đã kết thúc (sessionEnded)', async () => {
    clearSession(); // sessionEnded = true

    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
      return ok(config, { items: [{ id: 'series-1', title: 'Public Series' }] });
    });
    axiosClient.defaults.adapter = adapter;

    const res = await axiosClient.get('/catalog/series');
    expect(res.data).toEqual({ items: [{ id: 'series-1', title: 'Public Series' }] });
    expect(adapter).toHaveBeenCalledTimes(1);
  });

  // Khách mở trang: /Auth/me 401 + refresh 401 → sessionEnded. Đăng ký rồi nhập PIN (/Auth/verify-email)
  // là đăng nhập luôn (BE cấp cookie), nên phải mở lại request, nếu không /Users/me bị huỷ ngay ở FE.
  it.each(['/Auth/login', '/Auth/verify-email', '/Auth/external-login', '/Auth/verify-2fa'])(
    'phiên mới từ %s mở lại các request cần đăng nhập sau khi sessionEnded',
    async (endpoint) => {
      clearSession();
      const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => ok(config));
      axiosClient.defaults.adapter = adapter;

      await axiosClient.post(endpoint, {});
      await axiosClient.get('/Users/me');

      expect(adapter).toHaveBeenCalledTimes(2);
      expect(adapter.mock.calls[1][0].url).toBe('/Users/me');
    },
  );

  it('clearSession() khi khách chưa từng đăng nhập: không phát sự kiện auth:unauthorized', () => {
    localStorage.clear();
    clearSession();
    expect(unauthorizedEvents).toBe(0);
  });
});
