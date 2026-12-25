import { getSelectedUiKit } from './uiKit';

export type SidebarTheme = 'paper' | 'ink' | 'ocean' | 'plum';
export const DEFAULT_SIDEBAR_THEME: SidebarTheme = 'ink';
export const SIDEBAR_THEME_STORAGE_KEY = 'pf.sidebar.theme';
export const SIDEBAR_THEME_CHANGE_EVENT = 'pf:sidebar-theme-change';

// Id giữ nguyên vì đã lưu trong localStorage; màu đổi 2026-12-25: plum = kem, ocean = cam, ink = nâu.
export const SIDEBAR_THEMES: Array<{ id: SidebarTheme; bg: string; accent: string }> = [
  { id: 'paper', bg: '#F7F3EA', accent: '#C2410C' },
  { id: 'plum', bg: '#F8EAD6', accent: '#B23A0A' },
  { id: 'ocean', bg: '#B23A0A', accent: '#FFD9B8' },
  { id: 'ink', bg: '#2A1A12', accent: '#FB923C' },
];
export const SIDEBAR_ID = 'app-shell-sidebar';

/** Bộ v3 vẽ sidebar trắng: người chưa tự chọn màu nhận `paper`. */
export const getDefaultSidebarTheme = (): SidebarTheme =>
  getSelectedUiKit() === 'v3' ? 'paper' : DEFAULT_SIDEBAR_THEME;

export const isSidebarTheme = (value: unknown): value is SidebarTheme =>
  SIDEBAR_THEMES.some((theme) => theme.id === value);

export const readSidebarTheme = (): SidebarTheme | null => {
  if (typeof window === 'undefined') return null;
  try {
    const saved = window.localStorage.getItem(SIDEBAR_THEME_STORAGE_KEY);
    return isSidebarTheme(saved) ? saved : null;
  } catch {
    return null;
  }
};
