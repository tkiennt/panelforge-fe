import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { LettererChangeRequestList, type LettererCrItem } from './LettererChangeRequestList';

describe('LettererChangeRequestList (L05/L11)', () => {
  it('phản đối bắt buộc lý do: báo lỗi tại ô nếu để trống và không gọi onObject', async () => {
    const onObject = vi.fn().mockResolvedValue(undefined);
    const onOpenPage = vi.fn();

    const v2Item: LettererCrItem = {
      key: 'cr-1',
      changeRequestId: 'cr-actual-1',
      kind: 'v2',
      pageNumber: 2,
      panelNumber: 1,
      description: 'Chữ nhỏ quá khó đọc',
      state: 'open',
      isMine: true,
    };

    render(
      <LettererChangeRequestList items={[v2Item]} onOpenPage={onOpenPage} onObject={onObject} />,
    );

    // Mở phần phản đối
    const toggle = screen.getByText('Phản đối yêu cầu này…');
    fireEvent.click(toggle);

    const submitBtn = screen.getByRole('button', { name: /Gửi phản đối cho Editor/i });
    expect(submitBtn).toBeInTheDocument();

    // Bấm gửi khi lý do đang trống
    fireEvent.click(submitBtn);

    expect(screen.getByText('Cần nhập lý do phản đối.')).toBeInTheDocument();
    expect(onObject).not.toHaveBeenCalled();

    // Nhập lý do và gửi lại
    const textarea = screen.getByLabelText(/Lý do \(bắt buộc\)/i);
    fireEvent.change(textarea, { target: { value: 'Bóng thoại nhỏ nên chữ phải vừa kích thước' } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(onObject).toHaveBeenCalledWith(
        'cr-actual-1',
        'Bóng thoại nhỏ nên chữ phải vừa kích thước',
      );
    });
  });

  it('yêu cầu sửa V2 gọi onObject và onResubmit khi bấm nút xử lý', async () => {
    const onObject = vi.fn().mockResolvedValue(undefined);
    const onResubmit = vi.fn();
    const onOpenPage = vi.fn();

    const v2Item: LettererCrItem = {
      key: 'cr-v2',
      changeRequestId: 'cr-v2-id',
      kind: 'v2',
      pageNumber: 3,
      description: 'Cần sửa vị trí bóng thoại',
      state: 'open',
      isMine: true,
    };

    render(
      <LettererChangeRequestList
        items={[v2Item]}
        onOpenPage={onOpenPage}
        onObject={onObject}
        onResubmit={onResubmit}
      />,
    );

    const resubmitBtn = screen.getByRole('button', { name: /Đã sửa, nộp lại/i });
    fireEvent.click(resubmitBtn);

    expect(onResubmit).toHaveBeenCalledWith(v2Item);
  });

  it('yêu cầu sửa V3 ẩn nút phản đối vì chưa có backend phản đối cho ô lưới', () => {
    const onObject = vi.fn();
    const onOpenPage = vi.fn();

    const v3Item: LettererCrItem = {
      key: 'cr-v3',
      // V3 không có changeRequestId
      kind: 'v3',
      pageNumber: 4,
      description: 'Nhận xét trả bài của Editor từ StageTask',
      state: 'open',
      isMine: true,
    };

    render(
      <LettererChangeRequestList items={[v3Item]} onOpenPage={onOpenPage} onObject={onObject} />,
    );

    // Có nút "Đã sửa, nộp lại"
    expect(screen.getByRole('button', { name: /Đã sửa, nộp lại/i })).toBeInTheDocument();

    // Ẩn khối toggle phản đối
    expect(screen.queryByText('Phản đối yêu cầu này…')).not.toBeInTheDocument();
  });
});
