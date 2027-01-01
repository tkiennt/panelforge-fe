import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nProvider } from '@/lib/i18n';
import { bibleService } from '@/services/bible.service';
import {
  storyService,
  type PlotBeatDto,
  type PlotThreadDto,
  type StoryArcDto,
  type StoryChapterDto,
} from '@/services/story.service';
import StoryOutlineView from './StoryOutlineView';

vi.mock('@/services/story.service', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  storyService: {
    outline: vi.fn(),
    threads: vi.fn(),
    close: vi.fn(),
    createThread: vi.fn(),
    addBeat: vi.fn(),
    retractBeat: vi.fn(),
    linkEntry: vi.fn(),
  },
}));
vi.mock('@/services/bible.service', () => ({ bibleService: { getSeriesBible: vi.fn() } }));

const arc: StoryArcDto = {
  id: 'a',
  title: 'Arrival',
  status: 'Active',
  goal: null,
  reopenReason: null,
  rowVersion: 4,
  order: 1,
  chapterIds: ['c1'],
};
const chapter = (id: string, chapterNumber: number): StoryChapterDto => ({
  id,
  chapterNumber,
  title: null,
  status: 'Active',
  scriptStatus: 'Frozen',
  inStoryOrder: null,
  storyTimeLabel: null,
  arcIds: [],
  rowVersion: 1,
});
const beat = (id: string, beatKind: PlotBeatDto['beatKind'], chapterNumber: number) =>
  ({
    id,
    beatKind,
    chapterId: `c${chapterNumber}`,
    chapterNumber,
    scriptLineId: null,
    lineOrder: null,
    narrationMode: null,
    quotedText: null,
    isLineDeleted: false,
    isRetracted: false,
    createdBy: 'u',
    createdAt: '2026-12-01T00:00:00Z',
    retractedAt: null,
    retractedBy: null,
    retractedReason: null,
  }) satisfies PlotBeatDto;
const thread: PlotThreadDto = {
  id: 't',
  title: 'The locket',
  kind: 'Mystery',
  status: 'Open',
  openedInChapterId: 'c1',
  plannedPayoffChapter: 2,
  resolvedInChapterId: null,
  ownerUserId: 'u',
  abandonReason: null,
  reopenReason: null,
  rowVersion: 9,
  beats: [
    { ...beat('b2', 'Hint', 2), quotedText: 'It was warm' },
    { ...beat('b3', 'RedHerring', 2), isRetracted: true, retractedReason: 'Too early' },
    { ...beat('b1', 'Setup', 1), narrationMode: 'Flashback' },
  ],
  entries: [{ bibleEntryId: 'e', name: 'Mira', category: 'Character' }],
};

