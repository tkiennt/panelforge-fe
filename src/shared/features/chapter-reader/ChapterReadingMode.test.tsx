import React, { useState } from 'react';
import { flushSync } from 'react-dom';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useEscapeKey } from '@/shared/ui';
import { ChapterReadingMode } from './ChapterReadingMode';
import { isVerticalScroll, pageStepForKey, toReadingDirection } from './readingDirection';

vi.mock('@/services/pipeline.service', () => ({
  pipelineService: { getSeriesPipeline: vi.fn().mockResolvedValue({ stages: [] }) },
}));
vi.mock('@/services/panel.service', () => ({
  panelService: { getPanelsByPage: vi.fn().mockResolvedValue([]) },
}));
vi.mock('@/services/element.service', () => ({
  elementService: { getPageSnapshot: vi.fn().mockResolvedValue({ elements: [] }) },
}));
vi.mock('@/shared/utils/stageArtworks', () => ({
  loadPreviousStageArtworks: vi.fn().mockResolvedValue([]),
}));

const pages = [3, 1, 2].map((n) => ({ id: `p${n}`, pageNumber: n }) as any);

describe('reading direction helpers', () => {
  it('maps backend enum names to a production direction', () => {
    expect(toReadingDirection('LeftToRight')).toBe('LeftToRight');
    expect(toReadingDirection('RightToLeft')).toBe('RightToLeft');
    expect(toReadingDirection(undefined)).toBe('RightToLeft');
  });

  it('vertical scroll comes from readerLayout only', () => {
    expect(isVerticalScroll('VerticalScroll')).toBe(true);
    expect(isVerticalScroll('Paged')).toBe(false);
    expect(isVerticalScroll(undefined)).toBe(false);
  });

  it('right-to-left: left arrow goes forward', () => {
    expect(pageStepForKey('ArrowLeft', 'RightToLeft')).toBe(1);
    expect(pageStepForKey('ArrowRight', 'RightToLeft')).toBe(-1);
    expect(pageStepForKey('ArrowRight', 'LeftToRight')).toBe(1);
  });
});

describe('ChapterReadingMode', () => {
  beforeEach(() => vi.clearAllMocks());

  it('vertical-scroll series scrolls every page in page-number order', async () => {
    render(
      <ChapterReadingMode
        chapterId='c1'
        seriesId='s1'
        readingDirection='LeftToRight'
        readerLayout='VerticalScroll'
        pages={pages}
        onClose={vi.fn()}
        onReviewPage={vi.fn()}
      />,
    );
    const ids = [
      ...screen.getByTestId('reading-vertical').querySelectorAll('[data-testid^="reading-page-"]'),
    ].map((el) => el.getAttribute('data-testid'));
    expect(ids).toEqual(['reading-page-1', 'reading-page-2', 'reading-page-3']);
    // Trang chưa có tranh/chữ hiện ô trống thay vì bị bỏ qua
    await waitFor(() =>
      expect(screen.getAllByText(/chưa có bản vẽ|has no artwork/i)).toHaveLength(3),
    );
  });

  it('right-to-left: the left button turns to the next page; clicking a page returns to review', async () => {
    const onReviewPage = vi.fn();
    render(
      <ChapterReadingMode
        chapterId='c1'
        seriesId='s1'
        readingDirection='RightToLeft'
        pages={pages}
        onClose={vi.fn()}
        onReviewPage={onReviewPage}
      />,
    );
    expect(screen.getByTestId('reading-page-1')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('reading-left'));
    expect(await screen.findByTestId('reading-page-2')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(await screen.findByTestId('reading-page-1')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('reading-page-1'));
    expect(onReviewPage).toHaveBeenCalledWith('p1');
  });

  it('TASK-456.26 LỖI 3: nhấn Esc khi có lớp phủ useEscapeKey phía trên chỉ đóng lớp trên cùng', () => {
    const onClose = vi.fn();

    const TopOverlay: React.FC<{ onClose: () => void }> = ({ onClose: closeTop }) => {
      useEscapeKey(true, closeTop);
      return <div role='dialog' data-testid='reading-top-overlay' />;
    };

    const Wrapper: React.FC = () => {
      const [topOpen, setTopOpen] = useState(false);
      return (
        <>
          <ChapterReadingMode
            chapterId='c1'
            seriesId='s1'
            readingDirection='RightToLeft'
            pages={pages}
            onClose={onClose}
            onReviewPage={vi.fn()}
          />
          <button type='button' onClick={() => setTopOpen(true)}>
            Mở lớp trên
          </button>
          {topOpen && <TopOverlay onClose={() => flushSync(() => setTopOpen(false))} />}
        </>
      );
    };

    render(<Wrapper />);
    fireEvent.click(screen.getByRole('button', { name: 'Mở lớp trên' }));
    expect(screen.getByTestId('reading-top-overlay')).toBeInTheDocument();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    expect(screen.queryByTestId('reading-top-overlay')).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
