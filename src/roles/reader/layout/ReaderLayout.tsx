import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { MotionConfig, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  Bell,
  BookOpen,
  Building2,
  Compass,
  Library,
  LogIn,
  LogOut,
  Search,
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
  `inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors active:translate-y-px focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:outline-offset-2 ${
    isActive
      ? 'bg-studio-accent-hover text-paper-canvas'
      : 'text-stone-300 hover:bg-white/10 hover:text-paper-canvas'
  }`;

const tabClass = (active: boolean) =>
  `flex min-h-11 flex-col items-center justify-center gap-0.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:-outline-offset-2 ${
    active ? 'text-studio-accent-hover' : 'text-studio-ink-muted hover:text-studio-ink'
  }`;

const OWN_PAGES = [
  '/catalog/library',
  '/catalog/wallet',
  '/catalog/profile',
  '/catalog/pricing',
  '/catalog/notifications',
];

/** Khung marketplace của độc giả: mọi trang dưới `/catalog`, không có thành phần Studio. */
export const ReaderLayout: React.FC<ReaderLayoutProps> = ({
  userName,
  onLogin,
  onLogout,
  onBackToStudio,
}) => {
  const { t } = useTranslation();
  const reducedMotion = useReducedMotion();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();
  const catalogIndex = pathname === '/' || pathname === '/catalog' || pathname === '/catalog/';
  const browsingCatalog = !OWN_PAGES.some((p) => pathname.startsWith(p));
  const urlQuery = catalogIndex ? (searchParams.get('q') ?? '') : '';
  const [query, setQuery] = useState(urlQuery);
  const [shownQuery, setShownQuery] = useState(urlQuery);
  if (shownQuery !== urlQuery) {
    setShownQuery(urlQuery);
    setQuery(urlQuery);
  }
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

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    navigate(q ? `/catalog?tab=browse&q=${encodeURIComponent(q)}` : '/catalog?tab=browse');
  };

  const inviteBadge = shownInviteCount > 0 && (
    <span
      className='rounded-full bg-studio-accent-hover px-1.5 font-mono text-xs font-bold text-paper-canvas tabular-nums'
      aria-label={t('workspace.reader.layout.pendingInvites', { count: shownInviteCount })}
    >
      {shownInviteCount}
    </span>
  );

  return (
    <div className='pf-reader-shell flex min-h-screen flex-col bg-studio-canvas text-studio-ink'>
      <header className='pf-reader-header'>
        <div className='pf-reader-header-inner pf-reader-frame'>
          {onBackToStudio && (
            <button
              type='button'
              onClick={onBackToStudio}
              title={t('workspace.reader.layout.backToStudio')}
              className='inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-white/15 px-3 text-xs font-semibold text-stone-200 transition-colors hover:bg-white/10 hover:text-paper-canvas active:translate-y-px focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:outline-offset-2'
            >
              <ArrowLeft className='w-4 h-4' aria-hidden='true' />
              <span className='pf-reader-wide'>{t('workspace.reader.layout.backToStudio')}</span>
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
            <span className='pf-reader-brand pf-reader-wide'>PanelForge</span>
          </Link>

          <nav
            aria-label={t('workspace.reader.layout.mainNav')}
            className='pf-reader-nav pf-reader-wide'
          >
            <NavLink to='/catalog' className={() => navClass({ isActive: browsingCatalog })}>
              <Compass className='w-4 h-4' aria-hidden='true' />
              {t('workspace.reader.layout.navCatalog')}
            </NavLink>
            <NavLink to='/catalog/pricing' className={navClass}>
              <Building2 className='w-4 h-4' aria-hidden='true' />
              {t('workspace.reader.layout.navPricing')}
            </NavLink>
          </nav>

          <form
            onSubmit={submitSearch}
            className='pf-reader-search pf-reader-header-search'
            role='search'
          >
            <Search size={18} aria-hidden='true' />
            <input
              type='search'
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('workspace.reader.catalog.searchPlaceholder')}
              aria-label={t('workspace.reader.catalog.searchPlaceholder')}
            />
          </form>

          {userName && (
            <nav
              aria-label={t('workspace.reader.layout.accountNav')}
              className='pf-reader-account pf-reader-wide'
            >
              <NavLink to='/catalog/library' className={navClass}>
                <Library className='w-4 h-4' aria-hidden='true' />
                {t('workspace.reader.layout.navLibrary')}
              </NavLink>
              <NavLink to='/catalog/wallet' className={navClass}>
                <Wallet className='w-4 h-4' aria-hidden='true' />
                {t('workspace.reader.layout.navWallet')}
              </NavLink>
              <NavLink to='/catalog/notifications' className={navClass}>
                <Bell className='w-4 h-4' aria-hidden='true' />
                {t('workspace.reader.layout.navNotifications')}
                {inviteBadge}
              </NavLink>
              <NavLink to='/catalog/profile' className={navClass} title={userName}>
                <UserRound className='w-4 h-4' aria-hidden='true' />
                <span className='max-w-32 truncate'>{userName}</span>
              </NavLink>
            </nav>
          )}

          {userName && (
            <NavLink
              to='/catalog/notifications'
              className={({ isActive }) => `pf-reader-narrow ${navClass({ isActive })}`}
              aria-label={t('workspace.reader.layout.navNotifications')}
              title={t('workspace.reader.layout.navNotifications')}
            >
              <Bell className='w-4 h-4' aria-hidden='true' />
              {inviteBadge}
            </NavLink>
          )}

          <ReaderInterfaceLanguage />

          {userName
            ? onLogout && (
                <button
                  type='button'
                  onClick={onLogout}
                  className='pf-reader-wide inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-white/15 px-3 text-xs font-semibold text-stone-300 transition-colors hover:bg-white/10 hover:text-paper-canvas active:translate-y-px focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:outline-offset-2'
                >
                  <LogOut className='w-4 h-4' aria-hidden='true' />
                  {t('workspace.reader.layout.logout')}
                </button>
              )
            : onLogin && (
                <button
                  type='button'
                  onClick={onLogin}
                  className='btn-cta-primary pf-reader-wide shrink-0 rounded-full px-4 py-2 text-xs font-semibold active:translate-y-px focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:outline-offset-2'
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
              } satisfies ReaderContextValue
            }
          />
        </motion.div>
      </MotionConfig>

      <nav
        aria-label={t('workspace.reader.layout.tabBar')}
        className='pf-reader-tabbar'
        data-cols={userName ? 4 : 3}
      >
        <NavLink to='/catalog' className={() => tabClass(browsingCatalog)}>
          <Compass className='w-5 h-5' aria-hidden='true' />
          {t('workspace.reader.layout.navCatalog')}
        </NavLink>
        {userName ? (
          <>
            <NavLink to='/catalog/library' className={({ isActive }) => tabClass(isActive)}>
              <Library className='w-5 h-5' aria-hidden='true' />
              {t('workspace.reader.layout.navLibrary')}
            </NavLink>
            <NavLink to='/catalog/wallet' className={({ isActive }) => tabClass(isActive)}>
              <Wallet className='w-5 h-5' aria-hidden='true' />
              {t('workspace.reader.layout.navWallet')}
            </NavLink>
            <NavLink to='/catalog/profile' className={({ isActive }) => tabClass(isActive)}>
              <UserRound className='w-5 h-5' aria-hidden='true' />
              {t('workspace.reader.layout.navProfile')}
            </NavLink>
          </>
        ) : (
          <>
            <NavLink to='/catalog/pricing' className={({ isActive }) => tabClass(isActive)}>
              <Building2 className='w-5 h-5' aria-hidden='true' />
              {t('workspace.reader.layout.navPricing')}
            </NavLink>
            {onLogin && (
              <button type='button' onClick={onLogin} className={tabClass(false)}>
                <LogIn className='w-5 h-5' aria-hidden='true' />
                {t('workspace.reader.layout.login')}
              </button>
            )}
          </>
        )}
      </nav>
    </div>
  );
};
