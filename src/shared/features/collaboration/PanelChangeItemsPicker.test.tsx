import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PanelChangeItemsPicker } from './PanelChangeItemsPicker';
import {
  buildPanelChangeItems,
  getPanelChangeItemsIssue,
  type PanelCommentDraft,
} from './panelChangeItems';

vi.mock('@/services/panel.service', () => ({
  panelService: { getPanelsByPage: vi.fn().mockResolvedValue([]) },
}));

const panels = [
  { id: 'panel-b', pageId: 'p1', panelNumber: 2 },
  { id: 'panel-a', pageId: 'p1', panelNumber: 1 },
] as any;

function Harness({ onValue }: { onValue: (v: PanelCommentDraft[]) => void }) {
  const [value, setValue] = useState<PanelCommentDraft[]>([]);
  return (
    <PanelChangeItemsPicker
      panels={panels}
      value={value}
      onChange={(next) => {
        setValue(next);
        onValue(next);
      }}
    />
  );
}

describe('panelChangeItems (Q35 / BR-39)', () => {
  it('chặn khi chưa chọn khung hoặc còn khung chưa có nhận xét', () => {
    expect(getPanelChangeItemsIssue([])).toEqual({ code: 'NO_FRAME' });
    expect(
      getPanelChangeItemsIssue([
        { panelId: 'a', comment: 'ok' },
        { panelId: 'b', comment: '  ' },
      ]),
    ).toEqual({ code: 'MISSING_COMMENT', count: 1 });
    expect(getPanelChangeItemsIssue([{ panelId: 'a', comment: 'ok' }])).toBeNull();
  });

  it('dựng mỗi khung một mục với nhận xét đã cắt khoảng trắng', () => {
    expect(buildPanelChangeItems([{ panelId: 'a', comment: ' Sửa tay ' }], 'Lettering')).toEqual([
      { panelId: 'a', layer: 'Lettering', comment: 'Sửa tay' },
    ]);
  });
});

describe('PanelChangeItemsPicker', () => {
  it('không chọn sẵn khung, hiện lý do chặn và ô nhận xét riêng cho khung được chọn', () => {
    const onValue = vi.fn();
    render(<Harness onValue={onValue} />);

    const boxes = screen.getAllByRole('checkbox');
    expect(boxes.map((b) => (b as HTMLInputElement).checked)).toEqual([false, false]);
    expect(screen.getByText('Chọn ít nhất một khung cần sửa.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Khung 2' }));
    expect(screen.getByText('Nhập nhận xét cho 1 khung còn trống.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Nhận xét khung 2'), {
      target: { value: 'Thoại tràn bóng' },
    });
    expect(screen.queryByTestId('change-items-blocker')).not.toBeInTheDocument();
    expect(onValue).toHaveBeenLastCalledWith([{ panelId: 'panel-b', comment: 'Thoại tràn bóng' }]);
  });

  it('báo không có khung khi trang trống', () => {
    render(<PanelChangeItemsPicker panels={[]} value={[]} onChange={vi.fn()} />);
    expect(screen.getByText('Ô này không có khung nào để gắn yêu cầu sửa.')).toBeInTheDocument();
  });
});
