import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ChapterFrame } from './ChapterFrame';

vi.mock('./ChapterHistoryDrawer', () => ({
  ChapterHistoryDrawer: ({ isOpen, chapterId }: { isOpen: boolean; chapterId: string }) =>
    isOpen ? <div data-testid='history-drawer'>{chapterId}</div> : null,
}));

const chapter = {
  id: 'c3',
  chapterNumber: 3,
  title: 'Biến cố',
  status: 'InProduction',
  pagesCount: 18,
  targetReleaseDate: '2026-12-20',
} as const;

const tabs = [
  { id: 'mine', label: 'Việc của tôi' },
  { id: 'pipe', label: 'Tiến độ' },
];

describe('ChapterFrame (vỏ khung chương)', () => {
  it('renders selector, chapter header, tabs in the header and the active tab content', () => {
    const onTabChange = vi.fn();
    render(
      <ChapterFrame
        seriesId='s1'
        chapter={chapter as never}
        selector={<div data-testid='selector' />}
        tabs={tabs}
        activeTab='mine'
        onTabChange={onTabChange}
        stepper={<div data-testid='stepper' />}
      >
        <p>Nội dung tab</p>
      </ChapterFrame>,
    );
    expect(screen.getByTestId('selector')).toBeInTheDocument();
    expect(screen.getByTestId('chapter-frame-title')).toHaveTextContent('Chương 3 · Biến cố');
    expect(screen.getByText(/18 trang · Hạn 20\/12\/2026/)).toBeInTheDocument();
    expect(screen.getByTestId('stepper')).toBeInTheDocument();
    expect(screen.getByText('Nội dung tab')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Tiến độ' }));
    expect(onTabChange).toHaveBeenCalledWith('pipe');
  });

  it('opens the shared history drawer, or a role-specific one, and can hide history', () => {
    const { rerender } = render(
      <ChapterFrame
        seriesId='s1'
        chapter={chapter as never}
        tabs={tabs}
        activeTab='mine'
        onTabChange={vi.fn()}
      >
        <p />
      </ChapterFrame>,
    );
    fireEvent.click(screen.getByTestId('chapter-frame-history'));
    expect(screen.getByTestId('history-drawer')).toHaveTextContent('c3');

    rerender(
      <ChapterFrame
        seriesId='s1'
        chapter={chapter as never}
        tabs={tabs}
        activeTab='mine'
        onTabChange={vi.fn()}
        historyOpen
        renderHistory={({ isOpen }) => (isOpen ? <div data-testid='producer-history' /> : null)}
      >
        <p />
      </ChapterFrame>,
    );
    expect(screen.getByTestId('producer-history')).toBeInTheDocument();

    rerender(
      <ChapterFrame
        seriesId='s1'
        chapter={chapter as never}
        tabs={tabs}
        activeTab='mine'
        onTabChange={vi.fn()}
        renderHistory={false}
      >
        <p />
      </ChapterFrame>,
    );
    expect(screen.queryByTestId('chapter-frame-history')).not.toBeInTheDocument();
  });
});
