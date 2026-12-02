import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { AssignBar } from './AssignBar';

const renderBar = (onClose: () => void) =>
  render(
    <AssignBar title='Đã chọn 2 việc' closeLabel='Bỏ chọn' onClose={onClose}>
      <span />
    </AssignBar>,
  );

describe('AssignBar', () => {
  it('Esc bỏ chọn khi không có hộp thoại nào khác mở', () => {
    const onClose = vi.fn();
    renderBar(onClose);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Esc để đóng ngăn chi tiết đang mở thì giữ nguyên lựa chọn', () => {
    const onClose = vi.fn();
    renderBar(onClose);
    const drawer = document.createElement('div');
    drawer.setAttribute('aria-modal', 'true');
    document.body.appendChild(drawer);

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onClose).not.toHaveBeenCalled();
    drawer.remove();
  });
});
