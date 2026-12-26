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
    expect(screen.getByText('0')).toHaveClass('text-studio-ink-subtle');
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

  it('shows tone on the icon tile only, without any card surface', () => {
    render(
      <SummaryBand
        aria-label='Màu'
        variant='tinted'
        items={[
          { id: 'r', label: 'Quá hạn', value: 1, tone: 'danger', icon: <i />, testId: 'cell-r' },
          { id: 'g', label: 'Doanh thu', value: 2, tone: 'success', testId: 'cell-g' },
        ]}
      />,
    );
    const region = screen.getByRole('region', { name: 'Màu' });
    expect(region).toHaveAttribute('data-variant', 'tinted');
    expect(region.className).not.toContain('surface-ink');
    const cell = screen.getByTestId('cell-r');
    expect(cell.className).not.toMatch(/\bbg-|rounded/);
    expect(cell.firstElementChild).toHaveClass('bg-studio-danger-soft');
  });

  it('renders a meter with its ratio and a free visual slot', () => {
    render(
      <SummaryBand
        aria-label='Hình'
        variant='tinted'
        items={[
          {
            id: 'm',
            label: 'Trễ',
            value: 2,
            tone: 'danger',
            meter: { value: 2, max: 8, label: '2 trên 8 việc' },
            visual: <span data-testid='viz'>v</span>,
          },
        ]}
      />,
    );
    const meter = screen.getByRole('meter', { name: '2 trên 8 việc' });
    expect(meter).toHaveAttribute('aria-valuenow', '2');
    expect((meter.firstChild as HTMLElement).style.width).toBe('25%');
    expect(screen.getByTestId('viz')).toBeInTheDocument();
  });
});
