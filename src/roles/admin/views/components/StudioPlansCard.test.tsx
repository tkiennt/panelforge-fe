import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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
});
const STARTER = {
  id: 'p1',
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

  it('lists plans with price, resources, status and sales', async () => {
    vi.mocked(adminService.getStudioPlans).mockResolvedValue(catalog([STARTER]));
    renderCard();

    expect(await screen.findByText('Khởi đầu')).toBeInTheDocument();
    expect(screen.getByText('5 GB')).toBeInTheDocument();
    expect(screen.getByText('Đang bán')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('creates a plan converting GB and million tokens to raw units', async () => {
    vi.mocked(adminService.getStudioPlans).mockResolvedValue(catalog());
    vi.mocked(adminService.saveStudioPlan).mockResolvedValue(catalog([STARTER]));
    const { onSaved } = renderCard();

    await screen.findByText('Chưa có gói nào');
    fireEvent.click(screen.getByRole('button', { name: 'Thêm gói' }));
    fireEvent.change(screen.getByLabelText(/Tên gói/), { target: { value: 'Studio' } });
    fireEvent.change(screen.getByLabelText(/Giá \(VNĐ\)/), { target: { value: '499000' } });
    fireEvent.change(screen.getByLabelText('Lưu trữ (GB)'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('Token AI (triệu)'), { target: { value: '5' } });
    fireEvent.click(screen.getByLabelText('Đánh dấu Phổ biến'));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu gói' }));

    await waitFor(() =>
      expect(adminService.saveStudioPlan).toHaveBeenCalledWith(null, {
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

    await screen.findByText('Chưa có gói nào');
    fireEvent.click(screen.getByRole('button', { name: 'Thêm gói' }));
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
    expect(screen.getByText(/đã bán 3 lần/)).toBeInTheDocument();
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
