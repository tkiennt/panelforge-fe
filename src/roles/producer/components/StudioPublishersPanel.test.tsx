import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StudioPublishersPanel } from './StudioPublishersPanel';
import { workspaceService } from '@/services/workspace.service';

vi.mock('@/shared/context/ToastContext', () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));

vi.mock('@/services/workspace.service', () => ({
  workspaceService: {
    getStudioPublishers: vi.fn(),
    grantStudioPublisher: vi.fn(),
    revokeStudioPublisher: vi.fn(),
  },
}));

const renderPanel = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <StudioPublishersPanel workspaceId='ws-1' />
    </QueryClientProvider>,
  );

describe('StudioPublishersPanel (IMP-0.4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(workspaceService.getStudioPublishers).mockResolvedValue([
      {
        userId: 'pub-a',
        fullName: 'Publisher A',
        email: 'a@pub.test',
        avatarUrl: null,
        isGranted: true,
        grantedAt: '2026-12-01T00:00:00Z',
      },
      {
        userId: 'pub-b',
        fullName: 'Publisher B',
        email: 'b@pub.test',
        avatarUrl: null,
        isGranted: false,
        grantedAt: null,
      },
    ]);
    vi.mocked(workspaceService.grantStudioPublisher).mockResolvedValue();
    vi.mocked(workspaceService.revokeStudioPublisher).mockResolvedValue();
  });

  it('grants an ungranted Publisher', async () => {
    renderPanel();
    const row = (await screen.findByText('Publisher B')).closest('li')!;

    fireEvent.click(within(row).getByRole('button'));

    await waitFor(() =>
      expect(workspaceService.grantStudioPublisher).toHaveBeenCalledWith('ws-1', 'pub-b'),
    );
  });

  it('revokes only after confirming', async () => {
    renderPanel();
    const row = (await screen.findByText('Publisher A')).closest('li')!;

    fireEvent.click(within(row).getByRole('button'));
    expect(workspaceService.revokeStudioPublisher).not.toHaveBeenCalled();

    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog)
      .getAllByRole('button')
      .find((b) => b.textContent === row.querySelector('button')?.textContent)!;
    fireEvent.click(confirm);

    await waitFor(() =>
      expect(workspaceService.revokeStudioPublisher).toHaveBeenCalledWith('ws-1', 'pub-a'),
    );
  });
});
