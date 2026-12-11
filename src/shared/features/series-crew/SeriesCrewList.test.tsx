import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import { SeriesCrewList } from './SeriesCrewList';
import { seriesService, type SeriesMemberDto } from '@/services/series.service';
import { renderWithProviders } from '@/roles/editor/test-utils';

vi.mock('@/services/series.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/series.service')>();
  return { ...actual, seriesService: { getSeriesMembers: vi.fn() } };
});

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

describe('SeriesCrewList', () => {
  beforeEach(() => {
    vi.mocked(seriesService.getSeriesMembers).mockReset();
  });

  it('lists member names and roles without any edit controls', async () => {
    vi.mocked(seriesService.getSeriesMembers).mockResolvedValue([
      member('u1', 'Minh Anh', 'Writer'),
      member('u2', 'Bao Chau', 'Artist'),
    ]);
    renderWithProviders(<SeriesCrewList seriesId='ser-1' />, {
      path: '/workspaces/:workspaceId/series/:seriesId/crew',
      url: '/workspaces/ws-1/series/ser-1/crew',
    });

    expect(await screen.findByText('Minh Anh')).toBeInTheDocument();
    expect(screen.getByText('Bao Chau')).toBeInTheDocument();
    expect(screen.getByText(/Biên kịch/)).toBeInTheDocument();
    expect(screen.getByText(/Hoạ sĩ/)).toBeInTheDocument();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});
