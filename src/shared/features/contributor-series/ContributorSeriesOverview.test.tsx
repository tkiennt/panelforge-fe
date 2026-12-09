import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { assignmentService } from '@/services/assignment.service';
import { bibleService } from '@/services/bible.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { chapterService } from '@/services/chapter.service';
import { seriesService } from '@/services/series.service';
import type { SeriesActiveTaskDto } from '@/types/pipeline';
import { bibleCell } from '@/test/bibleCells';
import { ContributorSeriesOverview, type ContributorRole } from './ContributorSeriesOverview';

vi.mock('@/services/assignment.service', () => ({
  assignmentService: { getMyWork: vi.fn(), getSeriesActiveTasks: vi.fn() },
}));
vi.mock('@/services/bible.service', () => ({
  bibleService: { getBibleDesignQueue: vi.fn() },
}));
vi.mock('@/services/chapter-edition.service', () => ({
  chapterEditionService: {
    getMyEditionTasks: vi.fn(),
    getChapterEditions: vi.fn(),
    getEditionReadiness: vi.fn(),
    getEditionPages: vi.fn(),
  },
}));
vi.mock('@/services/chapter.service', () => ({
  chapterService: { getChaptersBySeries: vi.fn() },
}));
vi.mock('@/services/series.service', () => ({
  seriesService: { getSeriesById: vi.fn(), fetchSeriesList: vi.fn() },
}));

const ME = 'me';

const cell = (over: Partial<SeriesActiveTaskDto>): SeriesActiveTaskDto => ({
  taskId: 't',
  chapterId: 'c3',
  chapterNumber: 3,
  pageId: 'p1',
  pageNumber: 1,
  pipelineStageId: 'pencil',
  stageName: 'Pencil',
  stageOrder: 1,
  isApprovalGate: false,
  status: 'InProgress',
  assigneeUserId: 'u-lan',
  assigneeName: 'Lan',
  isOverdue: false,
  openChangeRequests: 0,
  isInputOutdated: false,
  ...over,
});

const Location = () => {
  const location = useLocation();
  return <div data-testid='location'>{location.pathname + location.search}</div>;
};

