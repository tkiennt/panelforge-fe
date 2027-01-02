import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nProvider } from '@/lib/i18n';
import { chapterService } from '@/services/chapter.service';
import {
  scriptPoolService,
  type ScriptPoolChapterDto,
  type ScriptPoolDto,
} from '@/services/scriptPool.service';
import ScriptPoolView from './ScriptPoolView';

vi.mock('@/services/scriptPool.service', () => ({
  scriptPoolService: { get: vi.fn(), setReminderDays: vi.fn() },
}));
vi.mock('@/services/chapter.service', () => ({
  chapterService: { recallScript: vi.fn(), getChaptersBySeries: vi.fn() },
}));
vi.mock('@/shared/modals/StartProductionModal', () => ({
  StartProductionModal: ({
    chapterId,
    expectedSubmittedVersionId,
  }: {
    chapterId: string;
    expectedSubmittedVersionId: string;
  }) => <div data-testid='gate1-modal'>{`${chapterId}:${expectedSubmittedVersionId}`}</div>,
}));

const row = (over: Partial<ScriptPoolChapterDto>): ScriptPoolChapterDto => ({
  chapterId: 'c1',
  chapterNumber: 1,
  title: null,
  arcs: [],
  submittedAt: '2026-12-10T00:00:00Z',
  lastSubmittedVersionId: 'v1',
  lastSubmittedVersionNumber: 1,
  openCommentCount: 2,
  bibleLocked: 3,
  bibleTotal: 4,
  tier: 'Ready',
  failedChecks: [],
  outOfOrderChapterNumbers: [],
  pageCount: 18,
  targetPageCount: 20,
  pageCountOffTarget: false,
  gate1Warnings: [],
  ...over,
});

const pool: ScriptPoolDto = {
  seriesId: 's',
  reminderDays: 7,
  crewMissingArtist: false,
  crewMissingLetterer: false,
  chapters: [
    row({ chapterId: 'c5', chapterNumber: 5, outOfOrderChapterNumbers: [3, 4] }),
    row({
      chapterId: 'c6',
      chapterNumber: 6,
      tier: 'WaitingBible',
      failedChecks: [{ code: 'BIBLE_CANON_LOCKED', reason: 'vi only' }],
    }),
    row({
      chapterId: 'c7',
      chapterNumber: 7,
      tier: 'NeedsWriter',
      failedChecks: [{ code: 'SCRIPT_HASH_SYNCED', reason: 'vi only' }],
    }),
  ],
  outsidePool: [
    { chapterId: 'c8', chapterNumber: 8, title: 'Later', scriptStatus: 'Draft' },
    { chapterId: 'c2', chapterNumber: 2, title: 'Earlier', scriptStatus: 'Frozen' },
  ],
};

function show(role: string, data: ScriptPoolDto = pool, roles?: string[]) {
  vi.mocked(scriptPoolService.get).mockResolvedValue(data);
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <I18nProvider>
        <MemoryRouter initialEntries={['/workspaces/w/series/s/script-pool']}>
          <Routes>
            <Route
              path='/workspaces/:workspaceId/series/:seriesId/script-pool'
              element={<ScriptPoolView role={role} roles={roles} />}
            />
          </Routes>
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );
}

const tier = async (name: string) => screen.findByTestId(`script-pool-tier-${name}`);

