import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nProvider } from '@/lib/i18n';
import { storyService, type StoryArcDto, type StoryChapterDto } from '@/services/story.service';
import StoryOutlineView from './StoryOutlineView';

vi.mock('@/services/story.service', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  storyService: {
    outline: vi.fn(),
    close: vi.fn(),
    reopen: vi.fn(),
    assign: vi.fn(),
    reorder: vi.fn(),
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
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.setItem('panelforge_lang', 'en');
  });
  it('gives a writer controls to create and close arcs', async () => {
    show('WRITER');
    expect(await screen.findByRole('button', { name: 'Create arc' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Close arc' })).toBeVisible();
  });
  it('lets a producer change only chapter membership using the chapter token', async () => {
    const user = userEvent.setup();
    show('PRODUCER', [arc, { ...arc, id: 'b', title: 'Departure', order: 2, chapterIds: [] }]);
    const assign = await screen.findByRole('button', { name: 'Assign arcs' });
    expect(screen.getAllByRole('button')).toEqual([assign]);
    await user.click(assign);
    await user.selectOptions(screen.getByRole('listbox'), 'b');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(storyService.assign).toHaveBeenCalledWith('s', 'c', ['a', 'b'], 3);
  });
  it('shows a shared chapter in both arcs to a read-only editor', async () => {
    show(
      'EDITOR',
      [arc, { ...arc, id: 'b', title: 'Departure', order: 2 }],
      [{ ...chapter, arcIds: ['a', 'b'] }],
    );
    expect(await screen.findAllByText('Home')).toHaveLength(2);
    expect(screen.getAllByText('Last winter')).toHaveLength(2);
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('shows the close conflict with chapter numbers and refreshes without resubmitting', async () => {
    const user = userEvent.setup();
    vi.mocked(storyService.close).mockRejectedValue({
      isAxiosError: true,
      response: { status: 409, data: { code: 'CONFLICT', error: 'Chapter 7 is not frozen.' } },
    });
    show('WRITER');
    await user.click(await screen.findByRole('button', { name: 'Close arc' }));
    expect(await screen.findByText('Chapter 7 is not frozen.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeVisible();
    await waitFor(() => expect(storyService.outline).toHaveBeenCalledTimes(2));
    expect(storyService.close).toHaveBeenCalledTimes(1);
    expect(storyService.close).toHaveBeenCalledWith('s', 'a', 4);
  });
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
});
