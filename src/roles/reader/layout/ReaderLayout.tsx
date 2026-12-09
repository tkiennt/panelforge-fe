import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { MotionConfig, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  Bell,
  BookOpen,
  Building2,
  Library,
  LogOut,
  UserRound,
  Wallet,
} from 'lucide-react';
import { workspaceService } from '@/services/workspace.service';
import { useTranslation } from '@/lib/i18n';
import { ReaderInterfaceLanguage } from '../components/ReaderLanguagePicker';
import type { ReaderContextValue } from './readerContext';
import '../components/catalog-banner.css';

interface ReaderLayoutProps {
  /** Đã đăng nhập: tên hiển thị trên header. */
  userName?: string;
  /** Khách: mở trang đăng nhập. */
  onLogin?: () => void;
  onLogout?: () => void;
  /** Chỉ thành viên Studio mới có lối quay lại Studio; độc giả không thấy. */
  onBackToStudio?: () => void;
}

const navClass = ({ isActive }: { isActive: boolean }) =>
  `inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold transition-colors active:translate-y-px focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:outline-offset-2 disabled:opacity-45 sm:px-3 ${
    isActive
      ? 'bg-studio-accent-hover text-paper-canvas'
      : 'text-stone-300 hover:bg-white/10 hover:text-paper-canvas'
  }`;

