import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SfxShapeControls } from './SfxShapeControls';

const base = { fontFamily: 'Bangers', fontSize: 40 };

describe('SfxShapeControls (plan 14 §3.1)', () => {
  it('chọn dáng chữ thì gửi kèm độ cong mặc định, chọn thẳng thì xoá cả hai', () => {
    const onChangeStyle = vi.fn();
    render(<SfxShapeControls style={base} onChangeStyle={onChangeStyle} />);
    fireEvent.change(screen.getByTestId('lettering-sfx-warp'), { target: { value: 'arc' } });
    expect(onChangeStyle).toHaveBeenLastCalledWith({ warp: 'arc', warpAmount: 0.5 });
    fireEvent.change(screen.getByTestId('lettering-sfx-warp'), { target: { value: 'none' } });
    expect(onChangeStyle).toHaveBeenLastCalledWith({ warp: null, warpAmount: null });
  });

  it('thanh trượt chỉ lưu khi thả tay', () => {
    const onChangeStyle = vi.fn();
    render(<SfxShapeControls style={base} onChangeStyle={onChangeStyle} />);
    const skew = screen.getByTestId('lettering-sfx-skew');
    fireEvent.change(skew, { target: { value: '12' } });
    expect(onChangeStyle).not.toHaveBeenCalled();
    fireEvent.pointerUp(skew);
    expect(onChangeStyle).toHaveBeenCalledWith({ skew: 12 });
  });

  it('không cho làm rỗng ruột khi chữ chưa có viền', () => {
    const { rerender } = render(<SfxShapeControls style={base} onChangeStyle={vi.fn()} />);
    expect(screen.getByTestId('lettering-sfx-hollow')).toBeDisabled();
    rerender(
      <SfxShapeControls
        style={{ ...base, strokeWidth: 3, strokeColor: '#FFFFFF' }}
        onChangeStyle={vi.fn()}
      />,
    );
    expect(screen.getByTestId('lettering-sfx-hollow')).toBeEnabled();
  });

  it('luôn hiện thanh Độ cong và tự bật dáng arc nếu đang để thẳng', () => {
    const onChangeStyle = vi.fn();
    render(<SfxShapeControls style={base} onChangeStyle={onChangeStyle} />);
    const bend = screen.getByTestId('lettering-sfx-warpAmount');
    expect(bend).toBeInTheDocument();
    fireEvent.change(bend, { target: { value: '0.6' } });
    fireEvent.pointerUp(bend);
    expect(onChangeStyle).toHaveBeenCalledWith({ warp: 'arc', warpAmount: 0.6 });
  });
});
