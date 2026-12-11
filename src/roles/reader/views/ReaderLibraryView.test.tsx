import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReaderLibraryView } from './ReaderLibraryView';
import { catalogService } from '@/services/catalog.service';
import { readerLibraryService } from '@/services/readerLibrary.service';

vi.mock('@/services/catalog.service', () => ({
  catalogService: { getPublicSeries: vi.fn(), getPublicSeriesDetail: vi.fn() },
}));
vi.mock('@/services/readerLibrary.service', () => ({
  readerLibraryService: { get: vi.fn(), set: vi.fn() },
}));

const seriesItem = (i: number) => ({
  id: `s${i}`,
  title: `Bộ truyện ${i}`,
  studioName: 'Studio',
  coverUrl: null,
});

const renderView = () =>
  render(
    <MemoryRouter>
      <ReaderLibraryView />
    </MemoryRouter>,
  );

describe('ReaderLibraryView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(catalogService.getPublicSeries).mockResolvedValue({
      items: Array.from({ length: 30 }, (_, i) => seriesItem(i)),
      totalCount: 30,
      totalPages: 1,
    } as never);
  });

  it('shows an empty list as one line with a browse button, without a card frame', async () => {
    vi.mocked(readerLibraryService.get).mockResolvedValue({
      readLater: [],
      following: [],
      favorites: [],
      history: [],
    });
    renderView();

    const empty = await screen.findByTestId('library-empty');
    expect(empty.tagName).toBe('P');
    expect(empty).toHaveTextContent('Theo dõi');
    expect(screen.getByRole('link', { name: 'Xem truyện' })).toHaveAttribute('href', '/catalog');
  });

  it('pages a long followed list 24 covers at a time', async () => {
    vi.mocked(readerLibraryService.get).mockResolvedValue({
      readLater: [],
      following: Array.from({ length: 30 }, (_, i) => ({ seriesId: `s${i}` })),
      favorites: [],
      history: [],
    });
    renderView();

    expect((await screen.findAllByText('Bộ truyện 23')).length).toBeGreaterThan(0);
    expect(screen.queryAllByText('Bộ truyện 24')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(screen.getAllByText('Bộ truyện 29').length).toBeGreaterThan(0);
    expect(screen.queryAllByText('Bộ truyện 0')).toHaveLength(0);
  });
});
