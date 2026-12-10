import { quotaService } from '@/services/quota.service';
import { adminService } from '@/services/admin.service';
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdminDashboard } from './AdminDashboard';

vi.mock('@/services/adminDetail.service', () => ({
  adminDetailService: {
    getSystemHealth: vi.fn().mockResolvedValue({ dependencies: [], signals: [] }),
  },
}));
vi.mock('@/services/admin.service', () => ({
  adminService: {
    getWorkspaceSessionPolicy: vi.fn().mockResolvedValue({
      sessionLifetimeMinutes: 60,
      idleTimeoutMinutes: 20,
      maxConcurrentSessions: 2,
    }),
    getAuditLogs: vi.fn().mockResolvedValue({ items: [], totalCount: 0 }),
    getEmailHealth: vi.fn().mockResolvedValue({ status: 'OK' }),
    fetchSystemStats: vi.fn().mockResolvedValue({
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
    getResourceSummary: vi.fn().mockResolvedValue({
      storageUsedBytes: 0,
      storageEntitledBytes: 1024,
      tokensGranted: 1000,
      tokensUsedOrReserved: 250,
      tokensRemaining: 750,
    }),
    getResources: vi.fn().mockResolvedValue({
      totalStudios: 1,
      totalStorageUsedBytes: 0,
      totalTokensUsedThisMonth: 0,
      totalImagesThisMonth: 0,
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
  paymentService: {
    getPayments: vi
      .fn()
      .mockResolvedValue({
        summary: { totalRevenueVnd: 0, paidTransactionsCount: 0, packageSales: [] },
      }),
  },
  monetizationService: {
    getReaderStats: vi.fn().mockResolvedValue({
      workspaceId: 'ws-1',
      totalViews: 1200,
      uniqueReaders: 350,
      series: [],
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

  it('không mở báo cáo Studio từ URL Admin cũ', () => {
    renderAt('/admin?tab=analytics');
    expect(screen.queryByText('Độc giả & doanh thu (360°)')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tổng quan hệ thống' })).toBeInTheDocument();
  });

  it('hiển thị kho toàn hệ thống mà không tải hàng việc hay dữ liệu từng Studio', async () => {
    renderAt('/admin');
    expect(await screen.findByText('750')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Cần xử lý' })).not.toBeInTheDocument();
    expect(quotaService.getResources).not.toHaveBeenCalled();
  });

  it('?tab=storage cũ chuyển sang Tài nguyên', async () => {
    renderAt('/admin?tab=storage');
    expect(await screen.findByRole('heading', { name: 'Tài nguyên' })).toBeInTheDocument();
  });

  it('opens the selected studio policy even without AI usage', async () => {
    const result = await quotaService.getResources();
    vi.mocked(quotaService.getResources).mockResolvedValueOnce({
      ...result,
      studios: ['w1', 'w2'].map((workspaceId) => ({
        workspaceId,
        name: workspaceId,
      })) as typeof result.studios,
    });
    renderAt('/admin?tab=session-policy&studio=w2');
    expect(await screen.findByDisplayValue('w2')).toBeInTheDocument();
    await waitFor(() => expect(adminService.getWorkspaceSessionPolicy).toHaveBeenCalledWith('w2'));
  });
  it('master-data cũ trở về tổng quan', () => {
    renderAt('/admin?tab=master-data');
    expect(screen.getByRole('heading', { name: 'Tổng quan hệ thống' })).toBeInTheDocument();
  });
  it('tab không hợp lệ quay về Tổng quan', () => {
    renderAt('/admin?tab=khong-ton-tai');
    expect(screen.getByRole('heading', { name: 'Tổng quan hệ thống' })).toBeInTheDocument();
  });

  it('mở doanh thu và giao dịch từ Tổng quan', async () => {
    renderAt('/admin');
    fireEvent.click(screen.getByRole('button', { name: 'Doanh thu & giao dịch' }));
    expect(screen.getByTestId('location')).toHaveTextContent('/admin?tab=payments');
  });

  it('link cũ ?userEmail= vẫn lọc nhật ký nhưng email bị xoá khỏi URL (TASK-63)', async () => {
    renderAt('/admin?tab=audit&userEmail=artist%40studio.com');
    expect(await screen.findByDisplayValue('artist@studio.com')).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/admin?tab=audit');
    expect(screen.getByTestId('location')).not.toHaveTextContent('userEmail');
  });
});
