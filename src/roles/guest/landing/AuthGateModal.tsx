import React, { useEffect, useState } from 'react';
import { BookLock, Building2, Check, Library } from 'lucide-react';
import type { AuthResponse } from '@/types/auth';
import { Modal } from '@/shared/ui';
import { ReaderLogo } from '@/roles/reader/components/ReaderLogo';
import '@/roles/reader/components/reader-redesign.css';
import { LanguageSwitcher, useTranslation } from '@/lib/i18n';
import { LoginPage } from '../views/LoginPage';
import { RegisterPage } from '../views/RegisterPage';
import type { PendingAction } from './pendingAction';

export type AuthGateMode = 'login' | 'register';

interface AuthGateModalProps {
  /** null = đóng. */
  action: PendingAction | null;
  initialMode?: AuthGateMode;
  onClose: () => void;
  onLoginSuccess?: (response: AuthResponse) => void;
  onRegisterSuccess?: (response: AuthResponse) => void;
}

const CONTEXT: Record<PendingAction['type'], { key: string; Icon: typeof Library }> = {
  BUY_CHAPTER: { key: 'chapter', Icon: BookLock },
  UNLOCK_SERIES: { key: 'chapter', Icon: BookLock },
  BUY_STUDIO_PLAN: { key: 'studio', Icon: Building2 },
  OPEN_STUDIO: { key: 'studio', Icon: Building2 },
  LOGIN: { key: 'default', Icon: Library },
};

const BENEFITS = ['unlock', 'progress', 'library', 'studio'] as const;

/** Ba trang bản thảo của dự án (phác thảo → mực → màu), đặt nghiêng trên sân khấu navy. */
const COVERS = [
  '/images/landing/journey-sketch.webp',
  '/images/landing/journey-ink.webp',
  '/images/landing/journey-color.webp',
];

/**
 * Hộp đăng nhập chia đôi ngay trên trang chủ: bên trái nói rõ đăng nhập để làm gì (theo việc đang chờ),
 * bên phải là form Đăng nhập / Đăng ký có sẵn. Khách không bị đẩy sang trang khác giữa chừng.
 */
export const AuthGateModal: React.FC<AuthGateModalProps> = ({
  action,
  initialMode = 'login',
  onClose,
  onLoginSuccess,
  onRegisterSuccess,
}) => {
  const { t } = useTranslation('landing');
  const [mode, setMode] = useState<AuthGateMode>(initialMode);
  useEffect(() => {
    if (action) setMode(initialMode);
  }, [action, initialMode]);

  const context = CONTEXT[action?.type ?? 'LOGIN'];
  const { Icon } = context;

  return (
    <Modal
      isOpen={!!action}
      onClose={onClose}
      size='xl'
      title={t(`portal.auth.${context.key}.title`)}
      headerActions={<LanguageSwitcher className='shrink-0' />}
      closeLabel={t('auth.close')}
      data-testid='auth-gate-modal'
      className='pf-auth-rd backdrop:bg-black/40 md:max-w-[960px] [&>div]:p-0'
    >
      <div className='grid md:grid-cols-[minmax(0,52fr)_minmax(0,48fr)]'>
        {/* Sân khấu navy theo mẫu Redesign: logo, ba trang bản thảo nghiêng, lời mời đăng nhập theo việc đang chờ. */}
        <aside className='pf-auth-stage' aria-hidden='true'>
          <ReaderLogo variant='dark' className='pf-auth-logo' />
          <div className='pf-auth-covers'>
            {COVERS.map((src) => (
              <img key={src} src={src} alt='' width={647} height={809} decoding='async' />
            ))}
          </div>
          <div className='pf-auth-copy'>
            <span className='pf-auth-icon'>
              <Icon className='w-4 h-4' />
            </span>
            <p className='pf-auth-lead'>{t(`portal.auth.${context.key}.lead`)}</p>
            <p className='pf-auth-body'>{t(`portal.auth.${context.key}.body`)}</p>
            <ul className='pf-auth-benefits'>
              {BENEFITS.map((key) => (
                <li key={key}>
                  <Check className='w-4 h-4 shrink-0' />
                  <span>{t(`portal.auth.benefits.${key}`)}</span>
                </li>
              ))}
            </ul>
            <p className='pf-auth-footnote'>{t('portal.auth.footnote')}</p>
          </div>
        </aside>

        <div className='pf-auth-panel'>
          <p className='mb-4 text-sm text-studio-ink-muted md:hidden'>
            {t(`portal.auth.${context.key}.lead`)}
          </p>
          <div className='pf-auth-segment' role='group' aria-label={t('portal.auth.tabsAria')}>
            {(['login', 'register'] as const).map((id) => (
              <button
                key={id}
                type='button'
                aria-pressed={mode === id}
                data-testid={`auth-gate-tab-${id}`}
                onClick={() => setMode(id)}
              >
                {t(id === 'login' ? 'nav.login' : 'nav.register')}
              </button>
            ))}
          </div>
          {mode === 'login' ? (
            <LoginPage
              hideBrand
              onLoginSuccess={onLoginSuccess}
              onSwitchMode={() => setMode('register')}
            />
          ) : (
            <RegisterPage
              hideBrand
              onRegisterSuccess={onRegisterSuccess}
              onSwitchMode={() => setMode('login')}
            />
          )}
        </div>
      </div>
    </Modal>
  );
};
