import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { seriesService, type SeriesMemberDto } from '@/services/series.service';
import { renderWithProviders } from '@/roles/editor/test-utils';
import { SeriesCrewDialog } from './SeriesCrewDialog';

vi.mock('@/services/series.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/series.service')>();
  return { ...actual, seriesService: { getSeriesMembers: vi.fn() } };
});

vi.mock('@/roles/producer/modals/SeriesMembersModal', () => ({
  SeriesMembersModal: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div data-testid='producer-members-modal' /> : null,
}));

const member = (userId: string, fullName: string, seriesRole: string): SeriesMemberDto => ({
  id: `m-${userId}`,
  seriesId: 'ser-1',
  userId,
  fullName,
  email: `${userId}@studio.test`,
  seriesRole,
  joinedAt: '2026-10-01T00:00:00Z',
  status: 'Active',
});

const route = {
  path: '/workspaces/:workspaceId/series/:seriesId/overview',
  url: '/workspaces/ws-1/series/ser-1/overview',
};

describe('SeriesCrewDialog (RDS-V02)', () => {
  beforeEach(() => {
    vi.mocked(seriesService.getSeriesMembers).mockReset();
    vi.mocked(seriesService.getSeriesMembers).mockResolvedValue([
      member('u1', 'Minh Anh', 'Writer'),
      member('u2', 'Bao Chau', 'Artist'),
    ]);
  });

  const props = {
    isOpen: true,
    workspaceId: 'ws-1',
    seriesId: 'ser-1',
    seriesTitle: 'Kiếm Sĩ Mưa',
  };

  it('gives the Producer the member manager (add, remove, change role)', () => {
    renderWithProviders(<SeriesCrewDialog {...props} canManage onClose={vi.fn()} />, route);

    expect(screen.getByTestId('producer-members-modal')).toBeInTheDocument();
    expect(screen.queryByTestId('series-crew-dialog')).not.toBeInTheDocument();
  });

  it('shows other roles a read-only list read from the series members endpoint', async () => {
    const onClose = vi.fn();
    renderWithProviders(<SeriesCrewDialog {...props} canManage={false} onClose={onClose} />, route);

    expect(await screen.findByText('Minh Anh')).toBeInTheDocument();
    expect(screen.getByText('Bao Chau')).toBeInTheDocument();
    expect(seriesService.getSeriesMembers).toHaveBeenCalledWith('ws-1', 'ser-1');
    expect(screen.queryByTestId('producer-members-modal')).not.toBeInTheDocument();

    await userEvent.setup().click(screen.getByRole('button', { name: /Đóng|Close/ }));
    expect(onClose).toHaveBeenCalled();
  });
});
