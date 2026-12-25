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
  chapterService: { getChaptersBySeries: vi.fn(), createChapter: vi.fn() },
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

const renderOverview = (role: ContributorRole, search = '') =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[`/workspaces/ws1/series/s1/overview${search}`]}>
        <Location />
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/overview'
            element={<ContributorSeriesOverview role={role} currentUserId={ME} />}
          />
          <Route path='*' element={null} />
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
    const myList = await within(mine).findByTestId('my-todos-list');
    expect(await within(myList).findByText(/Ch\.4|Chương 4/)).toBeInTheDocument();
    expect(within(myList).queryByText(/Khác/)).not.toBeInTheDocument();

    await waitFor(() =>
      expect(screen.getByTestId('chapter-waiting-c3')).toHaveTextContent('Tới lượt bạn'),
    );
    expect(screen.getByTestId('chapter-waiting-c4')).toHaveTextContent('Tới lượt bạn');
    expect(screen.getByTestId('chapter-row-c4')).toHaveAttribute('data-emphasis', 'turn');
    expect(within(mine).getByTestId('panel-count')).toHaveTextContent('2');
    expect(within(myList).getAllByTestId('my-todo-open-script-c4')).toHaveLength(1);
    expect(screen.getByTestId('chapter-action-c4')).toBeInTheDocument();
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

  it('lets only the Writer create and renumber chapters here, then opens the editor', async () => {
    vi.mocked(chapterService.createChapter).mockResolvedValue({ id: 'c5' } as never);
    const artist = renderOverview('ARTIST');
    await screen.findByTestId('panel-chapters');
    expect(screen.queryByTestId('create-chapter-btn')).not.toBeInTheDocument();
    artist.unmount();

    renderOverview('WRITER');
    expect(await screen.findByTestId('chapter-renumber-c4')).toBeInTheDocument();
    expect(screen.queryByTestId('chapter-renumber-c3')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('create-chapter-btn'));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Tạo chương' }),
    );
    await waitFor(() =>
      expect(chapterService.createChapter).toHaveBeenCalledWith(
        's1',
        expect.objectContaining({ chapterNumber: 5 }),
      ),
    );
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/workspaces/ws1/series/s1/script/editor?chapterId=c5',
      ),
    );
  });

  it('keeps published chapters for the Writer, whose only chapter list is this one', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [{ id: 'c1', chapterNumber: 1, title: 'Đã phát', status: 'HandedOffAndPublished' }],
      totalCount: 1,
    } as never);
    renderOverview('WRITER');
    expect(await screen.findByTestId('chapter-row-c1')).toBeInTheDocument();
    expect(screen.queryByText(/Tạo chương đầu tiên/)).not.toBeInTheDocument();
  });

  it('includes only the Writer’s own script and Bible items and keeps the feedback link', async () => {
    renderOverview('WRITER');
    const list = await screen.findByTestId('my-todos-list');
    expect(await within(list).findByTestId('my-todo-script-c4')).toBeInTheDocument();
    expect(within(list).getByTestId('my-todo-bible-WriterComplete-w1-stub')).toBeInTheDocument();
    expect(within(list).queryByTestId('my-todo-bible-ArtistDesign-b1-r1')).not.toBeInTheDocument();
  });

  it('uses one shared action for each Artist Bible revision and preserves rework feedback', async () => {
    renderOverview('ARTIST');
    const list = await screen.findByTestId('my-todos-list');
    const rework = await within(list).findByTestId('my-todo-bible-ArtistDesign-b2-r2');
    expect(rework).toHaveTextContent('Tóc chưa đúng');
    expect(within(list).getAllByTestId('my-todo-open-bible-ArtistDesign-b2-r2')).toHaveLength(1);
    expect(within(list).queryByText('Bulma')).not.toBeInTheDocument();
    expect(
      within(list).queryByTestId('my-todo-bible-WriterComplete-w1-stub'),
    ).not.toBeInTheDocument();
    fireEvent.click(within(list).getByTestId('my-todo-open-bible-ArtistDesign-b1-r1'));
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/workspaces/ws1/series/s1/bible?workbench=b1&revisionId=r1',
    );
  });

  it('counts a Letterer edition once and leaves board-only pages reachable from their chapter', async () => {
    vi.mocked(chapterEditionService.getMyEditionTasks).mockResolvedValue([
      {
        editionId: 'ed1',
        chapterId: 'c4',
        chapterNumber: 4,
        seriesId: 's1',
        seriesTitle: 'Kiếm Sĩ Mực',
        workspaceId: 'ws1',
        languageCode: 'en',
        originalLanguage: 'vi',
        status: 'Draft',
        isSourceOutdated: false,
        pageCount: 4,
        isLead: false,
        myPageNumbers: [1, 2],
      },
    ]);
    renderOverview('LETTERER');
    const panel = screen.getByTestId('panel-my-todos');
    const edition = await within(panel).findByTestId('my-todo-edition-ed1');
    expect(edition).toHaveTextContent('VI → EN');
    expect(within(edition).getAllByRole('button')).toHaveLength(1);
    expect(within(panel).getByTestId('panel-count')).toHaveTextContent('1');
    expect(screen.getByTestId('chapter-action-c4')).toBeInTheDocument();
    expect(await screen.findByTestId('chapter-action-c3')).toBeInTheDocument();
    expect(bibleService.getBibleDesignQueue).not.toHaveBeenCalled();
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

  it.each<ContributorRole>(['WRITER', 'ARTIST', 'LETTERER'])(
    '%s can navigate to later chapter pages and back',
    async (role) => {
      vi.mocked(chapterService.getChaptersBySeries).mockImplementation(
        async (seriesId, pageIndex = 1, pageSize = 20) => ({
          items: [
            {
              id: `page-${pageIndex}`,
              seriesId,
              chapterNumber: 1 + (pageIndex - 1) * pageSize,
              title: `Page ${pageIndex}`,
              status: 'PreProduction',
              pagesCount: 0,
            },
          ] as never,
          pageIndex,
          pageSize,
          totalCount: 101,
          totalPages: 6,
        }),
      );

      renderOverview(role, '?chapterPage=5&tab=mine');
      expect(await screen.findByTestId('chapter-row-page-5')).toBeInTheDocument();
      expect(screen.getByText('Trang 5 / 6')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));

      expect(await screen.findByTestId('chapter-row-page-6')).toBeInTheDocument();
      expect(chapterService.getChaptersBySeries).toHaveBeenCalledWith('s1', 6, 20);
      expect(screen.getByTestId('location')).toHaveTextContent('?chapterPage=6&tab=mine');
      expect(screen.getByRole('button', { name: 'Trang sau' })).toBeDisabled();
      fireEvent.click(screen.getByRole('button', { name: 'Trang trước' }));
      expect(await screen.findByTestId('chapter-row-page-5')).toBeInTheDocument();
    },
  );

  it.each(['WRITER', 'ARTIST', 'LETTERER'] as const)(
    'omits the redundant series header banner for %s',
    async (role) => {
      renderOverview(role);
      await screen.findByTestId('panel-my-todos');
      expect(screen.queryByTestId('series-header-cover')).not.toBeInTheDocument();
      expect(screen.queryByTestId('my-series-role')).not.toBeInTheDocument();
    },
  );

  it('hides unrelated chapters by default and lets the user switch to all chapters', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [
        {
          id: 'c1',
          chapterNumber: 1,
          title: 'Khởi đầu',
          status: 'PreProduction',
          pagesCount: 0,
        },
        {
          id: 'c3',
          chapterNumber: 3,
          title: 'Mưa',
          status: 'InProduction',
          pagesCount: 2,
          targetReleaseDate: '2026-12-20',
        },
        {
          id: 'c5',
          chapterNumber: 5,
          title: 'Không có việc',
          status: 'InProduction',
          pagesCount: 4,
        },
      ],
      totalCount: 3,
      totalPages: 1,
    } as never);

    renderOverview('ARTIST');

    // c3 có việc của Artist (ink-1 / letter-1 -> ME), còn c1 (PreProduction) và c5 (không có việc) bị ẩn mặc định
    expect(await screen.findByTestId('chapter-row-c3')).toBeInTheDocument();
    expect(screen.queryByTestId('chapter-row-c1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('chapter-row-c5')).not.toBeInTheDocument();
    expect(screen.getByTestId('chapters-tab-relevant')).toHaveTextContent('Cần chú ý');
    expect(screen.getByTestId('chapters-tab-all')).toHaveTextContent('Tất cả chương');

    fireEvent.click(screen.getByTestId('chapters-tab-all'));
    expect(await screen.findByTestId('chapter-row-c1')).toBeInTheDocument();
    expect(screen.getByTestId('chapter-row-c5')).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('?chapters=all');

    fireEvent.click(screen.getByTestId('chapters-tab-relevant'));
    expect(screen.queryByTestId('chapter-row-c1')).not.toBeInTheDocument();
  });

  it('shows the ink status band; its cells add up and filter the list', async () => {
    renderOverview('WRITER');
    await screen.findByTestId('my-todo-state-all');
    // Trạng thái 0 việc không hiện ô.
    const counts = (['rework', 'inProgress', 'ready', 'waiting'] as const).map((state) =>
      Number(screen.queryByTestId(`my-todo-state-${state}`)?.textContent?.match(/\d+/)?.[0] ?? 0),
    );
    const total = Number(screen.getByTestId('panel-my-todos').textContent?.match(/\d+/)?.[0]);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(total);
    const ready = screen.getByTestId('my-todo-state-ready');
    fireEvent.click(ready);
    expect(ready).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(ready);
    expect(ready).toHaveAttribute('aria-pressed', 'false');
  });
});
