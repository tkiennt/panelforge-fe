import type { ElementSnapshotDto } from '@/services/element.service';
import type { SfxViewMode } from '@/roles/letterer/components/TranslationDeskCanvas';

export type { SfxViewMode };

/** Bóng chữ vẽ trên ảnh trang ở tab Bản dịch (E12). */
export interface TextBox {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  elementType: string;
  rotation: number;
  zIndex: number;
  style?: ElementSnapshotDto['style'];
  /** Có khi Editor chọn được bóng này để yêu cầu sửa. */
  pickKey?: string;
  label?: string;
}

const isSfxBox = (b: TextBox) => b.elementType.toUpperCase().includes('SOUND');

/**
 * TASK-14.1: chế độ xem SFX trên ảnh bản dịch, cùng nghĩa với bàn dịch L12. Gốc: SFX gốc thay SFX dịch;
 * Song song: SFX gốc mờ nằm dưới bản dịch để so hướng và cỡ; Dịch: đúng như người đọc thấy.
 */
export const applySfxView = (
  source: TextBox[],
  target: TextBox[],
  mode: SfxViewMode,
): { boxes: TextBox[]; underlay: TextBox[] } => {
  if (mode === 'translated') return { boxes: target, underlay: [] };
  const sourceSfx = source.filter(isSfxBox).map(({ pickKey: _pick, label: _label, ...b }) => b);
  if (mode === 'overlay') return { boxes: target, underlay: sourceSfx };
  return { boxes: [...target.filter((b) => !isSfxBox(b)), ...sourceSfx], underlay: [] };
};
