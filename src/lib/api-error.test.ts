import { describe, it, expect, vi, beforeEach } from 'vitest';
import axios from 'axios';
import {
  isStaleDataError,
  getApiErrorMessage,
  getServiceErrorMessage,
  isPageApprovedError,
} from './api-error';
import { translate } from '@/lib/i18n';

describe('getApiErrorMessage utility', () => {
  it('dịch mã lỗi chuẩn (code) từ Backend response sang tiếng Việt', () => {
    const error = {
      isAxiosError: true,
      response: {
        status: 404,
        data: {
          code: 'ERR_SERIES_NOT_FOUND',
          error: 'Bộ truyện không tìm thấy trong hệ thống',
        },
      },
    };

    // Giả lập Axios error
    vi.spyOn(axios, 'isAxiosError').mockReturnValue(true);

    const message = getApiErrorMessage(error);
    expect(message).toBe('Không tìm thấy truyện. Truyện không tồn tại hoặc đã bị gỡ.');
  });

  it('mã chung không đè lý do cụ thể của Backend, trừ khi câu đó chứa mã ID', () => {
    vi.spyOn(axios, 'isAxiosError').mockReturnValue(true);
    const conflict = (error?: string) => ({
      isAxiosError: true,
      response: { status: 409, data: { code: 'CONFLICT', error } },
    });
    const locked = 'Bản v2 đã khoá Canon nên không sửa được. Muốn đổi, Writer tạo thời kỳ mới.';
    expect(getApiErrorMessage(conflict(locked))).toBe(locked);
    const generic = getApiErrorMessage(conflict());
    expect(generic).toContain('Tải lại trang');
    expect(getApiErrorMessage(conflict('Ô 132e9f84-cd54-4c59-8b8c-4410884ced51 đã đổi.'))).toBe(
      generic,
    );
  });

  it('hết token có câu riêng; gọi quá nhanh giữ câu Backend', () => {
    vi.spyOn(axios, 'isAxiosError').mockReturnValue(true);
    const quota = (code: string, error: string) => ({
      isAxiosError: true,
      response: { status: 429, data: { code, error } },
    });
    const tooFast = 'Studio đang gọi AI quá nhanh. Thử lại sau 20 giây.';
    expect(getApiErrorMessage(quota('AI_QUOTA_EXCEEDED', tooFast))).toBe(tooFast);
    expect(getApiErrorMessage(quota('AI_TOKENS_EXHAUSTED', 'x'))).toContain('hết token AI');
  });

  it('chỉ STALE_DATA mới là dữ liệu cũ cần tải lại', () => {
    expect(isStaleDataError({ code: 'STALE_DATA', status: 409 })).toBe(true);
    expect(isStaleDataError({ response: { data: { code: 'STALE_DATA' } } })).toBe(true);
    expect(isStaleDataError({ code: 'CONFLICT', status: 409 })).toBe(false);
    expect(isStaleDataError({ code: 'CANON_LOCKED', status: 409 })).toBe(false);
  });

  it('fallback về data.error của backend nếu code chưa có trong từ điển', () => {
    const error = {
      isAxiosError: true,
      response: {
        status: 400,
        data: {
          code: 'ERR_CUSTOM_UNKNOWN_CODE',
          error: 'Lỗi đặc thù từ server',
        },
      },
    };

    vi.spyOn(axios, 'isAxiosError').mockReturnValue(true);

    const message = getApiErrorMessage(error);
    expect(message).toBe('Lỗi đặc thù từ server');
  });

  it('lấy message trực tiếp nếu backend trả về error hoặc message', () => {
    const error = {
      isAxiosError: true,
      response: {
        status: 400,
        data: {
          error: 'Dữ liệu không đúng định dạng',
        },
      },
    };

    vi.spyOn(axios, 'isAxiosError').mockReturnValue(true);

    expect(getApiErrorMessage(error)).toBe('Dữ liệu không đúng định dạng');

    const errorWithMessage = {
      isAxiosError: true,
      response: {
        status: 500,
        data: {
          message: 'Lỗi kết nối CSDL',
        },
      },
    };

    expect(getApiErrorMessage(errorWithMessage)).toBe('Lỗi kết nối CSDL');
  });

  it('lấy Error.message từ JavaScript Error thông thường', () => {
    vi.spyOn(axios, 'isAxiosError').mockReturnValue(false);

    const jsError = new Error('Lỗi mạng cục bộ');
    expect(getApiErrorMessage(jsError)).toBe('Lỗi mạng cục bộ');
  });

  it('fallback về key chỉ định hoặc errors.unknown nếu không có thông tin lỗi', () => {
    vi.spyOn(axios, 'isAxiosError').mockReturnValue(false);

    const unknownError = null;
    expect(getApiErrorMessage(unknownError)).toBe('Lỗi ngoài dự kiến. Tải lại trang rồi thử lại.');

    expect(getApiErrorMessage(unknownError, 'errors.ERR_UNAUTHORIZED')).toBe(
      'Hết phiên đăng nhập. Đăng nhập lại.',
    );
  });
});

