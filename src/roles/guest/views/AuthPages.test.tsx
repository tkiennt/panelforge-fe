import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { LoginPage } from './LoginPage';
import { RegisterPage } from './RegisterPage';
import { AuthLayout } from './AuthLayout';
import { authService } from '@/services/auth.service';

// Mock Firebase module
vi.mock('@/config/firebase', () => ({
  signInWithPopup: vi.fn(),
  auth: {},
  googleProvider: {},
}));

// Mock authService
vi.mock('@/services/auth.service', () => ({
  authService: {
    login: vi.fn(),
    register: vi.fn(),
    verifyEmail: vi.fn(),
    resendVerification: vi.fn(),
    verifyTwoFactor: vi.fn(),
    forgotPassword: vi.fn(),
    resetPassword: vi.fn(),
    externalLogin: vi.fn(),
    getLandingContext: vi.fn().mockResolvedValue({ suggestedLanding: 'YourWorkspaces' }),
  },
}));

describe('AuthLayout (unified AuthGateModal)', () => {
  beforeEach(() => {
    localStorage.setItem('panelforge_lang', 'vi');
  });

  it('render modal đăng nhập thống nhất với role="dialog", aria-modal="true" và tab Đăng nhập / Đăng ký', () => {
    render(
      <MemoryRouter>
        <AuthLayout mode='login' />
      </MemoryRouter>,
    );

    const dialog = screen.getByTestId('auth-gate-modal');
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAttribute('role', 'dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('button', { name: 'Đóng' })).toBeInTheDocument();
    expect(screen.getByTestId('auth-gate-tab-login')).toBeInTheDocument();
    expect(screen.getByTestId('auth-gate-tab-register')).toBeInTheDocument();
  });

  it('đóng dialog khi bấm nút đóng (X)', async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/', '/login']} initialIndex={1}>
        <Routes>
          <Route path='/' element={<div>Trang chủ Landing</div>} />
          <Route path='/login' element={<AuthLayout mode='login' />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('auth-gate-modal')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Đóng' }));
    expect(screen.getByText('Trang chủ Landing')).toBeInTheDocument();
  });

  it('đóng dialog khi bấm phím Escape', () => {
    render(
      <MemoryRouter initialEntries={['/', '/login']} initialIndex={1}>
        <Routes>
          <Route path='/' element={<div>Trang chủ Landing</div>} />
          <Route path='/login' element={<AuthLayout mode='login' />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('auth-gate-modal')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });
    expect(screen.getByText('Trang chủ Landing')).toBeInTheDocument();
  });

  it('truy cập URL trực tiếp rồi đóng thì về "/"', async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/login']} initialIndex={0}>
        <Routes>
          <Route path='/' element={<div>Trang chủ Landing</div>} />
          <Route path='/login' element={<AuthLayout mode='login' />} />
        </Routes>
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: 'Đóng' }));
    expect(screen.getByText('Trang chủ Landing')).toBeInTheDocument();
  });

  it('click trong modal không đóng dialog; click vào backdrop (<dialog>) thì đóng', async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/', '/login']} initialIndex={1}>
        <Routes>
          <Route path='/' element={<div>Trang chủ Landing</div>} />
          <Route path='/login' element={<AuthLayout mode='login' />} />
        </Routes>
      </MemoryRouter>,
    );

    await user.click(screen.getByTestId('auth-gate-tab-register'));
    expect(screen.getByTestId('auth-gate-modal')).toBeInTheDocument();

    fireEvent.mouseDown(screen.getByTestId('auth-gate-modal'));
    expect(screen.getByText('Trang chủ Landing')).toBeInTheDocument();
  });
});

