import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { CreatorPlansBanner } from './CreatorPlansBanner';
import { walletService, type StudioPlanDto } from '@/services/wallet.service';

const plan = (id: string, priceVnd: number) =>
  ({ id, name: id, priceVnd }) as unknown as StudioPlanDto;

describe('CreatorPlansBanner', () => {
  it('shows the cheapest active plan and links to pricing', async () => {
    vi.spyOn(walletService, 'getStudioPlans').mockResolvedValue([
      plan('studio', 499000),
      plan('starter', 199000),
    ]);
    render(
      <MemoryRouter>
        <CreatorPlansBanner />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/199\.000/)).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/catalog/pricing');
  });

  it('still invites creators when plans cannot be loaded', async () => {
    vi.spyOn(walletService, 'getStudioPlans').mockRejectedValue(new Error('offline'));
    render(
      <MemoryRouter>
        <CreatorPlansBanner />
      </MemoryRouter>,
    );
    expect(await screen.findByRole('heading', { level: 2 })).toBeInTheDocument();
    expect(screen.queryByText(/₫/)).not.toBeInTheDocument();
  });
});
