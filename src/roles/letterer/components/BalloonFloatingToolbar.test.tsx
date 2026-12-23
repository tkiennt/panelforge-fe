import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { BalloonFloatingToolbar } from './BalloonFloatingToolbar';
import type { ElementSnapshotDto } from '@/services/element.service';

const renderToolbar = (over: Partial<ElementSnapshotDto> = {}) => {
  const props = { onChangeStyle: vi.fn(), onFitBalloon: vi.fn(), onDelete: vi.fn() };
  const element = {
    elementId: 'el-1',
    elementType: 'SPEECH_BALLOON',
    x: 100,
    y: 600,
    width: 200,
    height: 120,
    content: 'Xin chào',
    style: {},
    ...over,
  } as ElementSnapshotDto;
  render(
    <BalloonFloatingToolbar
      element={element}
      originalLang='vi'
      pageWidth={1200}
      pageHeight={1800}
      displayWidth={480}
      {...props}
    />,
  );
  return props;
};

describe('BalloonFloatingToolbar', () => {
  it('đổi loại bóng gọi onChangeStyle({ balloonShape })', () => {
    const { onChangeStyle } = renderToolbar();
    fireEvent.change(screen.getByTestId('lettering-property-shape'), { target: { value: 'box' } });
    expect(onChangeStyle).toHaveBeenCalledWith({ balloonShape: 'box' });
  });

  it('nút nới bóng và xoá gọi đúng thao tác', () => {
    const { onFitBalloon, onDelete } = renderToolbar();
    fireEvent.click(screen.getByTestId('lettering-fit-balloon'));
    fireEvent.click(screen.getByTestId('lettering-property-delete'));
    expect(onFitBalloon).toHaveBeenCalledOnce();
    expect(onDelete).toHaveBeenCalledOnce();
  });

  it('nằm trên bóng khi đủ chỗ', () => {
    renderToolbar({ y: 600 });
    expect(screen.getByTestId('letterer-floating-toolbar')).toHaveAttribute('data-side', 'top');
  });

  it('lật xuống dưới khi bóng sát mép trên', () => {
    renderToolbar({ y: 10 });
    expect(screen.getByTestId('letterer-floating-toolbar')).toHaveAttribute('data-side', 'bottom');
  });
});
