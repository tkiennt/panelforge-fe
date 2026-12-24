import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { MotionConfig, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  Bell,
  Bookmark,
  PenTool,
  Building2,
  Compass,
  Library,
  LogOut,
  Search,
  UserRound,
  Wallet,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { catalogService } from '@/services/catalog.service';
import { catalogSeriesPath } from '../readerPaths';
import { SeriesCover } from '@/shared/components/SeriesCover';
import { workspaceService } from '@/services/workspace.service';
import { useTranslation } from '@/lib/i18n';
import { ReaderInterfaceLanguage } from '../components/ReaderLanguagePicker';
import type { ReaderContextValue } from './readerContext';
import { Brand, SiteFooter } from '@/shared/components/SiteFooter';
import { useScrollActs } from '@/roles/guest/landing/homepage/useScrollActs';
import '../components/catalog-banner.css';

function CatalogSuggestions({ term, onPick }: { term: string; onPick: () => void }) {
  const { t } = useTranslation();
  const suggestions = useQuery({
    queryKey: ['catalog', 'suggestions', term],
    queryFn: () => catalogService.getPublicSeries({ search: term, pageIndex: 1, pageSize: 4 }),
    retry: false,
  });
  if (!suggestions.data?.items.length) return null;
  return (
    <div className='pf-search-suggestions'>
      {suggestions.data.items.map((item) => (
        <Link
          to={catalogSeriesPath(item.id)}
          state={{ catalogBackTo: '/catalog' }}
          key={item.id}
          onClick={onPick}
        >
          <SeriesCover title={item.title} coverUrl={item.coverUrl} className='w-9 shrink-0' />
          <span>
            {item.title}
            <small>{item.studioName}</small>
          </span>
        </Link>
      ))}
      <button type='submit'>{t('landing.home.more')}</button>
    </div>
  );
}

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

  const [suggest, setSuggest] = useState(false);
  const [term, setTerm] = useState('');
  useEffect(() => {
    if (!suggest || !catalogIndex) return;
    const timer = window.setTimeout(() => setTerm(query.trim()), 280);
    return () => window.clearTimeout(timer);
  }, [query, suggest, catalogIndex]);

  // Chiều cao header đổi theo khổ màn hình và trạng thái đăng nhập; thanh thể loại dính ngay dưới nó.
  const shellRef = useRef<HTMLDivElement>(null);
  useScrollActs(shellRef, catalogIndex);
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const header = headerRef.current;
    if (!header || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() =>
      shellRef.current?.style.setProperty('--reader-header-height', `${header.offsetHeight}px`),
    );
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSuggest(false);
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

  const ranking = searchParams.get('tab') === 'ranking';
  const search = (
    <form
      onSubmit={submitSearch}
      className='pf-reader-search pf-reader-header-search'
      role='search'
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setSuggest(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setSuggest(false);
      }}
    >
      <Search size={18} aria-hidden='true' />
      <input
        type='search'
        value={query}
        onFocus={() => setSuggest(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          setSuggest(true);
        }}
        placeholder={t(
          catalogIndex ? 'landing.home.search' : 'workspace.reader.catalog.searchPlaceholder',
        )}
        aria-label={t('workspace.reader.catalog.searchPlaceholder')}
      />
      {catalogIndex && suggest && term && query.trim() === term && (
        <CatalogSuggestions term={term} onPick={() => setSuggest(false)} />
      )}
    </form>
  );
  return (
    <div
      ref={shellRef}
      data-catalog={catalogIndex}
      className='pf-reader-shell flex min-h-screen flex-col bg-studio-canvas text-studio-ink'
    >
      <header ref={headerRef} className='pf-reader-header'>
        {catalogIndex ? (
          <div className='pf-catalog-bar pf-reader-frame'>
            <Brand label={t('workspace.reader.layout.homeLink')} />
            <nav aria-label={t('workspace.reader.layout.mainNav')}>
              <Link to='/catalog' aria-current={!ranking ? 'page' : undefined}>
                {t('landing.home.explore')}
              </Link>
              <Link to='/catalog?tab=ranking' aria-current={ranking ? 'page' : undefined}>
                {t('landing.home.rank')}
              </Link>
              <Link to='/catalog/pricing'>{t('landing.home.pricing')}</Link>
            </nav>
            {search}
            <ReaderInterfaceLanguage />
            <nav
              className='pf-catalog-account'
              aria-label={t('workspace.reader.layout.accountNav')}
            >
              <Link to='/catalog/library' aria-label={t('landing.home.library')}>
                <Bookmark />
              </Link>
              {userName && (
                <>
                  <Link to='/catalog/wallet' aria-label={t('landing.home.wallet')}>
                    <Wallet />
                  </Link>
                  <Link
                    className='pf-alerts'
                    to='/catalog/notifications'
                    aria-label={
                      t('landing.home.notifications') +
                      (shownInviteCount
                        ? ' · ' +
                          t('workspace.reader.layout.pendingInvites', { count: shownInviteCount })
                        : '')
                    }
                  >
                    <Bell />
                    {inviteBadge}
                  </Link>
                  <Link
                    to='/catalog/profile'
                    title={userName}
                    aria-label={t('landing.home.profile') + ' · ' + userName}
                  >
                    <UserRound />
                  </Link>
                  {onLogout && (
                    <button
                      type='button'
                      onClick={onLogout}
                      aria-label={t('workspace.reader.layout.logout')}
                    >
                      <LogOut />
                    </button>
                  )}
                </>
              )}
            </nav>
            {!userName && onLogin && (
              <button className='pf-login' type='button' onClick={onLogin}>
                {t('workspace.reader.layout.login')}
              </button>
            )}
            {onBackToStudio ? (
              <button className='pf-open-studio' type='button' onClick={onBackToStudio}>
                <ArrowLeft />
                {t('workspace.reader.layout.backToStudio')}
              </button>
            ) : (
              <Link className='pf-open-studio' to='/catalog/open-studio'>
                <PenTool />
                {t('landing.home.studio')}
              </Link>
            )}
          </div>
        ) : (
          <div className='pf-reader-header-inner pf-reader-frame'>
            {onBackToStudio && (
              <button
                type='button'
                onClick={onBackToStudio}
                title={t('workspace.reader.layout.backToStudio')}
                className='pf-reader-wide inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-white/15 px-3 text-xs font-semibold text-stone-200 transition-colors hover:bg-white/10 hover:text-paper-canvas active:translate-y-px focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:outline-offset-2'
              >
                <ArrowLeft className='w-4 h-4' aria-hidden='true' />
                <span className='pf-reader-wide'>{t('workspace.reader.layout.backToStudio')}</span>
              </button>
            )}
            <Link
              to='/'
              className='flex shrink-0 items-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:outline-offset-2'
              aria-label={t('workspace.reader.layout.homeLink')}
            >
              <svg
                viewBox='0 0 256 256'
                width='34'
                height='34'
                fill='currentColor'
                aria-hidden='true'
              >
                <path d='M32 32H96V224H32Z M112 32H168A56 56 0 0 1 168 144H112Z' />
                <path fill='#ff742e' d='M112 160H224V224H112Z' />
              </svg>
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

            {search}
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
        )}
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

      {catalogIndex && (
        <SiteFooter
          signedIn={!!userName}
          studioPath='/catalog/open-studio'
          onBackToStudio={onBackToStudio}
        />
      )}
      <nav aria-label={t('workspace.reader.layout.tabBar')} className='pf-reader-tabbar'>
        <NavLink to='/catalog' className={() => tabClass(browsingCatalog)}>
          <Compass className='w-5 h-5' aria-hidden='true' />
          {t('workspace.reader.layout.navCatalog')}
        </NavLink>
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
      </nav>
    </div>
  );
};
