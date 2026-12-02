import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PipelineTab } from './PipelineTab';
import { assignmentService } from '@/services/assignment.service';
import { pipelineService } from '@/services/pipeline.service';
import type { ProducerChapterInfo } from '@/roles/producer/lib/chapterProduction';
import type { PipelineStageDto } from '@/services/pipeline.service';
import type { StageTaskDto, StageTaskStatus, TaskGridDto } from '@/types';

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    getTaskGrid: vi.fn(),
  },
}));

vi.mock('@/services/pipeline.service', () => ({
  pipelineService: {
    fetchPipelineStages: vi.fn(),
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
    vi.mocked(pipelineService.fetchPipelineStages).mockResolvedValue(mockStages as any);

    const onNavigateTab = vi.fn();
    renderComponent(baseChapterInfo, onNavigateTab);

    await waitFor(() => {
      expect(screen.getByText('Phác thảo')).toBeInTheDocument();
    });

    expect(screen.getByTestId('pipeline-layout-gate')).toHaveAttribute(
      'aria-label',
      expect.stringContaining('Editor duyệt bố cục · Cổng trước Đi nét'),
    );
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
    vi.mocked(pipelineService.fetchPipelineStages).mockResolvedValue(mockStages as any);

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

describe('PipelineTab chỉ xem (Editor / Letterer)', () => {
  const stage = (
    id: string,
    name: string,
    stageOrder: number,
    extra: Partial<PipelineStageDto> = {},
  ): PipelineStageDto => ({
    id,
    name,
    slug: id,
    stageOrder,
    isApprovalGate: false,
    isInitial: stageOrder === 1,
    isTerminal: false,
    isEnabled: true,
    ...extra,
  });

  const stages: PipelineStageDto[] = [
    stage('ink', 'Đi nét', 2),
    stage('sketch', 'Phác thảo', 1),
    stage('color', 'Tô màu', 3, { isEnabled: false }),
    stage('letter', 'Chữ', 4),
  ];

  let seq = 0;
  const task = (
    pipelineStageId: string,
    pageId: string,
    status: StageTaskStatus,
  ): StageTaskDto => ({
    id: `t-${++seq}`,
    pipelineStageId,
    pageId,
    status,
    isInputOutdated: false,
    isStartable: true,
    rowVersion: 1,
  });

  const makeGrid = (tasks: StageTaskDto[]): TaskGridDto => ({
    chapterId: 'ch-12',
    stages: [],
    pages: [
      { id: 'p1', pageNumber: 1 },
      { id: 'p2', pageNumber: 2 },
      { id: 'p3', pageNumber: 3 },
    ],
    lots: [],
    tasks,
  });

  const grid = makeGrid([
    task('sketch', 'p1', 'Approved'),
    task('sketch', 'p2', 'Approved'),
    task('sketch', 'p3', 'Submitted'),
    task('ink', 'p1', 'Approved'),
    task('ink', 'p2', 'ReworkRequired'),
    task('ink', 'p3', 'Assigned'),
    task('color', 'p1', 'Assigned'),
    task('letter', 'p1', 'Approved'),
    task('letter', 'p2', 'InProgress'),
    task('letter', 'p3', 'Cancelled'),
  ]);

  const chapterInfo = (phase: ProducerChapterInfo['phase']) => ({
    chapter: {
      id: 'ch-12',
      seriesId: 'series-1',
      chapterNumber: 12,
      title: 'Chương 12',
      status: 'InProduction' as const,
      versionVector: 1,
      createdAt: '2026-11-20T00:00:00Z',
      scenesCount: 1,
      pagesCount: 3,
    },
    phase,
  });

  const renderReadOnly = (
    overrides: {
      phase?: ProducerChapterInfo['phase'];
      gateStageId?: string | null;
      taskGrid?: TaskGridDto;
    } = {},
  ) => {
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue(overrides.taskGrid ?? grid);
    const onNavigateTab = vi.fn();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <PipelineTab
          chapterInfo={chapterInfo(overrides.phase ?? 'production')}
          onNavigateTab={onNavigateTab}
          readOnly
          gateStageId={overrides.gateStageId === undefined ? 'sketch' : overrides.gateStageId}
          pipelineStages={{ stages, isLoading: false, isError: false, onRetry: vi.fn() }}
        />
      </QueryClientProvider>,
    );
    return onNavigateTab;
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Tiền SX: nút "Xem kịch bản" chuyển sang tab tiền sản xuất', () => {
    const onNavigateTab = renderReadOnly({ phase: 'preProduction' });
    fireEvent.click(screen.getByRole('button', { name: 'Xem kịch bản' }));
    expect(onNavigateTab).toHaveBeenCalledWith('pre');
  });

  it('tiêu đề "chỉ xem", bỏ công đoạn tắt và không tự tải pipeline', async () => {
    renderReadOnly();
    expect(await screen.findByTestId('pipeline-stage-sketch')).toBeInTheDocument();
    expect(screen.getByText('Pipeline sản xuất · 3 trang · chỉ xem')).toBeInTheDocument();
    expect(screen.getByTestId('pipeline-stage-ink')).toBeInTheDocument();
    expect(screen.getByTestId('pipeline-stage-letter')).toBeInTheDocument();
    expect(screen.queryByTestId('pipeline-stage-color')).not.toBeInTheDocument();
    expect(screen.queryByText('Tô màu')).not.toBeInTheDocument();
    expect(pipelineService.fetchPipelineStages).not.toHaveBeenCalled();
  });

  it('cổng duyệt bố cục đứng sau gateStageId', async () => {
    renderReadOnly();
    const gate = await screen.findByTestId('pipeline-layout-gate');
    expect(gate).toHaveAttribute('aria-label', expect.stringContaining('Cổng trước Đi nét'));
    expect(gate).toHaveTextContent('2/3');
  });

  it('không có cổng khi gateStageId = null', async () => {
    renderReadOnly({ gateStageId: null });
    expect(await screen.findByTestId('pipeline-stage-sketch')).toBeInTheDocument();
    expect(screen.queryByTestId('pipeline-layout-gate')).not.toBeInTheDocument();
  });

  it('"Editor duyệt trang cuối" bỏ qua ô đã huỷ và công đoạn tắt', async () => {
    renderReadOnly({
      taskGrid: makeGrid([
        task('sketch', 'p1', 'Approved'),
        task('sketch', 'p2', 'Approved'),
        task('sketch', 'p3', 'Approved'),
        task('ink', 'p1', 'Approved'),
        task('ink', 'p2', 'ReworkRequired'),
        task('ink', 'p3', 'Approved'),
        task('color', 'p1', 'Assigned'),
        task('letter', 'p1', 'Approved'),
        task('letter', 'p2', 'Approved'),
        task('letter', 'p3', 'Cancelled'),
      ]),
    });
    const finalReview = await screen.findByTestId('pipeline-final-review');
    await waitFor(() => expect(finalReview).toHaveTextContent('2/3'));
  });

  it('bấm thẻ công đoạn mở tab Phân công kèm stage', async () => {
    const onNavigateTab = renderReadOnly();
    fireEvent.click(await screen.findByTestId('pipeline-stage-ink'));
    expect(onNavigateTab).toHaveBeenCalledWith('grid', 'ink');
  });

  it('Hậu kỳ: không có nút Chốt chương, hiện "Chờ Producer chốt"', async () => {
    renderReadOnly({ phase: 'postProduction' });
    expect(await screen.findByText('Chờ Producer chốt')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Chốt chương' })).not.toBeInTheDocument();
  });
});
