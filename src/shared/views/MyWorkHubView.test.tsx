import { describe, expect, it, vi } from 'vitest';
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MyWorkHubView } from './MyWorkHubView';
import { flattenMyWork, lotHref } from './myWorkItems';
import { assignmentService } from '@/services/assignment.service';
import { panelService } from '@/services/panel.service';
import { chapterEditionService, type EditionTaskDto } from '@/services/chapter-edition.service';
import { seriesService } from '@/services/series.service';
import { notificationService } from '@/services/notification.service';
import { bibleCell } from '@/test/bibleCells';
import { bibleService } from '@/services/bible.service';

vi.mock('@/services/assignment.service', () => ({ assignmentService: { getMyWork: vi.fn() } }));
vi.mock('@/services/panel.service', () => ({
  panelService: { getPanelsByPage: vi.fn().mockResolvedValue([]) },
}));
vi.mock('@/services/chapter-edition.service', () => ({
  chapterEditionService: { getMyEditionTasks: vi.fn().mockResolvedValue([]) },
}));
vi.mock('@/services/series.service', () => ({
  seriesService: { getMySeries: vi.fn().mockResolvedValue([]) },
}));
vi.mock('@/services/notification.service', () => ({
  notificationService: {
    getNotifications: vi
      .fn()
      .mockResolvedValue({ items: [], totalCount: 0, unreadCount: 0, pageIndex: 1, pageSize: 5 }),
    markAsRead: vi.fn().mockResolvedValue(0),
  },
}));

