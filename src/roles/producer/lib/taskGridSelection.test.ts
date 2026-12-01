import { describe, it, expect } from 'vitest';
import {
  toggleCell,
  toggleColumn,
  toggleRow,
  formatPageRanges,
  isLayoutGateBlocked,
  eligibleAssignees,
  buildCellKey,
  parseCellKey,
} from './taskGridSelection';
import type { TaskGridDto } from '@/types/pipeline';

describe('taskGridSelection pure functions', () => {
  describe('buildCellKey & parseCellKey', () => {
    it('builds and parses cell key correctly', () => {
      const key = buildCellKey('p-1', 's-sketch');
      expect(key).toBe('p-1:s-sketch');
      expect(parseCellKey(key)).toEqual({ pageId: 'p-1', stageId: 's-sketch' });
    });
  });

  describe('toggleCell', () => {
    it('adds cell to selection if not present', () => {
      const sel = new Set<string>();
      const res = toggleCell(sel, 'p-1:s-sketch');
      expect(res.has('p-1:s-sketch')).toBe(true);
      expect(sel.has('p-1:s-sketch')).toBe(false); // Immutability
    });

    it('removes cell from selection if already present', () => {
      const sel = new Set<string>(['p-1:s-sketch', 'p-2:s-sketch']);
      const res = toggleCell(sel, 'p-1:s-sketch');
      expect(res.has('p-1:s-sketch')).toBe(false);
      expect(res.has('p-2:s-sketch')).toBe(true);
    });
  });

  describe('toggleColumn', () => {
    const colKeys = ['p-1:s-sketch', 'p-2:s-sketch', 'p-3:s-sketch'];

    it('selects all column cells when none or only some are selected', () => {
      const sel = new Set<string>(['p-1:s-sketch']);
      const res = toggleColumn(sel, colKeys);
      expect(colKeys.every((k) => res.has(k))).toBe(true);
    });

    it('deselects all column cells when all of them were selected', () => {
      const sel = new Set<string>([...colKeys, 'p-1:s-ink']);
      const res = toggleColumn(sel, colKeys);
      expect(colKeys.every((k) => !res.has(k))).toBe(true);
      expect(res.has('p-1:s-ink')).toBe(true); // Retains other selections
    });
  });

  describe('toggleRow', () => {
    const rowKeys = ['p-1:s-sketch', 'p-1:s-ink', 'p-1:s-letter'];

    it('selects all row cells when none or only some are selected', () => {
      const sel = new Set<string>();
      const res = toggleRow(sel, rowKeys);
      expect(rowKeys.every((k) => res.has(k))).toBe(true);
    });

    it('deselects all row cells when all of them were selected', () => {
      const sel = new Set<string>([...rowKeys]);
      const res = toggleRow(sel, rowKeys);
      expect(rowKeys.every((k) => !res.has(k))).toBe(true);
    });
  });

  describe('formatPageRanges', () => {
    it('formats [1,2,3,6,9,12,13,14] into "Tr.1–3, 6, 9, 12–14"', () => {
      expect(formatPageRanges([1, 2, 3, 6, 9, 12, 13, 14])).toBe('Tr.1–3, 6, 9, 12–14');
    });

    it('handles custom prefix', () => {
      expect(formatPageRanges([1, 2, 3, 6, 9, 12, 13, 14], 'p.')).toBe('p.1–3, 6, 9, 12–14');
    });

    it('handles empty input and single page', () => {
      expect(formatPageRanges([])).toBe('');
      expect(formatPageRanges([5])).toBe('Tr.5');
    });

    it('handles unsorted input with duplicates', () => {
      expect(formatPageRanges([3, 1, 2, 2, 6, 4, 5])).toBe('Tr.1–6');
    });
  });

  describe('isLayoutGateBlocked', () => {
    const mockGrid: TaskGridDto = {
      chapterId: 'ch-1',
      stages: [
        { id: 's-sketch', name: 'Phác thảo', stageOrder: 1, allowedRole: 'Artist' } as any,
        { id: 's-ink', name: 'Đi nét', stageOrder: 2, allowedRole: 'Artist' } as any,
        { id: 's-letter', name: 'Chữ', stageOrder: 3, allowedRole: 'Letterer' } as any,
      ],
      pages: [{ id: 'p-1', pageNumber: 1 } as any, { id: 'p-2', pageNumber: 2 } as any],
      tasks: [
        // Page 1: Stage 1 is Approved (done)
        { id: 't-1-1', pageId: 'p-1', pipelineStageId: 's-sketch', status: 'Approved' } as any,
        { id: 't-1-2', pageId: 'p-1', pipelineStageId: 's-ink', status: 'InProgress' } as any,
        // Page 2: Stage 1 is InProgress (not done)
        { id: 't-2-1', pageId: 'p-2', pipelineStageId: 's-sketch', status: 'InProgress' } as any,
        { id: 't-2-2', pageId: 'p-2', pipelineStageId: 's-ink', status: 'Unassigned' } as any,
      ],
      lots: [],
    };

    it('never blocks Stage 1 (Phác thảo)', () => {
      expect(isLayoutGateBlocked(mockGrid, 'p-1', 's-sketch')).toBe(false);
      expect(isLayoutGateBlocked(mockGrid, 'p-2', 's-sketch')).toBe(false);
    });

    it('does not block Stage >= 2 when Stage 1 is Approved (done)', () => {
      expect(isLayoutGateBlocked(mockGrid, 'p-1', 's-ink')).toBe(false);
      expect(isLayoutGateBlocked(mockGrid, 'p-1', 's-letter')).toBe(false);
    });

    it('blocks Stage >= 2 when Stage 1 is not done (e.g. InProgress or missing)', () => {
      expect(isLayoutGateBlocked(mockGrid, 'p-2', 's-ink')).toBe(true);
      expect(isLayoutGateBlocked(mockGrid, 'p-2', 's-letter')).toBe(true);
      // Non-existent page
      expect(isLayoutGateBlocked(mockGrid, 'p-99', 's-ink')).toBe(true);
    });
  });

  describe('eligibleAssignees', () => {
    const stages = [
      { id: 's-sketch', name: 'Phác thảo', stageOrder: 1, allowedRole: 'Artist' },
      { id: 's-ink', name: 'Đi nét', stageOrder: 2, allowedRole: 'Artist' },
      { id: 's-letter', name: 'Chữ', stageOrder: 3, allowedRole: 'Letterer' },
      { id: 's-script', name: 'Kịch bản', stageOrder: 0, allowedRole: 'Writer' },
    ];

    const members = [
      { userId: 'u-artist', fullName: 'Artist One', role: 'Artist', status: 'Active' },
      { userId: 'u-letterer', fullName: 'Letterer One', role: 'Letterer', status: 'Active' },
      { userId: 'u-writer', fullName: 'Writer One', role: 'Writer', status: 'Active' },
      { userId: 'u-inactive', fullName: 'Artist Inactive', role: 'Artist', status: 'Inactive' },
      { userId: 'u-invited', fullName: 'Artist Invited', role: 'Artist', status: 'Invited' },
    ];

    it('returns only active Artist for drawing stages', () => {
      const selection = new Set(['p-1:s-sketch', 'p-2:s-ink']);
      const candidates = eligibleAssignees(selection, stages, members);
      expect(candidates.map((c) => c.userId)).toEqual(['u-artist']);
    });

    it('returns Artist when both drawing and lettering stages are selected (since Artist can hold Letterer)', () => {
      const selection = new Set(['s-sketch', 's-letter']);
      const candidates = eligibleAssignees(selection, stages, members);
      // Artist can hold Artist and Letterer; Letterer cannot hold Artist
      expect(candidates.map((c) => c.userId)).toEqual(['u-artist']);
    });

    it('returns Letterer and Artist when only lettering stage is selected', () => {
      const selection = new Set(['p-1:s-letter']);
      const candidates = eligibleAssignees(selection, stages, members);
      expect(candidates.map((c) => c.userId).sort()).toEqual(['u-artist', 'u-letterer'].sort());
    });

    it('returns empty list when incompatible stages are selected (e.g. Artist + Writer)', () => {
      const selection = new Set(['p-1:s-sketch', 'p-1:s-script']);
      const candidates = eligibleAssignees(selection, stages, members);
      expect(candidates).toEqual([]);
    });

    it('ignores inactive and invited members', () => {
      const selection = new Set(['s-sketch']);
      const candidates = eligibleAssignees(selection, stages, members);
      expect(candidates.some((c) => c.userId === 'u-inactive')).toBe(false);
      expect(candidates.some((c) => c.userId === 'u-invited')).toBe(false);
    });
  });
});
