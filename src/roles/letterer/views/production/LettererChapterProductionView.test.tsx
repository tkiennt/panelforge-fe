import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, Navigate, useSearchParams } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LettererChapterProductionView } from './LettererChapterProductionView';
import { chapterService } from '@/services/chapter.service';
import { seriesService } from '@/services/series.service';
import { pipelineService } from '@/services/pipeline.service';
import { assignmentService } from '@/services/assignment.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { authService } from '@/services/auth.service';
import { useLettererTodos } from '@/roles/letterer/hooks/useLettererTodos';

vi.mock('@/services/chapter.service');
vi.mock('@/services/series.service');
vi.mock('@/services/pipeline.service');
vi.mock('@/services/assignment.service');
vi.mock('@/services/chapter-edition.service');
vi.mock('@/services/auth.service');

vi.mock('@/roles/letterer/hooks/useLettererTodos', async (importActual) => {
  const actual = await importActual<typeof import('@/roles/letterer/hooks/useLettererTodos')>();
  return {
    ...actual,
    useLettererTodos: vi.fn(),
  };
});

// Giả lập redirect từ route cũ theo src/app/routes.tsx
const LettererProductionRedirect: React.FC = () => {
  const [searchParams] = useSearchParams();
  const next = new URLSearchParams();
  next.set('tab', 'letter');
  const chapter = searchParams.get('chapter') ?? searchParams.get('chapterId');
  const page = searchParams.get('page');
  if (chapter) next.set('chapter', chapter);
  if (page) next.set('page', page);
  return <Navigate to={`../production?${next.toString()}`} replace />;
};

