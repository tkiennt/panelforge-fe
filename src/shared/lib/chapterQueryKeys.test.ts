import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import {
  chapterReadinessQueryKey,
  invalidateChapterProduction,
  taskGridQueryKey,
} from './chapterQueryKeys';

describe('invalidateChapterProduction', () => {
  it('làm mới readiness, cả hai họ lưới việc, ấn bản và việc letterer của chương', async () => {
    const qc = new QueryClient();
    const keys = [
      chapterReadinessQueryKey('c1'),
      taskGridQueryKey('c1'),
      ['task-grid', 'c1'],
      ['chapter-editions', 'c1'],
      ['letterer-edition-tasks'],
      ['series', 's1', 'chapters'],
    ];
    const other = ['chapter-readiness', 'c2'];
    for (const key of [...keys, other]) qc.setQueryData(key, 1);

    await invalidateChapterProduction(qc, 'c1', 's1');

    for (const key of keys) expect(qc.getQueryState(key)?.isInvalidated).toBe(true);
    expect(qc.getQueryState(other)?.isInvalidated).toBe(false);
  });
});