describe('Script pool', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.setItem('panelforge_lang', 'en');
  });

  it('groups chapters into three tiers with reasons and lets a producer start only ready ones', async () => {
    const user = userEvent.setup();
    show('PRODUCER');
    const ready = await tier('Ready');
    expect(ready).toHaveTextContent('Out of order: Chapter 3 and Chapter 4 not locked yet');
    expect(ready).toHaveTextContent('Bible 3/4 Canon locked');
    expect(ready).toHaveTextContent('18 of 20 pages');
    expect(await tier('WaitingBible')).toHaveTextContent(
      'Some Series Bible entries are not Canon locked',
    );
    expect(await tier('NeedsWriter')).toHaveTextContent(
      'Latest save differs from the submitted script',
    );
    const waiting = within(await tier('WaitingBible'));
    expect(waiting.queryByRole('button', { name: 'Start production' })).not.toBeInTheDocument();
    expect(waiting.getByText('Waiting for Editor to lock Canon')).toBeInTheDocument();
    expect(screen.queryByTestId('script-pool-outside')).not.toBeInTheDocument();

    await user.click(within(ready).getByRole('button', { name: 'Start production' }));
    expect(screen.getByTestId('gate1-modal')).toHaveTextContent('c5:v1');
  });

  it('lets a producer save reminder days', async () => {
    const user = userEvent.setup();
    vi.mocked(scriptPoolService.setReminderDays).mockResolvedValue({ days: 3 });
    show('PRODUCER');
    const input = await screen.findByRole('spinbutton', { name: 'Remind Producer after' });
    await user.clear(input);
    await user.type(input, '3');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(scriptPoolService.setReminderDays).toHaveBeenCalledWith('s', 3);
  });

  it('gives an editor a comment link to the chapter script tab and read-only reminder', async () => {
    show('EDITOR');
    const link = within(await tier('Ready')).getByRole('link', { name: 'Comment on script' });
    expect(link).toHaveAttribute('href', '/workspaces/w/series/s/production?chapter=c5&tab=script');
    expect(screen.getByTestId('script-pool-reminder')).toHaveTextContent(
      'Producer is reminded after 7 days',
    );
    expect(screen.queryByRole('button', { name: 'Start production' })).not.toBeInTheDocument();
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
  });

  it('gives a Script and Review holder both the write and the comment link', async () => {
    show('EDITOR', pool, ['EDITOR', 'WRITER']);
    const ready = await tier('Ready');
    expect(within(ready).getByRole('link', { name: 'Write script' })).toBeInTheDocument();
    expect(within(ready).getByRole('link', { name: 'Comment on script' })).toBeInTheDocument();
  });

  it('gives a writer script links, withdraw and the outside-pool block', async () => {
    const user = userEvent.setup();
    vi.mocked(chapterService.recallScript).mockResolvedValue({} as never);
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue([
      { id: 'c8', status: 'PreProduction' },
      { id: 'c2', status: 'InProduction' },
    ] as never);
    show('WRITER');
    const ready = await tier('Ready');
    expect(within(ready).getByRole('link', { name: 'Write script' })).toHaveAttribute(
      'href',
      '/workspaces/w/series/s/script/editor?chapterId=c5',
    );
    expect(screen.queryByRole('button', { name: 'Start production' })).not.toBeInTheDocument();
    const others = screen.getByTestId('script-pool-outside');
    await waitFor(() =>
      expect(within(others).getByTestId('script-pool-row-c2')).toHaveTextContent('In production'),
    );
    expect(within(others).getByTestId('script-pool-row-c8')).toHaveTextContent('Chapter 8');
    expect(within(others).getByTestId('script-pool-row-c8')).not.toHaveTextContent(
      'In production',
    );
    await user.click(within(ready).getByRole('button', { name: 'Withdraw to draft' }));
    let dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(/Move Chapter \d+(\.\d)? back to draft\?/);
    expect(dialog).toHaveTextContent(
      "Producer can't start production on this chapter until you resubmit it.",
    );
    const keep = within(dialog).getByRole('button', { name: 'Keep it' });
    expect(keep).toHaveFocus();
    await user.click(keep);
    expect(chapterService.recallScript).not.toHaveBeenCalled();

    await user.click(within(ready).getByRole('button', { name: 'Withdraw to draft' }));
    dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Move back to draft' }));
    expect(chapterService.recallScript).toHaveBeenCalledWith('c5');
    await waitFor(() => expect(scriptPoolService.get).toHaveBeenCalledTimes(2));
  });
});
