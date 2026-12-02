import { describe, expect, it } from 'vitest';
import {
  activityTone,
  effectiveDue,
  handoverInfo,
  pickMovableCells,
  suggestReworkDue,
} from './handover';

const cell = (status: string, extra: Record<string, unknown> = {}) =>
  ({ id: status, status, isInputOutdated: false, ...extra }) as never;

describe('handover', () => {
  it('chia ô thành chưa bắt đầu / đang làm / khoá kèm lý do', () => {
    expect(handoverInfo(cell('Assigned')).group).toBe('free');
    expect(handoverInfo(cell('Unassigned')).group).toBe('free');
    expect(handoverInfo(cell('ReworkRequired')).group).toBe('handover');
    expect(handoverInfo(cell('UnderReview'))).toEqual({ group: 'locked', lockReason: 'submitted' });
    expect(handoverInfo(cell('Approved')).lockReason).toBe('approved');
    expect(handoverInfo(cell('InProgress', { isInputOutdated: true })).lockReason).toBe('outdated');
  });

  it('màu hoạt động: 24 giờ xanh, 2–3 ngày vàng, hơn 3 ngày hoặc quá hạn đỏ', () => {
    const now = new Date('2026-12-10T12:00:00Z');
    const at = (iso: string) => ({ status: 'InProgress', lastActivityAt: iso }) as never;
    expect(activityTone(at('2026-12-10T01:00:00Z'), null, now)).toBe('green');
    expect(activityTone(at('2026-12-08T12:00:00Z'), null, now)).toBe('yellow');
    expect(activityTone(at('2026-12-06T12:00:00Z'), null, now)).toBe('red');
    expect(activityTone(at('2026-12-10T11:00:00Z'), '2026-12-09T23:59:00Z', now)).toBe('red');
    expect(activityTone({ status: 'Assigned' } as never, null, now)).toBeNull();
  });

  it('hạn sửa gợi ý sau 2 ngày, dạng ngày cho ô nhập', () => {
    expect(suggestReworkDue(new Date(2026, 11, 30, 15))).toBe('2027-01-01');
  });

  it('ô Cần sửa tính hạn theo hạn sửa, ô khác theo hạn lô', () => {
    const lot = '2026-12-20T00:00:00Z';
    const rework = '2026-12-05T00:00:00Z';
    expect(effectiveDue({ status: 'ReworkRequired', reworkDueDate: rework } as never, lot)).toBe(
      rework,
    );
    expect(effectiveDue({ status: 'InProgress', reworkDueDate: rework } as never, lot)).toBe(lot);
    expect(effectiveDue({ status: 'ReworkRequired' } as never, lot)).toBe(lot);
  });

  it('tick cả cột bỏ ô khoá và đếm số ô bỏ qua', () => {
    expect(
      pickMovableCells([cell('Assigned'), cell('InProgress'), cell('Submitted'), cell('Approved')]),
    ).toEqual({ ids: ['Assigned', 'InProgress'], skipped: 2 });
  });
});
