import { describe, it, expect } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { isForbiddenError, useWriteAccess } from './useWriteAccess';

describe('useWriteAccess (Plan 43 A7)', () => {
  it('readOnly false mặc định; markForbidden bật readOnly', () => {
    const { result } = renderHook(() => useWriteAccess());
    expect(result.current.readOnly).toBe(false);
    act(() => result.current.markForbidden());
    expect(result.current.readOnly).toBe(true);
  });

  it('readOnly bật khi frame biết người dùng không có việc ở chương', () => {
    const { result } = renderHook(() => useWriteAccess({ noWork: true }));
    expect(result.current.readOnly).toBe(true);
  });

  it('403 chỉ giữ ở chương bị chặn; đổi chương thì ghi lại được', () => {
    const { result, rerender } = renderHook(({ scopeKey }) => useWriteAccess({ scopeKey }), {
      initialProps: { scopeKey: 'chap-1' },
    });
    act(() => result.current.markForbidden());
    expect(result.current.readOnly).toBe(true);
    rerender({ scopeKey: 'chap-2' });
    expect(result.current.readOnly).toBe(false);
  });

  it('isForbiddenError nhận 403 từ service lẫn axios', () => {
    expect(isForbiddenError({ status: 403 })).toBe(true);
    expect(isForbiddenError({ response: { status: 403 } })).toBe(true);
    expect(isForbiddenError({ code: 'FORBIDDEN' })).toBe(true);
    expect(isForbiddenError({ status: 409 })).toBe(false);
    expect(isForbiddenError(null)).toBe(false);
  });
});
