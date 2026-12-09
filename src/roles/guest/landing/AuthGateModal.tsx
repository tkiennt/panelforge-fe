import React, { useEffect, useState } from 'react';
import { BookLock, Building2, Check, Library } from 'lucide-react';
import type { AuthResponse } from '@/types/auth';
import { BrandMark } from '@/shared/components/BrandMark';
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
  onLoginSuccess: (response: AuthResponse) => void;
  onRegisterSuccess: (response: AuthResponse) => void;
}

const CONTEXT: Record<PendingAction['type'], { key: string; Icon: typeof Library }> = {
  BUY_CHAPTER: { key: 'chapter', Icon: BookLock },
  UNLOCK_SERIES: { key: 'chapter', Icon: BookLock },
  BUY_STUDIO_PLAN: { key: 'studio', Icon: Building2 },
  OPEN_STUDIO: { key: 'studio', Icon: Building2 },
  LOGIN: { key: 'default', Icon: Library },
};

const BENEFITS = ['unlock', 'progress', 'library', 'studio'] as const;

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
      className='backdrop:bg-[#171717]/40 backdrop:backdrop-blur-md md:max-w-[880px]'
    >
      <div className='-mx-6 -my-5 grid md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]'>
        <aside
          className='relative hidden flex-col justify-between gap-6 overflow-hidden border-r border-stone-200/80 bg-[#FAF8F5] p-8 pb-52 md:flex'
          aria-hidden='true'
        >
          {/* Lưới chấm in mờ ở lề, gợi trang bản thảo. */}
          <div className='pointer-events-none absolute inset-0 bg-[radial-gradient(#171717_0.6px,transparent_0.6px)] [background-size:12px_12px] opacity-[0.06]' />
          <div className='relative flex items-center gap-2'>
            <BrandMark size={28} className='shrink-0' />
            <span className='font-serif text-lg font-bold text-[#171717]'>PanelForge</span>
          </div>
          <div className='relative space-y-4'>
            <span className='inline-grid size-11 place-items-center rounded-full border border-[#171717] bg-white'>
              <Icon className='w-4 h-4 text-[#171717]' />
            </span>
            <p className='font-serif text-2xl font-bold leading-snug text-[#171717]'>
              {t(`portal.auth.${context.key}.lead`)}
            </p>
            <p className='text-sm leading-relaxed text-stone-600'>
              {t(`portal.auth.${context.key}.body`)}
            </p>
            <ul className='space-y-2 pt-2 text-sm text-[#171717]'>
              {BENEFITS.map((key) => (
                <li key={key} className='flex items-start gap-2'>
                  <Check className='mt-0.5 w-4 h-4 shrink-0 text-[#F97316]' />
                  <span>{t(`portal.auth.benefits.${key}`)}</span>
                </li>
              ))}
            </ul>
          </div>
          {/* Tranh minh hoạ của dự án ở chân khung, mờ dần lên trên để chữ vẫn dễ đọc. */}
          <img
            src='/images/landing/journey-color.webp'
            alt=''
            width={647}
            height={809}
            loading='lazy'
            decoding='async'
            className='pointer-events-none absolute inset-x-0 bottom-0 h-48 w-full object-cover object-[50%_35%] [mask-image:linear-gradient(to_bottom,transparent,black_55%)]'
          />
          <p className='relative z-10 font-mono text-xs text-stone-500'>
            {t('portal.auth.footnote')}
          </p>
        </aside>

        <div className='min-w-0 p-6 sm:p-8'>
          <p className='mb-4 text-sm text-stone-600 md:hidden'>
            {t(`portal.auth.${context.key}.lead`)}
          </p>
          <Tabs
            aria-label={t('portal.auth.tabsAria')}
            value={mode}
            onChange={(id) => setMode(id as AuthGateMode)}
            items={[
              { id: 'login', label: t('nav.login'), testId: 'auth-gate-tab-login' },
              { id: 'register', label: t('nav.register'), testId: 'auth-gate-tab-register' },
            ]}
            className='mb-6'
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
