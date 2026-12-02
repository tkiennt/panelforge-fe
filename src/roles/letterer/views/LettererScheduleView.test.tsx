import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { formatWorkDeadline } from '@/shared/lib/workDisplay';
import { LettererScheduleView } from './LettererScheduleView';

const { deadline, release } = vi.hoisted(() => ({
  deadline: new Date(Date.now() + 2 * 86400000),
  release: new Date(Date.now() + 30 * 86400000),
}));

vi.mock('../hooks/useLettererTodos', () => ({
  useLettererTodos: () => ({
    lots: [
      { chapterId: 'c1', dueDate: deadline.toISOString(), tasks: [{ status: 'ReworkRequired' }] },
      {
        chapterId: 'c1',
        dueDate: new Date(deadline.getTime() - 86400000).toISOString(),
        tasks: [{ status: 'Approved' }],
      },
    ],
    editionTasks: [],
    seriesIdsWithWork: new Set(['s1']),
    isLoading: false,
  }),
}));
vi.mock('@/services/series.service', () => ({
  seriesService: { getSeriesList: vi.fn().mockResolvedValue([{ id: 's1', title: 'Bão Cát' }]) },
}));
vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getChaptersBySeries: vi.fn().mockResolvedValue({
      items: [
        {
          id: 'c1',
          chapterNumber: 1,
          status: 'InProduction',
          targetReleaseDate: release.toISOString(),
        },
      ],
    }),
  },
}));
vi.mock('@/shared/ui/dashboard', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/ui/dashboard')>()),
  GanttTimeline: () => <div data-testid='release-timeline' />,
}));

describe('Letterer deadline schedule', () => {
  it('surfaces the active lettering deadline even when the release date is later', async () => {
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter initialEntries={['/workspaces/w1/schedule']}>
          <Routes>
            <Route path='/workspaces/:workspaceId/schedule' element={<LettererScheduleView />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText('Hạn đặt chữ ' + formatWorkDeadline(deadline))).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Mở chương.*Bão Cát/i })).toHaveAttribute(
      'href',
      '/workspaces/w1/series/s1/production?chapter=c1',
    );
    expect(screen.getByTestId('release-timeline')).toBeInTheDocument();
  });
});
