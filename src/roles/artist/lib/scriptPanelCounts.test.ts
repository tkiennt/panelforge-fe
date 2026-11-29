import { describe, it, expect } from 'vitest';
import { scriptPanelCounts } from './scriptPanelCounts';
import type { ScriptTreePage, ScriptVersionDetailDto } from '@/services/chapter.service';

describe('scriptPanelCounts pure function', () => {
  it('returns empty record for null or undefined input', () => {
    expect(scriptPanelCounts(null)).toEqual({});
    expect(scriptPanelCounts(undefined)).toEqual({});
  });

  it('calculates panel count per page from ScriptTreePage[]', () => {
    const pages: ScriptTreePage[] = [
      {
        number: 1,
        panels: [{ number: 1 }, { number: 2 }, { number: 3 }, { number: 4 }],
      },
      {
        number: 2,
        panels: [{ number: 1 }, { number: 2 }],
      },
      {
        number: 3,
        panels: [],
      },
    ];

    expect(scriptPanelCounts(pages)).toEqual({
      1: 4,
      2: 2,
      3: 0,
    });
  });

  it('calculates panel count per page from { pages: ScriptTreePage[] } wrapper', () => {
    const wrapper = {
      pages: [
        {
          number: 1,
          panels: [{ number: 1 }, { number: 2 }, { number: 3 }],
        },
      ],
    };

    expect(scriptPanelCounts(wrapper)).toEqual({
      1: 3,
    });
  });

  it('calculates panel count per page from ScriptVersionDetailDto with rows', () => {
    const detail: ScriptVersionDetailDto = {
      version: {
        id: 'ver-1',
        versionNumber: 1,
        message: 'Initial',
        authorUserId: 'u1',
        createdAt: '2026-11-29T00:00:00Z',
        lineCount: 6,
        contentHash: 'hash',
      },
      rows: [
        { key: 'r1', type: 'panel', page: 1, panel: 1, text: '' },
        { key: 'r2', type: 'dialogue', page: 1, panel: 1, text: 'Hello' },
        { key: 'r3', type: 'panel', page: 1, panel: 2, text: '' },
        { key: 'r4', type: 'panel', page: 1, panel: 3, text: '' },
        { key: 'r5', type: 'panel', page: 1, panel: 4, text: '' },
        { key: 'r6', type: 'panel', page: 2, panel: 1, text: '' },
        { key: 'r7', type: 'panel', page: 2, panel: 2, text: '' },
      ],
    };

    expect(scriptPanelCounts(detail)).toEqual({
      1: 4,
      2: 2,
    });
  });
});
