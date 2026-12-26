import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StudioPlansCard } from './StudioPlansCard';
import { adminService, type AdminStudioPlansDto } from '@/services/admin.service';

vi.mock('@/services/admin.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/admin.service')>();
  return {
    ...actual,
    adminService: { getStudioPlans: vi.fn(), saveStudioPlan: vi.fn() },
  };
});

const GB = 1024 ** 3;
const catalog = (plans: AdminStudioPlansDto['plans'] = []): AdminStudioPlansDto => ({
  plans,
  minPriceVnd: 1000,
  maxPriceVnd: 50_000_000,
  nameMaxLength: 80,
  descriptionMaxLength: 500,
  maxStudiosLimit: 100,
});
const STARTER: AdminStudioPlansDto['plans'][number] = {
  id: 'p1',
  kind: 'OpenStudio',
  maxStudios: 3,
  name: 'Khởi đầu',
  description: null,
  priceVnd: 199_000,
  storageBytes: 5 * GB,
  aiTokens: 1_000_000,
  isHighlighted: false,
  sortOrder: 1,
  isActive: true,
  purchaseCount: 3,
  updatedAt: '2026-11-28T10:00:00Z',
  changedByName: 'Ada',
};
const FREE: AdminStudioPlansDto['plans'][number] = {
  ...STARTER,
  id: 'p0',
  name: 'Miễn phí',
  priceVnd: 0,
  maxStudios: 1,
  purchaseCount: 7,
};
const COMBO: AdminStudioPlansDto['plans'][number] = {
  ...STARTER,
  id: 't1',
  kind: 'TopUp',
  maxStudios: null,
  name: 'Combo',
  priceVnd: 50_000,
  purchaseCount: 0,
};

const renderCard = () => {
  const onSaved = vi.fn();
  const onError = vi.fn();
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <StudioPlansCard onSaved={onSaved} onError={onError} />
    </QueryClientProvider>,
  );
  return { onSaved, onError };
};

