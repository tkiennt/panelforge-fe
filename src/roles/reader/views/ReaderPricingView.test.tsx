import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReaderPricingView } from './ReaderPricingView';
import {
  walletService,
  WalletApiError,
  type PurchaseStudioPlanResponseDto,
  type StudioPlanDto,
} from '@/services/wallet.service';

vi.mock('@/services/wallet.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/wallet.service')>();
  return {
    ...actual,
    walletService: {
      getMyWallet: vi.fn(),
      getStudioPlans: vi.fn(),
      purchaseStudioPlan: vi.fn(),
    },
  };
});

const GB = 1024 ** 3;
const plan = (over: Partial<StudioPlanDto> = {}): StudioPlanDto => ({
  id: 'plan-starter',
  name: 'Khởi đầu',
  description: 'Cho nhóm nhỏ',
  priceVnd: 100_000,
  storageBytes: 5 * GB,
  aiTokens: 1_000_000,
  isHighlighted: false,
  sortOrder: 1,
  kind: 'OpenStudio',
  maxStudios: 3,
  ...over,
});
const FREE = plan({ id: 'plan-free', name: 'Miễn phí', priceVnd: 0, maxStudios: 1, sortOrder: 0 });
const TOPUP = plan({
  id: 'plan-topup',
  name: 'Combo thêm',
  kind: 'TopUp',
  maxStudios: null,
  priceVnd: 50_000,
});
const PRO = plan({
  id: 'plan-pro',
  name: 'Chuyên nghiệp',
  priceVnd: 300_000,
  storageBytes: 50 * GB,
  aiTokens: 10_000_000,
  isHighlighted: true,
  sortOrder: 2,
});
const wallet = (balanceVnd: number) => ({ balanceVnd, unlockedChapterIds: [], transactions: [] });
const purchased = (over: Partial<PurchaseStudioPlanResponseDto> = {}) => ({
  planId: 'plan-starter',
  planName: 'Khởi đầu',
  priceVnd: 100_000,
  storageBytesAdded: 5 * GB,
  aiTokensAdded: 1_000_000,
  remainingBalanceVnd: 50_000,
  orderCode: 'PF1',
  openedStudio: true,
  canCreateStudio: true,
  maxStudios: 3,
  ...over,
});

