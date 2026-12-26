import { useEffect, useLayoutEffect, useState, type ReactNode, type Ref } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bell,
  Bookmark,
  Library,
  LogOut,
  PenTool,
  Tag,
  Trophy,
  UserRound,
  Wallet,
} from 'lucide-react';
import { holdLightMode } from '@/app/colorMode';
import { useTranslation } from '@/lib/i18n';
import { InkFrame, InkUnderline } from '@/roles/guest/landing/homepage/Ink';
import { WetInkButton } from '@/roles/guest/landing/homepage/WetInkButton';
import { workspaceService } from '@/services/workspace.service';
import { Brand } from '@/shared/components/SiteFooter';
import { Menu } from '@/shared/ui';
import { ReaderInterfaceLanguage } from '../components/ReaderLanguagePicker';
import './site-header.css';

interface SiteHeaderProps {
  signedIn: boolean;
  /** Nơi nút Studio dẫn tới: trang mua gói, hoặc Studio của thành viên. */
  studioPath: string;
  onLogout?: () => void;
  /** Ô tìm truyện: mỗi trang có nguồn gợi ý riêng, cùng dùng `InkSearchInput`. */
  search: ReactNode;
  /** Màn hẹp: giữ ba mục điều hướng ở hàng thứ hai thay vì ẩn đi. */
  keepNav?: boolean;
  ref?: Ref<HTMLElement>;
  /** Plan 40 A+: mở Bàn viết; chưa viết ở đâu thì tạo không gian viết riêng. Chỉ hiện khi đã đăng nhập. */
  onStartWriting?: () => Promise<void>;
}

/** Thanh đầu trang duy nhất của trang chủ và mọi trang độc giả. */
export function SiteHeader({
  signedIn,
  studioPath,
  onLogout,
  search,
  keepNav,
  ref,
  onStartWriting,
}: SiteHeaderProps) {
  const { t } = useTranslation();
  const [openingDesk, setOpeningDesk] = useState(false);
  const openDesk = () => {
    if (!onStartWriting || openingDesk) return;
    setOpeningDesk(true);
    void onStartWriting().finally(() => setOpeningDesk(false));
  };
  const navigate = useNavigate();
  const { pathname, search: queryString } = useLocation();
  const [params] = useSearchParams();
  useLayoutEffect(holdLightMode, []);

  // Chuyển trang xong thì đóng gợi ý tìm truyện (gợi ý mở theo focus).
  useEffect(() => {
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused.closest('.pf-sitebar form')) focused.blur();
  }, [pathname, queryString]);

  // Lời mời vào Studio đang chờ: đếm lại mỗi lần đổi trang để huy hiệu khớp sau khi nhận / từ chối.
  const [inviteCount, setInviteCount] = useState(0);
  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    workspaceService
      .getPendingInvitations()
      .then((list) => active && setInviteCount(list?.length ?? 0))
      // Chỉ là huy hiệu đếm: lỗi thì ẩn số, trang Thông báo tự báo lỗi khi mở.
      .catch(() => active && setInviteCount(0));
    return () => {
      active = false;
    };
  }, [signedIn, pathname]);
  const invites = signedIn ? inviteCount : 0;
  const inviteLabel = t('workspace.reader.layout.pendingInvites', { count: invites });

  const ranking = params.get('tab') === 'ranking';
  const onCatalog = /^\/(catalog\/?)?$/.test(pathname);
  const links = [
    { to: '/catalog', label: t('landing.home.explore'), active: onCatalog && !ranking },
    { to: '/catalog?tab=ranking', label: t('landing.home.rank'), active: onCatalog && ranking },
    {
      to: '/catalog/pricing',
      label: t('landing.home.pricing'),
      active: pathname === '/catalog/pricing',
    },
  ];
  const studioLabel = t(
    studioPath === '/catalog/open-studio'
      ? 'landing.home.studio'
      : 'workspace.reader.layout.backToStudio',
  );
  const go = (id: string, label: string, icon: ReactNode, to: string) => ({
    id,
    label,
    icon,
    onSelect: () => navigate(to),
  });

  return (
    <header ref={ref} className={'pf-sitebar' + (keepNav ? ' keep-nav' : '')}>
      <div className='wrap bar'>
        <Brand label={t('workspace.reader.layout.homeLink')} />
        <nav aria-label={t('workspace.reader.layout.mainNav')}>
          {links.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              className={link.active ? 'active' : undefined}
              aria-current={link.active && pathname !== '/' ? 'page' : undefined}
              onClick={() => window.scrollTo(0, 0)}
            >
              {link.label}
            </Link>
          ))}
        </nav>
        {search}
        <div className='lang-ink'>
          <InkFrame shape='tight' />
          <ReaderInterfaceLanguage />
        </div>
        <Link className='icon later' to='/catalog/library' aria-label={t('landing.home.library')}>
          <Bookmark />
        </Link>
        {signedIn ? (
          <>
            {onStartWriting && (
              <button
                type='button'
                className='login'
                onClick={openDesk}
                disabled={openingDesk}
                aria-busy={openingDesk || undefined}
                data-testid='open-writing-desk'
              >
                {t('workspace.personal.desk')}
                <InkUnderline />
              </button>
            )}
            <Link
              className='icon alerts'
              to='/catalog/notifications'
              aria-label={t('landing.home.notifications') + (invites ? ' · ' + inviteLabel : '')}
            >
              <Bell />
              {invites > 0 && <b aria-hidden='true'>{invites}</b>}
            </Link>
            <Menu
              placement='bottom-end'
              className='min-w-52'
              aria-label={t('workspace.reader.layout.accountNav')}
              items={[
                go('library', t('landing.home.library'), <Library />, '/catalog/library'),
                go('wallet', t('landing.home.wallet'), <Wallet />, '/catalog/wallet'),
                go('profile', t('landing.home.profile'), <UserRound />, '/catalog/profile'),
                { id: 'site', separator: true },
                go('rank', t('landing.home.rank'), <Trophy />, '/catalog?tab=ranking'),
                go('pricing', t('landing.home.pricing'), <Tag />, '/catalog/pricing'),
                go('studio', studioLabel, <PenTool />, studioPath),
                ...(onLogout
                  ? [
                      { id: 'end', separator: true as const },
                      {
                        id: 'logout',
                        label: t('landing.home.logout'),
                        icon: <LogOut />,
                        onSelect: onLogout,
                      },
                    ]
                  : []),
              ]}
              trigger={(props) => (
                <button
                  {...props}
                  type='button'
                  className='icon'
                  aria-label={t('workspace.reader.layout.accountNav')}
                >
                  <UserRound />
                </button>
              )}
            />
          </>
        ) : (
          <Link
            className='login'
            to={
              pathname === '/'
                ? '/login'
                : '/login?redirect=' + encodeURIComponent(pathname + queryString)
            }
          >
            {t('landing.nav.login')}
            <InkUnderline />
          </Link>
        )}
        <WetInkButton compact to={studioPath}>
          {studioLabel}
        </WetInkButton>
      </div>
    </header>
  );
}
