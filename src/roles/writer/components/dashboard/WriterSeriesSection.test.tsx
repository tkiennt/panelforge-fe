import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { seriesService } from '@/services/series.service';
import { seriesCollaborationService } from '@/services/seriesCollaboration.service';
import { WriterSeriesSection } from './WriterSeriesSection';

vi.mock('@/services/series.service', () => ({
  seriesService: { fetchSeriesList: vi.fn(), createSeries: vi.fn() },
}));
vi.mock('@/shared/context/ToastContext', () => ({ useToast: () => ({ success: vi.fn() }) }));
vi.mock('@/services/seriesCollaboration.service', () => ({
  seriesCollaborationService: { mine: vi.fn() },
}));

const own = (id: string, title = id) =>
  ({ id, workspaceId: 'p1', title, chaptersCount: 3, createdAt: '2026-12-01' }) as any;
const atStudio = (seriesId: string, extra = {}) =>
  ({
    seriesId,
    title: seriesId,
    workspaceId: 'w1',
    workspaceName: 'Moonlight',
    myRole: 'Writer',
    ...extra,
  }) as any;
const collab = (sourceSeriesId: string, status: string, extra = {}) =>
  ({
    id: `${sourceSeriesId}-${status}`,
    sourceSeriesId,
    status,
    studioWorkspaceId: 'w1',
    studioName: 'Moonlight',
    createdAt: '2026-12-02',
    ...extra,
  }) as any;

