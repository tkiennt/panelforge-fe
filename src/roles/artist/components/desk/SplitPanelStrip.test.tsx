import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PanelDto } from '@/types/pipeline';
import { SplitPanelStrip } from './SplitPanelStrip';
import type { PanelArtworkData } from './PanelFrameOverlay';

const panel = (id: string, n: number): PanelDto =>
  ({ id, pageId: 'p1', panelNumber: n, readingOrder: n, boundingBox: '{}' }) as PanelDto;

const art = (panelId: string, n: number): PanelArtworkData => ({
  id: `art-${panelId}`,
  panelId,
  panelNumber: n,
  imageUrl: `blob:http://localhost/${panelId}`,
  fileName: `panel-${n}.png`,
  uploadedAt: '2026-11-26T00:00:00Z',
  source: 'auto-split',
});

const setup = (canEdit = true, selectedPanelId: string | null = null) => {
  const handlers = {
    onSelectPanel: vi.fn(),
    onPreviewArtwork: vi.fn(),
    onRemoveArtwork: vi.fn(),
  };
  render(
    <SplitPanelStrip
      // Cố ý xáo thứ tự để kiểm tra dải ảnh xếp theo thứ tự đọc.
      panels={[panel('c', 3), panel('a', 1), panel('b', 2)]}
      artworks={{ a: art('a', 1), c: art('c', 3) }}
      canEdit={canEdit}
      selectedPanelId={selectedPanelId}
      {...handlers}
    />,
  );
  return handlers;
};

