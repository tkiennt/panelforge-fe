import { describe, expect, it } from 'vitest';
import { AI_CHAPTER_STEPS, aiChapterStepStatuses } from './AiChapterSteps';
import type { AiPageReviewStateDto } from '@/services/aiImageDrafts.service';

const page = (state: AiPageReviewStateDto['state']): AiPageReviewStateDto => ({
  chapterId: 'ch-1',
  pageId: 'pg-1',
  pageNumber: 1,
  panelsTotal: 1,
  panelsChosen: 1,
  running: 0,
  state,
});

describe('aiChapterStepStatuses', () => {
  it('places script first in AI_CHAPTER_STEPS', () => {
    expect(AI_CHAPTER_STEPS[0]).toBe('script');
  });

  it('marks script as current and every other step todo when chapterStarted is false', () => {
    expect(aiChapterStepStatuses('Editing', [page('AwaitingReview')], false)).toEqual({
      script: 'current',
      images: 'todo',
      text: 'todo',
      translate: 'todo',
      submit: 'todo',
      review: 'todo',
    });
  });

  it('marks script as done and keeps normal step progression when chapterStarted is true', () => {
    expect(aiChapterStepStatuses('Editing', [page('InProgress')], true)).toEqual({
      script: 'done',
      images: 'current',
      text: 'todo',
      translate: 'todo',
      submit: 'todo',
      review: 'todo',
    });

    expect(aiChapterStepStatuses('Editing', [page('AwaitingReview')])).toEqual({
      script: 'done',
      images: 'done',
      text: 'current',
      translate: 'current',
      submit: 'current',
      review: 'todo',
    });
  });
});
