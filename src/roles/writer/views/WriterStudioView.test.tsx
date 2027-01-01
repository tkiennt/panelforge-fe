import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nProvider } from '@/lib/i18n';
import { workspaceService } from '@/services/workspace.service';
import { seriesService } from '@/services/series.service';
import { seriesCollaborationService } from '@/services/seriesCollaboration.service';
import { WriterStudioView } from './WriterStudioView';

vi.mock('@/services/workspace.service', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  workspaceService: { getMyWorkspaces: vi.fn(), fetchMyWorkspaces: vi.fn() },
}));
vi.mock('@/services/series.service', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  seriesService: { getMySeries: vi.fn() },
}));
vi.mock('@/services/seriesCollaboration.service', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  seriesCollaborationService: { mine: vi.fn() },
}));

const renderStudio = (studioId = 'ws-1') =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <I18nProvider>
        <MemoryRouter initialEntries={[`/studio/${studioId}`]}>
          <Routes>
            <Route path='/studio/:studioId' element={<WriterStudioView />} />
          </Routes>
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );

describe('WriterStudioView', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.setItem('panelforge_lang', 'vi');
    vi.mocked(workspaceService.fetchMyWorkspaces).mockResolvedValue([
      { id: 'ws-1', name: 'Konoha Ink', kind: 'Studio', ownerName: 'Tatsuki' } as never,
    ]);
    vi.mocked(workspaceService.getMyWorkspaces).mockResolvedValue([
      { id: 'ws-1', name: 'Konoha Ink', kind: 'Studio', ownerName: 'Tatsuki' } as never,
    ]);
    vi.mocked(seriesService.getMySeries).mockResolvedValue([
      {
        workspaceId: 'ws-1',
        workspaceName: 'Konoha Ink',
        seriesId: 's-coprod',
        title: 'Bản đồng sản xuất',
        myRole: 'Writer',
        chaptersInProduction: 3,
      },
      {
        workspaceId: 'ws-1',
        workspaceName: 'Konoha Ink',
        seriesId: 's-owned',
        title: 'Bản của Studio',
        myRole: 'Writer',
        chaptersInProduction: 1,
      },
      {
        workspaceId: 'ws-1',
        workspaceName: 'Konoha Ink',
        seriesId: 's-artist',
        title: 'Không phải vai Writer',
        myRole: 'Artist',
        chaptersInProduction: 2,
      },
    ] as never);
    vi.mocked(seriesCollaborationService.mine).mockResolvedValue([
      {
        id: 'col-1',
        sourceSeriesId: 'orig-1',
        studioSeriesId: 's-coprod',
        studioWorkspaceId: 'ws-1',
        studioName: 'Konoha Ink',
        status: 'Active',
        samples: [],
      },
    ] as never);
  });

  it('chỉ hiện series vai Writer và lọc đúng Đồng sản xuất / Studio sở hữu', async () => {
    const user = userEvent.setup();
    renderStudio();

    expect(await screen.findByRole('heading', { name: 'Konoha Ink' })).toBeVisible();
    const table = screen.getByRole('table');
    expect(within(table).getByText('Bản đồng sản xuất')).toBeVisible();
    expect(within(table).getByText('Bản của Studio')).toBeVisible();
    expect(within(table).queryByText('Không phải vai Writer')).toBeNull();

    await user.click(screen.getByRole('tab', { name: 'Đồng sản xuất' }));
    expect(within(table).getByText('Bản đồng sản xuất')).toBeVisible();
    expect(within(table).queryByText('Bản của Studio')).toBeNull();

    await user.click(screen.getByRole('tab', { name: 'Studio sở hữu' }));
    expect(within(table).queryByText('Bản đồng sản xuất')).toBeNull();
    expect(within(table).getByText('Bản của Studio')).toBeVisible();
  });
});
