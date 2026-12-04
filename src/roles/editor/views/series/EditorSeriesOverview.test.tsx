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
import { getChangeRequestReasons } from '@/services/pending/editorDashboard.adapter';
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
        decisions: [],
      }),
    },
  };
});
vi.mock('@/services/chapter.service', () => ({
  chapterService: { getChapterReadiness: vi.fn() },
}));
vi.mock('@/services/pending/editorDashboard.adapter', () => ({
  getChangeRequestReasons: vi.fn().mockResolvedValue([]),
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

  it('chương sản xuất: hiện tiến độ công đoạn; bảng bỏ chương đã phát hành, cột Chờ bạn đúng', async () => {
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue(
      progress([
        chapter({
          chapterId: 'ch-12',
          chapterNumber: 12,
          title: 'Cơn bão đầu mùa',
          stages: [
            {
              stageId: 's-1',
              name: 'Phác thảo',
              stageOrder: 1,
              notStarted: 0,
              inProgress: 2,
              submitted: 1,
              inReview: 1,
              changesRequested: 0,
              approved: 20,
            },
          ],
        }),
        chapter({ chapterId: 'ch-10', chapterNumber: 10, status: 'HandedOffAndPublished' }),
      ]),
    );
    renderView();

    expect(await screen.findByText('Tiến độ công đoạn · Ch.12 · 24 trang')).toBeInTheDocument();
    expect(screen.getByText('Phác thảo')).toBeInTheDocument();
    const row = screen.getByRole('link', { name: 'Ch.12 · Cơn bão đầu mùa' }).closest('tr')!;
    expect(within(row).getByText('2')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Ch\.10/ })).not.toBeInTheDocument();
    expect(chapterService.getChapterReadiness).not.toHaveBeenCalled();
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
      '/workspaces/ws-1/series/ser-ksg/production?chapter=ch-13&tab=script',
    );
  });

  it('bấm hàng bảng chương mở tab sản xuất của chương', async () => {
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

  it('gọi getChangeRequestReasons với seriesId để lọc lý do theo series', async () => {
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue(
      progress([chapter({ chapterId: 'ch-12', chapterNumber: 12, title: 'Cơn bão đầu mùa' })]),
    );
    renderView();
    await screen.findByText('Kiếm Sĩ Gió');
    expect(getChangeRequestReasons).toHaveBeenCalledWith('ws-1', null, undefined, 'ser-ksg');
  });
});
