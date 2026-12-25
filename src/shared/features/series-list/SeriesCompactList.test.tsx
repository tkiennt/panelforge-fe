import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SeriesCompactList, type SeriesCompactRow } from './SeriesCompactList';

const row = (over: Partial<SeriesCompactRow> = {}): SeriesCompactRow => ({
  id: 's1',
  title: 'Trang Giấy Trắng',
  colorClass: 'bg-orange-500',
  status: 'in-prod',
  statusLabel: 'Đang sản xuất',
  formatLabel: 'Manga',
  views: 1200,
  isPending: false,
  isError: false,
  currentChapter: { chapterNumber: 3, prog: [100, 40, 0] },
  activeCount: 2,
  nearestDue: null,
  isDueOverdue: false,
  openCr: 1,
  ...over,
});

describe('SeriesCompactList grid variant', () => {
  it('renders cover cards that open the series and keep the menu', () => {
    const onOpen = vi.fn();
    render(
      <SeriesCompactList
        rows={[row()]}
        variant='grid'
        onOpen={onOpen}
        renderMenu={() => <button type='button'>menu</button>}
      />,
    );

    expect(screen.getByTestId('series-cover-fallback-s1')).toBeInTheDocument();
    expect(screen.getByTestId('series-views-s1')).toBeInTheDocument();
    expect(screen.getByTestId('series-menu-s1')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('series-cover-btn-s1'));
    fireEvent.click(screen.getByTestId('series-title-btn-s1'));
    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(onOpen).toHaveBeenCalledWith('s1');
  });

  it('shows chapter count for completed series and no-chapter text before production', () => {
    render(
      <SeriesCompactList
        rows={[
          row({
            id: 'done',
            status: 'completed',
            statusLabel: 'Hoàn thành',
            activeCount: 0,
            chapterCount: 6,
            currentChapter: null,
          }),
          row({
            id: 'pre',
            status: 'pre-prod',
            statusLabel: 'Tiền kỳ',
            activeCount: 0,
            chapterCount: 0,
            currentChapter: null,
          }),
        ]}
        variant='grid'
        onOpen={() => {}}
      />,
    );

    expect(screen.getByTestId('series-card-done').textContent).toMatch(/6 (chương|chapters)/);
    expect(screen.getByTestId('series-card-done').textContent).not.toMatch(/đang làm|in progress/);
    expect(screen.getByTestId('series-card-pre').textContent).toMatch(
      /Chưa có chương|No chapters yet/,
    );
  });

  it('falls back to the screentone cover when the image fails to load', () => {
    const { container } = render(
      <SeriesCompactList
        rows={[row({ coverUrl: 'https://example.invalid/c.jpg' })]}
        variant='grid'
        onOpen={() => {}}
      />,
    );

    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(screen.queryByTestId('series-cover-fallback-s1')).not.toBeInTheDocument();

    fireEvent.error(img!);
    expect(screen.getByTestId('series-cover-fallback-s1')).toBeInTheDocument();
  });
});

