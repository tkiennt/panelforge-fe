import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MyWorkHubView } from './MyWorkHubView';
import { flattenMyWork, lotHref } from './myWorkItems';
import { assignmentService } from '@/services/assignment.service';
import { panelService } from '@/services/panel.service';

vi.mock('@/services/assignment.service', () => ({ assignmentService: { getMyWork: vi.fn() } }));
vi.mock('@/services/panel.service', () => ({
  panelService: { getPanelsByPage: vi.fn().mockResolvedValue([]) },
}));
vi.mock('@/services/chapter-edition.service', () => ({
  chapterEditionService: { getMyEditionTasks: vi.fn().mockResolvedValue([]) },
}));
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
    expect(await screen.findByRole('link', { name: /Workspaces/ })).toHaveAttribute(
      'href',
      '/workspaces',
    );
    expect(screen.getByText('Alex Producer')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Đăng xuất|Log out|Logout/i }));
    expect(onLogout).toHaveBeenCalled();
  });

  it('lists work across studios and filters by studio', async () => {
    vi.mocked(assignmentService.getMyWork).mockResolvedValue(studios);
    render(
      <MemoryRouter>
        <MyWorkHubView />
      </MemoryRouter>,
    );
    expect(await screen.findByTestId('my-work-item-lot-a')).toBeInTheDocument();
    expect(screen.getByTestId('my-work-item-lot-c')).toBeInTheDocument();

    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'w2' } });
    expect(screen.queryByTestId('my-work-item-lot-a')).toBeNull();
    expect(screen.getByTestId('my-work-item-lot-c')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('my-work-bucket-toReview'));
    expect(screen.queryByTestId('my-work-item-review-rv1')).toBeNull(); // đang lọc Studio Moonlight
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
    expect(await screen.findByTestId('my-work-flagged-panels-lot-lot-flagged')).toHaveTextContent(
      'Panel 2, 4',
    );
  });
});
