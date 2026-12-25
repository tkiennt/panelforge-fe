import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { assignmentService } from '@/services/assignment.service';
import { seriesService } from '@/services/series.service';
import { workspaceService } from '@/services/workspace.service';
import { WriterDashboardView } from './WriterDashboardView';

vi.mock('@/services/assignment.service', () => ({ assignmentService: { getMyWork: vi.fn() } }));
vi.mock('@/services/chapter-edition.service', () => ({
  chapterEditionService: { getMyEditionTasks: vi.fn().mockResolvedValue([]) },
}));
vi.mock('@/services/series.service', () => ({
  seriesService: { getMySeries: vi.fn(), fetchSeriesList: vi.fn() },
}));
vi.mock('@/services/seriesCollaboration.service', () => ({
  seriesCollaborationService: { mine: vi.fn().mockResolvedValue([]) },
}));
vi.mock('@/services/workspace.service', () => ({
  workspaceService: { fetchMyWorkspaces: vi.fn() },
}));
vi.mock('@/shared/context/ToastContext', () => ({ useToast: () => ({ success: vi.fn() }) }));

const personal = { id: 'p1', name: 'Riêng', isOwner: true, kind: 'Personal' } as any;
const lot = (id: string, role: string, chapterNumber: number, status = 'InProgress') =>
  ({
    id,
    seriesId: 's1',
    seriesTitle: 'Bến Sông',
    chapterId: `c${chapterNumber}`,
    chapterNumber,
    stageName: role === 'WRITER' ? 'Script' : 'Pencil',
    assignedRole: role,
    status: 'Active',
    isOverdue: false,
    tasks: [{ id: `${id}-t`, pageNumber: 1, status, isStartable: false }],
  }) as any;
const work = (lots: any[]) =>
  [{ workspaceId: 'w1', workspaceName: 'Moonlight', lots, reviewQueue: [] }] as any;

const renderView = (
  path = '/writer',
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) =>
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path='/writer' element={<WriterDashboardView />} />
          <Route path='/my-work' element={<p>my-work</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe('WriterDashboardView', () => {
  beforeEach(() => {
    vi.mocked(assignmentService.getMyWork).mockReset().mockResolvedValue([]);
    vi.mocked(seriesService.getMySeries).mockReset().mockResolvedValue([]);
    vi.mocked(seriesService.fetchSeriesList).mockReset().mockResolvedValue([]);
    vi.mocked(workspaceService.fetchMyWorkspaces).mockReset().mockResolvedValue([personal]);
  });

  it('Writer mới thấy h1 sr-only, khối series trước, rồi mới tới việc viết trống', async () => {
    renderView();
    expect(screen.getByRole('heading', { level: 1 })).toHaveClass('sr-only');
    const series = await screen.findByTestId('writer-series');
    const empty = await screen.findByText('Bạn không có việc viết nào đang mở.');
    expect(series.compareDocumentPosition(empty)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getByRole('button', { name: 'Tạo Series' })).toHaveAttribute(
      'data-variant',
      'primary',
    );
  });

  it('chỉ liệt kê việc của vai Writer và nhường nút cam cho việc Làm trước', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue(
      work([lot('a', 'WRITER', 2), lot('b', 'ARTIST', 7)]),
    );
    renderView();
    const list = within(screen.getByTestId('writer-work'));
    expect(await list.findByText(/Chương 2/)).toBeTruthy();
    expect(list.queryByText(/Chương 7/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Tạo Series' })).toHaveAttribute(
      'data-variant',
      'secondary',
    );
  });

  it('giới hạn số việc đầu và xem được hết', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue(
      work(Array.from({ length: 12 }, (_, i) => lot(`l${i}`, 'WRITER', i + 1))),
    );
    renderView();
    const list = within(screen.getByTestId('writer-work'));
    fireEvent.click(await list.findByRole('button', { name: 'Xem tất cả 12 việc' }));
    expect(list.getAllByText(/Chương \d+/).length).toBeGreaterThanOrEqual(12);
  });

  it('báo lỗi khi không tải được workspace, không ghi nhầm series', async () => {
    vi.mocked(workspaceService.fetchMyWorkspaces).mockRejectedValue(new Error('x'));
    renderView();
    expect(await screen.findByTestId('writer-dashboard-error')).toBeTruthy();
    expect(screen.queryByTestId('writer-series')).toBeNull();
  });

  it('người không phải Writer được chuyển về /my-work', async () => {
    vi.mocked(workspaceService.fetchMyWorkspaces).mockResolvedValue([
      { id: 'w1', isOwner: false, currentUserRole: 'Artist' } as any,
    ]);
    renderView();
    expect(await screen.findByText('my-work')).toBeTruthy();
  });

  it('dữ liệu cũ nói chưa phải Writer thì chờ tải lại, không đẩy sang /my-work', async () => {
    const client = new QueryClient();
    client.setQueryData(
      ['workspaces', 'mine', 'strict'],
      [{ id: 'w1', isOwner: false, currentUserRole: 'Artist' }],
      { updatedAt: 1 },
    );
    renderView('/writer', client);
    expect(await screen.findByTestId('writer-series')).toBeTruthy();
    expect(screen.queryByText('my-work')).toBeNull();
  });

  it('chương đang chờ duyệt không đẩy chương đang viết khỏi các dòng đầu', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue(
      work([
        ...Array.from({ length: 9 }, (_, i) => ({
          ...lot(`r${i}`, 'WRITER', i + 10, 'Submitted'),
          dueDate: '2026-01-01T00:00:00Z',
        })),
        lot('draft', 'WRITER', 3),
      ]),
    );
    renderView();
    expect(
      await within(screen.getByTestId('writer-work')).findByText(/Chương 3(?!\d)/),
    ).toBeTruthy();
  });
});
