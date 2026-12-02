import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PipelineTab } from './PipelineTab';
import { assignmentService } from '@/services/assignment.service';
import { pipelineService } from '@/services/pipeline.service';
import type { ProducerChapterInfo } from '@/roles/producer/lib/chapterProduction';

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    getTaskGrid: vi.fn(),
  },
}));

vi.mock('@/services/pipeline.service', () => ({
  pipelineService: {
    getPipelineStages: vi.fn(),
  },
}));

describe('PipelineTab (P13)', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
  });

  const baseChapterInfo: ProducerChapterInfo = {
    chapter: {
      id: 'chap-1',
      seriesId: 'series-1',
      chapterNumber: 1,
      title: 'Khởi đầu mới',
      status: 'InProduction',
      versionVector: 1,
      createdAt: '2026-11-20T00:00:00Z',
      scenesCount: 2,
      pagesCount: 4,
      targetReleaseDate: '2026-12-10T00:00:00Z',
    },
    phase: 'production',
    locked: false,
    prog: [100, 50, 0],
    pageCount: 4,
    targetReleaseDate: '2026-12-10T00:00:00Z',
  };

  const mockStages = [
    { id: 'stg-1', name: 'Phác thảo', stageOrder: 1 },
    { id: 'stg-2', name: 'Đi nét', stageOrder: 2 },
    { id: 'stg-3', name: 'Chữ', stageOrder: 3 },
  ];

  const mockGrid = {
    chapterId: 'chap-1',
    stages: mockStages,
    pages: [
      { id: 'p-1', pageNumber: 1 },
      { id: 'p-2', pageNumber: 2 },
    ],
    lots: [],
    tasks: [
      {
        id: 't1',
        pipelineStageId: 'stg-1',
        pageId: 'p-1',
        status: 'Approved' as const,
        rowVersion: 1,
        isInputOutdated: false,
        isStartable: true,
      },
      {
        id: 't2',
        pipelineStageId: 'stg-1',
        pageId: 'p-2',
        status: 'Approved' as const,
        rowVersion: 1,
        isInputOutdated: false,
        isStartable: true,
      },
      {
        id: 't3',
        pipelineStageId: 'stg-2',
        pageId: 'p-1',
        status: 'InProgress' as const,
        rowVersion: 1,
        isInputOutdated: false,
        isStartable: true,
      },
      {
        id: 't4',
        pipelineStageId: 'stg-2',
        pageId: 'p-2',
        status: 'Unassigned' as const,
        rowVersion: 1,
        isInputOutdated: false,
        isStartable: true,
      },
    ],
  };

  const renderComponent = (
    info: ProducerChapterInfo = baseChapterInfo,
    onNavigateTab = vi.fn(),
  ) => {
    return render(
      <QueryClientProvider client={queryClient}>
        <PipelineTab chapterInfo={info} onNavigateTab={onNavigateTab} />
      </QueryClientProvider>,
    );
  };

  it('Tiền SX: giữ trạng thái trống và có nút "Xem tiền sản xuất"', () => {
    const preInfo: ProducerChapterInfo = {
      ...baseChapterInfo,
      phase: 'preProduction',
    };
    const onNavigateTab = vi.fn();

    renderComponent(preInfo, onNavigateTab);

    expect(screen.getByText('Chương 1 chưa bắt đầu sản xuất.')).toBeInTheDocument();
    const btn = screen.getByRole('button', { name: /Xem tiền sản xuất/ });
    expect(btn).toBeInTheDocument();
    fireEvent.click(btn);
    expect(onNavigateTab).toHaveBeenCalledWith('pre');
  });

  it('Sản xuất: render Panel "Pipeline sản xuất", các thẻ công đoạn và StageLegend', async () => {
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue(mockGrid as any);
    vi.mocked(pipelineService.getPipelineStages).mockResolvedValue(mockStages as any);

    const onNavigateTab = vi.fn();
    renderComponent(baseChapterInfo, onNavigateTab);

    await waitFor(() => {
      expect(screen.getByText('Phác thảo')).toBeInTheDocument();
    });

    expect(screen.getByText('Editor duyệt bố cục')).toBeInTheDocument();
    expect(screen.getByText('Cổng trước Đi nét')).toBeInTheDocument();
    expect(screen.getByText('Đi nét')).toBeInTheDocument();
    expect(screen.getByText('Chữ')).toBeInTheDocument();
    expect(screen.getByText('Editor duyệt trang cuối')).toBeInTheDocument();
    expect(screen.getByText('Producer chốt')).toBeInTheDocument();

    // Bấm thẻ công đoạn chuyển sang grid với stageId
    fireEvent.click(screen.getByText('Đi nét'));
    expect(onNavigateTab).toHaveBeenCalledWith('grid', 'stg-2');
  });

  it('Hậu kỳ: Producer chốt có nút Chốt chương / Bàn giao và bấm chuyển tab postproduction', async () => {
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue(mockGrid as any);
    vi.mocked(pipelineService.getPipelineStages).mockResolvedValue(mockStages as any);

    const postInfo: ProducerChapterInfo = {
      ...baseChapterInfo,
      phase: 'postProduction',
      locked: false,
    };
    const onNavigateTab = vi.fn();

    renderComponent(postInfo, onNavigateTab);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Chốt chương' })).toBeInTheDocument();
    });

    const signOffBtn = screen.getByRole('button', { name: 'Chốt chương' });
    fireEvent.click(signOffBtn);
    expect(onNavigateTab).toHaveBeenCalledWith('postproduction');
  });
});
