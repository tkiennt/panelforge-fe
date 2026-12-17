import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { EditorView } from '@tiptap/pm/view';
import type { PageDto } from '@/services/page.service';
import { ScreenplayFlowEditor } from './ScreenplayFlowEditor';

const pages = [{ id: 'page-1', pageNumber: 1 } as PageDto];

const editorWith = (onDirtyChange: (dirty: boolean) => void) => (
  <ScreenplayFlowEditor
    scriptLines={[]}
    pages={pages}
    panels={[]}
    canEditScript
    isChapterLocked={false}
    onSave={vi.fn()}
    onDirtyChange={onDirtyChange}
  />
);

describe('ScreenplayFlowEditor server sync', () => {
  // A parent render with unchanged server data used to reload the doc: the JSON compare never matched
  // (default attrs) and an inline onDirtyChange re-ran the effect, which looped on narrow screens.
  it('does not reload the document when the parent re-renders with the same data', () => {
    // Spy before mount: EditorView binds dispatch onto the instance in its constructor.
    const dispatch = vi.spyOn(EditorView.prototype, 'dispatch');
    const { rerender } = render(editorWith(() => {}));
    dispatch.mockClear();
    rerender(editorWith(() => {}));
    rerender(editorWith(() => {}));
    expect(dispatch).not.toHaveBeenCalled();
    dispatch.mockRestore();
  });
});
