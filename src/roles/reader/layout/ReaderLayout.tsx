import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { MotionConfig, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  Bell,
  PenTool,
  Compass,
  Ellipsis,
  Languages,
  Library,
  LogOut,
  Search,
  Tag,
  UserRound,
  Wallet,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { catalogService } from '@/services/catalog.service';
import { catalogSeriesPath } from '../readerPaths';
import { SeriesCover } from '@/shared/components/SeriesCover';
import { workspaceService } from '@/services/workspace.service';
import { useTranslation } from '@/lib/i18n';
import { holdLightMode } from '@/app/colorMode';
import type { ReaderContextValue } from './readerContext';
import { Menu, type MenuEntry } from '@/shared/ui';
import { Brand, SiteFooter } from '@/shared/components/SiteFooter';
import { useScrollActs } from '@/roles/guest/landing/homepage/useScrollActs';
import '../components/catalog-banner.css';
import '../components/catalog-theme.css';
import '../components/reader-pages.css';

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

const tabClass = (active: boolean) =>
  `flex min-h-11 flex-col items-center justify-center gap-0.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:-outline-offset-2 ${
    active ? 'text-studio-accent-hover' : 'text-studio-ink-muted hover:text-studio-ink'
  }`;

const CATALOG_LINKS = [
  { tab: '', label: 'landing.home.explore' },
  { tab: 'updates', label: 'workspace.reader.catalog.tabUpdates' },
  { tab: 'ranking', label: 'workspace.reader.catalog.tabRanking' },
  { tab: 'browse', label: 'workspace.reader.catalog.tabBrowse' },
];

/** Màn hẹp: lối vào Studio nằm trong menu thay vì trên thanh đầu trang. */
const NARROW = '(max-width: 860px)';
const subscribeNarrow = (notify: () => void) => {
  const media = window.matchMedia?.(NARROW);
  media?.addEventListener('change', notify);
  return () => media?.removeEventListener('change', notify);
};
const isNarrow = () => window.matchMedia?.(NARROW)?.matches ?? false;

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
  const { t, lang, setLang } = useTranslation();
  const narrow = useSyncExternalStore(subscribeNarrow, isNarrow);
  const reducedMotion = useReducedMotion();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();
  const catalogIndex = pathname === '/' || pathname === '/catalog' || pathname === '/catalog/';
  const browsingCatalog = !OWN_PAGES.some((p) => pathname.startsWith(p));
  useLayoutEffect(holdLightMode, []);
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
    if (!suggest) return;
    const timer = window.setTimeout(() => setTerm(query.trim()), 280);
    return () => window.clearTimeout(timer);
  }, [query, suggest]);

  // Chiều cao header đổi theo khổ màn hình và trạng thái đăng nhập; thanh thể loại dính ngay dưới nó.
  const shellRef = useRef<HTMLDivElement>(null);
  useScrollActs(shellRef);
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

  const tabParam = searchParams.get('tab');
  const currentTab = !catalogIndex
    ? null
    : CATALOG_LINKS.some((link) => link.tab === tabParam)
      ? tabParam
      : '';
  const menuItems: MenuEntry[] = [
    ...(userName
      ? [
          {
            id: 'library',
            label: t('landing.home.library'),
            icon: <Library />,
            onSelect: () => navigate('/catalog/library'),
          },
          {
            id: 'wallet',
            label: t('landing.home.wallet'),
            icon: <Wallet />,
            onSelect: () => navigate('/catalog/wallet'),
          },
          {
            id: 'profile',
            label: t('landing.home.profile'),
            icon: <UserRound />,
            onSelect: () => navigate('/catalog/profile'),
          },
          { id: 'account-end', separator: true as const },
        ]
      : []),
    {
      id: 'pricing',
      label: t('landing.home.pricing'),
      icon: <Tag />,
      onSelect: () => navigate('/catalog/pricing'),
    },
    {
      id: 'language',
      label: lang === 'vi' ? 'English' : 'Tiếng Việt',
      icon: <Languages />,
      onSelect: () => setLang(lang === 'vi' ? 'en' : 'vi'),
    },
    ...(narrow
      ? [
          {
            id: 'studio',
            label: t(
              onBackToStudio ? 'workspace.reader.layout.backToStudio' : 'landing.home.studio',
            ),
            icon: onBackToStudio ? <ArrowLeft /> : <PenTool />,
            onSelect: onBackToStudio ?? (() => navigate('/catalog/open-studio')),
          },
        ]
      : []),
    ...(userName && onLogout
      ? [
          { id: 'logout-start', separator: true as const },
          {
            id: 'logout',
            label: t('workspace.reader.layout.logout'),
            icon: <LogOut />,
            onSelect: onLogout,
          },
        ]
      : []),
  ];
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
        placeholder={t('landing.home.search')}
        aria-label={t('workspace.reader.catalog.searchPlaceholder')}
      />
      {suggest && term && query.trim() === term && (
        <CatalogSuggestions term={term} onPick={() => setSuggest(false)} />
      )}
    </form>
  );
  return (
    <div
      ref={shellRef}
      data-catalog='true'
      className='pf-reader-shell flex min-h-screen flex-col bg-studio-canvas text-studio-ink'
    >
      <header ref={headerRef} className='pf-reader-header'>
        <div className='pf-catalog-bar pf-reader-frame'>
          <Brand label={t('workspace.reader.layout.homeLink')} />
          <nav className='pf-catalog-nav' aria-label={t('workspace.reader.layout.mainNav')}>
            {CATALOG_LINKS.map((link) => (
              <Link
                key={link.label}
                to={link.tab ? '/catalog?tab=' + link.tab : '/catalog'}
                aria-current={currentTab === link.tab ? 'page' : undefined}
                onClick={() => window.scrollTo(0, 0)}
              >
                {t(link.label)}
                <svg viewBox='0 0 100 9' preserveAspectRatio='none' aria-hidden='true'>
                  <path d='M1 5C22 2 48 1 99 2 82 4 58 5 40 8 27 7 12 7 1 5Z' />
                </svg>
              </Link>
            ))}
          </nav>
          {search}
          {userName ? (
            <Link
              className='pf-alerts'
              to='/catalog/notifications'
              aria-label={
                t('landing.home.notifications') +
                (shownInviteCount
                  ? ' · ' + t('workspace.reader.layout.pendingInvites', { count: shownInviteCount })
                  : '')
              }
            >
              <Bell />
              {inviteBadge}
            </Link>
          ) : (
            onLogin && (
              <button className='pf-login' type='button' onClick={onLogin}>
                {t('workspace.reader.layout.login')}
              </button>
            )
          )}
          <Menu
            placement='bottom-end'
            className='min-w-52'
            aria-label={t('workspace.reader.layout.accountNav')}
            items={menuItems}
            trigger={(props) => (
              <button
                {...props}
                type='button'
                className='pf-account-menu'
                title={userName}
                aria-label={
                  t('workspace.reader.layout.accountNav') + (userName ? ' · ' + userName : '')
                }
              >
                {userName ? <b>{userName.trim().charAt(0).toUpperCase()}</b> : <Ellipsis />}
              </button>
            )}
          />
          {!narrow &&
            (onBackToStudio ? (
              <button className='pf-back-studio' type='button' onClick={onBackToStudio}>
                <ArrowLeft />
                {t('workspace.reader.layout.backToStudio')}
              </button>
            ) : (
              <Link className='pf-open-studio' to='/catalog/open-studio'>
                <PenTool />
                {t('landing.home.studio')}
              </Link>
            ))}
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

      <SiteFooter
        signedIn={!!userName}
        studioPath='/catalog/open-studio'
        onBackToStudio={onBackToStudio}
      />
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
