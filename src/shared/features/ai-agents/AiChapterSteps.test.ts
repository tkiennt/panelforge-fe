import { describe, expect, it } from 'vitest';
import { aiChapterStepStatuses } from './AiChapterSteps';
import type { AiPageReviewStateDto } from '@/services/aiImageDrafts.service';

const page = (n: number, state: AiPageReviewStateDto['state']): AiPageReviewStateDto => ({
  chapterId: 'ch-1',
  pageId: `pg-${n}`,
  pageNumber: n,
  panelsTotal: 2,
  panelsChosen: 2,
  running: 0,
  state,
});

describe('aiChapterStepStatuses (Plan 19 §6.4)', () => {
  it('còn trang thiếu ảnh: đang ở bước Chốt ảnh', () => {
    expect(
      aiChapterStepStatuses('Editing', [page(1, 'AwaitingReview'), page(2, 'InProgress')]),
    ).toEqual({
      images: 'current',
      text: 'todo',
      translate: 'todo',
      submit: 'todo',
      review: 'todo',
    });
  });

  it('đủ ảnh: mở bước Lớp chữ và Nộp', () => {
    expect(aiChapterStepStatuses('Editing', [page(1, 'AwaitingReview')])).toEqual({
      images: 'done',
      text: 'current',
      translate: 'current',
      submit: 'current',
      review: 'todo',
    });
  });

  it('rút về sửa sau khi bị trả: bước Chốt ảnh cần sửa', () => {
    expect(aiChapterStepStatuses('Editing', [page(1, 'ChangesRequested')]).images).toBe(
      'attention',
    );
  });

  it('đã nộp: chờ Producer; bị trả: cần sửa; duyệt hết: xong', () => {
    expect(aiChapterStepStatuses('Submitted', [page(1, 'AwaitingReview')]).review).toBe('current');
    expect(aiChapterStepStatuses('Returned', [page(1, 'ChangesRequested')]).review).toBe(
      'attention',
    );
    expect(aiChapterStepStatuses('Submitted', [page(1, 'Approved')]).review).toBe('done');
  });
});
