import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BalloonPickOverlay } from './BalloonPickOverlay';
import { isSameBox, reviewBalloons } from './reviewBalloons';
import type { ElementSnapshotDto } from '@/services/element.service';

const el = (over: Partial<ElementSnapshotDto>): ElementSnapshotDto => ({
  elementId: 'e',
  elementType: 'SPEECH_BALLOON',
  zIndex: 1,
  x: 120,
  y: 180,
  width: 240,
  height: 90,
  isRemoved: false,
  content: 'Chào',
  ...over,
});

describe('reviewBalloons (trả sửa lớp Chữ theo bóng)', () => {
  it('chỉ lấy bóng chữ còn hiệu lực, đánh số theo thứ tự đọc, đổi px sang 0–1', () => {
    const balloons = reviewBalloons(
      [
        el({ elementId: 'b', readingOrder: 2, panelId: 'p1' }),
        el({ elementId: 'a', readingOrder: 1, elementType: 'NARRATION_BOX' }),
        el({ elementId: 'art', elementType: 'CHARACTER_INSTANCE' }),
        el({ elementId: 'gone', isRemoved: true }),
      ],
      1200,
      1800,
    );
    expect(balloons.map((b) => [b.id, b.number])).toEqual([
      ['a', 1],
      ['b', 2],
    ]);
    expect(balloons[1].panelId).toBe('p1');
    expect(isSameBox(balloons[1].box, { x: 0.1, y: 0.1, w: 0.2, h: 0.05 })).toBe(true);
  });

  it('cắt khung bóng tràn mép trang vào trong 0–1', () => {
    const [b] = reviewBalloons([el({ x: 1100, width: 300 })], 1200, 1800);
    expect(b.box.x + b.box.w).toBeLessThanOrEqual(1);
  });

  it('bấm bóng gọi onPick đúng bóng và đánh dấu bóng đã chọn', () => {
    const balloons = reviewBalloons(
      [el({ elementId: 'a', readingOrder: 1 }), el({ elementId: 'b', readingOrder: 2, x: 600 })],
      1200,
      1800,
    );
    const onPick = vi.fn();
    render(<BalloonPickOverlay balloons={balloons} pickedIds={new Set(['b'])} onPick={onPick} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'false');
    expect(buttons[1]).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(buttons[0]);
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
  });
});