const renderHub = (path = '/my-work', props: { workspaceId?: string } = {}) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <MyWorkHubView {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

const lot = (id: string, role: string, statuses: string[]) =>
  ({
    id,
    seriesId: 's1',
    seriesTitle: 'Brainrot',
    chapterId: 'c1',
    chapterNumber: 2,
    stageName: role === 'WRITER' ? 'Script' : 'Pencil',
    assignedRole: role,
    status: 'Active',
    isOverdue: false,
    tasks: statuses.map((status, i) => ({
      id: `${id}-t${i}`,
      pageNumber: i + 1,
      status,
      isStartable: status === 'Assigned',
    })),
  }) as any;

const studios = [
  {
    workspaceId: 'w1',
    workspaceName: 'GG',
    lots: [lot('a', 'ARTIST', ['InProgress']), lot('b', 'ARTIST', ['ReworkRequired'])],
    reviewQueue: [
      {
        taskId: 'rv1',
        seriesId: 's1',
        seriesTitle: 'Brainrot',
        chapterId: 'c1',
        chapterNumber: 2,
        stageName: 'Color',
        pageNumber: 3,
        status: 'Submitted',
      },
    ],
  },
  {
    workspaceId: 'w2',
    workspaceName: 'Moonlight',
    lots: [lot('c', 'WRITER', ['Assigned'])],
    reviewQueue: [],
  },
] as any;

describe('MyWorkHubView helpers', () => {
  it('groups lots into in-progress / needs-fixes and review items into to-review', () => {
    const items = flattenMyWork(studios);
    expect(items.map((i) => [i.key, i.bucket])).toEqual([
      ['lot-a', 'inProgress'],
      ['lot-b', 'rework'],
      ['review-rv1', 'toReview'],
      ['lot-c', 'inProgress'],
    ]);
  });

  it('opens the desk that matches the role', () => {
    expect(lotHref('w1', lot('a', 'ARTIST', ['InProgress']))).toContain(
      '/workspaces/w1/series/s1/artist/desk',
    );
    expect(lotHref('w2', lot('c', 'WRITER', ['Assigned']))).toContain(
      '/workspaces/w2/series/s1/script/editor',
    );
    const lettererHref = lotHref('w1', lot('d', 'LETTERER', ['Assigned']));
    expect(lettererHref).toContain('/workspaces/w1/series/s1/letterer/desk');
    expect(lettererHref).toContain('chapter=c1');
    expect(lettererHref).toContain('page=1');
  });
});

describe('MyWorkHubView', () => {
  it('renders inside the app shell without its own directory header (CTR-09)', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue([]);
    renderHub();
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Đăng xuất|Log out|Logout/i })).toBeNull();
  });

  it('lists work across studios, names each studio and filters from the studio panel', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue(studios);
    renderHub();
    expect(await screen.findByTestId('my-todo-lot-a')).toBeInTheDocument();
    expect(screen.getByTestId('my-todo-lot-c')).toBeInTheDocument();
    expect(screen.getByTestId('my-todo-studio-lot-c')).toHaveTextContent('Moonlight');

    expect(await screen.findByTestId('my-studio-all')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('my-studio-filter-w1')).toHaveTextContent('GG');

    fireEvent.click(await screen.findByTestId('my-studio-filter-w2'));
    expect(screen.queryByTestId('my-todo-lot-a')).toBeNull();
    expect(screen.getByTestId('my-todo-lot-c')).toBeInTheDocument();
  });

  it('counts deadlines through day six and respects the studio filter', async () => {
    const next = (days: number) => {
      const date = new Date();
      date.setDate(date.getDate() + days);
      return date.toISOString();
    };
    const tasks = structuredClone(studios);
    tasks[0].lots[0].dueDate = next(6);
    tasks[0].lots[1].dueDate = next(7);
    tasks[1].lots[0].dueDate = next(-1);
    vi.mocked(assignmentService.getMyWork).mockResolvedValue(tasks);
    renderHub();
    expect(await screen.findByTestId('my-todo-lot-a')).toBeInTheDocument();
    fireEvent.click(await screen.findByTestId('my-studio-filter-w2'));
    expect(screen.queryByTestId('my-todo-lot-a')).toBeNull();
    expect(screen.getByTestId('my-todo-lot-c')).toBeInTheDocument();
  });

  it('filters the list by deadline group from the deadline panel', async () => {
    const tasks = structuredClone(studios);
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    tasks[1].lots[0].dueDate = yesterday.toISOString();
    vi.mocked(assignmentService.getMyWork).mockResolvedValue(tasks);
    renderHub();
    expect(await screen.findByTestId('my-todo-lot-a')).toBeInTheDocument();
    const overdue = screen.getByTestId('my-due-overdue');
    expect(overdue).toHaveTextContent('1');
    fireEvent.click(overdue);
    expect(screen.queryByTestId('my-todo-lot-a')).toBeNull();
    expect(screen.getByTestId('my-todo-lot-c')).toBeInTheDocument();
    fireEvent.click(overdue);
    expect(screen.getByTestId('my-todo-lot-a')).toBeInTheDocument();
  });

  it('filters the list by a day picked on the deadline calendar', async () => {
    const tasks = structuredClone(studios);
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    tasks[1].lots[0].dueDate = today.toISOString();
    vi.mocked(assignmentService.getMyWork).mockResolvedValue(tasks);
    renderHub();
    expect(await screen.findByTestId('my-todo-lot-a')).toBeInTheDocument();
    const pad = (n: number) => String(n).padStart(2, '0');
    const key = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    const day = screen.getByTestId(`my-due-day-${key}`);
    expect(day.querySelector('[data-tone]')?.getAttribute('data-tone')).toBe('soon');
    fireEvent.click(day);
    expect(screen.queryByTestId('my-todo-lot-a')).toBeNull();
    expect(screen.getByTestId('my-todo-lot-c')).toBeInTheDocument();
    fireEvent.click(day);
    expect(screen.getByTestId('my-todo-lot-a')).toBeInTheDocument();
  });

  it('CUX-08: status tabs split every task once and filter the list; the first task is flagged', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue(studios);
    renderHub();
    expect(await screen.findByTestId('my-todo-lot-a')).toBeInTheDocument();
    expect(screen.queryByTestId('my-todo-kpis')).toBeNull();
    // Rework comes first when nothing is overdue.
    expect(screen.getByTestId('my-work-focus-flag')).toBeInTheDocument();
    // 0-count state ("waiting") is hidden when not selected.
    expect(screen.queryByTestId('my-todo-state-waiting')).toBeNull();
    const counts = ['rework', 'inProgress', 'ready'].map((state) =>
      Number(screen.getByTestId(`my-todo-state-${state}`).textContent?.match(/\d+/)?.[0]),
    );
    expect(counts).toEqual([1, 1, 2]);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(4);
    const rework = screen.getByTestId('my-todo-state-rework');
    fireEvent.click(rework);
    expect(rework).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('my-todo-lot-b')).toBeInTheDocument();
    expect(screen.queryByTestId('my-todo-lot-a')).toBeNull();
    expect(screen.queryByTestId('my-todo-review-rv1')).toBeNull();
    expect(screen.queryByTestId('my-work-focus-flag')).toBeNull();
  });

  it('keeps a 0-count state tab visible when it is selected via URL', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue(studios);
    renderHub('/my-work?state=waiting');
    const waiting = await screen.findByTestId('my-todo-state-waiting');
    expect(waiting).toHaveAttribute('aria-pressed', 'true');
    expect(waiting).toHaveTextContent('0');
  });

  it('CUX-08: one chapter card lists each stage with its own status and action', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue(studios);
    renderHub();
    // Rework sorts first, so lot b opens the card and lot a is the second line.
    const card = await screen.findByTestId('my-todo-lot-b');
    expect(within(card).getByTestId('my-todo-line-lot-b')).toHaveTextContent('Cần sửa');
    expect(within(card).getByTestId('my-todo-lot-a')).toHaveTextContent('Đang làm');
    expect(within(card).getByTestId('my-todo-open-lot-a')).toHaveTextContent('Làm tiếp');
    expect(within(card).getByTestId('my-todo-open-lot-b')).toHaveTextContent('Sửa');
  });

  it('CTR-03: shows work once and my studios with merged roles; notifications stay in the bell', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue(studios);
    vi.mocked(notificationService.getNotifications).mockResolvedValueOnce({
      items: [
        {
          id: 'n1',
          type: 'AssignmentReworkRequired',
          title: 'Cần sửa trang 3',
          message: 'Editor trả Ink chương 2',
          createdAt: '2026-12-05T00:00:00Z',
        },
      ],
      totalCount: 1,
      unreadCount: 1,
      pageIndex: 1,
      pageSize: 5,
    } as any);
    vi.mocked(seriesService.getMySeries).mockResolvedValueOnce([
      {
        workspaceId: 'w1',
        workspaceName: 'GG',
        seriesId: 's1',
        title: 'Brainrot',
        coverUrl: null,
        myRole: 'Artist',
        isCompleted: false,
        chaptersInProduction: 1,
        myCells: { done: 0, pendingReview: 0, inProgress: 1, rework: 1, notStarted: 0, total: 2 },
        nextDueDate: null,
        myWorkTypes: ['Artwork'],
      },
      {
        workspaceId: 'w1',
        workspaceName: 'GG',
        seriesId: 's9',
        title: 'Trăng Giấy',
        coverUrl: null,
        myRole: 'Editor',
        isCompleted: false,
        chaptersInProduction: 1,
        myCells: { done: 0, pendingReview: 0, inProgress: 0, rework: 0, notStarted: 0, total: 0 },
        nextDueDate: null,
        myWorkTypes: ['Review'],
      },
      {
        workspaceId: 'w2',
        workspaceName: 'Moonlight',
        seriesId: 's2',
        title: 'Moon',
        coverUrl: null,
        myRole: 'Writer',
        isCompleted: false,
        chaptersInProduction: 0,
        myCells: { done: 0, pendingReview: 0, inProgress: 0, rework: 0, notStarted: 0, total: 0 },
        nextDueDate: null,
        myWorkTypes: ['Script'],
      },
    ]);
    renderHub();
    const panel = await screen.findByTestId('my-work-list');
    await within(panel).findByTestId('my-todo-open-lot-a');
    expect(within(panel).getAllByTestId('my-todo-open-lot-a')).toHaveLength(1);
    expect(screen.getByTestId('my-work-focus-flag')).toBeInTheDocument();
    expect(screen.queryByTestId('unread-notification-n1')).not.toBeInTheDocument();
    const gg = await screen.findByTestId('my-studio-w1');
    expect(gg).toHaveTextContent('GG');
    // One chip per role held in that studio; the count shows only above one series
    expect(gg).not.toHaveTextContent('×1');
    expect(gg).toHaveTextContent('3 việc');
    expect(screen.getByTestId('my-studio-w2')).toHaveTextContent('1 việc');
  });

  it('names the filtered studio, hides the studio list and links back to all studios', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue(studios);
    renderHub('/my-work?studio=w2');
    expect(await screen.findByTestId('my-todo-lot-c')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Moonlight');
    expect(screen.queryByTestId('my-studios')).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'Tất cả studio' }));
    expect(await screen.findByTestId('my-todo-lot-a')).toBeInTheDocument();
    expect(screen.getByTestId('my-studios')).toBeInTheDocument();
  });

  it('shows a removable chip for a deadline filter that came from a link', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue(studios);
    renderHub('/my-work?due=week');
    fireEvent.click(await screen.findByTestId('my-work-clear-deadline'));
    expect(await screen.findByTestId('my-todo-lot-a')).toBeInTheDocument();
    expect(screen.queryByTestId('my-work-clear-deadline')).toBeNull();
  });

  it('shows the total on the "all" tab and switches to the board', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue(studios);
    renderHub();
    expect(await screen.findByTestId('my-todo-state-all')).toHaveTextContent('Tất cả4');
    fireEvent.click(screen.getByTestId('my-todo-state-rework'));
    expect(screen.queryByTestId('my-todo-lot-a')).toBeNull();
    fireEvent.click(screen.getByTestId('my-todo-state-all'));
    expect(screen.getByTestId('my-todo-lot-a')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('my-work-view'), { target: { value: 'board' } });
    expect(screen.getByTestId('my-work-board')).toBeInTheDocument();
  });

  it('CTR-03: hides notifications and studios inside one studio', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue(studios);
    renderHub('/workspaces/w1/my-work', { workspaceId: 'w1' });
    expect(await screen.findByTestId('my-todo-lot-a')).toBeInTheDocument();
    expect(screen.queryByTestId('my-todo-lot-c')).toBeNull();
    expect(screen.queryByTestId('my-studios')).toBeNull();
    expect(screen.queryByTestId('unread-notifications')).toBeNull();
    expect(notificationService.getNotifications).not.toHaveBeenCalledWith(true, 1, 5);
  });

  it('shows one-line empty message and full-width studio list when there is no work at all', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue([]);
    vi.mocked(seriesService.getMySeries).mockResolvedValueOnce([
      {
        workspaceId: 'w1',
        workspaceName: 'GG',
        seriesId: 's1',
        title: 'Brainrot',
        coverUrl: null,
        myRole: 'Producer',
        isCompleted: false,
        chaptersInProduction: 1,
        myCells: { done: 0, pendingReview: 0, inProgress: 0, rework: 0, notStarted: 0, total: 0 },
        nextDueDate: null,
        myWorkTypes: [],
      },
    ]);
    renderHub();
    expect(await screen.findByText('Bạn không có việc nào đang mở.')).toBeInTheDocument();
    const studioPanel = await screen.findByTestId('my-studios');
    expect(within(studioPanel).getByRole('button', { name: /Vào studio/ })).toBeInTheDocument();
    expect(screen.queryByTestId('my-due-summary')).toBeNull();
  });

  it('does not show studio filter list when there is only 1 studio with open work', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue([studios[0]]);
    renderHub();
    expect(await screen.findByTestId('my-todo-lot-a')).toBeInTheDocument();
    expect(screen.queryByTestId('my-studios')).toBeNull();
  });

  it('filters edition tasks by studio and shows studio name when >= 2 studios', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue(studios);
    const editionList: EditionTaskDto[] = [
      {
        editionId: 'ed1',
        chapterId: 'c1',
        chapterNumber: 2,
        chapterTitle: 'Ch2',
        seriesId: 's1',
        seriesTitle: 'Brainrot',
        workspaceId: 'w1',
        languageCode: 'en',
        originalLanguage: 'vi',
        status: 'Draft',
        isSourceOutdated: false,
        pageCount: 10,
        isLead: false,
        myPageNumbers: [1, 2, 3, 7],
      },
      {
        editionId: 'ed2',
        chapterId: 'c2',
        chapterNumber: 1,
        seriesId: 's2',
        seriesTitle: 'Moonlight Series',
        workspaceId: 'w2',
        languageCode: 'en',
        originalLanguage: 'vi',
        status: 'Draft',
        isSourceOutdated: false,
        pageCount: 5,
        isLead: false,
        myPageNumbers: [],
      },
    ];
    vi.mocked(chapterEditionService.getMyEditionTasks).mockResolvedValue(editionList);

    renderHub();

    const task1 = await screen.findByTestId('my-todo-edition-ed1');
    expect(task1).toHaveTextContent('GG');
    expect(screen.getByTestId('my-todo-edition-ed2')).toHaveTextContent('Moonlight');

    fireEvent.click(await screen.findByTestId('my-studio-filter-w2'));
    expect(screen.queryByTestId('my-todo-edition-ed1')).toBeNull();
    expect(screen.getByTestId('my-todo-edition-ed2')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: /Moonlight/ })).toBeInTheDocument();
  });

  it('shows error banner with retry button when loading edition tasks fails', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue(studios);
    vi.mocked(chapterEditionService.getMyEditionTasks).mockRejectedValueOnce(
      new Error('Edition load failed'),
    );

    renderHub();

    expect(await screen.findByTestId('edition-tasks-error')).toHaveTextContent(
      'Edition load failed',
    );
    expect(screen.getByRole('button', { name: /Thử lại|Retry/i })).toBeInTheDocument();
  });

  it('shows empty state with retry button when loading main work fails', async () => {
    vi.mocked(assignmentService.getMyWork).mockRejectedValueOnce(new Error('Network error'));

    renderHub();

    expect(await screen.findByText('Network error')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Thử lại|Retry/i })).toBeInTheDocument();
  });

  it('TASK-381.4: ghi số Panel cần sửa (vd Panel 2, 4) khi ô có flaggedPanelIds', async () => {
    vi.mocked(panelService.getPanelsByPage).mockResolvedValueOnce([
      { id: 'pnl-2', pageId: 'page-1', panelNumber: 2, readingOrder: 2 },
      { id: 'pnl-4', pageId: 'page-1', panelNumber: 4, readingOrder: 4 },
    ] as any);
    vi.mocked(assignmentService.getMyWork).mockResolvedValueOnce([
      {
        workspaceId: 'w1',
        workspaceName: 'GG',
        lots: [
          {
            id: 'lot-flagged',
            seriesId: 's1',
            seriesTitle: 'Brainrot',
            chapterId: 'c1',
            chapterNumber: 2,
            stageName: 'Pencil',
            assignedRole: 'ARTIST',
            status: 'Active',
            isOverdue: false,
            tasks: [
              {
                id: 'cell-1',
                pageId: 'page-1',
                pageNumber: 1,
                status: 'ReworkRequired',
                isStartable: true,
                isInputOutdated: false,
                flaggedPanelIds: ['pnl-4', 'pnl-2'],
              },
            ],
          },
        ],
        reviewQueue: [],
      },
    ] as any);

    renderHub();

    fireEvent.click(await screen.findByTestId('my-todo-state-rework'));
    await waitFor(() => {
      expect(screen.getByTestId('my-work-flagged-panels-lot-lot-flagged')).toHaveTextContent(
        'Panel 2, 4',
      );
    });
  });

  it('loads assigned Bible work for Artist series in the account-level tab', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue([]);
    vi.mocked(seriesService.getMySeries).mockResolvedValueOnce([
      {
        seriesId: 's1',
        workspaceId: 'w1',
        workspaceName: 'Toei Animation',
        title: 'Dragon Ball',
        myRole: 'Artist',
      },
      {
        seriesId: 's2',
        workspaceId: 'w1',
        workspaceName: 'Toei Animation',
        title: 'Another series',
        myRole: 'Editor',
      },
    ] as Awaited<ReturnType<typeof seriesService.getMySeries>>);
    const queue = vi.spyOn(bibleService, 'getBibleDesignQueue').mockResolvedValue([
      {
        entryId: 'goku',
        revisionId: 'r2',
        code: 'GOKU',
        name: 'Goku',
        stageName: 'Trưởng thành',
        category: 'Character',
        reviewStatus: 'ConceptSubmitted',
        assignedArtistUserId: 'artist-1',
        updatedAt: '2026-12-09T00:00:00Z',
      },
    ]);
    try {
      renderHub();
      fireEvent.change(await screen.findByTestId('my-work-kind'), { target: { value: 'bible' } });
      expect(
        await screen.findByRole('heading', { name: 'Goku · Trưởng thành' }),
      ).toBeInTheDocument();
      expect(screen.getByTestId('bible-assignment-studio-r2')).toHaveTextContent('Toei Animation');
      expect(screen.getByTestId('bible-assignment-series-r2')).toHaveTextContent('Dragon Ball');
      expect(queue).toHaveBeenCalledExactlyOnceWith('s1', {
        includeCompleted: true,
        assignedToMe: true,
      });
      expect(screen.getByRole('link', { name: 'Xem bản đã nộp' })).toHaveAttribute(
        'href',
        '/workspaces/w1/series/s1/bible?workbench=goku&revisionId=r2',
      );
    } finally {
      queue.mockRestore();
    }
  });

  it('TASK-44.3: hiện ô việc Bible của Artist, Editor, Writer xuyên studio, có chip Bible và mở đúng mục', async () => {
    vi.mocked(chapterEditionService.getMyEditionTasks).mockResolvedValue([]);
    vi.mocked(assignmentService.getMyWork).mockResolvedValue([
      {
        workspaceId: 'w1',
        workspaceName: 'GG',
        lots: [],
        reviewQueue: [],
        bibleCells: [
          bibleCell({
            workspaceId: 'w1',
            status: 'ReworkRequired',
            reworkFeedback: 'Tóc sai màu',
            assignedArtistUserId: 'artist-1',
          }),
          bibleCell({
            workspaceId: 'w1',
            entryId: 'unassigned',
            revisionId: 'r4',
            assignedArtistUserId: null,
          }),
          bibleCell({
            workspaceId: 'w1',
            kind: 'EditorLock',
            entryId: 'e2',
            revisionId: 'r2',
            entryName: 'Vegeta',
            status: 'ConceptSubmitted',
          }),
        ],
      },
      {
        workspaceId: 'w2',
        workspaceName: 'Moonlight',
        lots: [],
        reviewQueue: [],
        bibleCells: [
          bibleCell({
            workspaceId: 'w2',
            kind: 'WriterComplete',
            entryId: 'e3',
            revisionId: null,
            entryName: 'NARUTO',
            status: null,
          }),
        ],
      },
    ] as any);
    renderHub();
    const artist = await screen.findByTestId('my-todo-bible-ArtistDesign-b1-r1');
    expect(artist).toHaveTextContent('Cần vẽ concept');
    expect(screen.getByTestId('my-todo-bible-ArtistDesign-unassigned-r4')).toHaveTextContent(
      'Cần vẽ concept',
    );
    expect(screen.getByTestId('my-todo-note-bible-ArtistDesign-b1-r1')).toHaveTextContent(
      'Tóc sai màu',
    );
    expect(screen.getByTestId('my-todo-bible-chip-bible-ArtistDesign-b1-r1')).toHaveTextContent(
      'Bible',
    );
    expect(screen.getByTestId('my-todo-bible-EditorLock-e2-r2')).toHaveTextContent(
      'Chờ khoá Canon',
    );
    expect(screen.getByTestId('my-todo-bible-WriterComplete-e3-stub')).toHaveTextContent(
      'Hoàn thiện mục nháp',
    );
    fireEvent.click(screen.getByTestId('my-todo-open-bible-EditorLock-e2-r2'));
  });

  it('TASK-77.2: shows waiting status without start button and counts blocked lots as waiting', async () => {
    const blockedLot = {
      id: 'blocked-1',
      seriesId: 's1',
      seriesTitle: 'Dragonball',
      chapterId: 'c7',
      chapterNumber: 7,
      stageName: 'Ink',
      assignedRole: 'ARTIST',
      status: 'Active',
      isOverdue: false,
      tasks: [{ id: 't-blocked', pageNumber: 1, status: 'Assigned', isStartable: false }],
    };
    vi.mocked(assignmentService.getMyWork).mockResolvedValue([
      {
        workspaceId: 'w1',
        workspaceName: 'GG',
        lots: [lot('a', 'ARTIST', ['InProgress']), blockedLot as any],
        reviewQueue: [],
      },
    ]);
    renderHub();
    expect(await screen.findByTestId('my-todo-state-waiting')).toHaveTextContent('1');
    const blockedRow = screen.getByTestId('my-todo-lot-blocked-1');
    expect(blockedRow).toHaveTextContent('Đang chờ');
    expect(within(blockedRow).getByTestId('my-todo-open-lot-blocked-1')).toHaveTextContent('Xem');
  });
});
