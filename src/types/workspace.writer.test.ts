import { describe, expect, it } from 'vitest';
import { hasNonWriterWork } from './workspace';

describe('hasNonWriterWork', () => {
  const writer = [{ kind: 'Personal' }, { currentUserRole: 'Writer' }];
  it.each([
    ['chỉ viết', writer, ['Writer'], ['WRITER'], false],
    ['giữ vai khác ở một Studio', [...writer, { currentUserRole: 'Artist' }], [], [], true],
    ['vai khác ở một series', writer, ['Writer', 'Artist'], [], true],
    ['còn việc cũ của vai khác', writer, ['Writer'], ['ARTIST'], true],
  ])('%s', (_, workspaces, series, todos, expected) => {
    expect(
      hasNonWriterWork(
        workspaces,
        series.map((myRole) => ({ myRole })),
        todos.map((role) => ({ role })),
      ),
    ).toBe(expected);
  });
});
