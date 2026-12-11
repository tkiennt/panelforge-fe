import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, within } from '@testing-library/react';
import { EditorSeriesCrewView } from './EditorSeriesCrewView';
import {
  seriesService,
  SeriesRequestError,
  type SeriesDetailDto,
  type SeriesMemberDto,
} from '@/services/series.service';
import { workspaceService } from '@/services/workspace.service';
import { makeSeries, renderWithProviders } from '@/roles/editor/test-utils';

vi.mock('@/services/series.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/series.service')>();
  return {
    ...actual,
    seriesService: {
      getSeriesById: vi.fn(),
      getSeriesMembers: vi.fn(),
      getSeriesProgress: vi.fn(),
    },
  };
});

vi.mock('@/services/workspace.service', () => ({
  workspaceService: {
    getMembers: vi.fn(),
  },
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

const renderView = () =>
  renderWithProviders(<EditorSeriesCrewView />, {
    path: '/workspaces/:workspaceId/series/:seriesId/crew',
    url: '/workspaces/ws-1/series/ser-ksg/crew',
  });

describe('E06 · EditorSeriesCrewView (như Producer, chỉ xem)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(seriesService.getSeriesById).mockResolvedValue(series);
    vi.mocked(seriesService.getSeriesMembers).mockResolvedValue([
      member('artist-1', 'Minh Anh', 'Artist'),
      member('writer-1', 'Thảo My', 'Writer'),
    ]);
    vi.mocked(workspaceService.getMembers).mockResolvedValue([
      { userId: 'artist-1', phoneNumber: '0901234567' } as any,
    ]);
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue({ workload: [] } as any);
  });

  it('hiển thị danh sách nhân sự giống Producer nhưng ở chế độ chỉ xem (không nút quản lý/xóa)', async () => {
    renderView();

    const crewBody = await screen.findByTestId('crew-table-body');
    expect(within(crewBody).getByText('Minh Anh')).toBeInTheDocument();
    expect(within(crewBody).getByText('artist-1@studio.test')).toBeInTheDocument();
    expect(within(crewBody).getByText('0901234567')).toBeInTheDocument();
    expect(within(crewBody).getByText('Thảo My')).toBeInTheDocument();

    expect(screen.getByText('Chỉ xem · Producer phân công')).toBeInTheDocument();
    expect(screen.queryByText('Quản lý thành viên')).not.toBeInTheDocument();
    expect(screen.queryByText('Bảng việc')).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Thao tác' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('remove-crew-member-artist-1')).not.toBeInTheDocument();
  });

  it('hiển thị bảng Khối lượng theo người giống Producer', async () => {
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue({
      workload: [
        {
          userId: 'writer-1',
          fullName: 'Thảo My',
          role: 'Writer',
          open: 2,
          overdue: 0,
          waitingReview: 1,
          done: 5,
        },
        {
          userId: 'artist-1',
          fullName: 'Minh Anh',
          role: 'Artist',
          open: 6,
          overdue: 2,
          waitingReview: 3,
          done: 10,
        },
      ],
    } as any);

    renderView();

    const workloadBody = await screen.findByTestId('workload-table-body');
    expect(await within(workloadBody).findByText('Minh Anh')).toBeInTheDocument();
    expect(within(workloadBody).getByText('Thảo My')).toBeInTheDocument();
    expect(within(workloadBody).getByText('6')).toBeInTheDocument();
    expect(within(workloadBody).getByText('10')).toBeInTheDocument();
  });

  it('getSeriesProgress reject với lỗi có status: 403 → ẩn panel khối lượng, không có Alert', async () => {
    vi.mocked(seriesService.getSeriesProgress).mockRejectedValueOnce(
      new SeriesRequestError('Forbidden', 403),
    );
    renderView();
    await screen.findByText('Minh Anh');
    expect(screen.queryByTestId('workload-table-body')).not.toBeInTheDocument();
    expect(screen.queryByText('Khối lượng theo người')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
