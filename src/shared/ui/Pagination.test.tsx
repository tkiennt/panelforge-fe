import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Pagination } from './Pagination';
import { useClientPagination } from './useClientPagination';

describe('Pagination', () => {
  it('shows the count line and moves between pages', () => {
    const onPageChange = vi.fn();
    render(
      <Pagination
        page={2}
        totalPages={3}
        shown={10}
        total={25}
        unit='giao dịch'
        onPageChange={onPageChange}
      />,
    );
    expect(screen.getByText(/giao dịch/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Trang trước' }));
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(onPageChange.mock.calls).toEqual([[1], [3]]);
  });

  it('disables prev on the first page and next on the last', () => {
    const { rerender } = render(<Pagination page={1} totalPages={2} onPageChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Trang trước' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Trang sau' })).toBeEnabled();
    rerender(<Pagination page={2} totalPages={2} onPageChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Trang sau' })).toBeDisabled();
  });

  it('compact drops the count line and keeps a short page label', () => {
    render(
      <Pagination
        compact
        page={2}
        totalPages={5}
        shown={10}
        total={50}
        unit='mục'
        onPageChange={() => {}}
      />,
    );
    expect(screen.queryByText(/mục/)).not.toBeInTheDocument();
    expect(screen.getByText('2 / 5')).toBeInTheDocument();
  });
});

describe('useClientPagination', () => {
  const items = Array.from({ length: 25 }, (_, i) => i);

  it('slices the current page and clamps page changes', () => {
    const { result } = renderHook(() => useClientPagination(items, 10));
    expect(result.current.pageItems).toEqual(items.slice(0, 10));
    expect(result.current.totalPages).toBe(3);
    act(() => result.current.setPage(3));
    expect(result.current.pageItems).toEqual([20, 21, 22, 23, 24]);
    act(() => result.current.setPage(9));
    expect(result.current.page).toBe(3);
  });

  it('goes back to page 1 when the filter key changes', () => {
    const { result, rerender } = renderHook(
      ({ key }: { key: string }) => useClientPagination(items, 10, key),
      { initialProps: { key: 'all' } },
    );
    act(() => result.current.setPage(2));
    expect(result.current.page).toBe(2);
    rerender({ key: 'failed' });
    expect(result.current.page).toBe(1);
  });

  it('keeps the page when the same list is re-created on render', () => {
    const { result, rerender } = renderHook(() => useClientPagination([...items], 10));
    act(() => result.current.setPage(2));
    rerender();
    expect(result.current.page).toBe(2);
  });
});
