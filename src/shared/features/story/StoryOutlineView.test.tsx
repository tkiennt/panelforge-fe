import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nProvider } from '@/lib/i18n';
import { storyService, type StoryArcDto, type StoryChapterDto } from '@/services/story.service';
import { aiAgentsService, type AiSuggestionDto } from '@/services/aiAgents.service';
import StoryOutlineView from './StoryOutlineView';

vi.mock('@/services/story.service', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  storyService: {
    outline: vi.fn(),
    close: vi.fn(),
    reopen: vi.fn(),
    assign: vi.fn(),
    reorder: vi.fn(),
    saveChapterSummary: vi.fn(),
    draftChapterSummary: vi.fn(),
    setTime: vi.fn(),
    threads: vi.fn(),
  },
}));

const arc: StoryArcDto = {
  id: 'a',
  title: 'Arrival',
  status: 'Active',
  goal: null,
  reopenReason: null,
  rowVersion: 4,
  order: 1,
  chapterIds: ['c'],
};
const chapter: StoryChapterDto = {
  id: 'c',
  chapterNumber: 7,
  title: 'Home',
  status: 'Active',
  summary: null,
  scriptStatus: 'Draft',
  inStoryOrder: 1,
  storyTimeLabel: 'Last winter',
  arcIds: ['a'],
  rowVersion: 3,
};
function show(role: string, arcs = [arc], chapters = [chapter]) {
  vi.mocked(storyService.outline).mockResolvedValue({ seriesId: 's', arcs, chapters });
  vi.mocked(storyService.threads).mockResolvedValue([]);
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <I18nProvider>
        <MemoryRouter initialEntries={['/s']}>
          <Routes>
            <Route path='/:seriesId' element={<StoryOutlineView role={role} />} />
          </Routes>
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );
}
describe('Story outline', () => {
  const frozen: StoryChapterDto = { ...chapter, scriptStatus: 'Frozen' };
  const openChapter = async (index = 0) =>
    userEvent.click((await screen.findAllByRole('button', { name: /^Chapter 7/ }))[index]);
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.setItem('panelforge_lang', 'en');
  });
  it('gives a writer controls to create and close arcs', async () => {
    show('WRITER');
    expect(await screen.findByRole('button', { name: 'Create arc' })).toBeVisible();
    // The server refuses to close an arc with unlocked scripts, so the button says why.
    const close = screen.getByRole('button', { name: 'Close arc' });
    expect(close).toBeDisabled();
    expect(close).toHaveAccessibleDescription('Chapters without a locked script: 1');
  });
  it('opens chapter creation from an arc with that arc preselected', async () => {
    const user = userEvent.setup();
    show('WRITER', [arc, { ...arc, id: 'b', title: 'Departure', order: 2, chapterIds: [] }]);
    const departure = await screen.findByRole('region', { name: 'Departure' });
    await user.click(within(departure).getByRole('button', { name: 'Add chapter' }));
    expect(await screen.findByRole('button', { name: 'Departure', pressed: true })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Arrival', pressed: false })).toBeVisible();
  });
  it('lets a producer edit content and change chapter membership without writer-only controls', async () => {
    const user = userEvent.setup();
    show('PRODUCER', [arc, { ...arc, id: 'b', title: 'Departure', order: 2, chapterIds: [] }]);
    await openChapter();
    const assign = await screen.findByRole('button', { name: 'Assign arcs' });
    expect(screen.queryByRole('button', { name: 'Create arc' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close arc' })).toBeNull();
    await user.click(assign);
    await user.click(screen.getByRole('button', { name: 'Departure' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(storyService.assign).toHaveBeenCalledWith('s', 'c', ['a', 'b'], 3);
  });
  it('shows a shared chapter in both arcs to an editor without writer-only controls', async () => {
    show(
      'EDITOR',
      [arc, { ...arc, id: 'b', title: 'Departure', order: 2 }],
      [{ ...chapter, arcIds: ['a', 'b'] }],
    );
    await openChapter(0);
    await openChapter(1);
    expect(await screen.findAllByText('Home')).toHaveLength(2);
    expect(screen.getAllByText('Last winter')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Create arc' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close arc' })).toBeNull();
  });
  it('shows the close conflict with chapter numbers and refreshes without resubmitting', async () => {
    const user = userEvent.setup();
    vi.mocked(storyService.close).mockRejectedValue({
      isAxiosError: true,
      response: { status: 409, data: { code: 'CONFLICT', error: 'Chapter 7 is not frozen.' } },
    });
    show('WRITER', [arc], [frozen]);
    await user.click(await screen.findByRole('button', { name: 'Close arc' }));
    expect(await screen.findByText('Chapter 7 is not frozen.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeVisible();
    await waitFor(() => expect(storyService.outline).toHaveBeenCalledTimes(2));
    expect(storyService.close).toHaveBeenCalledTimes(1);
    expect(storyService.close).toHaveBeenCalledWith('s', 'a', 4);
  });
  const summary = {
    chapterId: 'c',
    scriptVersionId: 'v',
    text: 'Previously',
    source: 'AiAccepted' as const,
    isStale: true,
    rowVersion: 9,
    updatedBy: 'w',
    updatedAt: '2026-12-18',
  };
  const button = (name: string) => screen.findByRole('button', { name });

  it('shows stale AI summaries read-only to a publisher', async () => {
    show('PUBLISHER', [arc], [{ ...frozen, summary }]);
    await openChapter();
    expect(await screen.findByText('Previously')).toBeVisible();
    expect(screen.getByText('Stale')).toBeVisible();
    expect(screen.getByText('AI')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Edit summary' })).toBeNull();
  });
  it('creates a summary and updates using its returned version', async () => {
    const user = userEvent.setup();
    show('WRITER', [arc], [frozen]);
    await openChapter();
    await user.click(await button('Write summary'));
    await user.type(screen.getByRole('textbox'), 'Previously');
    vi.mocked(storyService.outline).mockResolvedValue({
      seriesId: 's',
      arcs: [arc],
      chapters: [{ ...frozen, summary }],
    });
    await user.click(await button('Save'));
    expect(storyService.saveChapterSummary).toHaveBeenCalledWith('s', 'c', {
      text: 'Previously',
      source: 'Manual',
    });
    await user.click(await button('Edit summary'));
    await user.type(screen.getByRole('textbox'), ' revised');
    await user.click(await button('Save'));
    expect(storyService.saveChapterSummary).toHaveBeenLastCalledWith('s', 'c', {
      text: 'Previously revised',
      source: 'Manual',
      rowVersion: 9,
    });
  });
  it('refreshes a conflicting summary without resending', async () => {
    const user = userEvent.setup();
    vi.mocked(storyService.saveChapterSummary).mockRejectedValue({
      isAxiosError: true,
      response: { status: 409, data: { error: 'Summary changed.' } },
    });
    show('WRITER', [arc], [{ ...frozen, summary }]);
    await openChapter();
    await user.click(await button('Edit summary'));
    await user.click(await button('Save'));
    expect(await screen.findByText('Summary changed.')).toBeVisible();
    expect(storyService.outline).toHaveBeenCalledTimes(2);
    expect(storyService.saveChapterSummary).toHaveBeenCalledTimes(1);
  });
  it.each(['accept', 'reject'] as const)(
    'records the AI %s decision before saving',
    async (decision) => {
      const user = userEvent.setup();
      const review = vi
        .spyOn(aiAgentsService, 'review')
        .mockResolvedValue({} as Awaited<ReturnType<typeof aiAgentsService.review>>);
      vi.mocked(storyService.draftChapterSummary).mockResolvedValue({
        id: 'draft',
        payload: { text: 'Recap' },
      } as AiSuggestionDto);
      show('WRITER', [arc], [frozen]);
      await openChapter();
      await user.click(await button('Write summary'));
      const input = screen.getByRole('textbox');
      await user.type(input, 'Manual');
      await user.click(await button('Draft with AI'));
      expect(await screen.findByText('Recap')).toBeVisible();
      expect(await button('Save')).toBeDisabled();
      await user.click(await button(decision === 'accept' ? 'Accept' : 'Reject'));
      expect(review).toHaveBeenCalledWith('s', 'draft', decision);
      expect(storyService.saveChapterSummary).not.toHaveBeenCalled();
      expect(input).toHaveValue(decision === 'accept' ? 'Recap' : 'Manual');
      await user.type(input, ' edited');
      await user.click(await button('Save'));
      expect(storyService.saveChapterSummary).toHaveBeenCalledWith(
        's',
        'c',
        decision === 'accept'
          ? { text: 'Recap edited', source: 'AiAccepted', suggestionId: 'draft' }
          : { text: 'Manual edited', source: 'Manual' },
      );
    },
  );

  it('requires a reason before reopening', async () => {
    const user = userEvent.setup();
    show('WRITER', [{ ...arc, status: 'Closed' }]);
    await user.click(await screen.findByRole('button', { name: 'Reopen arc' }));
    const dialog = within(screen.getByRole('dialog'));
    const submit = dialog.getByRole('button', { name: 'Reopen arc' });
    const reason = dialog.getByRole('textbox', { name: 'Reason for reopening' });
    await user.type(reason, '   ');
    expect(submit).toBeDisabled();
    await user.type(reason, 'Add a flashback');
    await user.click(submit);
    expect(storyService.reopen).toHaveBeenCalledWith('s', 'a', 'Add a flashback', 4);
  });

  it('shows both timeline column headings when clicking the Timeline tab', async () => {
    const user = userEvent.setup();
    show('WRITER');
    await user.click(await screen.findByRole('tab', { name: 'Timeline' }));
    expect(screen.getByRole('columnheader', { name: 'Release order' })).toBeVisible();
    expect(screen.getByRole('columnheader', { name: 'In-story order' })).toBeVisible();
  });
});
