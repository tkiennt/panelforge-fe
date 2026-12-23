import type { PageDto } from '@/services/page.service';
import { artworkService, resolveArtworkUrl } from '@/services/artwork.service';
import type { AssetReferenceDto, PanelDto } from '@/types/pipeline';
import type { PanelArtworkData } from '@/shared/components/PanelFrameOverlay';

export interface FullPageArtwork {
  id?: string;
  versionNumber?: number;
  imageUrl: string;
  fileName: string;
  isVisible: boolean;
}

export interface PageArtworks {
  pageId: string;
  /** Tranh của đúng công đoạn đang xem (dùng cho dải phiên bản). */
  stageArtworks: AssetReferenceDto[];
  /** Công đoạn đang xem chưa có tranh: các tranh công đoạn trước đang hiện làm nền tham chiếu. */
  inheritedArtworks: AssetReferenceDto[];
  fullPage: FullPageArtwork | null;
  panelArtworks: Record<string, PanelArtworkData>;
}

export const isPlaceholderPage = (pageId: string) =>
  !pageId || pageId.startsWith('default-page-') || pageId.startsWith('page-default-');

/** Ảnh cả trang mới hơn mọi ảnh khung thì ảnh khung đã bị thay: không kế thừa sang công đoạn sau. */
export function dropReplacedPanelArtworks(artworks: AssetReferenceDto[]): AssetReferenceDto[] {
  const newest = (list: AssetReferenceDto[]) =>
    Math.max(...list.map((art) => Date.parse(art.createdAt) || 0));
  const pageArtworks = artworks.filter((art) => !art.panelId);
  const panelArtworks = artworks.filter((art) => art.panelId);
  if (!pageArtworks.length || !panelArtworks.length) return artworks;
  return newest(pageArtworks) >= newest(panelArtworks) ? pageArtworks : artworks;
}

/**
 * Tranh đã lưu của một trang: nhóm theo khung (hoặc cả trang), lấy bản mới nhất và xin link xem.
 * Công đoạn đang xem chưa có tranh thì lấy tranh mới nhất của các công đoạn trước.
 */
export async function fetchPageArtworks(
  chapterId: string,
  page: PageDto,
  stageId: string | undefined,
  pagePanels: PanelDto[],
): Promise<PageArtworks> {
  const empty: PageArtworks = {
    pageId: page.id,
    stageArtworks: [],
    inheritedArtworks: [],
    fullPage: null,
    panelArtworks: {},
  };
  if (isPlaceholderPage(page.id)) return empty;

  let artworks: AssetReferenceDto[];
  let stageArtworks: AssetReferenceDto[];
  let inheritedArtworks: AssetReferenceDto[] = [];
  try {
    const stageRaw = await artworkService.getArtworks(chapterId, page.id, stageId);
    stageArtworks = Array.isArray(stageRaw) ? stageRaw : [];
    artworks = stageArtworks;
    // Công đoạn đang xem chưa có tranh -> dùng tranh mới nhất của các công đoạn trước
    // (vd tranh nạp ở Thumbnail khi đang xem Pencil), để Artist vẽ tiếp trên bản cũ.
    if (stageId && artworks.length === 0) {
      const fallbackRaw = await artworkService.getArtworks(chapterId, page.id);
      inheritedArtworks = dropReplacedPanelArtworks(Array.isArray(fallbackRaw) ? fallbackRaw : []);
      artworks = inheritedArtworks;
    }
  } catch {
    return empty;
  }
  if (!artworks.length) return { ...empty, stageArtworks };

  // Nhóm theo panelId (hoặc '__PAGE__' cho tranh cả trang); lấy bản mới nhất của từng khung/trang
  const latestByGroup = new Map<string, AssetReferenceDto>();
  artworks.forEach((art) => {
    const key = art.panelId || '__PAGE__';
    const existing = latestByGroup.get(key);
    // versionNumber chỉ tăng trong cùng công đoạn, nên khác công đoạn thì so theo thời điểm tạo
    const isNewer = !existing
      ? true
      : art.pipelineStageId === existing.pipelineStageId
        ? art.versionNumber > existing.versionNumber
        : Date.parse(art.createdAt) > Date.parse(existing.createdAt);
    if (isNewer) {
      latestByGroup.set(key, art);
    }
  });

  const panelMap = new Map<string, PanelDto>();
  pagePanels.forEach((p) => panelMap.set(p.id, p));

  let fullPage: FullPageArtwork | null = null;
  const panelArtworks: Record<string, PanelArtworkData> = {};

  await Promise.all(
    Array.from(latestByGroup.values()).map(async (art) => {
      try {
        const link = await artworkService.getArtworkAccessLink(chapterId, art.id);
        if (!link?.url) return;
        const imageUrl = resolveArtworkUrl(link.url);

        if (!art.panelId || art.panelId === '__PAGE__') {
          fullPage = {
            id: art.id,
            versionNumber: art.versionNumber,
            imageUrl,
            fileName: art.fileName || 'sketch.png',
            isVisible: true,
          };
        } else {
          const pnl = panelMap.get(art.panelId);
          const panelNum = pnl?.panelNumber || pnl?.readingOrder || 1;
          panelArtworks[art.panelId] = {
            id: art.id,
            panelId: art.panelId,
            panelNumber: panelNum,
            imageUrl,
            fileName: art.fileName || `Khung #${panelNum}`,
            uploadedAt: art.createdAt || new Date().toISOString(),
          };
        }
      } catch {
        // Bỏ qua lỗi nạp link của từng ảnh để không ảnh hưởng các ảnh khác
      }
    }),
  );

  return { pageId: page.id, stageArtworks, inheritedArtworks, fullPage, panelArtworks };
}
