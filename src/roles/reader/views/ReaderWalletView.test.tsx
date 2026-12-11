import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReaderWalletView } from './ReaderWalletView';
import { TOPUP_MAX_VND, walletService } from '@/services/wallet.service';

vi.mock('@/services/wallet.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/wallet.service')>();
  return {
    ...actual,
    walletService: {
      getMyWallet: vi.fn(),
      createTopup: vi.fn(),
      getTransactionStatus: vi.fn(),
      getStudioPlans: vi.fn(),
    },
  };
});

const order = {
  orderId: 'ord-1',
  amountVnd: 50_000,
  qrCodeUrl: null,
  transferContent: 'PF ord-1',
  isCompleted: false,
  status: 'Pending',
};
const pending = { orderCode: 'ord-1', status: 'Pending', isCompleted: false, amountVnd: 50_000 };

const renderView = (path = '/catalog/wallet') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <ReaderWalletView />
    </MemoryRouter>,
  );

const flush = () => act(async () => undefined);

describe('ReaderWalletView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    vi.useFakeTimers({ shouldAdvanceTime: false });
    vi.mocked(walletService.getMyWallet).mockResolvedValue({
      balanceVnd: 0,
      unlockedChapterIds: [],
      transactions: [],
    });
    vi.mocked(walletService.createTopup).mockResolvedValue(order);
    vi.mocked(walletService.getTransactionStatus).mockResolvedValue(pending);
    vi.mocked(walletService.getStudioPlans).mockResolvedValue([
      {
        id: 'plan-pro',
        name: 'Chuyên nghiệp',
        description: null,
        priceVnd: 299_000,
        storageBytes: 0,
        aiTokens: 0,
        isHighlighted: true,
        sortOrder: 1,
        kind: 'OpenStudio',
        maxStudios: 3,
      },
    ]);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const createOrder = async () => {
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '50000' } });
    fireEvent.submit(screen.getByRole('spinbutton').closest('form')!);
    await flush();
  };

  it('refreshes the reader wallet and history on focus after a mobile payment', async () => {
    renderView();
    await flush();
    vi.mocked(walletService.getMyWallet).mockResolvedValue({
      balanceVnd: 20_000,
      unlockedChapterIds: ['chapter-1:vi'],
      transactions: [
        {
          id: 'tx-mobile',
          title: 'Nạp qua Google Play',
          amountVnd: 20_000,
          createdAt: '2026-11-01T00:00:00Z',
          balanceAfter: 20_000,
        },
      ],
    });
    fireEvent.focus(window);
    await flush();
    expect(walletService.getMyWallet).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Nạp qua Google Play')).toBeInTheDocument();
  });

  it('stops asking for the order status after leaving the page', async () => {
    const { unmount } = renderView();
    await flush();
    await createOrder();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(walletService.getTransactionStatus).toHaveBeenCalledTimes(1);

    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(walletService.getTransactionStatus).toHaveBeenCalledTimes(1);
  });

  it('announces a successful payment and the amount added once the transfer arrives', async () => {
    vi.mocked(walletService.getTransactionStatus).mockResolvedValue({
      ...pending,
      status: 'Approved',
      isCompleted: true,
    });
    renderView();
    await flush();
    await createOrder();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });

    const success = screen.getByTestId('wallet-topup-success');
    expect(success).toHaveTextContent('Thanh toán thành công');
    expect(success).toHaveTextContent(/Đã cộng 50[.,]000/);
  });

  it('keeps the pending order when coming back to the wallet page', async () => {
    const first = renderView();
    await flush();
    await createOrder();
    first.unmount();

    renderView();
    await flush();
    expect(screen.getByText('PF ord-1')).toBeInTheDocument();
  });

  it('shows a status-check error and stops after the polling limit', async () => {
    vi.mocked(walletService.getTransactionStatus).mockRejectedValue(new Error('offline'));
    renderView();
    await flush();
    await createOrder();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(screen.getByText(/offline/)).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(16 * 60 * 1000);
    });
    const calls = vi.mocked(walletService.getTransactionStatus).mock.calls.length;
    expect(screen.getByRole('button', { name: 'Kiểm tra lại' })).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(walletService.getTransactionStatus).toHaveBeenCalledTimes(calls);
  });

  it('caps a suggested top-up amount at the maximum', async () => {
    renderView(`/catalog/wallet?amount=${TOPUP_MAX_VND * 10}`);
    await flush();
    expect(screen.getByRole('spinbutton')).toHaveValue(TOPUP_MAX_VND);
  });

  it('shows the balance up front with a top-up shortcut', async () => {
    renderView();
    await flush();
    expect(screen.getByTestId('wallet-balance')).toHaveTextContent('0');
    expect(screen.getByRole('button', { name: 'Nạp tiền' })).toBeInTheDocument();
  });

  it('explains the allowed range, then previews the amount and the balance after it', async () => {
    renderView();
    await flush();
    const hint = screen.getByTestId('wallet-amount-hint');
    expect(hint).toHaveTextContent('Nhập số tiền từ');

    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '50000' } });
    expect(hint).toHaveTextContent('Số dư sau khi nạp');
  });

  it('says which plan the top-up is for and leads back to buying it once paid', async () => {
    vi.mocked(walletService.createTopup).mockResolvedValue({ ...order, isCompleted: true });
    renderView('/catalog/wallet?amount=299000&plan=plan-pro');
    await flush();
    expect(screen.getByTestId('wallet-plan-purpose')).toHaveTextContent('Chuyên nghiệp');

    fireEvent.submit(screen.getByRole('spinbutton').closest('form')!);
    await flush();
    expect(screen.getByTestId('wallet-back-to-plan')).toHaveAttribute(
      'href',
      '/catalog/pricing?plan=plan-pro',
    );
  });

  it('swaps the amount step for the QR step in one card, and can go back', async () => {
    renderView();
    await flush();
    const card = screen.getByTestId('wallet-topup');
    expect(card).toHaveTextContent('Bước 1/2 · Chọn số tiền');

    await createOrder();
    expect(card).toHaveTextContent('Bước 2/2 · Quét mã bằng app ngân hàng');
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    expect(screen.getByText('PF ord-1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Chọn số tiền khác' }));
    expect(card).toHaveTextContent('Bước 1/2 · Chọn số tiền');
    expect(screen.getByRole('spinbutton')).toBeInTheDocument();
    expect(sessionStorage.getItem('panelforge.reader.pendingTopup')).toBeNull();
  });

  it('sums money in and out for the current month only', async () => {
    vi.setSystemTime(new Date('2026-12-15T12:00:00Z'));
    vi.mocked(walletService.getMyWallet).mockResolvedValue({
      balanceVnd: 150_000,
      unlockedChapterIds: [],
      transactions: [
        {
          id: 'a',
          title: 'Mở khoá',
          amountVnd: -5_000,
          createdAt: '2026-12-10T10:00:00Z',
          balanceAfter: 150_000,
        },
        {
          id: 'b',
          title: 'Nạp',
          amountVnd: 100_000,
          createdAt: '2026-12-05T10:00:00Z',
          balanceAfter: 155_000,
        },
        {
          id: 'c',
          title: 'Nạp cũ',
          amountVnd: 55_000,
          createdAt: '2026-11-20T10:00:00Z',
          balanceAfter: 55_000,
        },
      ],
    });
    renderView();
    await flush();
    expect(screen.getByTestId('wallet-month-in')).toHaveTextContent(/100[.,]000/);
    expect(screen.getByTestId('wallet-month-out')).toHaveTextContent(/5[.,]000/);
    expect(screen.getByTestId('wallet-month-in')).not.toHaveTextContent('Chỉ tính từ');
  });

  it('says from when the month is counted when the API returns its last 50 transactions', async () => {
    vi.setSystemTime(new Date('2026-12-28T12:00:00Z'));
    vi.mocked(walletService.getMyWallet).mockResolvedValue({
      balanceVnd: 0,
      unlockedChapterIds: [],
      transactions: Array.from({ length: 50 }, (_, i) => ({
        id: `t${i}`,
        title: `Mở khoá ${i}`,
        amountVnd: -1_000,
        createdAt: new Date(Date.UTC(2026, 11, 27, 23 - (i % 20))).toISOString(),
        balanceAfter: 0,
      })),
    });
    renderView();
    await flush();
    expect(screen.getByTestId('wallet-month-in')).toHaveTextContent('Chỉ tính từ');
  });

  it('pages a long history 20 rows at a time and goes back to page 1 on filter change', async () => {
    vi.mocked(walletService.getMyWallet).mockResolvedValue({
      balanceVnd: 0,
      unlockedChapterIds: [],
      transactions: Array.from({ length: 25 }, (_, i) => ({
        id: `t${i}`,
        title: `Giao dịch ${i}`,
        amountVnd: i % 2 ? -1_000 : 1_000,
        createdAt: new Date(Date.UTC(2026, 10, 25 - i)).toISOString(),
        balanceAfter: 0,
      })),
    });
    renderView();
    await flush();
    expect(screen.getByTestId('wallet-tx-t19')).toBeInTheDocument();
    expect(screen.queryByTestId('wallet-tx-t20')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(screen.getByTestId('wallet-tx-t24')).toBeInTheDocument();
    expect(screen.queryByTestId('wallet-tx-t0')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Tiền vào' }));
    expect(screen.getByTestId('wallet-tx-t0')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trang sau' })).not.toBeInTheDocument();
  });

  it('shows the whole transfer note and brings the QR card into view once created', async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    renderView();
    await flush();
    await createOrder();

    const note = screen.getByText('PF ord-1');
    expect(note).not.toHaveClass('truncate');
    expect(note).toHaveClass('font-mono');
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'nearest' });
  });

  it('confirms a copied transfer note', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderView();
    await flush();
    await createOrder();

    fireEvent.click(screen.getByRole('button', { name: 'Sao chép Nội dung chuyển khoản' }));
    await flush();
    expect(writeText).toHaveBeenCalledWith('PF ord-1');
    expect(screen.getByText('Đã chép')).toBeInTheDocument();
  });

  it('groups history by month and filters money in and out', async () => {
    vi.mocked(walletService.getMyWallet).mockResolvedValue({
      balanceVnd: 150_000,
      unlockedChapterIds: [],
      transactions: [
        {
          id: 'tx-buy',
          title: 'Mua gói Studio',
          amountVnd: -50_000,
          createdAt: '2026-12-02T10:00:00Z',
          balanceAfter: 150_000,
        },
        {
          id: 'tx-top',
          title: 'Nạp tiền Ví',
          amountVnd: 200_000,
          createdAt: '2026-11-20T10:00:00Z',
          balanceAfter: 200_000,
        },
      ],
    });
    renderView();
    await flush();
    expect(screen.getAllByRole('region').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByTestId('wallet-tx-tx-buy')).toBeInTheDocument();
    expect(screen.getByTestId('wallet-tx-tx-top')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Tiền vào' }));
    expect(screen.getByRole('tab', { name: 'Tiền vào' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toContainElement(screen.getByTestId('wallet-tx-tx-top'));
    expect(screen.queryByTestId('wallet-tx-tx-buy')).not.toBeInTheDocument();
    expect(screen.getByTestId('wallet-tx-tx-top')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Tiền ra' }));
    expect(screen.getByTestId('wallet-tx-tx-buy')).toBeInTheDocument();
    expect(screen.queryByTestId('wallet-tx-tx-top')).not.toBeInTheDocument();
  });

  it('shows a compact empty history with a hint', async () => {
    renderView();
    await flush();
    expect(screen.getByTestId('wallet-history-empty')).toHaveTextContent('mua gói');
    expect(screen.queryByRole('tab', { name: 'Tiền vào' })).not.toBeInTheDocument();
  });
});
