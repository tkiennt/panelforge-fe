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
import { workspaceService } from '@/services/workspace.service';
import { assignmentService } from '@/services/assignment.service';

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
                path='/workspaces/:workspaceId/*'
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
    // Artist dùng cùng bố cục sidebar với Letterer: Tài nguyên series → Sản xuất chương.
    expect(within(sidebar).getByRole('link', { name: 'Sản xuất chương' })).toHaveAttribute(
      'href',
      expect.stringContaining('/workspaces/ws-1/series/ser-1/production'),
    );
    expect(within(sidebar).getByText('TÀI NGUYÊN SERIES')).toBeInTheDocument();
    expect(screen.getByTestId('sidebar-workspace-switcher')).toHaveTextContent('Tổng quan studio');
    const scriptLink = within(sidebar).getByRole('link', { name: /Kịch bản/i });
    expect(scriptLink).toHaveAttribute('title', expect.stringMatching(/chỉ đọc/i));
    expect(within(scriptLink).getByTestId('sidebar-item-readonly-icon')).toBeInTheDocument();
    expect(screen.getByText('Series Bible')).toBeInTheDocument();
    // Artist không thấy màn của Letterer và các mục cũ
    expect(screen.queryByText('Bàn vẽ truyện')).not.toBeInTheDocument();
    expect(screen.queryByText('Lưới việc')).not.toBeInTheDocument();
    expect(screen.queryByText('Chèn chữ & Bóng thoại')).not.toBeInTheDocument();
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
    // TASK-42.6 #1: Tổng quan series đứng đầu, thay mục Việc của tôi cùng đích (Q2).
    expect(within(sidebar).getAllByRole('link')[0]).toHaveAccessibleName('Tổng quan series');
    expect(within(sidebar).queryByRole('link', { name: 'Việc của tôi' })).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('TỔNG QUAN')).not.toBeInTheDocument();
    expect(screen.getByText('Series Bible')).toBeInTheDocument();
    // Letterer không thấy màn Artist hoặc màn cũ
    expect(screen.queryByText('Chèn chữ & Bóng thoại')).not.toBeInTheDocument();
    expect(screen.queryByText('Bàn vẽ Khung tranh')).not.toBeInTheDocument();
  });

  it('vai trò WRITER có mục kịch bản và điều hướng công việc trong series', () => {
    const writerUser: CurrentUser = {
      name: 'Trần Văn Kịch Bản',
      role: 'USER',
      workspaceRole: 'WRITER' as any,
      activeRoles: ['WRITER'],
      avatarInitials: 'TK',
    };

    renderInRouter(writerUser, '/workspaces/ws-1/series/ser-1/my-work');

    expect(screen.getByRole('link', { name: 'Kịch bản' })).toHaveAttribute(
      'href',
      expect.stringContaining('/workspaces/ws-1/series/ser-1/script'),
    );
    // Cùng khung SẢN XUẤT với Artist/Letterer: Sản xuất chương rồi Kịch bản.
    expect(screen.getByRole('link', { name: 'Sản xuất chương' })).toHaveAttribute(
      'href',
      expect.stringContaining('/workspaces/ws-1/series/ser-1/production'),
    );
    expect(screen.getByText('Đọc bộ truyện')).toBeInTheDocument();
    expect(screen.getByText('Series Bible')).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Góp ý & Yêu cầu chỉnh sửa' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Hồ sơ Nhân vật & Lore')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Tổng quan series' }).getAttribute('href')).toContain(
      '/workspaces/ws-1/series/ser-1/overview',
    );
    expect(screen.queryByText('Bàn vẽ Khung tranh')).not.toBeInTheDocument();
    expect(screen.queryByText('Chèn chữ & Bóng thoại')).not.toBeInTheDocument();
  });

  it.each(['WRITER', 'ARTIST', 'LETTERER'] as const)(
    'hiển thị lịch hạn lọc theo series và quay lại việc của tôi cho %s',
    (workspaceRole) => {
      renderInRouter(
        {
          name: 'Thành viên',
          role: 'USER',
          workspaceRole,
          activeRoles: [workspaceRole],
          avatarInitials: 'TV',
        },
        '/workspaces/ws-1/series/ser-1/production',
      );
      const sidebar = screen.getByTestId('app-shell-sidebar');
      expect(within(sidebar).getByRole('link', { name: 'Lịch' })).toHaveAttribute(
        'href',
        expect.stringContaining('/workspaces/ws-1/schedule?series=ser-1'),
      );
      // Nút quay lại trong series luôn lên tổng quan studio (plan 17 §3.7).
      expect(screen.getByTestId('sidebar-workspace-switcher')).toHaveTextContent(
        /^Tổng quan studio/,
      );
    },
  );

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

    // Cùng một thẻ đổi series như mọi vai
    expect(within(sidebar).getByTestId('sidebar-series-selector')).toBeInTheDocument();

    // Nút quay lại tổng quan studio
    expect(within(sidebar).getByText('Tổng quan studio')).toBeInTheDocument();

    // Các mục cũ đã bỏ khỏi sidebar Editor
    expect(within(sidebar).queryByText('Bàn duyệt')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Đọc bộ truyện')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('SẢN XUẤT CHƯƠNG')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('QUẢN LÝ SERIES')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Kiểm tra & Hiệu đính')).not.toBeInTheDocument();
    // RDS-V02: ê-kíp mở bằng popup trên thanh tiêu đề Series, sidebar không còn mục Nhân sự.
    expect(within(sidebar).getByText('Tổng quan series')).toBeInTheDocument();
    expect(within(sidebar).queryByText('Nhân sự')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Việc đang làm')).not.toBeInTheDocument();
    // K1: Editor có "Việc của tôi" như mọi vai, mở màn Cần duyệt trong ngữ cảnh series.
    expect(within(sidebar).getByRole('link', { name: 'Việc của tôi' })).toHaveAttribute(
      'href',
      expect.stringContaining('/workspaces/ws-1/series/ser-1/review-queue'),
    );
    expect(within(sidebar).queryByText(/Kịch bản/i)).not.toBeInTheDocument();

    expect(screen.queryByText('Bàn vẽ Khung tranh')).not.toBeInTheDocument();
    expect(screen.queryByText('Chèn chữ & Bóng thoại')).not.toBeInTheDocument();
    expect(screen.queryByText('Cổng duyệt xuất bản')).not.toBeInTheDocument();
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

    fireEvent.click(screen.getByTestId('sidebar-series-selector'));
    fireEvent.click(await screen.findByTestId('sidebar-series-option-ser-2'));

    expect(mockNavigate).toHaveBeenCalled();
    const navigatedUrl = mockNavigate.mock.calls[0][0];
    expect(navigatedUrl).toContain('/workspaces/ws-1/series/ser-2/production');
    expect(navigatedUrl).not.toContain('chapter=');
    expect(navigatedUrl).not.toContain('page=');
    expect(navigatedUrl).not.toContain('lang=');
    expect(navigatedUrl).not.toContain('sub=');
    expect(navigatedUrl).toContain('tab=review');
  });

  it('menu đổi series có lối về tổng quan studio, Producer dùng cùng thẻ đổi series', async () => {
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
    const { unmount } = render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/production']}>
          <Routes>
            <Route
              path='/workspaces/:workspaceId/series/:seriesId/production'
              element={
                <AppShell
                  currentUser={editorUser}
                  activeWorkspace={{ id: 'ws-1', name: 'Studio Test' }}
                  activeSeries={{ title: 'Series 1', subtitle: '' }}
                  onNavigate={mockNavigate}
                />
              }
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByTestId('sidebar-series-selector'));
    expect(await screen.findByTestId('sidebar-series-option-ser-1')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    const studioRow = screen.getByTestId('sidebar-series-menu-studio');
    expect(studioRow).toHaveTextContent('Tổng quan studio');
    expect(studioRow).toHaveTextContent('Studio Test');
    fireEvent.click(studioRow);
    expect(mockNavigate).toHaveBeenCalledWith('/workspaces/ws-1');
    unmount();

    renderInRouter(
      { ...editorUser, workspaceRole: 'PRODUCER' as any, activeRoles: ['PRODUCER'] },
      '/workspaces/ws-1/series/ser-1/overview',
    );
    expect(screen.getByTestId('sidebar-series-selector')).toBeInTheDocument();
    expect(screen.queryByTestId('producer-series-select')).not.toBeInTheDocument();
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
    expect(within(sidebar).queryByText('Cổng duyệt xuất bản')).not.toBeInTheDocument();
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

  it('Publisher của studio dùng sidebar studio chung (K4, spec Q44)', () => {
    renderInRouter(
      {
        name: 'Grace Publisher',
        role: 'USER',
        workspaceRole: 'PUBLISHER' as any,
        activeRoles: ['PUBLISHER'],
        avatarInitials: 'GP',
      },
      '/workspaces/ws-1/my-work',
      { activeWorkspace: { id: 'ws-1', name: 'KomaForge' } },
    );

    const sidebar = screen.getByTestId('app-shell-sidebar');
    expect(within(sidebar).getByRole('link', { name: 'Việc của tôi' })).toHaveAttribute(
      'href',
      '#/workspaces/ws-1/my-work',
    );
    expect(within(sidebar).getByRole('link', { name: 'Doanh thu' })).toHaveAttribute(
      'href',
      '#/workspaces/ws-1/revenue',
    );
    expect(sidebar.querySelector('a[href^="#/publisher"]')).toBeNull();
  });

  it('hiển thị menu Admin cho vai trò ADMINISTRATOR', () => {
    const adminUser: CurrentUser = {
      name: 'Quản Trị Viên',
      role: 'ADMINISTRATOR',
      avatarInitials: 'AD',
    };

    renderInRouter(adminUser, '/admin?tab=users');

    // Header Admin Portal giống Publisher Portal
    expect(screen.getByTestId('admin-portal-header')).toHaveTextContent('Cổng quản trị');
    // Plan 27 §4a: mỗi nhóm một mục; các màn trong nhóm là tab ở đầu trang.
    const sidebar = screen.getByTestId('app-shell-sidebar');
    for (const [name, href] of [
      ['Bảng điều khiển', '#/admin'],
      ['Người dùng & Studio', '#/admin/users'],
      ['Doanh thu', '#/admin/transactions'],
      ['AI', '#/admin/ai/providers'],
      ['Hệ thống', '#/admin/storage'],
      ['Giám sát', '#/admin/health'],
    ]) {
      expect(within(sidebar).getByRole('link', { name })).toHaveAttribute('href', href);
    }
    expect(screen.queryByText('Thống kê độc giả')).not.toBeInTheDocument();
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
    expect(chapterBreadcrumb).toHaveTextContent('Chương 01');
  });

  it.each(['WRITER', 'ARTIST', 'LETTERER'] as const)(
    'breadcrumb %s link tab Lưới chương cũ hiện Bảng việc cùng chương đang mở',
    (role) => {
      renderInRouter(
        {
          name: role,
          role: 'USER',
          workspaceRole: role,
          activeRoles: [role],
          avatarInitials: 'PF',
        },
        '/workspaces/ws-1/series/ser-1/production?chapter=2&tab=grid',
      );
      const crumb = screen.getByTestId('header-chapter-breadcrumb');
      expect(crumb).toHaveTextContent(/Ch\.\s*2/i);
      expect(crumb).toHaveTextContent('Bảng việc');
    },
  );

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

    renderInRouter(producerUser, '/workspaces/ws-1/series/ser-1/production?chapter=chap-1');

    const activeLink = screen.getByRole('link', { name: /^Sản xuất chương$/i });
    expect(activeLink).toBeInTheDocument();
    expect(activeLink).toHaveAttribute('aria-current', 'page');

    // Mục đang chọn: highlight nền + aria-current, không còn chấm cam active-dot dễ gây hiểu nhầm
    expect(activeLink).toHaveClass('pf-sb-item');
    expect(activeLink).toHaveClass('rounded-xl');
    expect(activeLink.querySelector('.active-dot')).not.toBeInTheDocument();
  });

  it('highlights Sản xuất chương on the production page even though its link carries ?chapter', () => {
    const producerUser: CurrentUser = {
      name: 'Phạm Nhà Sản Xuất',
      role: 'USER',
      workspaceRole: 'PRODUCER' as any,
      activeRoles: ['PRODUCER'],
      avatarInitials: 'PN',
    };

    renderInRouter(producerUser, '/workspaces/ws-1/series/ser-1/production?chapter=ch-1&tab=grid');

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

  it('danh sách studio dùng cùng theme sidebar với Tổng quan', () => {
    localStorage.clear();
    renderInRouter(
      { name: 'Brian Writer', role: 'USER', avatarInitials: 'BW' } as CurrentUser,
      '/workspaces',
    );
    expect(screen.getByTestId('app-shell-sidebar')).toHaveAttribute('data-sb-theme', 'ink');
  });

  it('thẻ BỘ TRUYỆN ĐANG MỞ hiển thị trạng thái thật của series hoặc vai trò thay vì chữ Active cứng', () => {
    const artistUser: CurrentUser = {
      name: 'Minh Họa',
      role: 'USER',
      workspaceRole: 'PUBLISHER' as any,
      activeRoles: ['PUBLISHER'],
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
    expect(screen.getByText('Sản xuất chương')).toBeInTheDocument();
    expect(screen.getByText('TÀI NGUYÊN SERIES')).toBeInTheDocument();

    // Chuyển sang Tiếng Anh
    const enBtn = screen.getByTestId('lang-btn-en');
    fireEvent.click(enBtn);

    // Kiểm tra các nhãn điều hướng đổi sang English
    expect(screen.getByText('Chapter production')).toBeInTheDocument();
    expect(screen.getByText('SERIES RESOURCES')).toBeInTheDocument();

    // Chuyển lại về Tiếng Việt
    const viBtn = screen.getByTestId('lang-btn-vi');
    fireEvent.click(viBtn);

    expect(screen.getByText('Sản xuất chương')).toBeInTheDocument();
    expect(screen.getByText('TÀI NGUYÊN SERIES')).toBeInTheDocument();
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
    const renderStudioRoute = (
      user: CurrentUser,
      route = '/workspaces/ws-1/series',
      workspace: React.ComponentProps<typeof AppShell>['activeWorkspace'] = {
        id: 'ws-1',
        name: 'PanelForge Studio',
      },
    ) =>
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
                    <AppShell currentUser={user} activeWorkspace={workspace}>
                      <div data-testid='outlet-content'>Studio Content</div>
                    </AppShell>
                  }
                />
              </Routes>
            </MemoryRouter>
          </I18nProvider>
        </QueryClientProvider>,
      );

    it('Producer v2 không còn thanh tab Studio trên đầu; điều hướng nằm ở thanh trái', () => {
      const producerUser: CurrentUser = {
        name: 'Alex Producer',
        role: 'USER',
        workspaceRole: 'PRODUCER' as any,
        activeRoles: ['PRODUCER'],
        avatarInitials: 'AP',
      };

      renderStudioRoute(producerUser, '/workspaces/ws-1/series');

      const header = screen.getByRole('banner');
      expect(screen.queryByTestId('studio-hub-tabs')).not.toBeInTheDocument();
      expect(within(header).queryByTestId('studio-hub-create-series')).not.toBeInTheDocument();
      const sidebar = screen.getByTestId('app-shell-sidebar');
      expect(within(sidebar).getByRole('link', { name: 'Việc của tôi' })).toHaveAttribute(
        'href',
        expect.stringContaining('/workspaces/ws-1/board'),
      );
    });

    it('Editor có thanh trái ở trang chủ studio, không còn thanh tab Studio; Artist cũng không có', () => {
      const editorUser: CurrentUser = {
        name: 'Elena Editor',
        role: 'USER',
        workspaceRole: 'EDITOR' as any,
        activeRoles: ['EDITOR'],
        avatarInitials: 'EE',
      };

      const { unmount } = renderStudioRoute(editorUser);
      expect(screen.queryByTestId('studio-hub-tabs')).not.toBeInTheDocument();
      const sidebar = screen.getByTestId('app-shell-sidebar');
      // K1: nhãn sidebar là "Việc của tôi", đích là màn Cần duyệt.
      expect(within(sidebar).getByRole('link', { name: 'Việc của tôi' })).toHaveAttribute(
        'href',
        expect.stringContaining('/workspaces/ws-1/review-queue'),
      );
      // Bảng việc của Editor nằm trong tab Phân công của từng chương, không còn mục riêng.
      expect(within(sidebar).queryByText('Bảng việc')).not.toBeInTheDocument();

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

    it('thành viên thường (không vai studio) không thấy menu Producer ở trang chủ studio', () => {
      const memberUser: CurrentUser = {
        name: 'David Letterer',
        role: 'USER',
        workspaceRole: null as any,
        activeRoles: [],
        avatarInitials: 'DL',
      };
      renderStudioRoute(memberUser, '/workspaces/ws-1/series', {
        id: 'ws-1',
        name: 'PanelForge Studio',
        isOwner: false,
        currentUserRole: null,
      });
      expect(screen.getByTestId('outlet-content')).toBeInTheDocument();
      expect(screen.queryByText('Doanh thu')).not.toBeInTheDocument();
      expect(screen.queryByText('Cài đặt studio')).not.toBeInTheDocument();
      // Bảng việc của thành viên thường chỉ lọc việc của chính họ, không có thao tác giao việc.
      expect(screen.getByRole('link', { name: 'Bảng việc' })).toHaveAttribute(
        'href',
        expect.stringContaining('/workspaces/ws-1/board'),
      );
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

  it('TASK-44.10: NotificationsChanged làm mới ô việc Bible và Việc của tôi', async () => {
    let emitChanged: (() => void) | null = null;
    const subSpy = vi.spyOn(notificationHubService, 'subscribe').mockImplementation((onChanged) => {
      emitChanged = onChanged;
      return () => {};
    });
    const getSpy = vi.spyOn(notificationService, 'getNotifications').mockResolvedValue({
      items: [],
      totalCount: 0,
      unreadCount: 0,
      pageIndex: 1,
      pageSize: 1,
    });
    const invalidateSpy = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    try {
      const editorUser: CurrentUser = {
        name: 'Emma Editor',
        role: 'USER',
        workspaceRole: 'EDITOR' as any,
        activeRoles: ['EDITOR'],
        avatarInitials: 'EE',
      };
      renderInRouter(editorUser, '/workspaces/ws-1/series/ser-1/overview');
      invalidateSpy.mockClear();

      await act(async () => {
        emitChanged?.();
      });

      const keys = invalidateSpy.mock.calls.map(([filters]) => filters?.queryKey);
      expect(keys).toContainEqual(['bible-work-cells']);
      expect(keys).toContainEqual(['bible-design-queue']);
      expect(keys).toContainEqual(['me', 'work']);
    } finally {
      subSpy.mockRestore();
      getSpy.mockRestore();
      invalidateSpy.mockRestore();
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

    const sidebar = screen.getByTestId('app-shell-sidebar');
    expect(within(sidebar).getByText('Tổng quan')).toBeInTheDocument();
    expect(within(sidebar).getByText('Việc của tôi')).toBeInTheDocument();
    expect(within(sidebar).getByText('QUẢN TRỊ')).toBeInTheDocument();
    expect(within(sidebar).getByText('Lịch')).toBeInTheDocument();
    expect(within(sidebar).getByText('Nhân sự')).toBeInTheDocument();
    expect(within(sidebar).getByText('Doanh thu')).toBeInTheDocument();
    expect(within(sidebar).getByText('Cài đặt studio')).toBeInTheDocument();
  });

  it('LETTERER ngoài Series thấy thanh bên cấp studio có "Lịch", không lặp "Việc của tôi" và không có mục của Producer', () => {
    const lettererUser: CurrentUser = {
      name: 'Lê Văn Chữ',
      role: 'USER',
      workspaceRole: 'LETTERER' as any,
      activeRoles: ['LETTERER'],
      avatarInitials: 'LC',
    };

    renderInRouter(lettererUser, '/workspaces/ws-1/overview');

    const sidebar = screen.getByTestId('app-shell-sidebar');
    expect(within(sidebar).queryByText('Việc của tôi')).not.toBeInTheDocument();
    expect(within(sidebar).getByText('Lịch')).toBeInTheDocument();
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
    expect(
      within(sidebar).getByRole('link', { name: 'Tổng quan series' }).getAttribute('href'),
    ).toContain('/workspaces/ws-1/series/ser-1/overview');
    expect(within(sidebar).queryByText('Nhân sự')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Tiền sản xuất')).not.toBeInTheDocument();
  });

  describe('Sidebar cấp 1 (CTR-09)', () => {
    const member: CurrentUser = {
      name: 'Lan Artist',
      role: 'USER',
      workspaceRole: 'ARTIST' as any,
      activeRoles: ['ARTIST'],
      avatarInitials: 'LA',
    };

    it.each(['/my-work', '/workspaces', '/notifications', '/profile'])(
      '%s dùng sidebar cấp 1, không gắn studio đang chọn',
      async (route) => {
        vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([
          { id: 'ws-1', name: 'KomaForge' },
        ] as any);
        vi.spyOn(assignmentService, 'getMyWork').mockResolvedValue([]);
        renderInRouter(member, route, { activeWorkspace: { id: 'ws-9', name: 'Old Studio' } });

        const sidebar = screen.getByTestId('app-shell-sidebar');
        expect(within(sidebar).getByRole('link', { name: 'Tổng quan' })).toHaveAttribute(
          'href',
          '#/my-work',
        );
        expect(within(sidebar).getByRole('link', { name: 'Thông báo' })).toHaveAttribute(
          'href',
          '#/notifications',
        );
        expect(within(sidebar).getByRole('link', { name: 'Hồ sơ' })).toHaveAttribute(
          'href',
          '#/profile',
        );
        expect(await within(sidebar).findByRole('link', { name: /KomaForge/ })).toHaveAttribute(
          'href',
          '#/workspaces/ws-1',
        );
        expect(within(sidebar).queryByTestId('sidebar-workspace-switcher')).toBeNull();
        expect(within(sidebar).queryByText('Old Studio')).toBeNull();
      },
    );

    it('chưa thuộc studio nào: nhóm STUDIO có lối xem gói Mở Studio', async () => {
      vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([]);
      vi.spyOn(assignmentService, 'getMyWork').mockResolvedValue([]);
      renderInRouter({ name: 'New User', role: 'USER', avatarInitials: 'N' }, '/workspaces');
      const sidebar = screen.getByTestId('app-shell-sidebar');
      expect(within(sidebar).getByRole('link', { name: 'Xem gói Mở Studio' })).toHaveAttribute(
        'href',
        '#/catalog/pricing',
      );
    });
  });
});
