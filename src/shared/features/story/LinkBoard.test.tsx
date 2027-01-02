import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nProvider } from '@/lib/i18n';
import { storyService, type StoryLinkGraph } from '@/services/story.service';
import StoryOutlineView from './StoryOutlineView';

vi.mock('@/services/story.service', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  storyService: { outline: vi.fn(), linkGraph: vi.fn(), threads: vi.fn() },
}));

const graph: StoryLinkGraph = {
  seriesId: 's',
  arcs: [{ id: 'a', title: 'Arrival', order: 1, status: 'Active', chapterIds: ['c1'] }],
  chapters: [
    {
      id: 'c1',
      chapterNumber: 1,
      title: 'Home',
      status: 'Active',
      scriptStatus: 'Draft',
      arcIds: ['a'],
    },
    {
      id: 'c2',
      chapterNumber: 2,
      title: 'Road',
      status: 'Active',
      scriptStatus: 'Draft',
      arcIds: [],
    },
  ],
  threads: [
    {
      id: 't',
      title: 'The locket',
      kind: 'Mystery',
      status: 'Open',
      plannedPayoffChapter: 2,
      beats: [
        { beatKind: 'Setup', chapterId: 'c1' },
        { beatKind: 'Hint', chapterId: 'c1' },
      ],
      bibleEntryIds: ['e'],
    },
  ],
  bibleEntries: [
    {
      id: 'e',
      name: 'Mira',
      category: 'Character',
      canonStatus: 'CanonLocked',
      threadIds: ['t'],
      chapterIds: ['c2'],
    },
    {
      id: 'e2',
      name: 'Ferryman',
      category: 'Character',
      canonStatus: 'Draft',
      threadIds: [],
      chapterIds: [],
    },
  ],
};

function show(role: string) {
  vi.mocked(storyService.outline).mockResolvedValue({ seriesId: 's', arcs: [], chapters: [] });
  vi.mocked(storyService.linkGraph).mockResolvedValue(graph);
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
/** A node of the board itself, not a row of the side panel with the same name. */
const node = (name: RegExp) => {
  const found = screen
    .getAllByRole('button', { name })
    .filter((el) => el.hasAttribute('data-link-node'));
  expect(found).toHaveLength(1);
  return found[0];
};

describe('Story link board', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.setItem('panelforge_lang', 'en');
  });

  it('shows three columns and describes the links of a selected thread', async () => {
    const user = userEvent.setup();
    show('ARTIST');
    await user.click(await screen.findByRole('tab', { name: 'Links' }));
    expect(await screen.findByRole('region', { name: 'Arcs and chapters' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'Plot threads' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'Series Bible entries' })).toBeVisible();

    await user.click(node(/The locket/));
    expect(node(/The locket/)).toHaveAttribute('aria-pressed', 'true');
    expect(node(/^Chapter 1/)).toHaveClass('border-studio-accent-border');
    expect(node(/^Chapter 2/).firstElementChild).not.toHaveClass('opacity-50');
    expect(screen.getAllByText('Setup, Hint in Chapter 1').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Bible entry Mira').length).toBeGreaterThan(0);
    const svg = document.querySelector('[data-link-connectors]');
    expect(svg?.querySelectorAll('path')).toHaveLength(3);
    expect(svg?.querySelectorAll('path[stroke-dasharray]')).toHaveLength(1);
    expect(screen.getByText('Payoff planned in Chapter 2')).toBeVisible();
    expect(within(svg as unknown as HTMLElement).getByText('SH')).toBeInTheDocument();
  });

  it('selects nodes from the keyboard and links an entry to its chapter', async () => {
    const user = userEvent.setup();
    show('WRITER');
    await user.click(await screen.findByRole('tab', { name: 'Links' }));
    await screen.findByRole('region', { name: 'Series Bible entries' });
    node(/Mira/).focus();
    await user.keyboard('{Enter}');
    expect(node(/Mira/)).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByText('Appears in Chapter 2').length).toBeGreaterThan(0);
    await user.keyboard(' ');
    expect(node(/Mira/)).toHaveAttribute('aria-pressed', 'false');
    await user.keyboard('{ArrowLeft}');
    expect(node(/The locket/)).toHaveFocus();
    await user.keyboard('{ArrowLeft}{ArrowDown}');
    expect(node(/^Chapter 1/)).toHaveFocus();
  });

  it('filters visible links by threads or Series Bible and groups chapters under their arc', async () => {
    const user = userEvent.setup();
    show('WRITER');
    await user.click(await screen.findByRole('tab', { name: 'Links' }));
    await screen.findByRole('region', { name: 'Arcs and chapters' });

    await user.click(node(/^Chapter 1/));
    expect(screen.getByRole('link', { name: 'Open script' })).toBeVisible();

    const threadsCol = screen.getByRole('region', { name: 'Plot threads' });
    await user.click(within(threadsCol).getByRole('button', { name: /The locket/ }));
    expect(screen.getAllByText('Bible entry Mira').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: 'Threads only' }));
    expect(screen.queryByText('Bible entry Mira')).toBeNull();
    expect(screen.getAllByText('Setup, Hint in Chapter 1').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: 'Series Bible only' }));
    expect(screen.queryByText('Setup, Hint in Chapter 1')).toBeNull();
  });

  it('keeps only related nodes after a selection until asked for the rest', async () => {
    const user = userEvent.setup();
    show('WRITER');
    await user.click(await screen.findByRole('tab', { name: 'Links' }));
    await screen.findByRole('region', { name: 'Arcs and chapters' });
    expect(node(/Ferryman/)).toBeVisible();

    await user.click(node(/The locket/));
    const entries = screen.getByRole('region', { name: 'Series Bible entries' });
    expect(within(entries).queryByRole('button', { name: /Ferryman/ })).toBeNull();
    expect(within(entries).getByRole('button', { name: /Mira/ })).toBeVisible();

    await user.click(within(entries).getByRole('button', { name: 'Show 1 more' }));
    expect(node(/Ferryman/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Show related only' }));
    expect(within(entries).queryByRole('button', { name: /Ferryman/ })).toBeNull();
  });

  it('hides the board from a publisher', async () => {
    show('PUBLISHER');
    expect(await screen.findByText('No arcs yet')).toBeVisible();
    expect(screen.queryByRole('tab', { name: 'Links' })).toBeNull();
    expect(storyService.linkGraph).not.toHaveBeenCalled();
  });
});