describe('LoginPage Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('hết phiên thì hộp đăng nhập nói lý do một lần', () => {
    sessionStorage.setItem('pf_session_expired', '1');
    const { unmount } = render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/hết hạn|expired/i);
    expect(sessionStorage.getItem('pf_session_expired')).toBeNull();
    unmount();

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('hiển thị đầy đủ form đăng nhập với đúng autocomplete và nhãn hiển thị', () => {
    const { container } = render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    const title = screen.getByRole('heading', { name: /Chào mừng.*trở lại/i });
    expect(title).toBeInTheDocument();
    expect(title).toHaveAttribute('id', 'auth-dialog-title');
    expect(
      screen.getByText('Đọc tiếp truyện đang theo dõi, hoặc quay lại làm việc cùng studio.'),
    ).toBeInTheDocument();

    const emailInput = container.querySelector('#login-email') as HTMLInputElement;
    expect(emailInput).toHaveAttribute('type', 'email');
    expect(emailInput).toHaveAttribute('autocomplete', 'username');

    const passwordInput = container.querySelector('#login-password') as HTMLInputElement;
    expect(passwordInput).toHaveAttribute('autocomplete', 'current-password');

    // Nút hiện/ẩn mật khẩu có aria-label
    const toggleBtn = screen.getByRole('button', { name: /Hiện mật khẩu/i });
    expect(toggleBtn).toBeInTheDocument();

    expect(screen.getByRole('button', { name: 'Đăng nhập' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Tiếp tục với Google/i })).toBeInTheDocument();
    expect(screen.getByText(/Chưa có tài khoản\?/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Tạo tài khoản/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kích hoạt tài khoản' })).toBeInTheDocument();
  });

  it('chuyển đổi ẩn/hiện mật khẩu khi nhấn nút mắt', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    const passwordInput = container.querySelector('#login-password') as HTMLInputElement;
    expect(passwordInput).toHaveAttribute('type', 'password');

    const toggleBtn = screen.getByRole('button', { name: /Hiện mật khẩu/i });
    await user.click(toggleBtn);
    expect(passwordInput).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: /Ẩn mật khẩu/i })).toBeInTheDocument();
  });

  it('hiển thị lỗi server trong role="alert" khi đăng nhập thất bại', async () => {
    const user = userEvent.setup();
    vi.mocked(authService.login).mockRejectedValueOnce(new Error('Sai tài khoản hoặc mật khẩu'));

    const { container } = render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    await user.type(
      container.querySelector('#login-email') as HTMLInputElement,
      'artist@studio.com',
    );
    await user.type(container.querySelector('#login-password') as HTMLInputElement, 'WrongPass123');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Sai tài khoản hoặc mật khẩu');
  });

  it('chuyển sang bước 2FA khi backend yêu cầu requiresTwoFactor', async () => {
    const user = userEvent.setup();
    vi.mocked(authService.login).mockResolvedValueOnce({
      requiresTwoFactor: true,
      twoFactorEmail: 'producer@panelforge.com',
    });

    const { container } = render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    await user.type(
      container.querySelector('#login-email') as HTMLInputElement,
      'producer@panelforge.com',
    );
    await user.type(container.querySelector('#login-password') as HTMLInputElement, 'Bnt123#');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(await screen.findByText('Xác thực hai bước (2FA)')).toBeInTheDocument();
    expect(screen.getByLabelText(/Mã xác thực 6 chữ số/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Vào Studio/i })).toBeInTheDocument();
  });

  it('cho đăng nhập bằng mã khôi phục khi mất điện thoại', async () => {
    const user = userEvent.setup();
    vi.mocked(authService.login).mockResolvedValueOnce({
      requiresTwoFactor: true,
      twoFactorEmail: 'producer@panelforge.com',
    });
    // Dừng ở lỗi để test không đi tiếp sang luồng điều hướng sau đăng nhập
    vi.mocked(authService.verifyTwoFactor).mockRejectedValueOnce(new Error('stop'));

    const { container } = render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );
    await user.type(
      container.querySelector('#login-email') as HTMLInputElement,
      'producer@panelforge.com',
    );
    await user.type(container.querySelector('#login-password') as HTMLInputElement, 'Bnt123#');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    await user.click(await screen.findByRole('button', { name: /Dùng mã khôi phục/i }));
    const input = screen.getByLabelText('Mã khôi phục');
    await user.type(input, 'abcde fghjk');
    expect(input).toHaveValue('ABCDEFGHJK');
    await user.click(screen.getByRole('button', { name: /Vào Studio/i }));

    expect(authService.verifyTwoFactor).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'ABCDEFGHJK', email: 'producer@panelforge.com' }),
    );
  });
});

