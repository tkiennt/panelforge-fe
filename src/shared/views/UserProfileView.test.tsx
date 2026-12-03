import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nProvider } from '@/lib/i18n';
import { UserProfileView, type UserProfileProps } from './UserProfileView';
import { userService, type UserProfileDto } from '@/services/user.service';
import { workspaceService } from '@/services/workspace.service';
import { seriesService, type SeriesDto } from '@/services/series.service';
import { assignmentService } from '@/services/assignment.service';
import { adminService } from '@/services/admin.service';
import { authService } from '@/services/auth.service';
import { catalogService } from '@/services/catalog.service';
import { PROFILE_COVER_PRESETS } from '@/shared/utils/profileCovers';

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
    vi.spyOn(assignmentService, 'getMyAssignments').mockResolvedValue([]);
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
  });

  it('chỉ hiện nút Lưu khi có thay đổi và Hủy trả lại giá trị cũ', async () => {
    await renderView();
    expect(screen.queryByRole('textbox', { name: /Tên hiển thị/ })).toBeNull();
    editInfo();
    expect(saveButton()).toBeNull();

    fireEvent.change(nameInput(), { target: { value: 'Tên khác' } });
    expect(saveButton()).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Hủy bỏ' }));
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
    expect(await activity.findByText('Đăng nhập thành công')).toBeVisible();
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
      ['p', 'Nhà sản xuất', 0, 'overview'],
      ['w', 'Biên kịch', 'Writer', 'my-work'],
      ['a', 'Họa sĩ', 'Artist', 'my-work'],
      ['l', 'Người điền chữ', 'Letterer', 'my-work'],
      ['e', 'Biên tập viên', 'Editor', 'overview'],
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
    vi.mocked(assignmentService.getMyAssignments).mockResolvedValue([
      {
        id: 'a1',
        seriesId: 'p',
        assigneeUserId: profile.id,
        stageName: 'Việc của tôi',
        createdAt: '2026-11-25T08:00:00Z',
      },
      {
        id: 'a2',
        seriesId: 'other',
        assigneeUserId: profile.id,
        stageName: 'Việc ngoài Studio',
        createdAt: '2026-11-25T08:00:00Z',
      },
      {
        id: 'a3',
        seriesId: 'p',
        assigneeUserId: 'another-user',
        stageName: 'Việc của người khác',
        createdAt: '2026-11-25T08:00:00Z',
      },
    ] as never);

    await renderView({}, { activeWorkspaceId: 'not-a-membership' });
    expect(await screen.findByRole('button', { name: /Studio Hai.*Nhà sản xuất/ })).toBeVisible();
    expect(seriesService.fetchSeriesList).not.toHaveBeenCalled();
    expect(assignmentService.getMyAssignments).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Studio Một.*Thành viên/ }));
    await screen.findByRole('heading', { name: 'Series p' });
    const projectList = within(screen.getByRole('region', { name: 'Dự án gần đây' }));
    fireEvent.click(projectList.getByRole('button', { name: 'Xem tất cả dự án' }));
    for (const [id, role, , route] of projects) {
      expect(projectList.getByText(role)).toBeVisible();
      expect(projectList.getByRole('link', { name: `Mở bộ truyện Series ${id}` })).toHaveAttribute(
        'href',
        `/workspaces/ws-1/series/${id}/${route}`,
      );
    }
    expect(projectList.queryByText('Series ngoài Studio')).toBeNull();
    const activity = within(screen.getByRole('region', { name: 'Hoạt động gần đây' }));
    expect(await activity.findByText('Việc của tôi')).toBeVisible();
    expect(activity.queryByText('Việc ngoài Studio')).toBeNull();
    expect(activity.queryByText('Việc của người khác')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Studio Hai/ }));
    await screen.findByText(/Chưa có bộ truyện nào trong phạm vi truy cập/);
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
  ])('%s sửa được thông tin nhưng không có mục studio', async (_name, overrides, props) => {
    await renderView(overrides, props);
    expect(nameInput()).toBeInTheDocument();
    expect(workspaceService.fetchMyWorkspaces).not.toHaveBeenCalled();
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
