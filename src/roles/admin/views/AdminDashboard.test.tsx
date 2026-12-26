import { quotaService } from '@/services/quota.service';
import { adminService } from '@/services/admin.service';
import { adminDetailService } from '@/services/adminDetail.service';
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
    getPlatformMonthlyRevenue: vi.fn().mockResolvedValue([]),
    getStorageUsage: vi.fn().mockResolvedValue({
      measuredAtUtc: null,
      totalBytes: 0,
      objectCount: 0,
      orphanBytes: 0,
      unattributedBytes: 0,
      lastError: null,
      isRefreshing: false,
      workspaces: [],
    }),
    getSystemStats: vi.fn().mockResolvedValue({ forecasts: [] }),
    getAiUsage: vi.fn().mockResolvedValue([]),
    getAdminStudioRevenue: vi.fn().mockResolvedValue({
      month: '2026-12',
      totalUnlocks: 0,
      totalRevenueVnd: 0,
      studios: [],
    }),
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
    getPayments: vi.fn().mockResolvedValue({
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
            path='/admin/*'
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
    expect(screen.getByRole('heading', { name: 'Bảng điều khiển' })).toBeInTheDocument();
  });

  it('không mở báo cáo Studio từ URL Admin cũ', () => {
    renderAt('/admin?tab=analytics');
    expect(screen.queryByText('Độc giả & doanh thu (360°)')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Bảng điều khiển' })).toBeInTheDocument();
  });

  it('biểu đồ lượt gọi AI cộng đúng số từ API', async () => {
    const week = {
      users: 0,
      studios: 0,
      retainedBytes: 0,
      tokens: 0,
      emailsSent: 0,
      emailsFailed: 0,
    };
    vi.mocked(adminService.fetchSystemStats).mockResolvedValueOnce({
      weeks: [
        { ...week, start: '2026-12-13', aiCalls: 5, aiUnsuccessful: 2 },
        { ...week, start: '2026-12-20', aiCalls: 3, aiUnsuccessful: 0 },
      ],
    } as never);
    renderAt('/admin');
    expect(await screen.findByText('8 lượt · 2 lượt lỗi')).toBeInTheDocument();
  });

  it('gộp việc chờ và sự cố 24 giờ vào một danh sách Cần xử lý', async () => {
    renderAt('/admin');
    expect(await screen.findByRole('heading', { name: 'Cần xử lý' })).toBeInTheDocument();
    expect(await screen.findByText('Không có việc cần xử lý.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Sự cố 24 giờ' })).not.toBeInTheDocument();
  });

  it('chỉ hiện dòng có số khác 0 và mở đúng màn xử lý', async () => {
    vi.mocked(adminDetailService.getSystemHealth).mockResolvedValueOnce({
      dependencies: [],
      signals: [
        { key: 'paymentExceptions', count: 2 },
        { key: 'aiRunsStuck', count: 0 },
      ],
    } as never);
    renderAt('/admin');
    fireEvent.click(await screen.findByRole('button', { name: /Tiền chưa vào Ví/ }));
    expect(screen.queryByText('Luồng AI bị kẹt')).not.toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/admin/transactions?view=exceptions');
  });

  it('?tab=storage cũ chuyển sang Lưu trữ R2', async () => {
    renderAt('/admin?tab=storage');
    expect(await screen.findByRole('heading', { name: 'Lưu trữ R2' })).toBeInTheDocument();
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
    renderAt('/admin/policies?studio=w2');
    expect(await screen.findByDisplayValue('w2')).toBeInTheDocument();
    await waitFor(() => expect(adminService.getWorkspaceSessionPolicy).toHaveBeenCalledWith('w2'));
  });
  it('master-data cũ trở về tổng quan', () => {
    renderAt('/admin?tab=master-data');
    expect(screen.getByRole('heading', { name: 'Bảng điều khiển' })).toBeInTheDocument();
  });
  it('tab không hợp lệ quay về Tổng quan', () => {
    renderAt('/admin?tab=khong-ton-tai');
    expect(screen.getByRole('heading', { name: 'Bảng điều khiển' })).toBeInTheDocument();
  });

  it('mở doanh thu Studio ở route /admin/studio-revenue', async () => {
    renderAt('/admin/studio-revenue');
    expect(await screen.findByRole('heading', { name: 'Doanh thu Studio' })).toBeInTheDocument();
  });

  it('link cũ ?userEmail= vẫn lọc nhật ký nhưng email bị xoá khỏi URL (TASK-63)', async () => {
    renderAt('/admin?tab=audit&userEmail=artist%40studio.com');
    expect(await screen.findByDisplayValue('artist@studio.com')).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/admin/audit');
    expect(screen.getByTestId('location')).not.toHaveTextContent('userEmail');
  });
});