describe('StudioPlansCard', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows only the error and retry when the catalog fails', async () => {
    vi.mocked(adminService.getStudioPlans)
      .mockRejectedValueOnce(new Error('Mất kết nối'))
      .mockResolvedValueOnce(catalog([STARTER]));
    renderCard();
    expect(await screen.findByRole('alert')).toHaveTextContent('Mất kết nối');
    expect(screen.queryByRole('button', { name: /Thêm gói/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Khởi đầu')).toBeInTheDocument();
  });

  it('lists plans with price, resources, status and sales', async () => {
    vi.mocked(adminService.getStudioPlans).mockResolvedValue(catalog([STARTER]));
    renderCard();

    expect(await screen.findByText('Khởi đầu')).toBeInTheDocument();
    expect(screen.getByText('5 GB')).toBeInTheDocument();
    expect(screen.queryByText('Đang bán')).not.toBeInTheDocument();
    expect(screen.getByText('3 Studio')).toBeInTheDocument();
  });

  it('splits open Studio and top-up plans, showing free price and claim count', async () => {
    vi.mocked(adminService.getStudioPlans).mockResolvedValue(catalog([FREE, COMBO]));
    renderCard();

    await screen.findByText('Combo');
    const openSection = screen.getByRole('heading', { name: 'Gói mở Studio' }).closest('section')!;
    const topUpSection = screen
      .getByRole('heading', { name: 'Gói tài nguyên' })
      .closest('section')!;
    expect(within(openSection).getByText('Miễn phí', { selector: 'p' })).toBeInTheDocument();
    expect(within(openSection).getByText('7')).toBeInTheDocument();
    expect(within(openSection).queryByText('Combo')).not.toBeInTheDocument();
    expect(within(topUpSection).getByText('Combo')).toBeInTheDocument();
    expect(
      within(topUpSection).queryByText(/Studio$/, { selector: 'div' }),
    ).not.toBeInTheDocument();
  });

  it('rejects a new open Studio plan priced at 0', async () => {
    vi.mocked(adminService.getStudioPlans).mockResolvedValue(catalog());
    renderCard();

    await screen.findByText('Chưa có gói mở Studio');
    fireEvent.click(screen.getByRole('button', { name: 'Thêm gói mở Studio' }));
    fireEvent.change(screen.getByLabelText(/Tên gói/), { target: { value: 'Dùng thử' } });
    fireEvent.change(screen.getByLabelText('Token AI (triệu)'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText(/Giá \(VNĐ\)/), { target: { value: '0' } });
    expect(screen.getByRole('button', { name: 'Lưu gói' })).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Giá \(VNĐ\)/), { target: { value: '1000' } });
    expect(screen.getByRole('button', { name: 'Lưu gói' })).toBeEnabled();
  });

  it('only lets an old free plan be saved as hidden', async () => {
    vi.mocked(adminService.getStudioPlans).mockResolvedValue(catalog([FREE]));
    vi.mocked(adminService.saveStudioPlan).mockResolvedValue(catalog([FREE]));
    renderCard();

    fireEvent.click(await screen.findByRole('button', { name: 'Sửa' }));
    fireEvent.click(screen.getByLabelText('Đang bán'));
    expect(screen.getByRole('button', { name: 'Lưu gói' })).toBeDisabled();

    fireEvent.click(screen.getByLabelText('Đang bán'));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu gói' }));
    await waitFor(() =>
      expect(adminService.saveStudioPlan).toHaveBeenCalledWith(
        'p0',
        expect.objectContaining({ priceVnd: 0, isActive: false }),
      ),
    );
  });

  it('rejects a free top-up plan and sends no studio count for top-ups', async () => {
    vi.mocked(adminService.getStudioPlans).mockResolvedValue(catalog());
    vi.mocked(adminService.saveStudioPlan).mockResolvedValue(catalog([COMBO]));
    renderCard();

    await screen.findByText('Chưa có gói tài nguyên');
    fireEvent.click(screen.getByRole('button', { name: 'Thêm gói tài nguyên' }));
    expect(screen.queryByLabelText(/Số Studio tối đa/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Tên gói/), { target: { value: 'Combo' } });
    fireEvent.change(screen.getByLabelText(/Giá \(VNĐ\)/), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText('Lưu trữ (GB)'), { target: { value: '3' } });
    expect(screen.getByRole('button', { name: 'Lưu gói' })).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Giá \(VNĐ\)/), { target: { value: '50000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu gói' }));

    await waitFor(() =>
      expect(adminService.saveStudioPlan).toHaveBeenCalledWith(
        null,
        expect.objectContaining({ kind: 'TopUp', priceVnd: 50_000, maxStudios: null }),
      ),
    );
  });

  it('creates a plan converting GB and million tokens to raw units', async () => {
    vi.mocked(adminService.getStudioPlans).mockResolvedValue(catalog());
    vi.mocked(adminService.saveStudioPlan).mockResolvedValue(catalog([STARTER]));
    const { onSaved } = renderCard();

    await screen.findByText('Chưa có gói mở Studio');
    fireEvent.click(screen.getByRole('button', { name: 'Thêm gói mở Studio' }));
    fireEvent.change(screen.getByLabelText(/Tên gói/), { target: { value: 'Studio' } });
    fireEvent.change(screen.getByLabelText(/Giá \(VNĐ\)/), { target: { value: '499000' } });
    fireEvent.change(screen.getByLabelText('Lưu trữ (GB)'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('Token AI (triệu)'), {
      target: { value: '5' },
    });
    fireEvent.click(screen.getByLabelText('Đánh dấu Phổ biến'));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu gói' }));

    await waitFor(() =>
      expect(adminService.saveStudioPlan).toHaveBeenCalledWith(null, {
        kind: 'OpenStudio',
        maxStudios: 1,
        name: 'Studio',
        description: null,
        priceVnd: 499_000,
        storageBytes: 20 * GB,
        aiTokens: 5_000_000,
        isHighlighted: true,
        sortOrder: 0,
        isActive: true,
      }),
    );
    expect(onSaved).toHaveBeenCalled();
  });

  it('blocks saving a plan without any resources', async () => {
    vi.mocked(adminService.getStudioPlans).mockResolvedValue(catalog());
    renderCard();

    await screen.findByText('Chưa có gói mở Studio');
    fireEvent.click(screen.getByRole('button', { name: 'Thêm gói mở Studio' }));
    fireEvent.change(screen.getByLabelText(/Tên gói/), { target: { value: 'Rỗng' } });
    fireEvent.change(screen.getByLabelText(/Giá \(VNĐ\)/), { target: { value: '10000' } });
    fireEvent.change(screen.getByLabelText('Lưu trữ (GB)'), { target: { value: '0' } });

    expect(screen.getByRole('button', { name: 'Lưu gói' })).toBeDisabled();
    expect(screen.getByText(/phải có dung lượng hoặc token AI/)).toBeInTheDocument();
  });

  it('edits an existing plan by id', async () => {
    vi.mocked(adminService.getStudioPlans).mockResolvedValue(catalog([STARTER]));
    vi.mocked(adminService.saveStudioPlan).mockResolvedValue(catalog([STARTER]));
    renderCard();

    fireEvent.click(await screen.findByRole('button', { name: 'Sửa' }));
    expect(screen.getByText(/đã có 3 lượt mua/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Đang bán'));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu gói' }));

    await waitFor(() =>
      expect(adminService.saveStudioPlan).toHaveBeenCalledWith(
        'p1',
        expect.objectContaining({ isActive: false, storageBytes: 5 * GB, aiTokens: 1_000_000 }),
      ),
    );
  });
});
