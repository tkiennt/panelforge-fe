import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ArtistBottomPageStrip } from './ArtistBottomPageStrip';
import type { PageDto } from '@/services/page.service';

describe('ArtistBottomPageStrip', () => {
  const dummyPages: PageDto[] = [
    {
      id: 'p1',
      chapterId: 'c1',
      pageNumber: 1,
      layoutFormat: 'MANGA',
      widthPx: 800,
      heightPx: 1200,
      dpi: 300,
      elementsCount: 3,
    },
    {
      id: 'p2',
      chapterId: 'c1',
      pageNumber: 2,
      layoutFormat: 'MANGA',
      widthPx: 800,
      heightPx: 1200,
      dpi: 300,
      elementsCount: 4,
    },
  ];

  it('renders page filmstrip and shows panel mismatch badge when actual != expected', () => {
    render(
      <ArtistBottomPageStrip
        pages={dummyPages}
        selectedPageId='p1'
        onSelectPage={vi.fn()}
        onAddPage={vi.fn()}
        isFilmstripOpen={true}
        onToggleFilmstrip={vi.fn()}
        zoomScale={1}
        onZoomChange={vi.fn()}
        expectedPanelCounts={{ 1: 4, 2: 4 }}
        panelCountsByPageId={{ p1: 3, p2: 4 }}
      />,
    );

    // Page 1 has 3 actual vs 4 expected -> mismatch badge should be visible
    const mismatchBadge = screen.getByTestId('panel-mismatch-badge-1');
    expect(mismatchBadge).toBeInTheDocument();
    expect(mismatchBadge).toHaveTextContent('3/4');
    expect(mismatchBadge).toHaveAttribute(
      'title',
      'Trang 1: 3 khung trên bàn vẽ, 4 khung theo kịch bản',
    );

    // Page 2 has 4 actual vs 4 expected -> no badge
    expect(screen.queryByTestId('panel-mismatch-badge-2')).not.toBeInTheDocument();
  });

  it('toggles the dialogue layer only when the page has dialogue', () => {
    const onToggleDialogue = vi.fn();
    const base = {
      pages: dummyPages,
      selectedPageId: 'p1',
      onSelectPage: vi.fn(),
      onAddPage: vi.fn(),
      isFilmstripOpen: false,
      onToggleFilmstrip: vi.fn(),
      zoomScale: 1,
      onZoomChange: vi.fn(),
    };
    const { rerender } = render(<ArtistBottomPageStrip {...base} />);
    expect(screen.queryByTestId('artist-dialogue-toggle')).not.toBeInTheDocument();

    rerender(
      <ArtistBottomPageStrip
        {...base}
        dialogueVisible={false}
        onToggleDialogue={onToggleDialogue}
      />,
    );
    const toggle = screen.getByTestId('artist-dialogue-toggle');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(toggle);
    expect(onToggleDialogue).toHaveBeenCalledTimes(1);
  });
});
