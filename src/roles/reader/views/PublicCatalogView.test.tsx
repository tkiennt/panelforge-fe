import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogService } from '@/services/catalog.service';
import { catalogRankingService } from '@/services/catalogRanking.service';
import { readerLibraryService } from '@/services/readerLibrary.service';
import { PublicCatalogView } from './PublicCatalogView';

const context = vi.hoisted(() => ({ isSignedIn: false, requestLogin: vi.fn() }));
vi.mock('../layout/readerContext', () => ({ useReaderContext: () => context }));
vi.mock('../components/CreatorPlansBanner', () => ({ CreatorPlansBanner: () => null }));
vi.mock('@/services/catalog.service', () => ({
  catalogService: { getPublicSeries: vi.fn(), getPublicSeriesDetail: vi.fn() },
}));
vi.mock('@/services/catalogRanking.service', () => ({
  catalogRankingService: { getRankings: vi.fn() },
}));
vi.mock('@/services/readerLibrary.service', () => ({
  readerLibraryService: { get: vi.fn(), set: vi.fn() },
}));
const series = (id: string) => ({
  id,
  title: 'Bộ ' + id,
  studioName: 'Studio',
  genre: 'Fantasy',
  publishedChapterCount: 2,
});
function mount(ids: string[], url = '/catalog', items = ids.map(series)) {
  vi.mocked(catalogService.getPublicSeries).mockResolvedValue({
    items,
    totalPages: 1,
    totalCount: items.length,
  } as never);
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path='/catalog' element={<PublicCatalogView />} />
          <Route path='/catalog/read/last' element={<p>Reader opened</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
describe('Public catalog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    context.isSignedIn = false;
    vi.mocked(catalogService.getPublicSeriesDetail).mockResolvedValue({
      chapters: [
        { id: 'last', chapterNumber: 2, title: 'Chương 2: Cơn mưa' },
        { id: 'first', chapterNumber: 1, title: 'Khởi đầu' },
      ],
    } as never);
    vi.mocked(catalogRankingService.getRankings).mockResolvedValue({ items: [] } as never);
  });
  it('opens a real chapter directly and omits redundant lists in a small catalog', async () => {
    const { container } = mount(['A']);
    await screen.findByText('Cơn mưa');
    expect(container.querySelector('.pf-genre-select,.pf-mini-ranking,.pf-studio')).toBeNull();
    fireEvent.click(screen.getByText('Cơn mưa'));
    expect(await screen.findByText('Reader opened')).toBeInTheDocument();
  });
  it('gives every studio one card however many series it has, and reveals more studios on demand', async () => {
    const items = Array.from({ length: 5 }, (_, i) => ({
      ...series('S' + i),
      studioName: 'Studio ' + i,
    }));
    const { container } = mount([], '/catalog', [
      ...items,
      ...['X', 'Y', 'Z'].map((id) => ({ ...series(id), studioName: 'Studio 0' })),
    ]);
    const all = await screen.findByRole('link', { name: 'Xem tất cả · Studio 0' });
    expect(all).toHaveAttribute('href', '/catalog?tab=browse&q=Studio%200');
    const cards = () => [...container.querySelectorAll('.pf-studio')];
    expect(cards()).toHaveLength(4);
    expect(cards().every((card) => card.querySelectorAll('.pf-studio-newest').length === 1)).toBe(
      true,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Xem thêm Studio' }));
    expect(cards()).toHaveLength(5);
  });
  it('uses the API rank and read count instead of the local list position', async () => {
    vi.mocked(catalogRankingService.getRankings).mockResolvedValue({
      items: [{ seriesId: 'B', seriesTitle: 'Bộ B', rank: 1, readCount: 42 }],
    } as never);
    const { container } = mount(['A', 'B', 'C']);
    await waitFor(() =>
      expect(container.querySelector('.pf-mini-ranking')).toHaveTextContent('Bộ B'),
    );
    expect(within(container.querySelector('aside')!).getByText('42')).toBeInTheDocument();
    expect(catalogRankingService.getRankings).toHaveBeenCalledWith(
      expect.objectContaining({ rankingType: 'series', period: 'week' }),
      expect.anything(),
    );
  });
  it('requires login for a guest bookmark and does not fabricate ranks', async () => {
    const { container } = mount(['A', 'B', 'C'], '/catalog?tab=browse');
    fireEvent.click(await screen.findByRole('button', { name: 'Đọc sau · Bộ A' }));
    expect(context.requestLogin).toHaveBeenCalledOnce();
    expect(container.querySelector('.pf-mini-ranking')).toBeNull();
    expect(readerLibraryService.set).not.toHaveBeenCalled();
  });
  it('loads history and saves to the signed-in library', async () => {
    context.isSignedIn = true;
    vi.mocked(readerLibraryService.get).mockResolvedValue({
      history: [
        { seriesId: 'A', chapterId: 'last', lastPageNumber: 3, totalPages: 6, chapterNumber: 2 },
      ],
      readLater: [],
    } as never);
    vi.mocked(readerLibraryService.set).mockResolvedValue(undefined);
    mount(['A']);
    expect(await screen.findByText('50%')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Đọc sau' }));
    await waitFor(() =>
      expect(readerLibraryService.set).toHaveBeenCalledWith('read-later', 'A', true),
    );
  });
});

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
    vi.mocked(catalogRankingService.getRankings).mockResolvedValue({ items: [] } as never);
  });

  it('asks the API with default status and sort left out', async () => {
    mount(['s1'], '/catalog?tab=browse');

    await waitFor(() => expect(lastBrowseCall()).toBeDefined());
    expect(lastBrowseCall()).toMatchObject({ status: undefined, sort: undefined, pageIndex: 1 });
    expect(screen.getByRole('button', { name: 'Tất cả trạng thái' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('filters by status and sorts through the API', async () => {
    mount(['s1'], '/catalog?tab=browse');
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
    mount(['s1'], '/catalog?tab=browse', [series('s1'), { ...series('s2'), genre: 'Horror' }]);
    fireEvent.change(await screen.findByRole('combobox'), { target: { value: 'Fantasy' } });
    await waitFor(() => expect(lastBrowseCall()).toMatchObject({ genre: 'Fantasy' }));
    expect(await screen.findByRole('heading', { name: 'Kỳ ảo' })).toBeInTheDocument();

    vi.mocked(catalogService.getPublicSeries).mockResolvedValue({
      items: [],
      totalCount: 0,
      totalPages: 1,
    } as never);
    fireEvent.click(screen.getByRole('button', { name: 'Đang ra' }));

    expect(await screen.findByText(/bỏ lọc trạng thái/)).toBeInTheDocument();
  });
});
