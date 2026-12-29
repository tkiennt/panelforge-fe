import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { MotionConfig, motion, useReducedMotion } from 'motion/react';
import { Compass, Library, UserRound, Wallet } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { catalogService } from '@/services/catalog.service';
import { catalogSeriesPath } from '../readerPaths';
import { SeriesCover } from '@/shared/components/SeriesCover';
import { useTranslation } from '@/lib/i18n';
import type { ReaderContextValue } from './readerContext';
import { SiteHeader } from './SiteHeader';
import { PendingInvitationBanner } from '../components/PendingInvitationBanner';
import { SiteFooter } from '@/shared/components/SiteFooter';
import { InkSearchInput } from '@/roles/guest/landing/homepage/Ink';
import { useScrollActs } from '@/roles/guest/landing/homepage/useScrollActs';
import '../components/catalog-banner.css';
import '../components/catalog-theme.css';
import '../components/reader-pages.css';

function CatalogSuggestions({ term }: { term: string }) {
  const { t } = useTranslation();
  const suggestions = useQuery({
    queryKey: ['catalog', 'suggestions', term],
    queryFn: () => catalogService.getPublicSeries({ search: term, pageIndex: 1, pageSize: 4 }),
    retry: false,
  });
  if (!suggestions.data?.items.length) return null;
  return (
    <>
      {suggestions.data.items.map((item) => (
        <Link to={catalogSeriesPath(item.id)} state={{ catalogBackTo: '/catalog' }} key={item.id}>
          <SeriesCover title={item.title} coverUrl={item.coverUrl} className='w-9 shrink-0' />
          <span>
            {item.title}
            <small>{item.studioName}</small>
          </span>
        </Link>
      ))}
      <button type='submit'>{t('landing.home.more')}</button>
    </>
  );
}

interface ReaderLayoutProps {
  /** Đã đăng nhập: tên hiển thị trên header. */
  userName?: string;
  /** Khách: mở trang đăng nhập. */
  onLogin?: () => void;
  onLogout?: () => void;
  /** Thành viên Studio: đường về Studio; độc giả: trang mua gói. */
  studioPath?: string;
  /** Mở Bàn viết (plan 40 A+). */
  onStartWriting?: () => Promise<void>;
}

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
  studioPath = '/catalog/open-studio',
  onStartWriting,
}) => {
  const { t } = useTranslation();
  const reducedMotion = useReducedMotion();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();
  const catalogIndex = pathname === '/' || pathname === '/catalog' || pathname === '/catalog/';
  const browsingCatalog = pathname !== '/terms' && !OWN_PAGES.some((p) => pathname.startsWith(p));
  const urlQuery = catalogIndex ? (searchParams.get('q') ?? '') : '';
  const [query, setQuery] = useState(urlQuery);
  const [shownQuery, setShownQuery] = useState(urlQuery);
  if (shownQuery !== urlQuery) {
    setShownQuery(urlQuery);
    setQuery(urlQuery);
  }
  const [term, setTerm] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setTerm(query.trim()), 280);
    return () => window.clearTimeout(timer);
  }, [query]);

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

  const submitSearch = () => {
    const q = query.trim();
    navigate(q ? `/catalog?tab=browse&q=${encodeURIComponent(q)}` : '/catalog?tab=browse');
  };

  return (
    <div
      ref={shellRef}
      data-catalog='true'
      className='pf-reader-shell flex min-h-screen flex-col bg-studio-canvas text-studio-ink'
    >
      <SiteHeader
        ref={headerRef}
        keepNav
        signedIn={!!userName}
        studioPath={studioPath}
        onLogout={onLogout}
        onStartWriting={onStartWriting}
        search={
          <InkSearchInput
            label={t('landing.home.search')}
            value={query}
            onChange={setQuery}
            onSubmit={submitSearch}
          >
            {term && query.trim() === term && <CatalogSuggestions term={term} />}
          </InkSearchInput>
        }
      />

      {/* Hiệu ứng reader: tắt chuyển động khi hệ điều hành bật giảm chuyển động. */}
      <MotionConfig reducedMotion='user'>
        <motion.div
          key={pathname}
          className='flex flex-1 flex-col'
          initial={catalogIndex || reducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
        >
          {/* Lời mời chờ: báo ở đầu mỗi trang, trừ trang Thông báo nơi nhận lời. */}
          {userName && !pathname.startsWith('/catalog/notifications') && (
            <PendingInvitationBanner />
          )}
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

      <SiteFooter signedIn={!!userName} studioPath={studioPath} />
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
