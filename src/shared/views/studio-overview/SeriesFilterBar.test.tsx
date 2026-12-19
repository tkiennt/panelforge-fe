import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { I18nProvider } from '@/lib/i18n';
import { SeriesFilterBar } from './SeriesFilterBar';

describe('SeriesFilterBar (TASK-456.26 LỖI 7)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const renderBar = () =>
    render(
      <I18nProvider>
        <SeriesFilterBar
          compactStatus
          statusFilter='ALL'
          onStatusFilterChange={vi.fn()}
          searchQuery=''
          onSearchChange={vi.fn()}
          onClearSearch={vi.fn()}
          sortBy='recent'
          onSortByChange={vi.fn()}
          statusCounts={{ all: 3, inProd: 2, preProd: 1, completed: 0 }}
        />
      </I18nProvider>,
    );

  it('dịch đúng nhãn ô lọc trạng thái ở tiếng Việt, không lộ khoá thô', () => {
    localStorage.setItem('panelforge_lang', 'vi');
    const { container } = renderBar();

    const select = screen.getByRole('combobox', { name: 'Trạng thái' });
    const firstOption = select.querySelector('option');
    expect(firstOption).toHaveTextContent('Tất cả trạng thái');
    expect(container.textContent).not.toMatch(/producerStudioOverview\.home\./);
  });

  it('dịch đúng nhãn ô lọc trạng thái ở tiếng Anh, không lộ khoá thô', () => {
    localStorage.setItem('panelforge_lang', 'en');
    const { container } = renderBar();

    const select = screen.getByRole('combobox', { name: 'Status' });
    const firstOption = select.querySelector('option');
    expect(firstOption).toHaveTextContent('All statuses');
    expect(container.textContent).not.toMatch(/producerStudioOverview\.home\./);
  });
});
