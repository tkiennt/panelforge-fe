// Q23/Q24: giai đoạn theo Panel là nội dung kịch bản, đi theo thuộc tính `castRevisions` của dòng panel.
import type { PageDto } from '@/services/page.service';
import type { PanelDto } from '@/types/pipeline';
import type { ChapterCastDto } from '@/services/chapterCast.service';

export interface PanelStageCast {
  bibleEntryId: string;
  revisionId: string;
  entryName?: string;
  variantLabel?: string;
  versionNumber?: number;
  status?: string;
}

export interface PanelStageTarget {
  key: string;
  pageNumber: number;
  panelNumber: number;
  direction?: string;
}

export const panelStageKey = (pageNumber: number, panelNumber: number) =>
  `${pageNumber}.${panelNumber}`;

type RawCast = { entryId?: string; bibleEntryId?: string; revisionId: string };

/** Đọc `castRevisions` thô của panel (có thể mang `entryId` hoặc `bibleEntryId`) về một dạng. */
export function readPanelCast(panel: PanelDto | undefined): PanelStageCast[] {
  const raw = (panel as { castRevisions?: RawCast[] | null } | undefined)?.castRevisions ?? [];
  return raw
    .map((c) => ({ bibleEntryId: c.bibleEntryId || c.entryId || '', revisionId: c.revisionId }))
    .filter((c) => c.bibleEntryId && c.revisionId);
}

/** Thay (hoặc gỡ khi `revisionId` null) bản riêng của một thực thể, giữ nguyên các thực thể khác của Panel. */
export function applyPanelStage(
  current: PanelStageCast[],
  stage: PanelStageCast | { bibleEntryId: string; revisionId: null },
): PanelStageCast[] {
  const others = current.filter((c) => c.bibleEntryId !== stage.bibleEntryId);
  return stage.revisionId ? [...others, stage as PanelStageCast] : others;
}

/** Gắn tên thực thể và nhãn bản vào `castRevisions` để editor hiện nhãn cạnh tiêu đề Panel. */
export function labelPanelCast(
  casts: PanelStageCast[],
  chapterCast: ChapterCastDto | null | undefined,
): PanelStageCast[] {
  return casts.map((c) => {
    const entity = chapterCast?.entities?.find((e) => e.bibleEntryId === c.bibleEntryId);
    const rev = entity?.availableRevisions?.find((r) => r.revisionId === c.revisionId);
    return {
      ...c,
      ...(entity ? { entryName: entity.name } : {}),
      ...(rev?.variantLabel ? { variantLabel: rev.variantLabel } : {}),
      ...(rev ? { versionNumber: rev.versionNumber } : {}),
      ...(rev ? { status: rev.status } : {}),
    };
  });
}

/** Panel của chương theo thứ tự Trang → Panel, đúng cách editor đếm số Trang/Panel. */
export function listPanelTargets(pages: PageDto[], panels: PanelDto[]): PanelStageTarget[] {
  const pageNumById = new Map(pages.map((p) => [p.id, p.pageNumber]));
  return panels
    .map((p) => {
      const pageNumber =
        (p as { pageNumber?: number }).pageNumber ?? pageNumById.get(p.pageId) ?? 0;
      return {
        key: panelStageKey(pageNumber, p.panelNumber),
        pageNumber,
        panelNumber: p.panelNumber,
        ...((p as { description?: string }).description
          ? { direction: (p as { description?: string }).description }
          : {}),
      };
    })
    .filter((p) => p.pageNumber > 0)
    .sort((a, b) => a.pageNumber - b.pageNumber || a.panelNumber - b.panelNumber);
}
