import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nProvider } from '@/lib/i18n';
import { seriesService } from '@/services/series.service';
import { seriesWorkService } from '@/services/seriesWork.service';
import { workspaceService } from '@/services/workspace.service';
import { SeriesHeader, seriesHeaderTabs } from './SeriesHeader';

vi.mock('@/services/series.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/series.service')>();
  return {
    ...actual,
    seriesService: { getSeriesById: vi.fn() },
  };
});

vi.mock('@/services/workspace.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/workspace.service')>();
  return { ...actual, workspaceService: { getMyWorkspaces: vi.fn(), fetchMyWorkspaces: vi.fn() } };
});

vi.mock('@/services/seriesWork.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/seriesWork.service')>()),
  seriesWorkService: { getWorkSlots: vi.fn(), getAssignableMembers: vi.fn() },
}));

const holder = (userId: string, displayName: string) => ({
  userId,
  displayName,
  startedAt: '2026-12-01T00:00:00Z',
});

const LocationProbe = () => {
  const { pathname, search } = useLocation();
  return <div data-testid='location'>{`${pathname}${search}`}</div>;
};

const renderHeader = (role: string, url: string) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <I18nProvider>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route
              path='/workspaces/:workspaceId/series/:seriesId'
              element={<SeriesHeader role={role} />}
            >
              <Route path='overview' element={<div data-testid='overview-body' />} />
              <Route path='script-pool' element={<div data-testid='script-pool-body' />} />
              <Route path='story' element={<div data-testid='story-body' />} />
            </Route>
          </Routes>
          <LocationProbe />
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );

