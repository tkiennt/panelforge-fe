import { describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import type { PageDto } from '@/services/page.service';
import { ScreenplayFlowEditor } from './ScreenplayFlowEditor';
import type { ScriptOutlinePage } from './scriptOutline';

const makePages = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `page-${i + 1}`, pageNumber: i + 1 }) as PageDto);

const renderEditor = (pageCount: number, onOutlineChange?: (pages: ScriptOutlinePage[]) => void) =>
  render(
    <ScreenplayFlowEditor
      scriptLines={[]}
      pages={makePages(pageCount)}
      panels={[]}
      canEditScript
      isChapterLocked={false}
      onSave={vi.fn()}
      onOutlineChange={onOutlineChange}
    />,
  );

describe('ScreenplayFlowEditor page count (spec V3 §14)', () => {
  it('reports the written pages and keeps the page element available', async () => {
    const onOutlineChange = vi.fn();
    renderEditor(3, onOutlineChange);
    await waitFor(() => expect(onOutlineChange).toHaveBeenCalled());
    expect(onOutlineChange.mock.lastCall![0].map((p: ScriptOutlinePage) => p.number)).toEqual([
      1, 2, 3,
    ]);
    expect(document.querySelector('[data-element="page"]')).not.toBeDisabled();
  });

  it('locks the page element at 100 pages and explains why', () => {
    renderEditor(100);
    const pageButton = document.querySelector('[data-element="page"]');
    expect(pageButton).toBeDisabled();
    expect(pageButton).toHaveAttribute('title', expect.stringContaining('tối đa 100 trang'));
  });
});
