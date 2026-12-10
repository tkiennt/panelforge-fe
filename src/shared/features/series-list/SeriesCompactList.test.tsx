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