describe('SeriesHeader (RDS-V01, RDS-V02)', () => {
  beforeEach(() => {
    localStorage.setItem('panelforge_lang', 'vi');
    vi.mocked(seriesService.getSeriesById).mockResolvedValue({
      id: 'ser-1',
      title: 'Kiếm Sĩ Mưa',
    } as never);
    vi.mocked(workspaceService.getMyWorkspaces).mockResolvedValue([]);
    vi.mocked(workspaceService.fetchMyWorkspaces).mockResolvedValue([]);
    vi.mocked(seriesWorkService.getWorkSlots).mockResolvedValue([
      { workType: 'Script', holders: [holder('u1', 'Minh Anh')] },
      { workType: 'Artwork', holders: [holder('u1', 'Minh Anh'), holder('u2', 'Hùng')] },
    ]);
    vi.mocked(seriesWorkService.getAssignableMembers).mockResolvedValue([]);
  });

  it('gives the script pool tab only to Producer, Writer and Editor', () => {
    expect(seriesHeaderTabs('PRODUCER')).toEqual(['overview', 'script-pool', 'story']);
    expect(seriesHeaderTabs('WRITER')).toEqual(['overview', 'script-pool', 'story']);
    expect(seriesHeaderTabs('EDITOR')).toEqual(['overview', 'script-pool', 'story']);
    expect(seriesHeaderTabs('ARTIST')).toEqual(['overview', 'story']);
    expect(seriesHeaderTabs('LETTERER')).toEqual(['overview', 'story']);
  });

  it('shows the series title, marks the current tab and navigates between tabs', async () => {
    const user = userEvent.setup();
    renderHeader('PRODUCER', '/workspaces/ws-1/series/ser-1/overview');

    expect(await screen.findByRole('heading', { name: 'Kiếm Sĩ Mưa' })).toBeInTheDocument();
    const tablist = screen.getByRole('tablist');
    expect(within(tablist).getAllByRole('tab')).toHaveLength(3);
    expect(screen.getByTestId('series-header-tab-overview')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByTestId('overview-body')).toBeInTheDocument();

    await user.click(screen.getByTestId('series-header-tab-story'));

    expect(screen.getByTestId('location')).toHaveTextContent('/workspaces/ws-1/series/ser-1/story');
    expect(screen.getByTestId('story-body')).toBeInTheDocument();
  });

  it('plan 41: Producer sees how many people hold a slot and opens Assign work', async () => {
    const user = userEvent.setup();
    renderHeader('PRODUCER', '/workspaces/ws-1/series/ser-1/overview');

    expect(await screen.findByTestId('series-header-work-slots-count')).toHaveTextContent('2');
    await user.click(screen.getByTestId('series-header-work-slots'));

    expect(await screen.findByTestId('series-work-slots-dialog')).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('?crew=1');
  });

  it('plan 41: only the Producer gets Assign work, even from ?crew=1', async () => {
    renderHeader('WRITER', '/workspaces/ws-1/series/ser-1/overview?crew=1');

    expect(await screen.findByRole('heading', { name: 'Kiếm Sĩ Mưa' })).toBeInTheDocument();
    expect(screen.queryByTestId('series-header-work-slots')).not.toBeInTheDocument();
    expect(screen.queryByTestId('series-work-slots-dialog')).not.toBeInTheDocument();
    expect(seriesWorkService.getWorkSlots).not.toHaveBeenCalled();
  });

  it('COL-16: a Writer edits title, synopsis and cover only when canEditBasics is true', async () => {
    const user = userEvent.setup();
    vi.mocked(seriesService.getSeriesById).mockResolvedValue({
      id: 'ser-1',
      title: 'Kiếm Sĩ Mưa',
      canEditBasics: true,
    } as never);
    renderHeader('WRITER', '/workspaces/ws-1/series/ser-1/overview');

    await user.click(await screen.findByTestId('series-header-edit-basics'));
    expect(screen.getByTestId('series-basics-title')).toHaveValue('Kiếm Sĩ Mưa');
    expect(screen.getByTestId('series-basics-synopsis')).toBeInTheDocument();
    expect(screen.getByTestId('series-basics-cover')).toBeInTheDocument();
    expect(screen.getByTestId('series-basics-save')).toBeInTheDocument();
  });

  it('COL-16: hides the basics editor when canEditBasics is false', async () => {
    vi.mocked(seriesService.getSeriesById).mockResolvedValue({
      id: 'ser-1',
      title: 'Kiếm Sĩ Mưa',
      canEditBasics: false,
    } as never);
    renderHeader('WRITER', '/workspaces/ws-1/series/ser-1/overview');

    expect(await screen.findByRole('heading', { name: 'Kiếm Sĩ Mưa' })).toBeInTheDocument();
    expect(screen.queryByTestId('series-header-edit-basics')).not.toBeInTheDocument();
  });

  it('COL-01: a personal series has no Assign work and no tabs; the sidebar holds its sections', async () => {
    vi.mocked(workspaceService.getMyWorkspaces).mockResolvedValue([
      { id: 'ws-1', kind: 'Personal' } as never,
    ]);
    renderHeader('WRITER', '/workspaces/ws-1/series/ser-1/overview');

    await waitFor(() => expect(screen.queryByRole('tablist')).not.toBeInTheDocument());
    expect(screen.queryByTestId('series-header-work-slots')).not.toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Kiếm Sĩ Mưa' })).toBeInTheDocument();
  });

  it('COL-07: shows the origin author on a CoProduced series', async () => {
    vi.mocked(seriesService.getSeriesById).mockResolvedValue({
      id: 'ser-1',
      title: 'Kiếm Sĩ Mưa',
      ownershipMode: 'CoProduced',
      originAuthorName: 'Minh Anh',
    } as never);
    renderHeader('PRODUCER', '/workspaces/ws-1/series/ser-1/overview');

    expect(await screen.findByTestId('series-origin-author')).toHaveTextContent('Minh Anh');
  });

  it('drops the eyebrow, keeps one h1, and exposes full meta in title with test ids', async () => {
    vi.mocked(workspaceService.fetchMyWorkspaces).mockResolvedValue([
      { id: 'ws-1', name: 'Xưởng Gió', kind: 'Studio' } as never,
    ]);
    vi.mocked(seriesService.getSeriesById).mockResolvedValue({
      id: 'ser-1',
      title: 'Kiếm Sĩ Mưa',
      ownershipMode: 'CoProduced',
      originAuthorName: 'Minh Anh',
      genre: 'Hành động',
      readerLayout: 'Paged',
      readingDirection: 'RightToLeft',
      chaptersCount: 12,
    } as never);
    renderHeader('WRITER', '/workspaces/ws-1/series/ser-1/overview');

    const studioEl = await screen.findByTestId('series-studio-name');
    expect(studioEl).toHaveTextContent('Xưởng Gió');
    expect(screen.getByTestId('series-origin-author')).toHaveTextContent('Nguyên tác: Minh Anh');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const header = screen.getByTestId('series-header');
    expect(within(header).queryByText('Series')).not.toBeInTheDocument();

    const meta = studioEl.closest('p');
    expect(meta).toHaveAttribute(
      'title',
      'Xưởng Gió · Nguyên tác: Minh Anh · Hành động · Đọc phải sang trái · 12 chương',
    );
  });

  it('COL-19: a personal series header shows no reading direction', async () => {
    vi.mocked(workspaceService.getMyWorkspaces).mockResolvedValue([
      { id: 'ws-1', kind: 'Personal' } as never,
    ]);
    vi.mocked(seriesService.getSeriesById).mockResolvedValue({
      id: 'ser-1',
      title: 'Kiếm Sĩ Mưa',
      readerLayout: 'Paged',
      readingDirection: 'RightToLeft',
      chaptersCount: 3,
    } as never);
    renderHeader('WRITER', '/workspaces/ws-1/series/ser-1/overview');

    expect(await screen.findByText('3 chương')).toBeInTheDocument();
    expect(screen.queryByText(/Đọc phải sang trái/)).not.toBeInTheDocument();
  });

  it('keeps the Series eyebrow on a personal series header', async () => {
    vi.mocked(workspaceService.getMyWorkspaces).mockResolvedValue([
      { id: 'ws-1', kind: 'Personal' } as never,
    ]);
    renderHeader('WRITER', '/workspaces/ws-1/series/ser-1/overview');

    expect(await screen.findByRole('heading', { level: 1, name: 'Kiếm Sĩ Mưa' })).toBeVisible();
    expect(within(screen.getByTestId('series-header')).getByText('Series')).toBeInTheDocument();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.queryByTestId('series-header-work-slots')).not.toBeInTheDocument();
  });
});
