import type { ChangeRequestLayer, StageTaskChangeItemRequest } from '@/types/pipeline';

/** Một khung người duyệt đã chọn để trả sửa, kèm nhận xét riêng (Q35 / BR-39). */
export interface PanelCommentDraft {
  panelId: string;
  comment: string;
}

export type PanelChangeItemsIssue =
  { code: 'NO_FRAME' } | { code: 'MISSING_COMMENT'; count: number };

/** Lý do chưa gửi được yêu cầu sửa; null khi đã đủ khung và nhận xét. */
export function getPanelChangeItemsIssue(
  drafts: PanelCommentDraft[],
): PanelChangeItemsIssue | null {
  if (drafts.length === 0) return { code: 'NO_FRAME' };
  const missing = drafts.filter((d) => !d.comment.trim()).length;
  return missing > 0 ? { code: 'MISSING_COMMENT', count: missing } : null;
}

export function buildPanelChangeItems(
  drafts: PanelCommentDraft[],
  layer: ChangeRequestLayer,
): StageTaskChangeItemRequest[] {
  return drafts.map((d) => ({ panelId: d.panelId, layer, comment: d.comment.trim() }));
}
