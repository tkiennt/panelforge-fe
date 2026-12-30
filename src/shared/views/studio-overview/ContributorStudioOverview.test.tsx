import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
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
  myWorkTypes: ['Artwork'],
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
    expect(within(s1).getByTestId('studio-series-role-s1')).toHaveTextContent(
      /Artist|H(ọa|oạ) sĩ/i,
    );
    expect(within(s2).getByTestId('studio-series-role-s2')).not.toHaveTextContent(
      /Artist|H(ọa|oạ) sĩ/i,
    );
    expect(within(s1).getByTestId('studio-series-bar-s1')).toBeInTheDocument();
    // Role chips left the header: each series row already names the role held there.
    expect(screen.queryByTestId('studio-my-roles')).toBeNull();

    // Only this studio's work is counted; the list itself lives on /my-work, not here
    expect(await screen.findByText('2 việc cần bạn')).toBeInTheDocument();
    expect(screen.getByTestId('studio-open-my-work')).toHaveTextContent('Việc của tôi');
    expect(screen.queryByTestId('my-todo-lot-a')).toBeNull();
    expect(screen.queryByTestId('my-todo-states')).toBeNull();
    // Not an Editor anywhere here: no review block
    expect(screen.queryByTestId('studio-awaiting-review')).toBeNull();
  });

  it('does not repeat /my-work: no todo list, status band or deadlines, one link instead', async () => {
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
    const link = await screen.findByTestId('studio-open-my-work');
    await waitFor(() => expect(screen.getByText('10 việc cần bạn')).toBeInTheDocument());
    expect(link).toHaveAttribute('href', '/workspaces/w1/my-work');
    expect(screen.queryByTestId(/^my-todo-lot-/)).toBeNull();
    expect(screen.queryByTestId('my-todo-states')).toBeNull();
    expect(screen.queryByTestId('studio-upcoming')).toBeNull();
    expect(screen.getByTestId('studio-my-series')).toBeInTheDocument();
    // Stats strip removed so total isn't repeated; subtitle omits zero overdue/soon counts
    expect(screen.queryByTestId('studio-band')).toBeNull();
    expect(screen.queryByText(/quá hạn|trong 7 ngày/i)).toBeNull();
    expect(screen.getByTestId('studio-next-tasks')).toBeInTheDocument();
  });

  it('shows overdue and due-in-7-days counts in the subtitle only when above zero', async () => {
    const yesterday = new Date(Date.now() - 86_400_000).toISOString();
    const inThreeDays = new Date(Date.now() + 3 * 86_400_000).toISOString();
    vi.mocked(assignmentService.getMyWork).mockResolvedValue([
      {
        workspaceId: 'w1',
        workspaceName: 'Alpha Studio',
        lots: [
          { ...lot('late', 'ARTIST', 's1', ['ReworkRequired'], yesterday), isOverdue: true },
          lot('soon', 'ARTIST', 's1', ['InProgress'], inThreeDays),
        ],
        reviewQueue: [],
      },
    ] as any);
    vi.mocked(seriesService.getMySeries).mockResolvedValue([series({})]);
    renderOverview();
    expect(
      await screen.findByText(/2 việc cần bạn.*1 quá hạn.*1 trong 7 ngày/),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('studio-band')).toBeNull();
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
      series({ seriesId: 's2', title: 'Trăng Giấy', myRole: 'Editor', myWorkTypes: ['Review'] }),
    ]);
    renderOverview();
    const block = await screen.findByTestId('studio-awaiting-review');
    expect(block).toHaveTextContent('1 ô đang chờ bạn duyệt.');
  });

  it('B4: a member holding Script + Review in one series gets the review block', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue([]);
    vi.mocked(seriesService.getMySeries).mockResolvedValue([
      series({ myRole: 'Writer', myWorkTypes: ['Script', 'Review'] }),
    ]);
    renderOverview();
    const block = await screen.findByTestId('studio-awaiting-review');
    expect(block).toHaveTextContent('Không có ô nào chờ bạn duyệt.');
  });

  it('shows error states with retry and an empty series state', async () => {
    vi.mocked(assignmentService.getMyWork).mockRejectedValue(new Error('Network error'));
    vi.mocked(seriesService.getMySeries).mockResolvedValue([]);
    renderOverview();
    expect(await screen.findByTestId('studio-todos-error')).toHaveTextContent('Network error');
    expect(screen.queryByTestId('my-todo-states')).toBeNull();
    expect(
      await screen.findByText('Bạn chưa tham gia Series nào ở studio này'),
    ).toBeInTheDocument();
  });

  it('B6: a member with no series and no work sees one waiting state', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue([]);
    vi.mocked(seriesService.getMySeries).mockResolvedValue([]);
    renderOverview();
    expect(await screen.findByTestId('studio-unassigned')).toHaveTextContent(
      'Bạn chưa được phân công vào Series nào',
    );
    expect(screen.queryByTestId('studio-next-tasks')).toBeNull();
    expect(screen.queryByTestId('studio-my-series')).toBeNull();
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
        myWorkTypes: ['Script'],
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
