import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppShell, CurrentUser } from './AppShell';
import { I18nProvider } from '@/lib/i18n';
import { notificationService } from '@/services/notification.service';
import { notificationHubService } from '@/services/notificationHub.service';
import { seriesService } from '@/services/series.service';

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesList: vi.fn().mockResolvedValue([]),
    getSeriesById: vi.fn().mockResolvedValue({ id: 'ser-1', title: 'Series 1' }),
  },
}));

vi.mock('@/shared/features/collaboration/NotificationBell', () => ({
  NotificationBell: () => <div data-testid='notification-bell' />,
}));

describe('AppShell Component', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const renderInRouter = (
    user: CurrentUser,
    route = '/workspaces/ws-1/series/ser-1/dashboard',
    props: Partial<React.ComponentProps<typeof AppShell>> = {},
  ) => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
        },
      },
    });

    return render(
      <QueryClientProvider client={queryClient}>
        <I18nProvider>
          <MemoryRouter initialEntries={[route]}>
            <Routes>
              <Route
                path='/workspaces/:workspaceId/series/:seriesId/*'
                element={
                  <AppShell currentUser={user} {...props}>
                    <div data-testid='outlet-content'>Content</div>
                  </AppShell>
                }
              />
              <Route
                path='/*'
                element={
                  <AppShell currentUser={user} {...props}>
                    <div data-testid='outlet-content'>Content</div>
                  </AppShell>
                }
              />
            </Routes>
          </MemoryRouter>
        </I18nProvider>
      </QueryClientProvider>,
    );
  };

  it('hiển thị mục "Bàn vẽ Khung tranh" cho vai trò ARTIST trong ngữ cảnh Series', () => {
    const artistUser: CurrentUser = {
      name: 'Nguyễn Văn Họa Sĩ',
      role: 'USER',
      workspaceRole: 'ARTIST' as any,
      activeRoles: ['ARTIST'],
      avatarInitials: 'AH',
    };

    renderInRouter(artistUser, '/workspaces/ws-1/series/ser-1/my-work');

    const sidebar = screen.getByTestId('app-shell-sidebar');
    expect(screen.getByText('Bàn vẽ truyện')).toBeInTheDocument();
    expect(screen.getByText('Công việc của tôi')).toBeInTheDocument();
    const scriptLink = within(sidebar).getByRole('link', { name: /Kịch bản/i });
    expect(scriptLink).toHaveAttribute('title', expect.stringMatching(/chỉ đọc/i));
    expect(within(scriptLink).getByTestId('sidebar-item-readonly-icon')).toBeInTheDocument();
    expect(screen.getByText('Series Bible')).toBeInTheDocument();
    // Artist không được thấy điều hướng cấp series của Letterer
    expect(screen.queryByText('← Việc của tôi')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('TÀI NGUYÊN SERIES')).not.toBeInTheDocument();
  });

  it('hiển thị mục "Sản xuất chương" cho vai trò LETTERER trong ngữ cảnh Series', () => {
    const lettererUser: CurrentUser = {
      name: 'Lê Văn Chữ',
      role: 'USER',
      workspaceRole: 'LETTERER' as any,
      activeRoles: ['LETTERER'],
      avatarInitials: 'LC',
    };

    renderInRouter(lettererUser, '/workspaces/ws-1/series/ser-1/my-work');

    const sidebar = screen.getByTestId('app-shell-sidebar');
    expect(screen.getByText('Sản xuất chương')).toBeInTheDocument();
    expect(screen.getByText('← Việc của tôi')).toBeInTheDocument();
    expect(within(sidebar).queryByText('TỔNG QUAN')).not.toBeInTheDocument();
    expect(screen.getByText('Series Bible')).toBeInTheDocument();
    // Letterer không thấy màn Artist hoặc màn cũ
    expect(screen.queryByText('Chèn chữ & Bóng thoại')).not.toBeInTheDocument();
    expect(screen.queryByText('Bàn vẽ Khung tranh')).not.toBeInTheDocument();
  });

  it('vai trò WRITER dùng đúng 4 workspace, không lặp hồ sơ nhân vật', () => {
    const writerUser: CurrentUser = {
      name: 'Trần Văn Kịch Bản',
      role: 'USER',
      workspaceRole: 'WRITER' as any,
      activeRoles: ['WRITER'],
      avatarInitials: 'TK',
    };

    renderInRouter(writerUser, '/workspaces/ws-1/series/ser-1/my-work');

    expect(screen.getByText('Không gian sáng tác')).toBeInTheDocument();
    expect(screen.getByText('Kịch bản Chương')).toBeInTheDocument();
    expect(screen.getByText('Series Bible')).toBeInTheDocument();
    expect(screen.getByText('Góp ý & Yêu cầu chỉnh sửa')).toBeInTheDocument();
    expect(screen.queryByText('Hồ sơ Nhân vật & Lore')).not.toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Góp ý & Yêu cầu chỉnh sửa' }).getAttribute('href'),
    ).toContain('/workspaces/ws-1/series/ser-1/my-work?view=feedback');
    expect(screen.queryByText('Bàn vẽ Khung tranh')).not.toBeInTheDocument();
    expect(screen.queryByText('Chèn chữ & Bóng thoại')).not.toBeInTheDocument();
  });

  it('hiển thị sidebar cho vai trò EDITOR trong ngữ cảnh Series theo chuẩn E07-E12', () => {
    const editorUser: CurrentUser = {
      name: 'Vũ Biên Tập',
      role: 'USER',
      workspaceRole: 'EDITOR' as any,
      activeRoles: ['EDITOR'],
      avatarInitials: 'VB',
    };

    renderInRouter(editorUser, '/workspaces/ws-1/series/ser-1/production');

    const sidebar = screen.getByTestId('app-shell-sidebar');
    expect(within(sidebar).getByText('SẢN XUẤT')).toBeInTheDocument();
    expect(within(sidebar).getByText('Sản xuất chương')).toBeInTheDocument();
    expect(within(sidebar).getByText('TÀI NGUYÊN SERIES')).toBeInTheDocument();
    expect(within(sidebar).getByText('Series Bible')).toBeInTheDocument();

    // Select đổi series
    expect(within(sidebar).getByRole('combobox', { name: 'Đổi series' })).toBeInTheDocument();

    // Nút quay lại tổng quan studio
    expect(within(sidebar).getByText('Tổng quan studio')).toBeInTheDocument();

    // Các mục cũ đã bỏ khỏi sidebar Editor
    expect(within(sidebar).queryByText('Bàn duyệt')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Đọc bộ truyện')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('SẢN XUẤT CHƯƠNG')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('QUẢN LÝ SERIES')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Kiểm tra & Hiệu đính')).not.toBeInTheDocument();
    // E04: TÀI NGUYÊN SERIES có Tổng quan series · Series Bible · Nhân sự
    expect(within(sidebar).getByText('Tổng quan series')).toBeInTheDocument();
    expect(within(sidebar).getByText('Nhân sự')).toBeInTheDocument();
    expect(within(sidebar).queryByText('Việc đang làm')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Việc của tôi')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText(/Kịch bản/i)).not.toBeInTheDocument();

    expect(screen.queryByText('Bàn vẽ Khung tranh')).not.toBeInTheDocument();
    expect(screen.queryByText('Chèn chữ & Bóng thoại')).not.toBeInTheDocument();
    expect(screen.queryByText('Cổng Duyệt Xuất Bản')).not.toBeInTheDocument();
  });

  it('breadcrumb Editor không ghép id chương dạng UUID thành Ch.<uuid>', () => {
    const editorUser: CurrentUser = {
      name: 'Vũ Biên Tập',
      role: 'USER',
      workspaceRole: 'EDITOR' as any,
      activeRoles: ['EDITOR'],
      avatarInitials: 'VB',
    };

    renderInRouter(
      editorUser,
      '/workspaces/ws-1/series/ser-1/production?chapter=7b640827-e4ee-48c0-8280-5a3d76b1fca8&tab=review',
    );

    const crumb = screen.getByTestId('header-chapter-breadcrumb');
    // Không được chứa UUID
    expect(crumb).not.toHaveTextContent('7b640827-e4ee-48c0-8280-5a3d76b1fca8');
    // Phải hiển thị tên tab Duyệt trang
    expect(crumb).toHaveTextContent('Duyệt trang');
  });

  it('đổi series qua select loại bỏ chapter, page, lang, sub của series cũ', async () => {
    vi.spyOn(seriesService, 'getSeriesList').mockResolvedValue([
      { id: 'ser-1', title: 'Series 1' } as any,
      { id: 'ser-2', title: 'Series 2' } as any,
    ]);

    const editorUser: CurrentUser = {
      name: 'Vũ Biên Tập',
      role: 'USER',
      workspaceRole: 'EDITOR' as any,
      activeRoles: ['EDITOR'],
      avatarInitials: 'VB',
    };

    const mockNavigate = vi.fn();
    render(
      <AppShell
        currentUser={editorUser}
        activeWorkspace={{ id: 'ws-1', name: 'Studio Test' }}
        activeSeries={{ title: 'Series 1', subtitle: '' }}
        onNavigate={mockNavigate}
      />,
      {
        wrapper: ({ children }) => (
          <QueryClientProvider
            client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
          >
            <MemoryRouter
              initialEntries={[
                '/workspaces/ws-1/series/ser-1/production?chapter=ch-1&page=3&lang=vi&sub=script&tab=review',
              ]}
            >
              <Routes>
                <Route
                  path='/workspaces/:workspaceId/series/:seriesId/production'
                  element={children}
                />
              </Routes>
            </MemoryRouter>
          </QueryClientProvider>
        ),
      },
    );

    const select = await screen.findByRole('combobox', { name: 'Đổi series' });
    fireEvent.change(select, { target: { value: 'ser-2' } });

    expect(mockNavigate).toHaveBeenCalled();
    const navigatedUrl = mockNavigate.mock.calls[0][0];
    expect(navigatedUrl).toContain('/workspaces/ws-1/series/ser-2/production');
    expect(navigatedUrl).not.toContain('chapter=');
    expect(navigatedUrl).not.toContain('page=');
    expect(navigatedUrl).not.toContain('lang=');
    expect(navigatedUrl).not.toContain('sub=');
    expect(navigatedUrl).toContain('tab=review');
  });

  it('vai trò PRODUCER trong Series thấy chính xác các menu quản lý và sản xuất theo Stitch', () => {
    const producerUser: CurrentUser = {
      name: 'Phạm Nhà Sản Xuất',
      role: 'USER',
      workspaceRole: 'PRODUCER' as any,
      activeRoles: ['PRODUCER'],
      avatarInitials: 'PN',
    };

    renderInRouter(producerUser, '/workspaces/ws-1/series/ser-1/chapters?chapterId=chap-1');

    const sidebar = screen.getByTestId('app-shell-sidebar');
    expect(within(sidebar).getByText('Tổng quan series')).toBeInTheDocument();
    expect(within(sidebar).getByText('Series Bible')).toBeInTheDocument();
    expect(within(sidebar).getByText('Doanh thu')).toBeInTheDocument();
    expect(within(sidebar).getByText('Sản xuất chương')).toBeInTheDocument();
    // Removed fragmented / old items:
    expect(within(sidebar).queryByText('Tổng quan chương')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Tiền sản xuất')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Kiểm duyệt & Bàn giao')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Series Bible / Thư viện')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Doanh thu & Lượt đọc')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Tiến độ & Giao việc')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Kịch bản & Cổng duyệt')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Đọc duyệt tranh')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Đóng gói & Xuất bản')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Đội ngũ')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Quy trình sản xuất')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Bàn vẽ & Khung trang')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Chèn chữ & Bóng thoại')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Cổng Duyệt Xuất Bản')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Series Dashboard')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Quản lý chương')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('AI Multi-Agent')).not.toBeInTheDocument();
  });

  it('không còn hiển thị mục AI Multi-Agent trong thanh điều hướng sau khi loại bỏ phần demo', () => {
    const producerUser: CurrentUser = {
      name: 'Phạm Nhà Sản Xuất',
      role: 'USER',
      workspaceRole: 'PRODUCER' as any,
      activeRoles: ['PRODUCER'],
      avatarInitials: 'PN',
    };

    renderInRouter(producerUser, '/workspaces/ws-1/series/ser-1/dashboard');
    expect(screen.queryByText('AI Multi-Agent')).not.toBeInTheDocument();
  });

  it('Publisher (vai trò hệ thống, không có vai trò Workspace) thấy menu Publisher, không thấy menu Studio', () => {
    const publisherUser: CurrentUser = {
      name: 'Nhà Xuất Bản',
      role: 'PUBLISHER' as any,
      activeRoles: ['PUBLISHER'] as any,
      avatarInitials: 'NX',
    };

    renderInRouter(publisherUser, '/publisher/desk');

    expect(screen.getByText('Quản lý Xuất bản')).toBeInTheDocument();
    expect(screen.queryByText('Studio Workspaces')).not.toBeInTheDocument();
    expect(screen.queryByText('Tiến độ & Giao việc')).not.toBeInTheDocument();
  });

  it('hiển thị menu Admin cho vai trò ADMINISTRATOR', () => {
    const adminUser: CurrentUser = {
      name: 'Quản Trị Viên',
      role: 'ADMINISTRATOR',
      avatarInitials: 'AD',
    };

    renderInRouter(adminUser, '/admin?tab=users');

    // Header Admin Portal giống Publisher Portal
    expect(screen.getByTestId('admin-portal-header')).toHaveTextContent('Cổng Quản Trị');
    // Đủ các mục quản trị, mục đang mở được đánh dấu
    for (const label of [
      'Tổng quan',
      'Người dùng & quyền',
      'Cấu hình AI',
      'Tài nguyên & hạn mức',
      'Chính sách phiên',
      'Nhật ký hệ thống',
      'Thống kê độc giả',
    ]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
    expect(screen.queryByText('Studio Workspaces')).not.toBeInTheDocument();
  });

  it('hỗ trợ mở và đóng sidebar drawer trên màn hình nhỏ (< md) bằng nút hamburger', () => {
    const producerUser: CurrentUser = {
      name: 'Phạm Nhà Sản Xuất',
      role: 'USER',
      workspaceRole: 'PRODUCER' as any,
      activeRoles: ['PRODUCER'],
      avatarInitials: 'PN',
    };

    renderInRouter(producerUser, '/workspaces/ws-1/series/ser-1/dashboard');

    const hamburgerBtn = screen.getByRole('button', { name: /mở menu điều hướng/i });
    expect(hamburgerBtn).toBeInTheDocument();
    expect(hamburgerBtn).toHaveAttribute('aria-expanded', 'false');

    // Mở drawer
    fireEvent.click(hamburgerBtn);
    expect(hamburgerBtn).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('dialog', { name: /menu điều hướng/i })).toBeInTheDocument();

    // Đóng drawer bằng nút Đóng menu
    const closeBtn = screen.getByRole('button', { name: /đóng menu điều hướng/i });
    fireEvent.click(closeBtn);
    expect(hamburgerBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog', { name: /menu điều hướng/i })).not.toBeInTheDocument();
  });

  it('kích hoạt onOpenCommandPalette khi nhấn tổ hợp phím ⌘K / Ctrl+K', () => {
    const producerUser: CurrentUser = {
      name: 'Phạm Nhà Sản Xuất',
      role: 'USER',
      workspaceRole: 'PRODUCER' as any,
      activeRoles: ['PRODUCER'],
      avatarInitials: 'PN',
    };
    const onOpenCommandPalette = vi.fn();

    renderInRouter(producerUser, '/workspaces/ws-1/series/ser-1/dashboard', {
      onOpenCommandPalette,
    });

    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    expect(onOpenCommandPalette).toHaveBeenCalledTimes(1);
  });

  it('hiển thị breadcrumb Chapter khi URL có tham số chapterId trong ngữ cảnh Series', () => {
    const artistUser: CurrentUser = {
      name: 'Nguyễn Văn Họa Sĩ',
      role: 'USER',
      workspaceRole: 'ARTIST' as any,
      activeRoles: ['ARTIST'],
      avatarInitials: 'AH',
    };

    renderInRouter(artistUser, '/workspaces/ws-1/series/ser-1/artist?chapterId=01');

    const chapterBreadcrumb = screen.getByTestId('header-chapter-breadcrumb');
    expect(chapterBreadcrumb).toBeInTheDocument();
    expect(chapterBreadcrumb).toHaveTextContent('Chapter 01');
  });

  it('sidebar mở rộng mặc định trên màn hình letterer thay vì tự động co lại thành rail', () => {
    localStorage.clear();
    const lettererUser: CurrentUser = {
      name: 'Lê Văn Chữ',
      role: 'USER',
      workspaceRole: 'LETTERER' as any,
      activeRoles: ['LETTERER'],
      avatarInitials: 'LC',
    };

    renderInRouter(lettererUser, '/workspaces/ws-1/series/ser-1/letterer');

    const sidebar = screen.getByTestId('app-shell-sidebar');
    expect(sidebar).toBeInTheDocument();
    expect(sidebar).toHaveStyle({ width: '256px' });
  });

  it('cho phép người dùng bấm nút tự thu gọn và mở rộng sidebar, trạng thái được lưu localStorage', () => {
    localStorage.clear();
    const producerUser: CurrentUser = {
      name: 'Phạm Nhà Sản Xuất',
      role: 'USER',
      workspaceRole: 'PRODUCER' as any,
      activeRoles: ['PRODUCER'],
      avatarInitials: 'PN',
    };

    renderInRouter(producerUser, '/workspaces/ws-1/series/ser-1/dashboard');

    const sidebar = screen.getByTestId('app-shell-sidebar');
    expect(sidebar).toHaveStyle({ width: '256px' });

    const toggleBtn = screen.getByTestId('sidebar-rail-toggle-btn');
    expect(toggleBtn).toBeInTheDocument();
    expect(toggleBtn).toHaveAttribute('aria-label', 'Thu gọn thanh điều hướng');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    expect(toggleBtn).toHaveAttribute('aria-controls', 'app-shell-sidebar');
    // Nút nằm bên trong side rail (Lucian UX/UI Prompt #040)
    expect(sidebar).toContainElement(toggleBtn);

    // Bấm thu gọn
    fireEvent.click(toggleBtn);
    expect(sidebar).toHaveStyle({ width: '64px' });
    expect(localStorage.getItem('pf.sidebar.collapsed')).toBe('true');
    const collapsedToggleBtn = screen.getByTestId('sidebar-rail-toggle-btn');
    expect(collapsedToggleBtn).toHaveAttribute('aria-label', 'Mở rộng thanh điều hướng');
    expect(collapsedToggleBtn).toHaveAttribute('aria-expanded', 'false');

    // Hover không tự mở rộng
    fireEvent.mouseEnter(sidebar);
    expect(sidebar).toHaveStyle({ width: '64px' });

    // Bấm mở rộng lại
    fireEvent.click(collapsedToggleBtn);
    expect(sidebar).toHaveStyle({ width: '256px' });
    expect(localStorage.getItem('pf.sidebar.collapsed')).toBe('false');
  });

  it('mục điều hướng đang chọn áp dụng theme Lucianlab (#040) với highlight nổi bật và aria-current="page"', () => {
    const producerUser: CurrentUser = {
      name: 'Phạm Nhà Sản Xuất',
      role: 'USER',
      workspaceRole: 'PRODUCER' as any,
      activeRoles: ['PRODUCER'],
      avatarInitials: 'PN',
    };

    renderInRouter(producerUser, '/workspaces/ws-1/series/ser-1/workspace?chapterId=chap-1');

    const activeLink = screen.getByRole('link', { name: /^Sản xuất chương$/i });
    expect(activeLink).toBeInTheDocument();
    expect(activeLink).toHaveAttribute('aria-current', 'page');

    // Mục đang chọn: highlight nền + aria-current, không còn chấm cam active-dot dễ gây hiểu nhầm
    expect(activeLink).toHaveClass('pf-sb-item');
    expect(activeLink).toHaveClass('rounded-xl');
    expect(activeLink.querySelector('.active-dot')).not.toBeInTheDocument();
  });

  it('highlights Quy trình sản xuất on the production page even though its link carries ?chapterId', () => {
    const producerUser: CurrentUser = {
      name: 'Phạm Nhà Sản Xuất',
      role: 'USER',
      workspaceRole: 'PRODUCER' as any,
      activeRoles: ['PRODUCER'],
      avatarInitials: 'PN',
    };

    renderInRouter(producerUser, '/workspaces/ws-1/series/ser-1/workspace?chapterId=ch-1');

    const current = screen
      .getAllByRole('link')
      .filter((l) => l.getAttribute('aria-current') === 'page');
    expect(current).toHaveLength(1);
    expect(current[0].getAttribute('href')).toContain('/series/ser-1/production');
  });

  it('sidebar áp dụng màu nền Dark Ink #1C1917 và viền phải #292524 chuẩn theme Lucianlab (#040)', () => {
    const producerUser: CurrentUser = {
      name: 'Phạm Nhà Sản Xuất',
      role: 'USER',
      workspaceRole: 'PRODUCER' as any,
      activeRoles: ['PRODUCER'],
      avatarInitials: 'PN',
    };

    localStorage.clear();
    renderInRouter(producerUser, '/workspaces/ws-1/series/ser-1/dashboard');

    // Mặc định "Mực đậm" cho người chưa chọn
    const sidebar = screen.getByTestId('app-shell-sidebar');
    expect(sidebar).toHaveClass('pf-sidebar');
    expect(sidebar).toHaveAttribute('data-sb-theme', 'ink');

    // Đổi preset nằm trong menu cài đặt của card user (Popover API), không còn nút bảng màu lẻ
    expect(screen.queryByTestId('sidebar-theme-btn')).not.toBeInTheDocument();
    const userMenuBtn = within(sidebar).getByTestId('sidebar-user-menu-btn');
    expect(userMenuBtn).toHaveAttribute('title', 'Hồ sơ & cài đặt');
    fireEvent.click(userMenuBtn);
    const ocean = screen.getByTestId('sidebar-theme-ocean');
    expect(screen.getByTestId('sidebar-theme-ink')).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(ocean);
    expect(sidebar).toHaveAttribute('data-sb-theme', 'ocean');
    expect(localStorage.getItem('pf.sidebar.theme')).toBe('ocean');
  });

  it('thẻ BỘ TRUYỆN ĐANG MỞ hiển thị trạng thái thật của series hoặc vai trò thay vì chữ Active cứng', () => {
    const artistUser: CurrentUser = {
      name: 'Minh Họa',
      role: 'USER',
      workspaceRole: 'ARTIST' as any,
      activeRoles: ['ARTIST'],
      avatarInitials: 'MH',
    };

    const { rerender } = renderInRouter(artistUser, '/workspaces/ws-1/series/ser-1/my-work', {
      activeSeries: {
        id: 'ser-1',
        title: 'Đốm Lửa Trường An',
        subtitle: '',
        isCompleted: false,
        chaptersCount: 3,
      } as any,
    });

    const sidebar = screen.getByTestId('app-shell-sidebar');
    expect(within(sidebar).queryByText('Active')).not.toBeInTheDocument();
    expect(within(sidebar).getByTestId('sidebar-series-status-badge')).toHaveTextContent(
      'Đang sản xuất',
    );

    rerender(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <I18nProvider>
          <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/my-work']}>
            <Routes>
              <Route
                path='/workspaces/:workspaceId/series/:seriesId/*'
                element={
                  <AppShell
                    currentUser={artistUser}
                    activeSeries={
                      {
                        id: 'ser-1',
                        title: 'Đốm Lửa Trường An',
                        subtitle: '',
                        isCompleted: true,
                        chaptersCount: 12,
                      } as any
                    }
                  >
                    <div />
                  </AppShell>
                }
              />
            </Routes>
          </MemoryRouter>
        </I18nProvider>
      </QueryClientProvider>,
    );
    expect(
      within(screen.getByTestId('app-shell-sidebar')).getByTestId('sidebar-series-status-badge'),
    ).toHaveTextContent('Hoàn thành');
  });

  it('không còn hiển thị chữ AI: Sẵn sàng và nút Export trên navbar header', () => {
    const producerUser: CurrentUser = {
      name: 'Phạm Nhà Sản Xuất',
      role: 'USER',
      workspaceRole: 'PRODUCER' as any,
      activeRoles: ['PRODUCER'],
      avatarInitials: 'PN',
    };

    renderInRouter(producerUser, '/workspaces/ws-1/series/ser-1/dashboard');

    // Chữ AI: Sẵn sàng và nút Export không tồn tại trong Navbar
    expect(screen.queryByText(/AI: Sẵn sàng/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Export$/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/^Export$/i)).not.toBeInTheDocument();
  });

  it('chuyển đổi ngôn ngữ VI sang EN qua LanguageSwitcher cập nhật tức thì toàn bộ menu và header', () => {
    localStorage.clear();
    const artistUser: CurrentUser = {
      name: 'Nguyễn Văn Họa Sĩ',
      role: 'USER',
      workspaceRole: 'ARTIST' as any,
      activeRoles: ['ARTIST'],
      avatarInitials: 'AH',
    };

    renderInRouter(artistUser, '/workspaces/ws-1/series/ser-1/my-work');

    // Mặc định là Tiếng Việt
    expect(screen.getByText('Công việc của tôi')).toBeInTheDocument();
    expect(screen.getByText('Bàn vẽ truyện')).toBeInTheDocument();

    // Chuyển sang Tiếng Anh
    const enBtn = screen.getByTestId('lang-btn-en');
    fireEvent.click(enBtn);

    // Kiểm tra các nhãn điều hướng đổi sang English
    expect(screen.getByText('My Work')).toBeInTheDocument();
    expect(screen.getByText('Drawing Workspace')).toBeInTheDocument();

    // Chuyển lại về Tiếng Việt
    const viBtn = screen.getByTestId('lang-btn-vi');
    fireEvent.click(viBtn);

    expect(screen.getByText('Công việc của tôi')).toBeInTheDocument();
    expect(screen.getByText('Bàn vẽ truyện')).toBeInTheDocument();
  });

  it('hiển thị thẻ img với avatarUrl khi có ảnh đại diện của user', () => {
    const userWithAvatar: CurrentUser = {
      name: 'Alex Producer',
      role: 'USER',
      workspaceRole: 'PRODUCER' as any,
      activeRoles: ['PRODUCER'],
      avatarInitials: 'AP',
      avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100',
    };

    renderInRouter(userWithAvatar, '/workspaces/ws-1/dashboard');

    const headerUserBtn = screen.getByTestId('header-user-menu-btn');
    const avatarImg = within(headerUserBtn).getByRole('img', { name: 'Alex Producer' });
    expect(avatarImg).toBeInTheDocument();
    expect(avatarImg).toHaveAttribute('src', userWithAvatar.avatarUrl);
    expect(within(headerUserBtn).queryByText('AP')).not.toBeInTheDocument();
  });

  it('fallback về avatarInitials khi avatarUrl bị lỗi tải', () => {
    const userWithFailingAvatar: CurrentUser = {
      name: 'Alex Producer',
      role: 'USER',
      workspaceRole: 'PRODUCER' as any,
      activeRoles: ['PRODUCER'],
      avatarInitials: 'AP',
      avatarUrl: 'https://invalid-avatar-url.jpg',
    };

    renderInRouter(userWithFailingAvatar, '/workspaces/ws-1/dashboard');

    const headerUserBtn = screen.getByTestId('header-user-menu-btn');
    const avatarImg = within(headerUserBtn).getByRole('img', { name: 'Alex Producer' });
    expect(avatarImg).toBeInTheDocument();

    // Giả lập lỗi tải ảnh (onError)
    fireEvent.error(avatarImg);

    // Sau khi ảnh lỗi, component fallback hiển thị initials
    expect(within(headerUserBtn).getByText('AP')).toBeInTheDocument();
    expect(
      within(headerUserBtn).queryByRole('img', { name: 'Alex Producer' }),
    ).not.toBeInTheDocument();
  });

  describe('Studio Hub header & sub-navigation tab bar (TASK-369 / BR-07)', () => {
    const renderStudioRoute = (user: CurrentUser, route = '/workspaces/ws-1/series') =>
      render(
        <QueryClientProvider
          client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
        >
          <I18nProvider>
            <MemoryRouter initialEntries={[route]}>
              <Routes>
                <Route
                  path='/workspaces/:workspaceId/series'
                  element={
                    <AppShell
                      currentUser={user}
                      activeWorkspace={{ id: 'ws-1', name: 'PanelForge Studio' }}
                    >
                      <div data-testid='outlet-content'>Studio Content</div>
                    </AppShell>
                  }
                />
              </Routes>
            </MemoryRouter>
          </I18nProvider>
        </QueryClientProvider>,
      );

    it('đặt thanh tab Studio tách dưới <header> không thanh cuộn cho Producer và chuyển tab đúng', () => {
      const producerUser: CurrentUser = {
        name: 'Alex Producer',
        role: 'USER',
        workspaceRole: 'PRODUCER' as any,
        activeRoles: ['PRODUCER'],
        avatarInitials: 'AP',
      };

      renderStudioRoute(producerUser, '/workspaces/ws-1/series');

      const header = screen.getByRole('banner');
      const tabsNav = screen.getByTestId('studio-hub-tabs');

      // Thanh tab nằm ngoài <header>, không còn overflow-x-auto và nút Tạo Series không nằm trên header
      expect(header).not.toContainElement(tabsNav);
      expect(within(header).queryByTestId('studio-hub-create-series')).not.toBeInTheDocument();
      expect(tabsNav.className).not.toContain('overflow-x-auto');

      // Producer thấy đủ 5 tab Studio
      expect(within(tabsNav).getByRole('button', { name: 'Danh sách Series' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      expect(within(tabsNav).getByRole('button', { name: 'Nhân sự Studio' })).toBeInTheDocument();
      expect(
        within(tabsNav).getByRole('button', { name: 'Lịch phát hành tổng' }),
      ).toBeInTheDocument();
      expect(
        within(tabsNav).getByRole('button', { name: 'Nhật ký hoạt động' }),
      ).toBeInTheDocument();
      expect(within(tabsNav).getByRole('button', { name: 'Automation' })).toBeInTheDocument();

      // Chuyển tab sang Nhân sự Studio cập nhật aria-current
      fireEvent.click(within(tabsNav).getByRole('button', { name: 'Nhân sự Studio' }));
      expect(within(tabsNav).getByRole('button', { name: 'Nhân sự Studio' })).toHaveAttribute(
        'aria-current',
        'page',
      );
    });

    it('Editor chỉ thấy 2 tab (Danh sách Series, Automation) và Artist không thấy thanh tab Studio (BR-07)', () => {
      const editorUser: CurrentUser = {
        name: 'Elena Editor',
        role: 'USER',
        workspaceRole: 'EDITOR' as any,
        activeRoles: ['EDITOR'],
        avatarInitials: 'EE',
      };

      const { unmount } = renderStudioRoute(editorUser);
      const tabsNav = screen.getByTestId('studio-hub-tabs');
      expect(within(tabsNav).getByRole('button', { name: 'Danh sách Series' })).toBeInTheDocument();
      expect(within(tabsNav).getByRole('button', { name: 'Automation' })).toBeInTheDocument();
      expect(
        within(tabsNav).queryByRole('button', { name: 'Nhân sự Studio' }),
      ).not.toBeInTheDocument();

      unmount();

      const artistUser: CurrentUser = {
        name: 'Aoi Artist',
        role: 'USER',
        workspaceRole: 'ARTIST' as any,
        activeRoles: ['ARTIST'],
        avatarInitials: 'AA',
      };
      renderStudioRoute(artistUser);
      expect(screen.queryByTestId('studio-hub-tabs')).not.toBeInTheDocument();
    });

    it('gom các tab vượt quá độ rộng vào menu Thêm (Popover API) và chọn tab từ menu', () => {
      const origClientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
      const origOffsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');

      Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
        configurable: true,
        get() {
          return this.getAttribute?.('data-testid') === 'studio-hub-tabs' ? 420 : 0;
        },
      });
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
        configurable: true,
        get() {
          return this.tagName === 'BUTTON' ? 150 : 0;
        },
      });

      try {
        const producerUser: CurrentUser = {
          name: 'Alex Producer',
          role: 'USER',
          workspaceRole: 'PRODUCER' as any,
          activeRoles: ['PRODUCER'],
          avatarInitials: 'AP',
        };
        renderStudioRoute(producerUser, '/workspaces/ws-1/series');

        const moreBtn = screen.getByTestId('studio-hub-tabs-more-btn');
        const moreMenu = screen.getByTestId('studio-hub-tabs-more-menu');
        expect(moreMenu).toHaveAttribute('popover', 'auto');

        fireEvent.click(moreBtn);
        const automationItem = within(moreMenu).getByRole('button', { name: 'Automation' });
        fireEvent.click(automationItem);

        // Chọn xong menu tự đóng; mở lại xác nhận tab Automation đã có aria-current="page"
        expect(moreBtn).toHaveAttribute('aria-expanded', 'false');
        fireEvent.click(moreBtn);
        expect(within(moreMenu).getByRole('button', { name: 'Automation' })).toHaveAttribute(
          'aria-current',
          'page',
        );
      } finally {
        if (origClientWidth) {
          Object.defineProperty(HTMLElement.prototype, 'clientWidth', origClientWidth);
        } else {
          delete (HTMLElement.prototype as any).clientWidth;
        }
        if (origOffsetWidth) {
          Object.defineProperty(HTMLElement.prototype, 'offsetWidth', origOffsetWidth);
        } else {
          delete (HTMLElement.prototype as any).offsetWidth;
        }
      }
    });
  });

  it('vai trò lạ (vd MEMBER) không hiện mục nào trỏ tới /calendar hay /specs', () => {
    const memberUser: CurrentUser = {
      name: 'Nguyễn Văn Thành Viên',
      role: 'USER',
      workspaceRole: 'MEMBER' as any,
      activeRoles: ['MEMBER'],
      avatarInitials: 'TV',
    };

    renderInRouter(memberUser, '/dashboard');

    const sidebar = screen.getByTestId('app-shell-sidebar');
    expect(within(sidebar).queryByRole('link', { name: /calendar/i })).not.toBeInTheDocument();
    expect(within(sidebar).queryByRole('link', { name: /specs/i })).not.toBeInTheDocument();
    expect(within(sidebar).queryByText(/B5 Pre-Press Specs/i)).not.toBeInTheDocument();
    expect(within(sidebar).queryByText(/SHA-256 Provenance/i)).not.toBeInTheDocument();
  });
  it('Producer trong Series hiển thị đúng các nhóm Tài nguyên series và Sản xuất theo §2.2', () => {
    const producerUser: CurrentUser = {
      name: 'Phạm Nhà Sản Xuất',
      role: 'USER',
      workspaceRole: 'PRODUCER' as any,
      activeRoles: ['PRODUCER'],
      avatarInitials: 'PN',
    };

    renderInRouter(producerUser, '/workspaces/ws-1/series/ser-1/overview');

    expect(screen.getByText('Tổng quan series')).toBeInTheDocument();
    expect(screen.getByText('Series Bible')).toBeInTheDocument();
    expect(screen.getByText('Doanh thu')).toBeInTheDocument();
    expect(screen.getByText('Sản xuất chương')).toBeInTheDocument();
    expect(screen.queryByText('Tổng quan chương')).not.toBeInTheDocument();
    expect(screen.queryByText('Tiền sản xuất')).not.toBeInTheDocument();
    expect(screen.queryByText('Kiểm duyệt & Bàn giao')).not.toBeInTheDocument();
  });

  it('TASK-406: AppShell nghe NotificationsChanged từ SignalR và giãn polling sang 90s khi đang kết nối', async () => {
    vi.useFakeTimers();
    let emitChanged: (() => void) | null = null;
    let setConn: ((c: boolean) => void) | null = null;
    const subSpy = vi
      .spyOn(notificationHubService, 'subscribe')
      .mockImplementation((onChanged, onConn) => {
        emitChanged = onChanged;
        setConn = onConn ?? null;
        onConn?.(true);
        return () => {};
      });
    const getSpy = vi.spyOn(notificationService, 'getNotifications').mockResolvedValue({
      items: [],
      totalCount: 0,
      unreadCount: 2,
      pageIndex: 1,
      pageSize: 1,
    });

    try {
      const producerUser: CurrentUser = {
        name: 'Phạm Nhà Sản Xuất',
        role: 'USER',
        workspaceRole: 'PRODUCER' as any,
        activeRoles: ['PRODUCER'],
        avatarInitials: 'PN',
      };
      renderInRouter(producerUser, '/workspaces/ws-1/series/ser-1/dashboard');

      await act(async () => {
        await Promise.resolve();
      });
      expect(getSpy).toHaveBeenCalledTimes(1);

      // SignalR đẩy NotificationsChanged → gọi lại GET /api/notifications ngay
      await act(async () => {
        emitChanged?.();
      });
      expect(getSpy).toHaveBeenCalledTimes(2);

      // Hub đang kết nối: 30s chưa poll, 90s mới poll 1 lần
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000);
      });
      expect(getSpy).toHaveBeenCalledTimes(2);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
      expect(getSpy).toHaveBeenCalledTimes(3);

      // Mất kết nối: quay lại 30s
      await act(async () => {
        setConn?.(false);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000);
      });
      expect(getSpy).toHaveBeenCalledTimes(4);
    } finally {
      subSpy.mockRestore();
      getSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it('vai trò PRODUCER ngoài Series thấy chính xác thanh bên cấp studio theo §2.1', () => {
    const producerUser: CurrentUser = {
      name: 'Phạm Nhà Sản Xuất',
      role: 'USER',
      workspaceRole: 'PRODUCER' as any,
      activeRoles: ['PRODUCER'],
      avatarInitials: 'PN',
    };

    renderInRouter(producerUser, '/workspaces/ws-1/overview');

    expect(screen.getByText('Tổng quan')).toBeInTheDocument();
    expect(screen.getByText('Lịch hạn')).toBeInTheDocument();
    expect(screen.getByText('Nhân sự')).toBeInTheDocument();
    expect(screen.getByText('Doanh thu')).toBeInTheDocument();
    expect(screen.getByText('Cài đặt studio')).toBeInTheDocument();
  });

  it('LETTERER ngoài Series thấy thanh bên cấp studio có "Việc của tôi", "Lịch hạn" và không có mục của Producer', () => {
    const lettererUser: CurrentUser = {
      name: 'Lê Văn Chữ',
      role: 'USER',
      workspaceRole: 'LETTERER' as any,
      activeRoles: ['LETTERER'],
      avatarInitials: 'LC',
    };

    renderInRouter(lettererUser, '/workspaces/ws-1/overview');

    const sidebar = screen.getByTestId('app-shell-sidebar');
    expect(within(sidebar).getByText('Việc của tôi')).toBeInTheDocument();
    expect(within(sidebar).getByText('Lịch hạn')).toBeInTheDocument();
    expect(within(sidebar).queryByText('Nhân sự')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Doanh thu')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Cài đặt studio')).not.toBeInTheDocument();
  });

  it('LETTERER trong Series hiển thị Series Bible và Sản xuất chương, không có mục của Producer', () => {
    const lettererUser: CurrentUser = {
      name: 'Lê Văn Chữ',
      role: 'USER',
      workspaceRole: 'LETTERER' as any,
      activeRoles: ['LETTERER'],
      avatarInitials: 'LC',
    };

    renderInRouter(lettererUser, '/workspaces/ws-1/series/ser-1/production');

    const sidebar = screen.getByTestId('app-shell-sidebar');
    expect(within(sidebar).getByText('Series Bible')).toBeInTheDocument();
    expect(within(sidebar).getByText('Sản xuất chương')).toBeInTheDocument();
    expect(within(sidebar).queryByText('Doanh thu')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Tổng quan series')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Nhân sự')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Tiền sản xuất')).not.toBeInTheDocument();
  });
});
