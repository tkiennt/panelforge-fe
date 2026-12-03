import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/lib/i18n';
import { UserProfileView, type UserProfileProps } from './UserProfileView';
import { userService, type UserProfileDto } from '@/services/user.service';
import { workspaceService } from '@/services/workspace.service';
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
    <I18nProvider>
      <MemoryRouter>
        <UserProfileView onLogout={vi.fn()} {...props} />
      </MemoryRouter>
    </I18nProvider>,
  );
  await screen.findByRole('heading', { level: 1, name: profile.username });
};

const nameInput = () => screen.getByRole('textbox', { name: /Tên hiển thị/ });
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
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([
      { id: 'ws-1', name: 'Studio Một', isOwner: false, currentUserRole: 'ARTIST' },
    ] as never);
  });

  it('chỉ hiện nút Lưu khi có thay đổi và Hủy trả lại giá trị cũ', async () => {
    await renderView();
    expect(saveButton()).toBeNull();

    fireEvent.change(nameInput(), { target: { value: 'Tên khác' } });
    expect(saveButton()).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Hủy bỏ' }));
    expect(nameInput()).toHaveValue(profile.username);
    expect(saveButton()).toBeNull();
  });

  it('xoá số điện thoại thì gửi chuỗi rỗng', async () => {
    await renderView();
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
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'en' } });
    expect(screen.getByText('Thông tin cá nhân')).toBeInTheDocument();
    fireEvent.click(saveButton()!);

    expect(await screen.findByText('Personal information')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    expect(userService.updateProfile).not.toHaveBeenCalled();
  });

  it('báo lỗi tại ô và đưa con trỏ về ô sai đầu tiên', async () => {
    await renderView();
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
    expect(workspaceService.getMyWorkspaces).not.toHaveBeenCalled();
  });

  it('thành viên studio thấy danh sách studio', async () => {
    await renderView();
    expect(await screen.findByText('Studio Một')).toBeInTheDocument();
  });

  it.each([
    ['Publisher', { role: 'Publisher' }, {}],
    ['Độc giả', {}, { variant: 'reader' as const }],
  ])('%s sửa được thông tin nhưng không có mục studio', async (_name, overrides, props) => {
    await renderView(overrides, props);
    expect(nameInput()).toBeInTheDocument();
    expect(workspaceService.getMyWorkspaces).not.toHaveBeenCalled();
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
      <MemoryRouter>
        <UserProfileView onLogout={vi.fn()} />
      </MemoryRouter>,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Mất kết nối');
    expect(screen.queryByRole('textbox')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(profile.username);
  });
});
