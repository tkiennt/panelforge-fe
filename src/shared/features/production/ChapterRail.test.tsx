import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ChapterRail } from './ChapterRail';
import type { ChapterPickerItem } from './ChapterPicker';

const item = (
  id: string,
  chapterNumber: number,
  phase: ChapterPickerItem['phase'],
): ChapterPickerItem => ({
  chapter: { id, chapterNumber, title: `Chương ${chapterNumber}` },
  phase,
  prog: [100, 40, 0],
});

const baseProps = {
  inProgress: [item('c3', 3, 'production'), item('c4', 4, 'preProduction')],
  published: [item('c1', 1, 'published'), item('c2', 2, 'published')],
  now: Date.parse('2026-12-03T00:00:00Z'),
  onSelectInProgress: vi.fn(),
  onSelectPublished: vi.fn(),
};

describe('ChapterRail motion (#040, #044)', () => {
  it('staggers rows across groups and reflects the open state', () => {
    const { rerender } = render(<ChapterRail {...baseProps} selectedId='c3' />);
    const rows = screen.getByTestId('chapter-rail').querySelectorAll<HTMLElement>('.u040c-row');
    expect([...rows].map((r) => r.style.getPropertyValue('--i'))).toEqual(['0', '1', '2', '3']);
    expect(screen.getByTestId('chapter-rail').getAttribute('data-open')).toBe('true');

    rerender(<ChapterRail {...baseProps} selectedId='c3' open={false} />);
    expect(screen.getByTestId('chapter-rail').getAttribute('data-open')).toBe('false');
  });

  it('keeps the published group folded and inert until opened', () => {
    render(<ChapterRail {...baseProps} selectedId='c3' />);
    const toggle = screen.getByRole('button', { expanded: false });
    const body = document.getElementById('chapter-rail-published')!;
    expect(body.getAttribute('data-open')).toBe('false');
    expect(body.firstElementChild?.hasAttribute('inert')).toBe(true);

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(body.getAttribute('data-open')).toBe('true');
    expect(body.firstElementChild?.hasAttribute('inert')).toBe(false);
  });

  it('opens the published group when a published chapter is selected', () => {
    const { rerender } = render(<ChapterRail {...baseProps} selectedId='c3' />);
    rerender(<ChapterRail {...baseProps} selectedId='c1' />);
    expect(document.getElementById('chapter-rail-published')?.getAttribute('data-open')).toBe(
      'true',
    );
    expect(screen.getByTestId('chapter-rail-c1').getAttribute('aria-current')).toBe('page');
  });
});