const renderOverview = (role: ContributorRole) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={['/workspaces/ws1/series/s1/overview']}>
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/overview'
            element={<ContributorSeriesOverview role={role} currentUserId={ME} />}
          />
          <Route path='*' element={<Location />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe('ContributorSeriesOverview (CTR-04)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(seriesService.getSeriesById).mockResolvedValue({
      id: 's1',
      title: 'Kiếm Sĩ Mực',
    } as never);
    vi.mocked(seriesService.fetchSeriesList).mockResolvedValue([
      { id: 's1', title: 'Kiếm Sĩ Mực' },
    ] as never);
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [
        {
          id: 'c3',
          chapterNumber: 3,
          title: 'Mưa',
          status: 'InProduction',
          pagesCount: 2,
          targetReleaseDate: '2026-12-20',
        },
        { id: 'c4', chapterNumber: 4, title: null, status: 'PreProduction', pagesCount: 0 },
      ],
      total: 2,
    } as never);
    vi.mocked(chapterEditionService.getMyEditionTasks).mockResolvedValue([]);
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([]);
    vi.mocked(bibleService.getBibleDesignQueue).mockResolvedValue([
      {
        entryId: 'b1',
        code: 'GOKU',
        name: 'Goku',
        category: 'Character',
        revisionId: 'r1',
        reviewStatus: 'Draft',
        updatedAt: '',
        waitingChapterNumbers: [3],
      },
      {
        entryId: 'b2',
        code: 'VEG',
        name: 'Vegeta',
        category: 'Character',
        revisionId: 'r2',
        reviewStatus: 'ReworkRequired',
        updatedAt: '',
      },
      {
        entryId: 'b3',
        code: 'BUL',
        name: 'Bulma',
        category: 'Character',
        revisionId: 'r3',
        reviewStatus: 'Approved',
        updatedAt: '',
      },
    ] as never);
    vi.mocked(assignmentService.getMyWork).mockResolvedValue([
      {
        workspaceId: 'ws1',
        workspaceName: 'Studio',
        reviewQueue: [],
        lots: [],
        bibleCells: [
          bibleCell({ waitingChapterNumbers: [3] }),
          bibleCell({
            entryId: 'b2',
            revisionId: 'r2',
            entryName: 'Vegeta',
            status: 'ReworkRequired',
            reworkFeedback: 'Tóc chưa đúng',
          }),
          bibleCell({
            kind: 'WriterComplete',
            entryId: 'w1',
            revisionId: null,
            entryName: 'NHÂN VẬT MỚI',
            status: null,
          }),
        ],
        scriptChapters: [
          {
            seriesId: 's1',
            seriesTitle: 'Kiếm Sĩ Mực',
            chapterId: 'c4',
            chapterNumber: 4,
            status: 'Draft',
          },
          {
            seriesId: 'other',
            seriesTitle: 'Khác',
            chapterId: 'x1',
            chapterNumber: 1,
            status: 'Draft',
          },
        ],
      },
    ]);
    vi.mocked(assignmentService.getSeriesActiveTasks).mockResolvedValue([
      cell({ taskId: 'pencil-1' }),
      cell({
        taskId: 'ink-1',
        pipelineStageId: 'ink',
        stageName: 'Ink',
        stageOrder: 2,
        status: 'Assigned',
        assigneeUserId: ME,
        assigneeName: 'Tôi',
        awaitingStageName: 'Pencil',
        dueDate: '2026-12-15T00:00:00Z',
      }),
      cell({
        taskId: 'letter-1',
        pageNumber: 2,
        pageId: 'p2',
        pipelineStageId: 'letter',
        stageName: 'Letter',
        stageOrder: 3,
        status: 'ReworkRequired',
        assigneeUserId: ME,
      }),
    ]);
  });

  it('puts my turn above the chapter queue and marks my rows with one primary action', async () => {
    renderOverview('WRITER');
    const mine = await screen.findByTestId('panel-my-todos');
    const myList = within(mine).getByTestId('my-todos-list');
    expect(await within(myList).findByText(/Ch\.4|Chương 4/)).toBeInTheDocument();
    expect(within(myList).queryByText(/Khác/)).not.toBeInTheDocument();

    await waitFor(() =>
      expect(screen.getByTestId('chapter-waiting-c3')).toHaveTextContent('Tới lượt bạn'),
    );
    expect(screen.getByTestId('chapter-waiting-c4')).toHaveTextContent('Tới lượt bạn');
    expect(screen.getByTestId('chapter-row-c4')).toHaveAttribute('data-emphasis', 'turn');
    expect(
      screen.getAllByTestId(/^chapter-action-/).filter((a) => a.dataset.variant === 'primary'),
    ).toHaveLength(1);
    expect(screen.getByTestId('chapter-action-c4')).toHaveAttribute(
      'href',
      '/workspaces/ws1/series/s1/script/editor?chapterId=c4',
    );
    expect(screen.getByTestId('panel-chapters').compareDocumentPosition(mine)).toBe(
      Node.DOCUMENT_POSITION_PRECEDING,
    );
    expect(screen.getByTestId('panel-series-progress')).toBeInTheDocument();
    expect(within(screen.getByTestId('panel-others')).getByText('Lan')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('chapter-action-c3'));
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/workspaces/ws1/series/s1/production?chapter=c3&tab=work',
    );
  });

  it('Writer sees only the script block, with revision requests linking to my-work feedback', async () => {
    renderOverview('WRITER');
    const block = await screen.findByTestId('role-block-writer');
    expect(await within(block).findByText('Cần viết và nộp')).toBeInTheDocument();
    expect(await within(block).findByTestId('writer-feedback-link')).toHaveAttribute(
      'href',
      '/workspaces/ws1/series/s1/my-work?view=feedback',
    );
    expect(within(block).getByTestId('writer-bible-w1')).toHaveAttribute(
      'href',
      '/workspaces/ws1/series/s1/bible?workbench=w1',
    );
    expect(within(block).queryByTestId('writer-bible-b1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('role-block-artist')).not.toBeInTheDocument();
    expect(screen.queryByTestId('role-block-letterer')).not.toBeInTheDocument();
  });

  it('Artist sees Bible designs to draw from entry status, without any assignment action', async () => {
    renderOverview('ARTIST');
    const block = await screen.findByTestId('role-block-artist');
    expect(await within(block).findByTestId('artist-bible-b1')).toHaveAttribute(
      'href',
      '/workspaces/ws1/series/s1/bible?workbench=b1&revisionId=r1',
    );
    expect(within(block).getByTestId('artist-bible-b2')).toHaveAttribute(
      'href',
      '/workspaces/ws1/series/s1/bible?workbench=b2&revisionId=r2',
    );
    expect(within(block).getByTestId('artist-bible-b2')).toHaveTextContent('Vẽ lại');
    expect(within(block).getByTestId('artist-bible-b2')).toHaveTextContent('Tóc chưa đúng');
    expect(within(block).queryByTestId('artist-bible-w1')).not.toBeInTheDocument();
    // Ô Bible nằm ở khối vai, không lặp trong danh sách việc theo chương.
    expect(within(screen.getByTestId('my-todos-list')).queryByText(/Goku/)).not.toBeInTheDocument();
    expect(within(block).queryByText('Bulma')).not.toBeInTheDocument();
    expect(within(block).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByTestId('role-block-writer')).not.toBeInTheDocument();
  });

  it('Letterer sees pages to letter and hides the series progress when there is no grid data', async () => {
    vi.mocked(assignmentService.getSeriesActiveTasks).mockResolvedValue([
      cell({
        taskId: 'letter-1',
        stageName: 'Letter',
        status: 'ReworkRequired',
        assigneeUserId: ME,
      }),
    ]);
    renderOverview('LETTERER');
    const block = await screen.findByTestId('role-block-letterer');
    expect(await within(block).findByTestId('letterer-pages-c3-letter')).toHaveTextContent(
      '1 trang cần sửa',
    );
    expect(screen.queryByTestId('role-block-artist')).not.toBeInTheDocument();
    expect(bibleService.getBibleDesignQueue).not.toHaveBeenCalled();

    vi.mocked(assignmentService.getSeriesActiveTasks).mockResolvedValue([]);
  });

  it('hides series progress when no stage data and shows load errors with retry', async () => {
    vi.mocked(assignmentService.getSeriesActiveTasks).mockResolvedValue([]);
    vi.mocked(assignmentService.getMyWork).mockRejectedValue(new Error('boom'));
    renderOverview('ARTIST');
    expect(await screen.findByText('Không tải được việc của bạn')).toBeInTheDocument();
    expect(await screen.findByTestId('chapter-row-c3')).toBeInTheDocument();
    expect(screen.queryByTestId('panel-series-progress')).not.toBeInTheDocument();
    expect(await screen.findByText('Không còn việc mở của người khác.')).toBeInTheDocument();
  });
});
