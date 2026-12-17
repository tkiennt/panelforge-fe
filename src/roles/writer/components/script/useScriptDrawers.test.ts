import { renderHook, act } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { useScriptDrawers } from './useScriptDrawers';

describe('useScriptDrawers', () => {
  it('khởi tạo không mở ngăn kéo nào', () => {
    const { result } = renderHook(() => useScriptDrawers());
    expect(result.current.activeRightDrawer).toBeNull();
  });

  it('cho phép cấu hình ngăn kéo mở sẵn', () => {
    const { result } = renderHook(() => useScriptDrawers({ initialRightDrawer: 'comments' }));
    expect(result.current.activeRightDrawer).toBe('comments');
  });

  it('bật/tắt ngăn kéo bên phải (toggleRightDrawer)', () => {
    const { result } = renderHook(() => useScriptDrawers({ initialRightDrawer: null }));

    act(() => {
      result.current.toggleRightDrawer('bible');
    });
    expect(result.current.activeRightDrawer).toBe('bible');

    act(() => {
      result.current.toggleRightDrawer('bible');
    });
    expect(result.current.activeRightDrawer).toBeNull();
  });

  it('đóng ngăn kéo (closeRightDrawer)', () => {
    const { result } = renderHook(() => useScriptDrawers({ initialRightDrawer: 'versions' }));

    act(() => {
      result.current.closeRightDrawer();
    });
    expect(result.current.activeRightDrawer).toBeNull();
  });
});
