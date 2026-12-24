import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ScriptActionMenu } from './ScriptActionMenu';

function renderMenu(onSave = vi.fn()) {
  render(
    <ScriptActionMenu
      label='Thao tác kịch bản'
      openLabel='Mở thao tác kịch bản'
      closeLabel='Đóng thao tác kịch bản'
      triggerTestId='trigger'
      actions={[
        {
          id: 'save',
          label: 'Lưu',
          hint: 'Lưu (Ctrl+S)',
          icon: <span aria-hidden='true'>S</span>,
          onSelect: onSave,
        },
        { id: 'import', label: 'Nhập', icon: <span aria-hidden='true'>I</span>, onSelect: vi.fn() },
        {
          id: 'ai',
          label: 'AI',
          icon: <span aria-hidden='true'>A</span>,
          variant: 'ai',
          onSelect: vi.fn(),
        },
      ]}
    />,
  );
}

describe('ScriptActionMenu', () => {
  it('mở và đóng bằng nút chính, Escape và bấm ra ngoài', () => {
    renderMenu();
    const trigger = screen.getByTestId('trigger');

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(trigger);
    fireEvent.pointerDown(document.body);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('hiện nhãn chữ, gợi ý ở tooltip, chạy thao tác rồi đóng menu', () => {
    const onSave = vi.fn();
    renderMenu(onSave);

    fireEvent.click(screen.getByTestId('trigger'));
    const save = screen.getByRole('button', { name: 'Lưu' });
    expect(save).toHaveTextContent('Lưu');
    expect(save).toHaveAttribute('title', 'Lưu (Ctrl+S)');
    expect(screen.getByRole('button', { name: 'AI' })).toHaveAttribute('data-variant', 'ai');

    fireEvent.click(save);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('trigger')).toHaveAttribute('aria-expanded', 'false');
  });
});
