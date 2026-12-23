import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { MotionConfig, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  Bell,
  Compass,
  Library,
  LogOut,
  PenTool,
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
import { ReaderLogo } from '../components/ReaderLogo';
import '../components/catalog-banner.css';
import '../components/reader-redesign.css';

function CatalogSuggestions({ term, onPick }: { term: string; onPick: () => void }) {
  const { t } = useTranslation();
  const suggestions = useQuery({
    queryKey: ['catalog', 'suggestions', term],
    queryFn: () => catalogService.getPublicSeries({ search: term, pageIndex: 1, pageSize: 4 }),
    retry: false,
  });
  if (!suggestions.data?.items.length) return null;
  return (
    <div className='absolute left-0 right-0 top-full z-20 mt-1 rounded-xl border border-studio-line-soft bg-studio-paper-pure p-1 text-studio-ink'>
      {suggestions.data.items.map((item) => (
        <Link
          to={catalogSeriesPath(item.id)}
          state={{ catalogBackTo: '/catalog' }}
          key={item.id}
          onClick={onPick}
          className='flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-studio-paper-warm'
        >
          <SeriesCover title={item.title} coverUrl={item.coverUrl} className='w-9 shrink-0' />
          <span className='min-w-0 truncate font-semibold'>
            {item.title}
            <small className='block truncate text-xs font-normal text-studio-ink-muted'>
              {item.studioName}
            </small>
          </span>
        </Link>
      ))}
      <button
        type='submit'
        className='w-full rounded-lg px-2 py-1.5 text-left text-xs font-semibold text-studio-accent-hover hover:bg-studio-paper-warm'
      >
        {t('landing.home.more')}
      </button>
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

const tabClass = (active: boolean) =>
  `flex min-h-11 flex-col items-center justify-center gap-0.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:-outline-offset-2 ${
    active ? 'text-[#2a63f2]' : 'text-[#5e5c58] hover:text-[#18181b]'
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
      className='pf-rd-badge'
      aria-label={t('workspace.reader.layout.pendingInvites', { count: shownInviteCount })}
    >
      {shownInviteCount}
    </span>
  );

  const tabParam = searchParams.get('tab');
  const catalogTab = catalogIndex ? (tabParam ?? 'home') : null;
  const catalogLinks = [
    { tab: 'home', to: '/catalog', label: t('workspace.reader.layout.navCatalog') },
    { tab: 'updates', to: '/catalog?tab=updates', label: t('workspace.reader.catalog.tabUpdates') },
    { tab: 'ranking', to: '/catalog?tab=ranking', label: t('workspace.reader.catalog.tabRanking') },
    { tab: 'browse', to: '/catalog?tab=browse', label: t('workspace.reader.catalog.tabBrowse') },
  ];
  // Tiêu đề tab trình duyệt theo trang. Chi tiết truyện và trang đọc tự đặt tên truyện / chương.
  const ownPageTitles: Record<string, string> = {
    '/catalog/library': t('workspace.reader.layout.navLibrary'),
    '/catalog/wallet': t('workspace.reader.layout.navWallet'),
    '/catalog/profile': t('workspace.reader.layout.navProfile'),
    '/catalog/pricing': t('workspace.reader.layout.navPricing'),
    '/catalog/notifications': t('workspace.reader.layout.navNotifications'),
  };
  const ownPage = OWN_PAGES.find((p) => pathname.startsWith(p));
  const pageLabel = ownPage
    ? ownPageTitles[ownPage]
    : catalogLinks.find((link) => link.tab === catalogTab && link.tab !== 'home')?.label;
  const documentTitle = pageLabel
    ? t('workspace.reader.layout.pageTitle', { page: pageLabel })
    : t('workspace.reader.layout.homeTitle');
  const titleOwnedByPage = /^\/catalog\/(series|read)\//.test(pathname);
  useEffect(() => {
    if (titleOwnedByPage) return;
    const previousTitle = document.title;
    document.title = documentTitle;
    return () => {
      document.title = previousTitle;
    };
  }, [documentTitle, titleOwnedByPage]);
  const initials =
    userName
      ?.trim()
      .split(/\s+/)
      .map((word) => word[0])
      .join('')
      .slice(-2)
      .toUpperCase() || '?';
  const pillClass = ({ isActive }: { isActive: boolean }) =>
    `pf-rd-pill ${isActive ? 'pf-rd-pill-active' : ''}`;

  return (
    <div ref={shellRef} className='pf-reader-shell flex min-h-screen flex-col'>
      <header ref={headerRef} className='pf-reader-header pf-rd-header'>
        <div className='pf-rd-header-inner'>
          <div className='pf-rd-header-start'>
            {onBackToStudio && (
              <button
                type='button'
                onClick={onBackToStudio}
                title={t('workspace.reader.layout.backToStudio')}
                className='pf-rd-pill pf-reader-wide'
              >
                <ArrowLeft className='w-4 h-4' aria-hidden='true' />
                {t('workspace.reader.layout.backToStudio')}
              </button>
            )}
            <Link
              to='/'
              className='pf-rd-logo-link'
              aria-label={t('workspace.reader.layout.homeLink')}
            >
              <ReaderLogo className='pf-rd-logo' />
            </Link>
            <nav aria-label={t('workspace.reader.layout.mainNav')} className='pf-rd-nav'>
              {catalogLinks.map((link) => (
                <Link
                  key={link.tab}
                  to={link.to}
                  aria-current={catalogTab === link.tab ? 'page' : undefined}
                  className='pf-rd-nav-link'
                >
                  {link.label}
                </Link>
              ))}
              <NavLink to='/catalog/pricing' className='pf-rd-nav-link'>
                {t('workspace.reader.layout.navPricing')}
              </NavLink>
            </nav>
          </div>

          <div className='pf-rd-header-end'>
            <form
              onSubmit={submitSearch}
              className='pf-rd-search relative'
              role='search'
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setSuggest(false);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setSuggest(false);
              }}
            >
              <input
                type='search'
                value={query}
                onFocus={() => setSuggest(true)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSuggest(true);
                }}
                placeholder={t('workspace.reader.catalog.searchPlaceholder')}
                aria-label={t('workspace.reader.catalog.searchPlaceholder')}
              />
              <button type='submit' className='pf-rd-round pf-rd-round-dark'>
                <Search className='w-[18px] h-[18px]' aria-hidden='true' />
                <span className='sr-only'>{t('workspace.reader.layout.search')}</span>
              </button>
              {catalogIndex && suggest && term && query.trim() === term && (
                <CatalogSuggestions term={term} onPick={() => setSuggest(false)} />
              )}
            </form>

            {userName && (
              <NavLink
                to='/catalog/wallet'
                className={({ isActive }) =>
                  `pf-rd-round pf-reader-wide ${isActive ? 'pf-rd-round-active' : ''}`
                }
                title={t('workspace.reader.layout.navWallet')}
              >
                <Wallet className='w-5 h-5' aria-hidden='true' />
                <span className='sr-only'>{t('workspace.reader.layout.navWallet')}</span>
              </NavLink>
            )}

            <ReaderInterfaceLanguage />

            {userName ? (
              <>
                <NavLink
                  to='/catalog/notifications'
                  className={({ isActive }) =>
                    `pf-rd-round ${isActive ? 'pf-rd-round-active' : ''}`
                  }
                  title={t('workspace.reader.layout.navNotifications')}
                >
                  <Bell className='w-5 h-5' aria-hidden='true' />
                  <span className='sr-only'>{t('workspace.reader.layout.navNotifications')}</span>
                  {inviteBadge}
                </NavLink>
                <NavLink
                  to='/catalog/library'
                  className={(state) => `${pillClass(state)} pf-reader-wide`}
                >
                  {t('workspace.reader.layout.navLibrary')}
                </NavLink>
                <NavLink
                  to='/catalog/profile'
                  className={({ isActive }) =>
                    `pf-rd-avatar ${isActive ? 'pf-rd-avatar-active' : ''}`
                  }
                  title={userName}
                >
                  <span aria-hidden='true'>{initials}</span>
                  <span className='sr-only'>{t('workspace.reader.layout.navProfile')}</span>
                </NavLink>
                {onLogout && (
                  <button
                    type='button'
                    onClick={onLogout}
                    className='pf-rd-round pf-reader-wide'
                    title={t('workspace.reader.layout.logout')}
                  >
                    <LogOut className='w-4 h-4' aria-hidden='true' />
                    <span className='sr-only'>{t('workspace.reader.layout.logout')}</span>
                  </button>
                )}
              </>
            ) : (
              onLogin && (
                <button type='button' onClick={onLogin} className='pf-rd-pill'>
                  {t('workspace.reader.layout.login')}
                </button>
              )
            )}
            {catalogIndex && !onBackToStudio && (
              <Link className='pf-rd-pill pf-reader-wide' to='/catalog/open-studio'>
                <PenTool className='w-4 h-4' aria-hidden='true' />
                {t('landing.home.studio')}
              </Link>
            )}
          </div>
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

      <footer className='pf-rd-footer'>
        <div className='pf-rd-footer-inner'>
          <p>{t('workspace.reader.layout.footerTagline')}</p>
          <nav aria-label={t('workspace.reader.layout.footerNav')}>
            <Link to='/catalog/pricing'>{t('workspace.reader.layout.navPricing')}</Link>
            {userName && (
              <>
                <Link to='/catalog/wallet'>{t('workspace.reader.layout.navWallet')}</Link>
                <Link to='/catalog/library'>{t('workspace.reader.layout.navLibrary')}</Link>
                <Link to='/catalog/notifications'>
                  {t('workspace.reader.layout.navNotifications')}
                </Link>
                <Link to='/catalog/profile'>{t('workspace.reader.layout.navProfile')}</Link>
              </>
            )}
          </nav>
        </div>
      </footer>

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
