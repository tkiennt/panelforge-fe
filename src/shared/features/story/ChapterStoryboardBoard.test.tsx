import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, AxiosHeaders } from 'axios';
import { I18nProvider } from '@/lib/i18n';
import { storyService, type ChapterStoryboard } from '@/services/story.service';
import { ChapterStoryboardBoard } from './ChapterStoryboardBoard';

vi.mock('@/services/story.service', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  storyService: { outline: vi.fn(), storyboard: vi.fn() },
}));

const line = (text: string) => ({
  scriptLineId: text,
  lineOrder: 1,
  type: 'Dialogue',
  characterName: 'Mira',
  text,
  narrationMode: null,
  bibleLinks: [],
});
const beat = (threadId: string, beatKind: 'Setup' | 'Hint' | 'Payoff') => ({
  beatId: `${threadId}-${beatKind}`,
  threadId,
  threadTitle: threadId === 't1' ? 'The locket' : 'Old debt',
  threadKind: 'Mystery' as const,
  beatKind,
  scriptLineId: null,
  quotedText: null,
  isRetracted: false,
});

const board: ChapterStoryboard = {
  chapter: {
    id: 'c1',
    chapterNumber: 3,
    title: 'Home',
    scriptStatus: 'InReview',
    versionShown: { id: 'v', number: 2 },
  },
  pages: [
    {
      pageNumber: 1,
      panels: [
        {
          panelId: 'p1',
          panelNumber: 1,
          readingOrder: 1,
          direction: null,
          lines: [line('Where is it?')],
          bibleEntries: [
            { id: 'e1', name: 'Mira', category: 'Character', canonStatus: 'Canon', lineIds: [] },
          ],
          beats: [beat('t1', 'Setup'), beat('t1', 'Hint')],
        },
        {
          panelId: 'p2',
          panelNumber: 2,
          readingOrder: 2,
          direction: null,
          lines: [line('Run.')],
          bibleEntries: [
            { id: 'e2', name: 'Harbor', category: 'Location', canonStatus: 'Draft', lineIds: [] },
          ],
          beats: [],
        },
      ],
    },
  ],
  unplacedLines: [],
  chapterBeats: [beat('t2', 'Payoff')],
  threads: [
    { id: 't1', title: 'The locket', kind: 'Mystery', status: 'Open' },
    { id: 't2', title: 'Old debt', kind: 'Promise', status: 'Open' },
  ],
};

function show() {
  vi.mocked(storyService.outline).mockResolvedValue({
    seriesId: 's',
    arcs: [
      {
        id: 'a1',
        title: 'Arrival',
        order: 1,
        goal: null,
        status: 'Active',
        reopenReason: null,
        rowVersion: 1,
        chapterIds: ['c1'],
      },
      {
        id: 'a2',
        title: 'Elsewhere',
        order: 2,
        goal: null,
        status: 'Planned',
        reopenReason: null,
        rowVersion: 1,
        chapterIds: ['c9'],
      },
    ],
    chapters: [],
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <I18nProvider>
        <MemoryRouter initialEntries={['/workspaces/w/series/s/script?chapterId=c1']}>
          <ChapterStoryboardBoard seriesId='s' chapterId='c1' isOpen onClose={vi.fn()} />
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );
}
const node = (name: RegExp) => screen.getByRole('button', { name });

describe('Chapter storyboard board', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.setItem('panelforge_lang', 'en');
  });

  it('lays out arcs, panels, entries and threads, and links a selected panel', async () => {
    const user = userEvent.setup();
    vi.mocked(storyService.storyboard).mockResolvedValue(board);
    show();
    expect(await screen.findByRole('region', { name: 'Pages and panels' })).toBeVisible();
    expect(screen.getByText('Submitted version 2')).toBeVisible();
    expect(await screen.findByRole('button', { name: /Arrival/ })).toBeVisible();
    expect(screen.queryByRole('button', { name: /Elsewhere/ })).toBeNull();

    await user.click(node(/^Panel 1/));
    expect(node(/^Panel 1/)).toHaveAttribute('aria-pressed', 'true');
    expect(node(/^Mira/)).toHaveClass('border-studio-accent-border');
    expect(node(/^The locket/)).toHaveClass('border-studio-accent-border');
    expect(node(/^Harbor/).firstElementChild).toHaveClass('opacity-50');
    expect(node(/^Old debt/).firstElementChild).toHaveClass('opacity-50');
    const svg = document.querySelector('[data-link-connectors]');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg?.querySelectorAll('path')).toHaveLength(2);
    expect(within(svg as unknown as HTMLElement).getByText('SH')).toBeInTheDocument();

    const open = screen.getAllByRole('link', { name: 'Open in script' })[0];
    const href = new URL(open.getAttribute('href')!, 'http://x');
    expect(href.pathname).toBe('/workspaces/w/series/s/script');
    expect(href.searchParams.get('chapterId')).toBe('c1');
    expect(href.searchParams.get('mode')).toBe('panels');
    expect(href.searchParams.get('panelId')).toBe('p1');
  });

  it('selects an entry from the keyboard and highlights its panel; chapter beats attach to the chapter', async () => {
    const user = userEvent.setup();
    vi.mocked(storyService.storyboard).mockResolvedValue(board);
    show();
    await screen.findByRole('region', { name: 'Bible entries and plot threads' });
    node(/^Harbor/).focus();
    await user.keyboard('{Enter}');
    expect(node(/^Harbor/)).toHaveAttribute('aria-pressed', 'true');
    expect(node(/^Panel 2/)).toHaveClass('border-studio-accent-border');
    expect(screen.getAllByText('Appears in Page 1 · Panel 2').length).toBeGreaterThan(0);
    await user.keyboard(' ');
    expect(node(/^Harbor/)).toHaveAttribute('aria-pressed', 'false');

    await user.click(node(/^Old debt/));
    expect(node(/^Chapter 3/)).toHaveClass('border-studio-accent-border');
  });

  it('shows an empty state when no version was submitted (409)', async () => {
    vi.mocked(storyService.storyboard).mockRejectedValue(
      new AxiosError('conflict', '409', undefined, undefined, {
        status: 409,
        statusText: 'Conflict',
        data: {},
        headers: {},
        config: { headers: new AxiosHeaders() },
      }),
    );
    show();
    expect(await screen.findByText('No script version submitted yet')).toBeVisible();
  });
});