const renderSection = (props: Partial<React.ComponentProps<typeof WriterSeriesSection>> = {}) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <WriterSeriesSection
          personalWorkspaceId='p1'
          mySeries={[]}
          mySeriesLoading={false}
          mySeriesError={false}
          onRetryMySeries={vi.fn()}
          {...props}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe('WriterSeriesSection', () => {
  beforeEach(() => {
    vi.mocked(seriesService.fetchSeriesList).mockReset().mockResolvedValue([]);
    vi.mocked(seriesCollaborationService.mine).mockReset().mockResolvedValue([]);
  });

  it('nối nguyên tác với bản ở Studio và tách series Studio giao', async () => {
    vi.mocked(seriesService.fetchSeriesList).mockResolvedValue([own('src', 'Nguyên tác')]);
    vi.mocked(seriesCollaborationService.mine).mockResolvedValue([
      collab('src', 'Active', { studioSeriesId: 'copy' }),
    ]);
    renderSection({
      mySeries: [
        atStudio('given'),
        atStudio('copy'),
        atStudio('drawn', { myRole: 'Artist' }),
        atStudio('src', { workspaceId: 'p1' }),
      ],
    });

    const mine = within(screen.getByTestId('writer-series-own'));
    const pairLink = await mine.findByRole('link', { name: 'Mở bản ở Studio' });
    expect(pairLink.getAttribute('href')).toContain('/workspaces/w1/series/copy');
    expect(mine.getByText('Đang hợp tác')).toBeTruthy();

    const studio = within(screen.getByTestId('writer-series-studio'));
    expect(studio.getAllByRole('listitem')).toHaveLength(2);
    const copy = within(studio.getByTestId('writer-series-copy'));
    expect(copy.getByText('Nguyên tác của bạn')).toBeTruthy();
    expect(copy.getByRole('link', { name: 'Mở nguyên tác' }).getAttribute('href')).toContain(
      '/workspaces/p1/series/src',
    );
    expect(
      within(studio.getByTestId('writer-series-given')).queryByText('Nguyên tác của bạn'),
    ).toBeNull();
  });

  it('hiện đề nghị đang chờ thay cho lần bị từ chối cũ, bỏ qua đề nghị đã rút', async () => {
    vi.mocked(seriesService.fetchSeriesList).mockResolvedValue([own('a'), own('b'), own('c')]);
    vi.mocked(seriesCollaborationService.mine).mockResolvedValue([
      collab('a', 'Declined'),
      collab('a', 'Pending'),
      collab('b', 'Declined'),
      collab('c', 'Withdrawn'),
    ]);
    renderSection();

    expect(await screen.findByText('Chờ trả lời')).toBeTruthy();
    expect(screen.getAllByText('Bị từ chối')).toHaveLength(1);
    const withdrawnRow = within(screen.getByTestId('writer-series-c'));
    expect(withdrawnRow.queryByText(/Chờ trả lời|Bị từ chối|Đang hợp tác/)).toBeNull();
    expect(withdrawnRow.getByTestId('writer-series-propose-c')).toBeTruthy();
  });

  it('mở hộp thoại đề nghị hợp tác ngay từ màn tổng quan và hiện tiêu đề Series hợp tác', async () => {
    vi.mocked(seriesService.fetchSeriesList).mockResolvedValue([own('src', 'Naruto')]);
    renderSection();

    const studio = within(screen.getByTestId('writer-series-studio'));
    expect(studio.getByRole('heading', { name: /Series hợp tác/ })).toBeTruthy();

    const proposeBtn = await screen.findByTestId('writer-series-propose-src');
    fireEvent.click(proposeBtn);
    expect(await screen.findByTestId('propose-collaboration-dialog')).toBeTruthy();
  });

  it('chỉ hiện 4 series đầu, xem hết và tìm được series đang ẩn', () => {
    renderSection({ mySeries: Array.from({ length: 60 }, (_, i) => atStudio(`Truyện ${i + 1}`)) });
    const studio = within(screen.getByTestId('writer-series-studio'));
    expect(studio.getAllByRole('listitem')).toHaveLength(4);

    fireEvent.change(studio.getByRole('searchbox'), { target: { value: 'truyện 60' } });
    expect(studio.getAllByRole('listitem')).toHaveLength(1);
    fireEvent.change(studio.getByRole('searchbox'), { target: { value: '' } });

    fireEvent.click(studio.getByRole('button', { name: 'Xem tất cả 60 Series' }));
    expect(studio.getAllByRole('listitem')).toHaveLength(60);
  });

  it('báo lỗi và tải lại được danh sách series viết riêng', async () => {
    vi.mocked(seriesService.fetchSeriesList).mockRejectedValueOnce(new Error('x'));
    renderSection();
    const error = await screen.findByTestId('writer-series-own-error');
    fireEvent.click(within(error).getByRole('button'));
    await waitFor(() => expect(screen.queryByTestId('writer-series-own-error')).toBeNull());
    expect(screen.getByText('Tạo Series đầu tiên để bắt đầu viết.')).toBeTruthy();
  });

  it('tạo series bằng hộp thoại dùng chung rồi tải lại danh sách', async () => {
    vi.mocked(seriesService.createSeries).mockResolvedValue(own('new', 'Truyện mới'));
    renderSection();
    await screen.findByText('Tạo Series đầu tiên để bắt đầu viết.');
    vi.mocked(seriesService.fetchSeriesList).mockResolvedValue([own('new', 'Truyện mới')]);
    fireEvent.click(screen.getByRole('button', { name: 'Tạo Series' }));
    const dialog = within(screen.getByTestId('create-personal-series-dialog'));
    fireEvent.change(dialog.getAllByRole('textbox')[0], { target: { value: 'Truyện mới' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Tạo Series' }));
    expect(await screen.findByRole('link', { name: 'Truyện mới' })).toBeTruthy();
    expect(seriesService.createSeries).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({ title: 'Truyện mới' }),
    );
  });

  it('không kết luận series do Studio giao khi chưa tải được đề nghị hợp tác', async () => {
    vi.mocked(seriesCollaborationService.mine).mockRejectedValue(new Error('x'));
    renderSection({ mySeries: [atStudio('copy')] });
    expect(await screen.findByTestId('writer-series-collab-error')).toBeTruthy();
    expect(screen.queryByText('Studio giao')).toBeNull();
  });

  it('chưa có không gian viết riêng thì không gọi danh sách series', () => {
    renderSection({ personalWorkspaceId: null });
    expect(seriesService.fetchSeriesList).not.toHaveBeenCalled();
    expect(screen.getByText('Mở không gian viết riêng để viết Series của bạn.')).toBeTruthy();
  });
});
