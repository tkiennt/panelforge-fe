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
        className='pointer-events-none absolute left-3 top-1/2 w-4 h-4 -translate-y-1/2 text-stone-400'
        aria-hidden='true'
      />
      <input
        id={inputId}
        type='search'
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={t('portal.nav.searchPlaceholder')}
        className='h-9 w-full rounded-full border border-stone-200/80 bg-white pl-9 pr-3 text-sm text-[#171717] placeholder:text-stone-400 focus-visible:border-[#171717] focus-visible:outline-none'
      />
    </form>
  );

  return (
    <header
      className={`sticky top-0 z-40 border-b bg-[#FAF8F5]/95 backdrop-blur-sm transition-shadow ${
        scrolled
          ? 'border-stone-200/80 shadow-[0_1px_12px_rgba(23,23,23,0.06)]'
          : 'border-transparent'
      }`}
    >
      <div className='mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6'>
        <a
          href='/'
          onClick={(e) => go(e, LANDING_SECTION_IDS.top)}
          className='flex shrink-0 items-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#171717]'
          aria-label={t('nav.homeAria')}
        >
          <BrandMark size={28} className='shrink-0' />
          <span className='font-serif text-lg font-bold tracking-tight text-[#171717]'>
            PanelForge
          </span>
        </a>

        <nav
          aria-label={t('nav.mainNavAria')}
          className='hidden items-center gap-1 whitespace-nowrap text-sm font-medium text-stone-600 lg:flex'
        >
          {LINKS.map((link) =>
            link.key === 'genres' ? (
              <button
                key={link.id}
                ref={genreButtonRef}
                type='button'
                popoverTarget='landing-genre-menu'
                className='inline-flex items-center gap-1 rounded-full px-3 py-1 hover:text-[#171717]'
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
                    ? 'ml-1 rounded-full border border-orange-200 bg-orange-50 px-3 py-1 text-[#C2410C] hover:border-[#F97316] aria-[current=location]:border-[#F97316]'
                    : 'rounded-full px-3 py-1 underline-offset-[6px] decoration-[#171717] decoration-2 hover:text-[#171717] aria-[current=location]:text-[#171717] aria-[current=location]:underline'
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
          className='fixed m-0 w-56 rounded-xl border border-stone-200/80 bg-white p-1.5 text-sm text-[#171717] shadow-[0_8px_24px_rgba(23,23,23,0.10)]'
        >
          {(['', ...LANDING_GENRES] as const).map((genre) => (
            <button
              key={genre || 'all'}
              type='button'
              role='menuitem'
              onClick={() => pickGenre(genre)}
              className='block w-full rounded-lg px-3 py-2 text-left hover:bg-[#FAF8F5] focus-visible:bg-[#FAF8F5] focus-visible:outline-none'
            >
              {t(`landingReader.genres.${genre || 'all'}`)}
            </button>
          ))}
        </div>

        <div className='ml-auto flex items-center gap-2'>
          {searchForm('relative hidden w-32 md:block xl:w-48 2xl:w-56', 'landing-search')}
          <span className='hidden lg:inline-flex'>
            <LanguageSwitcher />
          </span>
          <button
            type='button'
            onClick={() => openAuth('login')}
            className='hidden h-9 whitespace-nowrap rounded-full border border-stone-300 px-4 text-sm font-medium text-[#171717] hover:border-[#171717] sm:inline-flex sm:items-center'
          >
            {t('nav.login')}
          </button>
          <button
            type='button'
            onClick={openStudio}
            data-testid='nav-open-studio'
            className='inline-flex h-9 items-center whitespace-nowrap rounded-full bg-[#F97316] px-4 text-sm font-semibold text-white hover:bg-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F97316]'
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
            className='grid size-9 place-items-center rounded-full text-stone-700 hover:bg-stone-200/60 lg:hidden'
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
          <nav className='flex flex-col gap-1 text-base font-medium text-[#171717]'>
            {LINKS.map((link) => (
              <a
                key={link.id}
                href={`#${link.id}`}
                onClick={(e) => go(e, link.id)}
                className='rounded-lg px-3 py-2.5 hover:bg-stone-100'
              >
                {t(`portal.nav.${link.key}`)}
              </a>
            ))}
          </nav>
          <div className='flex items-center justify-between border-t border-stone-200/80 pt-4'>
            <span className='font-mono text-xs text-stone-500'>{t('nav.languageLabel')}</span>
            <LanguageSwitcher />
          </div>
          <button
            type='button'
            onClick={() => {
              setMenuOpen(false);
              openAuth('login');
            }}
            className='h-11 rounded-full border border-stone-300 font-medium text-[#171717] hover:border-[#171717]'
          >
            {t('nav.login')}
          </button>
          <button
            type='button'
            onClick={openStudio}
            className='h-11 rounded-full bg-[#F97316] font-semibold text-white hover:bg-orange-600'
          >
            {t('portal.nav.openStudio')}
          </button>
        </div>
      </Drawer>
    </header>
  );
};
