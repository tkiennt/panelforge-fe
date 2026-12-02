import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RoleChapterProductionView, type ProductionRole } from './RoleChapterProductionView';
import { chapterService } from '@/services/chapter.service';
import { seriesService } from '@/services/series.service';
import { pipelineService } from '@/services/pipeline.service';
import { assignmentService } from '@/services/assignment.service';
import { authService } from '@/services/auth.service';
import { ToastProvider } from '@/shared/context/ToastContext';

vi.mock('@/services/chapter.service');
vi.mock('@/services/series.service');
vi.mock('@/services/pipeline.service');
vi.mock('@/services/assignment.service');
vi.mock('@/services/auth.service');

const render$ = (role: ProductionRole, url: string) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route path='/workspaces/:workspaceId/series/:seriesId'>
              <Route path='artist' element={<RoleChapterProductionView role={role} />} />
              <Route path='script' element={<RoleChapterProductionView role={role} />} />
              <Route path='artist/desk' element={<div data-testid='artist-desk' />} />
              <Route path='script/editor' element={<div data-testid='script-editor' />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
};

const stages = [
  { id: 'st-pencil', name: 'Pencil', slug: 'pencil', stageOrder: 1, allowedRole: 'Artist' },
  { id: 'st-ink', name: 'Ink', slug: 'ink', stageOrder: 2, allowedRole: 'Artist' },
  { id: 'st-letter', name: 'Letter', slug: 'lettering', stageOrder: 3, allowedRole: 'Letterer' },
];

describe('RoleChapterProductionView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(authService.getMe).mockResolvedValue({ id: 'me' } as any);
    vi.mocked(seriesService.getSeriesById).mockResolvedValue({ id: 'ser-1', title: 'TĐH' } as any);
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue({ chapters: [] } as any);
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [
        { id: 'c1', seriesId: 'ser-1', chapterNumber: 1, title: 'Một', status: 'InProduction' },
        { id: 'c2', seriesId: 'ser-1', chapterNumber: 2, title: 'Hai', status: 'PreProduction' },
        { id: 'c3', seriesId: 'ser-1', chapterNumber: 3, title: 'Ba', status: 'InProduction' },
      ],
    } as any);
    vi.mocked(pipelineService.getSeriesPipeline).mockResolvedValue({ stages } as any);
    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([]);
    vi.mocked(assignmentService.fetchChangeRequests).mockResolvedValue([]);
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'c1',
      stages,
      pages: [
        { id: 'p1', pageNumber: 1 },
        { id: 'p2', pageNumber: 2 },
      ],
      tasks: [
        {
          id: 't1',
          pageId: 'p1',
          pipelineStageId: 'st-pencil',
          assigneeUserId: 'me',
          status: 'Approved',
        },
        {
          id: 't2',
          pageId: 'p1',
          pipelineStageId: 'st-ink',
          assigneeUserId: 'me',
          status: 'InProgress',
        },
        {
          id: 't3',
          pageId: 'p2',
          pipelineStageId: 'st-letter',
          assigneeUserId: 'me',
          status: 'InProgress',
        },
      ],
      lots: [],
    } as any);
  });

  it('Artist: lists every chapter, counts only Pencil/Ink/Color work and opens the art desk', async () => {
    render$('ARTIST', '/workspaces/ws-1/series/ser-1/artist?chapter=c1');

    expect(await screen.findByTestId('artist-chapter-production')).toBeInTheDocument();
    expect(screen.getByTitle('Một')).toBeInTheDocument();
    expect(screen.getByTitle('Hai')).toBeInTheDocument();
    expect(screen.getByTitle('Ba')).toBeInTheDocument();

    // Trang 1: Ink đang làm (Pencil đã duyệt bỏ qua); trang 2 chỉ có ô Letter nên không tính.
    const openBtn = await screen.findByRole('button', { name: /Mở bàn vẽ · Trang 1/ });
    expect(screen.getByRole('button', { name: /Trang 2 · Không có việc của bạn/ })).toBeDisabled();

    fireEvent.click(openBtn);
    expect(await screen.findByTestId('artist-desk')).toBeInTheDocument();
  });

  it('Writer: shows the script panel and opens the script editor', async () => {
    render$('WRITER', '/workspaces/ws-1/series/ser-1/script');

    expect(await screen.findByTestId('writer-chapter-production')).toBeInTheDocument();
    // Mặc định chọn chương đang viết kịch bản (Tiền kỳ).
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 3, name: /Kịch bản Ch.2/ })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole('button', { name: /Mở soạn kịch bản/ }));
    expect(await screen.findByTestId('script-editor')).toBeInTheDocument();
  });
});
