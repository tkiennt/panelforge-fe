import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { HubConnectionBuilder } from '@microsoft/signalr';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ContributorChapterFrame } from './ContributorChapterFrame';
import type { ContributorRole } from './contributorChapterConfig';
import { chapterService } from '@/services/chapter.service';
import { seriesService } from '@/services/series.service';
import { pipelineService } from '@/services/pipeline.service';
import { assignmentService } from '@/services/assignment.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { authService } from '@/services/auth.service';
import { workspaceService } from '@/services/workspace.service';
import { fakeSignalRHub } from '@/test/fakeSignalRHub';

vi.mock('@/services/chapter.service');
vi.mock('@/services/series.service');
vi.mock('@/services/pipeline.service');
vi.mock('@/services/assignment.service');
vi.mock('@/services/chapter-edition.service');
vi.mock('@/services/auth.service');
vi.mock('@/services/workspace.service');

const LocationProbe = () => {
  const location = useLocation();
  return <div data-testid='location'>{location.pathname + location.search}</div>;
};

const renderFrame = (role: ContributorRole, url: string) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/production'
            element={
              <>
                <ContributorChapterFrame role={role} />
                <LocationProbe />
              </>
            }
          />
          <Route path='*' element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

const lot = (overrides: Record<string, unknown>) => ({
  id: 'lot-1',
  seriesId: 'ser-1',
  seriesTitle: 'S',
  chapterId: 'chap-1',
  chapterNumber: 1,
  pipelineStageId: 'st-pencil',
  stageName: 'Pencil',
  assignedRole: 'Artist',
  isOverdue: false,
  tasks: [{ id: 'task-mine', status: 'Assigned', pageNumber: 2, isStartable: true }],
  ...overrides,
});

