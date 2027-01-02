import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BalloonTextEditor } from './BalloonTextEditor';
import type { ElementSnapshotDto } from '@/services/element.service';

const makeElement = (over: Partial<ElementSnapshotDto> = {}): ElementSnapshotDto =>
  ({
    elementId: 'el-1',
    elementType: 'SPEECH_BALLOON',
    x: 0,
    y: 0,
    width: 200,
    height: 120,
    zIndex: 1,
    readingOrder: 1,
    content: 'Thoại ban đầu',
    version: 1,
    isRemoved: false,
    ...over,
  }) as ElementSnapshotDto;

describe('BalloonTextEditor (preserves draft on server updates)', () => {
  it('cập nhật ô chữ khi người dùng chưa gõ gì và nội dung server thay đổi', () => {
    const { rerender } = render(
      <BalloonTextEditor
        element={makeElement({ content: 'Chữ cũ', version: 1 })}
        isOriginal
        langLabel='VI'
        onCommit={vi.fn()}
      />,
    );

    const input = screen.getByTestId('lettering-text-input');
    expect(input).toHaveValue('Chữ cũ');

    rerender(
      <BalloonTextEditor
        element={makeElement({ content: 'Chữ mới từ server', version: 2 })}
        isOriginal
        langLabel='VI'
        onCommit={vi.fn()}
      />,
    );

    expect(input).toHaveValue('Chữ mới từ server');
  });

  it('giữ nguyên chữ đang gõ dở (kể cả xoá thành chuỗi rỗng) khi version và nội dung server đổi', () => {
    const { rerender } = render(
      <BalloonTextEditor
        element={makeElement({ content: 'Thoại gốc', version: 1 })}
        isOriginal
        langLabel='VI'
        onCommit={vi.fn()}
      />,
    );

    const input = screen.getByTestId('lettering-text-input');
    fireEvent.change(input, { target: { value: 'Đang gõ dở' } });

    rerender(
      <BalloonTextEditor
        element={makeElement({ content: 'Cập nhật từ server', version: 2 })}
        isOriginal
        langLabel='VI'
        onCommit={vi.fn()}
      />,
    );
    expect(input).toHaveValue('Đang gõ dở');

    // Trường hợp xoá hết thành chuỗi rỗng vẫn là đang chỉnh sửa
    fireEvent.change(input, { target: { value: '' } });
    rerender(
      <BalloonTextEditor
        element={makeElement({ content: 'Cập nhật khác từ server', version: 3 })}
        isOriginal
        langLabel='VI'
        onCommit={vi.fn()}
      />,
    );
    expect(input).toHaveValue('');
  });

  it('đồng bộ lại mốc server sau khi tự lưu khớp chữ đang gõ hoặc sau onBlur commit', () => {
    const onCommit = vi.fn();
    const { rerender } = render(
      <BalloonTextEditor
        element={makeElement({ content: 'A', version: 1 })}
        isOriginal
        langLabel='VI'
        onCommit={onCommit}
      />,
    );

    const input = screen.getByTestId('lettering-text-input');
    fireEvent.change(input, { target: { value: 'B' } });

    // Server trả về giá trị khớp với chữ đang gõ (vd sau tự lưu)
    rerender(
      <BalloonTextEditor
        element={makeElement({ content: 'B', version: 2 })}
        isOriginal
        langLabel='VI'
        onCommit={onCommit}
      />,
    );
    expect(input).toHaveValue('B');

    // Không bị kẹt dirty: cập nhật tiếp theo từ server vẫn được nhận
    rerender(
      <BalloonTextEditor
        element={makeElement({ content: 'C', version: 3 })}
        isOriginal
        langLabel='VI'
        onCommit={onCommit}
      />,
    );
    expect(input).toHaveValue('C');

    // Sửa và blur để commit hợp lệ -> sau đó vẫn nhận cập nhật mới từ server
    fireEvent.change(input, { target: { value: 'D' } });
    fireEvent.blur(input);
    expect(onCommit).toHaveBeenCalledWith('D');

    rerender(
      <BalloonTextEditor
        element={makeElement({ content: 'E', version: 4 })}
        isOriginal
        langLabel='VI'
        onCommit={onCommit}
      />,
    );
    expect(input).toHaveValue('E');
  });

  it('giữ đúng hành vi readOnly và đồng bộ bản dịch khi chưa sửa', () => {
    const onCommit = vi.fn();
    const { rerender } = render(
      <BalloonTextEditor
        element={makeElement({ texts: { en: 'Hello' }, version: 1 })}
        isOriginal={false}
        langLabel='EN'
        readOnly
        onCommit={onCommit}
      />,
    );

    const input = screen.getByTestId('lettering-text-input');
    expect(input).toHaveAttribute('readonly');
    expect(input).toHaveValue('Hello');
    fireEvent.blur(input);
    expect(onCommit).not.toHaveBeenCalled();

    rerender(
      <BalloonTextEditor
        element={makeElement({ texts: { en: 'Updated EN' }, version: 2 })}
        isOriginal={false}
        langLabel='EN'
        readOnly
        onCommit={onCommit}
      />,
    );
    expect(input).toHaveValue('Updated EN');
  });
});
