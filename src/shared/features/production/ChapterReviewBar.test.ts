import { describe, expect, it } from 'vitest';
import type { TaskGridDto } from '@/types';
import { countPagesPastFinal, findChapterReviewTask } from './ChapterReviewBar';

const grid = (tasks: Record<string, unknown>[]) =>
  ({
    stages: [
      { id: 'color', allowedRole: 'Artist', granularity: 'Page', isEnabled: true },
      { id: 'review', allowedRole: 'Editor', granularity: 'Chapter', isEnabled: true },
    ],
    tasks,
  }) as unknown as TaskGridDto;

describe('ChapterReviewBar helpers', () => {
  it('tìm ô duyệt cả chương của Editor, bỏ ô cấp trang và ô đã huỷ', () => {
    const g = grid([
      { id: 'p1', pipelineStageId: 'color', pageId: 'a', status: 'Approved' },
      { id: 'old', pipelineStageId: 'review', pageId: null, status: 'Cancelled' },
      { id: 'cr', pipelineStageId: 'review', pageId: null, status: 'Assigned' },
    ]);
    expect(findChapterReviewTask(g)?.id).toBe('cr');
    expect(findChapterReviewTask(grid([]))).toBeNull();
  });

  it('chỉ đếm trang mà mọi ô đã duyệt và không lỗi thời', () => {
    const g = grid([
      { id: '1', pipelineStageId: 'color', pageId: 'a', status: 'Approved' },
      { id: '2', pipelineStageId: 'color', pageId: 'b', status: 'Submitted' },
      { id: '3', pipelineStageId: 'color', pageId: 'c', status: 'Approved', isInputOutdated: true },
    ]);
    expect(countPagesPastFinal(g, ['a', 'b', 'c', 'd'])).toBe(1);
  });
});
