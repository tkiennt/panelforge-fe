import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nProvider } from '@/lib/i18n';
import { workspaceService } from '@/services/workspace.service';
import { seriesService } from '@/services/series.service';
import { seriesCollaborationService } from '@/services/seriesCollaboration.service';
import { WriterCollaborationsView } from './WriterCollaborationsView';

vi.mock('@/shared/context/ToastContext', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));
vi.mock('@/services/workspace.service', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  workspaceService: {
    getMyWorkspaces: vi.fn(),
    fetchMyWorkspaces: vi.fn(),
    getPendingInvitations: vi.fn(),
    acceptInvitation: vi.fn(),
    rejectInvitation: vi.fn(),
  },
}));
vi.mock('@/services/series.service', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  seriesService: { fetchSeriesList: vi.fn() },
}));
vi.mock('@/services/seriesCollaboration.service', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  seriesCollaborationService: { mine: vi.fn(), withdraw: vi.fn() },
}));

const renderCollab = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <I18nProvider>
        <MemoryRouter initialEntries={['/collaborations']}>
          <Routes>
            <Route path='/collaborations' element={<WriterCollaborationsView />} />
            <Route path='/studio/:studioId' element={<div data-testid='studio-dest' />} />
          </Routes>
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );

describe('WriterCollaborationsView', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.setItem('panelforge_lang', 'vi');
    vi.mocked(workspaceService.fetchMyWorkspaces).mockResolvedValue([]);
    vi.mocked(workspaceService.getMyWorkspaces).mockResolvedValue([]);
    vi.mocked(seriesService.fetchSeriesList).mockResolvedValue([]);
    vi.mocked(workspaceService.getPendingInvitations).mockResolvedValue([
      {
        workspaceId: 'ws-2',
        workspaceName: 'Shibuya Press',
        ownerName: 'Lê Hoàng',
        ownerEmail: 'hoang@example.com',
        role: 'Writer',
        invitedAt: '2026-12-29T00:00:00Z',
      },
    ]);
    vi.mocked(seriesCollaborationService.mine).mockResolvedValue([
      {
        id: 'prop-1',
        sourceSeriesId: 'orig-1',
        seriesTitle: 'Ký Ức Phố Mưa',
        studioWorkspaceId: 'ws-2',
        studioName: 'Shibuya Press',
        status: 'Pending',
        samples: [{ chapterId: 'c1', chapterNumber: 1, scriptVersionId: 'v1' }],
      },
    ] as never);
  });

  it('chấp nhận lời mời Studio và điều hướng vào /studio/:studioId', async () => {
    const user = userEvent.setup();
    vi.mocked(workspaceService.acceptInvitation).mockResolvedValue({} as never);
    renderCollab();

    expect(await screen.findByText('Shibuya Press')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Chấp nhận' }));

    await waitFor(() => expect(workspaceService.acceptInvitation).toHaveBeenCalledWith('ws-2'));
    expect(await screen.findByTestId('studio-dest')).toBeInTheDocument();
  });

  it('hiển thị đề nghị đã gửi và cho phép rút đề nghị đang chờ', async () => {
    const user = userEvent.setup();
    vi.mocked(seriesCollaborationService.withdraw).mockResolvedValue({} as never);
    renderCollab();

    await user.click(await screen.findByRole('tab', { name: /Đề nghị đã gửi/ }));
    expect(await screen.findByText(/Ký Ức Phố Mưa/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Rút đề nghị' }));

    await waitFor(() => expect(seriesCollaborationService.withdraw).toHaveBeenCalledWith('prop-1'));
  });
});
