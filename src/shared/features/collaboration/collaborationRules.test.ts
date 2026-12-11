import { describe, it, expect } from 'vitest';
import {
  buildRegionJson,
  countUnclosed,
  describeRegion,
  hasCurrentArtwork,
  isOverdue,
  isRegionInputValid,
  isReviewerRole,
  normalizeRole,
} from './collaborationRules';

describe('vai trò', () => {
  it('chuẩn hóa hoa/thường và nhận Editor, Producer là người duyệt', () => {
    expect(normalizeRole('Artist')).toBe('ARTIST');
    expect(isReviewerRole('Editor')).toBe(true);
    expect(isReviewerRole('PRODUCER')).toBe(true);
    expect(isReviewerRole('WRITER')).toBe(false);
    expect(isReviewerRole(null)).toBe(false);
  });
});

describe('artwork', () => {
  const art = (createdAt: string, pageId = 'page-1', stage = 'stage-1', panelId?: string) => ({
    pageId,
    pipelineStageId: stage,
    createdAt,
    panelId,
  });

  it('hasCurrentArtwork: đúng trang và đúng stage', () => {
    expect(hasCurrentArtwork([art('2026-10-06T10:00:00Z')], 'page-1', 'stage-1', null)).toBe(true);
    expect(
      hasCurrentArtwork([art('2026-10-06T10:00:00Z', 'page-2')], 'page-1', 'stage-1', null),
    ).toBe(false);
    expect(
      hasCurrentArtwork(
        [art('2026-10-06T10:00:00Z', 'page-1', 'stage-2')],
        'page-1',
        'stage-1',
        null,
      ),
    ).toBe(false);
    expect(hasCurrentArtwork([], 'page-1', 'stage-1', null)).toBe(false);
    expect(hasCurrentArtwork([art('2026-10-06T10:00:00Z')], null, 'stage-1', null)).toBe(false);
  });

  it('hasCurrentArtwork: thoả mãn khi có ảnh cả trang HOẶC tất cả panel có ảnh riêng', () => {
    const panels = ['p-1', 'p-2'];
    // Chỉ có ảnh cả trang -> true
    expect(
      hasCurrentArtwork([art('2026-10-06T10:00:00Z')], 'page-1', 'stage-1', null, panels),
    ).toBe(true);

    // Có ảnh từng panel nhưng thiếu 1 panel -> false
    expect(
      hasCurrentArtwork(
        [art('2026-10-06T10:00:00Z', 'page-1', 'stage-1', 'p-1')],
        'page-1',
        'stage-1',
        null,
        panels,
      ),
    ).toBe(false);

    // Đủ ảnh cho tất cả panel -> true
    expect(
      hasCurrentArtwork(
        [
          art('2026-10-06T10:00:00Z', 'page-1', 'stage-1', 'p-1'),
          art('2026-10-06T10:00:00Z', 'page-1', 'stage-1', 'p-2'),
        ],
        'page-1',
        'stage-1',
        null,
        panels,
      ),
    ).toBe(true);
  });

  it('sau khi bị trả về phải có bản mới hơn lần từ chối (BR-01)', () => {
    const rejectedAt = '2026-10-06T12:00:00Z';
    expect(hasCurrentArtwork([art('2026-10-06T11:00:00Z')], 'page-1', 'stage-1', rejectedAt)).toBe(
      false,
    );
    expect(hasCurrentArtwork([art('2026-10-06T12:00:00Z')], 'page-1', 'stage-1', rejectedAt)).toBe(
      true,
    );
    expect(hasCurrentArtwork([art('2026-10-06T13:00:00Z')], 'page-1', 'stage-1', rejectedAt)).toBe(
      true,
    );
  });
});

describe('countUnclosed', () => {
  it('countUnclosed phân biệt nộp lại (Open) với duyệt (Open + Resolved)', () => {
    const crs = [
      { status: 'Open' },
      { status: 'Resolved' },
      { status: 'Verified' },
      { status: 'Rejected' },
    ] satisfies { status: 'Open' | 'Resolved' | 'Verified' | 'Rejected' }[];
    expect(countUnclosed(crs, false)).toBe(1);
    expect(countUnclosed(crs, true)).toBe(2);
  });
});

describe('vùng ChangeRequest', () => {
  it('đổi phần trăm sang JSON chuẩn hóa 0–1', () => {
    expect(JSON.parse(buildRegionJson({ x: '10', y: '20', w: '30', h: '40' })!)).toEqual({
      x: 0.1,
      y: 0.2,
      w: 0.3,
      h: 0.4,
    });
  });

  it('để trống hoàn toàn thì không có vùng và hợp lệ', () => {
    expect(buildRegionJson({})).toBeNull();
    expect(buildRegionJson({ x: '', y: ' ', w: '', h: '' })).toBeNull();
    expect(isRegionInputValid({})).toBe(true);
  });

  it.each<[Partial<Record<'x' | 'y' | 'w' | 'h', string>>, string]>([
    [{ x: '10', y: '20', w: '30' }, 'thiếu h'],
    [{ x: '90', y: '0', w: '20', h: '10' }, 'vượt khỏi ảnh'],
    [{ x: '0', y: '0', w: '0', h: '10' }, 'w = 0'],
    [{ x: '-5', y: '0', w: '10', h: '10' }, 'âm'],
    [{ x: 'abc', y: '0', w: '10', h: '10' }, 'không phải số'],
  ])('nhập dở hoặc sai bị chặn (%j: %s)', (input) => {
    expect(buildRegionJson(input)).toBeNull();
    expect(isRegionInputValid(input)).toBe(false);
  });

  it('describeRegion đọc được JSON Backend trả về, JSON hỏng thì null', () => {
    expect(describeRegion('{"x":0.1,"y":0.2,"w":0.3,"h":0.4}')).toBe(
      'x 10%, y 20%, rộng 30%, cao 40%',
    );
    expect(describeRegion('not json')).toBeNull();
    expect(describeRegion(null)).toBeNull();
  });
});

describe('isOverdue', () => {
  it('quá hạn khi hạn đã qua', () => {
    const now = new Date('2026-10-06T12:00:00Z');
    expect(isOverdue('2026-10-05T00:00:00Z', now)).toBe(true);
    expect(isOverdue('2026-10-07T00:00:00Z', now)).toBe(false);
    expect(isOverdue(null, now)).toBe(false);
  });
});