describe('isPageApprovedError', () => {
  it('nhận lỗi trang đã duyệt từ code đã bóc hoặc từ response gốc, không nhầm với CONFLICT', () => {
    expect(isPageApprovedError({ code: 'PAGE_APPROVED', status: 409 })).toBe(true);
    expect(
      isPageApprovedError({ response: { status: 409, data: { code: 'PAGE_APPROVED' } } }),
    ).toBe(true);
    expect(isPageApprovedError({ code: 'CONFLICT', status: 409 })).toBe(false);
    expect(isPageApprovedError(null)).toBe(false);
  });

  it('hiện lời nhắn mở lại trang thay vì "tải lại" của CONFLICT', () => {
    const error = {
      isAxiosError: true,
      response: { status: 409, data: { code: 'PAGE_APPROVED' } },
    };
    vi.spyOn(axios, 'isAxiosError').mockReturnValue(true);
    expect(getApiErrorMessage(error)).toContain('mở lại trang');
  });
});

describe('getServiceErrorMessage (TASK-98.9)', () => {
  beforeEach(() => vi.restoreAllMocks());
  const fallback = 'Không thể lưu kịch bản.';
  const axiosErr = (response?: { status: number; data?: unknown }) =>
    new axios.AxiosError('x', 'ERR', undefined, null, response as any);

  it('mất mạng, 5xx và 429 nói đúng loại lỗi thay vì câu chung của màn', () => {
    expect(getServiceErrorMessage(axiosErr(), fallback)).toBe(
      translate('errors.NETWORK_UNREACHABLE'),
    );
    expect(getServiceErrorMessage(axiosErr({ status: 500, data: '' }), fallback)).toBe(
      translate('errors.INTERNAL_SERVER_ERROR'),
    );
    expect(getServiceErrorMessage(axiosErr({ status: 429, data: '' }), fallback)).toBe(
      translate('errors.RATE_LIMIT_EXCEEDED'),
    );
  });

  it('mã chung kèm câu cụ thể thì giữ câu máy chủ; 4xx trống thì dùng câu của màn', () => {
    const verified = 'Tài khoản này đã xác thực email.';
    expect(
      getServiceErrorMessage(
        axiosErr({ status: 409, data: { code: 'CONFLICT', error: verified } }),
        fallback,
      ),
    ).toBe(verified);
    expect(getServiceErrorMessage(axiosErr({ status: 400, data: '' }), fallback)).toBe(fallback);
    expect(getServiceErrorMessage(new Error('boom'), fallback)).toBe(fallback);
  });

  it('mã có bản dịch thì dùng bản dịch thay vì câu tiếng Việt của máy chủ', () => {
    expect(
      getServiceErrorMessage(
        axiosErr({ status: 403, data: { code: 'REQUEST_TIMEOUT_X_UNKNOWN', error: 'Câu BE' } }),
        fallback,
      ),
    ).toBe('Câu BE');
    expect(
      getServiceErrorMessage(
        axiosErr({ status: 404, data: { code: 'ERR_SERIES_NOT_FOUND', error: 'Câu BE' } }),
        fallback,
      ),
    ).toBe(translate('errors.ERR_SERIES_NOT_FOUND'));
  });
});