describe('ContributorChapterFrame (CTR-05)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(authService.getMe).mockResolvedValue({ id: 'user-me' } as any);
    vi.mocked(workspaceService.getMembers).mockResolvedValue([]);
    vi.mocked(assignmentService.getMyWork).mockResolvedValue([]);
    vi.mocked(seriesService.getSeriesById).mockResolvedValue({ id: 'ser-1', title: 'S' } as any);
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue({ chapters: [] } as any);
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [
        {
          id: 'chap-1',
          seriesId: 'ser-1',
          chapterNumber: 1,
          title: 'Chương 1',
          status: 'InProduction',
          isScriptFrozen: true,
        },
      ],
    } as any);
    vi.mocked(pipelineService.getSeriesPipeline).mockResolvedValue({
      stages: [
        { id: 'st-pencil', name: 'Pencil', stageOrder: 1, allowedRole: 'Artist' },
        { id: 'st-letter', name: 'Letter', stageOrder: 2, allowedRole: 'Letterer' },
      ],
    } as any);
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'chap-1',
      stages: [
        { id: 'st-pencil', name: 'Pencil', stageOrder: 1, allowedRole: 'Artist' },
        { id: 'st-letter', name: 'Letter', stageOrder: 2, allowedRole: 'Letterer' },
      ],
      pages: [
        { id: 'p-1', pageNumber: 1 },
        { id: 'p-2', pageNumber: 2 },
      ],
      tasks: [
        {
          id: 'c-mine',
          pageId: 'p-2',
          pipelineStageId: 'st-pencil',
          status: 'Assigned',
          assigneeUserId: 'user-me',
          isStartable: true,
        },
        {
          id: 'c-other',
          pageId: 'p-1',
          pipelineStageId: 'st-pencil',
          status: 'InProgress',
          assigneeUserId: 'user-other',
        },
      ],
      lots: [],
    } as any);
    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([
      lot({}),
      lot({
        id: 'lot-letter',
        stageName: 'Letter',
        pipelineStageId: 'st-letter',
        assignedRole: 'Letterer',
        tasks: [{ id: 'task-letter', status: 'Assigned', pageNumber: 5, isStartable: true }],
      }),
    ] as any);
    vi.mocked(chapterEditionService.getMyEditionTasks).mockResolvedValue([]);
  });

  it.each<ContributorRole>(['WRITER', 'ARTIST', 'LETTERER'])(
    '%s opens the requested chapter beyond the first picker page',
    async (role) => {
      vi.mocked(chapterService.getChaptersBySeries).mockImplementation(
        async (seriesId, pageIndex = 1) => ({
          items: [
            {
              id: pageIndex === 1 ? 'chap-1' : 'chap-101',
              seriesId,
              chapterNumber: pageIndex === 1 ? 1 : 101,
              title: pageIndex === 1 ? 'Mở đầu' : 'Sau cơn mưa',
              status: 'PreProduction',
              pagesCount: 0,
            },
          ] as never,
          totalCount: 101,
          totalPages: 2,
          pageSize: 100,
          pageIndex,
        }),
      );

      renderFrame(role, '/workspaces/ws-1/series/ser-1/production?chapter=chap-101&tab=pipe');
      expect(await screen.findByTestId('chapter-frame-title')).toHaveTextContent('Sau cơn mưa');
      expect(screen.getByTestId('location')).toHaveTextContent('chapter=chap-101');
      expect(chapterService.getChaptersBySeries).toHaveBeenCalledWith('ser-1', 2, 100);
    },
  );

  it('Artist có tab theo cấu hình vai, không có tab Bản dịch, bí danh tab=mine mở tab Vẽ', async () => {
    renderFrame('ARTIST', '/workspaces/ws-1/series/ser-1/production?chapter=chap-1&tab=mine');

    const drawTab = await screen.findByRole('tab', { name: 'Vẽ' });
    expect(drawTab).toHaveAttribute('aria-selected', 'true');
    for (const name of ['Lưới chương', 'Kịch bản', 'Tiến độ chương', 'Đọc chương']) {
      expect(screen.getByRole('tab', { name })).toBeInTheDocument();
    }
    expect(screen.queryByRole('tab', { name: 'Bản dịch' })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('location').textContent).toContain('tab=work'));
  });

  it('tab Việc của tôi chỉ có ô của mình và mở bàn vẽ đúng trang, công đoạn', async () => {
    renderFrame('ARTIST', '/workspaces/ws-1/series/ser-1/production?chapter=chap-1&tab=work');

    const workTab = await screen.findByTestId('author-work-tab');
    // Lô Letter (không thuộc vai Artist) không hiện.
    expect(within(workTab).queryByText(/Trang 5/)).not.toBeInTheDocument();
    const openButtons = await within(workTab).findAllByTestId('author-work-open-desk');
    expect(openButtons).toHaveLength(1);

    await userEvent.click(openButtons[0]);
    const location = screen.getByTestId('location').textContent ?? '';
    expect(location).toContain('/workspaces/ws-1/series/ser-1/artist/desk');
    expect(location).toContain('chapterId=chap-1');
    expect(location).toContain('page=2');
    expect(location).toContain('stage=st-pencil');
  });

  it('tính việc kịch bản cho Writer và mở bàn viết từ Lưới chương', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [{ id: 'chap-1', chapterNumber: 1, status: 'PreProduction', pagesCount: 0 }],
    } as Awaited<ReturnType<typeof chapterService.getChaptersBySeries>>);
    vi.mocked(assignmentService.getMyWork).mockResolvedValue([
      {
        workspaceId: 'ws-1',
        workspaceName: 'Studio',
        lots: [],
        reviewQueue: [],
        scriptChapters: [
          {
            seriesId: 'ser-1',
            seriesTitle: 'S',
            chapterId: 'chap-1',
            chapterNumber: 1,
            status: 'Draft',
          },
        ],
      },
    ]);
    renderFrame('WRITER', '/workspaces/ws-1/series/ser-1/production?chapter=chap-1&tab=grid');
    expect(await screen.findByTestId('chapter-my-work-count')).toHaveTextContent('Việc của bạn: 1');
    await userEvent.click(await screen.findByRole('button', { name: /Viết kịch bản/i }));
    const target = new URL(screen.getByTestId('location').textContent ?? '', 'http://localhost');
    expect(target.pathname).toContain('/script/editor');
    expect(target.searchParams.get('chapterId')).toBe('chap-1');
    expect(target.searchParams.get('from')).toBe('grid');
  });

  it('cho Writer bắt đầu soạn khi chưa được giao việc và giữ dải công đoạn trong tab tiến độ', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [{ id: 'chap-1', chapterNumber: 1, status: 'PreProduction', pagesCount: 0 }],
    } as Awaited<ReturnType<typeof chapterService.getChaptersBySeries>>);
    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([]);

    renderFrame('WRITER', '/workspaces/ws-1/series/ser-1/production?chapter=chap-1&tab=work');
    expect(await screen.findByTestId('writer-script-work-item')).toHaveTextContent('Đang viết');
    expect(screen.getByRole('button', { name: 'Mở bàn viết' })).toBeEnabled();
    expect(screen.queryByRole('list', { name: 'Công đoạn của chương' })).not.toBeInTheDocument();

    const progress = screen.getByRole('tab', { name: 'Tiến độ chương' });
    await userEvent.click(progress);
    expect(screen.getByRole('list', { name: 'Công đoạn của chương' })).toBeInTheDocument();
    expect(screen.getByRole('tabpanel')).toHaveAttribute(
      'id',
      progress.getAttribute('aria-controls'),
    );
  });

  it('mở bàn Artist từ ô của mình và giữ nguồn Lưới chương', async () => {
    renderFrame('ARTIST', '/workspaces/ws-1/series/ser-1/production?chapter=chap-1&tab=grid');
    const cell = await screen.findByRole('link', { name: /Trang 2.*Pencil|Trang 2.*Phác thảo/i });
    expect(cell).toHaveAttribute('href', expect.stringContaining('/artist/desk?'));
    expect(screen.queryByRole('link', { name: /Trang 1.*Pencil|Trang 1.*Phác thảo/i })).toBeNull();
    await userEvent.click(cell);
    const target = new URL(screen.getByTestId('location').textContent ?? '', 'http://localhost');
    expect(target.searchParams.get('from')).toBe('grid');
    expect(target.searchParams.get('page')).toBe('2');
    expect(target.searchParams.get('stage')).toBe('st-pencil');
  });

  it('updates the Artist grid after reconnect without navigating away', async () => {
    const hub = fakeSignalRHub();
    const build = vi.spyOn(HubConnectionBuilder.prototype, 'build').mockReturnValue(hub as never);
    const frame = renderFrame(
      'ARTIST',
      '/workspaces/ws-1/series/ser-1/production?chapter=chap-1&tab=grid',
    );
    try {
      const cell = { name: /Trang 2.*Pencil|Trang 2.*Phác thảo/i };
      expect(await screen.findByRole('link', cell)).toBeInTheDocument();
      await waitFor(() => expect(hub.invoke).toHaveBeenCalledWith('JoinChapter', 'chap-1'));
      const getTaskGrid = vi.mocked(assignmentService.getTaskGrid);
      const initial = await getTaskGrid.mock.results[0].value;
      getTaskGrid.mockResolvedValue({
        ...initial,
        pages: initial.pages.filter((page) => page.id !== 'p-2'),
        tasks: initial.tasks.filter((task) => task.pageId !== 'p-2'),
      });

      hub.reconnect();

      await waitFor(() => expect(screen.queryByRole('link', cell)).not.toBeInTheDocument());
      expect(screen.getByTestId('location')).toHaveTextContent('chapter=chap-1&tab=grid');
      expect(hub.invoke.mock.calls).toEqual([
        ['JoinChapter', 'chap-1'],
        ['JoinChapter', 'chap-1'],
      ]);
    } finally {
      frame.unmount();
      build.mockRestore();
    }
  });

  it('tab Lưới chương đánh dấu ô của tôi, ô người khác chỉ xem', async () => {
    renderFrame('WRITER', '/workspaces/ws-1/series/ser-1/production?chapter=chap-1&tab=grid');

    await screen.findByText('Ô của tôi');
    await waitFor(() => expect(document.querySelectorAll('[data-mine]')).toHaveLength(1));
    expect(screen.queryByRole('button', { name: /Trang 1 Pencil/ })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Viết kịch bản' })).toBeInTheDocument();
  });

  it('Letterer có tab Bản dịch', async () => {
    renderFrame('LETTERER', '/workspaces/ws-1/series/ser-1/production?chapter=chap-1&tab=pipe');

    expect(await screen.findByRole('tab', { name: 'Bản dịch' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Đặt chữ' })).toBeInTheDocument();
  });

  it('TASK-77.4: Artist sees assigned Lettering lot in Khung chương and opens Lettering desk', async () => {
    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([
      {
        id: 'lot-letter-artist',
        seriesId: 'ser-1',
        seriesTitle: 'S',
        chapterId: 'chap-1',
        chapterNumber: 1,
        pipelineStageId: 'st-letter',
        stageName: 'Lettering',
        stageOrder: 4,
        assignedRole: 'ARTIST',
        status: 'Active',
        isOverdue: false,
        tasks: [
          {
            id: 't-letter-1',
            pageId: 'p-1',
            pageNumber: 1,
            status: 'InProgress',
            isStartable: true,
          },
        ],
      } as any,
    ]);
    vi.mocked(assignmentService.getMyWork).mockResolvedValue([
      {
        workspaceId: 'ws-1',
        workspaceName: 'Studio A',
        reviewQueue: [],
        lots: [
          {
            id: 'lot-letter-artist',
            seriesId: 'ser-1',
            seriesTitle: 'S',
            chapterId: 'chap-1',
            chapterNumber: 1,
            pipelineStageId: 'st-letter',
            stageName: 'Lettering',
            stageOrder: 4,
            assignedRole: 'ARTIST',
            status: 'Active',
            isOverdue: false,
            tasks: [
              {
                id: 't-letter-1',
                pageId: 'p-1',
                pageNumber: 1,
                status: 'InProgress',
                isStartable: true,
              },
            ],
          } as any,
        ],
      },
    ]);

    renderFrame('ARTIST', '/workspaces/ws-1/series/ser-1/production?chapter=chap-1&tab=work');
    expect(await screen.findByTestId('chapter-my-work-count')).toHaveTextContent('Việc của bạn: 1');
    const openBtn = await screen.findByTestId('author-work-open-desk');
    expect(openBtn).toHaveTextContent(/Mở bàn chữ/);
    await userEvent.click(openBtn);
    const target = new URL(screen.getByTestId('location').textContent ?? '', 'http://localhost');
    expect(target.pathname).toContain('/letterer/desk');
  });
});
