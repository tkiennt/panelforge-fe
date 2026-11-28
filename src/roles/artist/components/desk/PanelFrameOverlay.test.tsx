import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PanelDto } from '@/types/pipeline';
import { PanelFrameOverlay } from './PanelFrameOverlay';

const panel = (id: string, n: number, balloonCheckRequired = false): PanelDto =>
  ({
    id,
    pageId: 'p1',
    panelNumber: n,
    readingOrder: n,
    boundingBox: JSON.stringify({ x: 0, y: (n - 1) * 600, width: 1200, height: 600 }),
    balloonCheckRequired,
  }) as PanelDto;

describe('PanelFrameOverlay – ART-06 Check Balloon Fit', () => {
  it('marks only panels whose artwork changed under balloons', () => {
    render(
      <PanelFrameOverlay
        panels={[panel('a', 1, true), panel('b', 2)]}
        pageWidth={1200}
        pageHeight={1800}
        artworks={{}}
        isLayoutSaved
        onUploadArtwork={vi.fn()}
        onRemoveArtwork={vi.fn()}
        onPreviewArtwork={vi.fn()}
      />,
    );

    expect(screen.getByTestId('canvas-panel-frame-1')).toHaveAttribute(
      'data-balloon-check',
      'true',
    );
    expect(screen.getByTestId('canvas-panel-balloon-check-1')).toBeInTheDocument();
    expect(screen.getByTestId('canvas-panel-frame-2')).not.toHaveAttribute('data-balloon-check');
    expect(screen.queryByTestId('canvas-panel-balloon-check-2')).not.toBeInTheDocument();
  });

  it('Q27/REV-09: tô nổi đúng các panel trong flaggedPanelIds và giữ nguyên khi danh sách rỗng', () => {
    const { rerender } = render(
      <PanelFrameOverlay
        panels={[panel('p-1', 1), panel('p-2', 2), panel('p-3', 3)]}
        pageWidth={1200}
        pageHeight={1800}
        artworks={{}}
        isLayoutSaved
        flaggedPanelIds={new Set(['p-2'])}
        onUploadArtwork={vi.fn()}
        onRemoveArtwork={vi.fn()}
        onPreviewArtwork={vi.fn()}
      />,
    );

    expect(screen.getByTestId('canvas-panel-frame-2')).toHaveAttribute(
      'data-panel-flagged',
      'true',
    );
    expect(screen.getByTestId('canvas-panel-flagged-badge-2')).toBeInTheDocument();
    expect(screen.getByTestId('canvas-panel-frame-1')).not.toHaveAttribute('data-panel-flagged');
    expect(screen.queryByTestId('canvas-panel-flagged-badge-1')).not.toBeInTheDocument();

    rerender(
      <PanelFrameOverlay
        panels={[panel('p-1', 1), panel('p-2', 2)]}
        pageWidth={1200}
        pageHeight={1800}
        artworks={{}}
        isLayoutSaved
        flaggedPanelIds={new Set()}
        onUploadArtwork={vi.fn()}
        onRemoveArtwork={vi.fn()}
        onPreviewArtwork={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('canvas-panel-flagged-badge-2')).not.toBeInTheDocument();
  });
});
