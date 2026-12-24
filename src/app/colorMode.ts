export type ColorMode = 'light' | 'dark' | 'system';
export type ResolvedColorMode = 'light' | 'dark';

export const DEFAULT_COLOR_MODE: ColorMode = 'light';
// index.html đọc cùng khoá này trước khi React chạy để không nháy nền sáng.
export const COLOR_MODE_STORAGE_KEY = 'pf.color-mode';
export const COLOR_MODE_CHANGE_EVENT = 'pf:color-mode-change';
export const COLOR_MODES: ColorMode[] = ['light', 'dark', 'system'];

/** Dark mode mặc định bật (SUI-09d); đặt VITE_ENABLE_DARK_MODE='false' để tắt khi cần. */
export const IS_DARK_MODE_ENABLED = import.meta.env.VITE_ENABLE_DARK_MODE !== 'false';

export const isColorMode = (value: unknown): value is ColorMode =>
  COLOR_MODES.includes(value as ColorMode);

export const readColorMode = (): ColorMode => {
  if (!IS_DARK_MODE_ENABLED || typeof window === 'undefined') return DEFAULT_COLOR_MODE;
  try {
    const saved = window.localStorage.getItem(COLOR_MODE_STORAGE_KEY);
    return isColorMode(saved) ? saved : DEFAULT_COLOR_MODE;
  } catch {
    return DEFAULT_COLOR_MODE;
  }
};

export const prefersDarkQuery = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;

export const resolveColorMode = (mode: ColorMode, prefersDark: boolean): ResolvedColorMode =>
  mode === 'system' ? (prefersDark ? 'dark' : 'light') : mode;

let lightOnly = false;

export const applyResolvedColorMode = (resolved: ResolvedColorMode) => {
  const root = document.documentElement;
  const shown = lightOnly ? 'light' : resolved;
  root.dataset.theme = shown;
  root.style.colorScheme = shown;
};

/** Khu độc giả chỉ có giao diện sáng. Trả về hàm khôi phục chế độ màu người dùng đã chọn. */
export const holdLightMode = () => {
  lightOnly = true;
  applyResolvedColorMode('light');
  return () => {
    lightOnly = false;
    applyResolvedColorMode(resolveColorMode(readColorMode(), prefersDarkQuery()?.matches ?? false));
  };
};
