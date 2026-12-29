/**
 * Plan 16 LTD-18: gợi ý dịch chưa dùng sống qua lần tải lại trang (sessionStorage, theo chương/ngôn ngữ/trang).
 * Vé chấp nhận của BE sống 30 phút nên gợi ý chỉ giữ 25 phút; gợi ý của bóng gốc đã đổi chữ bị bỏ.
 */
export interface CachedSuggestion {
  text: string;
  token: string;
  /** Lúc nhận gợi ý (ms). */
  at: number;
  /** Chữ gốc lúc dịch, để bỏ gợi ý khi bóng gốc đã sửa. */
  sourceText: string;
}

export const SUGGESTION_MAX_AGE_MS = 25 * 60 * 1000;
const PREFIX = 'pf.translationSuggestions.';

const storage = (): Storage | null =>
  typeof window === 'undefined' ? null : window.sessionStorage;

const isEntry = (value: unknown): value is CachedSuggestion => {
  const v = value as CachedSuggestion | null;
  return (
    typeof v === 'object' &&
    v !== null &&
    typeof v.text === 'string' &&
    typeof v.token === 'string' &&
    typeof v.at === 'number' &&
    typeof v.sourceText === 'string'
  );
};

/** Chỉ đọc, không dọn cache: gọi được lúc render. */
export function readSuggestions(
  scope: string,
  sourceTextOf: (key: string) => string | undefined,
  now = Date.now(),
): Record<string, CachedSuggestion> {
  const store = storage();
  const raw = store?.getItem(PREFIX + scope);
  if (!store || !raw) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  const kept: Record<string, CachedSuggestion> = {};
  for (const [key, entry] of Object.entries((parsed ?? {}) as Record<string, unknown>)) {
    if (
      isEntry(entry) &&
      now - entry.at < SUGGESTION_MAX_AGE_MS &&
      sourceTextOf(key) === entry.sourceText
    )
      kept[key] = entry;
  }
  return kept;
}

/** Đọc và bỏ hẳn các gợi ý hết hạn hoặc đã đổi chữ gốc. */
export function loadSuggestions(
  scope: string,
  sourceTextOf: (key: string) => string | undefined,
  now = Date.now(),
): Record<string, CachedSuggestion> {
  const kept = readSuggestions(scope, sourceTextOf, now);
  saveSuggestions(scope, kept);
  return kept;
}

export function saveSuggestions(scope: string, entries: Record<string, CachedSuggestion>): void {
  const store = storage();
  if (!store) return;
  if (Object.keys(entries).length === 0) store.removeItem(PREFIX + scope);
  else store.setItem(PREFIX + scope, JSON.stringify(entries));
}
