import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CanvasChangedConfirmModal } from './CanvasChangedConfirmModal';

describe('CanvasChangedConfirmModal', () => {
  it('single mode lists changed page numbers and triggers Duyệt bản hiện tại / Trả về', () => {
    const onAccept = vi.fn();
    const onReturn = vi.fn();
    const onClose = vi.fn();

    render(
      <CanvasChangedConfirmModal
        isOpen
        mode='single'
        changedPages={[
          { pageId: 'p-2', pageNumber: 2, submittedVersion: 1, currentVersion: 3 },
          { pageId: 'p-1', pageNumber: 1, submittedVersion: 2, currentVersion: 4 },
        ]}
        onClose={onClose}
        onAcceptCurrentCanvas={onAccept}
        onReturnForChanges={onReturn}
      />,
    );

    const list = screen.getByTestId('canvas-changed-pages-list');
    expect(list).toHaveTextContent('Trang 1');
    expect(list).toHaveTextContent('Trang 2');
    expect(list).toHaveTextContent('v2 → v4');

    fireEvent.click(screen.getByTestId('canvas-changed-accept-btn'));
    expect(onAccept).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('canvas-changed-return-btn'));
    expect(onReturn).toHaveBeenCalledTimes(1);
  });

  it('batch mode lists changed page numbers and tells user to approve one by one', () => {
    const onClose = vi.fn();

    render(
      <CanvasChangedConfirmModal
        isOpen
        mode='batch'
        changedPages={[{ pageId: 'p-5', pageNumber: 5, submittedVersion: 1, currentVersion: 2 }]}
        onClose={onClose}
      />,
    );

    expect(screen.getByTestId('canvas-changed-pages-list')).toHaveTextContent('Trang 5');
    expect(screen.queryByTestId('canvas-changed-accept-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('canvas-changed-return-btn')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('canvas-changed-close-btn'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