describe('RegisterPage Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('hiển thị đầy đủ form đăng ký theo đúng API yêu cầu và checklist mật khẩu', () => {
    const { container } = render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );

    const title = screen.getByRole('heading', { name: /Bắt đầu câu chuyện.*mới/i });
    expect(title).toBeInTheDocument();
    expect(title).toHaveAttribute('id', 'auth-dialog-title');
    expect(
      screen.getByText('Một tài khoản để đọc truyện và cộng tác cùng studio.'),
    ).toBeInTheDocument();

    const fullNameInput = container.querySelector('#register-fullname') as HTMLInputElement;
    expect(fullNameInput).toHaveAttribute('autocomplete', 'name');

    const emailInput = container.querySelector('#register-email') as HTMLInputElement;
    expect(emailInput).toHaveAttribute('autocomplete', 'email');

    const passwordInput = container.querySelector('#register-password') as HTMLInputElement;
    expect(passwordInput).toHaveAttribute('autocomplete', 'new-password');

    const confirmPasswordInput = container.querySelector(
      '#register-confirm-password',
    ) as HTMLInputElement;
    expect(confirmPasswordInput).toHaveAttribute('autocomplete', 'new-password');

    // Checklist mật khẩu
    expect(screen.getByText('Ít nhất 6 ký tự')).toBeInTheDocument();
    expect(screen.getByText('Ít nhất 1 chữ cái viết hoa (A-Z)')).toBeInTheDocument();
    expect(screen.getByText(/Ít nhất 1 ký tự đặc biệt/i)).toBeInTheDocument();
  });

  it('báo lỗi lệch mật khẩu xác nhận ngay khi blur', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );

    const passwordInput = container.querySelector('#register-password') as HTMLInputElement;
    const confirmPasswordInput = container.querySelector(
      '#register-confirm-password',
    ) as HTMLInputElement;

    await user.type(passwordInput, 'ValidPass@123');
    await user.type(confirmPasswordInput, 'MismatchPass@999');
    await user.tab(); // trigger blur

    expect(await screen.findByText('Mật khẩu xác nhận không khớp.')).toBeInTheDocument();
  });

  it('chuyển sang trạng thái "Kiểm tra email để kích hoạt" khi đăng ký thành công', async () => {
    const user = userEvent.setup();
    vi.mocked(authService.register).mockResolvedValueOnce({
      message: 'Mã PIN 6 số đã được gửi tới email.',
    });

    const { container } = render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );

    await user.type(
      container.querySelector('#register-fullname') as HTMLInputElement,
      'Eiichiro Oda',
    );
    await user.type(
      container.querySelector('#register-email') as HTMLInputElement,
      'oda@studio.com',
    );
    await user.type(
      container.querySelector('#register-password') as HTMLInputElement,
      'Manga@2026',
    );
    await user.type(
      container.querySelector('#register-confirm-password') as HTMLInputElement,
      'Manga@2026',
    );

    await user.click(screen.getByRole('button', { name: 'Đăng ký tài khoản' }));

    expect(await screen.findByText('Kiểm tra email để kích hoạt')).toBeInTheDocument();
    expect(container.querySelector('#register-pin')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Xác thực/i })).toBeInTheDocument();
  });

  it('plan 40 A+: xác thực xong, Độc giả (PublicCatalog) vào /start', async () => {
    const user = userEvent.setup();
    vi.mocked(authService.register).mockResolvedValueOnce({ message: 'ok' });
    vi.mocked(authService.verifyEmail).mockResolvedValueOnce({
      user: { id: 'u-new', fullName: 'Người Mới', email: 'new@studio.com', role: 'User' },
    } as never);
    vi.mocked(authService.getLandingContext).mockResolvedValueOnce({
      suggestedLanding: 'PublicCatalog',
    } as never);

    const { container } = render(
      <MemoryRouter initialEntries={['/register']}>
        <Routes>
          <Route path='/register' element={<RegisterPage />} />
          <Route path='/start' element={<p>start-screen</p>} />
        </Routes>
      </MemoryRouter>,
    );
    const q = (sel: string) => container.querySelector(sel) as HTMLInputElement;
    await user.type(q('#register-fullname'), 'Người Mới');
    await user.type(q('#register-email'), 'new@studio.com');
    await user.type(q('#register-password'), 'Manga@2026');
    await user.type(q('#register-confirm-password'), 'Manga@2026');
    await user.click(screen.getByRole('button', { name: 'Đăng ký tài khoản' }));
    await user.type(await waitFor(() => q('#register-pin')), '123456');
    await user.click(screen.getByRole('button', { name: /Xác thực/i }));

    expect(await screen.findByText('start-screen')).toBeInTheDocument();
  });
});
