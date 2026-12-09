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
  const maskId = React.useId();
  return (
    <div className='pointer-events-none absolute inset-0' data-testid='sfx-highlight-overlay'>
      {boxes.length > 0 && (
        <svg className='absolute inset-0 h-full w-full' aria-hidden='true'>
          <defs>
            <mask id={maskId}>
              <rect width='100%' height='100%' fill='white' />
              {boxes.map((b) => (
                <rect
                  key={b.id}
                  x={`${b.left}%`}
                  y={`${b.top}%`}
                  width={`${b.width}%`}
                  height={`${b.height}%`}
                  rx='2'
                  fill='black'
                />
              ))}
            </mask>
          </defs>
          <rect
            width='100%'
            height='100%'
            fill='rgba(28,25,23,0.35)'
            mask={`url(#${maskId})`}
          />
        </svg>
      )}
      {boxes.map((b) => (
        <div
          key={b.id}
          title={b.text}
          className='absolute rounded-sm border-2 border-amber-500'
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
