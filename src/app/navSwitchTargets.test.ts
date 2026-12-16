import { describe, expect, it } from 'vitest';
import { seriesSwitchPath, studioSwitchPath } from './navSwitchTargets';

describe('studioSwitchPath (TASK-42.6 #2)', () => {
  it.each([
    ['/workspaces/ws-A', '/workspaces/ws-B'],
    ['/workspaces/ws-A/my-work', '/workspaces/ws-B/my-work'],
    ['/workspaces/ws-A/schedule', '/workspaces/ws-B/schedule'],
    ['/workspaces/ws-A/board', '/workspaces/ws-B/board'],
    // Trang studio vai sáng tác không có, hoặc đang trong series (không có ở studio khác).
    ['/workspaces/ws-A/settings', '/workspaces/ws-B'],
    ['/workspaces/ws-A/series/se-1/overview', '/workspaces/ws-B'],
    ['/workspaces/ws-A/series/se-1/production', '/workspaces/ws-B'],
  ])('%s → %s', (from, to) => {
    expect(studioSwitchPath(from, 'ws-B')).toBe(to);
  });
});

describe('seriesSwitchPath (TASK-42.6 #2)', () => {
  const S = '/workspaces/ws/series/se-A';
  const T = '/workspaces/ws/series/se-B';

  it.each([
    ['WRITER', `${S}/bible`, '', `${T}/bible`],
    ['ARTIST', `${S}/story`, '', `${T}/story`],
    ['LETTERER', `${S}/work`, '?flags=overdue', `${T}/work`],
    ['ARTIST', `${S}/read`, '', `${T}/read`],
    // Chương của series cũ không mang sang series mới.
    ['LETTERER', `${S}/production`, '?chapter=c1&tab=loc', `${T}/production`],
    ['WRITER', `${S}/my-work`, '?view=feedback', `${T}/my-work?view=feedback`],
  ])('%s giữ trang con %s', (role, from, search, to) => {
    expect(seriesSwitchPath(from, search, 'ws', 'se-B', role)).toBe(to);
  });

  it.each([
    // Góp ý kịch bản chỉ có ở Writer.
    ['ARTIST', `${S}/my-work`, '?view=feedback'],
    ['WRITER', `${S}/my-work`, ''],
    // Trang con không có ở vai mới / bàn làm việc / trang theo chương.
    ['LETTERER', `${S}/script`, ''],
    ['ARTIST', `${S}/chapters/c1/review`, ''],
    ['WRITER', `${S}/settings`, ''],
    ['WRITER', S, ''],
    // Vai chưa biết (không thuộc ba vai sáng tác).
    ['EDITOR', `${S}/bible`, ''],
    [null, `${S}/bible`, ''],
  ])('%s ở %s%s → tổng quan series mới', (role, from, search) => {
    expect(seriesSwitchPath(from, search, 'ws', 'se-B', role)).toBe(`${T}/overview`);
  });

  it('Lịch hạn mở từ series: giữ lịch, đổi bộ lọc series', () => {
    expect(
      seriesSwitchPath('/workspaces/ws/schedule', '?series=se-A', 'ws', 'se-B', 'ARTIST'),
    ).toBe('/workspaces/ws/schedule?series=se-B');
  });
});
