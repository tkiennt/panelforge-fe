import { describe, it, expect } from 'vitest';
import {
  chapterPhase,
  isReadyForSignOff,
  phaseOf,
  isReadyForChapterApproval,
} from './productionPhase';
import type { ChapterReviewStatsDto } from '@/types/pipeline';

const baseDto = (overrides: Partial<ChapterReviewStatsDto> = {}): ChapterReviewStatsDto => ({
  chapterId: 'c1',
  chapterNumber: 1,
  title: 'Chương 1',
  status: 'InProduction',
  scriptStatus: 'Frozen',
  waitingReview: 0,
  inReview: 0,
  openChangeRequests: 0,
  resolvedChangeRequests: 0,
  verifiedChangeRequests: 0,
  overdueChangeRequests: 0,
  openFindings: 0,
  blockingFindings: 0,
  approved: 10,
  rejected: 0,
  firstPassApproved: 8,
  tasksTotal: 10,
  tasksApproved: 10,
  ...overrides,
});

describe('productionPhase', () => {
  describe('isReadyForSignOff', () => {
    it('returns true when InProduction with 100% tasks approved and 0 open issues', () => {
      const row = baseDto();
      expect(isReadyForSignOff(row)).toBe(true);
      expect(isReadyForChapterApproval(row)).toBe(true);
    });

    it('returns false when status is not InProduction', () => {
      const row = baseDto({ status: 'PreProduction' });
      expect(isReadyForSignOff(row)).toBe(false);
    });

    it('returns false when tasksTotal is 0 or undefined', () => {
      const row = baseDto({ tasksTotal: 0, tasksApproved: 0 });
      expect(isReadyForSignOff(row)).toBe(false);
    });

    it('returns false when approved < total', () => {
      const row = baseDto({ tasksTotal: 10, tasksApproved: 9 });
      expect(isReadyForSignOff(row)).toBe(false);
    });

    it('returns false when there are open or resolved change requests', () => {
      expect(isReadyForSignOff(baseDto({ openChangeRequests: 1 }))).toBe(false);
      expect(isReadyForSignOff(baseDto({ resolvedChangeRequests: 1 }))).toBe(false);
    });

    it('returns false when there are blocking findings', () => {
      expect(isReadyForSignOff(baseDto({ blockingFindings: 1 }))).toBe(false);
    });

    it('returns false when there are tasks waiting or in review', () => {
      expect(isReadyForSignOff(baseDto({ waitingReview: 1 }))).toBe(false);
      expect(isReadyForSignOff(baseDto({ inReview: 1 }))).toBe(false);
    });
  });

  describe('chapterPhase', () => {
    it('maps PreProduction to pre', () => {
      const row = baseDto({ status: 'PreProduction', tasksTotal: 0, tasksApproved: 0 });
      expect(chapterPhase(row)).toBe('pre');
      expect(phaseOf(row)).toBe('pre');
    });

    it('maps InProduction to in when production is in progress', () => {
      const row = baseDto({ tasksTotal: 10, tasksApproved: 5 });
      expect(chapterPhase(row)).toBe('in');
      expect(phaseOf(row)).toBe('in');
    });

    it('maps InProduction to post when ready for sign off', () => {
      const row = baseDto();
      expect(chapterPhase(row)).toBe('post');
      expect(phaseOf(row)).toBe('post');
    });

    it('maps ChapterApproved to post', () => {
      const row = baseDto({ status: 'ChapterApproved' });
      expect(chapterPhase(row)).toBe('post');
      expect(phaseOf(row)).toBe('post');
    });

    it('maps HandedOffAndPublished to post', () => {
      const row = baseDto({ status: 'HandedOffAndPublished' });
      expect(chapterPhase(row)).toBe('post');
      expect(phaseOf(row)).toBe('post');
    });
  });
});
