import { describe, expect, it } from 'vitest';
import { buildBackLink, buildNav, markActiveNavItem, type NavRole } from './buildNav';

const t = (key: string) => key;
const ws = 'ws-1';
const sid = 'ser-1';

const ids = (sections: ReturnType<typeof buildNav>) =>
  sections.map((s) => [s.section.replace('navigation.nav.groups.', ''), s.items.map((i) => i.id)]);

const item = (sections: ReturnType<typeof buildNav>, id: string) =>
  sections.flatMap((s) => s.items).find((i) => i.id === id);

const studio = (role: NavRole, extra: Partial<Parameters<typeof buildNav>[0]> = {}) =>
  buildNav({ level: 'studio', role, workspaceId: ws, pathname: `/workspaces/${ws}`, t, ...extra });

const series = (role: NavRole, extra: Partial<Parameters<typeof buildNav>[0]> = {}) =>
  buildNav({
    level: 'series',
    role,
    workspaceId: ws,
    seriesId: sid,
    pathname: `/workspaces/${ws}/series/${sid}/production`,
    t,
    ...extra,
  });

describe('buildNav · cấp studio', () => {
  it.each([
    [
      'PRODUCER',
      [
        ['studio', ['overview', 'myWork', 'schedule']],
        ['manage', ['people', 'revenue', 'studioSettings']],
      ],
    ],
    ['EDITOR', [['studio', ['overview', 'myWork', 'schedule']]]],
    ['WRITER', [['studio', ['overview', 'myWork', 'taskBoard', 'schedule']]]],
    ['ARTIST', [['studio', ['overview', 'myWork', 'taskBoard', 'schedule']]]],
    ['LETTERER', [['studio', ['overview', 'myWork', 'taskBoard', 'schedule']]]],
  ] as const)('%s có cùng khuôn mục', (role, expected) => {
    expect(ids(studio(role))).toEqual(expected);
  });

  it('mục ② luôn ghi "Việc của tôi", mỗi vai mở hàng việc của mình (K1)', () => {
    const href = (role: NavRole) => item(studio(role), 'myWork');
    expect(href('PRODUCER')).toMatchObject({
      label: 'navigation.nav.items.myWork',
      href: `/workspaces/${ws}/board`,
    });
    expect(href('EDITOR')).toMatchObject({
      label: 'navigation.nav.items.myWork',
      href: `/workspaces/${ws}/review-queue`,
    });
    expect(href('WRITER')?.href).toBe(`/workspaces/${ws}/my-work`);
    expect(href('LETTERER')?.href).toBe(`/workspaces/${ws}/my-work`);
  });

  it('nhóm SERIES: mọi vai mở Tổng quan series (Q2)', () => {
    const list = [{ id: sid, title: 'Series A', count: 2 }];
    expect(item(studio('EDITOR', { series: list }), `series:${sid}`)).toMatchObject({
      href: `/workspaces/${ws}/series/${sid}/overview`,
      badge: { type: 'count', count: 2 },
    });
    expect(item(studio('ARTIST', { series: list }), `series:${sid}`)?.href).toBe(
      `/workspaces/${ws}/series/${sid}/overview`,
    );
    expect(ids(studio('EDITOR'))).not.toContainEqual(expect.arrayContaining(['series']));
  });

  it('Tổng quan sáng ở trang chủ studio', () => {
    expect(item(studio('WRITER'), 'overview')?.isActive).toBe(true);
    expect(
      item(studio('WRITER', { pathname: `/workspaces/${ws}/schedule` }), 'overview')?.isActive,
    ).toBe(false);
  });
});

