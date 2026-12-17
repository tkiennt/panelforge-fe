import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StudioPaymentsView } from './StudioPaymentsView';
import { PaymentLedger } from './PaymentLedger';
import {
  paymentService,
  type PaymentTransactionDto,
  type WorkspacePaymentsPagedResult,
} from '@/services/payment.service';

vi.mock('@/services/payment.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/payment.service')>();
  return {
    ...actual,
    paymentService: {
      getPayments: vi.fn(),
      approvePayment: vi.fn(),
      rejectPayment: vi.fn(),
    },
  };
});

const tx = (id: string): PaymentTransactionDto => ({
  id,
  orderCode: `PF${id}`,
  readerName: 'Độc Giả',
  readerEmail: 'reader@example.com',
  type: 'ChapterUnlock',
  seriesTitle: 'Moon Blade',
  chapterNumber: 1,
  amountVnd: 15000,
  status: 'Pending',
  qrImageUrl: '',
  createdAt: '2026-12-09T04:00:00Z',
});

const page = (items: PaymentTransactionDto[]): WorkspacePaymentsPagedResult => ({
  items,
  totalCount: items.length,
  pageIndex: 1,
  pageSize: 30,
  totalPages: 1,
  summary: {
    totalRevenueVnd: 40000,
    totalUnlockRevenueVnd: 40000,
    totalTopupsVnd: 100000,
    pendingCount: 2,
    totalUnlockedChapters: 3,
    paidTransactionsCount: 3,
    byLanguage: [
      { language: 'vi', revenueVnd: 20000, unlockCount: 2 },
      { language: 'en', revenueVnd: 20000, unlockCount: 1 },
    ],
  },
});

const withProviders = (ui: React.ReactNode, path = '/workspaces/ws-1/revenue/payments') =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path='/workspaces/:workspaceId/revenue/payments' element={ui} />
          <Route path='/admin' element={ui} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe('StudioPaymentsView (Q13: mọi tiền vào tài khoản nền tảng, Studio chỉ xem)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(paymentService.getPayments).mockResolvedValue(page([tx('1'), tx('2')]));
  });

  it('không có thẻ cấu hình tài khoản nhận tiền và không có nút duyệt', async () => {
    withProviders(<StudioPaymentsView />);

    const row = (await screen.findByText('PF1')).closest('tr')!;
    expect(within(row).getByText('Chờ xác nhận tự động')).toBeInTheDocument();
    expect(within(row).getByText('TK nền tảng')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Xác nhận đã nhận tiền/ })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Khai tài khoản|Đổi tài khoản/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Mã xác thực 2FA/)).not.toBeInTheDocument();
  });

  it('KPI đơn chờ xác nhận tự động và doanh thu theo ngôn ngữ ấn bản', async () => {
    withProviders(<StudioPaymentsView />);

    await waitFor(() => expect(screen.getByTestId('kpi-pending')).toHaveTextContent('2'));
    expect(screen.getByTestId('kpi-pending')).toHaveTextContent('Chờ xác nhận tự động');
    expect(screen.queryByTestId('kpi-studio-account')).not.toBeInTheDocument();
    const byLanguage = screen.getByTestId('revenue-by-language');
    expect(within(byLanguage).getByText('Tiếng Việt')).toBeInTheDocument();
    expect(within(byLanguage).getByText('English')).toBeInTheDocument();
  });
});

describe('PaymentLedger toàn nền tảng (Admin)', () => {
  it('Admin chỉ thấy giao dịch mua gói và duyệt tay qua API nền tảng', async () => {
    const user = userEvent.setup();
    vi.mocked(paymentService.getPayments).mockResolvedValue(
      page([
        tx('1'),
        { ...tx('2'), type: 'StudioPackage' },
        tx('3'),
        { ...tx('4'), type: 'Topup' },
      ]),
    );
    withProviders(<PaymentLedger workspaceId={null} canReview={() => true} />, '/admin');
    await screen.findByText('PF2');
    expect(screen.queryByText(/PF[134]/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('revenue-by-language')).not.toBeInTheDocument();
    expect(screen.queryByTestId('kpi-unlock-revenue')).not.toBeInTheDocument();
    expect(screen.getByTestId('kpi-package-revenue')).toHaveTextContent(/40[.,]000/);
    await user.click(
      within(screen.getByText('PF2').closest('tr')!).getByRole('button', {
        name: /Xác nhận đã nhận tiền/,
      }),
    );
    expect(paymentService.approvePayment).toHaveBeenCalledWith('2');
  });
});
