import type { ElementSnapshotDto } from '@/services/element.service';
import type { PanelDto } from '@/types/pipeline';
import { rotatedBounds } from './keepOutZones';
import { parseBoundingBox } from '@/shared/utils/panelBoundingBox';

/** Plan 14 §3.4, same threshold as BE LetteringWarningRules.SfxEdgeGapPx (SFX_NEAR_PANEL_EDGE). */
export const SFX_EDGE_GAP_PX = 6;

type Box = { x: number; y: number; width: number; height: number };

/**
 * Smallest gap (0 < d < 6px) between an SFX box and the edge of its panel on a side where the SFX sits inside;
 * null when the SFX is clear of every edge, touches it exactly, or overlaps it on purpose. Mirrors BE NearEdgeGap.
 */
export function sfxEdgeGap(el: Box, panel: Box): number | null {
  const gaps = [
    el.x - panel.x,
    panel.x + panel.width - (el.x + el.width),
    el.y - panel.y,
    panel.y + panel.height - (el.y + el.height),
  ].filter((g) => g > 0 && g < SFX_EDGE_GAP_PX);
  return gaps.length === 0 ? null : Math.min(...gaps);
}

/** Gap for a SOUND_EFFECT element, rotation included, against the panel it is bound to (element.panelId). */
export function sfxElementEdgeGap(
  el: ElementSnapshotDto,
  panels: readonly PanelDto[],
  pageW: number,
  pageH: number,
): number | null {
  if (el.elementType !== 'SOUND_EFFECT' || !el.panelId) return null;
  const panel = panels.find((p) => p.id === el.panelId);
  if (!panel) return null;
  const b = parseBoundingBox(panel.boundingBox, pageW, pageH);
  return sfxEdgeGap(rotatedBounds(el, el.rotation ?? 0), {
    x: b.pixelX,
    y: b.pixelY,
    width: b.pixelW,
    height: b.pixelH,
  });
}