const renderView = ({
  isSignedIn = true,
  canCreateStudio = false,
}: { isSignedIn?: boolean; canCreateStudio?: boolean } = {}) => {
  const onStudioUnlocked = vi.fn<() => Promise<void> | void>();
  const requestLogin = vi.fn();
  render(
    <MemoryRouter initialEntries={['/catalog/pricing']}>
      <Routes>
        <Route path='/catalog' element={<Outlet context={{ isSignedIn, requestLogin }} />}>
          <Route
            path='pricing'
            element={
              <ReaderPricingView
                canCreateStudio={canCreateStudio}
                onStudioUnlocked={onStudioUnlocked}
              />
            }
          />
          <Route path='wallet' element={<p>wallet page</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
  return { onStudioUnlocked, requestLogin };
};

const card = async (name: string) =>
  (await screen.findByRole('heading', { name, level: 3 })).closest('li') as HTMLElement;

describe('ReaderPricingView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(walletService.getStudioPlans).mockResolvedValue([plan(), PRO]);
  });

  it('claims the Free plan without a wallet balance and opens studio creation', async () => {
    vi.mocked(walletService.getStudioPlans).mockResolvedValue([FREE, plan(), TOPUP]);
    vi.mocked(walletService.getMyWallet).mockResolvedValue(wallet(0));
    vi.mocked(walletService.purchaseStudioPlan).mockResolvedValue(
      purchased({
        planId: 'plan-free',
        priceVnd: 0,
        remainingBalanceVnd: 0,
        orderCode: '',
        maxStudios: 1,
      }),
    );
    const { onStudioUnlocked } = renderView();

    const free = await card('Miễn phí');
    expect(within(free).getByText('Mở 1 Studio')).toBeInTheDocument();
    // Tên gói đã là "Miễn phí": dòng giá hiện 0 ₫, không lặp chữ.
    expect(within(free).getAllByText('Miễn phí')).toHaveLength(1);
    expect(within(free).getByText(/^0\s?₫$/)).toBeInTheDocument();
    expect(screen.queryByTestId('plan-wallet-plan-free')).not.toBeInTheDocument();
    expect(within(await card('Khởi đầu')).getByText('Mở tối đa 3 Studio')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Combo thêm', level: 3 })).not.toBeInTheDocument();

    fireEvent.click(within(free).getByRole('button', { name: 'Dùng miễn phí' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nhận gói Miễn phí' });
    expect(within(dialog).queryByText('Số dư sau khi mua')).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Nhận gói' }));

    await waitFor(() =>
      expect(walletService.purchaseStudioPlan).toHaveBeenCalledWith('plan-free', 0),
    );
    await waitFor(() => expect(onStudioUnlocked).toHaveBeenCalled());
  });

  it('does not offer the Free plan to an account that can already create a Studio', async () => {
    vi.mocked(walletService.getStudioPlans).mockResolvedValue([FREE, plan()]);
    vi.mocked(walletService.getMyWallet).mockResolvedValue(wallet(0));
    renderView({ canCreateStudio: true });

    const free = await card('Miễn phí');
    expect(within(free).queryByRole('button', { name: 'Dùng miễn phí' })).not.toBeInTheDocument();
    expect(within(free).getByText(/chỉ dùng để mở Studio đầu tiên/)).toBeInTheDocument();
  });

  it('lists every plan on sale with its price and resources', async () => {
    vi.mocked(walletService.getMyWallet).mockResolvedValue(wallet(500_000));
    renderView();

    const pro = await card('Chuyên nghiệp');
    expect(within(pro).getByText('Phổ biến')).toBeInTheDocument();
    expect(within(pro).getByText(/50 GB/)).toBeInTheDocument();
    expect(within(await card('Khởi đầu')).getByText(/5 GB/)).toBeInTheDocument();
  });

  it('buys the chosen plan at the shown price, then opens studio creation', async () => {
    vi.mocked(walletService.getMyWallet).mockResolvedValue(wallet(500_000));
    vi.mocked(walletService.purchaseStudioPlan).mockResolvedValue(
      purchased({ planId: 'plan-pro', priceVnd: 300_000 }),
    );
    const { onStudioUnlocked } = renderView();

    fireEvent.click(
      within(await card('Chuyên nghiệp')).getByRole('button', { name: 'Mua bằng Ví' }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Mua gói' }));

    await waitFor(() =>
      expect(walletService.purchaseStudioPlan).toHaveBeenCalledWith('plan-pro', 300_000),
    );
    await waitFor(() => expect(onStudioUnlocked).toHaveBeenCalled());
  });

  it('sends a short wallet to top-up with exactly the missing amount for that plan', async () => {
    vi.mocked(walletService.getMyWallet).mockResolvedValue(wallet(120_000));
    renderView();

    expect(
      within(await card('Khởi đầu')).getByRole('button', { name: 'Mua bằng Ví' }),
    ).toBeInTheDocument();
    fireEvent.click(within(await card('Chuyên nghiệp')).getByRole('button', { name: /Nạp thêm/ }));

    expect(await screen.findByText('wallet page')).toBeInTheDocument();
    expect(walletService.purchaseStudioPlan).not.toHaveBeenCalled();
  });

  it('offers to reload when the price changed before buying', async () => {
    vi.mocked(walletService.getMyWallet).mockResolvedValue(wallet(500_000));
    vi.mocked(walletService.purchaseStudioPlan).mockRejectedValue(
      new WalletApiError('Giá gói đã thay đổi', 409, 'PRICE_CHANGED'),
    );
    const { onStudioUnlocked } = renderView();

    fireEvent.click(within(await card('Khởi đầu')).getByRole('button', { name: 'Mua bằng Ví' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mua gói' }));

    expect(await screen.findByText('Giá gói đã thay đổi')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tải lại bảng giá' }));
    await waitFor(() => expect(walletService.getStudioPlans).toHaveBeenCalledTimes(2));
    expect(onStudioUnlocked).not.toHaveBeenCalled();
  });

  it('says nothing is on sale when the catalog is empty', async () => {
    vi.mocked(walletService.getStudioPlans).mockResolvedValue([]);
    vi.mocked(walletService.getMyWallet).mockResolvedValue(wallet(150_000));
    renderView();

    expect(await screen.findByText(/Chưa có gói Studio nào/)).toBeInTheDocument();
    expect(screen.getByTestId('pricing-empty')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mua bằng Ví' })).not.toBeInTheDocument();
  });

  it('asks guests to log in instead of loading a wallet', async () => {
    const { requestLogin } = renderView({ isSignedIn: false });

    fireEvent.click(
      within(await card('Khởi đầu')).getByRole('button', { name: 'Đăng nhập để mua' }),
    );

    expect(requestLogin).toHaveBeenCalled();
    expect(walletService.getMyWallet).not.toHaveBeenCalled();
  });

  it('lets a producer buy more resources without reopening studio creation', async () => {
    vi.mocked(walletService.getMyWallet).mockResolvedValue(wallet(500_000));
    vi.mocked(walletService.purchaseStudioPlan).mockResolvedValue(
      purchased({ openedStudio: false }),
    );
    const { onStudioUnlocked } = renderView({ canCreateStudio: true });

    fireEvent.click(
      within(await card('Khởi đầu')).getByRole('button', { name: 'Mua thêm tài nguyên' }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Mua gói' }));

    expect(await screen.findByText(/Đã mua Khởi đầu/)).toBeInTheDocument();
    expect(onStudioUnlocked).not.toHaveBeenCalled();
  });

  it('tells a producer this page buys more resources and hides the newcomer steps', async () => {
    vi.mocked(walletService.getMyWallet).mockResolvedValue(wallet(500_000));
    renderView({ canCreateStudio: true });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Mua thêm tài nguyên cho Studio' }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('pricing-owned-chip')).toBeInTheDocument();
    expect(screen.queryByText('Bắt đầu trong 3 bước')).not.toBeInTheDocument();
    expect(screen.queryByText('Đội ngũ trong một Studio')).not.toBeInTheDocument();
  });

  it('shows the wallet top-up next to the balance and whether the wallet covers each plan', async () => {
    vi.mocked(walletService.getMyWallet).mockResolvedValue(wallet(150_000));
    renderView();

    expect(await screen.findByTestId('pricing-topup-btn')).toBeInTheDocument();
    expect(screen.getByTestId('pricing-balance')).toHaveTextContent(/150[.,]000/);
    const lines = [...document.querySelectorAll('[data-testid^="plan-wallet-"]')].map(
      (n) => n.textContent ?? '',
    );
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.some((l) => /Ví đủ|Ví còn thiếu/.test(l))).toBe(true);
  });

  it('shows the price per GB on each plan card and marks the cheapest one, without a compare table', async () => {
    vi.mocked(walletService.getMyWallet).mockResolvedValue(wallet(0));
    renderView();

    expect(await screen.findByTestId('plan-unit-plan-starter')).toBeInTheDocument();
    expect(screen.queryByTestId('pricing-compare')).not.toBeInTheDocument();
    expect(screen.getAllByText('Phổ biến')).toHaveLength(1);
    expect(screen.getByTestId('plan-unit-plan-starter')).toHaveTextContent('/ GB');
    expect(
      within(screen.getByTestId('plan-unit-plan-pro')).getByText('Rẻ nhất mỗi GB'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('plan-unit-plan-starter')).queryByText('Rẻ nhất mỗi GB'),
    ).not.toBeInTheDocument();
  });

  it('skips the price per GB when only one plan is on sale', async () => {
    vi.mocked(walletService.getStudioPlans).mockResolvedValue([plan()]);
    vi.mocked(walletService.getMyWallet).mockResolvedValue(wallet(0));
    renderView();

    expect(await screen.findByText('Khởi đầu')).toBeInTheDocument();
    expect(screen.queryByTestId('plan-unit-plan-starter')).not.toBeInTheDocument();
  });

  it('lists roles as rows with the producer first as the role a newcomer gets', async () => {
    vi.mocked(walletService.getMyWallet).mockResolvedValue(wallet(0));
    renderView();

    expect(await screen.findByTestId('pricing-role-producer')).toHaveTextContent('Vai trò của bạn');
    expect(screen.getByTestId('pricing-role-editor')).not.toHaveTextContent('Vai trò của bạn');
    const rows = [...document.querySelectorAll('[data-testid^="pricing-role-"]')];
    expect(rows[0]).toHaveAttribute('data-testid', 'pricing-role-producer');
  });

  it('sends only one purchase when the confirm button is clicked twice', async () => {
    vi.mocked(walletService.getMyWallet).mockResolvedValue(wallet(500_000));
    vi.mocked(walletService.purchaseStudioPlan).mockReturnValue(new Promise(() => undefined));
    renderView();

    fireEvent.click(within(await card('Khởi đầu')).getByRole('button', { name: 'Mua bằng Ví' }));
    const confirm = await screen.findByRole('button', { name: 'Mua gói' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);

    await waitFor(() => expect(walletService.purchaseStudioPlan).toHaveBeenCalledTimes(1));
  });

  it('does not report a failed purchase when only the redirect afterwards fails', async () => {
    vi.mocked(walletService.getMyWallet).mockResolvedValue(wallet(500_000));
    vi.mocked(walletService.purchaseStudioPlan).mockResolvedValue(purchased());
    const { onStudioUnlocked } = renderView();
    onStudioUnlocked.mockRejectedValue(new Error('navigation failed'));

    fireEvent.click(within(await card('Khởi đầu')).getByRole('button', { name: 'Mua bằng Ví' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mua gói' }));

    expect(await screen.findByText(/Bạn đã mua gói nhưng chưa chuyển/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
