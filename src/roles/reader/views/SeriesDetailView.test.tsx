import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, Outlet } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SeriesDetailView } from './SeriesDetailView';
import { catalogService } from '@/services/catalog.service';
import { readerLibraryService } from '@/services/readerLibrary.service';

vi.mock('@/services/catalog.service', () => ({
  catalogService: {
    getPublicSeriesDetail: vi.fn(),
  },
  resolveCatalogImageUrl: (url: string) => url,
}));

vi.mock('@/services/readerLibrary.service', () => ({
  readerLibraryService: {
    get: vi.fn(),
    set: vi.fn(() => Promise.resolve()),
  },
}));

const sampleSeries = {
  id: 'series-1',
  title: 'Ngọn Lửa Trắng',
  synopsis: 'Hành trình qua vùng đất băng giá.',
  genre: 'Action',
  format: 'Manga',
  readingDirection: 'RightToLeft' as const,
  studioName: 'North Studio',
  language: 'vi',
  isCompleted: false,
  viewCount: 1200,
  chapters: [
    {
      id: 'chap-1',
      chapterNumber: 1,
      title: 'Mở đầu',
      isFree: true,
      publishedAt: '2026-10-01T00:00:00Z',
    },
    {
      id: 'chap-2',
      chapterNumber: 2,
      title: 'Bão tuyết',
      isFree: false,
      isUnlocked: false,
      priceVnd: 5000,
      publishedAt: '2026-10-08T00:00:00Z',
    },
  ],
};

const renderPage = (isSignedIn = true, state?: unknown) =>
  render(
    <MemoryRouter initialEntries={[{ pathname: '/catalog/series/series-1', state }]}>
      <Routes>
        <Route element={<Outlet context={{ isSignedIn, requestLogin: vi.fn() }} />}>
          <Route path='/catalog/series/:seriesId' element={<SeriesDetailView />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

describe('SeriesDetailView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(catalogService.getPublicSeriesDetail).mockResolvedValue(sampleSeries);
    vi.mocked(readerLibraryService.get).mockResolvedValue({
      following: [],
      readLater: [],
      favorites: [],
      history: [
        {
          seriesId: 'series-1',
          chapterId: 'chap-1',
          chapterNumber: 1,
          lastPageNumber: 4,
          totalPages: 10,
          language: 'vi',
          readAt: '2026-10-10T00:00:00Z',
        },
      ],
    });
  });

  it('hiển thị thông tin bộ truyện, nút Đọc tiếp và link đọc chương sang trang riêng', async () => {
    renderPage(true);

    expect(await screen.findByRole('heading', { name: 'Ngọn Lửa Trắng' })).toBeInTheDocument();

    const continueLink = await screen.findByRole('link', {
      name: /Đọc tiếp · Chương 1 \(trang 4\)/i,
    });
    expect(continueLink).toHaveAttribute('href', '/catalog/read/chap-1?lang=vi&page=4');

    const chap2Link = screen.getByRole('link', { name: /Chương 2.*Bão tuyết/i });
    expect(chap2Link).toHaveAttribute('href', '/catalog/read/chap-2?lang=vi');
  });

  it('lọc danh sách chương theo ô tìm kiếm', async () => {
    renderPage(false);
    await screen.findByRole('heading', { name: 'Ngọn Lửa Trắng' });

    const searchInput = screen.getByPlaceholderText(/Tìm chương/i);
    fireEvent.change(searchInput, { target: { value: 'Bão' } });

    await waitFor(() => {
      expect(screen.getByText(/Bão tuyết/i)).toBeInTheDocument();
      expect(screen.queryByText(/Mở đầu/i)).not.toBeInTheDocument();
    });
  });

  it('phân trang danh sách chương và về trang đầu khi tìm kiếm', async () => {
    vi.mocked(catalogService.getPublicSeriesDetail).mockResolvedValue({
      ...sampleSeries,
      chapters: Array.from({ length: 25 }, (_, index) => {
        const chapterNumber = index + 1;
        return {
          id: `chap-${chapterNumber}`,
          chapterNumber,
          title: `Phần ${chapterNumber}`,
          isFree: true,
          publishedAt: '2026-10-01T00:00:00Z',
        };
      }),
    });

    renderPage(false);
    await screen.findByRole('heading', { name: 'Ngọn Lửa Trắng' });

    const chapterHeading = screen.getByRole('heading', { name: /Chương đã phát hành \(25\)/i });
    const chapterSection = chapterHeading.closest('section');
    expect(chapterSection).not.toBeNull();
    const chapters = within(chapterSection as HTMLElement);

    expect(chapters.getAllByRole('listitem')).toHaveLength(20);
    expect(chapters.getByText('Phần 25')).toBeInTheDocument();

    fireEvent.click(chapters.getByRole('button', { name: 'Trang sau' }));
    expect(chapters.getAllByRole('listitem')).toHaveLength(5);
    expect(chapters.getByText('Phần 5')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/Tìm chương/i), {
      target: { value: 'Phần' },
    });
    expect(chapters.getAllByRole('listitem')).toHaveLength(20);
    expect(chapters.getByText('Phần 25')).toBeInTheDocument();
  });

  it('quay lại Thư viện nếu mở bộ truyện từ Thư viện', async () => {
    renderPage(true, { catalogBackTo: '/catalog/library' });
    expect(await screen.findByRole('link', { name: 'Quay lại' })).toHaveAttribute(
      'href',
      '/catalog/library',
    );
  });
});
