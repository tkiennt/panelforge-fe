import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import { ArtistLayoutToolbar } from './ArtistLayoutToolbar';

const handlers = {
  onUploadSketch: vi.fn(),
  onOpenTemplates: vi.fn(),
  onSplitPanels: vi.fn(),
  onRecutPanels: vi.fn(),
};

const renderToolbar = (props: Partial<ComponentProps<typeof ArtistLayoutToolbar>> = {}) =>
  render(
    <ArtistLayoutToolbar
      {...handlers}
      hasSketch={false}
      hasPanels={false}
      isLayoutSaved={false}
      isDetectingPanels={false}
      isSavingLayout={false}
      {...props}
    />,
  );

describe('ArtistLayoutToolbar', () => {
  it('leaves the first upload to the drop zone in the initial whole-page state', () => {
    renderToolbar();

    expect(screen.queryByTestId('btn-upload-sketch-simple')).not.toBeInTheDocument();
    expect(screen.queryByTestId('btn-split-panels-simple')).not.toBeInTheDocument();
    expect(screen.queryByTestId('canvas-btn-save-layout')).not.toBeInTheDocument();
    expect(screen.getByTestId('upload-mode-panel')).toBeEnabled();
  });

  it('allows panel mode without panels and offers layout selection', () => {
    renderToolbar({ uploadMode: 'panel' });

    expect(screen.getByTestId('btn-open-templates-simple')).toBeInTheDocument();
    expect(screen.queryByTestId('btn-upload-sketch-simple')).not.toBeInTheDocument();
    expect(screen.queryByTestId('btn-split-panels-simple')).not.toBeInTheDocument();
  });

  it('shows split after a page image and says the result is not saved yet', () => {
    const { rerender } = renderToolbar({ hasSketch: true });
    fireEvent.click(screen.getByTestId('btn-split-panels-simple'));
    expect(handlers.onSplitPanels).toHaveBeenCalled();

    rerender(
      <ArtistLayoutToolbar
        {...handlers}
        hasSketch
        hasPanels
        panelCount={4}
        isLayoutSaved={false}
        isDetectingPanels={false}
        isSavingLayout={false}
      />,
    );
    expect(screen.getByTestId('artist-split-status')).toHaveTextContent(
      'Đã tách 4 khung · chưa lưu',
    );
    expect(screen.getByText('Tách lại')).toBeInTheDocument();
  });

  it('hides editing controls in read-only mode', () => {
    renderToolbar({ readOnly: true, hasSketch: true, hasPanels: true });

    expect(screen.queryByText('Chỉ xem')).not.toBeInTheDocument();
    expect(screen.queryByTestId('upload-mode-page')).not.toBeInTheDocument();
    expect(screen.queryByTestId('btn-upload-sketch-simple')).not.toBeInTheDocument();
  });

  it('says the cut is not saved for pending Ink or Color artwork', () => {
    renderToolbar({
      hasSketch: true,
      hasPanels: true,
      isLayoutSaved: true,
      hasPendingArtwork: true,
      panelCount: 3,
      isInkOrColorStage: true,
    });

    expect(screen.getByTestId('artist-split-status')).toHaveTextContent(
      'Đã cắt ảnh 3 khung · chưa lưu',
    );
    expect(screen.queryByText('Tách lại')).not.toBeInTheDocument();
    expect(screen.getByTestId('recut-panels-btn')).toHaveTextContent('Cắt ảnh');
  });

  it('shows Re-cut button only when sketch and panels are present and triggers onRecutPanels', () => {
    const { rerender } = renderToolbar({ hasSketch: true, hasPanels: false });
    expect(screen.queryByTestId('recut-panels-btn')).not.toBeInTheDocument();

    rerender(
      <ArtistLayoutToolbar
        {...handlers}
        hasSketch
        hasPanels
        isLayoutSaved={false}
        isDetectingPanels={false}
        isSavingLayout={false}
      />,
    );
    const recutBtn = screen.getByTestId('recut-panels-btn');
    expect(recutBtn).toHaveTextContent('Cắt ảnh');
    fireEvent.click(recutBtn);
    expect(handlers.onRecutPanels).toHaveBeenCalledTimes(1);
  });

  describe('browser split flag', () => {
    it('hides the browser split buttons and lets the OpenCV button do the first split when off', () => {
      renderToolbar({ hasSketch: true, hasPanels: false, browserSplitEnabled: false });

      expect(screen.queryByTestId('btn-split-panels-simple')).not.toBeInTheDocument();
      const serverBtn = screen.getByTestId('recut-panels-btn');
      expect(serverBtn).toHaveTextContent('Tách khung');
      fireEvent.click(serverBtn);
      expect(handlers.onRecutPanels).toHaveBeenCalled();
    });

    it('hides Re-split after a split result when off', () => {
      renderToolbar({ hasSketch: true, hasPanels: true, browserSplitEnabled: false });

      expect(screen.queryByText('Tách lại')).not.toBeInTheDocument();
      expect(screen.getByTestId('recut-panels-btn')).toHaveTextContent('Cắt ảnh');
    });

    it('does not offer an OpenCV split for Ink or Color pages without panels when off', () => {
      renderToolbar({
        hasSketch: true,
        hasPanels: false,
        isInkOrColorStage: true,
        browserSplitEnabled: false,
      });

      expect(screen.queryByTestId('recut-panels-btn')).not.toBeInTheDocument();
    });

    it('shows the browser split buttons when on', () => {
      const { rerender } = renderToolbar({ hasSketch: true, browserSplitEnabled: true });
      expect(screen.getByTestId('btn-split-panels-simple')).toBeInTheDocument();
      expect(screen.queryByTestId('recut-panels-btn')).not.toBeInTheDocument();

      rerender(
        <ArtistLayoutToolbar
          {...handlers}
          hasSketch
          hasPanels
          isLayoutSaved={false}
          isDetectingPanels={false}
          isSavingLayout={false}
          browserSplitEnabled
        />,
      );
      expect(screen.getByText('Tách lại')).toBeInTheDocument();
    });
  });

  it('keeps OpenCV split available without competing with the header action', () => {
    for (const hasPanels of [false, true]) {
      const onRecutPanels = vi.fn();
      const { unmount } = renderToolbar({
        hasSketch: true,
        hasPanels,
        browserSplitEnabled: false,
        onRecutPanels,
      });
      const split = screen.getByTestId('recut-panels-btn');
      expect(split).toHaveAttribute('data-variant', 'ghost');
      fireEvent.click(split);
      expect(onRecutPanels).toHaveBeenCalledTimes(1);
      unmount();
    }
  });
});
