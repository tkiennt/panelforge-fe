import { describe, it, expect } from 'vitest';
import { seriesRolesOf, workConflictReason } from './seriesWork.service';

describe('seriesRolesOf (plan 41)', () => {
  it('keeps the primary role first and adds one desk per held work type', () => {
    expect(seriesRolesOf('WRITER', ['Script', 'Artwork', 'Translation'])).toEqual({
      role: 'WRITER',
      roles: ['WRITER', 'ARTIST', 'LETTERER'],
    });
  });

  it('falls back to the first work type when there is no primary role', () => {
    expect(seriesRolesOf(null, ['Review'])).toEqual({ role: 'EDITOR', roles: ['EDITOR'] });
    expect(seriesRolesOf(null, null)).toEqual({ role: null, roles: [] });
  });
});

describe('workConflictReason', () => {
  const axiosError = (data: unknown) => ({ response: { status: 409, data } });

  it('reads blockedReason from a 409 WORK_CONFLICT body', () => {
    expect(
      workConflictReason(
        axiosError({ code: 'WORK_CONFLICT', errorDetails: { blockedReason: 'REVIEWER_LOCKED' } }),
      ),
    ).toBe('REVIEWER_LOCKED');
    expect(
      workConflictReason({
        data: { code: 'WORK_CONFLICT', errorDetails: { blockedReason: 'HOLDS_PRODUCTION_WORK' } },
      }),
    ).toBe('HOLDS_PRODUCTION_WORK');
  });

  it('ignores other errors', () => {
    expect(workConflictReason(axiosError({ code: 'VERSION_CONFLICT' }))).toBeNull();
    expect(workConflictReason(new Error('x'))).toBeNull();
  });
});
