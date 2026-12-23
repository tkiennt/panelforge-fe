import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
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
});
