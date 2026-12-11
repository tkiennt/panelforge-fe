import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { EditorSeriesOverview } from './EditorSeriesOverview';
import { authService } from '@/services/auth.service';
import {
  seriesService,
  type ChapterProgressDto,
  type SeriesDetailDto,
  type SeriesProgressDto,
} from '@/services/series.service';
import { chapterService } from '@/services/chapter.service';
import { assignmentService } from '@/services/assignment.service';
import type { StageTaskDto, TaskGridDto, TaskGridStageDto } from '@/types/pipeline';
import { useEditorQueue } from '@/roles/editor/hooks';
import {
  makeCheck,
  makeEditorQueueResult,
  makeReadiness,
  makeSeries,
  renderWithProviders,
} from '@/roles/editor/test-utils';

vi.mock('@/services/auth.service', () => ({
  authService: { getMe: vi.fn() },
}));
vi.mock('@/services/series.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/series.service')>();
  return {
    ...actual,
    seriesService: { getSeriesById: vi.fn(), getSeriesProgress: vi.fn() },
  };
});
vi.mock('@/services/assignment.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/assignment.service')>();
  return {
    ...actual,
    assignmentService: {
      getSeriesReviewStats: vi.fn().mockResolvedValue({
        seriesId: 'ser-ksg',
        chapters: [],
        reasons: [{ reason: 'None', count: 3 }],
        decisions: [],
      }),
      getTaskGrid: vi.fn(),
    },
  };
});
vi.mock('@/services/pipeline.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/pipeline.service')>();
  return { ...actual, pipelineService: { fetchPipelineStages: vi.fn().mockResolvedValue([]) } };
});
vi.mock('@/services/chapter.service', () => ({
  chapterService: { getChapterReadiness: vi.fn() },
}));

vi.mock('@/roles/editor/hooks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/roles/editor/hooks')>();
  return { ...actual, useEditorQueue: vi.fn() };
});

const series: SeriesDetailDto = {
  ...makeSeries({ id: 'ser-ksg', title: 'Kiếm Sĩ Gió', format: 'Manga' }),
  chapters: [],
};

const chapter = (
  overrides: Partial<ChapterProgressDto> & { chapterId: string },
): ChapterProgressDto => ({
  chapterNumber: 1,
  title: null,
  status: 'InProduction',
  targetReleaseDate: '2026-12-06',
  pageCount: 24,
  panelCount: 120,
  percentComplete: 40,
  stages: [],
  assignmentsByStatus: {},
  overdueAssignments: 0,
  ...overrides,
});

const progress = (chapters: ChapterProgressDto[]): SeriesProgressDto => ({
  seriesId: 'ser-ksg',
  generatedAt: '2026-11-30T00:00:00Z',
  chapters,
  workload: [],
  overdue: [],
  burndown: [],
});

const gridStage = (id: string, name: string, stageOrder: number): TaskGridStageDto => ({
  id,
  name,
  stageOrder,
  isApprovalGate: false,
  granularity: 'Page',
  isEnabled: true,
  prerequisiteStageIds: [],
});

const task = (
  id: string,
  pipelineStageId: string,
  pageId: string,
  status: StageTaskDto['status'],
): StageTaskDto => ({
  id,
  pipelineStageId,
  pageId,
  status,
  isInputOutdated: false,
  isStartable: true,
  rowVersion: 1,
});

/** Ch.12: 2 trang, Phác thảo xong 1 / chờ duyệt 1, Lên mực chưa làm. */
const grid: TaskGridDto = {
  chapterId: 'ch-12',
  stages: [gridStage('s-1', 'Phác thảo', 1), gridStage('s-2', 'Lên mực', 2)],
  pages: [
    { id: 'p-1', pageNumber: 1 },
    { id: 'p-2', pageNumber: 2 },
  ],
  tasks: [task('t-1', 's-1', 'p-1', 'Approved'), task('t-2', 's-1', 'p-2', 'Submitted')],
  lots: [],
};

const renderView = () =>
  renderWithProviders(<EditorSeriesOverview workspaceRole='EDITOR' />, {
    path: '/workspaces/:workspaceId/series/:seriesId/overview',
    url: '/workspaces/ws-1/series/ser-ksg/overview',
  });

