import { useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { applyUiKitForPath } from './uiKit';

/** Đổi bộ UI theo site khi điều hướng: Studio dùng bộ đang chọn, trang độc giả giữ v2. */
export function UiKitScope() {
  const { pathname } = useLocation();
  useLayoutEffect(() => applyUiKitForPath(pathname), [pathname]);
  return null;
}
