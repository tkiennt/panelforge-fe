import { describe, expect, it } from 'vitest';
import { resolveMemberLanding } from './memberLanding';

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
