import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ReaderChapterView } from './ReaderChapterView';
import { catalogService } from '@/services/catalog.service';
import { readerLibraryService } from '@/services/readerLibrary.service';
import { I18nProvider } from '@/lib/i18n';
import { ReaderLayout } from '../layout/ReaderLayout';
import { saveReaderPosition } from './readerReadingState';

const { CATALOG } = vi.hoisted(() => ({
  CATALOG: [
    {
      code: 'vi',
      nativeName: 'Tiếng Việt',
      nameVi: 'Tiếng Việt',
      nameEn: 'Vietnamese',
      isOriginal: true,
    },
    {
      code: 'en',
      nativeName: 'English',
      nameVi: 'Tiếng Anh',
      nameEn: 'English',
      isOriginal: false,
    },
    {
      code: 'ja',
      nativeName: '日本語',
      nameVi: 'Tiếng Nhật',
      nameEn: 'Japanese',
      isOriginal: false,
    },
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
    get: vi.fn(async () => ({ history: [], following: [], favorites: [], readLater: [] })),
    set: vi.fn(async () => undefined),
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

function ReaderWithBrowserBackTestControl() {
  const navigate = useNavigate();
  return (
    <>
      <button type='button' onClick={() => navigate(-1)}>
        Back trình duyệt
      </button>
      <ReaderChapterView isSignedIn={false} onLogin={vi.fn()} />
    </>
  );
}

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

    const nextBtn = await screen.findByRole('button', { name: /Đọc tiếp Chương 2/i });
    fireEvent.click(nextBtn);

    await waitFor(() => {
      expect(catalogService.getPublicChapter).toHaveBeenCalledWith('chap-2', 'vi');
    });
    expect(await screen.findByAltText('Trang 1')).toBeInTheDocument();
    expect(readerLibraryService.saveProgress).not.toThrow();
  });

  it.each([
    ['Về truyện', 'link', 'Chi tiết bộ truyện'],
    ['Về trang truyện', 'link', 'Chi tiết bộ truyện'],
    ['Back trình duyệt', 'button', 'Thư viện'],
  ] as const)('rời Reader bằng %s sau khi đổi chương', async (name, role, destination) => {
    render(
      <MemoryRouter
        initialEntries={[
          '/catalog/library',
          {
            pathname: '/catalog/read/chap-1',
            search: '?lang=vi',
            state: { catalogBackTo: '/catalog/library' },
          },
        ]}
      >
        <Routes>
          <Route path='/catalog/library' element={<h1>Thư viện</h1>} />
          <Route path='/catalog/series/:seriesId' element={<h1>Chi tiết bộ truyện</h1>} />
          <Route path='/catalog/read/:chapterId' element={<ReaderWithBrowserBackTestControl />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /^Chọn chương/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Chương 2 · Bão tuyết' }));
    await screen.findByRole('heading', { name: 'Hết chương 2' });
    fireEvent.click(screen.getByRole(role, { name }));
    expect(await screen.findByRole('heading', { name: destination })).toBeInTheDocument();
  });

  it('chương trả phí chưa mở khoá mà không có trang vẫn hiện giá và nút mở khoá', async () => {
    vi.mocked(catalogService.getPublicChapter).mockResolvedValue({
      ...chap1,
      pages: [],
      isLocked: true,
      isUnlocked: false,
      priceVnd: 10000,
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

    expect(await screen.findByRole('button', { name: /10\.000/ })).toBeInTheDocument();
    expect(screen.queryByText(/chưa có trang bản vẽ/i)).not.toBeInTheDocument();
  });

  it('gộp các trang khoá liền nhau thành một khung mở khoá và báo số trang đang đọc', async () => {
    const lockedPage = { ...chap1.pages[1], isLocked: true, isUnlocked: false, imageUrl: null };
    vi.mocked(catalogService.getPublicChapter).mockResolvedValue({
      ...chap1,
      isLocked: true,
      isUnlocked: false,
      priceVnd: 10000,
      pages: [
        chap1.pages[0],
        lockedPage,
        { ...lockedPage, id: 'locked-3', pageNumber: 3 },
        { ...lockedPage, id: 'locked-4', pageNumber: 4 },
      ],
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

    expect(await screen.findAllByRole('button', { name: /10\.000/ })).toHaveLength(1);
    expect(screen.getByRole('progressbar')).toHaveAttribute(
      'aria-valuetext',
      expect.stringMatching(/^Trang \d trên 4$/),
    );
  });

  it('chương đã mở khoá mà chưa có trang thì báo chưa có trang, không hiện nút mở khoá', async () => {
    vi.mocked(catalogService.getPublicChapter).mockResolvedValue({ ...chap1, pages: [] });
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

    expect(await screen.findByText(/chưa có trang bản vẽ/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /mở khoá/i })).not.toBeInTheDocument();
  });

  it('hiển thị theo thứ tự số trang trong một vùng cuộn, không còn thanh lật trang', async () => {
    vi.mocked(catalogService.getPublicChapter).mockResolvedValue({
      ...chap1,
      pages: [...chap1.pages].reverse(),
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

    const first = await screen.findByAltText('Trang 1');
    const second = screen.getByAltText('Trang 2');
    expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('main')).toContainElement(first);
    expect(screen.getByRole('main')).toContainElement(second);
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /trang sau|trang trước/i }),
    ).not.toBeInTheDocument();
  });

  it('chỉ liệt kê ấn bản đã phát hành và giữ số trang khi đổi ngôn ngữ', async () => {
    vi.mocked(catalogService.getPublicChapter).mockImplementation(async (_id, language) => ({
      ...chap1,
      language: language ?? 'vi',
      languages: [
        { language: 'vi', priceVnd: 0, isUnlocked: true },
        { language: 'ja', priceVnd: 5000, isUnlocked: true },
      ],
    }));
    render(
      <MemoryRouter initialEntries={['/catalog/read/chap-1?lang=ja&page=2']}>
        <Routes>
          <Route
            path='/catalog/read/:chapterId'
            element={<ReaderChapterView isSignedIn onLogin={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByAltText('Trang 2')).toBeInTheDocument();
    expect(catalogService.getPublicChapter).toHaveBeenCalledExactlyOnceWith('chap-1', 'ja');
    const editions = screen.getByRole('combobox', { name: 'Ngôn ngữ đọc' });
    expect(editions).toHaveValue('ja');
    expect(screen.queryByRole('option', { name: 'Tiếng Anh (EN)' })).not.toBeInTheDocument();
    fireEvent.change(editions, { target: { value: 'vi' } });
    await waitFor(() =>
      expect(catalogService.getPublicChapter).toHaveBeenCalledWith('chap-1', 'vi'),
    );
    expect(await screen.findByAltText('Trang 2')).toBeInTheDocument();
  });

  it('đổi giao diện từ header bên ngoài và giữ ngôn ngữ đó khi vào đọc', async () => {
    render(
      <I18nProvider>
        <MemoryRouter initialEntries={['/catalog']}>
          <Routes>
            <Route path='/catalog' element={<ReaderLayout />}>
              <Route
                index
                element={<Link to='/catalog/read/chap-1?lang=vi&page=2'>Mở chương</Link>}
              />
            </Route>
            <Route
              path='/catalog/read/:chapterId'
              element={<ReaderChapterView isSignedIn={false} onLogin={vi.fn()} />}
            />
          </Routes>
        </MemoryRouter>
      </I18nProvider>,
    );

    const language = screen.getByRole('group', { name: 'Ngôn ngữ giao diện' });
    fireEvent.click(within(language).getByRole('button', { name: 'EN' }));
    fireEvent.click(screen.getByRole('link', { name: 'Mở chương' }));
    expect(await screen.findByAltText('Page 2')).toBeInTheDocument();
    expect(catalogService.getPublicChapter).toHaveBeenCalledExactlyOnceWith('chap-1', 'vi');
  });

  it('đọc bản gốc ở chương chưa dịch rồi thử lại bản đã chọn ở chương sau', async () => {
    vi.mocked(catalogService.getPublicChapter).mockImplementation(async (id, language) => {
      if (id === 'chap-1' && language === 'en') {
        throw Object.assign(new Error('Edition not published'), { code: 'EDITION_NOT_PUBLISHED' });
      }
      return id === 'chap-2' ? { ...chap2, language: 'en' } : chap1;
    });
    render(
      <MemoryRouter initialEntries={['/catalog/read/chap-1?lang=en&page=2']}>
        <Routes>
          <Route
            path='/catalog/read/:chapterId'
            element={<ReaderChapterView isSignedIn={false} onLogin={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByAltText('Trang 2')).toBeInTheDocument();
    expect(screen.getByText(/chưa có bản Tiếng Anh/i)).toBeInTheDocument();
    expect(catalogService.getPublicChapter).toHaveBeenNthCalledWith(2, 'chap-1', 'vi');
    fireEvent.click(await screen.findByRole('button', { name: /Đọc tiếp Chương 2/i }));
    await waitFor(() =>
      expect(catalogService.getPublicChapter).toHaveBeenCalledWith('chap-2', 'en'),
    );
    expect(await screen.findByAltText('Trang 1')).toBeInTheDocument();
    expect(screen.queryByText(/chưa có bản Tiếng Anh/i)).not.toBeInTheDocument();
  });

  it('giữ thanh tiến độ và bỏ tùy chọn đọc kể cả khi còn cấu hình cũ', async () => {
    localStorage.setItem('panelforge.reader.vertical.settings', '{"showProgress":false}');
    render(
      <MemoryRouter initialEntries={['/catalog/read/chap-1?lang=vi&page=2']}>
        <Routes>
          <Route
            path='/catalog/read/:chapterId'
            element={<ReaderChapterView isSignedIn={false} onLogin={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByAltText('Trang 2')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tùy chọn đọc' })).not.toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
  });

  it('hiện nhãn AI cấp chương theo thứ tự Backend, slug lạ dùng name, bản dịch khi true và cả chương khoá', async () => {
    vi.mocked(catalogService.getPublicChapter).mockResolvedValue({
      ...chap1,
      pages: [],
      isLocked: true,
      isUnlocked: false,
      priceVnd: 10000,
      aiStages: [
        { slug: 'pencil', name: 'Pencil stage' },
        { slug: 'color', name: 'Color stage' },
        { slug: 'bg-assist', name: 'Hậu cảnh' },
      ],
      translationAiAssisted: true,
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

    expect(await screen.findByTestId('reader-ai-disclosure')).toHaveTextContent(
      'Có AI hỗ trợ: Phác thảo, Tô màu, Hậu cảnh · Dịch có AI hỗ trợ',
    );
    expect(screen.getByRole('button', { name: /10\.000/ })).toBeInTheDocument();
  });

  it.each([
    { aiStages: [], translationAiAssisted: false, label: 'rỗng/false' },
    { aiStages: null, translationAiAssisted: null, label: 'null/null' },
    { aiStages: [], translationAiAssisted: null, label: 'rỗng/null' },
  ])('ẩn nhãn AI khi dữ liệu là $label', async ({ aiStages, translationAiAssisted }) => {
    vi.mocked(catalogService.getPublicChapter).mockResolvedValue({
      ...chap1,
      aiStages,
      translationAiAssisted,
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

    expect(await screen.findByAltText('Trang 1')).toBeInTheDocument();
    expect(screen.queryByTestId('reader-ai-disclosure')).not.toBeInTheDocument();
  });

  it('hiển thị nhãn AI bằng tiếng Anh khi giao diện ở chế độ en', async () => {
    localStorage.setItem('panelforge_lang', 'en');
    vi.mocked(catalogService.getPublicChapter).mockResolvedValue({
      ...chap1,
      aiStages: [
        { slug: 'ink', name: 'Đi nét' },
        { slug: 'pencil', name: 'Phác thảo' },
      ],
      translationAiAssisted: true,
    });
    render(
      <I18nProvider>
        <MemoryRouter initialEntries={['/catalog/read/chap-1']}>
          <Routes>
            <Route
              path='/catalog/read/:chapterId'
              element={<ReaderChapterView isSignedIn={false} onLogin={vi.fn()} />}
            />
          </Routes>
        </MemoryRouter>
      </I18nProvider>,
    );

    expect(await screen.findByTestId('reader-ai-disclosure')).toHaveTextContent(
      'AI-assisted: Ink, Pencil · AI-assisted translation',
    );
  });

  it('TASK-456.26 LỖI 2: mở chương từ đầu giữ scrollTop = 0 để thấy nhãn AI, còn mở trang 2 hoặc trang 1 đọc dở vẫn cuộn đúng vị trí', async () => {
    const origGetComputedStyle = window.getComputedStyle;
    const origOffsetTop = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetTop');
    const origOffsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');

    Object.defineProperty(HTMLElement.prototype, 'offsetTop', {
      configurable: true,
      get() {
        if (this.classList?.contains('pf-chapter-pages')) return 97;
        const pageNum = this.getAttribute?.('data-page-number');
        if (pageNum === '1') return 0;
        if (pageNum === '2') return 1000;
        return 0;
      },
    });
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get() {
        return this.classList?.contains('pf-manga-page') ? 1000 : 2000;
      },
    });
    const styleSpy = vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
      const style = origGetComputedStyle(el, pseudo);
      if (el instanceof HTMLElement && el.classList.contains('pf-chapter-stage')) {
        return new Proxy(style, {
          get(target, prop) {
            if (prop === 'scrollPaddingTop') return '56px';
            const value = Reflect.get(target, prop, target);
            return typeof value === 'function' ? value.bind(target) : value;
          },
        });
      }
      return style;
    });

    try {
      vi.mocked(catalogService.getPublicChapter).mockResolvedValue({
        ...chap1,
        aiStages: [{ slug: 'pencil', name: 'Pencil' }],
      });

      const firstRender = render(
        <MemoryRouter initialEntries={['/catalog/read/chap-1']}>
          <Routes>
            <Route
              path='/catalog/read/:chapterId'
              element={<ReaderChapterView isSignedIn={false} onLogin={vi.fn()} />}
            />
          </Routes>
        </MemoryRouter>,
      );

      expect(await screen.findByTestId('reader-ai-disclosure')).toBeInTheDocument();
      expect(screen.getByRole('main').scrollTop).toBe(0);
      firstRender.unmount();

      const secondRender = render(
        <MemoryRouter initialEntries={['/catalog/read/chap-1?page=2']}>
          <Routes>
            <Route
              path='/catalog/read/:chapterId'
              element={<ReaderChapterView isSignedIn={false} onLogin={vi.fn()} />}
            />
          </Routes>
        </MemoryRouter>,
      );
      await screen.findByAltText('Trang 2');
      expect(screen.getByRole('main').scrollTop).toBe(1041);
      secondRender.unmount();

      saveReaderPosition({
        seriesId: 'series-1',
        chapterId: 'chap-1',
        language: 'vi',
        pageId: 'p1',
        pageNumber: 1,
        pageIndex: 0,
        offset: 0.5,
        percent: 25,
        completed: false,
        updatedAt: '2026-12-19T00:00:00Z',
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
      await screen.findByAltText('Trang 1');
      expect(screen.getByRole('main').scrollTop).toBe(541);
    } finally {
      styleSpy.mockRestore();
      if (origOffsetTop) Object.defineProperty(HTMLElement.prototype, 'offsetTop', origOffsetTop);
      if (origOffsetHeight)
        Object.defineProperty(HTMLElement.prototype, 'offsetHeight', origOffsetHeight);
    }
  });
});
