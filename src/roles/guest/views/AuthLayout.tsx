import React, { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { AuthResponse } from '@/types/auth';
import { AuthGateModal } from '../landing/AuthGateModal';
import { LandingPageView } from './LandingPageView';
import { safeRedirectTarget } from '../redirectTarget';

export interface AuthLayoutProps {
  mode: 'login' | 'register';
  /** `redirect`: trang khách đang xem trước khi bị đưa tới đăng nhập (đã kiểm là đường dẫn nội bộ). */
  onLoginSuccess?: (response: AuthResponse, redirect?: string) => void;
  onRegisterSuccess?: (response: AuthResponse, redirect?: string) => void;
  /**
   * Trang nằm sau hộp đăng nhập. Mặc định là landing page; `null` khi route đã tự vẽ trang nền
   * (vd /login nằm trong khung độc giả và hiện trang chủ đọc truyện phía sau).
   */
  backdrop?: React.ReactNode;
}

const LOGIN_ACTION = { type: 'LOGIN' } as const;

export const AuthLayout: React.FC<AuthLayoutProps> = ({
  mode,
  onLoginSuccess,
  onRegisterSuccess,
  backdrop = <LandingPageView />,
}) => {
  const location = useLocation();
  const navigate = useNavigate();

  // Đóng dialog. Có ?redirect nghĩa là bị đẩy tới đây từ trang cần đăng nhập (hết phiên / đăng xuất):
  // quay lại (-1) sẽ gặp đúng trang đó và bị đẩy về /login lần nữa → vòng lặp. Khi đó về trang công khai.
  const redirect = safeRedirectTarget(new URLSearchParams(location.search).get('redirect'));

  const handleClose = useCallback(() => {
    if (redirect) {
      // Thư viện, Ví, Thông báo, Hồ sơ nằm dưới /catalog nhưng cần đăng nhập: quay lại đó sẽ bị đẩy về /login.
      const isPublic =
        /^\/(catalog|preview)(\/|$|\?)/.test(redirect) &&
        !/^\/catalog\/(library|wallet|notifications|profile)(\/|$|\?)/.test(redirect);
      navigate(isPublic ? redirect : '/', { replace: true });
    } else if (window.history.state && window.history.state.idx > 0) {
      navigate(-1);
    } else {
      navigate('/', { replace: true });
    }
  }, [navigate, redirect]);

  const dialog = (
    <AuthGateModal
      action={LOGIN_ACTION}
      initialMode={mode}
      onClose={handleClose}
      onLoginSuccess={onLoginSuccess && ((res) => onLoginSuccess(res, redirect))}
      onRegisterSuccess={onRegisterSuccess && ((res) => onRegisterSuccess(res, redirect))}
    />
  );

  if (backdrop === null) return dialog;

  return (
    <div className='relative min-h-screen w-full overflow-hidden'>
      <div
        className='absolute inset-0 z-0 select-none overflow-y-auto pointer-events-none'
        aria-hidden='true'
        tabIndex={-1}
      >
        {backdrop}
      </div>
      {dialog}
    </div>
  );
};
