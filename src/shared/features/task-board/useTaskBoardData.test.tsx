import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useTaskBoardData } from './useTaskBoardData';

vi.mock('@/services/series.service', () => ({
  seriesService: {
    fetchSeriesList: vi.fn(async () => [{ id: 'ser-1', title: 'Dragonball' }]),
  },
}));
vi.mock('@/services/assignment.service', () => ({
  assignmentService: { getSeriesActiveTasks: vi.fn(async () => []) },
}));
vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getChaptersBySeries: vi.fn(async () => ({
      items: [{ id: 'c-1', chapterNumber: 6, title: 'Test dịch', status: 'InProduction' }],
    })),
  },
}));
vi.mock('@/services/chapter-edition.service', () => ({
  chapterEditionService: {
    getChapterEditions: vi.fn(async () => [
      { id: 'e-en', languageCode: 'en', status: 'Draft', isOpened: true },
    ]),
    getEditionReadiness: vi.fn(async () => ({
      chapterId: 'c-1',
      pages: [
        {
          pageId: 'p-1',
          pageNumber: 1,
          lockReason: 'waitingForPencil',
          awaitingStageName: 'Pencil',
        },
        {
          pageId: 'p-2',
          pageNumber: 2,
          lockReason: 'waitingForOriginalLetter',
          awaitingStageName: 'Letter',
        },
        { pageId: 'p-3', pageNumber: 3, lockReason: null, awaitingStageName: null },
      ],
    })),
    getEditionPages: vi.fn(async () =>
      [1, 2, 3].map((n) => ({
        pageId: `p-${n}`,
        pageNumber: n,
        status: 'NotStarted',
        translatedBalloons: 0,
        totalBalloons: 2,
        isGate2Approved: false,
        hasStaleBalloons: false,
        hasHardOverflow: false,
        assigneeUserId: 'u-l',
        assigneeName: 'David Letterer',
        isLeadAssignee: true,
      })),
    ),
  },
}));

describe('useTaskBoardData translation cards', () => {
  it('marks each translate page with the original stage it waits for (BR-34)', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useTaskBoardData('ws-1', 'series', 'ser-1'), { wrapper });

    await waitFor(() => expect(result.current.tasks).toHaveLength(3));
    const byPage = new Map(result.current.tasks.map((t) => [t.pageNumber, t]));
    expect(byPage.get(1)).toMatchObject({ columnId: 'translate', awaitingStageName: 'Pencil' });
    expect(byPage.get(2)?.awaitingStageName).toBe('Letter');
    expect(byPage.get(3)?.awaitingStageName).toBeNull();
    expect(byPage.get(3)?.status).toBe('Assigned');
  });
});
