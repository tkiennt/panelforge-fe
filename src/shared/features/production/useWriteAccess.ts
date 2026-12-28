import { useCallback, useState } from 'react';

/** 403 từ service (err.status) hoặc axios thô (err.response.status). */
export const isForbiddenError = (err: any): boolean =>
  (err?.status ?? err?.response?.status) === 403 || err?.code === 'FORBIDDEN';

/**
 * Plan 43 A7: người không giữ ô nào vẫn xem và góp ý được (SWS-D16), nhưng không ghi.
 * `readOnly` bật khi frame biết người dùng không có việc ở chương, hoặc khi một lệnh ghi trả 403.
 * 403 chỉ giữ cho `scopeKey` (chương) lúc bị chặn; đổi chương thì ghi lại được.
 * BE vẫn là chốt chặn; hook chỉ để bàn làm việc đổi sang chế độ xem thay vì báo lỗi lặp lại.
 */
export function useWriteAccess({
  noWork = false,
  scopeKey = '',
}: { noWork?: boolean; scopeKey?: string | null } = {}) {
  const key = scopeKey ?? '';
  const [forbiddenFor, setForbiddenFor] = useState<string | null>(null);
  const markForbidden = useCallback(() => setForbiddenFor(key), [key]);
  return { readOnly: noWork || forbiddenFor === key, markForbidden };
}
