import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ReaderChapterView } from './ReaderChapterView';
import { catalogService } from '@/services/catalog.service';
import { readerLibraryService } from '@/services/readerLibrary.service';

const { CATALOG } = vi.hoisted(() => ({
  CATALOG: [
    { code: 'vi', nativeName: 'Tiếng Việt', nameVi: 'Tiếng Việt', nameEn: 'Vietnamese', isOriginal: true },
    { code: 'en', nativeName: 'English', nameVi: 'Tiếng Anh', nameEn: 'English', isOriginal: false },
    { code: 'ja', nativeName: '日本語', nameVi: 'Tiếng Nhật', nameEn: 'Japanese', isOriginal: false },
  ],
}));
vi.mock('@/services/language.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/language.service')>();
  return {
    ...actual,
    useContentLanguageName: (uiLang: string) => (code: string) => {
      const language = CATALOG.find((l) => l.code === code);
      return language && actual.contentLanguageLabel(language, uiLang);
    },
  };
});

vi.mock('@/services/catalog.service', () => ({
  catalogService: {
    getPublicChapter: vi.fn(),
    getPublicSeriesDetail: vi.fn(),
    recordChapterView: vi.fn(() => Promise.resolve()),
    sendReadHeartbeat: vi.fn(() => Promise.resolve()),
    getChapterRating: vi.fn(() =>
      Promise.resolve({ chapterId: 'c1', ratingAverage: 0, ratingCount: 0, myRating: null }),
    ),
    rateChapter: vi.fn(),
  },
  resolveCatalogImageUrl: (url: string) => url,
}));

vi.mock('@/services/readerLibrary.service', () => ({
  readerLibraryService: {
    saveProgress: vi.fn(() => Promise.resolve()),
  },
}));

vi.mock('@/services/user.service', () => ({
  userService: {
    updateReadingLanguage: vi.fn(() => Promise.resolve()),
  },
}));

const chap1 = {
  id: 'chap-1',
  seriesId: 'series-1',
  seriesTitle: 'Ngọn Lửa Trắng',
  readingDirection: 'LeftToRight' as const,
  chapterNumber: 1,
  title: 'Mở đầu',
  language: 'vi',
  isUnlocked: true,
  pages: [
    { id: 'p1', pageNumber: 1, imageUrl: 'https://cdn.example.com/1.jpg' },
    { id: 'p2', pageNumber: 2, imageUrl: 'https://cdn.example.com/2.jpg' },
  ],
};

const chap2 = {
  ...chap1,
  id: 'chap-2',
  chapterNumber: 2,
  title: 'Bão tuyết',
  pages: [{ id: 'p3', pageNumber: 1, imageUrl: 'https://cdn.example.com/3.jpg' }],
};

describe('ReaderChapterView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(catalogService.getPublicChapter).mockImplementation(async (id) =>
      id === 'chap-2' ? chap2 : chap1,
    );
    vi.mocked(catalogService.getPublicSeriesDetail).mockResolvedValue({
      id: 'series-1',
      title: 'Ngọn Lửa Trắng',
      genre: 'Action',
      format: 'Manga',
      readingDirection: 'LeftToRight',
      studioName: 'North Studio',
      chapters: [
        { id: 'chap-1', chapterNumber: 1, title: 'Mở đầu', isFree: true },
        { id: 'chap-2', chapterNumber: 2, title: 'Bão tuyết', isFree: true },
      ],
    });
  });

  it('mở đúng trang từ query ?page=2, hiện thẻ hết chương và chuyển sang chương sau', async () => {
    render(
      <MemoryRouter initialEntries={['/catalog/read/chap-1?lang=vi&page=2']}>
        <Routes>
          <Route
            path='/catalog/read/:chapterId'
            element={<ReaderChapterView isSignedIn onLogin={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByAltText('Trang 2')).toBeInTheDocument();
    await waitFor(() => {
      expect(catalogService.recordChapterView).toHaveBeenCalledWith('chap-1', 'vi');
    });

    // Lật tiếp ở trang cuối sẽ hiện màn hết chương có nút sang Chương 2
    fireEvent.click(screen.getByRole('button', { name: /Lật sang phải/i }));
    const nextBtn = await screen.findByRole('button', { name: /Đọc tiếp Chương 2/i });
    fireEvent.click(nextBtn);

    await waitFor(() => {
      expect(catalogService.getPublicChapter).toHaveBeenCalledWith('chap-2', 'vi');
    });
    expect(await screen.findByAltText('Trang 1')).toBeInTheDocument();
    expect(readerLibraryService.saveProgress).not.toThrow();
  });

  it('đổi sang chế độ cuộn dọc hiển thị toàn bộ trang của chương', async () => {
    render(
      <MemoryRouter initialEntries={['/catalog/read/chap-1']}>
        <Routes>
          <Route
            path='/catalog/read/:chapterId'
            element={<ReaderChapterView isSignedIn={false} onLogin={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByAltText('Trang 1');
    fireEvent.click(screen.getByRole('button', { name: /Chuyển sang cuộn dọc/i }));

    expect(await screen.findByAltText('Trang 1')).toBeInTheDocument();
    expect(await screen.findByAltText('Trang 2')).toBeInTheDocument();
  });

  it('series có readerLayout VerticalScroll mở thẳng chế độ cuộn dọc', async () => {
    vi.mocked(catalogService.getPublicChapter).mockResolvedValue({
      ...chap1,
      readerLayout: 'VerticalScroll',
    });
    render(
      <MemoryRouter initialEntries={['/catalog/read/chap-1']}>
        <Routes>
          <Route
            path='/catalog/read/:chapterId'
            element={<ReaderChapterView isSignedIn={false} onLogin={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByAltText('Trang 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Chuyển sang lật trang/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('chọn ấn bản bằng tên ngôn ngữ trong danh mục BE, có tiếng Nhật (TASK-56.4)', async () => {
    vi.mocked(catalogService.getPublicChapter).mockResolvedValue({
      ...chap1,
      languages: [
        { language: 'vi', priceVnd: 0, isUnlocked: true },
        { language: 'ja', priceVnd: 5000, isUnlocked: true },
      ],
    });
    render(
      <MemoryRouter initialEntries={['/catalog/read/chap-1?lang=vi']}>
        <Routes>
          <Route
            path='/catalog/read/:chapterId'
            element={<ReaderChapterView isSignedIn onLogin={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByAltText('Trang 1');
    expect(screen.getByRole('option', { name: 'Tiếng Nhật (JA)' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Tiếng Việt (VI)' })).toBeInTheDocument();
  });
});
