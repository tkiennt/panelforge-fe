// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { PanelDto } from '@/types/pipeline';
import { ArtistCanvasViewport } from './ArtistCanvasViewport';
import { PanelFrameOverlay, type PanelArtworkData } from './PanelFrameOverlay';

afterEach(() => {
  cleanup();
});

const panels: PanelDto[] = [
  {
    id: 'pan-1',
    pageId: 'pg-1',
    panelNumber: 1,
    readingOrder: 1,
    boundingBox: '{"x":0,"y":0,"w":1,"h":0.5}',
    createdAt: '',
  },
  {
    id: 'pan-2',
    pageId: 'pg-1',
    panelNumber: 2,
    readingOrder: 2,
    boundingBox: '{"x":0,"y":0.5,"w":1,"h":0.5}',
    createdAt: '',
  },
];

const artworks: Record<string, PanelArtworkData> = {
  'pan-1': {
    id: 'art-1',
    panelId: 'pan-1',
    panelNumber: 1,
    imageUrl: 'blob:panel-1',
    fileName: 'panel-1.png',
    uploadedAt: '2026-12-04T00:00:00Z',
  },
  'pan-2': {
    id: 'art-2',
    panelId: 'pan-2',
    panelNumber: 2,
    imageUrl: 'blob:panel-2',
    fileName: 'panel-2.png',
    uploadedAt: '2026-12-04T00:00:00Z',
  },
};

