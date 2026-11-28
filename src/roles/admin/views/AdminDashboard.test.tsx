import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdminDashboard } from './AdminDashboard';

vi.mock('@/services/admin.service', () => ({
  adminService: {
    getSystemStats: vi.fn().mockResolvedValue({
      totalUsers: 10,
      activeUsers: 8,
      totalWorkspaces: 2,
      totalSeries: 5,
      totalWorkspaceMembers: 4,
    }),
  },
}));

vi.mock('@/services/quota.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/quota.service')>()),
  quotaService: {
    getResources: vi.fn().mockResolvedValue({
      totalStudios: 1,
      totalStorageUsedBytes: 0,
      totalTokensUsedThisMonth: 0,
      totalImagesThisMonth: 0,
      aiEnabledStudios: 1,
      nearLimitStudios: 0,
      exhaustedStudios: 0,
      pendingRequests: 2,
      warningThresholdPercent: 80,
      studios: [],
    }),
  },
}));

vi.mock('@/services/payment.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/payment.service')>()),
  monetizationService: {
    getReaderStats: vi.fn().mockResolvedValue({
      workspaceId: 'ws-1',
      totalViews: 1200,
      uniqueReaders: 350,
      series: [],
    }),
  },
  paymentService: {
    getPlatformBankAccount: vi.fn().mockResolvedValue({
      current: { isConfigured: false, bankBin: '', bankName: '', accountNo: '', accountName: '' },
      history: [],
    }),
    getPayments: vi.fn().mockResolvedValue({
      items: [
        {
          id: 'tx-1',
          orderCode: 'PF001',
          readerName: 'Reader',
          readerEmail: 'r@example.com',
          type: 'WalletTopup',
          amountVnd: 50000,
          status: 'Pending',
          qrImageUrl: '',
          createdAt: '2026-11-28T00:00:00Z',
        },
      ],
      summary: { pendingCount: 1 },
    }),
  },
}));

const LocationProbe = () => {
  const location = useLocation();
  return <div data-testid='location'>{location.pathname + location.search}</div>;
};

const renderAt = (route: string) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route
            path='/admin'
            element={
              <>
                <AdminDashboard />
                <LocationProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe('AdminDashboard (nội dung Admin Portal trong AppShell)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('không tự dựng sidebar riêng — điều hướng do AppShell đảm nhiệm', () => {
    renderAt('/admin');
    expect(screen.queryByTestId('admin-sidebar')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tổng quan hệ thống' })).toBeInTheDocument();
  });

  it('hiển thị Thống kê độc giả khi URL có ?tab=analytics (Row #13)', async () => {
    renderAt('/admin?tab=analytics');
    expect(await screen.findByText('Lượt đọc bộ truyện')).toBeInTheDocument();
  });

  it('Cần xử lý: yêu cầu chờ duyệt dẫn tới Tài nguyên › Yêu cầu', async () => {
    renderAt('/admin');
    fireEvent.click(await screen.findByText('2 yêu cầu tăng tài nguyên đang chờ duyệt'));
    expect(screen.getByTestId('location')).toHaveTextContent('/admin?tab=resources&view=requests');
  });

  it('?tab=storage cũ chuyển sang Tài nguyên', async () => {
    renderAt('/admin?tab=storage');
    expect(await screen.findByRole('heading', { name: 'Tài nguyên' })).toBeInTheDocument();
  });

  it('?tab=payments: Admin cấu hình tài khoản nhận tiền, không có nút duyệt giao dịch', async () => {
    renderAt('/admin?tab=payments');
    expect(
      await screen.findByRole('heading', { name: /Tài khoản Ngân hàng Nhận Tiền/i }),
    ).toBeInTheDocument();
    expect(await screen.findByText('PF001')).toBeInTheDocument();
    expect(screen.queryByText('Xác nhận đã nhận tiền')).not.toBeInTheDocument();
  });

  it('tab không hợp lệ quay về Tổng quan', () => {
    renderAt('/admin?tab=khong-ton-tai');
    expect(screen.getByRole('heading', { name: 'Tổng quan hệ thống' })).toBeInTheDocument();
  });

  it('lối tắt trên Tổng quan cập nhật ?tab= để menu AppShell khớp', async () => {
    renderAt('/admin');
    const shortcut = screen
      .getAllByRole('button')
      .find((b) => /Người dùng/i.test(b.textContent ?? ''));
    expect(shortcut).toBeDefined();
    fireEvent.click(shortcut!);
    expect(screen.getByTestId('location')).toHaveTextContent('/admin?tab=users');
  });
});
