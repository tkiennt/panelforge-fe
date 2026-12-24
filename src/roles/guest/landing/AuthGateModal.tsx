import React, { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import type { AuthResponse } from '@/types/auth';
import { AuthBrand } from './AuthBrand';
import { ForgeSparks } from './ForgeSparks';
import { InkUnderline } from './homepage/Ink';
import forge from './art/forge.webp';
import { Modal, Tabs } from '@/shared/ui';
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

const CONTEXT: Record<PendingAction['type'], string> = {
  BUY_CHAPTER: 'chapter',
  UNLOCK_SERIES: 'chapter',
  BUY_STUDIO_PLAN: 'studio',
  OPEN_STUDIO: 'studio',
  LOGIN: 'default',
};

const BENEFITS = ['unlock', 'progress', 'library', 'studio'] as const;

function ForgeScene() {
  return (
    <span className='auth-scene' aria-hidden='true'>
      <img src={forge} alt='' />
      <ForgeSparks />
    </span>
  );
}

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

  // Mặc định trình duyệt chọn nút ngôn ngữ đầu tiên; đưa về phần form, không mở bàn phím điện thoại.
  const contentRef = useRef<HTMLDivElement>(null);

  const context = CONTEXT[action?.type ?? 'LOGIN'];

  return (
    <Modal
      isOpen={!!action}
      initialFocusRef={contentRef}
      onClose={onClose}
      size='xl'
      title={
        <>
          <span className='sr-only'>{t(`portal.auth.${context}.title`)}</span>
          <span aria-hidden='true'>
            <AuthBrand />
          </span>
        </>
      }
      headerActions={<LanguageSwitcher className='auth-language' />}
      closeLabel={t('auth.close')}
      data-testid='auth-gate-modal'
      className='pf-auth-dialog'
    >
      <div className='auth-columns'>
        <aside aria-hidden='true'>
          <p className='auth-lead'>{t(`portal.auth.${context}.lead`)}</p>
          <p>{t(`portal.auth.${context}.body`)}</p>
          {context !== 'default' && (
            <ul>
              {BENEFITS.map((key) => (
                <li key={key}>
                  <Check size={18} strokeWidth={3} />
                  <span>{t(`portal.auth.benefits.${key}`)}</span>
                </li>
              ))}
            </ul>
          )}
          <div className='auth-forge'>
            <p className='auth-note'>{t('portal.auth.footnote')}</p>
            <ForgeScene />
          </div>
        </aside>
        <div className='auth-content' ref={contentRef} tabIndex={-1}>
          <p className='auth-mobile-lead'>
            {t(`portal.auth.${context}.lead`)}
            <ForgeScene />
          </p>
          <Tabs
            aria-label={t('portal.auth.tabsAria')}
            value={mode}
            onChange={(id) => setMode(id as AuthGateMode)}
            items={[
              {
                id: 'login',
                label: (
                  <>
                    {t('nav.login')}
                    <InkUnderline />
                  </>
                ),
                testId: 'auth-gate-tab-login',
              },
              {
                id: 'register',
                label: (
                  <>
                    {t('nav.register')}
                    <InkUnderline />
                  </>
                ),
                testId: 'auth-gate-tab-register',
              },
            ]}
            className='auth-tabs'
          />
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
