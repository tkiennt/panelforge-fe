import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ContributorStudioOverview } from './ContributorStudioOverview';
import { assignmentService } from '@/services/assignment.service';
import { seriesService, type MySeriesDto } from '@/services/series.service';

vi.mock('@/services/chapter-edition.service', () => ({
  chapterEditionService: { getMyEditionTasks: vi.fn().mockResolvedValue([]) },
}));
vi.mock('@/services/assignment.service', () => ({ assignmentService: { getMyWork: vi.fn() } }));
vi.mock('@/services/series.service', () => ({ seriesService: { getMySeries: vi.fn() } }));
vi.mock('@/shared/components/AuthenticatedImage', () => ({
  AuthenticatedImage: () => <img alt='' />,
}));

const lot = (id: string, role: string, seriesId: string, statuses: string[], dueDate?: string) =>
  ({
    id,
    seriesId,
    seriesTitle: seriesId === 's1' ? 'Kiếm Sĩ Mực' : 'Trăng Giấy',
    chapterId: `c-${id}`,
    chapterNumber: 1,
    stageName: role === 'LETTERER' ? 'Letter' : 'Ink',
    assignedRole: role,
    status: 'Active',
    isOverdue: false,
    dueDate,
    tasks: statuses.map((status, i) => ({
      id: `${id}-t${i}`,
      pageNumber: i + 1,
      status,
      isStartable: status === 'Assigned',
    })),
  }) as any;

const series = (over: Partial<MySeriesDto>): MySeriesDto => ({
  workspaceId: 'w1',
  workspaceName: 'Alpha Studio',
  seriesId: 's1',
  title: 'Kiếm Sĩ Mực',
  coverUrl: null,
  myRole: 'Artist',
  isCompleted: false,
  chaptersInProduction: 1,
  myCells: { done: 1, pendingReview: 2, inProgress: 1, rework: 1, notStarted: 2, total: 7 },
  nextDueDate: '2026-12-10T00:00:00Z',
  ...over,
});

