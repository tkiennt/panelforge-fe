import { useCallback, useEffect, useState } from 'react';
import {
  applyResolvedColorMode,
  COLOR_MODE_CHANGE_EVENT,
  COLOR_MODE_STORAGE_KEY,
  DEFAULT_COLOR_MODE,
  IS_DARK_MODE_ENABLED,
  isColorMode,
  prefersDarkQuery,
  readColorMode,
  resolveColorMode,
  type ColorMode,
  type ResolvedColorMode,
} from './colorMode';

/**
 * Chế độ màu Sáng/Tối/Theo hệ thống, lưu ở localStorage và đặt `data-theme` trên `<html>`.
 * Nhiều nơi dùng cùng lúc vẫn khớp nhau qua sự kiện `pf:color-mode-change` và `storage`.
 */
export const useColorMode = () => {
  const [colorMode, setColorModeState] = useState<ColorMode>(readColorMode);
  const [prefersDark, setPrefersDark] = useState(() => prefersDarkQuery()?.matches ?? false);
  const resolvedColorMode: ResolvedColorMode = resolveColorMode(colorMode, prefersDark);

  useEffect(() => {
    if (!IS_DARK_MODE_ENABLED) return;
    const sync = (value: unknown) => {
      setColorModeState(isColorMode(value) ? value : DEFAULT_COLOR_MODE);
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === COLOR_MODE_STORAGE_KEY) sync(event.newValue);
    };
    const handleLocalChange = (event: Event) => {
      sync((event as CustomEvent<ColorMode>).detail);
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener(COLOR_MODE_CHANGE_EVENT, handleLocalChange);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(COLOR_MODE_CHANGE_EVENT, handleLocalChange);
    };
  }, []);

  useEffect(() => {
    if (colorMode !== 'system') return;
    const query = prefersDarkQuery();
    if (!query) return;
    const handleChange = (event: MediaQueryListEvent) => setPrefersDark(event.matches);
    setPrefersDark(query.matches);
    query.addEventListener('change', handleChange);
    return () => query.removeEventListener('change', handleChange);
  }, [colorMode]);

  useEffect(() => {
    if (IS_DARK_MODE_ENABLED) applyResolvedColorMode(resolvedColorMode);
  }, [resolvedColorMode]);

  const setColorMode = useCallback((next: ColorMode) => {
    setColorModeState(next);
    try {
      window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, next);
    } catch {
      // Không ghi được storage (chế độ riêng tư) thì vẫn giữ lựa chọn trong phiên này.
    }
    window.dispatchEvent(new CustomEvent<ColorMode>(COLOR_MODE_CHANGE_EVENT, { detail: next }));
  }, []);

  return { colorMode, resolvedColorMode, setColorMode } as const;
};
