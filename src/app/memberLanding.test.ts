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

  it('keeps Producers and users without a studio on the studio picker', () => {
    expect(
      resolveMemberLanding([
        { id: 'w1', isOwner: false, currentUserRole: 'Producer' },
        { id: 'w2', isOwner: false, currentUserRole: 'ARTIST' },
      ]),
    ).toBe('/workspaces');
    expect(resolveMemberLanding([{ id: 'w1', isOwner: true, currentUserRole: null }])).toBe(
      '/workspaces',
    );
    expect(resolveMemberLanding([])).toBe('/workspaces');
  });
});
