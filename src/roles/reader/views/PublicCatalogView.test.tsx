import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PublicCatalogView } from './PublicCatalogView';
import { catalogService } from '@/services/catalog.service';

vi.mock('@/services/catalog.service', () => ({
  catalogService: { getPublicSeries: vi.fn(), getPublicSeriesDetail: vi.fn() },
}));
vi.mock('@/services/readerLibrary.service', () => ({
  readerLibraryService: { get: vi.fn(), set: vi.fn() },
}));

const series = {
  id: 's1',
  title: 'Bàn Cờ Trắng Đen',
  genre: 'Fantasy',
  studioName: 'Studio',
  publishedChapterCount: 3,
  latestPublishedAt: '2026-12-01T00:00:00Z',
  coverUrl: null,
  isCompleted: false,
};

const renderBrowse = () =>
  render(
    <MemoryRouter initialEntries={['/catalog?tab=browse']}>
      <Routes>
        <Route element={<Outlet context={{ isSignedIn: false, requestLogin: vi.fn() }} />}>
          <Route path='/catalog' element={<PublicCatalogView />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

/** Tham số của lần gọi danh sách Tất cả truyện gần nhất (bỏ lượt tải trang chủ 50 truyện). */
const lastBrowseCall = () =>
  vi
    .mocked(catalogService.getPublicSeries)
    .mock.calls.map(([params]) => params)
    .filter((params) => params?.pageSize !== 50)
    .at(-1);

describe('PublicCatalogView – Tất cả truyện', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(catalogService.getPublicSeries).mockResolvedValue({
      items: [series],
      totalCount: 1,
      totalPages: 1,
    } as never);
  });

  it('asks the API with default status and sort left out', async () => {
    renderBrowse();

    await waitFor(() => expect(lastBrowseCall()).toBeDefined());
    expect(lastBrowseCall()).toMatchObject({ status: undefined, sort: undefined, pageIndex: 1 });
    expect(screen.getByRole('button', { name: 'Tất cả trạng thái' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('filters by status and sorts through the API', async () => {
    renderBrowse();
    await waitFor(() => expect(lastBrowseCall()).toBeDefined());

    fireEvent.click(screen.getByRole('button', { name: 'Hoàn thành' }));
    await waitFor(() => expect(lastBrowseCall()).toMatchObject({ status: 'completed' }));
    expect(screen.getByRole('button', { name: 'Hoàn thành' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Lượt đọc' }));
    await waitFor(() =>
      expect(lastBrowseCall()).toMatchObject({ status: 'completed', sort: 'views', pageIndex: 1 }),
    );
  });

  it('names the genre in the interface language and hints at the status filter when empty', async () => {
    renderBrowse();
    fireEvent.click(await screen.findByRole('button', { name: 'Kỳ ảo' }));
    await waitFor(() => expect(lastBrowseCall()).toMatchObject({ genre: 'Fantasy' }));
    expect(await screen.findByText(/^Kỳ ảo · 1/)).toBeInTheDocument();

    vi.mocked(catalogService.getPublicSeries).mockResolvedValue({
      items: [],
      totalCount: 0,
      totalPages: 1,
    } as never);
    fireEvent.click(screen.getByRole('button', { name: 'Đang ra' }));

    expect(await screen.findByText(/bỏ lọc trạng thái/)).toBeInTheDocument();
  });
});
