import { beforeEach, describe, expect, it } from 'vitest';
import {
  readLastContext,
  rememberLastContext,
  resolveLastContextPath,
  resolveMemberLanding,
} from './memberLanding';

describe('resolveMemberLanding (plan 17 Q1)', () => {
  it('sends a member of one studio straight to that studio overview', () => {
    expect(resolveMemberLanding([{ id: 'w1', isOwner: false, currentUserRole: 'ARTIST' }])).toBe(
      '/workspaces/w1',
    );
  });

  it('sends a member of two or more studios to /my-work', () => {
    expect(
      resolveMemberLanding([
        { id: 'w1', isOwner: false, currentUserRole: 'ARTIST' },
        { id: 'w2', isOwner: false, currentUserRole: 'Letterer' },
      ]),
    ).toBe('/my-work');
  });

  it('sends a Producer of exactly one studio straight to it (RDS-V03)', () => {
    expect(resolveMemberLanding([{ id: 'w1', isOwner: false, currentUserRole: 'Producer' }])).toBe(
      '/workspaces/w1',
    );
    expect(resolveMemberLanding([{ id: 'w1', isOwner: true, currentUserRole: null }])).toBe(
      '/workspaces/w1',
    );
  });

  it('keeps Producers of several studios and users without a studio on the studio picker', () => {
    expect(
      resolveMemberLanding([
        { id: 'w1', isOwner: false, currentUserRole: 'Producer' },
        { id: 'w2', isOwner: false, currentUserRole: 'ARTIST' },
      ]),
    ).toBe('/workspaces');
    expect(resolveMemberLanding([])).toBe('/workspaces');
  });

  it.each([
    ['chỉ có không gian viết riêng', [{ id: 'p1', isOwner: true, kind: 'Personal' }]],
    ['Writer của đúng một Studio', [{ id: 'w1', isOwner: false, currentUserRole: 'Writer' }]],
    [
      'vừa là Writer vừa là Producer',
      [
        { id: 'w1', isOwner: true, currentUserRole: 'Producer' },
        { id: 'w2', isOwner: false, currentUserRole: 'WRITER' },
      ],
    ],
  ])('đưa Writer vào dashboard riêng: %s', (_, workspaces) => {
    expect(resolveMemberLanding(workspaces)).toBe('/writer');
  });

  it('does not treat the owner of a personal writing space as a Producer (COL-01)', () => {
    expect(
      resolveMemberLanding([
        { id: 'w1', isOwner: false, currentUserRole: 'Writer' },
        { id: 'p1', isOwner: true, kind: 'Personal', currentUserRole: 'Writer' },
      ]),
    ).toBe('/writer');
  });
});

describe('last active context (B2 b)', () => {
  beforeEach(() => localStorage.clear());

  it('remembers the studio and series of the last studio page, per user', () => {
    rememberLastContext('u1', '/workspaces/w1/series/s1/production');
    expect(readLastContext('u1')).toEqual({ userId: 'u1', workspaceId: 'w1', seriesId: 's1' });
    expect(readLastContext('u2')).toBeNull();
    rememberLastContext('u1', '/workspaces');
    rememberLastContext('u1', '/catalog');
    expect(readLastContext('u1')?.seriesId).toBe('s1');
    rememberLastContext('u1', '/workspaces/w2');
    expect(readLastContext('u1')).toEqual({ userId: 'u1', workspaceId: 'w2' });
  });

  it('opens the remembered series only while the user still works in it', () => {
    const context = { userId: 'u1', workspaceId: 'w1', seriesId: 's1' };
    const mine = [{ workspaceId: 'w1', seriesId: 's1' }];
    expect(resolveLastContextPath(context, ['w1'], mine)).toBe('/workspaces/w1/series/s1');
    expect(resolveLastContextPath(context, ['w1'], [])).toBe('/workspaces/w1');
    expect(resolveLastContextPath(context, ['w1'], null)).toBe('/workspaces/w1');
    expect(resolveLastContextPath(context, ['w2'], mine)).toBeNull();
    expect(resolveLastContextPath(null, ['w1'], mine)).toBeNull();
  });
});
