import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { UserProfileView, type UserProfileProps } from './UserProfileView';
import { userService, type UserProfileDto } from '@/services/user.service';
import { workspaceService } from '@/services/workspace.service';

const profile: UserProfileDto = {
  id: 'user-001',
  username: 'Nguyễn Đắc Thắng',
  email: 'thang@example.com',
  avatar: 'https://example.com/avatar.jpg',
  phoneNumber: '+84901234567',
  isActive: true,
  role: 'User',
  createdAt: '2026-02-01T00:00:00Z',
  preferredReadingLanguage: null,
};

const renderView = async (
  overrides: Partial<UserProfileDto> = {},
  props: Partial<UserProfileProps> = {},
) => {
  vi.spyOn(userService, 'getMyProfile').mockResolvedValue({ ...profile, ...overrides });
  render(
    <MemoryRouter>
      <UserProfileView onLogout={vi.fn()} {...props} />
    </MemoryRouter>,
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
    vi.spyOn(userService, 'updateReadingLanguage').mockImplementation(async (code) => code);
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

  it('xoá số điện thoại thì gửi chuỗi rỗng và không gọi API ngôn ngữ', async () => {
    await renderView();
    fireEvent.change(phoneInput(), { target: { value: '' } });
    fireEvent.click(saveButton()!);

    await waitFor(() => expect(saveButton()).toBeNull());
    expect(userService.updateProfile).toHaveBeenCalledWith('user-001', {
      username: profile.username,
      phoneNumber: '',
      avatar: profile.avatar,
    });
    expect(userService.updateReadingLanguage).not.toHaveBeenCalled();
  });

  it('chỉ đổi ngôn ngữ đọc thì chỉ lưu ngôn ngữ, và trình đọc nhận được', async () => {
    await renderView();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'en' } });
    fireEvent.click(saveButton()!);

    await waitFor(() => expect(saveButton()).toBeNull());
    expect(userService.updateReadingLanguage).toHaveBeenCalledWith('en');
    expect(localStorage.getItem('preferred_reading_language')).toBe('en');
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
    expect(screen.queryByRole('button', { name: 'Đổi ảnh bìa' })).toBeNull();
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
