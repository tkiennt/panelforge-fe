import { describe, it, expect } from 'vitest';
import { sfxBoxes } from './SfxHighlightOverlay';
import type { ElementSnapshotDto } from '@/services/element.service';

const el = (over: Partial<ElementSnapshotDto>): ElementSnapshotDto => ({
  elementId: 'e',
  elementType: 'SOUND_EFFECT',
  zIndex: 1,
  x: 120,
  y: 180,
  width: 240,
  height: 90,
  isRemoved: false,
  content: 'BÙM',
  ...over,
});

describe('sfxBoxes (bộ lọc Chỉ SFX)', () => {
  it('chỉ lấy SFX chưa xoá, đổi toạ độ px sang % trang', () => {
    const boxes = sfxBoxes(
      [
        el({ elementId: 'a' }),
        el({ elementId: 'b', elementType: 'SPEECH_BALLOON' }),
        el({ elementId: 'c', isRemoved: true }),
      ],
      1200,
      1800,
    );
    expect(boxes).toEqual([{ id: 'a', text: 'BÙM', left: 10, top: 10, width: 20, height: 5 }]);
  });
});
