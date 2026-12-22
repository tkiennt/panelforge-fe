import { useThemeColors } from '@/shared/lib/themeColors';
/* Adapted for PanelForge Editorial AI Studio Design System from Stitch Complete UI */

import React, { useState, useEffect, useLayoutEffect, useRef, useId } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import '@/styles/modules/lucian/lucian-417-sidebar.css';
import '@/styles/modules/lucian/lucian-037-series-switcher.css';
import '@/styles/modules/lucian/lucian-286-sidebar-step.css';
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  Image,
  LogOut,
  Settings,
  Check,
  PanelLeftClose,
  PanelLeftOpen,
  Lock,
  UserCircle,
  Sun,
  Moon,
  Monitor,
} from 'lucide-react';
import { CurrentUser } from './AppShell';
import { getRoleDefaultPath } from '@/roles/roles';
import { buildSeriesPath, buildStudioOverviewUrl } from './routePaths';
import { SeriesDto, seriesService } from '@/services/series.service';
import { SERIES_QUERY_KEYS } from '@/hooks/queries/useSeries';
import { prefetchRoute } from './routePrefetch';
import { useTranslation } from '@/lib/i18n';
import { SidebarItem } from '@/shared/ui';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { BrandMark } from '@/shared/components/BrandMark';
import { SIDEBAR_ID, SIDEBAR_THEMES, type SidebarTheme } from './sidebarTheme';
import { COLOR_MODES, IS_DARK_MODE_ENABLED, type ColorMode } from './colorMode';
import { useColorMode } from './useColorMode';
import { buildBackLink } from './nav/buildNav';
import { readStudioSidebarArtwork, STUDIO_SIDEBAR_ARTWORK } from './studioSidebarArtwork';

