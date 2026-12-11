import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { WorkspacePaymentSummaryDto } from '@/services/payment.service';
import { SalesInflowCard } from './SalesCharts';

const summary: WorkspacePaymentSummaryDto = {
  totalRevenueVnd: 0,
  totalTopupsVnd: 70000,
  totalUnlockRevenueVnd: 0,
  pendingCount: 0,
  totalUnlockedChapters: 0,
  paidTransactionsCount: 3,
  dailySeries: [{ day: '2026-12-05', topupsVnd: 70000, packagesVnd: 50000, unlocksVnd: 0 }],
  packageSales: [
    {
      day: '2026-12-05',
      type: 'StudioPackage',
      status: 'Approved',
      plan: 'Studio',
      orders: 1,
      revenueVnd: 50000,
    },
  ],
};

const period = (month: number | null) => ({
  year: 2026,
  month,
  onYear: vi.fn(),
  onMonth: vi.fn(),
  data: { summary, loading: false, error: null, retry: vi.fn() },
});

describe('SalesInflowCard', () => {
  it('counts only wallet top-ups because plans are paid from wallet balance', () => {
    render(<SalesInflowCard period={period(null)} />);
    expect(screen.getByText(/^70\.000/)).toBeInTheDocument();
    expect(screen.queryByText(/^120\.000/)).not.toBeInTheDocument();
  });

  it('uses the same rule when one month is picked', () => {
    render(<SalesInflowCard period={period(12)} />);
    expect(screen.getByText(/^70\.000/)).toBeInTheDocument();
  });
});
