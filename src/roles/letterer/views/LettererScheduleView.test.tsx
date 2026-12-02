import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/lib/i18n';
import { formatWorkDeadline } from '@/shared/lib/workDisplay';
import { LettererScheduleView } from './LettererScheduleView';

const { deadline, release } = vi.hoisted(() => ({
  deadline: new Date(Date.now() + 2 * 86400000),
  release: new Date(Date.now() + 14 * 86400000),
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
describe('Letterer deadline schedule', () => {
  it.each([
    ['vi', 'Hạn đặt chữ', /Mở chương.*Bão Cát/i],
    ['en', 'Lettering due', /Open chapter.*Bão Cát/i],
  ] as const)('shows the active lettering deadline in %s', async (lang, label, linkName) => {
    localStorage.setItem('panelforge_lang', lang);
    try {
      render(
        <I18nProvider>
          <QueryClientProvider
            client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
          >
            <MemoryRouter initialEntries={['/workspaces/w1/schedule']}>
              <Routes>
                <Route path='/workspaces/:workspaceId/schedule' element={<LettererScheduleView />} />
              </Routes>
            </MemoryRouter>
          </QueryClientProvider>
        </I18nProvider>,
      );
      expect(await screen.findByText(label + ' ' + formatWorkDeadline(deadline, lang))).toBeInTheDocument();
      expect(screen.getByRole('link', { name: linkName })).toHaveAttribute(
        'href',
        '/workspaces/w1/series/s1/production?chapter=c1',
      );
      expect(screen.getByTitle(new RegExp(String.raw`\d{2}/\d{2} → ` + formatWorkDeadline(release, lang)))).toBeInTheDocument();
    } finally {
      localStorage.removeItem('panelforge_lang');
    }
  });
});
