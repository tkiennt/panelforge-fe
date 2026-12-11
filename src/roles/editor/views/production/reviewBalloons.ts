import type { ElementSnapshotDto } from '@/services/element.service';
import type { BalloonType } from '@/shared/features/lettering/useLetteringBalloons';
import type { Box } from '@/roles/editor/views/artwork-review/artworkModel';

const BALLOON_TYPES = new Set<string>([
  'SPEECH_BALLOON',
  'THOUGHT_BALLOON',
  'NARRATION_BOX',
  'SOUND_EFFECT',
] satisfies BalloonType[]);

export interface ReviewBalloon {
  id: string;
  number: number;
  text: string;
  panelId: string | null;
  /** Khung bóng, toạ độ 0–1 theo trang (cùng cách lưu regionJson của phiếu sửa). */
  box: Box;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Bóng thoại còn hiệu lực của trang, đánh số theo thứ tự đọc. */
export function reviewBalloons(
  elements: ElementSnapshotDto[],
  pageW: number,
  pageH: number,
): ReviewBalloon[] {
  return elements
    .filter((el) => !el.isRemoved && BALLOON_TYPES.has(el.elementType.toUpperCase()))
    .sort(
      (a, b) =>
        (a.readingOrder ?? Number.MAX_SAFE_INTEGER) - (b.readingOrder ?? Number.MAX_SAFE_INTEGER),
    )
    .map((el, i) => {
      const x = clamp01(el.x / pageW);
      const y = clamp01(el.y / pageH);
      return {
        id: el.elementId,
        number: i + 1,
        text: el.renderedText ?? el.content ?? '',
        panelId: el.panelId ?? null,
        box: {
          x,
          y,
          w: Math.min(1 - x, Math.max(0, el.width / pageW)),
          h: Math.min(1 - y, Math.max(0, el.height / pageH)),
        },
      };
    })
    .filter((b) => b.box.w > 0 && b.box.h > 0);
}

/** Vùng nháp trùng khung bóng (bóng đã được chọn làm đích trả sửa). */
export const isSameBox = (a: Box, b: Box) =>
  Math.abs(a.x - b.x) < 1e-6 &&
  Math.abs(a.y - b.y) < 1e-6 &&
  Math.abs(a.w - b.w) < 1e-6 &&
  Math.abs(a.h - b.h) < 1e-6;
