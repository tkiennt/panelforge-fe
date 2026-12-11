import { describe, it, expect } from 'vitest';
import { letterReworkMarks } from './letterPageState';
import type { ChangeRequestDto } from '@/types';

const cr = (over: Partial<ChangeRequestDto>): ChangeRequestDto =>
  ({
    id: 'cr',
    chapterId: 'ch',
    responsibleUserId: 'letterer',
    createdByUserId: 'editor',
    description: 'Thoại tràn bóng',
    status: 'Open',
    createdAt: '2026-12-12T00:00:00Z',
    layer: 'Lettering',
    pageId: 'page-1',
    panelId: 'p1',
    regionJson: '{"x":0.1,"y":0.2,"w":0.05,"h":0.03}',
    ...over,
  }) as ChangeRequestDto;

describe('letterReworkMarks (bóng bị trả sửa trên bàn đặt chữ)', () => {
  it('lấy phiếu lớp Chữ còn mở của người xem trên trang, kèm vùng bóng', () => {
    const marks = letterReworkMarks(
      [
        cr({ id: 'a' }),
        cr({ id: 'closed', status: 'Verified' as ChangeRequestDto['status'] }),
        cr({ id: 'art', layer: 'Artwork' }),
        cr({ id: 'other-page', pageId: 'page-2' }),
        cr({ id: 'not-mine', responsibleUserId: 'someone' }),
        cr({ id: 'no-region', regionJson: null }),
        cr({ id: 'by-panel', pageId: null }),
      ],
      'page-1',
      new Set(['p1']),
      'letterer',
    );
    expect(marks.map((m) => m.id)).toEqual(['a', 'by-panel']);
    expect(marks[0]).toEqual({
      id: 'a',
      box: { x: 0.1, y: 0.2, w: 0.05, h: 0.03 },
      comment: 'Thoại tràn bóng',
    });
  });
});
