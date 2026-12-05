import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MyWorkHubView } from './MyWorkHubView';
import { flattenMyWork, lotHref } from './myWorkItems';
import { assignmentService } from '@/services/assignment.service';
import { panelService } from '@/services/panel.service';
import { chapterEditionService, type EditionTaskDto } from '@/services/chapter-edition.service';

vi.mock('@/services/assignment.service', () => ({ assignmentService: { getMyWork: vi.fn() } }));
vi.mock('@/services/panel.service', () => ({
  panelService: { getPanelsByPage: vi.fn().mockResolvedValue([]) },
}));
vi.mock('@/services/chapter-edition.service', () => ({
  chapterEditionService: { getMyEditionTasks: vi.fn().mockResolvedValue([]) },
}));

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
    tasks: statuses.map((status, i) => ({ id: `${id}-t${i}`, pageNumber: i + 1, status })),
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
  it('shows the studio directory header with a way back to the studio list and logout', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue([]);
    const onLogout = vi.fn();
    render(
      <MemoryRouter>
        <MyWorkHubView currentUser={{ name: 'Alex Producer', role: 'USER' }} onLogout={onLogout} />
      </MemoryRouter>,
    );
    expect(await screen.findByRole('link', { name: 'Danh sách studio' })).toHaveAttribute(
      'href',
      '/workspaces',
    );
    expect(screen.getByText('Alex Producer')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Đăng xuất|Log out|Logout/i }));
    expect(onLogout).toHaveBeenCalled();
  });

  it('lists work across studios and filters by studio SegTabs when >= 2 studios', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue(studios);
    render(
      <MemoryRouter>
        <MyWorkHubView />
      </MemoryRouter>,
    );
    expect(await screen.findByTestId('my-work-item-lot-a')).toBeInTheDocument();
    expect(screen.getByTestId('my-work-item-lot-c')).toBeInTheDocument();

    expect(screen.getByRole('tab', { name: /Tất cả studio/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /GG/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Moonlight/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Moonlight/ }));
    expect(screen.queryByTestId('my-work-item-lot-a')).toBeNull();
    expect(screen.getByTestId('my-work-item-lot-c')).toBeInTheDocument();

    expect(screen.getByTestId('my-work-bucket-toReview')).toHaveTextContent(/^Cần duyệt/);
    fireEvent.click(screen.getByTestId('my-work-bucket-toReview'));
    expect(screen.queryByTestId('my-work-item-review-rv1')).toBeNull();
  });

  it('does not show studio filter tabs when there is only 1 studio', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue([studios[0]]);
    render(
      <MemoryRouter>
        <MyWorkHubView />
      </MemoryRouter>,
    );
    expect(await screen.findByTestId('my-work-item-lot-a')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Tất cả studio/ })).toBeNull();
    expect(screen.queryByRole('tab', { name: /GG/ })).toBeNull();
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

    render(
      <MemoryRouter>
        <MyWorkHubView />
      </MemoryRouter>,
    );

    const task1 = await screen.findByTestId('my-translation-task-ed1');
    expect(task1).toHaveTextContent('GG');
    expect(screen.getByTestId('my-translation-task-ed2')).toHaveTextContent('Moonlight');

    fireEvent.click(screen.getByRole('tab', { name: /Moonlight/ }));
    expect(screen.queryByTestId('my-translation-task-ed1')).toBeNull();
    expect(screen.getByTestId('my-translation-task-ed2')).toBeInTheDocument();
  });

  it('shows error banner with retry button when loading edition tasks fails', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue(studios);
    vi.mocked(chapterEditionService.getMyEditionTasks).mockRejectedValueOnce(
      new Error('Edition load failed'),
    );

    render(
      <MemoryRouter>
        <MyWorkHubView />
      </MemoryRouter>,
    );

    expect(await screen.findByTestId('edition-tasks-error')).toHaveTextContent(
      'Edition load failed',
    );
    expect(screen.getByRole('button', { name: /Thử lại|Retry/i })).toBeInTheDocument();
  });

  it('shows empty state with retry button when loading main work fails', async () => {
    vi.mocked(assignmentService.getMyWork).mockRejectedValueOnce(new Error('Network error'));

    render(
      <MemoryRouter>
        <MyWorkHubView />
      </MemoryRouter>,
    );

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

    render(
      <MemoryRouter>
        <MyWorkHubView />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByTestId('my-work-bucket-rework'));
    await waitFor(() => {
      expect(screen.getByTestId('my-work-flagged-panels-lot-lot-flagged')).toHaveTextContent('Panel 2, 4');
    });
  });
});
