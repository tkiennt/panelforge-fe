import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ScriptCommentDto } from '@/services/chapter.service';
import type { PageDto } from '@/services/page.service';
import { ScreenplayFlowEditor } from '../../components/script/flow/ScreenplayFlowEditor';
import type { ScriptOutlinePage } from '../../components/script/flow/scriptOutline';
import { ScriptOutlineColumn } from './ScriptOutlineColumn';

const pages: ScriptOutlinePage[] = [
  { number: 1, panels: 2, lineIds: ['a'] },
  { number: 2, panels: 1, lineIds: ['b'] },
];

describe('ScriptOutlineColumn', () => {
  it('jumps to a page or a panel and marks the panel being written', async () => {
    const onSelect = vi.fn();
    render(
      <ScriptOutlineColumn
        pages={pages}
        comments={[]}
        active={{ pageNumber: 1, panelNumber: 2 }}
        onSelect={onSelect}
      />,
    );
    expect(screen.getByRole('button', { name: 'Trang 1, Khung 2' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Trang 2, Khung 1' }));
    expect(onSelect).toHaveBeenLastCalledWith({ pageNumber: 2, panelNumber: 1 });
    await userEvent.click(screen.getByRole('button', { name: /^Trang 2 ·/ }));
    expect(onSelect).toHaveBeenLastCalledWith({ pageNumber: 2, panelNumber: null });
    expect(screen.queryByTestId('script-add-page-btn')).not.toBeInTheDocument();
  });

  it('keeps only the pages with open comments when filtered', async () => {
    render(
      <ScriptOutlineColumn
        pages={pages}
        comments={[{ id: 'c', scriptLineId: 'b' } as ScriptCommentDto]}
        active={null}
        onSelect={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Chỉ trang có góp ý' }));
    const tree = within(screen.getByTestId('script-outline'));
    expect(tree.queryByRole('button', { name: /^Trang 1 ·/ })).not.toBeInTheDocument();
    expect(tree.getByRole('button', { name: /^Trang 2 ·/ })).toHaveTextContent('1 góp ý');
  });

  it('adds a page with an empty first panel at the end of the script', async () => {
    let addPage: (() => void) | null = null;
    function Host() {
      const [outline, setOutline] = useState<ScriptOutlinePage[]>([]);
      return (
        <>
          <ScriptOutlineColumn
            pages={outline}
            comments={[]}
            active={null}
            onSelect={vi.fn()}
            onAddPage={() => addPage?.()}
          />
          <ScreenplayFlowEditor
            scriptLines={[]}
            pages={[{ id: 'p1', pageNumber: 1 } as PageDto]}
            panels={[]}
            canEditScript
            isChapterLocked={false}
            onSave={vi.fn()}
            onOutlineChange={setOutline}
            registerAddPage={(fn) => {
              addPage = fn;
            }}
          />
        </>
      );
    }
    render(<Host />);
    await userEvent.click(screen.getByTestId('script-add-page-btn'));
    expect(await screen.findByRole('button', { name: 'Trang 2, Khung 1' })).toBeInTheDocument();
  });
});
