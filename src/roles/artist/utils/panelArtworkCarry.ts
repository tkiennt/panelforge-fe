import type { PanelDto } from '@/types/pipeline';
import type { PanelArtworkData } from '../components/desk/PanelFrameOverlay';

const byReadingOrder = (panels: PanelDto[]) =>
  [...panels].sort((a, b) => (a.readingOrder || a.panelNumber) - (b.readingOrder || b.panelNumber));

/**
 * Chuyển tranh từ bố cục cũ sang bố cục mới theo thứ tự đọc: tranh ở khung cũ thứ N sang khung
 * mới thứ N (giữ vị trí, khung cũ trống thì khung mới cùng vị trí cũng trống). Tranh ở khung cũ
 * không còn khung mới tương ứng được giữ trong lịch sử trang (orphans).
 */
export function carryArtworksByReadingOrder(
  oldPanels: PanelDto[],
  newPanels: PanelDto[],
  artworks: Record<string, PanelArtworkData>,
  existingOrphans: PanelArtworkData[] = [],
): { mapped: Record<string, PanelArtworkData>; orphans: PanelArtworkData[] } {
  const orderedTargets = byReadingOrder(newPanels);
  const mapped: Record<string, PanelArtworkData> = {};
  const orphans = [...existingOrphans];

  byReadingOrder(oldPanels).forEach((panel, index) => {
    const artwork = artworks[panel.id];
    if (!artwork) return;
    const target = orderedTargets[index];
    if (!target) {
      orphans.push(artwork);
      return;
    }
    mapped[target.id] = {
      ...artwork,
      panelId: target.id,
      panelNumber: target.panelNumber || target.readingOrder || index + 1,
    };
  });

  return { mapped, orphans };
}

export interface MergeResplitOptions {
  mode?: 'replace-all' | 'keep-uploaded';
}

/**
 * Gộp kết quả tách lại từ ảnh phác thảo:
 * - Mặc định (`mode: 'keep-uploaded'`): tranh người dùng tải lên vẫn được chuyển theo thứ tự đọc;
 *   khung mới chưa nhận tranh nào thì dùng ảnh vừa cắt; ảnh cắt tự động cũ đưa vào `discarded`.
 * - Chế độ `mode: 'replace-all'` (tách từ bản phác thảo mới): đẩy toàn bộ `previousArtworks`
 *   vào `orphans` (hoặc `discarded` nếu `source === 'auto-split'` để giải phóng URL) và áp
 *   `croppedArtworks` cho toàn bộ khung mới.
 */
export function mergeResplitArtworks(
  oldPanels: PanelDto[],
  newPanels: PanelDto[],
  previousArtworks: Record<string, PanelArtworkData>,
  croppedArtworks: Record<string, PanelArtworkData>,
  existingOrphans: PanelArtworkData[] = [],
  options?: MergeResplitOptions,
): {
  mapped: Record<string, PanelArtworkData>;
  orphans: PanelArtworkData[];
  discarded: PanelArtworkData[];
} {
  if (options?.mode === 'replace-all') {
    const orphans = [...existingOrphans];
    const discarded: PanelArtworkData[] = [];
    const seenIds = new Set<string>();

    byReadingOrder(oldPanels).forEach((panel) => {
      const artwork = previousArtworks[panel.id];
      if (!artwork) return;
      seenIds.add(panel.id);
      if (artwork.source === 'auto-split') discarded.push(artwork);
      else orphans.push(artwork);
    });

    Object.entries(previousArtworks).forEach(([panelId, artwork]) => {
      if (seenIds.has(panelId)) return;
      if (artwork.source === 'auto-split') discarded.push(artwork);
      else orphans.push(artwork);
    });

    return {
      mapped: { ...croppedArtworks },
      orphans,
      discarded,
    };
  }

  const uploaded: Record<string, PanelArtworkData> = {};
  const discarded: PanelArtworkData[] = [];
  Object.entries(previousArtworks).forEach(([panelId, artwork]) => {
    if (artwork.source === 'auto-split') discarded.push(artwork);
    else uploaded[panelId] = artwork;
  });

  const carried = carryArtworksByReadingOrder(oldPanels, newPanels, uploaded, existingOrphans);
  const mapped = { ...carried.mapped };
  Object.entries(croppedArtworks).forEach(([panelId, artwork]) => {
    if (mapped[panelId]) discarded.push(artwork);
    else mapped[panelId] = artwork;
  });

  return { mapped, orphans: carried.orphans, discarded };
}

/**
 * Bỏ ảnh tạm của các khung vừa tải lên khỏi trang, để lần nạp lại từ server lấy ảnh đã lưu.
 * Nếu còn giữ cờ pendingUpload, lần nạp lại để ảnh tạm (blob:) đè ảnh server, rồi blob bị
 * revoke nên khung hiện ảnh vỡ.
 */
export function dropUploadedArtworks(
  byPageId: Record<string, Record<string, PanelArtworkData>>,
  pageId: string,
  uploadedPanelIds: string[],
): Record<string, Record<string, PanelArtworkData>> {
  const page = byPageId[pageId];
  if (!page || uploadedPanelIds.length === 0) return byPageId;
  const nextPage = { ...page };
  uploadedPanelIds.forEach((panelId) => {
    delete nextPage[panelId];
  });
  return { ...byPageId, [pageId]: nextPage };
}

/** Giải phóng object URL của các ảnh không còn dùng. */
export function revokeArtworkUrls(artworks: PanelArtworkData[]): void {
  artworks.forEach((artwork) => {
    if (artwork.imageUrl.startsWith('blob:')) URL.revokeObjectURL(artwork.imageUrl);
  });
}
