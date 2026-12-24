import React, { useCallback, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { AuthResponse } from '@/types/auth';
import { AuthGateModal } from '../landing/AuthGateModal';
import { PenTool, Search } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { AuthBrand } from '../landing/AuthBrand';
import { InkBrush, InkFrame } from '../landing/homepage/Ink';
import artist from '../landing/homepage/art/artist.webp';
import flight from '../landing/homepage/art/flight.webp';
import { safeRedirectTarget } from '../redirectTarget';

export interface AuthLayoutProps {
  mode: 'login' | 'register';
  /** `redirect`: trang khách đang xem trước khi bị đưa tới đăng nhập (đã kiểm là đường dẫn nội bộ). */
  onLoginSuccess?: (response: AuthResponse, redirect?: string) => void;
  onRegisterSuccess?: (response: AuthResponse, redirect?: string) => void;
}

const LOGIN_ACTION = { type: 'LOGIN' } as const;

function AuthBackdrop() {
  const { t } = useTranslation('landing');
  return (
    <div className='pf-auth-backdrop' aria-hidden='true' inert>
      <div className='auth-bar'>
        <AuthBrand />
        <span>{t('home.explore')}</span>
        <span>{t('home.rank')}</span>
        <span>{t('home.pricing')}</span>
        <span className='auth-search'>
          <InkFrame shape='wide' />
          <Search size={18} />
          {t('home.search')}
        </span>
        <span>{t('nav.login')}</span>
        <span className='auth-studio'>
          <InkBrush tone='ink' compact />
          <PenTool size={18} />
          {t('home.studio')}
        </span>
      </div>
      <img className='auth-page' src={flight} alt='' />
      <img className='auth-artist' src={artist} alt='' />
    </div>
  );
}

export const AuthLayout: React.FC<AuthLayoutProps> = ({
  mode,
  onLoginSuccess,
  onRegisterSuccess,
}) => {
  const { t } = useTranslation('landing');
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const previousTitle = document.title;
    document.title = t('pageTitle');
    return () => {
      document.title = previousTitle;
    };
  }, [t]);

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

  return (
    <>
      <AuthBackdrop />

      <AuthGateModal
        action={LOGIN_ACTION}
        initialMode={mode}
        onClose={handleClose}
        onLoginSuccess={onLoginSuccess && ((res) => onLoginSuccess(res, redirect))}
        onRegisterSuccess={onRegisterSuccess && ((res) => onRegisterSuccess(res, redirect))}
      />
    </>
  );
};
