import { AdminSalesView } from '../AdminSalesView';
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { PaymentSettings } from './PaymentSettings';
import { paymentService } from '@/services/payment.service';

vi.mock('@/services/payment.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/payment.service')>();
  return {
    ...actual,
    paymentService: {
      getPlatformBankAccount: vi.fn(),
      updatePlatformBankAccount: vi.fn(),
      getPayments: vi.fn().mockResolvedValue({
        items: [],
        totalCount: 0,
        pageIndex: 1,
        pageSize: 30,
        totalPages: 1,
        summary: {
          totalRevenueVnd: 0,
          totalUnlockRevenueVnd: 0,
          totalTopupsVnd: 0,
          pendingCount: 0,
          totalUnlockedChapters: 0,
          paidTransactionsCount: 0,
        },
      }),
    },
  };
});

const CURRENT = {
  bankBin: '970422',
  bankName: 'MB Bank',
  accountNo: '0123456789',
  accountName: 'PANELFORGE',
  isConfigured: false,
  changedAt: null,
  changedByName: null,
};

const renderSettings = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <PaymentSettings />
    </QueryClientProvider>,
  );

describe('PaymentSettings (BR-32)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(paymentService.getPlatformBankAccount).mockResolvedValue({
      current: CURRENT,
      history: [],
    });
    vi.mocked(paymentService.updatePlatformBankAccount).mockResolvedValue({
      ...CURRENT,
      isConfigured: true,
    });
  });

  it('lists ledger orders and filters by transaction type', async () => {
    vi.mocked(paymentService.getPayments).mockResolvedValue({
      items: [
        {
          id: 'tx-1',
          orderCode: 'PF-ORDER-1',
          readerName: 'Moon Owner',
          readerEmail: 'owner@example.test',
          type: 'StudioPackage',
          amountVnd: 30000,
          status: 'Approved',
          createdAt: new Date().toISOString(),
          confirmedAt: new Date().toISOString(),
        },
      ] as any,
      pageIndex: 1,
      pageSize: 30,
      totalCount: 31,
      totalPages: 2,
      summary: {
        totalRevenueVnd: 30000,
        totalUnlockRevenueVnd: 0,
        totalTopupsVnd: 0,
        pendingCount: 0,
        totalUnlockedChapters: 0,
        paidTransactionsCount: 1,
        packageSales: [
          {
            day: new Date().toISOString().slice(0, 10),
            type: 'StudioPackage',
            status: 'Approved',
            orders: 1,
            revenueVnd: 30000,
            plan: 'Studio Moon',
          },
        ],
      },
    });
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter>
          <AdminSalesView />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText('PF-ORDER-1')).toBeInTheDocument();
    expect(paymentService.getPlatformBankAccount).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Loại giao dịch'), {
      target: { value: 'StudioResources' },
    });
    await waitFor(() =>
      expect(paymentService.getPayments).toHaveBeenCalledWith(
        null,
        expect.objectContaining({ pageIndex: 1, packageType: 'StudioResources' }),
      ),
    );
  });
  it('shows the current receiving account', async () => {
    renderSettings();
    expect(await screen.findByText(/0123456789/)).toBeInTheDocument();
  });

  it('requires a valid account number and 2FA code before saving', async () => {
    renderSettings();
    const accountNo = await screen.findByLabelText(/Số tài khoản|Account number/);
    await waitFor(() => expect(accountNo).toHaveValue('0123456789'));

    fireEvent.change(accountNo, { target: { value: '12-34' } });
    fireEvent.submit(accountNo.closest('form')!);
    expect(await screen.findAllByRole('alert')).toHaveLength(2);
    expect(paymentService.updatePlatformBankAccount).not.toHaveBeenCalled();

    fireEvent.change(accountNo, { target: { value: '9988776655' } });
    fireEvent.change(screen.getByLabelText(/2FA/), { target: { value: '123456' } });
    fireEvent.submit(accountNo.closest('form')!);

    await waitFor(() =>
      expect(paymentService.updatePlatformBankAccount).toHaveBeenCalledWith({
        bankBin: '970422',
        bankName: 'MB Bank',
        accountNo: '9988776655',
        accountName: 'PANELFORGE',
        twoFactorCode: '123456',
      }),
    );
  });
});
