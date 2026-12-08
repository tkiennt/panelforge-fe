import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { StudioPaymentsView } from './StudioPaymentsView';
import { PaymentLedger } from './PaymentLedger';
import {
  paymentService,
  type PaymentTransactionDto,
  type PlatformBankAccountDto,
  type WorkspacePaymentsPagedResult,
} from '@/services/payment.service';

vi.mock('@/services/payment.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/payment.service')>();
  return {
    ...actual,
    paymentService: {
      getStudioBankAccount: vi.fn(),
      updateStudioBankAccount: vi.fn(),
      getPayments: vi.fn(),
      approvePayment: vi.fn(),
      rejectPayment: vi.fn(),
    },
  };
});

const ACCOUNT: PlatformBankAccountDto = {
  bankBin: '970422',
  bankName: 'MB Bank',
  accountNo: '1122334455',
  accountName: 'STUDIO MOON',
  isConfigured: true,
  changedAt: '2026-12-09T04:00:00Z',
  changedByName: 'Producer',
};

const tx = (id: string, paidToStudio: boolean): PaymentTransactionDto => ({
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
  paidToStudio,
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
    studioAccountRevenueVnd: 15000,
    pendingStudioCount: 1,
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

describe('StudioPaymentsView (Q52: tài khoản Studio nhận tiền mở khoá)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(paymentService.getPayments).mockResolvedValue(page([tx('1', true), tx('2', false)]));
  });

  it('Producer khai tài khoản bằng mã 2FA và chỉ duyệt được đơn vào tài khoản Studio', async () => {
    const user = userEvent.setup();
    vi.mocked(paymentService.getStudioBankAccount).mockResolvedValue({
      current: null,
      history: [],
      canEdit: true,
    });
    vi.mocked(paymentService.updateStudioBankAccount).mockResolvedValue(ACCOUNT);

    withProviders(<StudioPaymentsView />);

    await user.click(await screen.findByRole('button', { name: 'Khai tài khoản' }));
    await user.type(screen.getByLabelText(/Số tài khoản/), '1122334455');
    await user.type(screen.getByLabelText(/Tên chủ tài khoản/), 'studio moon');
    const save = screen.getByRole('button', { name: 'Lưu tài khoản' });
    expect(save).toBeDisabled();
    await user.type(screen.getByLabelText(/Mã xác thực 2FA/), '123456');
    await user.click(save);

    await waitFor(() =>
      expect(paymentService.updateStudioBankAccount).toHaveBeenCalledWith('ws-1', {
        bankBin: '970422',
        bankName: 'MB Bank',
        accountNo: '1122334455',
        accountName: 'STUDIO MOON',
        twoFactorCode: '123456',
      }),
    );

    const studioRow = (await screen.findByText('PF1')).closest('tr')!;
    const platformRow = screen.getByText('PF2').closest('tr')!;
    expect(
      within(studioRow).getByRole('button', { name: /Xác nhận đã nhận tiền/ }),
    ).toBeInTheDocument();
    expect(
      within(platformRow).queryByRole('button', { name: /Xác nhận đã nhận tiền/ }),
    ).not.toBeInTheDocument();
    expect(within(platformRow).getByText('Admin đối soát')).toBeInTheDocument();

    await user.click(within(studioRow).getByRole('button', { name: /Xác nhận đã nhận tiền/ }));
    expect(paymentService.approvePayment).toHaveBeenCalledWith('1', 'ws-1');
  });

  it('Publisher chỉ xem tài khoản và giao dịch, không sửa, không duyệt', async () => {
    vi.mocked(paymentService.getStudioBankAccount).mockResolvedValue({
      current: ACCOUNT,
      history: [ACCOUNT],
      canEdit: false,
    });

    withProviders(<StudioPaymentsView />);

    expect(await screen.findByText('1122334455')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Đổi tài khoản' })).not.toBeInTheDocument();
    expect(await screen.findByText('PF1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Xác nhận đã nhận tiền/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Chỉ Producer của Studio/)).toBeInTheDocument();
  });

  it('KPI tách tiền vào tài khoản Studio và doanh thu theo ngôn ngữ ấn bản', async () => {
    vi.mocked(paymentService.getStudioBankAccount).mockResolvedValue({
      current: ACCOUNT,
      history: [],
      canEdit: true,
    });

    withProviders(<StudioPaymentsView />);

    await waitFor(() =>
      expect(screen.getByTestId('kpi-studio-account')).toHaveTextContent(/15[.,]000/),
    );
    expect(screen.queryByTestId('kpi-total-topups')).not.toBeInTheDocument();
    const byLanguage = screen.getByTestId('revenue-by-language');
    expect(within(byLanguage).getByText('Tiếng Việt')).toBeInTheDocument();
    expect(within(byLanguage).getByText('English')).toBeInTheDocument();
  });

  it('lỗi 403 khi lưu hiện đúng lý do từ máy chủ', async () => {
    const user = userEvent.setup();
    vi.mocked(paymentService.getStudioBankAccount).mockResolvedValue({
      current: ACCOUNT,
      history: [],
      canEdit: true,
    });
    const reason = 'Bật xác thực hai lớp (2FA) cho tài khoản trước khi đổi tài khoản nhận tiền.';
    vi.mocked(paymentService.updateStudioBankAccount).mockRejectedValue(
      new AxiosError('Request failed', '403', undefined, undefined, {
        status: 403,
        data: { message: reason, code: 'FORBIDDEN' },
      } as never),
    );

    withProviders(<StudioPaymentsView />);
    await user.click(await screen.findByRole('button', { name: 'Đổi tài khoản' }));
    await user.type(screen.getByLabelText(/Mã xác thực 2FA/), '123456');
    await user.click(screen.getByRole('button', { name: 'Lưu tài khoản' }));

    expect(await screen.findByText(reason)).toBeInTheDocument();
  });
});

describe('PaymentLedger toàn nền tảng (Admin)', () => {
  it('Admin thấy tiền nạp Ví, chỉ duyệt đơn vào tài khoản nền tảng', async () => {
    const user = userEvent.setup();
    vi.mocked(paymentService.getPayments).mockResolvedValue(page([tx('1', true), tx('2', false)]));

    withProviders(
      <PaymentLedger workspaceId={null} canReview={(t) => !t.paidToStudio} />,
      '/admin',
    );

    await waitFor(() =>
      expect(screen.getByTestId('kpi-total-topups')).toHaveTextContent(/100[.,]000/),
    );
    await waitFor(() =>
      expect(screen.getByTestId('kpi-platform-unlock')).toHaveTextContent(/25[.,]000/),
    );
    expect(paymentService.getPayments).toHaveBeenCalledWith(null, expect.anything());

    const studioRow = (await screen.findByText('PF1')).closest('tr')!;
    expect(
      within(studioRow).queryByRole('button', { name: /Xác nhận đã nhận tiền/ }),
    ).not.toBeInTheDocument();
    await user.click(
      within(screen.getByText('PF2').closest('tr')!).getByRole('button', {
        name: /Xác nhận đã nhận tiền/,
      }),
    );
    expect(paymentService.approvePayment).toHaveBeenCalledWith('2', null);
  });
});
