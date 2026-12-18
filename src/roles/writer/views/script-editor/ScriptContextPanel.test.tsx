import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/lib/i18n';
import { ScriptContextPanel } from './ScriptContextPanel';

const chapters = [1, 2, 3].map((chapterNumber) => ({
  id: `c${chapterNumber}`,
  chapterNumber,
  arcIds: [],
  summary: chapterNumber === 1 ? { text: 'Chiếc thuyền đã rời bến.' } : null,
}));

vi.mock('@/services/story.service', () => ({
  storyService: {
    outline: async () => ({ chapters, arcs: [] }),
    threads: async () => [
      { id: 'a', title: 'Earlier', openedInChapterId: 'c1', status: 'Open' },
      { id: 'b', title: 'Current', openedInChapterId: 'c2', status: 'Open' },
      { id: 'c', title: 'Future', openedInChapterId: 'c3', status: 'Open' },
      { id: 'd', title: 'Dropped', openedInChapterId: 'c1', status: 'Abandoned' },
    ],
    listFacts: async () => [
      { id: 'fact', subjectEntryId: 'Lan', predicate: 'Status', value: 'Dead' },
    ],
  },
}));

function renderPanel(chapterNumber = 2) {
  const onClose = vi.fn();
  const cast = [
    { name: 'Lan', category: 'Character' },
    { name: 'Harbor', category: 'Location' },
  ].map((entry) => ({
    ...entry,
    bibleEntryId: entry.name,
    code: entry.name,
    isStub: false,
    isCrowd: false,
    source: 'Highlight' as const,
    bibleStatus: 'Draft',
    chosenByWriter: true,
    mentions: [],
    panelRevisions: [],
    availableRevisions: [],
  }));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider>
        <MemoryRouter>
          <ScriptContextPanel
            workspaceId='w'
            seriesId='s'
            chapterId={`c${chapterNumber}`}
            chapterNumber={chapterNumber}
            cast={cast}
            entryNames={new Map()}
            onClose={onClose}
          />
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );
  return onClose;
}

describe('ScriptContextPanel', () => {
  it('shows the previous chapter summary', async () => {
    renderPanel();
    expect(await screen.findByText('Chiếc thuyền đã rời bến.')).toBeInTheDocument();
  });

  it('identifies the first chapter after the outline loads', async () => {
    renderPanel(1);
    await screen.findByText('Earlier');
    expect(screen.getByText('Đây là chương đầu')).toBeInTheDocument();
  });

  it('lists open threads through the current chapter', async () => {
    renderPanel();
    const threads = within(screen.getByTestId('context-threads'));
    await threads.findByText('Current');
    expect(threads.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Earlier',
      'Current',
    ]);
  });

  it('shows character facts and filters locations out of the cast', async () => {
    renderPanel();
    const character = await screen.findByText('Đã chết');
    expect(within(screen.getByTestId('context-cast')).getByRole('listitem')).toContainElement(
      character,
    );
    expect(screen.getByText('Lan')).toBeInTheDocument();
    expect(screen.queryByText('Harbor')).not.toBeInTheDocument();
  });

  it('closes from the drawer header', async () => {
    const onClose = renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Đóng' }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