/** Ảnh đại diện người dùng; ảnh lỗi/không có thì hiện chữ viết tắt (giống header AppShell). */
function SidebarUserAvatar({ user, className }: { user: CurrentUser; className: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const url = user.avatarUrl && user.avatarUrl !== failedUrl ? user.avatarUrl : null;
  return (
    <div
      className={`w-8 h-8 rounded-full overflow-hidden text-white flex items-center justify-center text-xs shrink-0 ${className}`}
    >
      {url ? (
        <img
          src={url}
          alt=''
          width={32}
          height={32}
          className='w-full h-full object-cover'
          onError={() => setFailedUrl(url)}
        />
      ) : (
        user.avatarInitials
      )}
    </div>
  );
}

export interface SidebarNavItem {
  icon?: React.ElementType;
  label: string;
  href: string;
  badge?: any;
  isActive?: boolean;
  readOnly?: boolean;
  tooltip?: string;
  colorClass?: string;
  colorSquare?: string;
  showChevron?: boolean;
}

export interface AppShellSidebarProps {
  currentUser: CurrentUser;
  activeWorkspace?: { id?: string; name: string } | null;
  activeSeries?: {
    id?: string;
    title: string;
    subtitle?: string;
    status?: string;
    isCompleted?: boolean;
    chaptersCount?: number;
  } | null;
  workspaceId?: string;
  seriesId?: string;
  isProducer?: boolean;
  navSections: Array<{
    section: string;
    items: SidebarNavItem[];
  }>;
  handleNavClick: (e: React.MouseEvent, href: string) => void;
  onNavigate?: (href: string) => void;
  renderBadge: (badge: any) => React.ReactNode;
  unreadNotificationCount?: number;
  onOpenNotifications?: () => void;
  onOpenCommandPalette?: () => void;
  onOpenActivityHistory?: () => void;
  onOpenTwoFactor?: () => void;
  onLogout?: () => void;
  onSelectSeries?: (seriesId: string) => void;
  isRailExpanded?: boolean;
  isCollapsed?: boolean;
  onToggleSidebar?: () => void;
  onToggleCollapse?: () => void;
  onToggleRail?: () => void;
  isMobileDrawer?: boolean;
  theme?: SidebarTheme;
  onChangeTheme?: (theme: SidebarTheme) => void;
  activeChapterNumber?: number | null;
  surfaceClassName?: string;
  profileAppearance?: boolean;
  /** Cấp 1 (ngoài studio): đầu sidebar là logo, không có nút quay lại hay thẻ series. */
  accountLevel?: boolean;
  studioHome?: boolean;
  artworkUrl?: string;
  onOpenArtworkPicker?: () => void;
}

type PopoverPlacement = 'bottom' | 'top' | 'right-start' | 'right-end';

const hasNativeInvoker = () =>
  typeof HTMLButtonElement !== 'undefined' && 'commandForElement' in HTMLButtonElement.prototype;

const supportsAnchorPos = () =>
  typeof CSS !== 'undefined' &&
  typeof CSS.supports === 'function' &&
  CSS.supports('position-area', 'block-end');

const titleInitials = (title: string) =>
  title
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('') || 'PF';

const invokerAttrs = (targetId: string) =>
  ({ commandfor: targetId, command: 'toggle-popover' }) as Record<string, string>;

const positionPopoverFallback = (
  trigger: HTMLElement | null,
  menu: HTMLElement | null,
  placement: PopoverPlacement,
  preferredWidth?: number,
) => {
  if (!trigger || !menu || supportsAnchorPos()) return;
  const r = trigger.getBoundingClientRect();
  const margin = 8;
  const width = preferredWidth ?? (menu.offsetWidth || 240);
  const height = menu.offsetHeight || 220;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  let left = r.left;
  let top = r.bottom + 4;
  if (placement === 'top') {
    left = r.left;
    top = r.top - height - 8;
  } else if (placement === 'right-start') {
    left = r.right + 8;
    top = r.top;
  } else if (placement === 'right-end') {
    left = r.right + 8;
    top = r.bottom - height;
  }

  menu.style.left = `${Math.max(margin, Math.min(left, vw - width - margin))}px`;
  menu.style.top = `${Math.max(margin, Math.min(top, vh - height - margin))}px`;
};

const safeShowPopover = (menu: HTMLElement | null, source?: HTMLElement | null) => {
  if (!menu) return;
  try {
    const fn = (menu as HTMLElement & { showPopover?: (opts?: { source?: HTMLElement }) => void })
      .showPopover;
    if (typeof fn === 'function') {
      fn.call(menu, source ? { source } : undefined);
    }
  } catch {
    // ignore if already open or unsupported
  }
};

const safeHidePopover = (menu: HTMLElement | null) => {
  if (!menu) return;
  try {
    if (typeof menu.hidePopover === 'function') {
      menu.hidePopover();
    }
  } catch {
    // ignore if already closed
  }
};

export const AppShellSidebar: React.FC<AppShellSidebarProps> = ({
  currentUser,
  activeWorkspace,
  activeSeries,
  workspaceId,
  seriesId,
  isProducer: isProducerProp,
  navSections,
  handleNavClick,
  onNavigate,
  renderBadge,
  onLogout,
  onSelectSeries,
  isRailExpanded,
  isCollapsed: isCollapsedProp,
  onToggleSidebar,
  onToggleCollapse,
  onToggleRail,
  isMobileDrawer = false,
  theme = 'ink',
  onChangeTheme,
  activeChapterNumber,
  surfaceClassName,
  profileAppearance = false,
  accountLevel = false,
  studioHome = false,
  artworkUrl,
  onOpenArtworkPicker,
}) => {
  const { t } = useTranslation();
  const queryClient = React.useContext(QueryClientContext);
  const location = useLocation();
  const navigate = useNavigate();
  const uid = useId();
  const seriesTriggerId = `pf-sb-series-trigger-${uid}`;
  const seriesMenuId = `pf-sb-series-menu-${uid}`;
  const userMenuTriggerId = `pf-sb-user-trigger-${uid}`;
  const userMenuId = `pf-sb-user-menu-${uid}`;

  const handleToggle = onToggleSidebar || onToggleCollapse || onToggleRail;
  const isCollapsed =
    !isMobileDrawer &&
    (isCollapsedProp !== undefined
      ? isCollapsedProp
      : isRailExpanded !== undefined
        ? !isRailExpanded
        : false);
  const showFullContent = isMobileDrawer || !isCollapsed;
  const toggleLabel = isCollapsed
    ? t('navigation.sidebar.expand', 'Mở rộng thanh điều hướng')
    : t('navigation.sidebar.collapse', 'Thu gọn thanh điều hướng');

  // The route commits a moment after the click, so the picked item lights up at once instead of
  // waiting for the new page; the next location change hands control back to the real match.
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const routeKey = location.pathname + location.search;
  const [pendingRouteKey, setPendingRouteKey] = useState(routeKey);
  if (pendingRouteKey !== routeKey) {
    setPendingRouteKey(routeKey);
    setPendingHref(null);
  }

  // Lucian #417: one pill behind the nav springs to the active item.
  const colors = useThemeColors();
  const navRef = useRef<HTMLElement>(null);
  const [pill, setPill] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [pillReady, setPillReady] = useState(false);

  // Moving to another level (account, studio, series) reloads the menu in place instead of sliding
  // it, so the change of level is plain to see. The attribute is dropped and re-set so the reload
  // replays on every step; the pill lands on the new item without springing across.
  const stepRef = useRef<HTMLDivElement>(null);
  const level = accountLevel
    ? 'account'
    : seriesId
      ? `series:${seriesId}`
      : `studio:${workspaceId ?? ''}`;
  const levelRef = useRef(level);
  useLayoutEffect(() => {
    if (levelRef.current === level) return;
    levelRef.current = level;
    setPillReady(false);
    const el = stepRef.current;
    if (!el) return;
    el.removeAttribute('data-step');
    void el.offsetWidth;
    el.setAttribute('data-step', 'reload');
  }, [level]);

  const measurePill = () => {
    const nav = navRef.current;
    const item = nav?.querySelector<HTMLElement>(".pf-sb-item[aria-current='page']");
    if (!nav || !item) {
      setPill(null);
      return;
    }
    // Layout offsets, not client rects: the items rise in with a transform when the sidebar steps
    // between studio and series (#286), and a rect taken mid-animation left the pill off its item.
    // The item's offsetParent is the nav (the nearest positioned ancestor).
    const next = {
      x: item.offsetLeft,
      y: item.offsetTop,
      w: item.offsetWidth,
      h: item.offsetHeight,
    };
    setPill((prev) =>
      prev && prev.x === next.x && prev.y === next.y && prev.w === next.w && prev.h === next.h
        ? prev
        : next,
    );
  };
  const measurePillRef = useRef(measurePill);
  measurePillRef.current = measurePill;
  // Re-measure when route, pending pick, collapse state, or nav items change; setPill bails out when unchanged.
  useLayoutEffect(() => {
    measurePillRef.current();
  }, [routeKey, pendingHref, showFullContent, navSections]);
  useEffect(() => {
    const nav = navRef.current;
    if (!nav || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measurePillRef.current());
    ro.observe(nav);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!pill || pillReady) return;
    const id = requestAnimationFrame(() => setPillReady(true));
    return () => cancelAnimationFrame(id);
  }, [pill, pillReady]);

  const [seriesMenuOpen, setSeriesMenuOpen] = useState(false);
  const [menuHl, setMenuHl] = useState<{ list: string; y: number; h: number } | null>(null);
  // #037: the card's cover tile spins in when the series changes (not on first paint).
  const seriesTileRef = useRef<HTMLSpanElement>(null);
  const shownSeriesRef = useRef(seriesId);
  useEffect(() => {
    if (shownSeriesRef.current === seriesId) return;
    shownSeriesRef.current = seriesId;
    const tile = seriesTileRef.current;
    if (!tile?.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    tile.animate([{ transform: 'scale(.6) rotate(-20deg)' }, { transform: 'none' }], {
      duration: 450,
      easing: 'cubic-bezier(.34,1.45,.64,1)',
    });
  }, [seriesId]);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [tip, setTip] = useState<{ text: string; top: number; left: number } | null>(null);
  const [seriesList, setSeriesList] = useState<SeriesDto[]>([]);
  const [loadingSeries, setLoadingSeries] = useState(false);
  const seriesBtnRef = useRef<HTMLButtonElement>(null);
  const seriesMenuRef = useRef<HTMLDivElement | null>(null);
  // The menu only mounts with the series card (e.g. a Producer stepping from the studio home into a
  // series), so the toggle listeners below must re-attach when the element appears.
  const [seriesMenuEl, setSeriesMenuEl] = useState<HTMLDivElement | null>(null);
  const attachSeriesMenu = React.useCallback((node: HTMLDivElement | null) => {
    seriesMenuRef.current = node;
    setSeriesMenuEl(node);
  }, []);
  const userMenuBtnRef = useRef<HTMLButtonElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const focusUserMenuOnOpenRef = useRef(false);

  const isEditor = currentUser.workspaceRole === 'EDITOR' || currentUser.role === 'EDITOR';
  const isEditorSeries = isEditor && Boolean(seriesId);
  const isLetterer = currentUser.workspaceRole === 'LETTERER' || currentUser.role === 'LETTERER';
  // Writer/Artist đi cùng luồng với Letterer: quay về "Việc của tôi", đổi series bằng ô chọn gọn.
  const isMemberRole =
    isLetterer ||
    ['WRITER', 'ARTIST'].includes(String(currentUser.workspaceRole || currentUser.role || ''));
  const isLettererSeries = isMemberRole && Boolean(seriesId);

  const loadSeries = React.useCallback(() => {
    if (!workspaceId) return;
    const cached = queryClient?.getQueryData<SeriesDto[]>(SERIES_QUERY_KEYS.all(workspaceId));
    if (cached) {
      setSeriesList(cached);
      return;
    }
    setLoadingSeries(true);
    const fetcher = queryClient
      ? queryClient.fetchQuery({
          queryKey: SERIES_QUERY_KEYS.all(workspaceId),
          queryFn: () => seriesService.getSeriesList(workspaceId),
          staleTime: 30 * 1000,
        })
      : seriesService.getSeriesList(workspaceId);
    fetcher
      .then((res) => setSeriesList(res || []))
      .catch((err) => {
        console.error('Không thể nạp danh sách series cho sidebar:', err);
        setSeriesList([]);
      })
      .finally(() => setLoadingSeries(false));
  }, [workspaceId, queryClient]);

  useEffect(() => {
    if (!profileAppearance && workspaceId && showFullContent) loadSeries();
  }, [profileAppearance, workspaceId, showFullContent, loadSeries]);

  // Sync native Popover API toggle state for series switcher (no document mousedown listener).
  useEffect(() => {
    const el = seriesMenuEl;
    if (!el) return;
    const onBeforeToggle = (ev: Event) => {
      if ((ev as ToggleEvent).newState === 'open') {
        setSeriesMenuOpen(true);
      }
    };
    const onToggle = (ev: Event) => {
      const open = (ev as ToggleEvent).newState === 'open';
      setSeriesMenuOpen(open);
      if (open) {
        setTip(null);
        if (seriesList.length === 0) loadSeries();
        positionPopoverFallback(
          seriesBtnRef.current,
          el,
          showFullContent ? 'bottom' : 'right-start',
          260,
        );
      }
    };
    el.addEventListener('beforetoggle', onBeforeToggle);
    el.addEventListener('toggle', onToggle);
    return () => {
      el.removeEventListener('beforetoggle', onBeforeToggle);
      el.removeEventListener('toggle', onToggle);
    };
  }, [seriesMenuEl, showFullContent, seriesList.length, loadSeries]);

  // Sync native Popover API toggle state for user settings menu (no document mousedown listener).
  useEffect(() => {
    const el = userMenuRef.current;
    if (!el) return;
    const onBeforeToggle = (ev: Event) => {
      if ((ev as ToggleEvent).newState === 'open') {
        setUserMenuOpen(true);
      }
    };
    const onToggle = (ev: Event) => {
      const open = (ev as ToggleEvent).newState === 'open';
      setUserMenuOpen(open);
      if (open) {
        setTip(null);
        positionPopoverFallback(
          userMenuBtnRef.current,
          el,
          showFullContent ? 'top' : 'right-end',
          240,
        );
      }
    };
    el.addEventListener('beforetoggle', onBeforeToggle);
    el.addEventListener('toggle', onToggle);
    return () => {
      el.removeEventListener('beforetoggle', onBeforeToggle);
      el.removeEventListener('toggle', onToggle);
    };
  }, [showFullContent]);

  useEffect(() => {
    safeHidePopover(seriesMenuRef.current);
    safeHidePopover(userMenuRef.current);
    setSeriesMenuOpen(false);
    setUserMenuOpen(false);
    setTip(null);
  }, [isCollapsed]);

  useEffect(() => {
    if (userMenuOpen && focusUserMenuOnOpenRef.current) {
      focusUserMenuOnOpenRef.current = false;
      userMenuRef.current
        ?.querySelector<HTMLElement>('[role="menuitem"], [role="menuitemradio"]')
        ?.focus();
    }
  }, [userMenuOpen]);

  const closeSeriesMenu = (restoreFocus = false) => {
    safeHidePopover(seriesMenuRef.current);
    setSeriesMenuOpen(false);
    if (restoreFocus) seriesBtnRef.current?.focus();
  };

  const closeUserMenu = (restoreFocus = false) => {
    safeHidePopover(userMenuRef.current);
    setUserMenuOpen(false);
    if (restoreFocus) userMenuBtnRef.current?.focus();
  };

  const handleSeriesTriggerClick = () => {
    if (hasNativeInvoker()) return;
    if (seriesMenuOpen) {
      closeSeriesMenu();
      return;
    }
    if (seriesList.length === 0) loadSeries();
    setTip(null);
    setSeriesMenuOpen(true);
    safeShowPopover(seriesMenuRef.current, seriesBtnRef.current);
    positionPopoverFallback(
      seriesBtnRef.current,
      seriesMenuRef.current,
      showFullContent ? 'bottom' : 'right-start',
      260,
    );
  };

  const handleUserMenuTriggerClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (e.detail === 0) focusUserMenuOnOpenRef.current = true;
    if (hasNativeInvoker()) return;
    if (userMenuOpen) {
      closeUserMenu();
      return;
    }
    setTip(null);
    setUserMenuOpen(true);
    safeShowPopover(userMenuRef.current, userMenuBtnRef.current);
    positionPopoverFallback(
      userMenuBtnRef.current,
      userMenuRef.current,
      showFullContent ? 'top' : 'right-end',
      240,
    );
  };

  const handleUserMenuTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      focusUserMenuOnOpenRef.current = true;
      if (!userMenuOpen) {
        e.currentTarget.click();
      } else {
        userMenuRef.current
          ?.querySelector<HTMLElement>('[role="menuitem"], [role="menuitemradio"]')
          ?.focus();
      }
    }
  };

  const handleMenuKeyDown = (
    e: React.KeyboardEvent<HTMLDivElement>,
    closeMenu: (restoreFocus?: boolean) => void,
  ) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      closeMenu(true);
      return;
    }
    if (e.key === 'Tab') {
      closeMenu(false);
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const items = Array.from(
      e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"]'),
    );
    if (!items.length) return;
    e.preventDefault();
    const idx = items.indexOf(document.activeElement as HTMLElement);
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? items.length - 1
          : (idx + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  };

  const railTip = (text: string) =>
    isCollapsed
      ? {
          onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
            const r = e.currentTarget.getBoundingClientRect();
            setTip({ text, top: r.top + r.height / 2, left: r.right + 10 });
          },
          onFocus: (e: React.FocusEvent<HTMLElement>) => {
            const r = e.currentTarget.getBoundingClientRect();
            setTip({ text, top: r.top + r.height / 2, left: r.right + 10 });
          },
          onMouseLeave: () => setTip(null),
          onBlur: () => setTip(null),
        }
      : {};

  const searchParams = new URLSearchParams(location.search);
  const chapterId = searchParams.get('chapterId');
  // chapterId is usually a GUID; prefer explicit activeChapterNumber when available.
  const rawChapterNum = chapterId?.replace(/^chapter-?/i, '').replace(/^chap-?/i, '') ?? '';
  const cleanChapterNum =
    typeof activeChapterNumber === 'number' && activeChapterNumber > 0
      ? String(activeChapterNumber).padStart(2, '0')
      : /^\d+$/.test(rawChapterNum)
        ? rawChapterNum.padStart(2, '0')
        : null;
  const displayChapterNum =
    typeof activeChapterNumber === 'number' && activeChapterNumber > 0
      ? String(activeChapterNumber)
      : cleanChapterNum
        ? String(Number(cleanChapterNum))
        : null;

  const KNOWN_ROLE_KEYS = new Set([
    'producer',
    'writer',
    'artist',
    'letterer',
    'editor',
    'publisher',
    'admin',
    'reader',
    'member',
  ]);
  const resolvedRoleKey = (() => {
    const candidates = [currentUser.workspaceRole, currentUser.activeRoles?.[0], currentUser.role];
    for (const candidate of candidates) {
      if (!candidate) continue;
      const lower = String(candidate).trim().toLowerCase();
      if (lower === 'administrator') return 'admin';
      if (KNOWN_ROLE_KEYS.has(lower)) return lower;
    }
    if (location.pathname.includes('/artist')) return 'artist';
    if (location.pathname.includes('/letterer')) return 'letterer';
    if (location.pathname.includes('/editor')) return 'editor';
    if (location.pathname.includes('/script')) return 'writer';
    return 'member';
  })();
  const memberProfile = profileAppearance && currentUser.role === 'USER';
  const showBrandHeader = profileAppearance || accountLevel || studioHome;
  const savedArtwork =
    currentUser.role === 'USER' && !artworkUrl ? readStudioSidebarArtwork() : null;
  const sidebarArtworkUrl =
    currentUser.role === 'USER'
      ? (artworkUrl ?? STUDIO_SIDEBAR_ARTWORK.find(({ id }) => id === savedArtwork)?.src)
      : undefined;
  const userRoleDisplay = memberProfile
    ? ''
    : t(`navigation.roles.${resolvedRoleKey}`, t('navigation.roles.member'));

  const matchedSeries = seriesId ? seriesList.find((s) => s.id === seriesId) : undefined;
  const seriesStatusMeta = (() => {
    if (
      matchedSeries ||
      activeSeries?.isCompleted !== undefined ||
      activeSeries?.chaptersCount !== undefined
    ) {
      const isCompleted = matchedSeries?.isCompleted ?? activeSeries?.isCompleted ?? false;
      const chaptersCount = matchedSeries?.chaptersCount ?? activeSeries?.chaptersCount ?? 0;
      if (isCompleted) {
        return {
          label: t('workspace.studioHub.series.statusCompleted', 'Hoàn thành'),
          className: 'bg-stone-200/80 text-stone-700',
          dotClass: 'bg-stone-500',
        };
      }
      if (chaptersCount === 0) {
        return {
          label: t('workspace.studioHub.series.statusPreProd', 'Tiền kỳ'),
          className: 'bg-amber-100 text-amber-800',
          dotClass: 'bg-amber-500',
        };
      }
      return {
        label: t('workspace.studioHub.series.statusInProd', 'Đang sản xuất'),
        className: 'bg-emerald-50 text-emerald-700',
        dotClass: 'bg-emerald-500',
      };
    }
    if (seriesId && activeSeries?.status) {
      const normalized = activeSeries.status.toLowerCase();
      if (normalized.includes('complet')) {
        return {
          label: t('workspace.studioHub.series.statusCompleted', 'Hoàn thành'),
          className: 'bg-stone-200/80 text-stone-700',
          dotClass: 'bg-stone-500',
        };
      }
      if (normalized.includes('pre')) {
        return {
          label: t('workspace.studioHub.series.statusPreProd', 'Tiền kỳ'),
          className: 'bg-amber-100 text-amber-800',
          dotClass: 'bg-amber-500',
        };
      }
      if (normalized.includes('prod')) {
        return {
          label: t('workspace.studioHub.series.statusInProd', 'Đang sản xuất'),
          className: 'bg-emerald-50 text-emerald-700',
          dotClass: 'bg-emerald-500',
        };
      }
    }
    return {
      label: userRoleDisplay,
      className: 'bg-stone-200/70 text-stone-700',
      dotClass: null as string | null,
    };
  })();

  const seriesLabel = t('navigation.sidebar.seriesLabel', {
    title: seriesId
      ? activeSeries?.title || t('navigation.sidebar.activeSeriesFallback', 'Bộ truyện')
      : t('navigation.sidebar.chooseSeries', 'Chọn Series'),
  });
  const seriesTitle = seriesId
    ? activeSeries?.title || t('navigation.sidebar.activeSeriesFallback', 'Bộ truyện')
    : activeWorkspace?.name || t('navigation.sidebar.chooseSeries', 'Chọn Series...');
  const seriesInitials = titleInitials(seriesTitle);
  const themeLabel = t('navigation.sidebar.appearance', 'Giao diện thanh bên');
  const themeName = (id: SidebarTheme) => t(`navigation.sidebar.themes.${id}`);
  const { colorMode, setColorMode } = useColorMode();
  const colorModeLabel = t('navigation.sidebar.colorMode');
  const colorModeIcons: Record<ColorMode, typeof Sun> = { light: Sun, dark: Moon, system: Monitor };
  const profileSettingsLabel = t('navigation.sidebar.profileAndSettings', 'Hồ sơ & cài đặt');
  const logoutLabel = t('navigation.menu.logout', 'Đăng xuất');
  const isProducer =
    isProducerProp ??
    (currentUser.workspaceRole === 'PRODUCER' ||
      currentUser.role === 'ADMINISTRATOR' ||
      String(currentUser.workspaceRole).toUpperCase() === 'ADMINISTRATOR');

  /** Một bộ chuyển series cho mọi vai; mỗi vai giữ cách điều hướng sẵn có của mình. */
  const switchSeries = (e: React.MouseEvent, newSid: string) => {
    closeSeriesMenu();
    if (!workspaceId || newSid === seriesId) return;
    onSelectSeries?.(newSid);
    if (isProducer && seriesId) {
      navigate(buildSeriesPath(workspaceId, newSid, producerSeriesSub()));
      return;
    }
    if (isEditorSeries || isLettererSeries) {
      // Stay on the same screen and tab in the new series; chapter-level params do not carry over.
      let newPath = location.pathname.replace(
        `/series/${encodeURIComponent(seriesId || '')}`,
        `/series/${encodeURIComponent(newSid)}`,
      );
      if (!newPath.includes(`/series/${encodeURIComponent(newSid)}`)) {
        const memberRole = String(currentUser.workspaceRole || currentUser.role || '');
        const sub =
          memberRole === 'ARTIST' ? 'artist' : memberRole === 'WRITER' ? 'script' : 'production';
        newPath = `/workspaces/${encodeURIComponent(workspaceId)}/series/${encodeURIComponent(newSid)}/${sub}`;
      }
      const nextParams = new URLSearchParams(location.search);
      ['chapter', 'page', 'lang', 'sub'].forEach((key) => nextParams.delete(key));
      const searchStr = nextParams.toString();
      const targetUrl = `${newPath}${searchStr ? `?${searchStr}` : ''}`;
      if (onNavigate) onNavigate(targetUrl);
      else navigate(targetUrl);
      return;
    }
    const memberRole = String(currentUser.workspaceRole || currentUser.role || '').toUpperCase();
    if (memberRole === 'WRITER' || memberRole === 'ARTIST' || memberRole === 'LETTERER') {
      handleNavClick(e, buildSeriesPath(workspaceId, newSid));
      return;
    }
    handleNavClick(
      e,
      getRoleDefaultPath(currentUser.workspaceRole || currentUser.role, workspaceId, newSid),
    );
  };

  /** The producer stays on the same series screen; it is read from the segment after the series id
   *  (matching the whole path made every route look like '/workspace…' and land on production). */
  const producerSeriesSub = () => {
    const screen = location.pathname.match(/\/series\/[^/]+\/([^/]+)/)?.[1] ?? '';
    if (['bible', 'revenue', 'script-pool', 'story', 'settings'].includes(screen)) return screen;
    if (['production', 'chapters', 'export', 'workspace'].includes(screen)) return 'production';
    return 'overview';
  };
  // Lối về luôn lên đúng một cấp: series → tổng quan studio, studio → tất cả studio (plan 17 §3.7).
  const { href: backToStudioHref, label: backLabel } = buildBackLink(workspaceId, seriesId, t);
  const studioName = activeWorkspace?.name || t('navigation.producer.studioGroup', 'Studio');

  const trackMenuHl = (el: HTMLElement) =>
    setMenuHl({ list: el.dataset.list ?? '', y: el.offsetTop, h: el.offsetHeight });
  const menuHlStyle = (list: string) =>
    menuHl?.list === list
      ? ({ '--y': `${menuHl.y}px`, '--h': `${menuHl.h}px` } as React.CSSProperties)
      : undefined;

  const seriesPopoverEl = (
    <div
      ref={attachSeriesMenu}
      id={seriesMenuId}
      popover='auto'
      data-placement={showFullContent ? 'bottom' : 'right-start'}
      data-testid='sidebar-series-menu'
      data-open={seriesMenuOpen}
      className='u037s-menu pf-sb-popover pf-sb-popover-menu w-[272px] rounded-xl shadow-xl p-1.5'
    >
      {seriesMenuOpen && (
        <div
          role='menu'
          aria-labelledby={seriesTriggerId}
          onKeyDown={(e) => handleMenuKeyDown(e, closeSeriesMenu)}
          onPointerLeave={() => setMenuHl(null)}
        >
          {seriesId && (
            <>
              <div
                className='u037s-list'
                data-hl={menuHl?.list === 'studio'}
                style={menuHlStyle('studio')}
              >
                <span className='u037s-hl' aria-hidden='true' />
                <button
                  type='button'
                  role='menuitem'
                  data-list='studio'
                  data-testid='sidebar-series-menu-studio'
                  onPointerEnter={(e) => trackMenuHl(e.currentTarget)}
                  onFocus={(e) => trackMenuHl(e.currentTarget)}
                  onClick={(e) => {
                    closeSeriesMenu();
                    handleNavClick(e, backToStudioHref);
                  }}
                  style={{ '--i': 0 } as React.CSSProperties}
                  className='u037s-it relative w-full flex items-center gap-2.5 px-2 py-2 rounded-lg text-left cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--sb-accent)]'
                >
                  <span className='pf-sb-surface w-8 h-8 shrink-0 rounded-md flex items-center justify-center'>
                    <ArrowLeft className='w-4 h-4 text-[var(--sb-accent)]' aria-hidden='true' />
                  </span>
                  <span className='min-w-0 flex-1'>
                    <span className='block truncate pf-sb-text text-xs font-semibold'>
                      {backLabel}
                    </span>
                    <span className='block truncate pf-sb-muted text-xs'>{studioName}</span>
                  </span>
                </button>
              </div>
              <div className='my-1.5 border-t border-[var(--sb-border)]' role='separator' />
            </>
          )}
          <p className='pf-sb-muted px-2 pt-1 pb-1.5 flex items-center justify-between text-xs font-semibold'>
            <span>{t('navigation.sidebar.seriesInStudio', 'Bộ truyện trong Studio')}</span>
            {!loadingSeries && seriesList.length > 0 && (
              <span className='font-mono tabular-nums'>{seriesList.length}</span>
            )}
          </p>
          {loadingSeries && (
            <div className='p-3 text-xs text-center pf-sb-muted'>
              {t('navigation.sidebar.loading', 'Đang tải...')}
            </div>
          )}
          {!loadingSeries && seriesList.length === 0 && (
            <div className='p-3 text-xs text-center pf-sb-muted'>
              {t('navigation.sidebar.noSeries', 'Chưa có bộ truyện nào')}
            </div>
          )}
          {!loadingSeries && seriesList.length > 0 && (
            <div
              className='u037s-list max-h-64 overflow-y-auto'
              data-hl={menuHl?.list === 'series'}
              style={menuHlStyle('series')}
            >
              <span className='u037s-hl' aria-hidden='true' />
              {seriesList.map((s, i) => {
                const isSelected = s.id === seriesId;
                const order = { '--i': i + (seriesId ? 1 : 0) } as React.CSSProperties;
                return (
                  <button
                    type='button'
                    role='menuitemradio'
                    aria-checked={isSelected}
                    key={s.id}
                    data-list='series'
                    data-testid={`sidebar-series-option-${s.id}`}
                    onPointerEnter={(e) => trackMenuHl(e.currentTarget)}
                    onFocus={(e) => trackMenuHl(e.currentTarget)}
                    onClick={(e) => switchSeries(e, s.id)}
                    style={order}
                    className='u037s-it relative w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg text-left cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--sb-accent)]'
                  >
                    <span
                      className={`w-7 h-9 shrink-0 overflow-hidden rounded flex items-center justify-center font-serif text-xs font-bold ${
                        isSelected
                          ? 'bg-[var(--sb-accent)] text-white'
                          : 'bg-orange-50 text-[#C2410C] border border-orange-200/70'
                      }`}
                    >
                      {s.avatarUrl ? (
                        <AuthenticatedImage
                          src={s.avatarUrl}
                          alt=''
                          className='w-full h-full object-cover'
                          fallback={<span aria-hidden='true'>{titleInitials(s.title)}</span>}
                        />
                      ) : (
                        <span aria-hidden='true'>{titleInitials(s.title)}</span>
                      )}
                    </span>
                    <span className='min-w-0 flex-1'>
                      <span
                        className={`block truncate text-xs ${
                          isSelected
                            ? 'font-bold text-[var(--sb-accent)]'
                            : 'font-semibold pf-sb-text'
                        }`}
                      >
                        {s.title}
                      </span>
                      <span className='block truncate pf-sb-muted text-xs tabular-nums'>
                        {s.genre || 'Manga'} · {s.chaptersCount || 0}{' '}
                        {t('navigation.sidebar.chaptersCount', 'chương')}
                      </span>
                    </span>
                    {isSelected && (
                      <Check
                        className='u037s-ck w-4 h-4 shrink-0 text-[var(--sb-accent)]'
                        style={order}
                        aria-hidden='true'
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );

  const userMenuPopoverEl = (
    <div
      ref={userMenuRef}
      id={userMenuId}
      popover='auto'
      data-placement={showFullContent ? 'top' : 'right-end'}
      data-testid='sidebar-user-menu'
      className='pf-sb-popover pf-sb-popover-menu w-[228px] rounded-xl shadow-2xl p-1.5'
    >
      {userMenuOpen && (
        <div
          role='menu'
          aria-labelledby={userMenuTriggerId}
          onKeyDown={(e) => handleMenuKeyDown(e, closeUserMenu)}
        >
          <div className='px-2.5 py-2 border-b border-[var(--sb-border)] mb-1'>
            <p className='pf-sb-text text-xs font-semibold truncate'>{currentUser.name}</p>
            <p className='pf-sb-muted text-xs truncate'>{userRoleDisplay}</p>
          </div>

          <button
            type='button'
            role='menuitem'
            data-testid='sidebar-menu-profile-btn'
            onClick={(e) => {
              closeUserMenu();
              handleNavClick(e, '/profile');
            }}
            className='pf-sb-action w-full min-h-9 px-2.5 py-1.5 flex items-center gap-2.5 rounded-lg text-xs font-medium cursor-pointer text-left transition-colors'
          >
            <UserCircle className='w-4 h-4 shrink-0' aria-hidden='true' />
            <span className='truncate'>{profileSettingsLabel}</span>
          </button>

          {onChangeTheme && (
            <>
              <hr className='my-1.5 border-[var(--sb-border)]' />
              <div role='group' aria-label={themeLabel}>
                <div className='pf-sb-muted px-2.5 py-1 text-xs font-semibold uppercase tracking-wider'>
                  {themeLabel}
                </div>
                {SIDEBAR_THEMES.map((opt) => {
                  const selected = opt.id === theme;
                  return (
                    <button
                      key={opt.id}
                      type='button'
                      role='menuitemradio'
                      aria-checked={selected}
                      data-testid={`sidebar-theme-${opt.id}`}
                      onClick={() => {
                        onChangeTheme(opt.id);
                        closeUserMenu();
                      }}
                      className={`pf-sb-action w-full min-h-9 px-2.5 py-1.5 flex items-center gap-2.5 rounded-lg text-xs cursor-pointer text-left transition-colors ${
                        selected ? 'font-semibold' : ''
                      }`}
                      style={selected ? { fontWeight: 600 } : undefined}
                    >
                      <span
                        className='w-4 h-4 rounded-full shrink-0 border flex items-center justify-center'
                        style={{ background: opt.bg, borderColor: colors.decorativeLineStrong }}
                        aria-hidden='true'
                      >
                        <span
                          className='w-1.5 h-1.5 rounded-full'
                          style={{ background: opt.accent }}
                        />
                      </span>
                      <span className='flex-1 truncate'>{themeName(opt.id)}</span>
                      {selected && (
                        <Check className='w-4 h-4 shrink-0 text-orange-600' aria-hidden='true' />
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {IS_DARK_MODE_ENABLED && (
            <>
              <hr className='my-1.5 border-[var(--sb-border)]' />
              <div role='group' aria-label={colorModeLabel}>
                <div className='pf-sb-muted px-2.5 py-1 text-xs font-semibold uppercase tracking-wider'>
                  {colorModeLabel}
                </div>
                {COLOR_MODES.map((mode) => {
                  const selected = mode === colorMode;
                  const Icon = colorModeIcons[mode];
                  return (
                    <button
                      key={mode}
                      type='button'
                      role='menuitemradio'
                      aria-checked={selected}
                      data-testid={`color-mode-${mode}`}
                      onClick={() => {
                        setColorMode(mode);
                        closeUserMenu();
                      }}
                      className={`pf-sb-action w-full min-h-9 px-2.5 py-1.5 flex items-center gap-2.5 rounded-lg text-xs cursor-pointer text-left transition-colors ${
                        selected ? 'font-semibold' : ''
                      }`}
                    >
                      <Icon className='w-4 h-4 shrink-0' aria-hidden='true' />
                      <span className='flex-1 truncate'>
                        {t(`navigation.sidebar.colorModes.${mode}`)}
                      </span>
                      {selected && (
                        <Check className='w-4 h-4 shrink-0 text-orange-600' aria-hidden='true' />
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {onOpenArtworkPicker && (
            <>
              <hr className='my-1.5 border-[var(--sb-border)]' />
              <button
                type='button'
                role='menuitem'
                data-testid='studio-sidebar-artwork-open'
                className='pf-sb-action w-full min-h-9 px-2.5 py-1.5 flex items-center gap-2.5 rounded-lg text-xs font-medium cursor-pointer text-left'
                onClick={() => {
                  closeUserMenu();
                  onOpenArtworkPicker();
                }}
              >
                <Image className='size-4 shrink-0' aria-hidden='true' />
                {t('profile.studio.sidebarArtwork.title')}
              </button>
            </>
          )}

          {onLogout && (
            <>
              <hr className='my-1.5 border-[var(--sb-border)]' />
              <button
                type='button'
                role='menuitem'
                data-testid='sidebar-logout-btn'
                onClick={() => {
                  closeUserMenu();
                  onLogout();
                }}
                className='w-full min-h-9 px-2.5 py-1.5 flex items-center gap-2.5 rounded-lg text-xs font-medium text-rose-500 hover:bg-rose-500/10 cursor-pointer text-left transition-colors'
              >
                <LogOut className='w-4 h-4 text-rose-500 shrink-0' aria-hidden='true' />
                <span className='truncate'>{logoutLabel}</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );

  return (
    <aside
      id={isMobileDrawer ? undefined : SIDEBAR_ID}
      data-sb-theme={theme}
      data-sb-artwork={sidebarArtworkUrl ? true : undefined}
      data-member-profile={memberProfile || undefined}
      data-admin-profile={(profileAppearance && !memberProfile) || undefined}
      style={{
        width: isMobileDrawer ? '100%' : showFullContent ? '256px' : '64px',
        ...(sidebarArtworkUrl ? { '--studio-sidebar-artwork': `url(${sidebarArtworkUrl})` } : {}),
      }}
      className={
        isMobileDrawer
          ? `pf-sidebar w-full flex flex-col select-none h-full overflow-hidden ${surfaceClassName || ''}`
          : `pf-sidebar hidden md:flex flex-col shrink-0 select-none z-20 h-full border-r overflow-hidden relative transition-[width] duration-200 ${
              showFullContent ? 'w-64' : 'w-16'
            } ${surfaceClassName || ''}`
      }
      data-collapsed={isCollapsed ? 'true' : 'false'}
      data-testid={isMobileDrawer ? 'mobile-sidebar-nav' : 'app-shell-sidebar'}
      aria-label={t('navigation.sidebar.mainMenuAria')}
    >
      <div className='flex flex-col h-full min-h-0'>
        {/* Header: lối về cấp studio (nhãn theo vai + tên studio) / tên studio + nút thu gọn */}
        <div className='pf-sb-chrome h-16 px-3 flex items-center justify-between border-b shrink-0'>
          {showFullContent ? (
            <div className='flex items-center justify-between w-full min-w-0'>
              {(accountLevel || studioHome) && !profileAppearance ? (
                <span className='flex items-center gap-2 px-1.5 min-w-0 select-none'>
                  <BrandMark size={24} tone={theme === 'paper' ? 'ink' : 'paper'} />
                  <span className='truncate pf-sb-text font-serif text-base font-medium tracking-tight'>
                    {t('workspace.studioHub.brand')}
                  </span>
                </span>
              ) : showBrandHeader ? (
                <span className='profile-sidebar-brand'>
                  <BrandMark size={24} tone={theme === 'paper' ? 'ink' : 'paper'} />
                  <span>
                    {t('workspace.studioHub.brand')}
                    <small>{t('workspace.studioHub.brandTagline')}</small>
                  </span>
                </span>
              ) : (
                <button
                  type='button'
                  data-testid='sidebar-workspace-switcher'
                  onClick={(e) => handleNavClick(e, backToStudioHref)}
                  className='pf-sb-action group/back flex items-center gap-2.5 py-1.5 pl-1.5 pr-2.5 rounded-lg cursor-pointer min-w-0 text-left transition-colors'
                >
                  <span className='pf-sb-surface w-8 h-8 shrink-0 rounded-md flex items-center justify-center'>
                    <ArrowLeft
                      className='w-4 h-4 text-[var(--sb-accent)] transition-transform duration-300 group-hover/back:-translate-x-0.5'
                      aria-hidden='true'
                    />
                  </span>
                  <span className='min-w-0'>
                    <span className='block truncate pf-sb-text text-xs font-bold'>{backLabel}</span>
                    <span className='block truncate pf-sb-muted text-xs'>{studioName}</span>
                  </span>
                </button>
              )}
              <div className='flex items-center gap-1.5 shrink-0 ml-2'>
                {handleToggle && !isMobileDrawer && (
                  <button
                    type='button'
                    onClick={handleToggle}
                    aria-label={toggleLabel}
                    title={toggleLabel}
                    aria-expanded={!isCollapsed}
                    aria-controls={SIDEBAR_ID}
                    data-testid='sidebar-rail-toggle-btn'
                    className='pf-sb-action w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer'
                  >
                    <PanelLeftClose className='w-4 h-4' />
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className='flex flex-col items-center justify-center w-full gap-1 py-1'>
              {showBrandHeader && (
                <BrandMark size={18} tone={theme === 'paper' ? 'ink' : 'paper'} />
              )}
              {!showBrandHeader && (
                <button
                  type='button'
                  data-testid='sidebar-workspace-switcher'
                  onClick={(e) => handleNavClick(e, backToStudioHref)}
                  className='pf-sb-action w-10 h-10 rounded-lg flex items-center justify-center transition-colors cursor-pointer'
                  title={backLabel}
                  {...railTip(backLabel)}
                >
                  <ArrowLeft className='w-4 h-4' />
                </button>
              )}
              {handleToggle && !isMobileDrawer && (
                <button
                  type='button'
                  onClick={handleToggle}
                  aria-label={toggleLabel}
                  title={toggleLabel}
                  aria-expanded={!isCollapsed}
                  aria-controls={SIDEBAR_ID}
                  data-testid='sidebar-rail-toggle-btn'
                  className='pf-sb-action w-8 h-7 rounded-md flex items-center justify-center transition-colors cursor-pointer'
                >
                  <PanelLeftOpen className='w-4 h-4' />
                </button>
              )}
            </div>
          )}
        </div>

        {studioHome && (
          <button
            type='button'
            className='pf-sb-action so-back'
            data-testid='sidebar-workspace-switcher'
            title={backLabel}
            aria-label={backLabel}
            onClick={(e) => handleNavClick(e, backToStudioHref)}
          >
            <ArrowLeft size={17} />
            {showFullContent && backLabel}
          </button>
        )}
        {/* A level change reloads the menu in place (lucian-286-sidebar-step.css). */}
        <div ref={stepRef} className='u286s-step flex flex-col flex-1 min-h-0'>
          {/* Thẻ bộ truyện đang mở: một kiểu đổi series cho mọi vai (Lucian #037). Producer ở trang chủ studio không có thẻ. */}
          {!showBrandHeader && (!isProducer || seriesId) && (
            <div className={`shrink-0 ${showFullContent ? 'px-3 py-3' : 'p-2'}`}>
              {showFullContent ? (
                <>
                  <button
                    ref={seriesBtnRef}
                    id={seriesTriggerId}
                    type='button'
                    data-testid='sidebar-series-selector'
                    aria-haspopup='menu'
                    aria-expanded={seriesMenuOpen}
                    onClick={handleSeriesTriggerClick}
                    {...invokerAttrs(seriesMenuId)}
                    className='u037s-chip pf-sb-surface w-full flex items-center gap-3 p-2.5 rounded-lg text-left cursor-pointer group border border-transparent hover:border-[var(--sb-accent)]'
                    title={seriesLabel}
                    aria-label={seriesLabel}
                  >
                    <span
                      ref={seriesTileRef}
                      className='w-10 h-[52px] shrink-0 overflow-hidden rounded-md bg-orange-50 border border-orange-200/70 text-[#C2410C] flex items-center justify-center font-serif text-sm font-bold'
                    >
                      {seriesId && matchedSeries?.avatarUrl ? (
                        <AuthenticatedImage
                          src={matchedSeries.avatarUrl}
                          alt=''
                          className='w-full h-full object-cover'
                          fallback={<span aria-hidden='true'>{seriesInitials}</span>}
                        />
                      ) : (
                        <span aria-hidden='true'>{seriesInitials}</span>
                      )}
                    </span>
                    <span className='min-w-0 flex-1'>
                      <span className='line-clamp-2 pf-sb-text text-[15px] font-bold leading-snug group-hover:text-[var(--sb-accent)] transition-colors'>
                        {seriesTitle}
                      </span>
                      <span className='mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs pf-sb-muted'>
                        {displayChapterNum && (
                          <span className='whitespace-nowrap font-semibold tabular-nums text-[var(--sb-accent)]'>
                            {`${t('navigation.breadcrumbs.chapters')} ${displayChapterNum}`}
                          </span>
                        )}
                        <span
                          data-testid='sidebar-series-status-badge'
                          className='inline-flex items-center gap-1.5 whitespace-nowrap'
                        >
                          {seriesStatusMeta.dotClass && (
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${seriesStatusMeta.dotClass}`}
                              aria-hidden='true'
                            />
                          )}
                          {seriesStatusMeta.label}
                        </span>
                      </span>
                    </span>
                    <ChevronDown
                      className='u037s-car pf-sb-muted w-4 h-4 group-hover:text-[var(--sb-text)] shrink-0'
                      aria-hidden='true'
                    />
                  </button>
                  {seriesPopoverEl}
                </>
              ) : (
                <>
                  <button
                    ref={seriesBtnRef}
                    id={seriesTriggerId}
                    type='button'
                    data-testid='sidebar-series-selector'
                    aria-haspopup='menu'
                    aria-expanded={seriesMenuOpen}
                    onClick={handleSeriesTriggerClick}
                    {...invokerAttrs(seriesMenuId)}
                    className='u037s-chip pf-sb-surface w-10 h-10 mx-auto rounded-lg flex items-center justify-center text-[var(--sb-accent)] cursor-pointer'
                    title={seriesLabel}
                    aria-label={seriesLabel}
                    {...railTip(seriesLabel)}
                  >
                    <BookOpen className='w-4 h-4' />
                  </button>
                  {seriesPopoverEl}
                </>
              )}
            </div>
          )}

          {/* Navigation Sections */}
          <nav
            ref={navRef}
            data-pill={Boolean(pill)}
            className={`u417s-nav relative flex-1 min-h-0 overflow-y-auto px-3 py-1 space-y-4 ${
              showFullContent ? '' : 'px-2'
            }`}
            aria-label={t('navigation.sidebar.mainNav', 'Điều hướng chính')}
            onScroll={() => setTip(null)}
          >
            <span
              aria-hidden='true'
              className='u417s-pill'
              data-shown={Boolean(pill)}
              data-ready={pillReady}
              style={
                pill
                  ? ({
                      '--px': `${pill.x}px`,
                      '--py': `${pill.y}px`,
                      '--pw': `${pill.w}px`,
                      '--ph': `${pill.h}px`,
                    } as React.CSSProperties)
                  : undefined
              }
            />
            {navSections.map((section, idx) => {
              const sectionLabel = section.section.trim();
              const itemOffset = navSections
                .slice(0, idx)
                .reduce((n, prev) => n + prev.items.length, 0);
              const isChapterSection =
                sectionLabel.toLowerCase().includes('chương') ||
                sectionLabel.toLowerCase().includes('chapter');

              return (
                <div
                  key={idx}
                  className={`space-y-1 ${idx > 0 ? 'pt-2 border-t border-[var(--sb-border)]' : ''}`}
                >
                  {showFullContent && sectionLabel.length > 0 ? (
                    <div className='px-2 py-1 flex items-center justify-between'>
                      <span className='pf-sb-muted text-xs uppercase tracking-wider font-bold truncate'>
                        {sectionLabel}
                      </span>
                      {isChapterSection && cleanChapterNum && (
                        <span className='text-xs font-mono text-orange-600 bg-orange-50 px-1.5 py-0.5 rounded font-semibold shrink-0 tabular-nums'>
                          {`CH.${cleanChapterNum}`}
                        </span>
                      )}
                    </div>
                  ) : null}

                  <div className='space-y-0.5'>
                    {section.items.map((item, i) => {
                      const itemBadge = item.badge ? (
                        renderBadge(item.badge)
                      ) : item.readOnly ? (
                        <Lock
                          className='w-3.5 h-3.5 pf-sb-muted shrink-0'
                          aria-hidden='true'
                          data-testid='sidebar-item-readonly-icon'
                        />
                      ) : undefined;
                      const itemBadgeLabel = item.badge
                        ? `${item.label}: ${
                            typeof item.badge === 'string' || typeof item.badge === 'number'
                              ? item.badge
                              : t('navigation.sidebar.statusBadge')
                          }`
                        : item.readOnly
                          ? t('navigation.sidebar.readOnlyBadge', 'Chỉ đọc')
                          : undefined;

                      const tipProps = railTip(item.tooltip || item.label);
                      return (
                        <SidebarItem
                          key={`${item.href}-${i}`}
                          href={`#${item.href}`}
                          currentPath={location.pathname}
                          active={pendingHref ? item.href === pendingHref : item.isActive}
                          icon={item.icon}
                          label={item.label}
                          badge={itemBadge}
                          badgeLabel={itemBadgeLabel}
                          title={showFullContent ? item.tooltip : undefined}
                          collapsed={!showFullContent}
                          colorClass={item.colorClass}
                          colorSquare={item.colorSquare}
                          showChevron={item.showChevron}
                          onClick={(event) => {
                            setPendingHref(item.href);
                            handleNavClick(event, item.href);
                          }}
                          style={{ '--i': itemOffset + i } as React.CSSProperties}
                          {...tipProps}
                          onMouseEnter={(e) => {
                            prefetchRoute(item.href, resolvedRoleKey);
                            tipProps.onMouseEnter?.(e);
                          }}
                          onFocus={(e) => {
                            prefetchRoute(item.href, resolvedRoleKey);
                            tipProps.onFocus?.(e);
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </nav>
        </div>

        {/* Footer: User Card + Unified Popover Settings Menu */}
        <div className='pf-sb-chrome p-3 border-t shrink-0'>
          {showFullContent ? (
            <div className='pf-sb-surface flex items-center justify-between gap-1 p-1.5 rounded-xl'>
              <button
                type='button'
                data-testid='sidebar-user-profile-btn'
                aria-current={profileAppearance ? 'page' : undefined}
                onClick={(e) => handleNavClick(e, '/profile')}
                title={profileSettingsLabel}
                aria-label={`${currentUser.name} — ${profileSettingsLabel}`}
                className='flex-1 flex items-center gap-2.5 p-1 rounded-lg text-left min-w-0 pf-sb-action cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-orange-500'
              >
                <SidebarUserAvatar user={currentUser} className='bg-[#EA580C] font-semibold' />
                <div className='flex flex-col min-w-0'>
                  <span className='pf-sb-text text-xs font-semibold truncate leading-tight'>
                    {currentUser.name}
                  </span>
                  <span className='pf-sb-muted text-xs truncate leading-tight'>
                    {userRoleDisplay}
                  </span>
                </div>
              </button>
              <button
                ref={userMenuBtnRef}
                id={userMenuTriggerId}
                type='button'
                data-testid='sidebar-user-menu-btn'
                aria-haspopup='menu'
                aria-expanded={userMenuOpen}
                aria-label={profileSettingsLabel}
                title={profileSettingsLabel}
                onClick={handleUserMenuTriggerClick}
                onKeyDown={handleUserMenuTriggerKeyDown}
                {...invokerAttrs(userMenuId)}
                className={`pf-sb-action w-9 h-9 rounded-lg flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-orange-500 ${
                  userMenuOpen ? 'ring-2 ring-orange-500' : ''
                }`}
              >
                <Settings className='w-4 h-4' aria-hidden='true' />
              </button>
              {userMenuPopoverEl}
            </div>
          ) : (
            <div className='flex flex-col items-center'>
              <button
                ref={userMenuBtnRef}
                id={userMenuTriggerId}
                type='button'
                data-testid='sidebar-user-menu-btn'
                aria-haspopup='menu'
                aria-expanded={userMenuOpen}
                aria-label={profileSettingsLabel}
                title={`${currentUser.name} (${userRoleDisplay})`}
                onClick={handleUserMenuTriggerClick}
                onKeyDown={handleUserMenuTriggerKeyDown}
                {...invokerAttrs(userMenuId)}
                className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 ${
                  userMenuOpen ? 'ring-2 ring-orange-500' : 'hover:ring-2 hover:ring-orange-400/60'
                }`}
                {...railTip(`${currentUser.name} · ${userRoleDisplay}`)}
              >
                <SidebarUserAvatar user={currentUser} className='bg-stone-900 font-bold' />
              </button>
              {userMenuPopoverEl}
            </div>
          )}
        </div>
      </div>

      {tip && (
        <div
          role='tooltip'
          className='fixed z-[70] px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap pointer-events-none shadow-lg -translate-y-1/2 bg-stone-900 text-white'
          style={{ left: tip.left, top: tip.top }}
        >
          {tip.text}
        </div>
      )}
    </aside>
  );
};
