import { describe, expect, it } from 'vitest';
import { eligibleAssignees, seriesAssignableMembers } from './taskGridSelection';

const ws = (userId: string, role: string, status = 'Active') => ({ userId, role, status });

describe('seriesAssignableMembers', () => {
  it('lấy vai theo series; chỉ Producer của Studio được nhận khi chưa có vai trong series', () => {
    const members = seriesAssignableMembers(
      [
        ws('producer', 'Producer'),
        ws('letterer', 'Member'),
        ws('legacy-artist', 'Artist'),
        ws('member', 'Member'),
      ],
      [
        { userId: 'letterer', seriesRole: 'Letterer' },
        { userId: 'left', seriesRole: 'Artist', status: 'Rejected' },
      ],
    );

    expect(members.map((m) => [m.userId, m.role])).toEqual([
      ['producer', 'Producer'],
      ['letterer', 'Letterer'],
    ]);
  });

  it('người có vai Artist cũ ở Workspace nhưng không ở series không được giao Pencil', () => {
    const members = seriesAssignableMembers([ws('legacy-artist', 'Artist')], []);
    const stages = [{ id: 'pencil', allowedRole: 'Artist' }];

    expect(eligibleAssignees(['pencil'], stages, members)).toEqual([]);
  });
});
