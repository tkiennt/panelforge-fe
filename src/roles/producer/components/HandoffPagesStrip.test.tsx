import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { HandoffPagesStrip } from './HandoffPagesStrip';

const loadChapter = vi.fn();
vi.mock('@/shared/features/series-reader/useChapterPagesLoader', () => ({
  useChapterPagesLoader: () => ({
    loadChapter,
    chapterDataMap: {
      'chap-1': {
        status: 'loaded',
        taskGrid: null,
        pages: [
          {
            page: { id: 'p1', pageNumber: 1, widthPx: 1200, heightPx: 1800 },
            imageUrl: 'https://img/p1.png',
            assetReferenceId: 'a1',
            artworkStageId: 's1',
            currentStageName: 'Ink',
            progressStageName: null,
          },
          {
            page: { id: 'p2', pageNumber: 2, widthPx: 1200, heightPx: 1800 },
            imageUrl: null,
            assetReferenceId: null,
            artworkStageId: null,
            currentStageName: null,
            progressStageName: null,
          },
        ],
      },
    },
  }),
}));

describe('HandoffPagesStrip', () => {
  it('lists every page with its thumbnail and flags pages without artwork', () => {
    const onOpenPage = vi.fn();
    render(<HandoffPagesStrip chapterId='chap-1' onOpenPage={onOpenPage} />);

    expect(loadChapter).toHaveBeenCalledWith('chap-1');
    expect(screen.getByText(/Trang của chương \(2\)/)).toBeInTheDocument();
    expect(screen.getByText(/1 trang chưa có bản vẽ/)).toBeInTheDocument();
    expect(document.querySelectorAll('img')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Đọc thử trang 2' }));
    expect(onOpenPage).toHaveBeenCalledWith('p2');
  });
});
