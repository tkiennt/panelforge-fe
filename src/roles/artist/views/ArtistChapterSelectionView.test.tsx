import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ArtistChapterSelectionView } from './ArtistChapterSelectionView';

vi.mock('@/services/bible.service', () => ({
  bibleService: { getBibleDesignQueue: vi.fn().mockResolvedValue([]) },
}));

const queryWrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}
  </QueryClientProvider>
);
import { chapterService, ChapterDto } from '@/services/chapter.service';
import { seriesService } from '@/services/series.service';

const mockedNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<any>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockedNavigate,
  };
});

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getChaptersBySeries: vi.fn(),
  },
}));

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesById: vi.fn(),
  },
}));

const MOCK_CHAPTERS: ChapterDto[] = [
  {
    id: 'chap-1',
    seriesId: 'ser-1',
    chapterNumber: 1,
    title: 'Khởi đầu hành trình',
    outline: 'Nhân vật chính nhận lời mời tham gia võ đài.',
    scenesCount: 5,
    pagesCount: 20,
    status: 'InProduction',
    isScriptFrozen: true,
    scriptContentHash: 'abc1234567890',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
    versionVector: 1,
  },
  {
    id: 'chap-2',
    seriesId: 'ser-1',
    chapterNumber: 2,
    title: 'Cuộc gặp gỡ định mệnh',
    outline: 'Đối đầu với đối thủ đầu tiên tại quảng trường.',
    scenesCount: 3,
    pagesCount: 18,
    status: 'InProduction',
    isScriptFrozen: false,
    createdAt: '2026-01-03T00:00:00Z',
    versionVector: 1,
  },
  {
    id: 'chap-3',
    seriesId: 'ser-1',
    chapterNumber: 3,
    title: 'Bí mật hoàng gia',
    outline: 'Tiết lộ bí mật về hoàng đế cũ.',
    scenesCount: 4,
    pagesCount: 22,
    status: 'ChapterApproved',
    isScriptFrozen: true,
    scriptContentHash: 'def9876543210',
    createdAt: '2026-01-04T00:00:00Z',
    versionVector: 1,
  },
];

describe('ArtistChapterSelectionView Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (seriesService.getSeriesById as any).mockResolvedValue({
      id: 'ser-1',
      title: 'Kiếm Sĩ Phương Đông',
      synopsis: 'Manga về kiếm sĩ viễn đông.',
    });
    (chapterService.getChaptersBySeries as any).mockResolvedValue(MOCK_CHAPTERS);
  });

  const renderComponent = (seriesId = 'ser-1', workspaceId = 'ws-1') => {
    return render(
      <MemoryRouter initialEntries={[`/workspaces/${workspaceId}/series/${seriesId}/artist`]}>
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/artist'
            element={<ArtistChapterSelectionView />}
          />
        </Routes>
      </MemoryRouter>,
      { wrapper: queryWrapper },
    );
  };

  it('renders the header and status filter counts', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Bàn vẽ truyện — Kiếm Sĩ Phương Đông')).toBeInTheDocument();
    });

    expect(screen.getByTestId('artist-chapter-filter-all')).toHaveTextContent(/Tất cả\s*3/);
    expect(screen.getByTestId('artist-chapter-filter-frozen')).toHaveTextContent(/Sẵn sàng vẽ\s*1/);
    expect(screen.getByTestId('artist-chapter-filter-in-progress')).toHaveTextContent(
      /Đang sản xuất\s*2/,
    );
    expect(screen.getByTestId('artist-chapter-filter-approved')).toHaveTextContent(/Đã duyệt\s*1/);
  });

  it('renders one compact row per chapter with status and block reason', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByTestId('artist-chapter-row-1')).toBeInTheDocument();
    });
    expect(screen.getByRole('table')).toBeInTheDocument();

    const row1 = screen.getByTestId('artist-chapter-row-1');
    expect(row1).toHaveTextContent('CH.1');
    expect(row1).toHaveTextContent('Khởi đầu hành trình');
    expect(row1).toHaveTextContent('20 trang');
    expect(row1).toHaveTextContent('Đang sản xuất');
    expect(row1).not.toHaveAttribute('aria-disabled');

    const row2 = screen.getByTestId('artist-chapter-row-2');
    expect(row2).toHaveAttribute('aria-disabled', 'true');
    expect(row2).toHaveTextContent('Kịch bản chưa được đóng băng');
    expect(screen.getByTestId('artist-enter-desk-btn-2')).toBeDisabled();
  });

  it('filters chapters when clicking filter pills', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByTestId('artist-chapter-row-1')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('artist-chapter-filter-frozen'));
    expect(screen.getByTestId('artist-chapter-row-1')).toBeInTheDocument();
    expect(screen.queryByTestId('artist-chapter-row-2')).not.toBeInTheDocument();
    expect(screen.queryByTestId('artist-chapter-row-3')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('artist-chapter-filter-in-progress'));
    expect(screen.getByTestId('artist-chapter-row-1')).toBeInTheDocument();
    expect(screen.getByTestId('artist-chapter-row-2')).toBeInTheDocument();
    expect(screen.queryByTestId('artist-chapter-row-3')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('artist-chapter-filter-all'));
    expect(screen.getAllByTestId(/^artist-chapter-row-/)).toHaveLength(3);
  });

  it('sorts rows by chapter number from the column header', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByTestId('artist-chapter-row-1')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('artist-chapter-sort-number'));
    expect(
      screen.getAllByTestId(/^artist-chapter-row-/).map((r) => r.getAttribute('data-testid')),
    ).toEqual(['artist-chapter-row-3', 'artist-chapter-row-2', 'artist-chapter-row-1']);
  });

  it('searches chapters by title or outline', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByTestId('artist-chapter-row-1')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByTestId('artist-chapter-search-input'), {
      target: { value: 'quảng trường' },
    });

    expect(screen.getByTestId('artist-chapter-row-2')).toBeInTheDocument();
    expect(screen.queryByTestId('artist-chapter-row-1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('artist-chapter-row-3')).not.toBeInTheDocument();
  });

  it('opens the artist desk from the row action', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByTestId('artist-enter-desk-btn-1')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('artist-enter-desk-btn-1'));

    expect(mockedNavigate).toHaveBeenCalledWith(
      '/workspaces/ws-1/series/ser-1/artist/desk?chapterId=chap-1',
    );
  });

  it('renders empty state when no chapters exist', async () => {
    (chapterService.getChaptersBySeries as any).mockResolvedValue([]);

    renderComponent();

    expect(await screen.findByText('Chưa có chương')).toBeInTheDocument();
  });

  it('navigates to chapter reader when clicking read demo button', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByTestId('artist-read-chapter-btn-1')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('artist-read-chapter-btn-1'));
    expect(mockedNavigate).toHaveBeenCalledWith(
      '/workspaces/ws-1/series/ser-1/chapters/chap-1/reader',
    );
    expect(mockedNavigate).toHaveBeenCalledTimes(1);
  });
});
