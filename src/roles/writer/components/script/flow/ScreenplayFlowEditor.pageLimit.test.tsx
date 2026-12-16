import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { PageDto } from '@/services/page.service';
import { ScreenplayFlowEditor } from './ScreenplayFlowEditor';

const makePages = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `page-${i + 1}`, pageNumber: i + 1 }) as PageDto);

const renderEditor = (pageCount: number, targetPageCount?: number) =>
  render(
    <ScreenplayFlowEditor
      scriptLines={[]}
      pages={makePages(pageCount)}
      panels={[]}
      canEditScript
      isChapterLocked={false}
      onSave={vi.fn()}
      targetPageCount={targetPageCount}
    />,
  );

describe('ScreenplayFlowEditor page count (spec V3 §14)', () => {
  it('shows written pages against the chapter target', () => {
    renderEditor(3, 24);
    expect(screen.getByTestId('script-page-count')).toHaveTextContent('3 trên 24 trang');
    expect(document.querySelector('[data-element="page"]')).not.toBeDisabled();
  });

  it('locks the page element at 100 pages and explains why', () => {
    renderEditor(100);
    const count = screen.getByTestId('script-page-count');
    expect(count).toHaveTextContent('100 trên 20 trang');
    expect(count).toHaveAttribute('data-at-limit', 'true');
    const pageButton = document.querySelector('[data-element="page"]');
    expect(pageButton).toBeDisabled();
    expect(pageButton).toHaveAttribute('title', expect.stringContaining('tối đa 100 trang'));
  });
});
