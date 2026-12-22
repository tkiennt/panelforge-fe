import { describe, expect, it } from 'vitest';
import type { TaskGridDto } from '@/types';
import { chapterCredits, countApprovedPages } from './readerProgress';

const grid = {
  chapterId: 'c1',
  stages: [
    { id: 'ink', granularity: 'Page', isEnabled: true, allowedRole: 'Artist' },
    { id: 'letter', granularity: 'Page', isEnabled: true, allowedRole: 'Letterer' },
    { id: 'review', granularity: 'Chapter', isEnabled: true, allowedRole: 'Editor' },
  ],
  pages: [],
  lots: [],
  tasks: [
    { pageId: 'p1', pipelineStageId: 'ink', status: 'Approved', assigneeUserId: 'u1' },
    { pageId: 'p1', pipelineStageId: 'letter', status: 'Approved', assigneeUserId: 'u2' },
    { pageId: 'p2', pipelineStageId: 'ink', status: 'Approved', assigneeUserId: 'u1' },
    { pageId: 'p2', pipelineStageId: 'letter', status: 'Submitted', assigneeUserId: 'u2' },
  ],
} as unknown as TaskGridDto;

describe('readerProgress', () => {
  it('counts a page only when every page stage is approved', () => {
    expect(countApprovedPages('InProduction', ['p1', 'p2', 'p3'], grid)).toEqual({
      done: 1,
      total: 3,
    });
  });

  it('counts every page of an approved chapter and stays silent without a grid', () => {
    expect(countApprovedPages('ChapterApproved', ['p1', 'p2'], null)).toEqual({
      done: 2,
      total: 2,
    });
    expect(countApprovedPages('InProduction', ['p1'], null)).toBeNull();
  });

  it('lists each contributor once per role and skips unknown ids', () => {
    expect(chapterCredits(grid, { u1: 'Hùng Trần' })).toEqual({
      artists: ['Hùng Trần'],
      letterers: [],
    });
  });
});
