import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Menu, Search } from 'lucide-react';
import { BrandMark } from '@/shared/components/BrandMark';
import { Drawer } from '@/shared/ui';
import { LanguageSwitcher, useTranslation } from '@/lib/i18n';
import { useLandingGate } from './LandingGate';
import { LANDING_SECTION_IDS, scrollToLandingSection } from './sections';
import { LANDING_GENRES, type LandingGenre } from './reader/landingSeries';

interface LandingNavProps {
  searchQuery: string;
  onSearch: (query: string) => void;
  /** Chọn thể loại từ menu "Thể loại": lọc danh mục đọc thử ('' = tất cả). */
  onSelectGenre: (genre: LandingGenre | '') => void;
}

const LINKS = [
  { id: LANDING_SECTION_IDS.explore, key: 'explore' },
  { id: LANDING_SECTION_IDS.genres, key: 'genres' },
  { id: LANDING_SECTION_IDS.studio, key: 'studio', pill: true },
] as const;

/** Thanh điều hướng dính đầu trang chủ: khám phá truyện, tìm kiếm, đăng nhập và lối vào Mở Studio. */
export const LandingNav: React.FC<LandingNavProps> = ({ searchQuery, onSearch, onSelectGenre }) => {
  const { t } = useTranslation('landing');
  const genreButtonRef = useRef<HTMLButtonElement>(null);
  const genreMenuRef = useRef<HTMLDivElement>(null);
  const [genreMenuPos, setGenreMenuPos] = useState<{ top: number; left: number } | null>(null);

  // Menu Thể loại dùng Popover API (tự đóng khi bấm ra ngoài / Esc); đặt ngay dưới nút khi mở.
  const onGenreMenuToggle = (e: React.SyntheticEvent<HTMLDivElement>) => {
    const open = (e.nativeEvent as ToggleEvent).newState === 'open';
    const rect = genreButtonRef.current?.getBoundingClientRect();
    setGenreMenuPos(open && rect ? { top: rect.bottom + 8, left: rect.left } : null);
  };

  const pickGenre = (genre: LandingGenre | '') => {
    genreMenuRef.current?.hidePopover?.();
    onSelectGenre(genre);
    scrollToLandingSection(LANDING_SECTION_IDS.explore);
  };
  const { requireAuth, openAuth } = useLandingGate();
  const [draft, setDraft] = useState(searchQuery);
  const [menuOpen, setMenuOpen] = useState(false);
  const [prevQuery, setPrevQuery] = useState(searchQuery);
  if (prevQuery !== searchQuery) {
    setPrevQuery(searchQuery);
    setDraft(searchQuery);
  }

  // Đổ bóng khi đã cuộn khỏi đầu trang; gạch chân mục đang xem.
  const [scrolled, setScrolled] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    if (typeof IntersectionObserver === 'undefined') {
      return () => window.removeEventListener('scroll', onScroll);
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((en) => en.isIntersecting);
        if (visible.length > 0) setActiveId(visible[visible.length - 1].target.id);
      },
      { rootMargin: '-45% 0px -50% 0px' },
    );
    LINKS.forEach((link) => {
      const el = document.getElementById(link.id);
      if (el) observer.observe(el);
    });
    return () => {
      window.removeEventListener('scroll', onScroll);
      observer.disconnect();
    };
  }, []);

  const go = (e: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    e.preventDefault();
    setMenuOpen(false);
    scrollToLandingSection(id);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setMenuOpen(false);
    onSearch(draft.trim());
    scrollToLandingSection(LANDING_SECTION_IDS.explore);
  };

  const openStudio = () => {
    setMenuOpen(false);
    requireAuth({ type: 'OPEN_STUDIO' });
  };

  const searchForm = (className: string, inputId: string) => (
    <form role='search' onSubmit={submit} className={className}>
      <label htmlFor={inputId} className='sr-only'>
        {t('portal.nav.searchLabel')}
      </label>
      <Search
        className='pointer-events-none absolute left-3 top-1/2 w-4 h-4 -translate-y-1/2 text-studio-ink-faint'
        aria-hidden='true'
      />
      <input
        id={inputId}
        type='search'
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={t('portal.nav.searchPlaceholder')}
        className='h-9 w-full rounded-full border border-studio-line-soft bg-studio-paper-pure pl-9 pr-3 text-sm text-studio-ink placeholder:text-studio-ink-faint focus-visible:border-studio-ink focus-visible:outline-none'
      />
    </form>
  );

  return (
    <header
      className={`sticky top-0 z-40 border-b bg-studio-paper-warm/95 backdrop-blur-sm transition-shadow ${
        scrolled
          ? 'border-studio-line-soft shadow-studio-1'
          : 'border-transparent'
      }`}
    >
      <div className='mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6'>
        <a
          href='/'
          onClick={(e) => go(e, LANDING_SECTION_IDS.top)}
          className='flex shrink-0 items-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-studio-ink'
          aria-label={t('nav.homeAria')}
        >
          <BrandMark size={28} className='shrink-0' />
          <span className='font-serif text-lg font-bold tracking-tight text-studio-ink'>
            PanelForge
          </span>
        </a>

        <nav
          aria-label={t('nav.mainNavAria')}
          className='hidden items-center gap-1 whitespace-nowrap text-sm font-medium text-studio-ink-muted lg:flex'
        >
          {LINKS.map((link) =>
            link.key === 'genres' ? (
              <button
                key={link.id}
                ref={genreButtonRef}
                type='button'
                popoverTarget='landing-genre-menu'
                className='inline-flex items-center gap-1 rounded-full px-3 py-1 hover:text-studio-ink'
              >
                {t('portal.nav.genres')}
                <ChevronDown className='w-3.5 h-3.5' aria-hidden='true' />
              </button>
            ) : (
              <a
                key={link.id}
                href={`#${link.id}`}
                onClick={(e) => go(e, link.id)}
                aria-current={activeId === link.id ? 'location' : undefined}
                className={
                  'pill' in link
                    ? 'ml-1 rounded-full px-3 py-1 font-semibold text-studio-ink underline-offset-[6px] decoration-studio-accent decoration-2 hover:underline aria-[current=location]:underline'
                    : 'rounded-full px-3 py-1 underline-offset-[6px] decoration-studio-ink decoration-2 hover:text-studio-ink aria-[current=location]:text-studio-ink aria-[current=location]:underline'
                }
              >
                {t(`portal.nav.${link.key}`)}
              </a>
            ),
          )}
        </nav>
        <div
          id='landing-genre-menu'
          ref={genreMenuRef}
          popover='auto'
          role='menu'
          aria-label={t('portal.nav.genres')}
          onToggle={onGenreMenuToggle}
          style={genreMenuPos ? { top: genreMenuPos.top, left: genreMenuPos.left } : undefined}
          className='fixed m-0 w-56 rounded-xl border border-studio-line-soft bg-studio-paper-pure p-1.5 text-sm text-studio-ink shadow-studio-2'
        >
          {(['', ...LANDING_GENRES] as const).map((genre) => (
            <button
              key={genre || 'all'}
              type='button'
              role='menuitem'
              onClick={() => pickGenre(genre)}
              className='block w-full rounded-lg px-3 py-2 text-left hover:bg-studio-paper-warm focus-visible:bg-studio-paper-warm focus-visible:outline-none'
            >
              {t(`landingReader.genres.${genre || 'all'}`)}
            </button>
          ))}
        </div>

        <div className='ml-auto flex items-center gap-2'>
          {searchForm('relative hidden w-48 md:block xl:w-56', 'landing-search')}
          <span className='hidden 2xl:inline-flex'>
            <LanguageSwitcher />
          </span>
          <button
            type='button'
            onClick={() => openAuth('login')}
            className='hidden h-9 whitespace-nowrap rounded-full border border-studio-line px-4 text-sm font-medium text-studio-ink hover:border-studio-ink sm:inline-flex sm:items-center'
          >
            {t('nav.login')}
          </button>
          <button
            type='button'
            onClick={openStudio}
            data-testid='nav-open-studio'
            className='inline-flex h-9 items-center whitespace-nowrap rounded-full border border-studio-ink px-4 text-sm font-semibold text-studio-ink transition-colors hover:bg-studio-ink hover:text-studio-paper-pure active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-studio-ink'
          >
            {t('portal.nav.openStudio')}
          </button>
          <button
            id='landing-menu-toggle'
            type='button'
            onClick={() => setMenuOpen(true)}
            aria-expanded={menuOpen}
            aria-controls='landing-menu'
            aria-label={t('nav.openMenu')}
            className='grid size-9 place-items-center rounded-full text-studio-ink-muted hover:bg-studio-paper-deckle lg:hidden'
          >
            <Menu className='w-4 h-4' aria-hidden='true' />
          </button>
        </div>
      </div>

      <Drawer
        id='landing-menu'
        isOpen={menuOpen}
        placement='right'
        size='sm'
        title={t('nav.mobileDrawerAria')}
        closeLabel={t('nav.closeMenu')}
        onClose={() => {
          setMenuOpen(false);
          document.getElementById('landing-menu-toggle')?.focus();
        }}
      >
        <div className='flex flex-col gap-5 p-5'>
          {searchForm('relative', 'landing-search-mobile')}
          <nav className='flex flex-col gap-1 text-base font-medium text-studio-ink'>
            {LINKS.map((link) => (
              <a
                key={link.id}
                href={`#${link.id}`}
                onClick={(e) => go(e, link.id)}
                className='rounded-lg px-3 py-2.5 hover:bg-studio-paper'
              >
                {t(`portal.nav.${link.key}`)}
              </a>
            ))}
          </nav>
          <div className='flex items-center justify-between border-t border-studio-line-soft pt-4'>
            <span className='font-mono text-xs text-studio-ink-subtle'>{t('nav.languageLabel')}</span>
            <LanguageSwitcher />
          </div>
          <button
            type='button'
            onClick={() => {
              setMenuOpen(false);
              openAuth('login');
            }}
            className='h-11 rounded-full border border-studio-line font-medium text-studio-ink hover:border-studio-ink'
          >
            {t('nav.login')}
          </button>
          <button
            type='button'
            onClick={openStudio}
            className='h-11 rounded-full bg-studio-accent font-semibold text-studio-accent-ink hover:bg-studio-accent-hover'
          >
            {t('portal.nav.openStudio')}
          </button>
        </div>
      </Drawer>
    </header>
  );
};
