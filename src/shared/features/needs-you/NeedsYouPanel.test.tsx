import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { NeedsYouPanel } from './NeedsYouPanel';

describe('NeedsYouPanel', () => {
  const labels = { title: 'Việc', empty: 'Xong hết', showAll: 'Tất cả', showLess: 'Bớt' };
  const item = { id: '1', severity: 'warn' as const, title: 'Duyệt Ch.2' };
  const renderPanel = (items: (typeof item)[]) => (
    <MemoryRouter>
      <NeedsYouPanel
        emphasis
        items={items}
        isLoading={false}
        labels={labels}
        testIds={{ empty: 'needs-empty' }}
      />
    </MemoryRouter>
  );

  it('uses the attention surface while items are open', () => {
    const { container } = render(renderPanel([item]));
    expect(container.querySelector('[data-tone="attention"]')).not.toBeNull();
    expect(screen.getByText('Duyệt Ch.2')).toBeDefined();
  });

  it('shows the done line once the last item is cleared', () => {
    const { rerender } = render(renderPanel([item]));
    rerender(renderPanel([]));
    expect(screen.getByTestId('needs-empty').textContent).toContain('Xong hết');
  });

  it('uses plain ink heading and text-with-arrow row action when primaryRowAction is set', () => {
    const onClick = vi.fn();
    const onRetryDescription = vi.fn();
    const disabledClick = vi.fn();
    const { container } = render(
      <MemoryRouter>
        <NeedsYouPanel
          emphasis
          primaryRowAction
          items={[
            {
              ...item,
              description: 'Chưa tải được',
              actionLabel: 'Mở',
              onClick,
              onRetryDescription,
            },
            {
              id: '2',
              severity: 'info',
              title: 'Đang gửi',
              actionLabel: 'Gửi lại',
              onClick: disabledClick,
              actionDisabled: true,
            },
          ]}
          isLoading={false}
          labels={{ ...labels, retry: 'Thử lại' }}
          testIds={{ panel: 'needs-panel', item: (id) => `needs-item-${id}` }}
        />
      </MemoryRouter>,
    );

    const panel = screen.getByTestId('needs-panel');
    expect(panel).toHaveAttribute('data-emphasis', 'default');
    expect(container.querySelector('[data-tone="attention"]')).toBeNull();
    expect(within(panel).getByTestId('panel-count')).toHaveTextContent('2');
    expect(within(panel).getByRole('heading', { name: 'Việc' }).querySelector('svg')).toBeNull();

    const row = screen.getByTestId('needs-item-1');
    const actionBtn = within(row).getByRole('button', { name: 'Mở' });
    expect(actionBtn).toHaveAttribute('data-variant', 'ghost');
    expect(actionBtn).not.toHaveAttribute('data-variant', 'primary');
    expect(actionBtn).toHaveClass('text-studio-ink', 'group-hover:[&>span]:underline');
    expect(actionBtn.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');

    fireEvent.click(actionBtn);
    expect(onClick).toHaveBeenCalledTimes(1);

    fireEvent.click(within(row).getByText('Duyệt Ch.2'));
    expect(onClick).toHaveBeenCalledTimes(2);

    fireEvent.click(within(row).getByRole('button', { name: 'Thử lại' }));
    expect(onRetryDescription).toHaveBeenCalledTimes(1);
    expect(onClick).toHaveBeenCalledTimes(2);

    const disabledRow = screen.getByTestId('needs-item-2');
    expect(within(disabledRow).getByRole('button', { name: 'Gửi lại' })).toBeDisabled();
    fireEvent.click(within(disabledRow).getByText('Đang gửi'));
    expect(disabledClick).not.toHaveBeenCalled();
  });
});