describe('buildNav · cấp series', () => {
  it.each([
    [
      'PRODUCER',
      [
        ['seriesResources', ['seriesOverview', 'bible', 'crew', 'seriesRevenue', 'storageAndAi']],
        ['production', ['chapterProduction']],
      ],
    ],
    [
      'EDITOR',
      [
        ['mine', ['myWork']],
        ['seriesResources', ['seriesOverview', 'bible', 'crew']],
        ['production', ['chapterProduction']],
      ],
    ],
    [
      'WRITER',
      [
        ['mine', ['seriesOverview', 'revisionRequests', 'taskBoard', 'schedule']],
        ['production', ['chapterProduction', 'script']],
        ['seriesResources', ['bible', 'readSeries', 'crew']],
      ],
    ],
    [
      'ARTIST',
      [
        ['mine', ['seriesOverview', 'taskBoard', 'schedule']],
        ['production', ['chapterProduction', 'script']],
        ['seriesResources', ['bible', 'readSeries', 'crew']],
      ],
    ],
    [
      'LETTERER',
      [
        ['mine', ['seriesOverview', 'taskBoard', 'schedule']],
        ['production', ['chapterProduction', 'script']],
        ['seriesResources', ['bible', 'readSeries', 'crew']],
      ],
    ],
    ['PUBLISHER', [['seriesResources', ['seriesOverview', 'publishing', 'seriesRevenue']]]],
  ] as const)('%s có cùng khuôn mục', (role, expected) => {
    expect(ids(series(role))).toEqual(expected);
  });

  it('"Nhân sự" là nhãn mục thành viên series ở mọi vai', () => {
    for (const role of ['PRODUCER', 'EDITOR', 'WRITER', 'ARTIST', 'LETTERER'] as const) {
      expect(item(series(role), 'crew')?.label).toBe('navigation.nav.items.crew');
    }
  });

  it('Q45: "AI sinh ảnh" chỉ hiện cho Producer/Editor khi Series bật AI', () => {
    for (const role of ['PRODUCER', 'EDITOR'] as const) {
      expect(item(series(role), 'aiImages')).toBeUndefined();
      expect(item(series(role, { aiImage: true }), 'aiImages')?.href).toBe(
        `/workspaces/${ws}/series/${sid}/ai-images`,
      );
    }
    for (const role of ['WRITER', 'ARTIST', 'LETTERER', 'PUBLISHER'] as const) {
      expect(item(series(role, { aiImage: true }), 'aiImages')).toBeUndefined();
    }
  });

  it('Editor: "Việc của tôi" mở màn Cần duyệt trong ngữ cảnh series và sáng khi đang xem', () => {
    const pathname = `/workspaces/${ws}/series/${sid}/review-queue`;
    expect(item(series('EDITOR', { pathname, counts: { myWork: 3 } }), 'myWork')).toMatchObject({
      href: pathname,
      isActive: true,
      badge: { type: 'count', count: 3 },
    });
  });

  it('bàn làm việc riêng sáng mục Sản xuất chương; kịch bản chỉ đọc với vai không phải Writer', () => {
    const artist = series('ARTIST', { pathname: `/workspaces/${ws}/series/${sid}/artist` });
    expect(item(artist, 'chapterProduction')?.isActive).toBe(true);
    expect(item(artist, 'script')?.readOnly).toBe(true);
    expect(item(series('WRITER'), 'script')?.readOnly).toBeUndefined();
  });

  it('Writer xem góp ý: sáng Yêu cầu chỉnh sửa, không sáng Tổng quan series', () => {
    const nav = series('WRITER', {
      pathname: `/workspaces/${ws}/series/${sid}/my-work`,
      search: '?view=feedback',
    });
    expect(item(nav, 'revisionRequests')?.isActive).toBe(true);
    expect(item(nav, 'seriesOverview')?.isActive).toBe(false);
  });

  it('WRITER/ARTIST/LETTERER: mục đầu nhóm đầu tiên là seriesOverview kèm badge counts.myWork', () => {
    for (const role of ['WRITER', 'ARTIST', 'LETTERER'] as const) {
      const sections = series(role, { counts: { myWork: 2 } });
      expect(sections[0].items[0]).toMatchObject({
        id: 'seriesOverview',
        href: `/workspaces/${ws}/series/${sid}/overview`,
        badge: { type: 'count', count: 2, color: 'bg-rose-500 text-white' },
      });
    }
  });

  it('đích Sản xuất chương mang chương đang mở hoặc đích nơi gọi chọn sẵn', () => {
    expect(item(series('LETTERER', { chapterId: 'ch-9' }), 'chapterProduction')?.href).toContain(
      'chapter=ch-9',
    );
    expect(item(series('PRODUCER', { productionHref: '/x' }), 'chapterProduction')?.href).toBe(
      '/x',
    );
  });
});

describe('buildNav · Publisher (K4, spec Q44)', () => {
  it('cấp studio: Việc của tôi là hàng Chờ phát hành, Lịch, Doanh thu, mọi series của studio', () => {
    const sections = studio('PUBLISHER', { series: [{ id: sid, title: 'Series A' }] });
    expect(ids(sections)).toEqual([
      ['studio', ['overview', 'myWork', 'schedule']],
      ['manage', ['revenue']],
      ['series', [`series:${sid}`]],
    ]);
    expect(item(sections, 'myWork')?.href).toBe(`/workspaces/${ws}/my-work`);
    expect(item(sections, 'revenue')?.href).toBe(`/workspaces/${ws}/revenue`);
  });

  it('cấp series: Ấn bản & giá sáng cả ở màn ấn bản của một chương', () => {
    const onChapter = markActiveNavItem(
      series('PUBLISHER', { pathname: `/workspaces/${ws}/series/${sid}/chapters/c1/publishing` }),
      `/workspaces/${ws}/series/${sid}/chapters/c1/publishing`,
    );
    expect(item(onChapter, 'publishing')).toMatchObject({
      href: `/workspaces/${ws}/series/${sid}/publishing`,
      isActive: true,
    });
  });
});

