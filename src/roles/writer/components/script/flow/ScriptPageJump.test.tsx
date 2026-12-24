import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PageDto } from '@/services/page.service';
import { ScreenplayFlowEditor } from './ScreenplayFlowEditor';

describe('ScriptPageJump', () => {
  it('lists the pages from the page counter and jumps to one', async () => {
    const user = userEvent.setup();
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    render(
      <ScreenplayFlowEditor
        scriptLines={[]}
        pages={[1, 2, 3].map((n) => ({ id: `p${n}`, pageNumber: n }) as PageDto)}
        panels={[]}
        canEditScript
        isChapterLocked={false}
        onSave={vi.fn()}
      />,
    );

    await user.click(screen.getByTestId('script-page-count'));
    // jsdom không mở popover; nội dung vẫn có trong DOM.
    const menu = screen.getByTestId('script-page-menu');
    expect(within(menu).getAllByRole('button', { name: /^Trang \d/, hidden: true })).toHaveLength(
      3,
    );

    await user.click(
      within(menu).getByRole('button', { name: 'Chỉ trang có góp ý', hidden: true }),
    );
    expect(within(menu).getByText('Không trang nào có góp ý mở.')).toBeInTheDocument();

    await user.click(
      within(menu).getByRole('button', { name: 'Chỉ trang có góp ý', hidden: true }),
    );
    await user.click(within(menu).getByRole('button', { name: /^Trang 2/, hidden: true }));
    expect(scroll).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
  }, 15_000);
});