function show(role: string) {
  vi.mocked(storyService.outline).mockResolvedValue({
    seriesId: 's',
    arcs: [arc],
    chapters: [chapter('c1', 1), chapter('c2', 2)],
  });
  vi.mocked(storyService.threads).mockResolvedValue([thread]);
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
const dialog = () => within(screen.getByRole('dialog'));
const threadsRegion = () => within(screen.getByRole('region', { name: 'Plot threads' }));
const openThread = async () => {
  const region = within(await screen.findByRole('region', { name: 'Plot threads' }));
  return userEvent.click(region.getByRole('button', { name: /The locket/ }));
};

describe('Plot threads in the story outline', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.setItem('panelforge_lang', 'en');
  });

  it('lists beats in reading order with retracted beats struck through, hiding writer-only status controls for an editor', async () => {
    show('EDITOR');
    await screen.findByRole('region', { name: 'Plot threads' });
    await openThread();
    const drawer = dialog();
    const beats = drawer.getAllByRole('listitem').filter((li) => li.closest('ol'));
    expect(beats.map((li) => li.textContent)).toEqual([
      expect.stringMatching(/Setup.*Chapter 1/),
      expect.stringMatching(/Hint.*Chapter 2.*It was warm/),
      expect.stringContaining('Retracted: Too early'),
      expect.stringContaining('Not attached yet'),
    ]);
    expect(drawer.getByText('Flashback')).toBeVisible();
    expect(within(beats[2]).getByText('Red herring')).toHaveClass('line-through');
    expect(drawer.getByText('Mira')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Create thread' })).toBeNull();
    expect(drawer.queryByRole('button', { name: 'Abandon thread' })).toBeNull();
    expect(drawer.getByRole('button', { name: 'Edit thread' })).toBeVisible();
  });

  it('flags a thread whose planned chapter is already locked and filters by status', async () => {
    const user = userEvent.setup();
    show('WRITER');
    await screen.findByRole('region', { name: 'Plot threads' });
    expect(threadsRegion().getByRole('button', { name: /The locket/ })).toHaveTextContent(
      'Past planned chapter',
    );
    await user.click(screen.getByRole('tab', { name: 'Resolved (0)' }));
    expect(threadsRegion().queryByRole('button', { name: /The locket/ })).toBeNull();
    expect(screen.getByText('No threads in this group')).toBeVisible();
  });

  it('starts from the payoff beat, which is what resolves a thread', async () => {
    const user = userEvent.setup();
    vi.mocked(storyService.addBeat).mockResolvedValue({ thread, warnings: [] });
    show('WRITER');
    await screen.findByRole('region', { name: 'Plot threads' });
    await openThread();
    await user.click(dialog().getByRole('button', { name: 'Add payoff beat' }));
    await user.selectOptions(dialog().getByRole('combobox', { name: 'Chapter' }), 'c2');
    await user.click(dialog().getByRole('button', { name: 'Save' }));
    expect(storyService.addBeat).toHaveBeenCalledWith('s', 't', {
      beatKind: 'Payoff',
      chapterId: 'c2',
      rowVersion: 9,
    });
  });

  it('creates a thread anchored to a setup chapter', async () => {
    const user = userEvent.setup();
    vi.mocked(storyService.createThread).mockResolvedValue({ thread, warnings: [] });
    show('WRITER');
    await user.click(await screen.findByRole('button', { name: 'Create thread' }));
    await user.type(dialog().getByRole('textbox', { name: 'Thread title' }), 'A debt');
    await user.selectOptions(dialog().getByRole('combobox', { name: 'Thread type' }), 'Promise');
    await user.selectOptions(dialog().getByRole('combobox', { name: 'Setup chapter' }), 'c2');
    await user.click(dialog().getByRole('button', { name: 'Save' }));
    expect(storyService.createThread).toHaveBeenCalledWith('s', {
      title: 'A debt',
      kind: 'Promise',
      setup: { chapterId: 'c2' },
      plannedPayoffChapter: undefined,
    });
  });

  it('adds a beat with the thread token and shows the returned warning', async () => {
    const user = userEvent.setup();
    vi.mocked(storyService.addBeat).mockResolvedValue({
      thread,
      warnings: [{ code: 'L10', message: 'raw' }],
    });
    show('WRITER');
    await openThread();
    await user.click(dialog().getByRole('button', { name: 'Add beat' }));
    await user.selectOptions(dialog().getByRole('combobox', { name: 'Beat' }), 'Payoff');
    await user.selectOptions(dialog().getByRole('combobox', { name: 'Chapter' }), 'c2');
    await user.click(dialog().getByRole('button', { name: 'Save' }));
    expect(storyService.addBeat).toHaveBeenCalledWith('s', 't', {
      beatKind: 'Payoff',
      chapterId: 'c2',
      rowVersion: 9,
    });
    expect(await screen.findByText('This foreshadowing paid off without any hint.')).toBeVisible();
  });

  it('requires a reason to retract a beat', async () => {
    const user = userEvent.setup();
    vi.mocked(storyService.retractBeat).mockResolvedValue({ thread, warnings: [] });
    show('WRITER');
    await openThread();
    const [retract] = await screen.findAllByRole('button', { name: 'Retract beat' });
    await user.click(retract);
    const save = dialog().getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    await user.type(dialog().getByRole('textbox', { name: 'Reason' }), 'Wrong chapter');
    await user.click(save);
    expect(storyService.retractBeat).toHaveBeenCalledWith('s', 't', 'b1', 'Wrong chapter', 9);
  });

  it('links an unlinked Bible entry and unlinks a linked one', async () => {
    const user = userEvent.setup();
    vi.mocked(storyService.linkEntry).mockResolvedValue({ thread, warnings: [] });
    vi.mocked(bibleService.getSeriesBible).mockResolvedValue({
      entries: [
        { id: 'e', name: 'Mira' },
        { id: 'f', name: 'The mill' },
      ],
    } as never);
    show('WRITER');
    await openThread();
    await user.click(dialog().getByRole('button', { name: 'Unlink Mira' }));
    expect(storyService.linkEntry).toHaveBeenCalledWith('s', 't', 'e', false);
    await user.click(await screen.findByRole('button', { name: 'Link Bible entry' }));
    const picker = dialog().getByRole('combobox', { name: 'Link Bible entry' });
    await within(picker).findByRole('option', { name: 'The mill' });
    expect(within(picker).queryByRole('option', { name: 'Mira' })).toBeNull();
    await user.selectOptions(picker, 'f');
    await user.click(dialog().getByRole('button', { name: 'Save' }));
    expect(storyService.linkEntry).toHaveBeenLastCalledWith('s', 't', 'f', true);
  });

  it('settles due threads when closing an arc and resends close with resolutions', async () => {
    const user = userEvent.setup();
    vi.mocked(storyService.close)
      .mockRejectedValueOnce({
        isAxiosError: true,
        response: {
          status: 409,
          data: {
            error: 'Threads are due in this arc.',
            details: {
              dueThreads: [
                {
                  threadId: 't',
                  title: 'The locket',
                  kind: 'Mystery',
                  plannedPayoffChapter: 2,
                  rowVersion: 9,
                },
                {
                  threadId: 'u',
                  title: 'A debt',
                  kind: 'Promise',
                  plannedPayoffChapter: 1,
                  rowVersion: 2,
                },
              ],
            },
          },
        },
      })
      .mockResolvedValueOnce({ ...arc, status: 'Closed', warnings: [] });
    show('WRITER');
    await user.click(await screen.findByRole('button', { name: 'Close arc' }));
    expect(await screen.findByText('Close Arrival?')).toBeVisible();
    expect(screen.queryByText('Threads are due in this arc.')).toBeNull();
    const [first, second] = dialog().getAllByRole('group');
    expect(dialog().getByText('0/2 threads settled')).toBeVisible();
    await user.click(within(first).getByRole('radio', { name: 'Move the planned payoff' }));
    await user.type(within(first).getByRole('spinbutton'), '1');
    expect(within(first).getByText('This chapter belongs to the arc')).toBeVisible();
    await user.click(within(first).getByRole('radio', { name: 'Add the payoff in a chapter' }));
    await user.selectOptions(within(first).getByRole('combobox', { name: 'Payoff chapter' }), 'c2');
    await user.click(within(second).getByRole('radio', { name: 'Abandon the thread' }));
    const close = dialog().getByRole('button', { name: 'Close arc' });
    expect(close).toBeDisabled();
    await user.type(within(second).getByRole('textbox', { name: /Reason for abandoning/ }), 'Cut');
    await user.click(close);
    expect(storyService.close).toHaveBeenLastCalledWith('s', 'a', 4, [
      { threadId: 't', action: 'attachPayoff', payoff: { chapterId: 'c2' } },
      { threadId: 'u', action: 'abandon', reason: 'Cut' },
    ]);
    expect(storyService.close).toHaveBeenCalledTimes(2);
  });
});
