import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdminUserManagementView } from './AdminUserManagementView';
import { adminService } from '@/services/admin.service';

vi.mock('@/services/admin.service', () => ({
  adminService: {
    getAllUsers: vi.fn(),
    getSystemStats: vi.fn(),
    assignRole: vi.fn(),
  },
}));

vi.mock('recharts', async () => {
  const actual = await vi.importActual<typeof import('recharts')>('recharts');
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div style={{ width: 640, height: 140 }}>{children}</div>
    ),
  };
});

describe('AdminUserManagementView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(adminService.getAllUsers).mockResolvedValue({
      total: 3,
      page: 1,
      pageSize: 15,
      items: [
        {
          id: 'u-admin',
          email: 'admin@panelforge.com',
          fullName: 'System Admin',
          phoneNumber: null,
          role: 'Admin',
          canCreateStudio: true,
          isActive: true,
          isEmailConfirmed: true,
          twoFactorEnabled: false,
          createdAt: '2026-10-29T00:00:00Z',
        },
        {
          id: 'u-producer',
          email: 'writer@panelforge.com',
          fullName: 'Brian Writer',
          phoneNumber: null,
          role: 'User',
          canCreateStudio: true,
          isActive: true,
          isEmailConfirmed: true,
          twoFactorEnabled: false,
          createdAt: '2026-10-29T00:00:00Z',
        },
        {
          id: 'u-regular',
          email: 'reader@panelforge.com',
          fullName: 'Regular Reader',
          phoneNumber: null,
          role: 'User',
          canCreateStudio: false,
          isActive: true,
          isEmailConfirmed: true,
          twoFactorEnabled: false,
          createdAt: '2026-12-10T00:00:00Z',
        },
      ],
    });
    vi.mocked(adminService.getSystemStats).mockResolvedValue({
      totalUsers: 13,
      admins: 1,
      registeredUsers: 12,
      totalWorkspaces: 10,
      totalWorkspaceMembers: 20,
      serverTimeUtc: '2026-12-10T00:00:00Z',
      weeks: [
        {
          start: '2026-11-30',
          users: 2,
          studios: 1,
          retainedBytes: 0,
          aiCalls: 0,
          aiUnsuccessful: 0,
          translationFailures: 0,
          characters: 0,
          tokens: 0,
          emailsSent: 0,
          emailsFailed: 0,
        },
        {
          start: '2026-12-07',
          users: 3,
          studios: 0,
          retainedBytes: 0,
          aiCalls: 0,
          aiUnsuccessful: 0,
          translationFailures: 0,
          characters: 0,
          tokens: 0,
          emailsSent: 0,
          emailsFailed: 0,
        },
      ],
    });
  });

  const renderView = () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={queryClient}>
        <AdminUserManagementView />
      </QueryClientProvider>,
    );
  };

  it('omits the Producer filter pill and includes canCreateStudio users under User filter', async () => {
    renderView();
    await screen.findByText('Brian Writer');

    expect(
      screen.queryByRole('tab', { name: /có quyền tạo studio|can create studio/i }),
    ).toBeNull();

    const userTab = screen.getByRole('tab', { name: /^(người dùng|user)$/i });
    fireEvent.click(userTab);

    expect(screen.getByText('Brian Writer')).toBeInTheDocument();
    expect(screen.getByText('Regular Reader')).toBeInTheDocument();
    expect(screen.queryByText('System Admin')).toBeNull();
  });

  it('renders the compact user growth chart from system stats weeks', async () => {
    renderView();
    const chart = await screen.findByTestId('admin-user-growth-chart');
    expect(chart).toBeInTheDocument();
  });
});
