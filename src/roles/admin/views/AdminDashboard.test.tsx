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
      .mockResolvedValue({ summary: { totalRevenueVnd: 0, paidTransactionsCount: 0 } }),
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

  it('Cần xử lý: yêu cầu chờ duyệt dẫn tới Tài nguyên › Yêu cầu', async () => {
    renderAt('/admin');
    const attention = screen.getByRole('heading', { name: 'Cần xử lý' });
    const metrics = screen.getByRole('heading', { name: 'Số liệu toàn hệ thống' });
    expect(
      attention.compareDocumentPosition(metrics) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.click(await screen.findByText('2 yêu cầu tăng tài nguyên đang chờ duyệt'));
    expect(screen.getByTestId('location')).toHaveTextContent('/admin?tab=resources&view=requests');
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

  it('lối tắt trên Tổng quan cập nhật ?tab= để menu AppShell khớp', async () => {
    renderAt('/admin');
    const shortcut = screen
      .getAllByRole('button')
      .find((b) => /Người dùng/i.test(b.textContent ?? ''));
    expect(shortcut).toBeDefined();
    fireEvent.click(shortcut!);
    expect(screen.getByTestId('location')).toHaveTextContent('/admin?tab=users');
  });

  it('link cũ ?userEmail= vẫn lọc nhật ký nhưng email bị xoá khỏi URL (TASK-63)', async () => {
    renderAt('/admin?tab=audit&userEmail=artist%40studio.com');
    expect(await screen.findByDisplayValue('artist@studio.com')).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/admin?tab=audit');
    expect(screen.getByTestId('location')).not.toHaveTextContent('userEmail');
  });
});
