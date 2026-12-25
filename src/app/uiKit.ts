// Bộ UI là một file trong src/styles/themes. Studio mặc định v3, trang độc giả luôn dùng v2.
// v2 là bộ nền trong CSS nên không cần thuộc tính data-kit.
// Công tắc chỉ bật ở dev (hoặc VITE_ENABLE_UI_KIT_SWITCH='true') để so bộ mới với bộ đang chạy:
// mở trang với ?kit=<tên> để chuyển, ?kit=v3 để về mặc định.
export const UI_KITS = ['v2', 'v3', 'probe'] as const;
export type UiKit = (typeof UI_KITS)[number];
export const DEFAULT_UI_KIT: UiKit = 'v3';
export const READER_UI_KIT: UiKit = 'v2';
export const UI_KIT_STORAGE_KEY = 'pf.ui-kit';

export const IS_UI_KIT_SWITCH_ENABLED =
  import.meta.env.DEV || import.meta.env.VITE_ENABLE_UI_KIT_SWITCH === 'true';

export const isUiKit = (value: unknown): value is UiKit => UI_KITS.includes(value as UiKit);

// Trang độc giả và trang vào cửa (đăng nhập, điều khoản, link xem thử) là site riêng, luôn dùng v2.
const READER_SITE_PATHS = [
  '/terms',
  '/login',
  '/register',
  '/catalog',
  '/review/invite',
  '/preview',
];

export const isReaderSitePath = (pathname: string) =>
  pathname === '/' ||
  READER_SITE_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));

let selectedKit: UiKit = DEFAULT_UI_KIT;
export const getSelectedUiKit = () => selectedKit;

export const applyUiKit = (kit: UiKit) => {
  const root = document.documentElement;
  if (kit === READER_UI_KIT) delete root.dataset.kit;
  else root.dataset.kit = kit;
};

export const applyUiKitForPath = (pathname: string) => {
  const kit = isReaderSitePath(pathname) ? READER_UI_KIT : selectedKit;
  applyUiKit(kit);
  // Nút kiểu "Khung tranh" cho cả Studio; cổng quản trị giữ kiểu cũ.
  const isAdmin = pathname === '/admin' || pathname.startsWith('/admin/');
  document.documentElement.toggleAttribute('data-panel-ui', kit === 'v3' && !isAdmin);
};

export const initUiKit = (): UiKit => {
  if (!IS_UI_KIT_SWITCH_ENABLED) {
    applyUiKitForPath(window.location.pathname);
    return DEFAULT_UI_KIT;
  }
  const fromQuery = new URLSearchParams(window.location.search).get('kit');
  let kit: UiKit = DEFAULT_UI_KIT;
  try {
    if (isUiKit(fromQuery)) window.localStorage.setItem(UI_KIT_STORAGE_KEY, fromQuery);
    const saved = window.localStorage.getItem(UI_KIT_STORAGE_KEY);
    if (isUiKit(saved)) kit = saved;
  } catch {
    if (isUiKit(fromQuery)) kit = fromQuery;
  }
  selectedKit = kit;
  applyUiKitForPath(window.location.pathname);
  return kit;
};
