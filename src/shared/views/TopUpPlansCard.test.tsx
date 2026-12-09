import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TopUpPlansCard } from './TopUpPlansCard';
import { walletService, type StudioPlanDto } from '@/services/wallet.service';

vi.mock('@/services/wallet.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/wallet.service')>();
  return {
    ...actual,
    walletService: { getStudioPlans: vi.fn(), purchaseStudioPlan: vi.fn() },
  };
});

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
const money = new Intl.NumberFormat('vi', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 0,
});

const renderCard = (balanceVnd: number | null) => {
  const onBought = vi.fn();
  render(
    <MemoryRouter>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <TopUpPlansCard balanceVnd={balanceVnd} money={money} onBought={onBought} />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  return { onBought };
};

describe('TopUpPlansCard', () => {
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
    const { onBought } = renderCard(60_000);

    expect(await screen.findByText('Combo')).toBeInTheDocument();
    expect(screen.queryByText('Cơ bản')).not.toBeInTheDocument();
    expect(screen.getByText(/2\.000\.000 token AI kịch bản/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Mua bằng Ví' }));

    await waitFor(() =>
      expect(walletService.purchaseStudioPlan).toHaveBeenCalledWith('combo', 50_000),
    );
    expect(onBought).toHaveBeenCalledWith(10_000);
    expect(await screen.findByText(/kho đã được cộng/)).toBeInTheDocument();
  });

  it('asks for a wallet top-up when the balance is short', async () => {
    renderCard(20_000);

    expect(await screen.findByRole('button', { name: /Nạp/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mua bằng Ví' })).not.toBeInTheDocument();
  });
});
