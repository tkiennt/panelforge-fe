import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { ReopenStageTaskForm, panelAtBoxCenter } from './ReopenStageTaskForm';
import type { PanelDto } from '@/types/pipeline';

vi.mock('@/lib/i18n', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key}:${JSON.stringify(opts)}` : key,
  }),
}));

// Khung 1 nửa trên, khung 2 nửa dưới.
const PANELS = [
  {
    id: 'pn-1',
    panelNumber: 1,
    readingOrder: 1,
    boundingBox: '{"normalized":{"x":0,"y":0,"w":1,"h":0.5}}',
  },
  {
    id: 'pn-2',
    panelNumber: 2,
    readingOrder: 2,
    boundingBox: '{"normalized":{"x":0,"y":0.5,"w":1,"h":0.5}}',
  },
] as unknown as PanelDto[];

const drawOnCanvas = (from: [number, number], to: [number, number]) => {
  const frame = screen.getByTestId('review-current-image');
  frame.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100 }) as DOMRect;
  fireEvent.mouseDown(frame, { button: 0, clientX: from[0], clientY: from[1] });
  fireEvent.mouseMove(window, { clientX: to[0], clientY: to[1] });
  fireEvent.mouseUp(window);
};

describe('ReopenStageTaskForm – khoanh vùng khi mở lại (TASK-16.13)', () => {
  it('panelAtBoxCenter chọn khung chứa tâm vùng khoanh', () => {
    expect(panelAtBoxCenter({ x: 0.1, y: 0.6, w: 0.2, h: 0.2 }, PANELS)?.id).toBe('pn-2');
    expect(panelAtBoxCenter({ x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, PANELS)?.id).toBe('pn-1');
  });

  it('không hiện vùng vẽ khi chưa có ảnh trang', () => {
    render(<ReopenStageTaskForm panels={PANELS} onCancel={vi.fn()} onConfirm={vi.fn()} />);
    expect(screen.queryByTestId('reopen-stage-task-regions')).not.toBeInTheDocument();
  });

  it('vùng khoanh gắn vào khung chứa tâm và đi kèm khi xác nhận', () => {
    const onConfirm = vi.fn();
    render(
      <ReopenStageTaskForm
        panels={PANELS}
        pageImageUrl='https://cdn.test/page.png'
        onCancel={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    drawOnCanvas([10, 60], [30, 80]);
    expect(screen.getByText(/reopenForm\.regionItem/)).toHaveTextContent('"panel":2');

    fireEvent.change(screen.getByTestId('reopen-stage-task-reason-input'), {
      target: { value: 'Sửa tay nhân vật' },
    });
    fireEvent.click(screen.getByTestId('reopen-stage-task-confirm-btn'));

    expect(onConfirm).toHaveBeenCalledWith(
      'Sửa tay nhân vật',
      ['pn-2'],
      [{ panelId: 'pn-2', box: { x: 0.1, y: 0.6, w: 0.2, h: 0.2 } }],
    );
  });

  it('vùng khoanh ngoài mọi khung bị từ chối kèm thông báo', () => {
    render(
      <ReopenStageTaskForm
        panels={[PANELS[0]]}
        pageImageUrl='https://cdn.test/page.png'
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );
    drawOnCanvas([10, 60], [30, 80]);
    expect(screen.getByRole('alert')).toHaveTextContent('reopenForm.regionOutsidePanel');
    expect(screen.queryByText(/reopenForm\.regionItem/)).not.toBeInTheDocument();
  });
});