/** Khung marketplace của độc giả: mọi trang dưới `/catalog`, không có thành phần Studio. */
export const ReaderLayout: React.FC<ReaderLayoutProps> = ({
  userName,
  onLogin,
  onLogout,
  onBackToStudio,
}) => {
  const { t } = useTranslation();
  const reducedMotion = useReducedMotion();
  const { pathname } = useLocation();
  // `/` cũng hiển thị trang chủ catalog (gộp tuyến), nên dùng chung header catalog.
  const catalogIndex = pathname === '/' || pathname === '/catalog' || pathname === '/catalog/';
  const [catalogHeader, setCatalogHeader] = useState<HTMLDivElement | null>(null);
  // Lời mời vào Studio đang chờ: đếm lại mỗi lần đổi trang để huy hiệu khớp sau khi nhận / từ chối.
  const [inviteCount, setInviteCount] = useState(0);
  useEffect(() => {
    if (!userName) return;
    let active = true;
    workspaceService
      .getPendingInvitations()
      .then((list) => active && setInviteCount(list?.length ?? 0))
      // Chỉ là huy hiệu đếm: lỗi thì ẩn số, trang Thông báo tự báo lỗi khi mở.
      .catch(() => active && setInviteCount(0));
    return () => {
      active = false;
    };
  }, [userName, pathname]);
  const shownInviteCount = userName ? inviteCount : 0;

  return (
    <div className='flex min-h-screen flex-col bg-studio-paper-warm text-studio-ink'>
      <header
        className={
          catalogIndex
            ? 'pf-reader-header'
            : 'sticky top-0 z-30 h-14 border-b border-white/10 bg-ink-black text-paper-canvas'
        }
      >
        <div
          className={
            catalogIndex
              ? 'pf-reader-header-inner pf-reader-frame'
              : 'mx-auto flex h-full max-w-7xl items-center gap-1.5 px-4 sm:gap-2 sm:px-6'
          }
        >
          {onBackToStudio && (
            <button
              type='button'
              onClick={onBackToStudio}
              className='inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-white/15 px-3 text-xs font-semibold text-stone-200 transition-colors hover:bg-white/10 hover:text-paper-canvas active:translate-y-px focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:outline-offset-2 disabled:opacity-45'
            >
              <ArrowLeft className='w-4 h-4' aria-hidden='true' />
              <span className='max-sm:sr-only'>{t('workspace.reader.layout.backToStudio')}</span>
            </button>
          )}
          <Link
            to='/catalog'
            className='flex shrink-0 items-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:outline-offset-2'
            aria-label={t('workspace.reader.layout.homeLink')}
          >
            <span className='pf-reader-logo grid size-8 place-items-center rounded-lg bg-studio-accent-hover text-paper-canvas'>
              <BookOpen className='w-4 h-4' aria-hidden='true' />
            </span>
            <span
              className={
                catalogIndex
                  ? 'pf-reader-brand'
                  : 'hidden font-serif text-lg font-bold tracking-tight text-paper-canvas sm:inline'
              }
            >
              PanelForge
            </span>
          </Link>

          {catalogIndex && <div ref={setCatalogHeader} className='pf-reader-header-slot' />}

          <nav
            aria-label={t('workspace.reader.layout.mainNav')}
            className={
              catalogIndex
                ? 'pf-reader-account'
                : 'ml-auto flex min-w-0 items-center gap-0.5 overflow-x-auto [scrollbar-width:none] sm:gap-1'
            }
          >
            {!catalogIndex && (
              <NavLink to='/catalog' end className={navClass}>
                <BookOpen className='w-4 h-4' aria-hidden='true' />
                <span className='max-sm:sr-only'>{t('workspace.reader.layout.navCatalog')}</span>
              </NavLink>
            )}
            <NavLink to='/catalog/pricing' className={navClass}>
              <Building2 className='w-4 h-4' aria-hidden='true' />
              <span className='max-sm:sr-only'>{t('workspace.reader.layout.navPricing')}</span>
            </NavLink>
            {userName && (
              <>
                <NavLink to='/catalog/library' className={navClass}>
                  <Library className='w-4 h-4' aria-hidden='true' />
                  <span className='max-sm:sr-only'>{t('workspace.reader.layout.navLibrary')}</span>
                </NavLink>
                <NavLink to='/catalog/wallet' className={navClass}>
                  <Wallet className='w-4 h-4' aria-hidden='true' />
                  <span className='max-sm:sr-only'>{t('workspace.reader.layout.navWallet')}</span>
                </NavLink>
                <NavLink to='/catalog/notifications' className={navClass}>
                  <Bell className='w-4 h-4' aria-hidden='true' />
                  <span className='max-sm:sr-only'>
                    {t('workspace.reader.layout.navNotifications')}
                  </span>
                  {shownInviteCount > 0 && (
                    <span
                      className='rounded-full bg-studio-accent-hover px-1.5 font-mono text-xs font-bold text-paper-canvas tabular-nums'
                      aria-label={t('workspace.reader.layout.pendingInvites', {
                        count: shownInviteCount,
                      })}
                    >
                      {shownInviteCount}
                    </span>
                  )}
                </NavLink>
                <NavLink to='/catalog/profile' className={navClass} title={userName}>
                  <UserRound className='w-4 h-4' aria-hidden='true' />
                  <span className='max-w-32 truncate max-sm:sr-only'>{userName}</span>
                </NavLink>
              </>
            )}
          </nav>

          <ReaderInterfaceLanguage />

          {userName
            ? onLogout && (
                <button
                  type='button'
                  onClick={onLogout}
                  className='grid size-9 shrink-0 place-items-center rounded-full border border-white/15 text-stone-300 transition-colors hover:bg-white/10 hover:text-paper-canvas active:translate-y-px focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:outline-offset-2 disabled:opacity-45'
                  title={t('workspace.reader.layout.logout')}
                  aria-label={t('workspace.reader.layout.logout')}
                >
                  <LogOut className='w-4 h-4' aria-hidden='true' />
                </button>
              )
            : onLogin && (
                <button
                  type='button'
                  onClick={onLogin}
                  className='btn-cta-primary shrink-0 rounded-full px-4 py-2 text-xs font-semibold active:translate-y-px focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:outline-offset-2 disabled:opacity-45'
                >
                  {t('workspace.reader.layout.login')}
                </button>
              )}
        </div>
      </header>

      {/* Hiệu ứng reader: tắt chuyển động khi hệ điều hành bật giảm chuyển động. */}
      <MotionConfig reducedMotion='user'>
        <motion.div
          key={pathname}
          className='flex flex-1 flex-col'
          initial={catalogIndex || reducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
        >
          <Outlet
            context={
              {
                isSignedIn: !!userName,
                requestLogin: onLogin ?? (() => undefined),
                catalogHeader,
              } satisfies ReaderContextValue
            }
          />
        </motion.div>
      </MotionConfig>
    </div>
  );
};