describe('E04 · EditorSeriesOverview', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(authService.getMe).mockResolvedValue({
      id: 'editor-1',
      email: 'editor@studio.test',
      role: 'USER',
      canCreateStudio: false,
    });
    vi.mocked(seriesService.getSeriesById).mockResolvedValue(series);
    vi.mocked(useEditorQueue).mockReturnValue(
      makeEditorQueueResult({
        queue: [
          {
            id: 'q-1',
            kind: 'Pencil',
            phase: 'Production',
            seriesId: 'ser-ksg',
            chapterId: 'ch-12',
            waitingSince: null,
            target: { screen: 'E11', chapterId: 'ch-12' },
          },
          {
            id: 'q-2',
            kind: 'Page',
            phase: 'Production',
            seriesId: 'ser-ksg',
            chapterId: 'ch-12',
            waitingSince: null,
            target: { screen: 'E11', chapterId: 'ch-12' },
          },
          {
            id: 'q-other',
            kind: 'Bible',
            phase: 'PreProduction',
            seriesId: 'ser-ttd',
            waitingSince: null,
            target: { screen: 'E05' },
          },
        ],
        countsByChapter: { 'ch-12': 2 },
      }),
    );
  });

  it('KPI Chờ bạn duyệt chỉ đếm mục của series này và liệt kê loại có mặt', async () => {
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue(
      progress([chapter({ chapterId: 'ch-12', chapterNumber: 12, title: 'Cơn bão đầu mùa' })]),
    );
    renderView();

    expect(await screen.findByText('Kiếm Sĩ Gió')).toBeInTheDocument();
    expect(screen.getByText('Chờ bạn duyệt')).toBeInTheDocument();
    expect(screen.getByText('Phác thảo · Trang')).toBeInTheDocument();
  });

  it('biến thể Editor không có nút “+ Chương” và không có lượt đọc', async () => {
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue(
      progress([chapter({ chapterId: 'ch-12', chapterNumber: 12 })]),
    );
    renderView();
    await screen.findByText('Kiếm Sĩ Gió');

    expect(screen.queryByRole('button', { name: /chương/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Lượt đọc/i)).not.toBeInTheDocument();
  });

  it('chương sản xuất: tiến độ công đoạn lấy từ lưới việc, có cổng bố cục và link tới lưới', async () => {
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue(
      progress([
        chapter({ chapterId: 'ch-12', chapterNumber: 12, title: 'Cơn bão đầu mùa' }),
        chapter({ chapterId: 'ch-10', chapterNumber: 10, status: 'HandedOffAndPublished' }),
      ]),
    );
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue(grid);
    renderView();

    expect(await screen.findByText('Tiến độ công đoạn · Ch.12 · 24 trang')).toBeInTheDocument();
    expect(await screen.findByTestId('stage-bar-s-1')).toBeInTheDocument();
    expect(screen.getByTestId('stage-gate-layout')).toHaveTextContent('1/2');
    expect(assignmentService.getTaskGrid).toHaveBeenCalledWith('ch-12');
    const row = screen.getByRole('link', { name: 'Ch.12 · Cơn bão đầu mùa' }).closest('tr')!;
    expect(within(row).getByText('2')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Ch\.10/ })).not.toBeInTheDocument();
    expect(chapterService.getChapterReadiness).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Lên mực' }));
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/workspaces/ws-1/series/ser-ksg/production?chapter=ch-12&tab=grid&stage=s-2',
    );
  });

  it('panel Việc chờ bạn chỉ liệt kê mục của series; hạn đã qua tô đỏ', async () => {
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue(
      progress([
        chapter({
          chapterId: 'ch-12',
          chapterNumber: 12,
          title: 'Cơn bão đầu mùa',
          targetReleaseDate: '2020-01-01',
        }),
      ]),
    );
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue(grid);
    renderView();

    const panel = await screen.findByTestId('panel-series-needs-you');
    expect(within(panel).getByTestId('series-needs-you-item-q-1')).toBeInTheDocument();
    expect(within(panel).getByTestId('series-needs-you-item-q-2')).toBeInTheDocument();
    expect(within(panel).queryByTestId('series-needs-you-item-q-other')).not.toBeInTheDocument();
    const row = (await screen.findByRole('link', { name: 'Ch.12 · Cơn bão đầu mùa' })).closest(
      'tr',
    )!;
    expect(row.querySelector('[data-overdue]')).not.toBeNull();
  });

  it('có việc chờ: khối nổi bật kèm số việc, nút Mở là CTA chính, bấm cả dòng để mở', async () => {
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue(
      progress([chapter({ chapterId: 'ch-12', chapterNumber: 12 })]),
    );
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue(grid);
    renderView();

    const panel = await screen.findByTestId('panel-series-needs-you');
    expect(panel).toHaveAttribute('data-emphasis', 'attention');
    expect(within(panel).getByTestId('panel-count')).toHaveTextContent('2');

    const item = within(panel).getByTestId('series-needs-you-item-q-1');
    expect(within(item).getByRole('button', { name: 'Mở' })).toHaveAttribute(
      'data-variant',
      'primary',
    );

    fireEvent.click(item);
    expect(await screen.findByTestId('location')).not.toHaveTextContent(
      '/workspaces/ws-1/series/ser-ksg/overview',
    );
  });

  it('series không còn việc chờ: panel thu về 1 dòng đã xử lý hết', async () => {
    vi.mocked(useEditorQueue).mockReturnValue(makeEditorQueueResult({ queue: [] }));
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue(
      progress([chapter({ chapterId: 'ch-12', chapterNumber: 12 })]),
    );
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue(grid);
    renderView();

    expect(await screen.findByTestId('series-needs-you-empty')).toHaveTextContent(
      'Đã xử lý hết việc của series này.',
    );
  });

  it('shows retry and an unknown count when the review queue is unavailable', async () => {
    const refetch = vi.fn();
    vi.mocked(useEditorQueue).mockReturnValue(
      makeEditorQueueResult({ queue: [], isError: true, refetch }),
    );
    renderView();

    const panel = await screen.findByTestId('panel-series-needs-you');
    const kpi = screen.getByTestId('kpi-link-waiting');
    expect(kpi).toHaveTextContent('Chưa tải đủ dữ liệu');
    expect(kpi).not.toHaveTextContent('Đã xử lý hết');
    fireEvent.click(within(panel).getByRole('button', { name: 'Thử lại' }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it('không có chương sản xuất: khối Tiền SX lấy từ readiness SCRIPT/BIBLE/SETUP', async () => {
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue(
      progress([
        chapter({
          chapterId: 'ch-13',
          chapterNumber: 13,
          title: 'Người lạ',
          status: 'PreProduction',
        }),
      ]),
    );
    vi.mocked(chapterService.getChapterReadiness).mockResolvedValue(
      makeReadiness({
        chapterId: 'ch-13',
        checks: [makeCheck('SCRIPT', true), makeCheck('BIBLE', false), makeCheck('SETUP', true)],
      }),
    );
    renderView();

    expect(
      await screen.findByText('Tiền sản xuất · điều kiện để Producer bắt đầu'),
    ).toBeInTheDocument();
    expect(await screen.findByText('2/3')).toBeInTheDocument();
    expect(chapterService.getChapterReadiness).toHaveBeenCalledWith('ch-13');
    const preLink = screen.getByText('2/3').closest('a')!;
    expect(preLink).toHaveAttribute(
      'href',
      '/workspaces/ws-1/series/ser-ksg/script/editor?chapterId=ch-13',
    );
  });

  it('bấm hàng bảng chương mở tab sản xuất của chương', async () => {
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue(grid);
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue(
      progress([chapter({ chapterId: 'ch-12', chapterNumber: 12, title: 'Cơn bão đầu mùa' })]),
    );
    renderView();
    const link = await screen.findByRole('link', { name: 'Ch.12 · Cơn bão đầu mùa' });
    fireEvent.click(link.closest('tr')!);
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/workspaces/ws-1/series/ser-ksg/production?chapter=ch-12',
    );
  });

  it('hiển thị lý do từ thống kê của bộ truyện', async () => {
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue(
      progress([chapter({ chapterId: 'ch-12', chapterNumber: 12, title: 'Cơn bão đầu mùa' })]),
    );
    renderView();
    await screen.findByText('Kiếm Sĩ Gió');
    expect(await screen.findByText('Chưa phân loại')).toBeInTheDocument();
  });
});
