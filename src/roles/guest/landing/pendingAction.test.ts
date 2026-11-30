import { afterEach, describe, expect, it } from 'vitest';
import {
  clearPendingAction,
  consumePendingAction,
  loadPendingAction,
  resumePathFor,
  savePendingAction,
} from './pendingAction';

afterEach(() => sessionStorage.clear());

describe('pendingAction', () => {
  it('đưa từng việc đang chờ tới đúng trang thanh toán sau đăng nhập', () => {
    expect(resumePathFor({ type: 'BUY_CHAPTER', seriesId: 's 1', chapterId: 'c1' })).toBe(
      '/catalog?series=s+1&chapter=c1',
    );
    expect(resumePathFor({ type: 'UNLOCK_SERIES', seriesId: 's1' })).toBe('/catalog?series=s1');
    expect(resumePathFor({ type: 'BUY_STUDIO_PLAN', planId: 'p1' })).toBe(
      '/catalog/pricing?plan=p1',
    );
    expect(resumePathFor({ type: 'OPEN_STUDIO' })).toBe('/catalog/pricing');
    expect(resumePathFor({ type: 'LOGIN' })).toBeUndefined();
    expect(resumePathFor(null)).toBeUndefined();
  });

  it('lưu ở sessionStorage và chỉ dùng được một lần', () => {
    savePendingAction({ type: 'BUY_STUDIO_PLAN', planId: 'p1' });
    expect(loadPendingAction()).toEqual({ type: 'BUY_STUDIO_PLAN', planId: 'p1' });
    expect(consumePendingAction()).toBe('/catalog/pricing?plan=p1');
    expect(loadPendingAction()).toBeNull();
    expect(consumePendingAction()).toBeUndefined();
  });

  it('bỏ qua dữ liệu hỏng hoặc thiếu trường', () => {
    sessionStorage.setItem('pf_pending_action', '{"type":"BUY_CHAPTER","seriesId":"s1"}');
    expect(loadPendingAction()).toBeNull();
    sessionStorage.setItem('pf_pending_action', 'not json');
    expect(loadPendingAction()).toBeNull();
    clearPendingAction();
    expect(consumePendingAction({ type: 'OPEN_STUDIO' })).toBe('/catalog/pricing');
  });
});