describe('ArtistCanvasViewport + PanelFrameOverlay — Page mode composed view (TASK-430)', () => {
  const baseProps = {
    pageKey: 'pg-1',
    zoomScale: 1,
    sketch: null,
    isLayoutSaved: true,
    isDetectingPanels: false,
    isSavingLayout: false,
    uploadMode: 'page' as const,
    onCanvasClick: vi.fn(),
    onUploadSketch: vi.fn(),
    onSplitPanels: vi.fn(),
    onOpenTemplates: vi.fn(),
  };

  it('1) trang có khung + ảnh: tab Cả trang hiển thị trang ghép từ ảnh các khung ở chế độ chỉ xem, ẩn ô tải lớn', () => {
    const onSelectPanel = vi.fn();
    render(
      <ArtistCanvasViewport {...baseProps} hasPanels={true} hasPanelArtworks={true}>
        <PanelFrameOverlay
          panels={panels}
          pageWidth={1200}
          pageHeight={1800}
          artworks={artworks}
          isLayoutSaved={true}
          mode='page'
          showArtworksInPageMode={true}
          canUploadArtwork={false}
          canSelectPanel={false}
          onSelectPanel={onSelectPanel}
        />
      </ArtistCanvasViewport>,
    );

    // Ẩn ô tải ảnh lớn trên canvas
    expect(screen.queryByTestId('canvas-drop-page-upload-btn')).not.toBeInTheDocument();

    // Hiển thị ảnh ghép của cả 2 khung
    const img1 = screen.getByTestId('composed-panel-image-1') as HTMLImageElement;
    const img2 = screen.getByTestId('composed-panel-image-2') as HTMLImageElement;
    expect(img1).toHaveAttribute('src', 'blob:panel-1');
    expect(img2).toHaveAttribute('src', 'blob:panel-2');

    // Chế độ chỉ xem: bấm khung không chọn, không có nút tải/xoá ảnh khung
    fireEvent.click(screen.getByTestId('canvas-panel-frame-1'));
    expect(onSelectPanel).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /Xoá|Remove/i })).not.toBeInTheDocument();
  });

  it('2) trang chưa có khung: tab Cả trang hiển thị ô tải ảnh lớn và nút chính Tải ảnh trang', () => {
    render(<ArtistCanvasViewport {...baseProps} hasPanels={false} hasPanelArtworks={false} />);

    expect(screen.getByTestId('canvas-drop-page-upload-btn')).toBeInTheDocument();
    expect(screen.getByTestId('canvas-drop-page-upload-btn')).toHaveTextContent('Tải ảnh trang');
    fireEvent.click(screen.getByTestId('canvas-drop-open-templates'));
    expect(baseProps.onOpenTemplates).toHaveBeenCalled();
  });

  it('tách khung lỗi: báo lỗi ngay trên trang, cho thử lại hoặc chọn bố cục mẫu', () => {
    render(
      <ArtistCanvasViewport
        {...baseProps}
        hasPanels={false}
        hasPanelArtworks={false}
        splitFailed
      />,
    );
    const alert = screen.getByTestId('canvas-split-failed');
    expect(alert).toHaveTextContent('Không tách được khung');
    fireEvent.click(within(alert).getByText('Thử lại'));
    expect(baseProps.onSplitPanels).toHaveBeenCalled();
  });

  it('3) trang đã có khung + ảnh: toolbar hiện nút phụ cắt lại khung và bật ConfirmDialog cảnh báo trước khi chọn file', () => {
    render(<ArtistCanvasViewport {...baseProps} hasPanels={true} hasPanelArtworks={true} />);

    const resplitBtn = screen.getByTestId('btn-upload-sketch-simple');
    expect(resplitBtn).toHaveTextContent('Tải ảnh nguyên trang (cắt lại khung)');

    // Bấm nút -> hiện ConfirmDialog cảnh báo sẽ thay ảnh các khung
    fireEvent.click(resplitBtn);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Tải ảnh nguyên trang và cắt lại khung?');
    expect(dialog).toHaveTextContent('thay thế ảnh hiện có của các khung');

    // Bấm Huỷ -> đóng dialog
    fireEvent.click(screen.getByTestId('confirm-cancel-btn'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('4) trang có khung + ảnh cả trang: hiện ảnh cả trang kèm viền khung, chọn được khung và bấm ra ngoài để bỏ chọn', () => {
    const onSelectPanel = vi.fn();
    const onCanvasClick = vi.fn();
    render(
      <ArtistCanvasViewport
        {...baseProps}
        pageWidth={2400}
        pageHeight={1600}
        sketch={{ imageUrl: 'blob:full-page', fileName: 'full-page.png', isVisible: true }}
        hasPanels={true}
        hasPanelArtworks={true}
        onCanvasClick={onCanvasClick}
      >
        <PanelFrameOverlay
          panels={panels}
          pageWidth={2400}
          pageHeight={1600}
          artworks={artworks}
          isLayoutSaved={true}
          mode='page'
          showArtworksInPageMode={false}
          canUploadArtwork={false}
          canSelectPanel={true}
          selectedPanelId={null}
          onSelectPanel={onSelectPanel}
        />
      </ArtistCanvasViewport>,
    );

    const fullImg = screen.getByAltText('full-page.png') as HTMLImageElement;
    expect(fullImg).toHaveAttribute('src', 'blob:full-page');
    expect(fullImg).toHaveAttribute('width', '2400');
    expect(fullImg).toHaveAttribute('height', '1600');
    expect(fullImg.className).toContain('object-contain');
    expect(screen.queryByTestId('composed-panel-image-1')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('canvas-panel-frame-1'));
    expect(onSelectPanel).toHaveBeenCalledWith('pan-1');
    expect(onCanvasClick).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('artist-canvas-fit-area'));
    expect(onCanvasClick).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['1600x2400', 1600, 2400, '1600 / 2400', '1.5'],
    ['2400x1600', 2400, 1600, '2400 / 1600', '0.666666'],
    ['800x4000 (webtoon)', 800, 4000, '800 / 4000', '5'],
    ['thiếu kích thước', undefined, undefined, '1 / 1.414', '1.414'],
    ['kích thước <= 0', 0, -200, '1 / 1.414', '1.414'],
  ])(
    '5) khung xem dùng tỉ lệ thật của trang (%s)',
    (_label, width, height, expectedAspect, expectedFactor) => {
      render(
        <ArtistCanvasViewport
          {...baseProps}
          pageWidth={width}
          pageHeight={height}
          hasPanels={false}
          hasPanelArtworks={false}
        />,
      );

      const frame = screen.getByTestId('artist-canvas-frame');
      expect(frame).toHaveAttribute('data-aspect-ratio', expectedAspect);
      expect(frame.style.aspectRatio).toBe(expectedAspect);
      expect(frame).toHaveAttribute(
        'data-height-css',
        `min(calc(100cqh - 1rem), calc((100cqw - 1rem) * ${expectedFactor}))`,
      );
    },
  );
});
