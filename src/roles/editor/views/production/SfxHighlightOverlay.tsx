import React from 'react';
import type { ElementSnapshotDto } from '@/services/element.service';

/** Hộp % trên trang của các SFX còn hiệu lực (bộ lọc "Chỉ SFX", plan 14 §4.4). */
export function sfxBoxes(elements: ElementSnapshotDto[], pageW: number, pageH: number) {
  return elements
    .filter((el) => !el.isRemoved && el.elementType.toUpperCase().includes('SOUND'))
    .map((el) => ({
      id: el.elementId,
      text: el.renderedText ?? el.content ?? '',
      left: (el.x / pageW) * 100,
      top: (el.y / pageH) * 100,
      width: (el.width / pageW) * 100,
      height: (el.height / pageH) * 100,
    }));
}

/** Làm nổi SFX trên ảnh trang: phủ mờ cả trang, khoét sáng các hộp SFX. Chỉ đọc. */
export const SfxHighlightOverlay: React.FC<{
  elements: ElementSnapshotDto[];
  pageWidth: number;
  pageHeight: number;
}> = ({ elements, pageWidth, pageHeight }) => {
  const boxes = sfxBoxes(elements, pageWidth, pageHeight);
  return (
    <div className='pointer-events-none absolute inset-0' data-testid='sfx-highlight-overlay'>
      {boxes.map((b) => (
        <div
          key={b.id}
          title={b.text}
          className='absolute rounded-sm border-2 border-amber-500 shadow-[0_0_0_9999px_rgba(28,25,23,0.35)]'
          style={{
            left: `${b.left}%`,
            top: `${b.top}%`,
            width: `${b.width}%`,
            height: `${b.height}%`,
          }}
        />
      ))}
    </div>
  );
};
