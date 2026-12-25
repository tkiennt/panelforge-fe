import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from 'react-router-dom';
import { assignmentService } from '@/services/assignment.service';
import { chapterService } from '@/services/chapter.service';
import { seriesService } from '@/services/series.service';
import { workspaceService } from '@/services/workspace.service';
import { StudioBoardView } from './StudioBoardView';

vi.mock('@/shared/features/task-board/TaskBoard', () => ({
  TaskBoard: ({ headerActions }: { headerActions: React.ReactNode }) => (
    <div data-testid='task-board'>{headerActions}</div>
  ),
}));

const chapter = (id: string, over: object) => ({
  id,
  chapterNumber: 1,
  title: id,
  status: 'PreProduction',
  pagesCount: 18,
  ...over,
});

describe('StudioBoardView', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(seriesService, 'fetchSeriesList').mockResolvedValue([
      { id: 's1', title: 'Gió Qua Phố Cổ' },
      { id: 's2', title: 'Mùa Gió Chướng' },
    ] as never);
    vi.spyOn(chapterService, 'getChaptersBySeries').mockImplementation(
      async (id) =>
        ({
          totalPages: 1,
          items:
            id === 's1'
              ? [
                  chapter('pre', { title: 'Đường phố', chapterNumber: 12 }),
                  chapter('done', { status: 'ChapterApproved' }),
                ]
              : [chapter('other', { scriptStatus: 'InReview' })],
        }) as never,
    );
    vi.spyOn(seriesService, 'getSeriesProgress').mockImplementation(
      async (id) =>
        ({
          seriesId: id,
          chapters: [],
          workload:
            id === 's1'
              ? [
                  {
                    userId: 'u1',
                    fullName: 'Hùng Trần',
                    role: 'Artist',
                    open: 6,
                    overdue: 1,
                    waitingReview: 2,
                    done: 1,
                  },
                ]
              : [],
        }) as never,
    );
    vi.spyOn(assignmentService, 'getSeriesReviewStats').mockResolvedValue({
      chapters: [],
    } as never);
    vi.spyOn(workspaceService, 'getMembers').mockResolvedValue([]);
  });

  function Location() {
    const { search } = useLocation();
    return (
      <output data-testid='location'>
        {useNavigationType()}
        {search}
      </output>
    );
  }
  const renderAt = (query = '') =>
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter initialEntries={[`/workspaces/w1/board${query}`]}>
          <Location />
          <Routes>
            <Route path='/workspaces/:workspaceId/board' element={<StudioBoardView />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

  it('groups by series and switches to member workload without rendering it under chapters', async () => {
    renderAt();
    const group = await screen.findByTestId('chapter-group-s1');
    expect(within(group).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByTestId('chapter-group-s2')).toHaveTextContent('Mùa Gió Chướng');
    expect(screen.queryByTestId('chapter-board-load')).not.toBeInTheDocument();
    expect(workspaceService.getMembers).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('studio-board-tab-members'));
    expect(await screen.findByRole('link', { name: /Hùng Trần/ })).toHaveAttribute(
      'href',
      '/workspaces/w1/board?assignee=u1',
    );
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });
  it('keeps URL parameters, handles unknown filters and clears a zero-result step', async () => {
    renderAt('?series=oops&step=oops&keep=yes');
    await screen.findByTestId('chapter-group-s1');
    expect(screen.getByTestId('chapter-column-all')).toHaveAttribute('aria-pressed', 'true');
    const search = screen.getByRole('searchbox');
    for (const value of ['d', 'du', 'duong']) fireEvent.change(search, { target: { value } });
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('find=duong'));
    expect(search).toHaveValue('duong');
    expect(screen.queryByTestId('chapter-group-s2')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('chapter-column-ready'));
    expect(await screen.findByText('Không có chương phù hợp.')).toBeInTheDocument();
    expect(screen.getByTestId('chapter-column-script')).toHaveTextContent('1');
    fireEvent.click(screen.getByRole('button', { name: 'Xoá bộ lọc' }));
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('REPLACE?keep=yes'),
    );
    expect(search).toHaveValue('');
    expect(await screen.findByTestId('chapter-group-s2')).toBeInTheDocument();
  });
  it('shows 5 rows, adds 20, collapses and starts at 20 for a selected series', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      totalPages: 1,
      items: Array.from({ length: 27 }, (_, i) => chapter('c' + i, { chapterNumber: i + 1 })),
    } as never);
    renderAt();
    const group = await screen.findByTestId('chapter-group-s1');
    const rows = () => within(group).getAllByRole('listitem');
    expect(rows()).toHaveLength(5);
    fireEvent.click(within(group).getByRole('button', { name: /Xem thêm.*22/ }));
    expect(rows()).toHaveLength(25);
    fireEvent.click(within(group).getByRole('button', { name: 'Thu gọn' }));
    expect(rows()).toHaveLength(5);
    fireEvent.change(screen.getByTestId('chapter-board-series'), { target: { value: 's1' } });
    await waitFor(() => expect(screen.queryByTestId('chapter-group-s2')).not.toBeInTheDocument());
    expect(rows()).toHaveLength(20);
  });
  it('opens only three of six groups until searching and respects manual choices', async () => {
    vi.mocked(seriesService.fetchSeriesList).mockResolvedValue(
      Array.from({ length: 6 }, (_, i) => ({ id: 'x' + i, title: 'Series ' + i })) as never,
    );
    renderAt();
    const first = await screen.findByRole('button', { name: /Series 0/ });
    expect(screen.getAllByRole('button', { expanded: true })).toHaveLength(3);
    fireEvent.click(first);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'other' } });
    await waitFor(() => expect(screen.getAllByRole('button', { expanded: true })).toHaveLength(5));
    expect(first).toHaveAttribute('aria-expanded', 'false');
  });
  it('loads only progress and members for the selected series', async () => {
    renderAt('?view=members&series=s2');
    expect(await screen.findByText('Chưa có ai nhận việc.')).toBeInTheDocument();
    expect(chapterService.getChaptersBySeries).not.toHaveBeenCalled();
    expect(assignmentService.getSeriesReviewStats).not.toHaveBeenCalled();
    expect(seriesService.getSeriesProgress).toHaveBeenCalledWith('s2');
  });
  it('does not guess a step when review data is missing and retries that series', async () => {
    vi.mocked(assignmentService.getSeriesReviewStats).mockResolvedValueOnce({} as never);
    renderAt();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Gió Qua Phố Cổ');
    expect(screen.queryByTestId('chapter-group-s1')).not.toBeInTheDocument();
    fireEvent.click(within(alert).getByRole('button'));
    expect(await screen.findByTestId('chapter-group-s1')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('names the series that failed and keeps the others', async () => {
    vi.mocked(seriesService.getSeriesProgress).mockImplementation(async (id) => {
      if (id === 's1') throw new Error('hỏng');
      return { seriesId: id, chapters: [], workload: [] } as never;
    });
    renderAt();
    expect(await screen.findByRole('alert')).toHaveTextContent('Gió Qua Phố Cổ');
    expect(await screen.findByTestId('chapter-group-s2')).toBeInTheDocument();
    expect(screen.queryByTestId('chapter-group-s1')).not.toBeInTheDocument();
  });

  it('opens the task board for links that carry task filters, and can switch back', async () => {
    renderAt('?assignee=u1');
    expect(screen.getByTestId('task-board')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('studio-board-tab-members'));
    expect(await screen.findByTestId('chapter-board-load')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('studio-board-tab-tasks'));
    await screen.findByTestId('task-board');
    fireEvent.click(screen.getByTestId('studio-board-tab-chapters'));
    expect(await screen.findByTestId('chapter-board')).toBeInTheDocument();
  });
});
