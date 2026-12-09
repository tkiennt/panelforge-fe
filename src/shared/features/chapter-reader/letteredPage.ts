import { panelService } from '@/services/panel.service';
import { elementService } from '@/services/element.service';
import { pipelineService } from '@/services/pipeline.service';
import { artworkService, resolveArtworkUrl } from '@/services/artwork.service';
import { buildPageComposite } from '@/shared/utils/compositePageRenderer';
import { loadPreviousStageArtworks } from '@/shared/utils/stageArtworks';

/**
 * Ảnh trang đã ghép tranh bản mới nhất của mọi công đoạn (kể cả chưa duyệt) với thoại và SFX của Letterer,
 * để đọc như truyện thật. Trả '' khi trang chưa có tranh lẫn chữ.
 */
export async function renderLetteredPage(
  chapterId: string,
  seriesId: string,
  pageId: string,
): Promise<string> {
  const pipeline = await pipelineService.getSeriesPipeline(seriesId).catch(() => null);
  const stages = pipeline?.stages ?? [];
  const [panels, snapshot, artworks] = await Promise.all([
    panelService.getPanelsByPage(pageId).catch(() => []),
    elementService.getPageSnapshot(pageId).catch(() => ({ elements: [] })),
    loadPreviousStageArtworks(chapterId, seriesId, pageId, undefined, {
      stages,
      approvedStageIds: stages.map((s) => s.id),
    }).catch(() => []),
  ]);
  if (artworks.length === 0 && (snapshot.elements ?? []).length === 0) return '';
  const rendered = await buildPageComposite({
    panels,
    artworks,
    elements: snapshot.elements ?? [],
    drawText: true,
    getAccessUrl: async (assetRefId) =>
      resolveArtworkUrl((await artworkService.getArtworkAccessLink(chapterId, assetRefId)).url),
  });
  return rendered.dataUrl;
}
