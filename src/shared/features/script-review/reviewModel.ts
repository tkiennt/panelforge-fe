import type { ChangeRequestDto, VisualDeviationDto } from '@/types/pipeline';

export type CrStatus = 'Open' | 'Resolved' | 'Verified' | 'Rejected';

const CR_STATUS_BY_NUMBER: Record<number, CrStatus> = {
  1: 'Open',
  2: 'Resolved',
  3: 'Verified',
  4: 'Rejected',
};

export const crStatus = (s: ChangeRequestDto['status']): CrStatus =>
  typeof s === 'number' ? (CR_STATUS_BY_NUMBER[s] ?? 'Open') : (s as CrStatus);

export const isCrClosed = (c: ChangeRequestDto) => {
  const s = crStatus(c.status);
  return s === 'Verified' || s === 'Rejected';
};

export const CR_STATUS_BADGE: Record<CrStatus, string> = {
  Open: 'bg-rose-50 text-rose-800 border-rose-200',
  Resolved: 'bg-amber-50 text-amber-800 border-amber-200',
  Verified: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Rejected: 'bg-studio-hover text-studio-ink-muted border-studio-line-soft',
};

/** Finding hình ảnh dùng `panelId` để chỉ khung tranh (`sceneId` để trống từ TASK-398). */
export const isVisualFinding = (ruleCode: string) =>
  ruleCode === 'VISUAL_CHARACTER_DEVIATION' || ruleCode === 'IMAGE_INCONSISTENCY';

/**
 * Phát hiện do AI nêu (khớp ConsistencyChecker.IsAiOrVisualFinding ở backend). Chỉ những phát hiện này mang màu tím;
 * phát hiện từ luật bằng code dùng màu cảnh báo.
 */
export const isAiFinding = (ruleCode: string) =>
  isVisualFinding(ruleCode) || ruleCode.startsWith('AI_CONTINUITY');

/** Phát hiện nhất quán còn cần người xử lý (BR-21). */
export const OPEN_FINDING_STATUSES = ['Open', 'Confirmed', 'NeedsClarification'];

/** Khớp độ lệch hình ảnh với trang/khung đang duyệt (ưu tiên `panelId` khi thiếu `pageId`). */
export const deviationMatchesPage = (
  d: Pick<VisualDeviationDto, 'pageId' | 'panelId'>,
  pageId: string | null | undefined,
  panelIds?: ReadonlySet<string>,
  targetPanelId?: string | null,
): boolean => {
  if (targetPanelId && d.panelId) return d.panelId === targetPanelId;
  if (!pageId) return true;
  if (d.pageId) return d.pageId === pageId;
  if (d.panelId && panelIds && panelIds.size > 0) return panelIds.has(d.panelId);
  return true;
};

/** Phát hiện lỗi 409 CONFLICT (vd: xung đột xmin khi triage đồng thời — BR-11). */
export const isConflictError = (err: unknown): boolean => {
  const e = err as {
    status?: number;
    code?: string;
    response?: { status?: number; data?: { code?: string } };
  } | null;
  const status = e?.status ?? e?.response?.status;
  const code = e?.code ?? e?.response?.data?.code;
  return status === 409 || code === 'CONFLICT';
};

export const newDraftId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

// Nháp lưu theo từng lần nộp: nộp lại là bản khác, nháp của bản cũ không còn áp dụng.
const draftKey = (scope: string, assignmentId: string, submissionId: string | null) =>
  `pf.${scope}Drafts.${assignmentId}.${submissionId ?? 'none'}`;

export function readDrafts<T>(
  scope: string,
  assignmentId: string,
  submissionId: string | null,
): T[] {
  try {
    const raw = localStorage.getItem(draftKey(scope, assignmentId, submissionId));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export function writeDrafts<T>(
  scope: string,
  assignmentId: string,
  submissionId: string | null,
  drafts: T[],
) {
  try {
    const key = draftKey(scope, assignmentId, submissionId);
    if (drafts.length === 0) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(drafts));
  } catch {
    // localStorage bị chặn: nháp chỉ sống trong phiên, màn hình vẫn dùng được
  }
}
