import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, within } from '@testing-library/react';
import { EditorSeriesCrewView } from './EditorSeriesCrewView';
import {
  seriesService,
  type SeriesDetailDto,
  type SeriesMemberDto,
} from '@/services/series.service';
import { chapterService } from '@/services/chapter.service';
import { assignmentService } from '@/services/assignment.service';
import { pipelineService, type SeriesPipelineDto } from '@/services/pipeline.service';
import type { StageTaskLotDto, TaskGridDto } from '@/types';
import {
  makeChapter,
  makeCheck,
  makeReadiness,
  makeSeries,
  paged,
  renderWithProviders,
} from '@/roles/editor/test-utils';

vi.mock('@/services/series.service', () => ({
  seriesService: { getSeriesById: vi.fn(), getSeriesMembers: vi.fn() },
}));
vi.mock('@/services/chapter.service', () => ({
  chapterService: { getChaptersBySeries: vi.fn(), getChapterReadiness: vi.fn() },
}));
vi.mock('@/services/assignment.service', () => ({
  assignmentService: { getTaskGrid: vi.fn() },
}));
vi.mock('@/services/pipeline.service', () => ({
  pipelineService: { getSeriesPipeline: vi.fn() },
}));

const series: SeriesDetailDto = {
  ...makeSeries({ id: 'ser-ksg', title: 'Kiếm Sĩ Gió' }),
  chapters: [],
};

const member = (userId: string, fullName: string, seriesRole: string): SeriesMemberDto => ({
  id: `m-${userId}`,
  seriesId: 'ser-ksg',
  userId,
  fullName,
  email: `${userId}@studio.test`,
  seriesRole,
  joinedAt: '2026-10-01T00:00:00Z',
  status: 'Active',
});

const pipeline: SeriesPipelineDto = {
  id: 'pl-1',
  seriesId: 'ser-ksg',
  name: 'Manga',
  stages: [
    {
      id: 'stg-sketch',
      name: 'Phác thảo',
      slug: 'sketch',
      stageOrder: 1,
      isApprovalGate: false,
      isInitial: true,
      isTerminal: false,
    },
  ],
  transitions: [],
};

const lot = (overrides: Partial<StageTaskLotDto> & { id: string }): StageTaskLotDto => ({
  pipelineStageId: 'stg-sketch',
  assigneeUserId: 'artist-1',
  assignedRole: 'ARTIST',
  status: 'Active',
  isOverdue: false,
  taskCount: 24,
  approvedCount: 20,
  rowVersion: 1,
  ...overrides,
});

const grid: TaskGridDto = {
  chapterId: 'ch-12',
  stages: [],
  pages: [],
  tasks: [],
  lots: [
    lot({ id: 'lot-1' }),
    lot({ id: 'lot-2', taskCount: 4, approvedCount: 0, isOverdue: true }),
  ],
};

const renderView = () =>
  renderWithProviders(<EditorSeriesCrewView />, {
    path: '/workspaces/:workspaceId/series/:seriesId/crew',
    url: '/workspaces/ws-1/series/ser-ksg/crew',
  });

describe('E06 · EditorSeriesCrewView (chỉ xem)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(seriesService.getSeriesById).mockResolvedValue(series);
    vi.mocked(seriesService.getSeriesMembers).mockResolvedValue([
      member('artist-1', 'Minh Anh', 'Artist'),
      member('writer-1', 'Thảo My', 'Writer'),
    ]);
    vi.mocked(pipelineService.getSeriesPipeline).mockResolvedValue(pipeline);
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue(
      paged([
        makeChapter({
          id: 'ch-12',
          seriesId: 'ser-ksg',
          chapterNumber: 12,
          status: 'InProduction',
        }),
        makeChapter({
          id: 'ch-13',
          seriesId: 'ser-ksg',
          chapterNumber: 13,
          status: 'PreProduction',
        }),
        makeChapter({
          id: 'ch-10',
          seriesId: 'ser-ksg',
          chapterNumber: 10,
          status: 'HandedOffAndPublished',
        }),
      ]),
    );
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue(grid);
    vi.mocked(chapterService.getChapterReadiness).mockImplementation(async (chapterId: string) =>
      makeReadiness({
        chapterId,
        checks:
          chapterId === 'ch-13'
            ? [makeCheck('SETUP', false, 'ASSIGNMENTS')]
            : [makeCheck('SETUP', true, 'ASSIGNMENTS')],
      }),
    );
  });

  it('không render nút ghi và hiện chip Chỉ xem', async () => {
    renderView();
    expect(await screen.findByText('Minh Anh')).toBeInTheDocument();
    expect(screen.getByText('Chỉ xem · Producer phân công')).toBeInTheDocument();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryByText(/Phân công/i, { selector: 'button' })).not.toBeInTheDocument();
  });

  it('cột theo chương đang làm, ô phân công và việc mở kèm số trễ', async () => {
    renderView();
    const row = (await screen.findByText('Minh Anh')).closest('tr')!;
    expect(screen.getByRole('columnheader', { name: /Ch\.12/ })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Ch\.13/ })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: /Ch\.10/ })).not.toBeInTheDocument();
    expect(await within(row).findByText('Phác thảo · 24 ô, Phác thảo · 4 ô')).toBeInTheDocument();
    // open = (24-20) + (4-0) = 8; 1 lô trễ
    expect(within(row).getByText('8')).toBeInTheDocument();
    expect(within(row).getByText('1 trễ')).toBeInTheDocument();
    // chương Tiền SX không tải lưới việc
    expect(assignmentService.getTaskGrid).toHaveBeenCalledTimes(1);
    expect(assignmentService.getTaskGrid).toHaveBeenCalledWith('ch-12');
  });

  it('cảnh báo thiếu phân công khi readiness SETUP chưa đạt', async () => {
    renderView();
    expect(await screen.findByText(/Ch\.13 chưa phân công đủ/)).toBeInTheDocument();
    expect(screen.queryByText(/Ch\.12.*chưa phân công đủ/)).not.toBeInTheDocument();
  });

  it('không có cảnh báo khi mọi chương đủ phân công', async () => {
    vi.mocked(chapterService.getChapterReadiness).mockImplementation(async (chapterId: string) =>
      makeReadiness({ chapterId, checks: [makeCheck('SETUP', true, 'ASSIGNMENTS')] }),
    );
    renderView();
    await screen.findByText('Minh Anh');
    await screen.findByText('8');
    expect(screen.queryByText(/chưa phân công đủ/)).not.toBeInTheDocument();
  });
});
