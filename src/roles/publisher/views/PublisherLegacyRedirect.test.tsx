import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import {
  MemoryRouter,
  Route,
  Routes,
  RouterProvider,
  createMemoryRouter,
  createRoutesFromElements,
  useLocation,
} from 'react-router-dom';
import { PublisherLegacyRedirect } from './PublisherLegacyRedirect';
import {
  publisherService,
  type PublisherSeriesDetailDto,
  type PublisherWorkspaceDto,
} from '@/services/publisher.service';

vi.mock('@/services/publisher.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/publisher.service')>();
  return {
    ...actual,
    publisherService: {
      ...actual.publisherService,
      getSeriesDetail: vi.fn(),
      getWorkspaces: vi.fn(),
    },
  };
});

const LocationProbe = () => {
  const { pathname, search } = useLocation();
  return <div data-testid='location'>{`${pathname}${search}`}</div>;
};

const legacyRoutes = (
  <>
    <Route path='publisher'>
      <Route index element={<PublisherLegacyRedirect target='queue' />} />
      <Route path='desk' element={<PublisherLegacyRedirect target='queue' />} />
      <Route path='series' element={<PublisherLegacyRedirect target='overview' />} />
      <Route path='series/:seriesId' element={<PublisherLegacyRedirect target='series' />} />
      <Route path='revenue' element={<PublisherLegacyRedirect target='revenue' />} />
      <Route path='revenue/payments' element={<PublisherLegacyRedirect target='revenue' />} />
      <Route
        path='revenue/series/:seriesId'
        element={<PublisherLegacyRedirect target='seriesRevenue' />}
      />
      <Route
        path='revenue/series/:seriesId/chapters/:chapterId'
        element={<PublisherLegacyRedirect target='chapter' />}
      />
      <Route
        path='revenue/workspaces/:workspaceId/dashboard'
        element={<PublisherLegacyRedirect target='workspaceReaders' />}
      />
      <Route
        path='revenue/workspaces/:workspaceId'
        element={<PublisherLegacyRedirect target='workspaceRevenue' />}
      />
      <Route path='*' element={<PublisherLegacyRedirect target='queue' />} />
    </Route>
    <Route path='/workspaces' element={<LocationProbe />} />
    <Route path='/workspaces/*' element={<LocationProbe />} />
  </>
);

const renderAt = (initialEntry: string) =>
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>{legacyRoutes}</Routes>
    </MemoryRouter>,
  );

const makeWorkspace = (id: string): PublisherWorkspaceDto =>
  ({ id }) as PublisherWorkspaceDto;

const makeSeriesDetail = (workspaceId: string): PublisherSeriesDetailDto =>
  ({ workspaceId }) as PublisherSeriesDetailDto;

describe('PublisherLegacyRedirect', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['/publisher', '/workspaces/ws-1/my-work'],
    ['/publisher/desk', '/workspaces/ws-1/my-work'],
    ['/publisher/anything-unknown', '/workspaces/ws-1/my-work'],
    ['/publisher/series', '/workspaces/ws-1'],
    ['/publisher/revenue', '/workspaces/ws-1/revenue'],
    ['/publisher/revenue/payments', '/workspaces/ws-1/revenue'],
  ])('redirects %s with one studio to %s', async (from, expected) => {
    vi.mocked(publisherService.getWorkspaces).mockResolvedValue([makeWorkspace('ws-1')]);

    renderAt(from);

    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(expected);
    });
  });

  it.each([
    ['two studios', [makeWorkspace('ws-1'), makeWorkspace('ws-2')]],
    ['zero studios', []],
  ])('redirects /publisher/desk with %s to /workspaces', async (_label, workspaces) => {
    vi.mocked(publisherService.getWorkspaces).mockResolvedValue(workspaces);

    renderAt('/publisher/desk');

    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent('/workspaces');
    });
    expect(screen.getByTestId('location').textContent).toBe('/workspaces');
  });

  it('redirects to /workspaces when getWorkspaces rejects', async () => {
    vi.mocked(publisherService.getWorkspaces).mockRejectedValue(new Error('network error'));

    renderAt('/publisher/desk');

    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent('/workspaces');
    });
    expect(screen.getByTestId('location').textContent).toBe('/workspaces');
  });

  it.each([
    ['/publisher/series/s-1', '/workspaces/ws-1/series/s-1/overview'],
    ['/publisher/revenue/series/s-1?range=30d', '/workspaces/ws-1/series/s-1/revenue?range=30d'],
    [
      '/publisher/revenue/series/s-1/chapters/c-1',
      '/workspaces/ws-1/series/s-1/chapters/c-1/publishing',
    ],
  ])('redirects series route %s to %s', async (from, expected) => {
    vi.mocked(publisherService.getSeriesDetail).mockResolvedValue(makeSeriesDetail('ws-1'));

    renderAt(from);

    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(expected);
    });
    expect(publisherService.getSeriesDetail).toHaveBeenCalledWith('s-1');
  });

  it('redirects to /workspaces when getSeriesDetail rejects', async () => {
    vi.mocked(publisherService.getSeriesDetail).mockRejectedValue(new Error('not found'));

    renderAt('/publisher/series/s-1');

    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent('/workspaces');
    });
    expect(screen.getByTestId('location').textContent).toBe('/workspaces');
  });

  it.each([
    ['/publisher/revenue/workspaces/ws-9', '/workspaces/ws-9/revenue'],
    ['/publisher/revenue/workspaces/ws-9/dashboard', '/workspaces/ws-9/revenue/readers'],
  ])('redirects workspace route %s to %s without fetching', async (from, expected) => {
    renderAt(from);

    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(expected);
    });
    expect(publisherService.getWorkspaces).not.toHaveBeenCalled();
    expect(publisherService.getSeriesDetail).not.toHaveBeenCalled();
  });

  it('navigates in one step using replace', async () => {
    vi.mocked(publisherService.getWorkspaces).mockResolvedValue([makeWorkspace('ws-1')]);
    const router = createMemoryRouter(createRoutesFromElements(legacyRoutes), {
      initialEntries: ['/publisher/desk'],
    });

    render(<RouterProvider router={router} />);

    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent('/workspaces/ws-1/my-work');
    });
    expect(router.state.historyAction).toBe('REPLACE');
  });
});
