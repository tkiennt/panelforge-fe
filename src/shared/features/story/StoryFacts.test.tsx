import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nProvider } from '@/lib/i18n';
import { storyService, type StoryFactDto } from '@/services/story.service';
import { bibleService } from '@/services/bible.service';
import { StoryFacts } from './StoryFacts';

vi.mock('@/services/story.service', () => ({
  storyService: {
    listFacts: vi.fn(),
    createFact: vi.fn(),
    updateFact: vi.fn(),
    endFact: vi.fn(),
    deleteFact: vi.fn(),
  },
}));
vi.mock('@/services/bible.service', () => ({ bibleService: { getSeriesBible: vi.fn() } }));
const fact: StoryFactDto = {
  id: 'f',
  seriesId: 's',
  subjectEntryId: 'hero',
  predicate: 'Status',
  objectEntryId: null,
  value: 'Alive',
  fromChapter: 2.5,
  toChapter: 3,
  source: 'Migrated',
  createdBy: 'u',
  updatedBy: 'u',
  updatedAt: '',
  rowVersion: 8,
};
beforeEach(() => {
  vi.resetAllMocks();
  localStorage.setItem('panelforge_lang', 'en');
  vi.mocked(storyService.listFacts).mockResolvedValue([fact]);
  vi.mocked(bibleService.getSeriesBible).mockResolvedValue({
    entries: [
      { id: 'hero', name: 'Kim', category: 'Character' },
      { id: 'home', name: 'Home', category: 'Location' },
    ],
  } as Awaited<ReturnType<typeof bibleService.getSeriesBible>>);
});
function show(writer = true) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider>
        <StoryFacts
          seriesId='s'
          writer={writer}
          chapters={[2, 2.5, 3].map((chapterNumber) => ({ chapterNumber }))}
        />
      </I18nProvider>
    </QueryClientProvider>,
  );
}
async function open() {
  fireEvent.click(await screen.findByRole('button', { name: /Alive/ }));
}
function change(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
it('uses inclusive decimal starts and exclusive ends, labels migrated facts and gives readers only details', async () => {
  show(false);
  const cells = await screen.findAllByRole('cell');
  expect(cells.map((c) => c.textContent)).toEqual(['', 'Alivefrom legacy Bible', '']);
  expect(storyService.listFacts).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('Add fact')).toBeNull();
  await open();
  expect(screen.getByLabelText('Value')).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
});
it('creates a location fact with a decimal start and optional end', async () => {
  show();
  await screen.findByText('Kim');
  fireEvent.click(screen.getByText('Add fact'));
  change('Character', 'hero');
  change('Predicate', 'At');
  change('Object', 'home');
  change('From chapter', '2.5');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(storyService.createFact).toHaveBeenCalledWith('s', {
      subjectEntryId: 'hero',
      predicate: 'At',
      objectEntryId: 'home',
      value: null,
      fromChapter: 2.5,
      toChapter: null,
    }),
  );
});
it('sends the edited version, refetches on conflict and shows the server error', async () => {
  vi.mocked(storyService.updateFact).mockRejectedValue({
    isAxiosError: true,
    response: { status: 409, data: { error: 'Fact changed elsewhere' } },
  });
  show();
  await open();
  change('Value', 'Dead');
  fireEvent.click(screen.getByText('Save'));
  expect(await screen.findByText('Fact changed elsewhere')).toBeVisible();
  expect(storyService.updateFact).toHaveBeenCalledExactlyOnceWith(
    's',
    'f',
    expect.objectContaining({ rowVersion: 8, value: 'Dead' }),
  );
  expect(storyService.listFacts).toHaveBeenCalledTimes(2);
});
it('ends at the specified exclusive chapter with the original version', async () => {
  show();
  await open();
  change('Until chapter (exclusive)', '4.5');
  fireEvent.click(screen.getByText('End fact'));
  await waitFor(() => expect(storyService.endFact).toHaveBeenCalledWith('s', 'f', 4.5, 8));
});
it('requires confirmation before deleting', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  show();
  await open();
  fireEvent.click(screen.getByText('Delete'));
  expect(confirm).toHaveBeenCalled();
  expect(storyService.deleteFact).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Delete'));
  await waitFor(() => expect(storyService.deleteFact).toHaveBeenCalledWith('s', 'f', 8));
  confirm.mockRestore();
});
