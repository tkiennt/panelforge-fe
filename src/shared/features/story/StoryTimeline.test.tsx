import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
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

  it('orders chapters by release and in-story order with unordered section and arc badges', () => {
    renderTimeline();

    const releaseCard = screen.getByRole('region', { name: 'Thứ tự phát hành' });
    const releaseItems = within(releaseCard).getAllByRole('listitem');
    expect(releaseItems.map((item) => item.textContent)).toEqual([
      expect.stringContaining('Chương 1'),
      expect.stringContaining('Chương 2'),
      expect.stringContaining('Chương 3'),
    ]);
    expect(within(releaseItems[0]).getByText('Khởi đầu')).toBeVisible();
    expect(within(releaseItems[2]).queryByText('Khởi đầu')).toBeNull();

    const inStoryCard = screen.getByRole('region', { name: 'Thứ tự trong truyện' });
    const inStoryItems = within(inStoryCard).getAllByRole('listitem');
    expect(inStoryItems.map((item) => item.textContent)).toEqual([
      expect.stringContaining('Chương 2'),
      expect.stringContaining('Chương 1'),
      expect.stringContaining('Chương 3'),
    ]);

    const unorderedLabel = within(inStoryCard).getByText('Chưa xếp');
    expect(unorderedLabel).toBeVisible();
    expect(
      inStoryItems[1].compareDocumentPosition(unorderedLabel) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      unorderedLabel.compareDocumentPosition(inStoryItems[2]) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});
