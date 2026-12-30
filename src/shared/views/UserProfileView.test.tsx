import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nProvider } from '@/lib/i18n';
import { UserProfileView, type UserProfileProps } from './UserProfileView';
import { signOut } from 'firebase/auth';
import { userService, type UserProfileDto } from '@/services/user.service';
import { workspaceService } from '@/services/workspace.service';
import { seriesService, type SeriesDto } from '@/services/series.service';
import { adminService } from '@/services/admin.service';
import { accountService } from '@/services/account.service';
import { authService } from '@/services/auth.service';
import { catalogService } from '@/services/catalog.service';
import { walletService } from '@/services/wallet.service';
import { PROFILE_COVER_PRESETS } from '@/shared/utils/profileCovers';

vi.mock('firebase/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('firebase/auth')>()),
  signOut: vi.fn().mockResolvedValue(undefined),
}));

const profile: UserProfileDto = {
  id: 'user-001',
  username: 'Nguyễn Đắc Thắng',
  email: 'thang@example.com',
  avatar: 'https://example.com/avatar.jpg',
  phoneNumber: '+84901234567',
  isActive: true,
  role: 'User',
  createdAt: '2026-02-01T00:00:00Z',
};

const renderView = async (
  overrides: Partial<UserProfileDto> = {},
  props: Partial<UserProfileProps> = {},
) => {
  vi.spyOn(userService, 'getMyProfile').mockResolvedValue({ ...profile, ...overrides });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider>
        <MemoryRouter>
          <UserProfileView onLogout={vi.fn()} {...props} />
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );
  await screen.findByRole('heading', { level: 2, name: profile.username });
};

const nameInput = () => screen.getByRole('textbox', { name: /Tên hiển thị/ });
const editInfo = () => fireEvent.click(screen.getByRole('button', { name: 'Chỉnh sửa' }));
const phoneInput = () => screen.getByRole('textbox', { name: /Số điện thoại/ });
const saveButton = () => screen.queryByRole('button', { name: 'Lưu thay đổi' });

