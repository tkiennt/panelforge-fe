import type { AiImageDraftDto } from '@/services/aiImageDrafts.service';
import type { ScriptVersionRow } from '@/services/chapter.service';

/** Trạng thái một panel trên AI Studio, suy ra từ các nháp của panel. */
export type AiPanelState = 'empty' | 'running' | 'ready' | 'chosen' | 'failed';

/** Ảnh đã chốt thắng mọi trạng thái; sau đó là đang sinh, chờ chọn, lỗi. Nháp đã bỏ không tính. */
export const panelStateOf = (drafts: AiImageDraftDto[] | undefined): AiPanelState => {
  const live = (drafts ?? []).filter((d) => d.status !== 'Discarded');
  if (live.some((d) => d.status === 'Used')) return 'chosen';
  if (live.some((d) => d.status === 'Queued' || d.status === 'Running')) return 'running';
  if (live.some((d) => d.status === 'Ready')) return 'ready';
  if (live.some((d) => d.status === 'Failed')) return 'failed';
  return 'empty';
};

/** Nháp mới nhất lên trước (filmstrip đọc từ trái sang). */
export const sortDraftsNewestFirst = (drafts: AiImageDraftDto[]): AiImageDraftDto[] =>
  [...drafts].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

/** Dòng kịch bản của đúng panel (theo số trang + số panel), bỏ hàng tiêu đề page/panel. */
export const scriptRowsForPanel = (
  rows: ScriptVersionRow[] | undefined,
  pageNumber: number,
  panelNumber: number,
): ScriptVersionRow[] =>
  (rows ?? []).filter(
    (r) =>
      r.page === pageNumber &&
      r.panel === panelNumber &&
      r.type !== 'page' &&
      r.type !== 'panel' &&
      r.text.trim().length > 0,
  );

/** Tiến độ chốt ảnh của trang đang mở. */
export const chosenCount = (states: AiPanelState[]): number =>
  states.filter((s) => s === 'chosen').length;

/** Query key trạng thái nộp chương ảnh AI (Plan 19 §6), dùng chung Editor AI Studio và hàng duyệt của Producer. */
export const aiSubmissionKey = (chapterId: string) => ['ai-submission', chapterId] as const;
