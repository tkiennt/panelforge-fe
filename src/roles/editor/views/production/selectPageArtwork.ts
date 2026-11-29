import type { AssetReferenceDto } from '@/types';

export interface StageOrderInfo {
  id: string;
  stageOrder?: number;
  order?: number;
}

/**
 * Chọn ảnh cả trang cho chương đang sản xuất:
 * - Chỉ chọn ảnh cả trang (panelId trống, không dùng ảnh một khung làm ảnh cả trang);
 * - Ở công đoạn có stageOrder lớn nhất (thứ tự lấy từ lưới hoặc pipeline thật; thiếu thứ tự thì không đoán);
 * - Rồi phiên bản (versionNumber) lớn nhất trong công đoạn đó.
 * - Chưa có ảnh cả trang hoặc thiếu thứ tự công đoạn thì trả về null.
 */
export function selectPageArtwork(
  artworks: AssetReferenceDto[] | null | undefined,
  stages: StageOrderInfo[] | null | undefined,
): AssetReferenceDto | null {
  if (!artworks || artworks.length === 0) return null;
  if (!stages || stages.length === 0) return null;

  // Lập bản đồ thứ tự công đoạn
  const stageOrderMap = new Map<string, number>();
  for (const s of stages) {
    const order = typeof s.stageOrder === 'number' ? s.stageOrder : s.order;
    if (typeof order === 'number' && !Number.isNaN(order)) {
      stageOrderMap.set(s.id, order);
    }
  }

  // Thiếu thứ tự công đoạn thì không đoán
  if (stageOrderMap.size === 0) return null;

  // 1. Lọc ảnh cả trang (panelId trống) và có công đoạn xác định được thứ tự
  const fullPageArtworks: Array<{
    art: AssetReferenceDto;
    stageOrder: number;
    versionNumber: number;
  }> = [];

  for (const art of artworks) {
    // Không dùng ảnh một khung làm ảnh cả trang
    if (art.panelId && art.panelId.trim() !== '') {
      continue;
    }

    if (!art.pipelineStageId) {
      continue;
    }

    const stageOrder = stageOrderMap.get(art.pipelineStageId);
    if (stageOrder === undefined) {
      // Thiếu thứ tự công đoạn của ảnh này thì không đoán
      continue;
    }

    fullPageArtworks.push({
      art,
      stageOrder,
      versionNumber: art.versionNumber ?? 0,
    });
  }

  if (fullPageArtworks.length === 0) {
    return null;
  }

  // 2. Tìm công đoạn có stageOrder lớn nhất
  let maxStageOrder = -Infinity;
  for (const item of fullPageArtworks) {
    if (item.stageOrder > maxStageOrder) {
      maxStageOrder = item.stageOrder;
    }
  }

  // 3. Trong công đoạn đó, chọn phiên bản lớn nhất
  const inHighestStage = fullPageArtworks.filter((item) => item.stageOrder === maxStageOrder);
  inHighestStage.sort((a, b) => {
    const vDiff = b.versionNumber - a.versionNumber;
    if (vDiff !== 0) return vDiff;
    const dateA = Date.parse(a.art.createdAt || '') || 0;
    const dateB = Date.parse(b.art.createdAt || '') || 0;
    return dateB - dateA;
  });

  return inHighestStage[0].art;
}
