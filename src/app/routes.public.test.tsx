import React, { useEffect } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppRoutes, PrivateRoute, SignedOutByUserContext } from './routes';

// Khách chưa đăng nhập phải xem được catalog, Studio đang bán truyện và bảng giá gói (BR-24);
// Ví, thư viện, thông báo cần đăng nhập và quay lại đúng trang sau khi đăng nhập.

vi.mock('@/roles/guest/landing/homepage/HomePage', () => ({
  default: () => <div data-testid='screen'>home</div>,
}));
vi.mock('@/roles/reader/layout/ReaderLayout', () => ({
  ReaderLayout: () => <Outlet />,
}));
vi.mock('@/roles/reader/views/PublicCatalogView', () => ({
  PublicCatalogView: () => <div data-testid='screen'>catalog</div>,
}));
vi.mock('@/roles/reader/views/SeriesDetailView', () => ({
  SeriesDetailView: () => <div data-testid='screen'>series</div>,
}));
vi.mock('@/roles/reader/views/ReaderChapterView', () => ({
  ReaderChapterView: () => <div data-testid='screen'>chapter</div>,
}));
vi.mock('@/roles/reader/views/ReaderPricingView', () => ({
  ReaderPricingView: () => <div data-testid='screen'>pricing</div>,
}));
vi.mock('@/roles/reader/views/ReaderWalletView', () => ({
  ReaderWalletView: () => <div data-testid='screen'>wallet</div>,
}));
vi.mock('@/roles/reader/views/ReaderLibraryView', () => ({
  ReaderLibraryView: () => <div data-testid='screen'>library</div>,
}));
vi.mock('@/roles/reader/views/PublicPreviewView', () => ({
  PublicPreviewView: () => <div data-testid='screen'>preview</div>,
}));
vi.mock('@/roles/guest/views/AuthLayout', () => ({
  AuthLayout: () => <div data-testid='screen'>login</div>,
}));

let current = '';
const Where = () => {
  const location = useLocation();
  useEffect(() => {
    current = location.pathname + location.search;
  }, [location]);
  return null;
};

const guestProps = {
  isAuthenticated: false,
  isReader: null,
  onReaderJoinedStudio: vi.fn(),
  onStudioUnlocked: vi.fn(),
  defaultRedirectPath: '/catalog',
  handleSelectWorkspace: vi.fn(),
  currentUserInfo: null,
  firebaseUser: null,
  currentRole: 'USER' as const,
  currentWorkspaceRole: null,
  activeProjectRoles: [],
  activeWorkspace: null,
  activeProject: null,
  setActiveProject: vi.fn(),
  handleLogout: vi.fn(),
  showToast: vi.fn(),
  setIsTwoFactorModalOpen: vi.fn(),
  setIsChangePasswordModalOpen: vi.fn(),
  members: [],
  setMembers: vi.fn(),
  handleInviteMember: vi.fn(),
  assistants: [],
  provenanceLogs: [],
  handleAddEntity: vi.fn(),
};

const renderGuestAt = (url: string, props: Partial<typeof guestProps> = {}) => {
  current = '';
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[url]}>
        <AppRoutes {...guestProps} {...(props as object)} />
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe('Đường dẫn công khai cho khách', () => {
  it.each([
    ['/', 'home'],
    ['/catalog', 'catalog'],
    ['/catalog/pricing', 'pricing'],
    ['/catalog/series/se-1', 'series'],
    ['/catalog/read/ch-1?lang=vi', 'chapter'],
    ['/review/invite/tok-1', 'preview'],
  ])('%s mở được khi chưa đăng nhập', async (url, screenName) => {
    renderGuestAt(url);
    expect(await screen.findByTestId('screen')).toHaveTextContent(screenName);
    expect(current).toBe(url);
  });

  it('giữ liên kết tìm kiếm cũ khi tách trang chủ', async () => {
    renderGuestAt('/?tab=browse&q=abc');
    expect(await screen.findByTestId('screen')).toHaveTextContent('catalog');
    expect(current).toBe('/catalog?tab=browse&q=abc');
  });

  it.each(['/catalog/wallet', '/catalog/library', '/catalog/notifications', '/workspaces'])(
    '%s cần đăng nhập và giữ trang để quay lại',
    async (url) => {
      renderGuestAt(url);
      await waitFor(() => expect(current).toBe(`/login?redirect=${encodeURIComponent(url)}`));
    },
  );

  it.each(['/khong-co', '/catalog/khong-co', '/workspaces/ws-1/khong-co'])(
    '%s không có trong hệ thống thì báo rõ, giữ nguyên địa chỉ',
    async (url) => {
      renderGuestAt(url);
      expect(
        await screen.findByRole('heading', { name: /Không tìm thấy trang|Page not found/ }),
      ).toBeInTheDocument();
      expect(current).toBe(url);
    },
  );

  it('đã đăng nhập mà mở /login?redirect=… thì đi tiếp tới trang đó, bỏ qua đích ra ngoài', async () => {
    renderGuestAt('/login?redirect=%2Fcatalog%2Fseries%2Fse-1', { isAuthenticated: true });
    await waitFor(() => expect(current).toBe('/catalog/series/se-1'));

    renderGuestAt('/login?redirect=%2F%2Fevil.example', { isAuthenticated: true });
    await waitFor(() => expect(current).toBe('/catalog'));
  });
});

describe('PrivateRoute sau khi bấm Đăng xuất', () => {
  const renderPrivate = (signedOutByUser: boolean) =>
    render(
      <SignedOutByUserContext.Provider value={signedOutByUser}>
        <MemoryRouter initialEntries={['/catalog/profile']}>
          <Routes>
            <Route
              path='/catalog/profile'
              element={
                <PrivateRoute isAuthenticated={false}>
                  <p>profile</p>
                </PrivateRoute>
              }
            />
            <Route path='*' element={null} />
          </Routes>
          <Where />
        </MemoryRouter>
      </SignedOutByUserContext.Provider>,
    );

  it('về trang chủ, không mở hộp đăng nhập của trang cũ', async () => {
    renderPrivate(true);
    await waitFor(() => expect(current).toBe('/'));
  });

  it('khách chưa từng đăng nhập vẫn được mời đăng nhập', async () => {
    renderPrivate(false);
    await waitFor(() => expect(current).toBe('/login?redirect=%2Fcatalog%2Fprofile'));
  });
});
