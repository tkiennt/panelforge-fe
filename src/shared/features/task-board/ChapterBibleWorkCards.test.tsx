import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { I18nProvider } from '@/lib/i18n';
import { bibleCell } from '@/test/bibleCells';
import { ChapterBibleWorkCards } from './ChapterBibleWorkCards';

const chapter = { id: 'c1', chapterNumber: 2, seriesId: 's1' };
const queryKey = ['bible-work-cells', 's1', 'all'];
const editorTask = bibleCell({
  kind: 'EditorLock',
  status: 'ConceptSubmitted',
  waitingChapterNumbers: [2],
});
const gate = bibleCell({
  kind: 'GateBlock',
  entryId: null,
  revisionId: null,
  chapterId: 'c1',
  chapterNumber: 2,
  blockerCount: 2,
  isMine: false,
});

function Destination() {
  const { pathname, search } = useLocation();
  return (
    <output>
      {pathname}
      {search}
    </output>
  );
}

function renderCards(editor: boolean) {
  const client = new QueryClient();
  client.setQueryData(queryKey, [
    editorTask,
    gate,
    bibleCell({ entryId: 'other', waitingChapterNumbers: [3] }),
    { ...gate, chapterId: 'c2' },
  ]);
  render(
    <QueryClientProvider client={client}>
      <I18nProvider>
        <MemoryRouter>
          <Routes>
            <Route path='/' element={<ChapterBibleWorkCards chapter={chapter} editor={editor} />} />
            <Route path='*' element={<Destination />} />
          </Routes>
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );
  return client;
}

describe('ChapterBibleWorkCards', () => {
  it.each([
    [false, 'pre'],
    [true, 'script&sub=bible'],
  ])('opens the chapter from the read-only GateBlock (editor=%s)', (editor, tab) => {
    renderCards(editor);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryByTestId('task-card-select-bible:GateBlock:c1:')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('task-card-bible:GateBlock:c1:'));
    expect(screen.getByRole('status')).toHaveTextContent(
      `/workspaces/ws1/series/s1/production?chapter=c1&tab=${tab}`,
    );
  });

  it('removes the chapter cards when Canon clears the work list', async () => {
    const client = renderCards(true);
    expect(screen.getByTestId('task-card-bible:EditorLock:b1:r1')).toBeInTheDocument();
    act(() => client.setQueryData(queryKey, []));
    await waitFor(() => expect(screen.queryAllByRole('listitem')).toHaveLength(0));
  });
});
