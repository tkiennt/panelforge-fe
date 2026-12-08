import React, { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { AuthResponse } from '@/types/auth';
import { AuthGateModal } from '../landing/AuthGateModal';
import { LandingPageView } from './LandingPageView';

export interface AuthLayoutProps {
  mode: 'login' | 'register';
  onLoginSuccess?: (response: AuthResponse) => void;
  onRegisterSuccess?: (response: AuthResponse) => void;
}

const LOGIN_ACTION = { type: 'LOGIN' } as const;

export const AuthLayout: React.FC<AuthLayoutProps> = ({
  mode,
  onLoginSuccess,
  onRegisterSuccess,
}) => {
  const location = useLocation();
  const navigate = useNavigate();

  // Đóng dialog. Có ?redirect nghĩa là bị đẩy tới đây từ trang cần đăng nhập (hết phiên / đăng xuất):
  // quay lại (-1) sẽ gặp đúng trang đó và bị đẩy về /login lần nữa → vòng lặp. Khi đó về trang công khai.
  const handleClose = useCallback(() => {
    const redirect = new URLSearchParams(location.search).get('redirect');
    if (redirect) {
      const isPublic = /^\/(catalog|preview)(\/|$|\?)/.test(redirect);
      navigate(isPublic ? redirect : '/', { replace: true });
    } else if (window.history.state && window.history.state.idx > 0) {
      navigate(-1);
    } else {
      navigate('/', { replace: true });
    }
  }, [navigate, location.search]);

  return (
    <div className='relative min-h-screen w-full overflow-hidden'>
      <div
        className='absolute inset-0 z-0 select-none overflow-y-auto pointer-events-none'
        aria-hidden='true'
        tabIndex={-1}
      >
        <LandingPageView />
      </div>

      <AuthGateModal
        action={LOGIN_ACTION}
        initialMode={mode}
        onClose={handleClose}
        onLoginSuccess={onLoginSuccess}
        onRegisterSuccess={onRegisterSuccess}
      />
    </div>
  );
};
