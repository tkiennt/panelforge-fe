import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nProvider } from '@/lib/i18n';
import type { PlotThreadDto, StoryArcDto, StoryChapterDto } from '@/services/story.service';
import { ArcThreads } from './ArcThreads';

const chapter = (id: string, chapterNumber: number) =>
  ({ id, chapterNumber, scriptStatus: 'Draft', arcIds: [] }) as unknown as StoryChapterDto;
const chapters = new Map(
  [chapter('c1', 1), chapter('c2', 2), chapter('c3', 3)].map((c) => [c.id, c]),
);
const arc = { id: 'a', title: 'Arc', chapterIds: ['c1', 'c2'] } as StoryArcDto;
const beat = (id: string, chapterId: string, chapterNumber: number, isRetracted = false) => ({
  id,
  beatKind: 'Setup' as const,
  chapterId,
  chapterNumber,
  lineOrder: null,
  createdAt: '2026-01-01',
  isRetracted,
});
const thread = (id: string, title: string, extra: Partial<PlotThreadDto>) =>
  ({ id, title, status: 'Open', plannedPayoffChapter: null, beats: [], ...extra }) as PlotThreadDto;

describe('ArcThreads', () => {
  it('lists threads with beats or a planned payoff inside the arc only', async () => {
    const onOpen = vi.fn();
    const threads = [
      thread('t1', 'In arc', { beats: [beat('b1', 'c2', 2)] as PlotThreadDto['beats'] }),
      thread('t2', 'Due here', { plannedPayoffChapter: 2 }),
      thread('t3', 'Elsewhere', { beats: [beat('b2', 'c3', 3)] as PlotThreadDto['beats'] }),
      thread('t4', 'Retracted', { beats: [beat('b3', 'c1', 1, true)] as PlotThreadDto['beats'] }),
    ];
    render(
      <I18nProvider>
        <ArcThreads arc={arc} chapters={chapters} threads={threads} onOpen={onOpen} />
      </I18nProvider>,
    );
    expect(screen.getByRole('button', { name: 'In arc' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Due here' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Elsewhere' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Retracted' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'In arc' }));
    expect(onOpen).toHaveBeenCalledWith(threads[0]);
  });
});
