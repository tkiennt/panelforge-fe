import { describe, expect, it } from 'vitest';
import type { BibleDesignQueueItemDto } from '@/services/bible.service';
import { compareDesignQueueItems, formatChapterNumber } from './designQueueOrder';

const item = (name: string, reviewStatus: BibleDesignQueueItemDto['reviewStatus'], chapters?: number[]) =>
  ({ entryId: name, name, reviewStatus, waitingChapterNumbers: chapters }) as unknown as BibleDesignQueueItemDto;

describe('compareDesignQueueItems', () => {
  it('orders by lowest blocked chapter numerically, then status, unblocked last', () => {
    const items = [
      item('unblocked', 'ReworkRequired'),
      item('ch10', 'Draft', [10]),
      item('ch2-submitted', 'ConceptSubmitted', [2]),
      item('ch2.5', 'Draft', [10, 2.5]),
      item('ch2-draft', 'Draft', [2]),
      item('ch2-rework', 'ReworkRequired', [2]),
    ];
    expect([...items].sort(compareDesignQueueItems).map((i) => i.name)).toEqual([
      'ch2-rework',
      'ch2-draft',
      'ch2-submitted',
      'ch2.5',
      'ch10',
      'unblocked',
    ]);
  });
});

describe('formatChapterNumber', () => {
  it('pads to two digits', () => {
    expect(formatChapterNumber(2)).toBe('02');
    expect(formatChapterNumber(12)).toBe('12');
    expect(formatChapterNumber(2.5)).toBe('02.5');
  });
});
