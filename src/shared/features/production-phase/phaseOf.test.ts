import { describe, expect, it } from 'vitest';
import type { ChapterReviewStatsDto } from '@/types/pipeline';
import { isReadyForChapterApproval, phaseOf } from './phaseOf';

const createMockChapter = (overrides?: Partial<ChapterReviewStatsDto>): ChapterReviewStatsDto => ({
  chapterId: 'ch-1',
  chapterNumber: 1,
  title: 'Test Chapter',
  status: 'InProduction',
  scriptStatus: 'Draft',
  waitingReview: 0,
  inReview: 0,
  openChangeRequests: 0,
  resolvedChangeRequests: 0,
  verifiedChangeRequests: 0,
  overdueChangeRequests: 0,
  openFindings: 0,
  blockingFindings: 0,
  approved: 0,
  rejected: 0,
  firstPassApproved: 0,
  tasksTotal: 10,
  tasksApproved: 10,
  ...overrides,
});

describe('phaseOf', () => {
  it('returns pre for PreProduction status', () => {
    const ch = createMockChapter({ status: 'PreProduction' });
    expect(phaseOf(ch)).toBe('pre');
  });

  it('returns post for ChapterApproved status', () => {
    const ch = createMockChapter({ status: 'ChapterApproved' });
    expect(phaseOf(ch)).toBe('post');
  });

  it('returns post for HandedOffAndPublished status', () => {
    const ch = createMockChapter({ status: 'HandedOffAndPublished' });
    expect(phaseOf(ch)).toBe('post');
  });

  it('returns post for InProduction when ready for chapter approval', () => {
    const ch = createMockChapter({
      status: 'InProduction',
      tasksTotal: 10,
      tasksApproved: 10,
      openChangeRequests: 0,
      resolvedChangeRequests: 0,
      blockingFindings: 0,
      waitingReview: 0,
      inReview: 0,
    });
    expect(isReadyForChapterApproval(ch)).toBe(true);
    expect(phaseOf(ch)).toBe('post');
  });

  it('returns in for InProduction when tasks are not fully approved', () => {
    const ch = createMockChapter({
      status: 'InProduction',
      tasksTotal: 10,
      tasksApproved: 8,
    });
    expect(isReadyForChapterApproval(ch)).toBe(false);
    expect(phaseOf(ch)).toBe('in');
  });

  it('returns in for InProduction when tasksTotal is 0', () => {
    const ch = createMockChapter({
      status: 'InProduction',
      tasksTotal: 0,
      tasksApproved: 0,
    });
    expect(isReadyForChapterApproval(ch)).toBe(false);
    expect(phaseOf(ch)).toBe('in');
  });

  it('returns in when open change requests exist', () => {
    const ch = createMockChapter({
      status: 'InProduction',
      tasksTotal: 10,
      tasksApproved: 10,
      openChangeRequests: 1,
    });
    expect(isReadyForChapterApproval(ch)).toBe(false);
    expect(phaseOf(ch)).toBe('in');
  });

  it('returns in when resolved change requests exist awaiting verification', () => {
    const ch = createMockChapter({
      status: 'InProduction',
      tasksTotal: 10,
      tasksApproved: 10,
      resolvedChangeRequests: 1,
    });
    expect(isReadyForChapterApproval(ch)).toBe(false);
    expect(phaseOf(ch)).toBe('in');
  });

  it('returns in when blocking findings exist', () => {
    const ch = createMockChapter({
      status: 'InProduction',
      tasksTotal: 10,
      tasksApproved: 10,
      blockingFindings: 1,
    });
    expect(isReadyForChapterApproval(ch)).toBe(false);
    expect(phaseOf(ch)).toBe('in');
  });

  it('returns in when items are waiting for review or in review', () => {
    const chWaiting = createMockChapter({
      status: 'InProduction',
      tasksTotal: 10,
      tasksApproved: 10,
      waitingReview: 1,
    });
    expect(isReadyForChapterApproval(chWaiting)).toBe(false);
    expect(phaseOf(chWaiting)).toBe('in');

    const chInReview = createMockChapter({
      status: 'InProduction',
      tasksTotal: 10,
      tasksApproved: 10,
      inReview: 1,
    });
    expect(isReadyForChapterApproval(chInReview)).toBe(false);
    expect(phaseOf(chInReview)).toBe('in');
  });
});
