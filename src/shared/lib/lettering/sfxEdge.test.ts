import { describe, expect, it } from 'vitest';
import type { ElementSnapshotDto } from '@/services/element.service';
import type { PanelDto } from '@/types/pipeline';
import { sfxEdgeGap, sfxElementEdgeGap } from './sfxEdge';

// Same cases as BE SfxNearPanelEdgeTests: panel (100,100,500,400), SFX 100x60.
const panel = { x: 100, y: 100, width: 500, height: 400 };
const sfx = (x: number, y: number) => ({ x, y, width: 100, height: 60 });

describe('sfxEdgeGap', () => {
  it('warns when the SFX sits just inside an edge', () => {
    expect(sfxEdgeGap(sfx(103, 200), panel)).toBe(3);
    expect(sfxEdgeGap(sfx(300, 437), panel)).toBe(3);
  });

  it('does not warn in the middle, at exactly 0px, or when overlapping the edge', () => {
    expect(sfxEdgeGap(sfx(200, 200), panel)).toBeNull();
    expect(sfxEdgeGap(sfx(100, 200), panel)).toBeNull();
    expect(sfxEdgeGap(sfx(80, 200), panel)).toBeNull();
  });
});

describe('sfxElementEdgeGap', () => {
  const panels = [{ id: 'p1', boundingBox: '{"x":100,"y":100,"w":500,"h":400}' } as PanelDto];
  const el = (type: string, panelId: string | null) =>
    ({ elementType: type, panelId, x: 103, y: 200, width: 100, height: 60 }) as ElementSnapshotDto;

  it('only checks SOUND_EFFECT bound to a panel', () => {
    expect(sfxElementEdgeGap(el('SOUND_EFFECT', 'p1'), panels, 1200, 1800)).toBe(3);
    expect(sfxElementEdgeGap(el('SPEECH_BALLOON', 'p1'), panels, 1200, 1800)).toBeNull();
    expect(sfxElementEdgeGap(el('SOUND_EFFECT', null), panels, 1200, 1800)).toBeNull();
  });

  it('measures the rotated letters, not the unrotated box', () => {
    const tilted = { ...el('SOUND_EFFECT', 'p1'), rotation: 90 };
    expect(sfxElementEdgeGap(tilted, panels, 1200, 1800)).toBeNull();
    expect(sfxElementEdgeGap({ ...tilted, x: 83 }, panels, 1200, 1800)).toBeCloseTo(3);
  });
});
