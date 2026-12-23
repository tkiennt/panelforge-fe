import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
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
        (id === 's1'
          ? [chapter('pre', {}), chapter('done', { status: 'ChapterApproved' })]
          : [chapter('other', { scriptStatus: 'InReview' })]) as never,
    );
    vi.spyOn(seriesService, 'getSeriesProgress').mockImplementation(
      async (id) =>
        ({
          seriesId: id,
          chapters: [],
          workload:
            id === 's1'
              ? [{ userId: 'u1', fullName: 'Hùng Trần', role: 'Artist', open: 6, overdue: 1 }]
              : [],
        }) as never,
    );
    vi.spyOn(assignmentService, 'getSeriesReviewStats').mockResolvedValue({
      chapters: [],
    } as never);
    vi.spyOn(workspaceService, 'getMembers').mockResolvedValue([]);
  });

  const renderAt = (query = '') =>
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter initialEntries={[`/workspaces/w1/board${query}`]}>
          <Routes>
            <Route path='/workspaces/:workspaceId/board' element={<StudioBoardView />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

  it('groups chapters of every series by production step and links the busy member', async () => {
    renderAt();
    const script = await screen.findByTestId('chapter-column-script');
    expect(await within(script).findByTestId('chapter-card-pre')).toHaveTextContent(
      'Đang viết nháp',
    );
    expect(within(script).getByTestId('chapter-card-other')).toHaveTextContent('Chờ Editor duyệt');
    expect(screen.getByTestId('chapter-column-ready')).toHaveTextContent('Đã duyệt chương');
    expect(screen.getByRole('link', { name: /Hùng Trần/ })).toHaveAttribute(
      'href',
      '/workspaces/w1/board?assignee=u1',
    );
  });

  it('filters by series', async () => {
    renderAt();
    await screen.findByTestId('chapter-card-pre');
    fireEvent.change(screen.getByTestId('chapter-board-series'), { target: { value: 's2' } });
    await waitFor(() => expect(screen.queryByTestId('chapter-card-pre')).not.toBeInTheDocument());
    expect(await screen.findByTestId('chapter-card-other')).toBeInTheDocument();
  });

  it('names the series that failed and keeps the others', async () => {
    vi.mocked(seriesService.getSeriesProgress).mockImplementation(async (id) => {
      if (id === 's1') throw new Error('hỏng');
      return { seriesId: id, chapters: [], workload: [] } as never;
    });
    renderAt();
    expect(await screen.findByRole('alert')).toHaveTextContent('Gió Qua Phố Cổ');
    expect(await screen.findByTestId('chapter-card-other')).toBeInTheDocument();
  });

  it('opens the task board for links that carry task filters, and can switch back', async () => {
    renderAt('?flags=overdue');
    expect(screen.getByTestId('task-board')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('studio-board-tab-chapters'));
    expect(await screen.findByTestId('chapter-board')).toBeInTheDocument();
  });
});
