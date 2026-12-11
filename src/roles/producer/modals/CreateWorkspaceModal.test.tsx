import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CreateWorkspaceModal } from './CreateWorkspaceModal';
import { workspaceService } from '@/services/workspace.service';
import {
  studioResourcesService,
  type StudioResourcesDto,
} from '@/services/studioResources.service';

vi.mock('@/services/workspace.service', () => ({
  workspaceService: { createWorkspace: vi.fn() },
}));
vi.mock('@/services/studioResources.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/studioResources.service')>();
  return { ...actual, studioResourcesService: { getMine: vi.fn() } };
});

const GB = 1024 ** 3;
const studio = (id: string) => ({
  workspaceId: id,
  name: id,
  storageQuotaBytes: GB,
  usedStorageBytes: 0,
  usedTokens: 0,
});
const resources = (over: Partial<StudioResourcesDto> = {}): StudioResourcesDto => ({
  hasPool: true,
  storage: { total: 5 * GB, allocated: GB, remaining: 4 * GB },
  tokens: { total: 1_000_000, used: 100_000, remaining: 900_000 },
  studios: [studio('s1')],
  suggestedStorageBytes: GB,
  pricePerGbVnd: null,
  pricePerMillionTokensVnd: null,
  maxStudios: 3,
  ...over,
});

const renderModal = () =>
  render(
    <MemoryRouter>
      <CreateWorkspaceModal isOpen onClose={vi.fn()} onSuccess={vi.fn()} />
    </MemoryRouter>,
  );

describe('CreateWorkspaceModal studio limit (OPS-43)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('blocks creating when the plan studio count is already used', async () => {
    vi.mocked(studioResourcesService.getMine).mockResolvedValue(
      resources({ maxStudios: 1, studios: [studio('s1')] }),
    );
    renderModal();

    expect(await screen.findByTestId('create-studio-limit')).toHaveTextContent('tối đa 1 Studio');
    fireEvent.change(screen.getByLabelText(/Tên/), { target: { value: 'Studio 2' } });
    expect(screen.getByRole('button', { name: /Tạo Studio/ })).toBeDisabled();
    expect(screen.queryByTestId('create-studio-shortage')).not.toBeInTheDocument();
  });

  it('shows the limit notice instead of a raw error when the server returns STUDIO_LIMIT_REACHED', async () => {
    vi.mocked(studioResourcesService.getMine).mockResolvedValue(resources());
    vi.mocked(workspaceService.createWorkspace).mockRejectedValue(
      Object.assign(new Error('server text'), { code: 'STUDIO_LIMIT_REACHED' }),
    );
    renderModal();

    await waitFor(() => expect(studioResourcesService.getMine).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText(/Tên/), { target: { value: 'Studio 2' } });
    fireEvent.click(await screen.findByRole('button', { name: /Tạo Studio/ }));

    expect(await screen.findByTestId('create-studio-limit')).toBeInTheDocument();
    expect(screen.queryByText('server text')).not.toBeInTheDocument();
  });

  it('asks only for storage and sends no token share: AI tokens are shared across the owner studios', async () => {
    vi.mocked(studioResourcesService.getMine).mockResolvedValue(resources());
    vi.mocked(workspaceService.createWorkspace).mockResolvedValue({
      id: 'new',
      name: 'Studio 2',
      currentUserRole: 'PRODUCER',
    } as never);
    renderModal();

    expect(await screen.findByTestId('create-studio-pool-left')).toHaveTextContent(
      'dùng chung 0,9 triệu',
    );
    expect(screen.getAllByRole('spinbutton')).toHaveLength(1);
    fireEvent.change(screen.getByLabelText(/Tên/), { target: { value: 'Studio 2' } });
    fireEvent.click(screen.getByRole('button', { name: /Tạo Studio/ }));

    await waitFor(() =>
      expect(workspaceService.createWorkspace).toHaveBeenCalledWith({
        name: 'Studio 2',
        storageQuotaBytes: GB,
      }),
    );
  });
});
