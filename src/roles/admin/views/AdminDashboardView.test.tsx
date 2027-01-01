import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminDashboardView } from './AdminDashboardView';
import { adminService } from '@/services/admin.service';
import { adminDetailService } from '@/services/adminDetail.service';
import { paymentService } from '@/services/payment.service';
import { quotaService } from '@/services/quota.service';

const renderView = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <AdminDashboardView />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe('AdminDashboardView — TASK-98.12 N10', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(adminDetailService, 'getSystemHealth').mockResolvedValue({ signals: [] } as any);
    vi.spyOn(adminService, 'getPlatformMonthlyRevenue').mockResolvedValue([]);
    vi.spyOn(adminService, 'getStorageUsage').mockResolvedValue(null as any);
    vi.spyOn(quotaService, 'getResources').mockResolvedValue(null as any);
    vi.spyOn(adminService, 'getSystemStats').mockResolvedValue({ forecasts: [] } as any);
    vi.spyOn(adminService, 'fetchSystemStats').mockResolvedValue({} as any);
    vi.spyOn(paymentService, 'getPayments').mockResolvedValue({ items: [] } as any);
  });

  it('khối AI và giao dịch tải lỗi thì báo không tải được, không hiện 0 hay danh sách rỗng', async () => {
    vi.spyOn(adminService, 'getAiUsage').mockRejectedValue(new Error('Network Error'));
    vi.spyOn(paymentService, 'getPayments').mockRejectedValue(new Error('Network Error'));
    renderView();

    const alert = await screen.findByTestId('admin-home-partial-error');
    expect(within(alert).getByText(/sử dụng AI/)).toBeInTheDocument();
    expect(within(alert).getByText(/giao dịch gần đây/)).toBeInTheDocument();
    expect(screen.getByText('Không tải được giao dịch gần đây.')).toBeInTheDocument();
    expect(screen.queryByText('Chưa có giao dịch.')).toBeNull();
    expect(screen.queryByText('0 lượt')).toBeNull();
  });

  it('tải đủ thì không có cảnh báo', async () => {
    vi.spyOn(adminService, 'getAiUsage').mockResolvedValue([]);
    renderView();
    expect(await screen.findByText('Chưa có giao dịch.')).toBeInTheDocument();
    expect(screen.queryByTestId('admin-home-partial-error')).toBeNull();
  });
});
