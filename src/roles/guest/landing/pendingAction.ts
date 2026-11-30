/**
 * Việc khách định làm trước khi bị yêu cầu đăng nhập (mở khóa chương, mua gói Studio...).
 * Lưu ở sessionStorage để đăng nhập xong (kể cả qua Google / 2FA) đưa thẳng tới đúng bước thanh toán.
 */
export type PendingAction =
  | { type: 'BUY_CHAPTER'; seriesId: string; chapterId: string }
  | { type: 'UNLOCK_SERIES'; seriesId: string }
  | { type: 'BUY_STUDIO_PLAN'; planId: string }
  | { type: 'OPEN_STUDIO' }
  | { type: 'LOGIN' };

export type PendingActionType = PendingAction['type'];

const STORAGE_KEY = 'pf_pending_action';

const isPendingAction = (value: unknown): value is PendingAction => {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  const str = (k: string) => typeof v[k] === 'string' && (v[k] as string).length > 0;
  switch (v.type) {
    case 'BUY_CHAPTER':
      return str('seriesId') && str('chapterId');
    case 'UNLOCK_SERIES':
      return str('seriesId');
    case 'BUY_STUDIO_PLAN':
      return str('planId');
    case 'OPEN_STUDIO':
    case 'LOGIN':
      return true;
    default:
      return false;
  }
};

export function savePendingAction(action: PendingAction): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(action));
  } catch {
    // Trình duyệt chặn lưu trữ: modal vẫn giữ việc đang chờ trong state.
  }
}

export function loadPendingAction(): PendingAction | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isPendingAction(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function clearPendingAction(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Không có sessionStorage: không có gì để xoá.
  }
}

/** Trang nối tiếp sau đăng nhập; undefined = để App chọn trang mặc định theo tài khoản. */
export function resumePathFor(action: PendingAction | null): string | undefined {
  if (!action) return undefined;
  const q = (params: Record<string, string>) => new URLSearchParams(params).toString();
  switch (action.type) {
    case 'BUY_CHAPTER':
      return `/catalog?${q({ series: action.seriesId, chapter: action.chapterId })}`;
    case 'UNLOCK_SERIES':
      return `/catalog?${q({ series: action.seriesId })}`;
    case 'BUY_STUDIO_PLAN':
      return `/catalog/pricing?${q({ plan: action.planId })}`;
    case 'OPEN_STUDIO':
      return '/catalog/pricing';
    case 'LOGIN':
      return undefined;
  }
}

/** Lấy và xoá việc đang chờ trong một bước, để không bị chạy lại ở lần đăng nhập sau. */
export function consumePendingAction(fallback: PendingAction | null = null): string | undefined {
  const action = loadPendingAction() ?? fallback;
  clearPendingAction();
  return resumePathFor(action);
}
