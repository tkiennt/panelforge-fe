import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within, fireEvent, act } from '@testing-library/react';
import App from './App';
import { workspaceService } from './services/workspace.service';
import { authService } from './services/auth.service';
import { seriesService } from './services/series.service';
import { WorkspaceDto, readCachedWorkspace, writeCachedWorkspace } from './types';
import axiosClient from './api/axiosClient';
import { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// Mặc định mọi request HTTP trả 404 (các service tự rơi vào nhánh fallback) để test không phụ thuộc
// vào backend thật đang chạy ở localhost:5044
const notFoundAdapter = async (config: InternalAxiosRequestConfig) => {
  throw new AxiosError('Not Found', 'ERR_BAD_REQUEST', config, null, {
    data: '',
    status: 404,
    statusText: 'Not Found',
    headers: {},
    config,
  });
};

// Mock Firebase module
vi.mock('@/config/firebase', () => ({
  signInWithPopup: vi.fn(),
  onAuthStateChanged: vi.fn((_auth, callback) => {
    // Return null user initially
    callback(null);
    return () => {};
  }),
  auth: { signOut: vi.fn(() => Promise.resolve()) },
  googleProvider: {},
}));

// JWT chưa ký (chữ ký giả): FE chỉ đọc claim role để chọn giao diện, Backend mới xác thực.
const unsignedJwt = (role: string) =>
  `${btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${btoa(
    JSON.stringify({ sub: 'u-test', role, exp: Math.floor(Date.now() / 1000) + 3600 }),
  )}.signature`;

// Phiên USER còn hạn: /Auth/me trả đúng người dùng trong localStorage, không phải độc giả.
const mockStudioUserSession = (user: { id: string; fullName: string; email: string }) => {
  vi.spyOn(authService, 'getMe').mockResolvedValue({ ...user, role: 'User' } as never);
  vi.spyOn(authService, 'getLandingContext').mockResolvedValue({
    suggestedLanding: 'YourWorkspaces',
  } as never);
};

// Phiên Admin còn hạn: vai trò lấy từ /Auth/me (server), không tin localStorage/JWT ở FE.
const mockAdminSession = () => {
  vi.spyOn(authService, 'getMe').mockResolvedValue({
    id: '11111111-1111-1111-1111-111111111111',
    fullName: 'System Administrator',
    email: 'admin@panelforge.com',
    role: 'Admin',
  } as never);
};

// Giống main.tsx: App cần QueryClientProvider (màn Admin, Producer dùng useQuery). Mỗi test một client mới.
const renderApp = (client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) =>
  render(
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>,
  );

describe('App Integration Smoke Test', () => {
  beforeEach(() => {
    localStorage.clear();
    axiosClient.defaults.adapter = notFoundAdapter;
    // Mỗi test giả lập "tải lại trang trong cùng phiên": bắt đầu từ "/" và bỏ qua bước dọn phiên mới
    // (App xoá token khi mở tab/phiên mới nếu không ghi nhớ thiết bị).
    sessionStorage.clear();
    sessionStorage.setItem('pf_app_session_started', 'true');
    window.history.pushState({}, '', '/');
    vi.restoreAllMocks();
  });

  it('khởi chạy ứng dụng thành công và render landing page / header chính', async () => {
    renderApp();

    // Kiểm tra thương hiệu PanelForge được hiển thị
    const brandElements = await screen.findAllByText(/PANELFORGE/i);
    expect(brandElements.length).toBeGreaterThanOrEqual(1);
  });

  it('chuyển đổi giữa 2 Workspace: vào Workspace A (Producer) -> quay lại danh sách -> vào Workspace B (Artist) -> reset sạch quyền Producer và chỉ hiển thị quyền Artist', async () => {
    window.history.pushState({}, '', '/workspaces');
    // 1. Setup authenticated user in localStorage
    localStorage.setItem('token', unsignedJwt('User'));
    localStorage.setItem('userRole', 'USER');
    localStorage.setItem(
      'user',
      JSON.stringify({
        id: 'u-123',
        fullName: 'Test User',
        email: 'user@panelforge.com',
        role: 'User',
      }),
    );
    mockStudioUserSession({ id: 'u-123', fullName: 'Test User', email: 'user@panelforge.com' });

    // 2. Mock 2 workspaces: Workspace A với role PRODUCER, Workspace B với role ARTIST
    const mockWorkspaces: WorkspaceDto[] = [
      {
        id: 'ws-a',
        name: 'Workspace Alpha (Producer)',
        ownerId: 'u-123',
        ownerName: 'Test User',
        ownerEmail: 'user@panelforge.com',
        storageQuotaBytes: 1000000000,
        usedStorageBytes: 100000,
        createdAt: '2026-01-01T00:00:00Z',
        isOwner: true,
        currentUserRole: 'PRODUCER',
        memberCount: 3,
        pendingTasks: 2,
      },
      {
        id: 'ws-b',
        name: 'Workspace Beta (Artist)',
        ownerId: 'u-456',
        ownerName: 'Other Owner',
        ownerEmail: 'owner@panelforge.com',
        storageQuotaBytes: 1000000000,
        usedStorageBytes: 50000,
        createdAt: '2026-01-02T00:00:00Z',
        isOwner: false,
        currentUserRole: 'ARTIST',
        memberCount: 5,
        pendingTasks: 1,
      },
    ];

    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue(mockWorkspaces as any);
    vi.spyOn(seriesService, 'getSeriesList').mockResolvedValue([
      { id: 's-1', title: 'Series One', createdAt: '2026-01-01T00:00:00Z' } as any,
    ]);
    vi.spyOn(seriesService, 'getMySeries').mockResolvedValue([
      {
        workspaceId: 'ws-b',
        workspaceName: 'Workspace Beta (Artist)',
        seriesId: 's-1',
        title: 'Series One',
        coverUrl: null,
        myRole: 'Artist',
        isCompleted: false,
        chaptersInProduction: 1,
        myCells: { done: 0, pendingReview: 0, inProgress: 1, rework: 0, notStarted: 0, total: 1 },
        nextDueDate: null,
        myWorkTypes: ['Artwork'],
      },
    ]);

    renderApp();

    // 3. Đợi WorkspaceListView hiển thị 2 workspace (tên có thể xuất hiện ở hero lẫn card, nên dùng getAll).
    // App nạp lười nhiều route: cho thời gian khi máy bận.
    await waitFor(
      () => {
        expect(screen.getAllByText('Workspace Alpha (Producer)').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Workspace Beta (Artist)').length).toBeGreaterThan(0);
      },
      { timeout: 10000 },
    );

    // 4. User chọn vào Workspace Alpha (Producer)
    // Tên studio đã có ở sidebar trước khi trang danh sách (lazy) tải xong: chờ nút của trang.
    fireEvent.click(
      await screen.findByRole(
        'button',
        { name: 'Vào studio: Workspace Alpha (Producer)' },
        { timeout: 10000 },
      ),
    );

    // 5. Tổng quan studio của Producer có nút tạo series
    expect(
      await screen.findByTestId('btn-create-series', {}, { timeout: 10000 }),
    ).toBeInTheDocument();

    // 6. User mở Studio Switcher và chọn "Xem tất cả Studio" để rời khỏi Workspace
    fireEvent.click(screen.getByTestId('studio-switcher-trigger'));
    fireEvent.click(await screen.findByTestId('studio-switcher-view-all-btn'));

    // 7. Quay lại danh sách studio, quyền Producer đã được reset
    await waitFor(
      () => {
        expect(
          screen.getByRole('button', { name: 'Vào studio: Workspace Beta (Artist)' }),
        ).toBeInTheDocument();
        expect(screen.queryByTestId('btn-create-series')).not.toBeInTheDocument();
      },
      { timeout: 10000 },
    );

    // 8. User chọn vào Workspace Beta (Artist)
    fireEvent.click(screen.getByRole('button', { name: 'Vào studio: Workspace Beta (Artist)' }));

    // 9. Artist vào tổng quan studio gộp vai (CTR-03), không có hành động của Producer
    expect(
      await screen.findByTestId('studio-series-s-1', {}, { timeout: 10000 }),
    ).toBeInTheDocument();
    expect(window.location.pathname.startsWith('/workspaces/ws-b')).toBe(true);
    expect(screen.queryByTestId('btn-create-series')).not.toBeInTheDocument();

    // 10. Vào series: Artist vào thẳng Sản xuất chương (B1, khe việc vẽ)
    vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({
      id: 's-1',
      title: 'Series One',
      currentUserRole: 'ARTIST',
    } as any);
    fireEvent.click(screen.getByRole('link', { name: 'Vào Series' }));
    await waitFor(
      () => {
        expect(window.location.pathname).toBe('/workspaces/ws-b/series/s-1/production');
      },
      { timeout: 10000 },
    );
    expect(screen.queryByTestId('btn-create-series')).not.toBeInTheDocument();
  }, 30000);

  it('đăng nhập ADMINISTRATOR -> điều hướng tới /admin và render AdminDashboardView, TUYỆT ĐỐI KHÔNG bị đẩy về /workspaces', async () => {
    window.history.pushState({}, '', '/admin');
    localStorage.setItem('token', unsignedJwt('Administrator'));
    localStorage.setItem('userRole', 'ADMINISTRATOR');
    localStorage.setItem(
      'user',
      JSON.stringify({
        id: 'u-admin-01',
        fullName: 'Global System Administrator',
        email: 'sysadmin@panelforge.com',
        role: 'ADMINISTRATOR',
      }),
    );
    vi.spyOn(authService, 'getMe').mockResolvedValue({
      id: 'u-admin-01',
      fullName: 'Global System Administrator',
      email: 'sysadmin@panelforge.com',
      role: 'Administrator',
    } as never);

    mockAdminSession();
    renderApp();

    // Phải render Admin Console và System Admin Zone
    await waitFor(
      () => {
        expect(screen.getByRole('heading', { name: 'Bảng điều khiển' })).toBeInTheDocument();
        expect(window.location.pathname.startsWith('/admin')).toBe(true);
        // TUYỆT ĐỐI KHÔNG bị redirect về màn hình danh sách Workspace
        expect(screen.queryByText('Active Studio Workspaces')).not.toBeInTheDocument();
      },
      { timeout: 10000 },
    );
  }, 30000);

  it('đăng nhập USER -> điều hướng tới /workspaces và render WorkspaceListView', async () => {
    window.history.pushState({}, '', '/workspaces');
    localStorage.setItem('token', unsignedJwt('User'));
    localStorage.setItem('userRole', 'USER');
    localStorage.setItem(
      'user',
      JSON.stringify({
        id: 'u-std-user',
        fullName: 'Standard Studio User',
        email: 'member@panelforge.com',
        role: 'USER',
      }),
    );
    mockStudioUserSession({
      id: 'u-std-user',
      fullName: 'Standard Studio User',
      email: 'member@panelforge.com',
    });

    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([]);

    renderApp();

    // Phải render Workspace Catalog
    await waitFor(() => {
      expect(screen.getByText('Chào mừng đến với PanelForge')).toBeInTheDocument();
      // TUYỆT ĐỐI KHÔNG hiển thị System Admin Zone
      expect(screen.queryByText('System Admin Zone')).not.toBeInTheDocument();
      expect(
        screen.queryByText('PanelForge System Administration Console'),
      ).not.toBeInTheDocument();
    });
  });

  it('plan 40 A+: Độc giả vừa đăng ký vào màn chọn khởi đầu /start, không vào /catalog', async () => {
    window.history.pushState({}, '', '/register');
    vi.spyOn(authService, 'register').mockResolvedValue({ message: 'ok' } as never);
    vi.spyOn(authService, 'verifyEmail').mockResolvedValue({
      user: { id: 'u-new', fullName: 'Người Mới', email: 'new@panelforge.com', role: 'User' },
    } as never);
    vi.spyOn(authService, 'getLandingContext').mockResolvedValue({
      suggestedLanding: 'PublicCatalog',
    } as never);
    const { container } = renderApp();

    const fill = async (sel: string, value: string) => {
      const input = await waitFor(
        () => {
          const el = container.ownerDocument.querySelector(sel) as HTMLInputElement | null;
          expect(el).not.toBeNull();
          return el!;
        },
        { timeout: 15000 },
      );
      fireEvent.change(input, { target: { value } });
    };
    await fill('#register-fullname', 'Người Mới');
    await fill('#register-email', 'new@panelforge.com');
    await fill('#register-password', 'Manga@2026');
    await fill('#register-confirm-password', 'Manga@2026');
    fireEvent.click(screen.getByRole('button', { name: 'Đăng ký tài khoản' }));
    await fill('#register-pin', '123456');
    fireEvent.click(screen.getByRole('button', { name: /Xác thực/i }));

    await waitFor(() => expect(window.location.pathname).toBe('/start'));
    expect(
      await screen.findByText('Bạn muốn bắt đầu từ đâu?', undefined, { timeout: 15000 }),
    ).toBeInTheDocument();
  }, 30000);

  it('BẢO MẬT: đăng xuất xoá cache TanStack Query để user đăng nhập sau trên cùng tab không thấy dữ liệu cũ', async () => {
    window.history.pushState({}, '', '/workspaces');
    localStorage.setItem('token', unsignedJwt('User'));
    localStorage.setItem('userRole', 'USER');
    localStorage.setItem(
      'user',
      JSON.stringify({ id: 'u-prev', fullName: 'Previous User', email: 'prev@panelforge.com' }),
    );
    mockStudioUserSession({
      id: 'u-prev',
      fullName: 'Previous User',
      email: 'prev@panelforge.com',
    });
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([]);

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    renderApp(client);
    await waitFor(() =>
      expect(screen.getByText('Chào mừng đến với PanelForge')).toBeInTheDocument(),
    );
    // Dữ liệu của user trước nằm dưới khoá không gắn user; khoá giả để không màn nào đọc nó
    client.setQueryData(['previous-user-data'], ['studio-of-previous-user']);

    fireEvent.click(screen.getByTestId('sidebar-user-menu-btn'));
    fireEvent.click(await screen.findByTestId('sidebar-logout-btn'));

    expect(await screen.findByText('Đã đăng xuất')).toBeInTheDocument();
    expect(client.getQueryData(['previous-user-data'])).toBeUndefined();
  });

  it('BẢO MẬT: Giả mạo localStorage userRole = ADMINISTRATOR khi JWT token là USER -> Không bị đánh lừa, KHÔNG vào /admin', async () => {
    window.history.pushState({}, '', '/admin');
    // 1. JWT Token thật từ backend có claim role là "User"
    const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payload = btoa(
      JSON.stringify({
        sub: 'u-attacker',
        email: 'attacker@panelforge.com',
        role: 'User',
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    );
    const validUserJwt = `${header}.${payload}.signature`;

    localStorage.setItem('token', validUserJwt);
    // 2. Kẻ gian cố tình gõ console setItem userRole = 'ADMINISTRATOR' để qua mặt guard
    localStorage.setItem('userRole', 'ADMINISTRATOR');
    localStorage.setItem(
      'user',
      JSON.stringify({
        id: 'u-attacker',
        fullName: 'Malicious User',
        email: 'attacker@panelforge.com',
        role: 'User',
      }),
    );

    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([]);
    // Không phải độc giả: khu Studio mở sau khi landing-context trả lời (lỗi mạng thì gate chờ, không đoán).
    vi.spyOn(authService, 'getLandingContext').mockResolvedValue({
      suggestedLanding: 'YourWorkspaces',
    } as never);

    // Server là nguồn sự thật: /Auth/me trả vai User dù localStorage bị sửa thành ADMINISTRATOR
    vi.spyOn(authService, 'getMe').mockResolvedValue({
      id: 'u-attacker',
      fullName: 'Malicious User',
      email: 'attacker@panelforge.com',
      role: 'User',
    } as never);
    renderApp();

    // Sau khi đã vá: Hệ thống giải mã token JWT thật ra claim USER,
    // TUYỆT ĐỐI KHÔNG render Admin Console, tự động chuyển về /workspaces và ghi đè lại userRole = 'USER'
    await waitFor(
      () => {
        expect(
          screen.queryByText('PanelForge System Administration Console'),
        ).not.toBeInTheDocument();
        expect(screen.queryByText('System Admin Zone')).not.toBeInTheDocument();
        expect(screen.getByText('Chào mừng đến với PanelForge')).toBeInTheDocument();
        expect(localStorage.getItem('userRole')).toBe('USER');
      },
      { timeout: 10000 },
    );
  }, 15000);

  it('BƯỚC 5.1 & 5.2: Đăng nhập bằng tài khoản Admin thật với JWT hợp lệ -> ở lại /admin, gọi system-stats 200, KHÔNG bị bật ngược về /workspaces', async () => {
    window.history.pushState({}, '', '/admin');
    // 1. Tạo JWT thật có đúng 3 phần header.payload.signature do backend ký với claim Admin
    const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payload = btoa(
      JSON.stringify({
        sub: '11111111-1111-1111-1111-111111111111',
        email: 'admin@panelforge.com',
        role: 'Admin',
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    );
    const validAdminJwt = `${header}.${payload}.real_signature_hash`;

    // Xác nhận token có đúng 2 dấu chấm (3 phần)
    expect(validAdminJwt.split('.').length).toBe(3);

    localStorage.setItem('token', validAdminJwt);
    localStorage.setItem('userRole', 'ADMINISTRATOR');
    localStorage.setItem(
      'user',
      JSON.stringify({
        id: '11111111-1111-1111-1111-111111111111',
        email: 'admin@panelforge.com',
        role: 'Admin',
      }),
    );

    // Mock fetch cho GET /api/Admin/system-stats trả về 200 OK
    const mockStats = {
      totalUsers: 11,
      admins: 1,
      registeredUsers: 10,
      totalWorkspaces: 2,
      totalWorkspaceMembers: 6,
      serverTimeUtc: new Date().toISOString(),
    };

    // Service dùng axiosClient → giả lập ở tầng adapter để vẫn kiểm tra header Authorization do interceptor gắn
    const adapterMock = vi.fn(async (config: InternalAxiosRequestConfig) => {
      const respond = (status: number, data: unknown) => ({
        data,
        status,
        statusText: '',
        headers: {},
        config,
      });
      if (config.url?.includes('/Auth/me')) {
        if (config.headers.Authorization === `Bearer ${validAdminJwt}`) {
          return respond(200, {
            id: '11111111-1111-1111-1111-111111111111',
            email: 'admin@panelforge.com',
            role: 'Admin',
          });
        }
        throw new AxiosError('IDX14100: JWT is not well formed', 'ERR_BAD_REQUEST', config, null, {
          ...respond(401, { message: 'IDX14100: JWT is not well formed' }),
        });
      }
      if (config.url?.includes('/Admin/system-stats')) {
        // Kiểm tra header Authorization nhận đúng Bearer token có 2 dấu chấm
        if (config.headers.Authorization === `Bearer ${validAdminJwt}`) {
          return respond(200, mockStats);
        }
        throw new AxiosError('IDX14100: JWT is not well formed', 'ERR_BAD_REQUEST', config, null, {
          ...respond(401, { message: 'IDX14100: JWT is not well formed' }),
        });
      }
      return notFoundAdapter(config);
    });
    axiosClient.defaults.adapter = adapterMock;

    mockAdminSession();
    renderApp();

    // Kiểm tra: ở lại /admin, render Admin Dashboard, KHÔNG bị bật ngược về /workspaces
    await waitFor(
      () => {
        expect(screen.getByRole('heading', { name: 'Bảng điều khiển' })).toBeInTheDocument();
        expect(screen.queryByText('Không gian sáng tạo')).not.toBeInTheDocument();
      },
      { timeout: 10000 },
    );

    // Xác nhận gọi thành công system-stats với đúng JWT thật
    const systemStatsCall = adapterMock.mock.calls.find(([config]) =>
      config.url?.includes('/Admin/system-stats'),
    );
    expect(systemStatsCall).toBeDefined();
    expect(systemStatsCall![0].headers.Authorization).toBe(`Bearer ${validAdminJwt}`);
  }, 15000);

  it('BƯỚC 5.3: Sau khi logout, localStorage không còn bất kỳ giá trị token cũ (thật hoặc mock) nào sót lại', async () => {
    window.history.pushState({}, '', '/admin');
    localStorage.setItem('token', unsignedJwt('Administrator'));
    localStorage.setItem('userRole', 'ADMINISTRATOR');
    localStorage.setItem('demoRole', 'administrator');
    localStorage.setItem('isDemoMode', 'true');
    localStorage.setItem('user', JSON.stringify({ email: 'admin@panelforge.com' }));
    localStorage.setItem('pf_remember_device', 'remember-token-xyz');
    localStorage.setItem('refreshToken', 'refresh-token-xyz');
    vi.spyOn(authService, 'getMe').mockResolvedValue({
      id: 'u-admin-01',
      fullName: 'Global System Administrator',
      email: 'admin@panelforge.com',
      role: 'Administrator',
    } as never);

    mockAdminSession();
    renderApp();

    // Tìm và nhấn nút Đăng xuất trong App shell
    await waitFor(
      () => {
        expect(screen.getByRole('heading', { name: 'Bảng điều khiển' })).toBeInTheDocument();
      },
      { timeout: 10000 },
    );

    // Admin Portal dùng AppShell chung: đăng xuất qua menu người dùng trên header
    fireEvent.click(screen.getByTestId('header-user-menu-btn'));
    fireEvent.click(screen.getByTestId('logout-btn'));

    // Xác nhận toàn bộ localStorage liên quan đến auth đã được dọn sạch 100%
    await waitFor(() => {
      expect(localStorage.getItem('token')).toBeNull();
      expect(localStorage.getItem('userRole')).toBeNull();
      expect(localStorage.getItem('user')).toBeNull();
      expect(localStorage.getItem('demoRole')).toBeNull();
      expect(localStorage.getItem('isDemoMode')).toBeNull();
      expect(localStorage.getItem('pf_remember_device')).toBeNull();
      expect(localStorage.getItem('refreshToken')).toBeNull();
    });

    // Xác nhận hiển thị đúng toast đăng xuất chủ động
    await waitFor(() => {
      expect(screen.getByText('Đã đăng xuất')).toBeInTheDocument();
      expect(screen.getByText('Bạn đã đăng xuất khỏi PanelForge.')).toBeInTheDocument();
      expect(screen.getByTestId('toast-icon-logout')).toBeInTheDocument();
    });
  });

  it('sự kiện auth:unauthorized hiển thị toast "Phiên đăng nhập đã hết hạn" và deduplicate khi nhiều lỗi đồng thời', async () => {
    localStorage.setItem('token', unsignedJwt('User'));
    localStorage.setItem('userRole', 'USER');
    localStorage.setItem(
      'user',
      JSON.stringify({
        id: 'u-123',
        fullName: 'Test User',
        email: 'user@panelforge.com',
      }),
    );

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    renderApp(client);
    client.setQueryData(['previous-user-data'], ['studio-of-expired-user']);

    // Giả lập 3 request đồng thời cùng nhận lỗi hết phiên và phát auth:unauthorized
    act(() => {
      window.dispatchEvent(new Event('auth:unauthorized'));
      window.dispatchEvent(new Event('auth:unauthorized'));
      window.dispatchEvent(new Event('auth:unauthorized'));
    });

    // Kiểm tra: Chỉ có duy nhất 1 toast xuất hiện, không bị nhân bản
    await waitFor(
      () => {
        const toasts = screen.getAllByText('Phiên đăng nhập đã hết hạn');
        expect(toasts).toHaveLength(1);
        expect(screen.getByText('Đăng nhập lại để tiếp tục.')).toBeInTheDocument();
        expect(screen.getByTestId('toast-icon-warning')).toBeInTheDocument();
      },
      { timeout: 10000 },
    );
    expect(client.getQueryData(['previous-user-data'])).toBeUndefined();
  }, 15000);

  it('khách chưa từng có phiên đăng nhập (chưa lưu user/token/cờ) TUYỆT ĐỐI KHÔNG hiện toast "Phiên đăng nhập đã hết hạn"', async () => {
    localStorage.clear();

    renderApp();

    // Giả lập backend trả 401 khi kiểm tra me/refresh và phát auth:unauthorized
    act(() => {
      window.dispatchEvent(new Event('auth:unauthorized'));
    });

    // Xác nhận tuyệt đối không có toast cảnh báo hết phiên
    expect(screen.queryByText('Phiên đăng nhập đã hết hạn')).not.toBeInTheDocument();
  });

  it('LỖI 1: bỏ bản cache activeWorkspace thuộc user trước và luôn gọi lại API lấy currentUserRole khi vào /workspaces/:id/...', async () => {
    window.history.pushState({}, '', '/workspaces');
    // Giả lập Artist (user-artist) đã để lại cache activeWorkspace với currentUserRole = Artist
    writeCachedWorkspace(
      {
        id: 'ws-shared',
        name: 'Studio Chung',
        ownerId: 'user-producer',
        ownerName: 'Producer A',
        ownerEmail: 'producer@panelforge.com',
        storageQuotaBytes: 1024,
        usedStorageBytes: 0,
        createdAt: '2026-11-14T00:00:00Z',
        isOwner: false,
        currentUserRole: 'ARTIST',
        memberCount: 4,
      },
      'user-artist',
    );
    localStorage.setItem('workspaceRole', 'ARTIST');

    // Nay Producer (user-producer) đăng nhập và F5 thẳng tại /workspaces/ws-shared/series
    localStorage.setItem('token', unsignedJwt('User'));
    localStorage.setItem('userRole', 'USER');
    localStorage.setItem(
      'user',
      JSON.stringify({
        id: 'user-producer',
        fullName: 'Producer A',
        email: 'producer@panelforge.com',
      }),
    );

    // readCachedWorkspace phát hiện lệch user -> xoá sạch cache của Artist
    expect(readCachedWorkspace()).toBeNull();
    expect(localStorage.getItem('activeWorkspace')).toBeNull();
    expect(localStorage.getItem('workspaceRole')).toBeNull();

    // Kể cả khi còn cache cũ chưa gắn user trong localStorage và Producer F5 vào /workspaces/ws-shared/series:
    localStorage.setItem(
      'activeWorkspace',
      JSON.stringify({
        id: 'ws-shared',
        name: 'Studio Chung',
        isOwner: false,
        currentUserRole: 'ARTIST',
      }),
    );
    localStorage.setItem('workspaceRole', 'ARTIST');
    window.history.pushState({}, '', '/workspaces/ws-shared/series');

    const producerWs: WorkspaceDto = {
      id: 'ws-shared',
      name: 'Studio Chung',
      ownerId: 'user-producer',
      ownerName: 'Producer A',
      ownerEmail: 'producer@panelforge.com',
      storageQuotaBytes: 1024,
      usedStorageBytes: 0,
      createdAt: '2026-11-14T00:00:00Z',
      isOwner: true,
      currentUserRole: 'PRODUCER',
      memberCount: 4,
    };
    const getWsByIdSpy = vi
      .spyOn(workspaceService, 'getWorkspaceById')
      .mockResolvedValue(producerWs);
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([producerWs]);
    vi.spyOn(workspaceService, 'getMembers').mockResolvedValue([]);
    vi.spyOn(seriesService, 'getSeriesList').mockResolvedValue([]);

    renderApp();

    await waitFor(() => {
      expect(getWsByIdSpy).toHaveBeenCalledWith('ws-shared');
      expect(localStorage.getItem('workspaceRole')).toBe('PRODUCER');
    });

    const syncedCache = JSON.parse(localStorage.getItem('activeWorkspace') || '{}');
    expect(syncedCache.currentUserRole).toBe('PRODUCER');
    expect(syncedCache.cachedForUserId).toBe('user-producer');
  });

  it('TASK-98.12 (N8): mất mạng lúc kiểm Studio thì giữ vai đang có, không coi là bị gỡ quyền', async () => {
    const user = { id: 'user-producer', fullName: 'Producer A', email: 'producer@panelforge.com' };
    writeCachedWorkspace(
      {
        id: 'ws-shared',
        name: 'Studio Chung',
        isOwner: true,
        currentUserRole: 'PRODUCER',
      } as never,
      user.id,
    );
    localStorage.setItem('workspaceRole', 'PRODUCER');
    localStorage.setItem('token', unsignedJwt('User'));
    localStorage.setItem('userRole', 'USER');
    localStorage.setItem('user', JSON.stringify(user));
    window.history.pushState({}, '', '/workspaces/ws-shared/series');
    const getWsById = vi
      .spyOn(workspaceService, 'getWorkspaceById')
      .mockRejectedValue(new Error('Không kết nối được máy chủ.'));
    const getMine = vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([]);
    vi.spyOn(workspaceService, 'getMembers').mockResolvedValue([]);
    vi.spyOn(seriesService, 'getSeriesList').mockResolvedValue([]);

    renderApp();

    await waitFor(() => expect(getWsById).toHaveBeenCalledWith('ws-shared'));
    await act(async () => {});
    expect(getMine).not.toHaveBeenCalled();
    expect(localStorage.getItem('workspaceRole')).toBe('PRODUCER');
  });

  it('giữ vai series khi /Auth/me về sau vai series trong phiên mới chưa có cache studio', async () => {
    window.history.pushState({}, '', '/workspaces/ws-a/series/s-1/script/editor');
    const user = { id: 'u-w', fullName: 'Writer Test', email: 'w@panelforge.com' };
    localStorage.setItem('token', unsignedJwt('User'));
    localStorage.setItem('userRole', 'USER');
    localStorage.setItem('user', JSON.stringify({ ...user, role: 'User' }));
    mockStudioUserSession(user);
    let answerMe: (value: never) => void = () => {};
    vi.mocked(authService.getMe).mockReturnValue(
      new Promise((resolve) => {
        answerMe = resolve;
      }),
    );
    const getSeries = vi
      .spyOn(seriesService, 'getSeriesById')
      .mockResolvedValue({ id: 's-1', title: 'Truyện', currentUserRole: 'Writer' } as never);
    let answerStudio: (value: never) => void = () => {};
    vi.spyOn(workspaceService, 'getWorkspaceById').mockReturnValue(
      new Promise((resolve) => {
        answerStudio = resolve;
      }),
    );
    renderApp();
    await waitFor(() => expect(getSeries).toHaveBeenCalled());
    await waitFor(() => expect(localStorage.getItem('workspaceRole')).toBe('WRITER'));

    await act(async () => answerMe({ ...user, role: 'User' } as never));
    await act(async () =>
      answerStudio({ id: 'ws-a', name: 'Studio', currentUserRole: 'Writer' } as never),
    );
    await waitFor(() => expect(readCachedWorkspace('u-w')?.id).toBe('ws-a'));
    // Chỉ vai Writer mới được chuyển từ link soạn cũ (không có chapterId) về tổng quan series.
    expect(await screen.findByTestId('series-header', {}, { timeout: 12000 })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/workspaces/ws-a/series/s-1/overview');
    expect(screen.queryByTestId('workspace-role-forbidden')).not.toBeInTheDocument();
  }, 25000);

  it('Producer vào được `/` (trang đọc truyện chung) và có nút vào Catalog trên header Studio', async () => {
    window.history.pushState({}, '', '/workspaces');
    localStorage.setItem('token', unsignedJwt('User'));
    localStorage.setItem('userRole', 'USER');
    localStorage.setItem(
      'user',
      JSON.stringify({
        id: 'u-prod',
        fullName: 'Producer Reader',
        email: 'prod@panelforge.com',
        role: 'User',
      }),
    );
    mockStudioUserSession({
      id: 'u-prod',
      fullName: 'Producer Reader',
      email: 'prod@panelforge.com',
    });
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([]);

    renderApp();

    const catalogLink = await screen.findByTestId('header-catalog-link', {}, { timeout: 5000 });
    expect(catalogLink).toHaveAttribute('href', '/catalog');

    fireEvent.click(catalogLink);

    await waitFor(
      () => {
        expect(screen.getByRole('navigation', { name: 'Điều hướng độc giả' })).toBeInTheDocument();
        expect(within(screen.getByRole('banner')).getByText('Về Studio')).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
  });

  const createDeferred = <T,>() => {
    let resolve!: (value: T) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };

  it('TASK-456.26 LỖI 1: mở thẳng link /artist/desk khi chưa có activeWorkspace, vai series về TRƯỚC /Auth/me vẫn không bị xoá vai', async () => {
    window.history.pushState({}, '', '/workspaces/ws-1/series/s-1/artist/desk');
    localStorage.setItem('token', unsignedJwt('User'));
    localStorage.setItem('userRole', 'USER');
    localStorage.setItem(
      'user',
      JSON.stringify({
        id: 'u-artist',
        fullName: 'Artist',
        email: 'artist@panelforge.com',
      }),
    );

    const deferredMe = createDeferred<any>();
    const deferredWs = createDeferred<WorkspaceDto>();
    vi.spyOn(authService, 'getMe').mockReturnValue(deferredMe.promise);
    vi.spyOn(authService, 'getLandingContext').mockResolvedValue({
      suggestedLanding: 'YourWorkspaces',
    } as never);
    vi.spyOn(workspaceService, 'getWorkspaceById').mockReturnValue(deferredWs.promise);
    vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({
      id: 's-1',
      workspaceId: 'ws-1',
      title: 'Series One',
      currentUserRole: 'Artist',
      createdAt: '2026-01-01T00:00:00Z',
    } as never);

    renderApp();

    // Đợi effect vai series áp vai ARTIST trước khi /Auth/me phản hồi
    await waitFor(() => {
      expect(localStorage.getItem('workspaceRole')).toBe('ARTIST');
    });

    await act(async () => {
      deferredMe.resolve({
        id: 'u-artist',
        fullName: 'Artist',
        email: 'artist@panelforge.com',
        role: 'User',
        avatarUrl: 'https://example.com/a.png',
      });
      await deferredMe.promise;
    });

    await act(async () => {
      deferredWs.resolve({
        id: 'ws-1',
        name: 'Studio',
        ownerId: 'u-owner',
        ownerName: 'Owner',
        ownerEmail: 'o@panelforge.com',
        storageQuotaBytes: 1024,
        usedStorageBytes: 0,
        createdAt: '2026-01-01T00:00:00Z',
        isOwner: false,
        currentUserRole: null,
        memberCount: 2,
      });
      await deferredWs.promise;
    });

    await waitFor(
      () => {
        expect(screen.getByTestId('artist-desk')).toBeInTheDocument();
      },
      { timeout: 10000 },
    );
    expect(screen.queryByTestId('workspace-role-forbidden')).not.toBeInTheDocument();
    expect(screen.queryByText(/Vai trò USER không mở được trang này/i)).not.toBeInTheDocument();
  }, 15000);

  it('TASK-456.26 LỖI 1: mở thẳng link /artist/desk khi chưa có activeWorkspace, /Auth/me về TRƯỚC vai series vẫn vào được bàn vẽ', async () => {
    window.history.pushState({}, '', '/workspaces/ws-1/series/s-1/artist/desk');
    localStorage.setItem('token', unsignedJwt('User'));
    localStorage.setItem('userRole', 'USER');
    localStorage.setItem(
      'user',
      JSON.stringify({
        id: 'u-artist',
        fullName: 'Artist',
        email: 'artist@panelforge.com',
      }),
    );

    const deferredMe = createDeferred<any>();
    const deferredWs = createDeferred<WorkspaceDto>();
    const deferredSeries = createDeferred<any>();
    vi.spyOn(authService, 'getMe').mockReturnValue(deferredMe.promise);
    vi.spyOn(authService, 'getLandingContext').mockResolvedValue({
      suggestedLanding: 'YourWorkspaces',
    } as never);
    vi.spyOn(workspaceService, 'getWorkspaceById').mockReturnValue(deferredWs.promise);
    vi.spyOn(seriesService, 'getSeriesById').mockReturnValue(deferredSeries.promise);

    renderApp();

    await act(async () => {
      deferredMe.resolve({
        id: 'u-artist',
        fullName: 'Artist',
        email: 'artist@panelforge.com',
        role: 'User',
        avatarUrl: 'https://example.com/a.png',
      });
      await deferredMe.promise;
    });
    await waitFor(() => expect(authService.getMe).toHaveBeenCalled());

    await act(async () => {
      deferredSeries.resolve({
        id: 's-1',
        workspaceId: 'ws-1',
        title: 'Series One',
        currentUserRole: 'Artist',
        createdAt: '2026-01-01T00:00:00Z',
      });
      await deferredSeries.promise;
    });

    await act(async () => {
      deferredWs.resolve({
        id: 'ws-1',
        name: 'Studio',
        ownerId: 'u-owner',
        ownerName: 'Owner',
        ownerEmail: 'o@panelforge.com',
        storageQuotaBytes: 1024,
        usedStorageBytes: 0,
        createdAt: '2026-01-01T00:00:00Z',
        isOwner: false,
        currentUserRole: null,
        memberCount: 2,
      });
      await deferredWs.promise;
    });

    await waitFor(
      () => {
        expect(screen.getByTestId('artist-desk')).toBeInTheDocument();
      },
      { timeout: 10000 },
    );
    expect(screen.queryByTestId('workspace-role-forbidden')).not.toBeInTheDocument();
    expect(screen.queryByText(/Vai trò USER không mở được trang này/i)).not.toBeInTheDocument();
  }, 15000);

  it('TASK-456.26 LỖI 1: cache activeWorkspace của NGƯỜI KHÁC vẫn bị xoá khi /Auth/me trả về user hiện tại', async () => {
    window.history.pushState({}, '', '/workspaces');
    localStorage.setItem('token', unsignedJwt('User'));
    localStorage.setItem('userRole', 'USER');
    localStorage.setItem(
      'user',
      JSON.stringify({
        id: 'u-other',
        fullName: 'Other',
        email: 'other@panelforge.com',
      }),
    );
    writeCachedWorkspace(
      {
        id: 'ws-1',
        name: 'Other Studio',
        ownerId: 'u-other',
        ownerName: 'Other',
        ownerEmail: 'other@panelforge.com',
        storageQuotaBytes: 1024,
        usedStorageBytes: 0,
        createdAt: '2026-01-01T00:00:00Z',
        isOwner: true,
        currentUserRole: 'PRODUCER',
        memberCount: 2,
      },
      'u-other',
    );
    localStorage.setItem('workspaceRole', 'PRODUCER');

    vi.spyOn(authService, 'getMe').mockResolvedValue({
      id: 'u-me',
      fullName: 'Current User',
      email: 'me@panelforge.com',
      role: 'User',
      avatarUrl: 'https://example.com/me.png',
    } as never);
    vi.spyOn(authService, 'getLandingContext').mockResolvedValue({
      suggestedLanding: 'YourWorkspaces',
    } as never);
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([]);

    renderApp();

    await waitFor(() => {
      expect(localStorage.getItem('activeWorkspace')).toBeNull();
      expect(localStorage.getItem('workspaceRole')).toBeNull();
    });
  });
});