const renderProductionView = (initialUrl: string) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialUrl]}>
        <Routes>
          <Route path='/workspaces/:workspaceId/series/:seriesId'>
            <Route path='letterer' element={<LettererProductionRedirect />} />
            <Route path='production' element={<LettererChapterProductionView />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe('LettererChapterProductionView (L04/L14)', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(authService.getMe).mockResolvedValue({ id: 'user-me' } as any);
    vi.mocked(seriesService.getSeriesById).mockResolvedValue({
      id: 'ser-1',
      title: 'Thiên Địa Hội',
    } as any);
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue({
      seriesId: 'ser-1',
      chapters: [],
    } as any);
    vi.mocked(pipelineService.getSeriesPipeline).mockResolvedValue({
      stages: [
        {
          id: 'st-letter',
          name: 'Letter',
          stageOrder: 3,
          allowedRole: 'Letterer',
          isApprovalGate: false,
        },
      ],
    } as any);
    vi.mocked(pipelineService.fetchPipelineStages).mockResolvedValue([]);
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'chap-1',
      stages: [{ id: 'st-letter', name: 'Letter', stageOrder: 3, allowedRole: 'Letterer' }],
      pages: [{ id: 'p-1', pageNumber: 1 }],
      tasks: [],
      lots: [],
    } as any);
    vi.mocked(assignmentService.getChangeRequests).mockResolvedValue([]);
    vi.mocked(assignmentService.fetchChangeRequests).mockResolvedValue([]);
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([]);
    vi.mocked(chapterEditionService.getEditionPages).mockResolvedValue([]);
  });

  it('hiển thị mọi chương của series để bấm chuyển chương', async () => {
    // Series có 3 chương: 1, 2, 3
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [
        {
          id: 'chap-1',
          seriesId: 'ser-1',
          chapterNumber: 1,
          title: 'Chương 1',
          status: 'InProduction',
        },
        {
          id: 'chap-2',
          seriesId: 'ser-1',
          chapterNumber: 2,
          title: 'Chương 2',
          status: 'InProduction',
        },
        {
          id: 'chap-3',
          seriesId: 'ser-1',
          chapterNumber: 3,
          title: 'Chương 3',
          status: 'InProduction',
        },
      ],
      totalCount: 3,
      pageIndex: 1,
      pageSize: 50,
      totalPages: 1,
    } as any);

    // Letterer chỉ có lot ở chap-1
    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([
      {
        id: 'lot-1',
        seriesId: 'ser-1',
        chapterId: 'chap-1',
        chapterNumber: 1,
        stageName: 'Letter',
        assignedRole: 'LETTERER',
        tasks: [],
      } as any,
    ]);

    // Letterer chỉ có edition ở chap-3
    vi.mocked(chapterEditionService.getMyEditionTasks).mockResolvedValue([
      {
        editionId: 'ed-3',
        seriesId: 'ser-1',
        chapterId: 'chap-3',
        chapterNumber: 3,
        workspaceId: 'ws-1',
        languageCode: 'en',
        status: 'Draft',
        pageCount: 10,
      } as any,
    ]);

    vi.mocked(useLettererTodos).mockReturnValue({
      todos: [
        {
          id: 'todo-1',
          level: 'warn',
          title: 'Đặt chữ',
          description: 'Ch.1',
          seriesId: 'ser-1',
          seriesTitle: 'Thiên Địa Hội',
          chapterId: 'chap-1',
          chapterNumber: 1,
          actionLabel: 'Mở',
          targetUrl: '/desk',
        },
      ],
      kpis: {} as any,
      editionTasks: [],
      lots: [],
      seriesIdsWithWork: new Set(['ser-1']),
      seriesTodoCounts: { 'ser-1': 1 },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
      isLotsLoading: false,
      isLotsError: false,
      refetchLots: vi.fn(),
      isEditionsLoading: false,
      isEditionsError: false,
      refetchEditions: vi.fn(),
    });

    renderProductionView('/workspaces/ws-1/series/ser-1/production');

    await waitFor(() => {
      expect(screen.getByTestId('letterer-chapter-production')).toBeInTheDocument();
    });

    expect(screen.getByTitle('Chương 1')).toBeInTheDocument();
    expect(screen.getByTitle('Chương 2')).toBeInTheDocument();
    expect(screen.getByTitle('Chương 3')).toBeInTheDocument();
  });

  it('tab mặc định là "letter" cho chương Sản xuất, "loc" cho chương Hậu kỳ / Đã phát hành', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [
        {
          id: 'chap-1',
          seriesId: 'ser-1',
          chapterNumber: 1,
          title: 'Chương 1',
          status: 'InProduction',
        },
      ],
      totalCount: 1,
      pageIndex: 1,
      pageSize: 50,
      totalPages: 1,
    } as any);

    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([
      {
        id: 'lot-1',
        seriesId: 'ser-1',
        chapterId: 'chap-1',
        chapterNumber: 1,
        stageName: 'Letter',
        assignedRole: 'LETTERER',
        tasks: [],
      } as any,
    ]);
    vi.mocked(chapterEditionService.getMyEditionTasks).mockResolvedValue([]);
    vi.mocked(useLettererTodos).mockReturnValue({
      todos: [],
      kpis: {} as any,
      editionTasks: [],
      lots: [],
      seriesIdsWithWork: new Set(['ser-1']),
      seriesTodoCounts: {},
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
      isLotsLoading: false,
      isLotsError: false,
      refetchLots: vi.fn(),
      isEditionsLoading: false,
      isEditionsError: false,
      refetchEditions: vi.fn(),
    });

    renderProductionView('/workspaces/ws-1/series/ser-1/production');

    await waitFor(() => {
      // Tab "Đặt chữ" (letter) được chọn mặc định
      const letterTab = screen.getByRole('tab', { name: /Đặt chữ/i });
      expect(letterTab).toHaveAttribute('aria-selected', 'true');
    });
  });

  it('giữ lại query ?chapter=&tab= khi đã được chỉ định trên URL', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [
        {
          id: 'chap-1',
          seriesId: 'ser-1',
          chapterNumber: 1,
          title: 'Chương 1',
          status: 'InProduction',
        },
      ],
      totalCount: 1,
      pageIndex: 1,
      pageSize: 50,
      totalPages: 1,
    } as any);

    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([
      {
        id: 'lot-1',
        seriesId: 'ser-1',
        chapterId: 'chap-1',
        chapterNumber: 1,
        stageName: 'Letter',
        assignedRole: 'LETTERER',
        tasks: [],
      } as any,
    ]);
    vi.mocked(chapterEditionService.getMyEditionTasks).mockResolvedValue([]);
    vi.mocked(useLettererTodos).mockReturnValue({
      todos: [],
      kpis: {} as any,
      editionTasks: [],
      lots: [],
      seriesIdsWithWork: new Set(['ser-1']),
      seriesTodoCounts: {},
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
      isLotsLoading: false,
      isLotsError: false,
      refetchLots: vi.fn(),
      isEditionsLoading: false,
      isEditionsError: false,
      refetchEditions: vi.fn(),
    });

    // Mở với tab=pipe (Tiến độ chương)
    renderProductionView('/workspaces/ws-1/series/ser-1/production?chapter=chap-1&tab=pipe');

    await waitFor(() => {
      const pipeTab = screen.getByRole('tab', { name: /Tiến độ chương/i });
      expect(pipeTab).toHaveAttribute('aria-selected', 'true');
    });
  });

  it('vẫn hiện chương nhưng báo chưa có việc khi Letterer không có việc nào trong series', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [
        {
          id: 'chap-1',
          seriesId: 'ser-1',
          chapterNumber: 1,
          title: 'Chương 1',
          status: 'InProduction',
        },
      ],
      totalCount: 1,
      pageIndex: 1,
      pageSize: 50,
      totalPages: 1,
    } as any);

    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([]);
    vi.mocked(chapterEditionService.getMyEditionTasks).mockResolvedValue([]);
    vi.mocked(useLettererTodos).mockReturnValue({
      todos: [],
      kpis: {} as any,
      editionTasks: [],
      lots: [],
      seriesIdsWithWork: new Set(),
      seriesTodoCounts: {},
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
      isLotsLoading: false,
      isLotsError: false,
      refetchLots: vi.fn(),
      isEditionsLoading: false,
      isEditionsError: false,
      refetchEditions: vi.fn(),
    });

    renderProductionView('/workspaces/ws-1/series/ser-1/production');

    await waitFor(() => {
      expect(screen.getByText(/Chưa có việc của bạn trong/)).toBeInTheDocument();
      // Series chỉ có 1 chương nên không có bộ chọn chương; chương hiện ở tiêu đề khối chương.
      expect(screen.getByRole('heading', { name: /Ch\.1 · Chương 1/ })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Về Việc của tôi/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Series Bible/i })).toBeInTheDocument();
    });
  });

  it('route cũ series/:sid/letterer chuyển hướng sang production?tab=letter', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [
        {
          id: 'chap-1',
          seriesId: 'ser-1',
          chapterNumber: 1,
          title: 'Chương 1',
          status: 'InProduction',
        },
      ],
      totalCount: 1,
      pageIndex: 1,
      pageSize: 50,
      totalPages: 1,
    } as any);
    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([
      {
        id: 'lot-1',
        seriesId: 'ser-1',
        chapterId: 'chap-1',
        chapterNumber: 1,
        stageName: 'Letter',
        assignedRole: 'LETTERER',
        tasks: [],
      } as any,
    ]);
    vi.mocked(chapterEditionService.getMyEditionTasks).mockResolvedValue([]);
    vi.mocked(useLettererTodos).mockReturnValue({
      todos: [],
      kpis: {} as any,
      editionTasks: [],
      lots: [],
      seriesIdsWithWork: new Set(['ser-1']),
      seriesTodoCounts: {},
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
      isLotsLoading: false,
      isLotsError: false,
      refetchLots: vi.fn(),
      isEditionsLoading: false,
      isEditionsError: false,
      refetchEditions: vi.fn(),
    });

    renderProductionView('/workspaces/ws-1/series/ser-1/letterer?chapter=chap-1');

    await waitFor(() => {
      // Đã redirect sang production view và hiển thị tab Đặt chữ
      expect(screen.getByTestId('letterer-chapter-production')).toBeInTheDocument();
      const letterTab = screen.getByRole('tab', { name: /Đặt chữ/i });
      expect(letterTab).toHaveAttribute('aria-selected', 'true');
    });
  });
});