describe('UserProfileView', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    vi.spyOn(userService, 'updateProfile').mockImplementation(async (_id, request) => ({
      ...profile,
      ...request,
      phoneNumber: request.phoneNumber || null,
    }));
    vi.spyOn(workspaceService, 'fetchMyWorkspaces').mockResolvedValue([
      { id: 'ws-1', name: 'Studio Một', isOwner: false, currentUserRole: 'ARTIST' },
    ] as never);
    vi.spyOn(seriesService, 'fetchSeriesList').mockResolvedValue([]);
    vi.spyOn(accountService, 'getOverview').mockResolvedValue({
      userId: profile.id,
      security: {
        lastSuccessfulLoginAt: '2026-12-02T08:00:00Z',
        hasPassword: true,
        lastPasswordChangedAt: '2026-11-20T08:00:00Z',
        activeSessionCount: 2,
      },
    });
    vi.spyOn(accountService, 'getStatistics').mockResolvedValue({
      producer: {
        managedStudios: 0,
        managedSeries: 0,
        chaptersInProduction: 0,
        completedChapters: 0,
      },
      writer: { submittedScripts: 0, pendingReview: 0, approved: 0 },
      tasks: [],
      reviews: { pending: 0, completed: 0, approved: 0, changesRequested: 0 },
    });
    vi.spyOn(adminService, 'fetchSystemStats').mockResolvedValue({
      totalWorkspaces: 12,
      totalUsers: 180,
    } as never);
    vi.spyOn(adminService, 'getAuditLogs').mockResolvedValue({
      items: [],
      totalCount: 0,
      page: 1,
      pageSize: 12,
    });
    vi.spyOn(catalogService, 'getPublicSeries').mockResolvedValue({
      items: [],
      totalCount: 0,
      pageIndex: 1,
      pageSize: 3,
      totalPages: 0,
    });
    vi.spyOn(walletService, 'getMyWallet').mockResolvedValue({
      balanceVnd: 150000,
      unlockedChapterIds: [],
      transactions: [
        {
          id: 'tx-1',
          title: 'Nạp tiền VietQR',
          amountVnd: 200000,
          createdAt: '2026-12-01T08:00:00Z',
          balanceAfter: 200000,
        },
        ...[2, 3, 4, 5, 6].map((n) => ({
          id: `tx-${n}`,
          title: `Mở khoá chương ${n}`,
          amountVnd: -10000,
          createdAt: '2026-12-02T08:00:00Z',
          balanceAfter: 200000 - (n - 1) * 10000,
        })),
      ],
    });
  });

  it('mục Ví hiện số dư và 5 giao dịch gần nhất, bấm vào mở toàn bộ lịch sử', async () => {
    await renderView();
    const walletButton = screen.getByTestId('profile-wallet');
    await waitFor(() => expect(walletButton).toHaveTextContent(/150\.000/));
    const recent = await screen.findByTestId('profile-wallet-recent');
    expect(within(recent).getAllByRole('listitem')).toHaveLength(5);
    expect(within(recent).getByText('Nạp tiền VietQR')).toBeInTheDocument();
    expect(within(recent).queryByText('Mở khoá chương 6')).toBeNull();

    fireEvent.click(walletButton);
    const history = await screen.findByTestId('profile-wallet-history');
    expect(within(history).getAllByRole('listitem')).toHaveLength(6);
    expect(within(history).getByText('Mở khoá chương 6')).toBeInTheDocument();
    expect(within(history).getByText(/\+200\.000/)).toBeInTheDocument();
  });

  it('chỉ hiện nút Lưu khi có thay đổi và Hủy trả lại giá trị cũ', async () => {
    await renderView();
    expect(screen.queryByRole('textbox', { name: /Tên hiển thị/ })).toBeNull();
    editInfo();
    expect(saveButton()).toBeNull();

    fireEvent.change(nameInput(), { target: { value: 'Tên khác' } });
    expect(saveButton()).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }));
    editInfo();
    expect(nameInput()).toHaveValue(profile.username);
    expect(saveButton()).toBeNull();
  });

  it('xoá số điện thoại thì gửi chuỗi rỗng', async () => {
    await renderView();
    editInfo();
    fireEvent.change(phoneInput(), { target: { value: '' } });
    fireEvent.click(saveButton()!);

    await waitFor(() => expect(saveButton()).toBeNull());
    expect(userService.updateProfile).toHaveBeenCalledWith('user-001', {
      username: profile.username,
      phoneNumber: '',
      avatar: profile.avatar,
    });
  });

  it('đổi ngôn ngữ thì giao diện đổi theo sau khi bấm Lưu', async () => {
    await renderView();
    editInfo();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'en' } });
    expect(screen.getByText('Thông tin cá nhân')).toBeInTheDocument();
    fireEvent.click(saveButton()!);

    expect(await screen.findByText('Personal information')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    expect(userService.updateProfile).not.toHaveBeenCalled();
  });

  it('báo lỗi tại ô và đưa con trỏ về ô sai đầu tiên', async () => {
    await renderView();
    editInfo();
    fireEvent.change(nameInput(), { target: { value: '   ' } });
    fireEvent.change(phoneInput(), { target: { value: 'abc' } });
    fireEvent.click(saveButton()!);

    expect(nameInput()).toHaveAttribute('aria-invalid', 'true');
    expect(phoneInput()).toHaveAttribute('aria-invalid', 'true');
    expect(nameInput()).toHaveFocus();
    expect(userService.updateProfile).not.toHaveBeenCalled();
  });

  it('lưu lỗi thì giữ nội dung đang sửa và hiện lỗi', async () => {
    await renderView();
    editInfo();
    vi.spyOn(userService, 'updateProfile').mockRejectedValue(new Error('Máy chủ bận'));
    fireEvent.change(nameInput(), { target: { value: 'Tên khác' } });
    fireEvent.click(saveButton()!);

    expect(await screen.findByRole('alert')).toHaveTextContent('Máy chủ bận');
    expect(nameInput()).toHaveValue('Tên khác');
  });

  it('Admin chỉ xem thông tin, vẫn có phần bảo mật', async () => {
    await renderView({ role: 'Admin' });
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Đổi ảnh đại diện' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Đổi ảnh bìa' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Đổi mật khẩu' })).toBeInTheDocument();
    expect(workspaceService.fetchMyWorkspaces).not.toHaveBeenCalled();
  });

  it('Admin xem hoạt động và phiên của chính mình, cùng bộ truyện công khai', async () => {
    vi.mocked(adminService.getAuditLogs).mockResolvedValue({
      items: [
        {
          id: 'own',
          userId: profile.id,
          action: 'LOGIN',
          entityName: 'Session',
          entityId: 's-1',
          timestampUtc: '2026-12-02T08:00:00Z',
          changesJson: '{"Browser":"Chrome","OperatingSystem":"Windows"}',
        },
        {
          id: 'other',
          userId: 'another-user',
          action: 'CHANGE_PASSWORD',
          entityName: 'User',
          entityId: 'other',
          timestampUtc: '2026-12-02T09:00:00Z',
        },
      ],
      totalCount: 2,
      page: 1,
      pageSize: 12,
    });
    vi.mocked(catalogService.getPublicSeries).mockResolvedValue({
      items: [{ id: 'published', title: 'Bộ truyện công khai', publishedChapterCount: 3 }] as never,
      totalCount: 8,
      pageIndex: 1,
      pageSize: 3,
      totalPages: 3,
    });
    vi.spyOn(authService, 'getActiveSessions').mockResolvedValue([
      {
        sessionId: 's-1',
        deviceName: 'Máy tính của tôi',
        isCurrent: true,
        lastActiveAt: '2026-12-02T08:00:00Z',
      },
    ]);

    await renderView({ role: 'Admin' });
    const activity = within(screen.getByRole('region', { name: 'Hoạt động tài khoản' }));
    expect(await activity.findByText('Đã đăng nhập')).toBeVisible();
    expect(activity.queryByText('Đổi mật khẩu')).toBeNull();
    expect(adminService.getAuditLogs).toHaveBeenCalledWith({
      userId: profile.id,
      page: 1,
      pageSize: 12,
    });
    expect(await screen.findByRole('link', { name: /Bộ truyện công khai/ })).toHaveAttribute(
      'href',
      '/catalog/series/published',
    );
    expect(authService.getActiveSessions).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Xem phiên' }));
    const sessionDialog = within(
      await screen.findByRole('dialog', { name: 'Phiên đăng nhập đang hoạt động' }),
    );
    expect(await sessionDialog.findByText('Máy tính của tôi')).toBeVisible();
    expect(sessionDialog.getByText('Phiên hiện tại')).toBeVisible();
  });

  it('phần bảo mật hiện lần đổi mật khẩu, lần đăng nhập gần nhất và số thiết bị', async () => {
    await renderView();
    expect(await screen.findByText(/^Đổi lần cuối .*20\/11/)).toBeVisible();
    expect(screen.getByText(/^Đăng nhập gần nhất .*2\/12/)).toBeVisible();
    expect(screen.getByText('2 thiết bị đang đăng nhập.')).toBeVisible();
  });

  it('tài khoản không có mật khẩu thì không hiện nút đổi mật khẩu', async () => {
    vi.mocked(accountService.getOverview).mockResolvedValue({
      userId: profile.id,
      security: {
        lastSuccessfulLoginAt: null,
        hasPassword: false,
        lastPasswordChangedAt: null,
        activeSessionCount: 1,
      },
    });
    await renderView();
    expect(await screen.findByText(/không có mật khẩu/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Đổi mật khẩu' })).toBeNull();
  });

  it('TASK-98.11: đăng xuất Google lỗi vẫn kết thúc phiên PanelForge', async () => {
    vi.mocked(signOut).mockRejectedValueOnce(new Error('popup closed'));
    localStorage.setItem('token', 't');
    const onLogout = vi.fn();
    await renderView({}, { onLogout });

    fireEvent.click(screen.getAllByRole('button', { name: 'Đăng xuất' })[0]);

    await waitFor(() => expect(onLogout).toHaveBeenCalledOnce());
    expect(localStorage.getItem('token')).toBeNull();
  });

  it('đăng xuất một thiết bị, các thiết bị khác, hoặc tất cả sau khi xác nhận', async () => {
    const onLogout = vi.fn();
    vi.spyOn(authService, 'logout').mockResolvedValue(undefined as never);
    vi.spyOn(authService, 'getActiveSessions').mockResolvedValue([
      { sessionId: 's-1', deviceName: 'Máy tính', isCurrent: true, lastActiveAt: '2026-12-02' },
      { sessionId: 's-2', deviceName: 'Điện thoại', isCurrent: false, lastActiveAt: '2026-12-01' },
    ]);
    const revokeOne = vi.spyOn(accountService, 'revokeSession').mockResolvedValue();
    const revokeOthers = vi.spyOn(accountService, 'revokeOtherSessions').mockResolvedValue();
    const revokeAll = vi.spyOn(accountService, 'revokeAllSessions').mockResolvedValue();
    await renderView({}, { onLogout });

    fireEvent.click(screen.getByRole('button', { name: 'Xem phiên' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Đăng xuất Điện thoại' }));
    await waitFor(() => expect(revokeOne).toHaveBeenCalledWith('s-2'));
    await waitFor(() => expect(authService.getActiveSessions).toHaveBeenCalledTimes(2));

    const others = screen.getByRole('button', { name: 'Đăng xuất thiết bị khác' });
    await waitFor(() => expect(others).toBeEnabled());
    fireEvent.click(others);
    await waitFor(() => expect(revokeOthers).toHaveBeenCalledOnce());

    const all = screen.getByRole('button', { name: 'Đăng xuất tất cả' });
    await waitFor(() => expect(all).toBeEnabled());
    fireEvent.click(all);
    expect(revokeAll).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất mọi thiết bị' }));
    await waitFor(() => expect(onLogout).toHaveBeenCalledOnce());
    expect(revokeAll).toHaveBeenCalledOnce();
  });

  it('lịch sử bảo mật có hoạt động và các lần đăng nhập, phân trang', async () => {
    const event = {
      occurredAt: '2026-12-02T08:00:00Z',
      browser: 'Chrome',
      operatingSystem: 'Windows',
      ipAddress: '10.0.0.1',
    };
    const page = { totalCount: 11, pageIndex: 1, pageSize: 10, totalPages: 2 };
    vi.spyOn(accountService, 'getActivities').mockResolvedValue({
      ...page,
      items: [{ ...event, id: 'a', success: true, eventType: 'PasswordChanged' }],
    });
    vi.spyOn(accountService, 'getLoginHistory').mockResolvedValue({
      ...page,
      items: [
        { ...event, id: 'l', success: false, method: null, failureReason: 'InvalidCredentials' },
      ],
    });
    await renderView();
    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bảo mật' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Lịch sử bảo mật' }));
    expect(await dialog.findByText('Đổi mật khẩu')).toBeVisible();
    expect(dialog.getByText('Windows · Chrome · 10.0.0.1')).toBeVisible();
    fireEvent.click(dialog.getByRole('button', { name: /sau/i }));
    await waitFor(() => expect(accountService.getActivities).toHaveBeenLastCalledWith(2, 10));

    fireEvent.click(dialog.getByRole('tab', { name: 'Lịch sử đăng nhập' }));
    expect(await dialog.findByText('Sai mật khẩu')).toBeVisible();
    expect(accountService.getLoginHistory).toHaveBeenCalledWith(1, 10);
  });

  it('thống kê của Studio đang chọn chỉ hiện nhóm có số liệu', async () => {
    const empty = await accountService.getStatistics('');
    vi.mocked(accountService.getStatistics).mockResolvedValue({
      ...empty,
      tasks: [
        {
          role: 'Artist',
          assigned: 5,
          inReview: 1,
          approved: 3,
          completedPages: 3,
          contributedChapters: 1,
        },
      ],
    });
    await renderView({}, { activeWorkspaceId: 'ws-1' });
    expect(await screen.findByText(/3\/5 việc đã duyệt, 1 chờ duyệt/)).toBeInTheDocument();
    expect(accountService.getStatistics).toHaveBeenLastCalledWith('ws-1');
    expect(screen.queryByText(/^Kịch bản:/)).toBeNull();
  });

  it('dùng trạng thái 2FA hiện tại và mở thiết lập bảo mật của ứng dụng', async () => {
    const onOpenTwoFactor = vi.fn();
    const onOpenChangePassword = vi.fn();
    await renderView(
      { role: 'Admin' },
      { twoFactorEnabled: true, onOpenTwoFactor, onOpenChangePassword },
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Tài khoản của tôi' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Quản lý' }));
    fireEvent.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));
    expect(onOpenTwoFactor).toHaveBeenCalledOnce();
    expect(onOpenChangePassword).toHaveBeenCalledOnce();
  });

  it('thành viên studio thấy danh sách studio', async () => {
    await renderView();
    expect(await screen.findByText('Studio Một')).toBeInTheDocument();
    expect(seriesService.fetchSeriesList).not.toHaveBeenCalled();
  });

  it('chỉ tải Studio hợp lệ đã chọn, hiển thị vai trò từng Series và bỏ dữ liệu từ Studio khác', async () => {
    vi.mocked(workspaceService.fetchMyWorkspaces).mockResolvedValue([
      { id: 'ws-1', name: 'Studio Một', currentUserRole: 'MEMBER' },
      { id: 'ws-2', name: 'Studio Hai', currentUserRole: 0 },
    ] as never);
    const projects = [
      ['p', 'Producer', 0, 'overview'],
      ['w', 'Writer', 'Writer', 'overview'],
      ['a', 'Artist', 'Artist', 'overview'],
      ['l', 'Letterer', 'Letterer', 'overview'],
      ['e', 'Editor', 'Editor', 'overview'],
    ] as const;
    vi.mocked(seriesService.fetchSeriesList).mockImplementation(async (studioId) =>
      studioId === 'ws-1'
        ? ([
            ...projects.map(([id, , currentUserRole]) => ({
              id,
              workspaceId: 'ws-1',
              title: `Series ${id}`,
              currentUserRole,
              chaptersCount: 2,
            })),
            { id: 'other', workspaceId: 'ws-2', title: 'Series ngoài Studio' },
          ] as SeriesDto[])
        : [],
    );
    await renderView({}, { activeWorkspaceId: 'not-a-membership' });
    expect(await screen.findByRole('button', { name: /Studio Hai.*Producer/ })).toBeVisible();
    expect(seriesService.fetchSeriesList).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Studio Một.*Thành viên/ }));
    await screen.findByRole('heading', { name: 'Series p' });
    const projectList = within(screen.getByRole('region', { name: 'Dự án gần đây' }));
    fireEvent.click(projectList.getByRole('button', { name: 'Xem tất cả dự án' }));
    for (const [id, role, , route] of projects) {
      expect(projectList.getByText(role)).toBeVisible();
      expect(projectList.getByRole('link', { name: `Mở Series Series ${id}` })).toHaveAttribute(
        'href',
        `/workspaces/ws-1/series/${id}/${route}`,
      );
    }
    expect(projectList.queryByText('Series ngoài Studio')).toBeNull();
    const activity = within(screen.getByRole('region', { name: 'Hoạt động gần đây' }));
    expect(activity.queryByText('Series ngoài Studio')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Studio Hai/ }));
    await screen.findByText(/Chưa có Series nào trong phạm vi truy cập/);
    expect(seriesService.fetchSeriesList).toHaveBeenLastCalledWith('ws-2');
    expect(screen.queryByRole('heading', { name: 'Series p' })).toBeNull();
  });

  it('mở danh sách Series của Studio đang chọn sau khi xác nhận membership', async () => {
    await renderView({}, { activeWorkspaceId: 'ws-1' });
    expect(await screen.findByRole('button', { name: /Studio Một/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await waitFor(() => expect(seriesService.fetchSeriesList).toHaveBeenCalledWith('ws-1'));
  });

  it.each([
    ['Publisher', { role: 'Publisher' }, {}],
    ['Độc giả', {}, { variant: 'reader' as const }],
  ])('%s sửa được thông tin nhưng không có mục studio', async (name, overrides, props) => {
    await renderView(overrides, props);
    expect(nameInput()).toBeInTheDocument();
    expect(workspaceService.fetchMyWorkspaces).not.toHaveBeenCalled();
    expect(adminService.fetchSystemStats).not.toHaveBeenCalled();
    if (name === 'Publisher') {
      const hero = screen.getByRole('region', { name: profile.username });
      expect(within(hero).getByText('Publisher')).toBeInTheDocument();
      expect(within(hero).getByText(profile.email)).toBeInTheDocument();
      expect(within(hero).getByRole('group', { name: 'Đổi ảnh bìa' })).toBeInTheDocument();
    }
  });

  it('bấm ảnh bìa thì đổi và lưu ngay, lưu lỗi thì trả bìa cũ', async () => {
    const save = vi.spyOn(userService, 'setMyProfileCover').mockRejectedValue(new Error('Lỗi'));
    await renderView();
    const covers = within(screen.getByRole('group', { name: 'Đổi ảnh bìa' })).getAllByRole(
      'button',
    );
    fireEvent.click(covers[1]);
    expect(covers[1]).toHaveAttribute('aria-pressed', 'true');
    expect(save).toHaveBeenCalledWith(PROFILE_COVER_PRESETS[1].id);
    await waitFor(() => expect(covers[0]).toHaveAttribute('aria-pressed', 'true'));
  });

  it('tải ảnh đại diện từ máy, chặn file quá 5 MB', async () => {
    const upload = vi
      .spyOn(userService, 'uploadMyAvatar')
      .mockResolvedValue('https://example.com/new.webp');
    await renderView();
    fireEvent.click(screen.getByRole('button', { name: 'Đổi ảnh đại diện' }));
    const input = screen.getByLabelText('Tải ảnh từ máy', { selector: 'input' });

    const big = new File(['x'], 'big.png', { type: 'image/png' });
    Object.defineProperty(big, 'size', { value: 6 * 1024 * 1024 });
    fireEvent.change(input, { target: { files: [big] } });
    expect(screen.getByRole('alert')).toHaveTextContent('tối đa 5 MB');
    expect(upload).not.toHaveBeenCalled();

    const file = new File(['x'], 'me.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() =>
      expect(screen.getByRole('img', { name: profile.username })).toHaveAttribute(
        'src',
        'https://example.com/new.webp',
      ),
    );
    expect(upload).toHaveBeenCalledWith(file);
  });

  it('tải lỗi thì báo lỗi và thử lại được, không hiện hồ sơ giả', async () => {
    vi.spyOn(userService, 'getMyProfile')
      .mockRejectedValueOnce(new Error('Mất kết nối'))
      .mockResolvedValue(profile);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <UserProfileView onLogout={vi.fn()} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Mất kết nối');
    expect(screen.queryByRole('textbox')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('heading', { level: 2, name: profile.username })).toBeVisible();
  });
});