const renderOverview = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/workspaces/w1']}>
        <ContributorStudioOverview workspaceId='w1' />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe('ContributorStudioOverview (CTR-03 cấp 2)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows both series with the role held in each, plus my-part bar and merged role chips', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue([
      {
        workspaceId: 'w1',
        workspaceName: 'Alpha Studio',
        lots: [
          lot('a', 'ARTIST', 's1', ['ReworkRequired']),
          lot('b', 'LETTERER', 's2', ['Assigned']),
        ],
        reviewQueue: [],
      },
      {
        workspaceId: 'w2',
        workspaceName: 'Other',
        lots: [lot('z', 'ARTIST', 's1', ['InProgress'])],
        reviewQueue: [],
      },
    ] as any);
    vi.mocked(seriesService.getMySeries).mockResolvedValue([
      series({}),
      series({
        seriesId: 's2',
        title: 'Trăng Giấy',
        myRole: 'Letterer',
        myCells: { done: 1, pendingReview: 0, inProgress: 0, rework: 0, notStarted: 0, total: 1 },
        nextDueDate: null,
      }),
    ]);
    renderOverview();

    expect(seriesService.getMySeries).toHaveBeenCalledWith('w1');
    const s1 = await screen.findByTestId('studio-series-s1');
    const s2 = screen.getByTestId('studio-series-s2');
    expect(within(s1).getByTestId('studio-series-role-s1')).toHaveTextContent(/Artist|H(ọa|oạ) sĩ/i);
    expect(within(s2).getByTestId('studio-series-role-s2')).not.toHaveTextContent(/Artist|H(ọa|oạ) sĩ/i);
    expect(within(s1).getByTestId('stage-stack-track')).toBeInTheDocument();
    expect(screen.getByTestId('studio-my-roles').textContent?.match(/\(1 series\)/g)).toHaveLength(2);

    // Only this studio's work, counted like the sidebar
    expect(await screen.findByTestId('my-todo-lot-a')).toBeInTheDocument();
    expect(screen.getByTestId('my-todo-lot-b')).toBeInTheDocument();
    expect(screen.queryByTestId('my-todo-lot-z')).toBeNull();
    expect(screen.getByText('2 việc cần bạn')).toBeInTheDocument();
    expect(screen.getByTestId('my-todo-state-rework')).toHaveTextContent('1');
    expect(screen.getByTestId('my-todo-state-ready')).toHaveTextContent('1');
    // Not an Editor anywhere here: no review block
    expect(screen.queryByTestId('studio-awaiting-review')).toBeNull();
  });

  it('caps the todo list and links to the full studio work list with the status filter', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue([
      {
        workspaceId: 'w1',
        workspaceName: 'Alpha Studio',
        lots: Array.from({ length: 10 }, (_, i) => lot(`l${i}`, 'ARTIST', 's1', ['InProgress'])),
        reviewQueue: [],
      },
    ] as any);
    vi.mocked(seriesService.getMySeries).mockResolvedValue([series({})]);
    renderOverview();
    await screen.findByTestId('my-todo-lot-l0');
    expect(screen.getAllByTestId(/^my-todo-lot-/)).toHaveLength(5);
    fireEvent.click(screen.getByTestId('my-todo-state-inProgress'));
    expect(screen.getByTestId('my-todo-state-inProgress')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('studio-todos-see-all')).toHaveAttribute(
      'href',
      '/workspaces/w1/my-work?state=inProgress',
    );
  });

  it('Q3: an Editor in one series gets a "waiting for your review" block to the review queue', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue([
      {
        workspaceId: 'w1',
        workspaceName: 'Alpha Studio',
        lots: [lot('a', 'ARTIST', 's1', ['InProgress'])],
        reviewQueue: [
          {
            taskId: 'r1',
            seriesId: 's2',
            seriesTitle: 'Trăng Giấy',
            chapterId: 'c2',
            chapterNumber: 2,
            stageName: 'Ink',
            pageNumber: 3,
            status: 'Submitted',
          },
        ],
      },
    ] as any);
    vi.mocked(seriesService.getMySeries).mockResolvedValue([
      series({}),
      series({ seriesId: 's2', title: 'Trăng Giấy', myRole: 'Editor' }),
    ]);
    renderOverview();
    const block = await screen.findByTestId('studio-awaiting-review');
    expect(block).toHaveTextContent('1 ô đang chờ bạn duyệt.');
  });

  it('shows error states with retry and an empty series state', async () => {
    vi.mocked(assignmentService.getMyWork).mockRejectedValue(new Error('Network error'));
    vi.mocked(seriesService.getMySeries).mockResolvedValue([]);
    renderOverview();
    expect(await screen.findByTestId('studio-todos-error')).toHaveTextContent('Network error');
    expect(screen.queryByTestId('my-todo-states')).toBeNull();
    expect(
      await screen.findByText('Bạn chưa tham gia series nào ở studio này'),
    ).toBeInTheDocument();
    // No deadlines at all: the block is hidden
    expect(screen.queryByTestId('studio-upcoming')).toBeNull();
  });

  it('TASK-77.3: counts Writer script todos in Series của tôi when myCells.total is 0', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue([
      {
        workspaceId: 'w1',
        workspaceName: 'Studio A',
        lots: [],
        reviewQueue: [],
        scriptChapters: [
          {
            seriesId: 'ser-w',
            seriesTitle: 'Writer Series',
            chapterId: 'ch-1',
            chapterNumber: 1,
            dueDate: '2026-12-20T00:00:00Z',
            status: 'Draft',
          },
        ],
      },
    ]);
    vi.mocked(seriesService.getMySeries).mockResolvedValue([
      series({
        seriesId: 'ser-w',
        title: 'Writer Series',
        myRole: 'WRITER',
        chaptersInProduction: 0,
        myCells: { total: 0, notStarted: 0, inProgress: 0, pendingReview: 0, rework: 0, done: 0 },
        nextDueDate: null,
      }),
    ]);

    renderOverview();
    const row = await screen.findByTestId('studio-series-ser-w');
    expect(row).not.toHaveTextContent('Chưa có việc');
    expect(row).toHaveTextContent('Hạn 20/12/2026');
  });
});
