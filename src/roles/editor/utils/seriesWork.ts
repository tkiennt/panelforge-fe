import type { EditorQueueItem } from '@/types/editorDashboard';
import type { BibleDesignQueueItemDto } from '@/services/bible.service';

export interface SeriesWorkInput {
  id: string;
  title: string;
  /** Hàng chờ vẽ Bible của series; `undefined` khi đang tải, `null` khi lỗi. */
  designQueue: BibleDesignQueueItemDto[] | null | undefined;
}

export interface SeriesWorkRow {
  id: string;
  title: string;
  /** Mục Bible chưa có người vẽ; `null` khi không tải được. */
  unassigned: number | null | undefined;
  chapterNumbers: number[];
  bibleReview: number;
}

/** Mục chưa giao: chưa có người vẽ và đã được định nghĩa (mục stub còn chờ biên kịch). */
export const countUnassignedDesign = (items: BibleDesignQueueItemDto[]) =>
  items.filter((item) => !item.assignedArtistUserId && !item.isStub).length;

export function buildSeriesWorkRows(
  series: SeriesWorkInput[],
  queue: EditorQueueItem[],
): SeriesWorkRow[] {
  const rows = series.map((s) => {
    const items = queue.filter((item) => item.seriesId === s.id);
    const chapterNumbers = [
      ...new Set(
        items
          .filter((item) => item.kind !== 'Bible' && item.chapterNumber != null)
          .map((item) => item.chapterNumber as number),
      ),
    ].sort((a, b) => a - b);
    return {
      id: s.id,
      title: s.title,
      unassigned: Array.isArray(s.designQueue)
        ? countUnassignedDesign(s.designQueue)
        : s.designQueue,
      chapterNumbers,
      bibleReview: items.filter((item) => item.kind === 'Bible').length,
    };
  });
  const load = (r: SeriesWorkRow) => (r.unassigned ?? 0) + r.chapterNumbers.length + r.bibleReview;
  // Series còn việc lên trước; thứ tự gốc giữ nguyên trong cùng nhóm.
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => Number(load(b.row) > 0) - Number(load(a.row) > 0) || a.index - b.index)
    .map(({ row }) => row);
}
