import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StudioResourcesView } from './StudioResourcesView';
import { studioResourcesService } from '@/services/studioResources.service';
import { walletService, type StudioPlanDto } from '@/services/wallet.service';

vi.mock('@/services/wallet.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/wallet.service')>();
  return {
    ...actual,
    walletService: { getStudioPlans: vi.fn(), purchaseStudioPlan: vi.fn(), getMyWallet: vi.fn() },
  };
});
vi.mock('@/services/studioResources.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/studioResources.service')>()),
  studioResourcesService: { getMine: vi.fn(), allocate: vi.fn() },
}));

const GB = 1024 ** 3;
const plan = (over: Partial<StudioPlanDto>): StudioPlanDto => ({
  id: 'x',
  name: 'x',
  description: null,
  priceVnd: 50_000,
  storageBytes: 3 * GB,
  aiTokens: 2_000_000,
  isHighlighted: false,
  sortOrder: 1,
  kind: 'TopUp',
  maxStudios: null,
  ...over,
});

/** Chủ Studio chưa có kho vẫn phải thấy gói để mua kho đầu tiên. */
const renderPage = (balanceVnd: number) => {
  vi.mocked(walletService.getMyWallet).mockResolvedValue({ balanceVnd } as never);
  vi.mocked(studioResourcesService.getMine).mockResolvedValue({
    hasPool: false,
    storage: null,
    tokens: null,
    studios: [],
    suggestedStorageBytes: 0,
    pricePerGbVnd: null,
    pricePerMillionTokensVnd: null,
  });
  render(
    <MemoryRouter>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <StudioResourcesView />
      </QueryClientProvider>
    </MemoryRouter>,
  );
};

describe('StudioResourcesView top-up plans', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(walletService.getStudioPlans).mockResolvedValue([
      plan({ id: 'open', name: 'Cơ bản', kind: 'OpenStudio', maxStudios: 3 }),
      plan({ id: 'combo', name: 'Combo' }),
    ]);
  });

  it('shows only top-up plans and buys one at the shown price', async () => {
    vi.mocked(walletService.purchaseStudioPlan).mockResolvedValue({
      planId: 'combo',
      planName: 'Combo',
      priceVnd: 50_000,
      storageBytesAdded: 3 * GB,
      aiTokensAdded: 2_000_000,
      remainingBalanceVnd: 10_000,
      orderCode: 'PF9',
      openedStudio: false,
      canCreateStudio: true,
      maxStudios: 3,
    });
    renderPage(60_000);

    expect(await screen.findByText('Combo')).toBeInTheDocument();
    expect(screen.queryByText('Cơ bản')).not.toBeInTheDocument();
    expect(screen.getByText(/2\.000\.000 token AI/)).toBeInTheDocument();

    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    fireEvent.click(screen.getByRole('button', { name: 'Mua thêm' }));
    expect(scrollIntoView).toHaveBeenCalled();

    fireEvent.click(await screen.findByRole('button', { name: 'Mua bằng Ví' }));

    await waitFor(() =>
      expect(walletService.purchaseStudioPlan).toHaveBeenCalledWith('combo', 50_000),
    );
    expect(await screen.findByText(/kho đã được cộng/)).toBeInTheDocument();
    expect(screen.getByText(/10\.000/)).toBeInTheDocument();
    expect(studioResourcesService.getMine).toHaveBeenCalledTimes(2);
  });

  it('asks for a wallet top-up when the balance is short', async () => {
    renderPage(20_000);

    expect(await screen.findByRole('button', { name: /Nạp/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mua bằng Ví' })).not.toBeInTheDocument();
  });
});
