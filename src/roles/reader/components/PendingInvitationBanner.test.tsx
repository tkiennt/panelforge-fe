import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PendingInvitationBanner } from './PendingInvitationBanner';
import { workspaceService } from '@/services/workspace.service';

vi.mock('@/services/workspace.service', () => ({
  workspaceService: { getPendingInvitations: vi.fn() },
}));

const invitation = (workspaceName: string, role: string) => ({
  workspaceId: `ws-${workspaceName}`,
  workspaceName,
  ownerName: 'Owner',
  ownerEmail: 'owner@example.com',
  role,
  invitedAt: '2026-12-26T00:00:00Z',
});

function renderBanner(enabled?: boolean) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <PendingInvitationBanner enabled={enabled} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('PendingInvitationBanner', () => {
  beforeEach(() => vi.clearAllMocks());

  it('names the Studio and role of a single invitation and links to notifications', async () => {
    vi.mocked(workspaceService.getPendingInvitations).mockResolvedValue([
      invitation('Mây Studio', 'ARTIST'),
    ]);
    renderBanner();

    expect(await screen.findByText(/Mây Studio/)).toHaveTextContent('Artist');
    expect(screen.getByRole('link')).toHaveAttribute('href', '/catalog/notifications');
  });

  it('shows the count when several invitations are pending', async () => {
    vi.mocked(workspaceService.getPendingInvitations).mockResolvedValue([
      invitation('A', 'Writer'),
      invitation('B', 'Letterer'),
      invitation('C', 'Editor'),
    ]);
    renderBanner();

    expect(await screen.findByText(/3/)).toBeInTheDocument();
    expect(screen.queryByText(/\bA\b/)).not.toBeInTheDocument();
  });

  it('translates the workspace-level Member role', async () => {
    vi.mocked(workspaceService.getPendingInvitations).mockResolvedValue([
      invitation('KomaForge Studio', 'Member'),
    ]);
    renderBanner();

    expect(await screen.findByText(/KomaForge Studio/)).not.toHaveTextContent('Member');
  });

  it('renders nothing without invitations', async () => {
    vi.mocked(workspaceService.getPendingInvitations).mockResolvedValue([]);
    const { container } = renderBanner();

    await waitFor(() => expect(workspaceService.getPendingInvitations).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing when loading invitations fails', async () => {
    vi.mocked(workspaceService.getPendingInvitations).mockRejectedValue(new Error('offline'));
    const { container } = renderBanner();

    await waitFor(() => expect(workspaceService.getPendingInvitations).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('does not ask for invitations when disabled', () => {
    const { container } = renderBanner(false);

    expect(workspaceService.getPendingInvitations).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });
});