describe('SplitPanelStrip', () => {
  it('lists every panel in reading order with its own image or an empty slot', () => {
    setup();
    const items = screen.getAllByTestId(/^split-strip-item-/);
    expect(items.map((el) => el.dataset.testid)).toEqual([
      'split-strip-item-1',
      'split-strip-item-2',
      'split-strip-item-3',
    ]);
    expect(screen.getByText('Khung 2/3')).toBeInTheDocument();
    expect(screen.getByAltText('Ảnh khung 1')).toHaveAttribute('src', 'blob:http://localhost/a');
    expect(screen.getByTestId('split-strip-progress')).toHaveAttribute('aria-valuenow', '2');
    expect(screen.queryByTestId('split-strip-select-hint')).not.toBeInTheDocument();
    expect(screen.queryByTestId('split-strip-remove-1')).not.toBeInTheDocument();
  });

  it('filters down to panels that still need art and keeps their reading-order number', () => {
    setup();
    const filter = screen.getByTestId('split-strip-filter-missing');
    expect(filter).toHaveTextContent('Chưa có ảnh (1)');
    fireEvent.click(filter);
    expect(filter).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByTestId(/^split-strip-item-/).map((el) => el.dataset.testid)).toEqual([
      'split-strip-item-2',
    ]);
    fireEvent.click(filter);
    expect(screen.getAllByTestId(/^split-strip-item-/)).toHaveLength(3);
  });

  it('shows an empty selected panel without image actions', () => {
    setup(true, 'b');
    expect(screen.getByTestId('split-strip-detail')).toHaveTextContent(
      'Khung 2 · Chưa có ảnh khung',
    );
    expect(screen.queryByTestId('split-strip-remove-2')).not.toBeInTheDocument();
  });

  it('hides the progress bar once every panel has art and does not repeat the image', () => {
    render(
      <SplitPanelStrip
        panels={[panel('a', 1)]}
        artworks={{ a: art('a', 1) }}
        canEdit
        selectedPanelId='a'
        onSelectPanel={vi.fn()}
        onPreviewArtwork={vi.fn()}
        onRemoveArtwork={vi.fn()}
      />,
    );
    expect(screen.getByText('Khung 1/1')).toBeInTheDocument();
    expect(screen.queryByTestId('split-strip-progress')).not.toBeInTheDocument();
    expect(screen.queryByTestId('split-strip-filter-missing')).not.toBeInTheDocument();
    expect(screen.getAllByAltText('Ảnh khung 1')).toHaveLength(1);
  });

  it('warns when the page has fewer panels than the script', () => {
    const props = {
      panels: [panel('a', 1)],
      artworks: {},
      canEdit: true,
      selectedPanelId: null,
      onSelectPanel: vi.fn(),
      onPreviewArtwork: vi.fn(),
      onRemoveArtwork: vi.fn(),
    };
    const { rerender } = render(<SplitPanelStrip {...props} expectedCount={5} />);
    expect(screen.getByTestId('split-strip-mismatch')).toHaveTextContent(
      'Kịch bản có 5 khung, trang đang có 1',
    );
    rerender(<SplitPanelStrip {...props} expectedCount={1} />);
    expect(screen.queryByTestId('split-strip-mismatch')).not.toBeInTheDocument();
  });

  it('downloads the selected image as its own file', () => {
    setup(true, 'c');
    const link = screen.getByTestId('split-strip-download-3');
    expect(link).toHaveAttribute('href', 'blob:http://localhost/c');
    expect(link).toHaveAttribute('download', 'panel-3.png');
  });

  it('removes or previews the selected image and selects another panel', () => {
    const h = setup(true, 'c');
    fireEvent.click(screen.getByTestId('split-strip-remove-3'));
    expect(h.onRemoveArtwork).toHaveBeenCalledWith('c', 3);
    fireEvent.click(screen.getByTestId('split-strip-view-3'));
    expect(h.onPreviewArtwork).toHaveBeenCalledWith(
      expect.objectContaining({ imageUrl: 'blob:http://localhost/c' }),
    );
    fireEvent.click(screen.getByLabelText('Chọn khung 2'));
    expect(h.onSelectPanel).toHaveBeenCalledWith('b');
  });

  it('shows view only when the page is not editable', () => {
    const h = setup(false, 'a');
    expect(screen.getByTestId('split-strip-view-1')).toBeInTheDocument();
    expect(screen.queryByTestId('split-strip-remove-1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('split-strip-download-1')).not.toBeInTheDocument();
    expect(h.onRemoveArtwork).not.toHaveBeenCalled();
  });
});

describe('SplitPanelStrip khi ảnh cả trang đang dùng', () => {
  it('ô khung lấy từ ảnh cả trang và không cho gỡ ảnh khung cũ', () => {
    const onPreviewArtwork = vi.fn();
    const onDownloadPanelCrop = vi.fn();
    render(
      <SplitPanelStrip
        panels={[panel('a', 1), panel('b', 2)]}
        artworks={{ a: art('a', 1) }}
        pageArtwork={{
          imageUrl: 'blob:http://localhost/page',
          fileName: 'page.png',
          widthPx: 1200,
          heightPx: 1800,
        }}
        canEdit
        selectedPanelId='a'
        onSelectPanel={vi.fn()}
        onPreviewArtwork={onPreviewArtwork}
        onDownloadPanelCrop={onDownloadPanelCrop}
        onRemoveArtwork={vi.fn()}
      />,
    );
    // Xem/tải ở dòng khung chỉ lấy đúng khung đó, không phải cả trang.
    fireEvent.click(screen.getByTestId('split-strip-view-1'));
    expect(onPreviewArtwork).toHaveBeenCalledWith(expect.objectContaining({ cropPanelId: 'a' }));
    fireEvent.click(screen.getByTestId('split-strip-download-1'));
    expect(onDownloadPanelCrop).toHaveBeenCalledWith('a');
    expect(screen.getByText(/2\/2/)).toBeInTheDocument();
    expect(screen.getByTestId('split-strip-page-source')).toBeInTheDocument();
    expect(screen.getByLabelText('Ảnh khung 1').querySelector('image')).toHaveAttribute(
      'href',
      'blob:http://localhost/page',
    );
    expect(screen.queryByTestId('split-strip-remove-1')).not.toBeInTheDocument();
  });
});
