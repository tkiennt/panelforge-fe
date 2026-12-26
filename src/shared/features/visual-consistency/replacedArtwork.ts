/**
 * Luật mặc định chọn tab 'page' hay 'panel' khi Artist chưa tự bấm chọn chế độ cho trang.
 * Trang có ảnh cả trang cùng công đoạn với createdAt >= mọi ảnh khung (và không có ảnh khung chờ lưu)
 * mặc định hiện ảnh cả trang để khớp bản Backend chọn khi phát hành.
 */
export function resolveDefaultArtworkUploadMode(params: {
  stageArtworks: ReadonlyArray<{ panelId?: string | null; createdAt?: string | null }>;
  hasPersistedPanels: boolean;
  hasPendingPanelUpload: boolean;
}): 'page' | 'panel' {
  const { stageArtworks, hasPersistedPanels, hasPendingPanelUpload } = params;
  if (!hasPersistedPanels) return 'page';
  if (hasPendingPanelUpload || stageArtworks.length === 0) return 'panel';

  let latestPageCreatedAt: number | null = null;
  let latestPanelCreatedAt: number | null = null;

  for (const art of stageArtworks) {
    const ts = art.createdAt ? Date.parse(art.createdAt) : Number.NaN;
    if (!art.panelId) {
      if (latestPageCreatedAt === null || (!Number.isNaN(ts) && ts > latestPageCreatedAt)) {
        latestPageCreatedAt = Number.isNaN(ts) ? Number.NEGATIVE_INFINITY : ts;
      }
    } else if (latestPanelCreatedAt === null || (!Number.isNaN(ts) && ts > latestPanelCreatedAt)) {
      latestPanelCreatedAt = Number.isNaN(ts) ? Number.NEGATIVE_INFINITY : ts;
    }
  }

  if (latestPageCreatedAt === null) return 'panel';
  if (latestPanelCreatedAt === null) return 'page';
  if (!Number.isFinite(latestPageCreatedAt)) return 'panel';
  if (!Number.isFinite(latestPanelCreatedAt)) return 'page';
  return latestPageCreatedAt >= latestPanelCreatedAt ? 'page' : 'panel';
}

export interface StageArtworkRef {
  id: string;
  panelId?: string | null;
  versionNumber: number;
  createdAt?: string | null;
}

/**
 * Cảnh báo Vision chấm trên ảnh đã bị thay: trang có ảnh cả trang mới hơn, hoặc khung có phiên bản mới hơn.
 * Backend không tự chuyển các cảnh báo này sang Stale nên FE suy ra từ artwork của công đoạn đang xem.
 */
export function isDeviationOnReplacedArtwork(
  deviation: { panelId?: string | null; assetReferenceId?: string | null; detectedAt: string },
  stageArtworks: ReadonlyArray<StageArtworkRef>,
): boolean {
  if (!deviation.assetReferenceId) return false;
  const pageIsCurrent =
    resolveDefaultArtworkUploadMode({
      stageArtworks,
      hasPersistedPanels: true,
      hasPendingPanelUpload: false,
    }) === 'page';
  const scope = pageIsCurrent ? null : (deviation.panelId ?? null);
  const current = stageArtworks
    .filter((art) => (art.panelId ?? null) === scope)
    .reduce<StageArtworkRef | null>(
      (best, art) => (!best || art.versionNumber > best.versionNumber ? art : best),
      null,
    );
  if (!current || current.id === deviation.assetReferenceId) return false;
  return (
    stageArtworks.some((art) => art.id === deviation.assetReferenceId) ||
    Date.parse(current.createdAt ?? '') > Date.parse(deviation.detectedAt)
  );
}
