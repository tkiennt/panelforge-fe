// Bộ UI là một file trong src/styles/themes. v2 là mặc định nên không cần thuộc tính data-kit.
// Công tắc chỉ bật ở dev (hoặc VITE_ENABLE_UI_KIT_SWITCH='true') để so bộ mới với bộ đang chạy:
// mở trang với ?kit=<tên> để chuyển, ?kit=v2 để về mặc định.
export const UI_KITS = ['v2', 'probe'] as const;
export type UiKit = (typeof UI_KITS)[number];
export const DEFAULT_UI_KIT: UiKit = 'v2';
export const UI_KIT_STORAGE_KEY = 'pf.ui-kit';

export const IS_UI_KIT_SWITCH_ENABLED =
  import.meta.env.DEV || import.meta.env.VITE_ENABLE_UI_KIT_SWITCH === 'true';

export const isUiKit = (value: unknown): value is UiKit => UI_KITS.includes(value as UiKit);

export const applyUiKit = (kit: UiKit) => {
  const root = document.documentElement;
  if (kit === DEFAULT_UI_KIT) delete root.dataset.kit;
  else root.dataset.kit = kit;
};

export const initUiKit = (): UiKit => {
  if (!IS_UI_KIT_SWITCH_ENABLED) return DEFAULT_UI_KIT;
  const fromQuery = new URLSearchParams(window.location.search).get('kit');
  let kit: UiKit = DEFAULT_UI_KIT;
  try {
    if (isUiKit(fromQuery)) window.localStorage.setItem(UI_KIT_STORAGE_KEY, fromQuery);
    const saved = window.localStorage.getItem(UI_KIT_STORAGE_KEY);
    if (isUiKit(saved)) kit = saved;
  } catch {
    if (isUiKit(fromQuery)) kit = fromQuery;
  }
  applyUiKit(kit);
  return kit;
};
