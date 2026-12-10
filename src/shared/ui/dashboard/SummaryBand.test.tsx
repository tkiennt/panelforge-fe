import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SummaryBand } from './SummaryBand';

const items = [
  { id: 'a', label: 'Cần sửa', value: 2, testId: 'cell-a' },
  { id: 'b', label: 'Đang chờ', value: 0, muted: true, testId: 'cell-b' },
];

describe('SummaryBand', () => {
  it('renders static cells without buttons when no onSelect', () => {
    render(<SummaryBand aria-label='Tóm tắt' items={items} />);
    expect(screen.getByRole('region', { name: 'Tóm tắt' })).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByTestId('cell-b')).toHaveClass('opacity-60');
  });

  it('makes cells toggle buttons and marks the selected one', () => {
    const onSelect = vi.fn();
    render(<SummaryBand aria-label='Lọc' items={items} selected='a' onSelect={onSelect} />);
    expect(screen.getByTestId('cell-a')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('cell-b')).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByTestId('cell-b'));
    expect(onSelect).toHaveBeenCalledWith('b');
  });

  it('turns a cell with onActivate into a plain button', () => {
    const onActivate = vi.fn();
    render(
      <SummaryBand
        aria-label='Mở'
        items={[{ id: 'x', label: 'Quá hạn', value: 3, onActivate, testId: 'cell-x' }]}
      />,
    );
    const cell = screen.getByTestId('cell-x');
    expect(cell.tagName).toBe('BUTTON');
    expect(cell).not.toHaveAttribute('aria-pressed');
    fireEvent.click(cell);
    expect(onActivate).toHaveBeenCalledOnce();
  });
});