describe('SeriesCompactList list variant', () => {
  it('renders square dot, stretched title button, format, phase bar and layered menu', () => {
    const onOpen = vi.fn();
    render(
      <SeriesCompactList
        rows={[row()]}
        onOpen={onOpen}
        renderMenu={() => <button type='button'>menu</button>}
      />,
    );

    const card = screen.getByTestId('series-card-s1');
    const square = card.querySelector('.bg-orange-500');
    expect(square).toHaveClass('rounded-none');

    const titleBtn = screen.getByTestId('series-title-btn-s1');
    expect(titleBtn).toHaveClass('after:absolute', 'after:inset-0');
    expect(titleBtn).toHaveAttribute('title', expect.stringContaining('Trang Giấy Trắng'));

    expect(card).toHaveTextContent('Manga');
    expect(card).not.toHaveTextContent('Đang sản xuất');
    expect(screen.queryByTestId('series-views-s1')).not.toBeInTheDocument();
    expect(card).toHaveTextContent('Ch.3');
    expect(card.textContent).not.toMatch(/đang làm|in progress/);

    const menuWrap = screen.getByTestId('series-menu-s1');
    expect(menuWrap).toHaveClass('relative', 'z-10');
    fireEvent.click(menuWrap.querySelector('button')!);
    expect(onOpen).not.toHaveBeenCalled();

    fireEvent.click(titleBtn);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith('s1');
  });

  it('picks one status in priority order: overdue, open CR, upcoming due, else nothing', () => {
    const overdueDate = new Date('2026-01-05T00:00:00Z').getTime();
    const upcomingDate = new Date('2026-12-30T00:00:00Z').getTime();
    render(
      <SeriesCompactList
        rows={[
          row({ id: 'overdue', nearestDue: overdueDate, isDueOverdue: true, openCr: 3 }),
          row({ id: 'cr', nearestDue: upcomingDate, isDueOverdue: false, openCr: 2 }),
          row({ id: 'due', nearestDue: upcomingDate, isDueOverdue: false, openCr: 0 }),
          row({ id: 'clean', nearestDue: null, isDueOverdue: false, openCr: 0 }),
        ]}
        onOpen={() => {}}
      />,
    );

    const overdueCard = screen.getByTestId('series-card-overdue');
    expect(overdueCard.textContent).toMatch(/05\/01/);
    expect(overdueCard.textContent).not.toMatch(/3 (yêu cầu sửa|change requests)/);
    expect(overdueCard.querySelector('.text-studio-danger')).not.toBeNull();

    const crCard = screen.getByTestId('series-card-cr');
    expect(crCard.textContent).toMatch(/2 (yêu cầu sửa|change requests)/);
    expect(crCard.textContent).not.toMatch(/30\/12/);
    expect(crCard.querySelector('.text-studio-danger')).not.toBeNull();

    const dueCard = screen.getByTestId('series-card-due');
    expect(dueCard.textContent).toMatch(/30\/12/);
    expect(dueCard.querySelector('.text-studio-danger')).toBeNull();

    const cleanCard = screen.getByTestId('series-card-clean');
    expect(cleanCard.textContent).not.toMatch(
      /Chưa có hạn|No deadline|Không có yêu cầu sửa|No change requests/,
    );
  });

  it('lets row.attention override overdue, CR, due, loading and error states', () => {
    render(
      <SeriesCompactList
        rows={[
          row({
            id: 'att',
            isPending: true,
            isError: true,
            nearestDue: new Date('2026-01-05T00:00:00Z').getTime(),
            isDueOverdue: true,
            openCr: 4,
            attention: <span data-testid='custom-attention'>2 chờ duyệt</span>,
          }),
        ]}
        onOpen={() => {}}
      />,
    );

    expect(screen.getByTestId('custom-attention')).toHaveTextContent('2 chờ duyệt');
    expect(screen.getByTestId('series-card-att').textContent).not.toMatch(/05\/01|4 yêu cầu sửa/);
  });

  it('keeps loading ellipsis and error dash, and shows active count only without phase bar', () => {
    render(
      <SeriesCompactList
        rows={[
          row({ id: 'loading', isPending: true, currentChapter: null, activeCount: 2 }),
          row({ id: 'err', isError: true, currentChapter: null, activeCount: 2 }),
          row({
            id: 'fallback-active',
            currentChapter: null,
            activeCount: 2,
            openCr: 0,
            nearestDue: null,
          }),
          row({
            id: 'fallback-zero',
            currentChapter: null,
            activeCount: 0,
            openCr: 0,
            nearestDue: null,
          }),
        ]}
        onOpen={() => {}}
      />,
    );

    expect(screen.getByTestId('series-card-loading')).toHaveTextContent('…');
    expect(screen.getByTestId('series-card-err')).toHaveTextContent('—');
    expect(screen.getByTestId('series-card-fallback-active').textContent).toMatch(
      /2 (đang làm|in progress)/,
    );
    expect(screen.getByTestId('series-card-fallback-zero').textContent).not.toMatch(
      /đang làm|in progress/,
    );
  });
});