describe('buildNav · Q2 Việc của tôi cấp series', () => {
  it('vai sáng tác mở Tổng quan series; sáng cả khi còn ở my-work cũ', () => {
    const overview = `/workspaces/${ws}/series/${sid}/overview`;
    expect(item(series('ARTIST', { pathname: overview }), 'seriesOverview')).toMatchObject({
      href: overview,
      isActive: true,
    });
    expect(
      item(
        series('LETTERER', { pathname: `/workspaces/${ws}/series/${sid}/my-work` }),
        'seriesOverview',
      )?.isActive,
    ).toBe(true);
  });

  it('Writer xem góp ý trên Tổng quan series: sáng Yêu cầu chỉnh sửa', () => {
    const s = series('WRITER', {
      pathname: `/workspaces/${ws}/series/${sid}/overview`,
      search: '?view=feedback',
    });
    expect(item(s, 'seriesOverview')?.isActive).toBe(false);
    expect(item(s, 'revisionRequests')?.isActive).toBe(true);
  });
});

describe('buildNav · cấp 1 (account)', () => {
  const account = (extra: Partial<Parameters<typeof buildNav>[0]> = {}) =>
    markActiveNavItem(
      buildNav({
        level: 'account',
        role: 'MEMBER',
        workspaceId: '',
        pathname: '/my-work',
        t,
        ...extra,
      }),
      extra.pathname ?? '/my-work',
    );

  it('có CỦA TÔI · STUDIO · TÀI KHOẢN, mỗi studio kèm số việc mở', () => {
    const sections = account({
      studios: [
        { id: 'a', name: 'KomaForge', count: 3 },
        { id: 'b', name: 'Inkline', count: 0 },
      ],
      counts: { myWork: 3 },
    });
    expect(ids(sections)).toEqual([
      ['mine', ['myWork', 'notifications']],
      ['studio', ['allStudios', 'studio:a', 'studio:b']],
      ['account', ['profile']],
    ]);
    expect(item(sections, 'studio:a')).toMatchObject({
      href: '/workspaces/a',
      badge: { type: 'count', count: 3 },
    });
    expect(item(sections, 'studio:b')?.badge).toBeUndefined();
    expect(item(sections, 'myWork')).toMatchObject({ href: '/my-work', isActive: true });
  });

  it('chưa thuộc studio nào: nhóm STUDIO chỉ còn lối mở studio hoặc xem gói', () => {
    expect(item(account({ canCreateStudio: true }), 'openStudio')?.href).toBe(
      '/workspaces?create=1',
    );
    expect(item(account(), 'openStudio')).toMatchObject({
      href: '/catalog/pricing',
      label: 'navigation.nav.items.viewPlans',
    });
  });

  it('sáng đúng mục ở danh bạ studio, thông báo và hồ sơ', () => {
    expect(item(account({ pathname: '/workspaces' }), 'allStudios')?.isActive).toBe(true);
    expect(item(account({ pathname: '/notifications' }), 'notifications')?.isActive).toBe(true);
    expect(item(account({ pathname: '/profile' }), 'profile')?.isActive).toBe(true);
  });
});

describe('buildBackLink', () => {
  it('trong series lên tổng quan studio, trong studio lên tất cả studio', () => {
    expect(buildBackLink(ws, sid, t)).toEqual({
      href: `/workspaces/${ws}`,
      label: 'navigation.nav.back.studioOverview',
    });
    expect(buildBackLink(ws, undefined, t)).toEqual({
      href: '/workspaces',
      label: 'navigation.nav.back.allStudios',
    });
  });
});

describe('markActiveNavItem', () => {
  it('chọn mục có đường dẫn khớp dài nhất khi chưa có mục nào sáng sẵn', () => {
    const marked = markActiveNavItem(
      studio('PRODUCER', { pathname: `/workspaces/${ws}/members` }),
      `/workspaces/${ws}/members`,
    );
    const active = marked.flatMap((s) => s.items).filter((i) => i.isActive);
    expect(active.map((i) => i.href)).toEqual([`/workspaces/${ws}/members`]);
  });
});

describe('buildNav · badge Bible (TASK-44.4)', () => {
  it('hiện số thẻ Bible của tôi khi có count, ẩn khi 0', () => {
    expect(item(series('ARTIST', { bible: { count: 3 } }), 'bible')?.badge).toMatchObject({
      type: 'count',
      count: 3,
    });
    expect(item(series('EDITOR', { bible: { count: 0 } }), 'bible')?.badge).toBeUndefined();
    expect(item(series('PRODUCER', { bible: { pending: true } }), 'bible')?.badge).toMatchObject({
      type: 'text',
    });
  });
});
