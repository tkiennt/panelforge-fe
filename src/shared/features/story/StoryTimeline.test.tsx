import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nProvider } from '@/lib/i18n';
import type { StoryArcDto, StoryChapterDto } from '@/services/story.service';
import { StoryTimeline } from './StoryTimeline';

const arcs: StoryArcDto[] = [
  {
    id: 'arc-1',
    title: 'Khởi đầu',
    status: 'Active',
    goal: null,
    reopenReason: null,
    rowVersion: 1,
    order: 1,
    chapterIds: ['c1', 'c2'],
  },
];

const chapters: StoryChapterDto[] = [
  {
    id: 'c1',
    chapterNumber: 1,
    title: 'Ngày mưa',
    status: 'Active',
    summary: null,
    scriptStatus: 'Draft',
    inStoryOrder: 2,
    storyTimeLabel: 'Mùa thu',
    arcIds: ['arc-1'],
    rowVersion: 1,
  },
  {
    id: 'c2',
    chapterNumber: 2,
    title: 'Hồi ức',
    status: 'Active',
    summary: null,
    scriptStatus: 'Draft',
    inStoryOrder: 1,
    storyTimeLabel: null,
    arcIds: ['arc-1'],
    rowVersion: 1,
  },
  {
    id: 'c3',
    chapterNumber: 3,
    title: 'Ngoại truyện',
    status: 'Active',
    summary: null,
    scriptStatus: 'Draft',
    inStoryOrder: null,
    storyTimeLabel: null,
    arcIds: [],
    rowVersion: 1,
  },
];

function renderTimeline(arcsList = arcs, chaptersList = chapters) {
  render(
    <I18nProvider>
      <StoryTimeline arcs={arcsList} chapters={chaptersList} />
    </I18nProvider>,
  );
}

describe('StoryTimeline', () => {
  beforeEach(() => {
    localStorage.setItem('panelforge_lang', 'vi');
  });

  it('shows unified comparison table with arc, time, order delta and diff filter', async () => {
    const user = userEvent.setup();
    renderTimeline();

    expect(screen.getByText('2/3 chương đã xếp')).toBeVisible();
    const table = screen.getByRole('table');
    expect(within(table).getByRole('columnheader', { name: 'Thứ tự phát hành' })).toBeVisible();
    expect(within(table).getByRole('columnheader', { name: 'Thứ tự trong truyện' })).toBeVisible();

    expect(within(table).getByRole('columnheader', { name: 'Thứ tự kể' })).toBeVisible();

    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent('Chương 1');
    expect(rows[0]).toHaveTextContent('Khởi đầu');
    expect(rows[0]).toHaveTextContent('Mùa thu');
    expect(rows[0]).toHaveTextContent('Kể trước 1 chương');
    expect(rows[1]).toHaveTextContent('Hồi tưởng, lùi 1 chương');
    expect(rows[2]).toHaveTextContent('Chưa xếp');

    await user.click(screen.getByRole('checkbox'));
    expect(within(table).getAllByRole('row').slice(1)).toHaveLength(2);
  });
});
