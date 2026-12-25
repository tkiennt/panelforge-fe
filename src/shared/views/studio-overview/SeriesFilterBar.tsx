import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, LayoutGrid, Rows3, Search, SlidersHorizontal, X } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { formatGenre } from './formatters';
import {
  hasNativeInvoker,
  invokerAttrs,
  positionPopoverFallback,
  safeHidePopover,
  safeShowPopover,
} from './popoverMenu';

export type SeriesStatusFilter = 'ALL' | 'IN_PROD' | 'PRE_PROD' | 'COMPLETED';
export type SeriesSortBy = 'recent' | 'az' | 'za' | 'chapters';
export type SeriesViewMode = 'list' | 'grid';

export interface SeriesFilterBarProps<S extends string = SeriesSortBy> {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onClearSearch: () => void;
  genreFilter?: string;
  onGenreFilterChange?: (value: string) => void;
  availableGenres?: string[];
  directionFilter?: string;
  onDirectionFilterChange?: (value: string) => void;
  statusFilter?: SeriesStatusFilter;
  onStatusFilterChange?: (value: SeriesStatusFilter) => void;
  statusCounts?: { all: number; inProd: number; preProd: number; completed: number };
  sortBy: S;
  onSortByChange: (value: NoInfer<S>) => void;
  /** Thay bộ sắp xếp mặc định (mới cập nhật / A-Z / Z-A / số chương). */
  sortOptions?: Array<{ value: S; label: string }>;
  isFiltering?: boolean;
  onClearFilters?: () => void;
  /** Ẩn nút "Bộ lọc" (thể loại, định dạng đọc) cho bản rút gọn. */
  compactStatus?: boolean;
  showFilters?: boolean;
  /** Dính đầu trang khi cuộn (mặc định bật). */
  sticky?: boolean;
  viewMode?: SeriesViewMode;
  onViewModeChange?: (value: SeriesViewMode) => void;
}

const selectClass =
  'focus-ring w-full min-h-9 appearance-none cursor-pointer rounded-lg border border-studio-line-soft panel:rounded-none panel:border-studio-ink bg-studio-paper-pure py-1.5 pl-3 pr-8 text-xs font-medium text-studio-ink-muted shadow-2xs motion-safe:transition-studio hover:border-head-line font-sans';

const SelectField: React.FC<{
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}> = ({ id, label, value, onChange, children }) => (
  <div className='space-y-1.5'>
    <label htmlFor={id} className='block text-xs font-semibold text-studio-ink-muted'>
      {label}
    </label>
    <div className='relative'>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={selectClass}
      >
        {children}
      </select>
      <ChevronDown
        className='pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-studio-ink-subtle'
        aria-hidden='true'
      />
    </div>
  </div>
);

const noop = () => {};

export function SeriesFilterBar<S extends string = SeriesSortBy>({
  searchQuery,
  onSearchChange,
  onClearSearch,
  genreFilter = 'ALL',
  onGenreFilterChange = noop,
  availableGenres = [],
  directionFilter = 'ALL',
  onDirectionFilterChange = noop,
  statusFilter = 'ALL',
  onStatusFilterChange,
  statusCounts,
  sortBy,
  onSortByChange,
  sortOptions,
  isFiltering = false,
  onClearFilters = noop,
  compactStatus = false,
  showFilters = true,
  sticky = true,
  viewMode = 'list',
  onViewModeChange,
}: SeriesFilterBarProps<S>) {
  const { t } = useTranslation();
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  // Phím "/" nhảy vào ô tìm kiếm, trừ khi người dùng đang gõ ở ô nhập khác hoặc đang gõ IME.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest('input, textarea, select, [contenteditable="true"]')) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const onToggle = (e: Event) => {
      const open = (e as ToggleEvent).newState === 'open';
      setMenuOpen(open);
      if (open) positionPopoverFallback(triggerRef.current, menu);
    };
    menu.addEventListener('toggle', onToggle);
    return () => menu.removeEventListener('toggle', onToggle);
  }, []);

  const handleToggleClick = () => {
    if (hasNativeInvoker()) return;
    const menu = menuRef.current;
    if (!menuOpen) {
      positionPopoverFallback(triggerRef.current, menu);
      safeShowPopover(menu, triggerRef.current);
      setMenuOpen(true);
    } else {
      safeHidePopover(menu);
      setMenuOpen(false);
    }
  };

  // Chỉ thể loại và định dạng đọc tính là "bộ lọc"; trạng thái nằm ở tab, sắp xếp không tính.
  const directionLabel = (value: string) => {
    if (value === 'RTL') return t('workspace.studioHub.series.rtlOption');
    if (value === 'LTR') return t('workspace.studioHub.series.ltrOption');
    if (value === 'VERTICAL') return t('workspace.studioHub.series.verticalOption');
    return value;
  };
  const activeChips: Array<{ key: string; label: string; onRemove: () => void }> = [];
  if (genreFilter !== 'ALL') {
    activeChips.push({
      key: 'genre',
      label: t('workspace.studioHub.series.chipGenre', { value: formatGenre(genreFilter) }),
      onRemove: () => onGenreFilterChange('ALL'),
    });
  }
  if (directionFilter !== 'ALL') {
    activeChips.push({
      key: 'direction',
      label: t('workspace.studioHub.series.chipDirection', {
        value: directionLabel(directionFilter),
      }),
      onRemove: () => onDirectionFilterChange('ALL'),
    });
  }
  const activeFilterCount = activeChips.length;

  const statusTabs: Array<{ id: SeriesStatusFilter; label: string; count: number }> = [
    { id: 'ALL', label: t('workspace.studioHub.series.tabAll'), count: statusCounts?.all ?? 0 },
    {
      id: 'IN_PROD',
      label: t('workspace.studioHub.series.statusInProd'),
      count: statusCounts?.inProd ?? 0,
    },
    {
      id: 'PRE_PROD',
      label: t('workspace.studioHub.series.statusPreProd'),
      count: statusCounts?.preProd ?? 0,
    },
    {
      id: 'COMPLETED',
      label: t('workspace.studioHub.series.statusCompleted'),
      count: statusCounts?.completed ?? 0,
    },
  ];

  const viewOptions: Array<{ id: SeriesViewMode; label: string; icon: React.ReactNode }> = [
    {
      id: 'list',
      label: t('workspace.studioHub.series.viewList'),
      icon: <Rows3 className='size-3.5' aria-hidden='true' />,
    },
    {
      id: 'grid',
      label: t('workspace.studioHub.series.viewGrid'),
      icon: <LayoutGrid className='size-3.5' aria-hidden='true' />,
    },
  ];

  return (
    <div
      className={`${sticky ? 'sticky top-0 z-20 -mx-1 border-b border-studio-line-soft/70 bg-studio-canvas px-1 pt-2 pb-2.5' : ''} space-y-3 font-sans`}
      id='series-filters-wrapper'
    >
      <div className='flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-studio-line-soft/80 dark:border-stone-800'>
        {onStatusFilterChange && compactStatus ? (
          <select
            className='so-select'
            aria-label={t('workspace.producerStudioOverview.home.status')}
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value as SeriesStatusFilter)}
          >
            {statusTabs.map((tab) => (
              <option key={tab.id} value={tab.id}>
                {tab.id === 'ALL'
                  ? t('workspace.producerStudioOverview.home.all')
                  : tab.label + ' (' + tab.count + ')'}
              </option>
            ))}
          </select>
        ) : onStatusFilterChange ? (
          <div className='-mb-px flex flex-wrap items-center gap-x-5 panel:gap-1 text-sm font-medium'>
            {statusTabs.map((tab) => {
              const isSelected = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type='button'
                  aria-pressed={isSelected}
                  onClick={() => onStatusFilterChange(tab.id)}
                  className={`series-filter-pill focus-ring inline-flex items-center gap-1.5 border-b-2 py-2.5 panel:border panel:border-studio-ink panel:px-2 panel:py-1.5 motion-safe:transition-studio cursor-pointer whitespace-nowrap ${
                    isSelected
                      ? 'border-accent font-semibold text-studio-ink panel:bg-studio-ink panel:text-studio-paper-pure'
                      : `border-transparent hover:border-studio-ink hover:text-studio-ink ${
                          tab.count === 0 ? 'text-studio-ink-subtle' : 'text-studio-ink-muted'
                        }`
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full panel:rounded-none px-1.5 text-xs tabular-nums ${
                      isSelected
                        ? 'bg-accent-soft text-accent-dark panel:bg-studio-ink panel:text-studio-paper-pure'
                        : 'bg-studio-hover text-studio-ink-subtle'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div />
        )}

        <div className='flex flex-wrap items-center gap-2 min-w-0 pb-2'>
          <div className='relative w-full sm:w-64'>
            <Search
              className='w-4 h-4 text-studio-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none'
              aria-hidden='true'
            />
            {!searchQuery && (
              <kbd
                title={t('workspace.studioHub.series.searchShortcutHint')}
                className='pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-studio-line-soft bg-studio-hover px-1.5 font-mono text-xs text-studio-ink-subtle'
              >
                /
              </kbd>
            )}
            <input
              ref={searchRef}
              type='text'
              id='series-search'
              aria-keyshortcuts='/'
              aria-label={t('workspace.portal.searchLabel')}
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t('workspace.studioHub.series.searchPlaceholder')}
              className='focus-ring w-full min-h-9 bg-studio-paper-pure pl-9 pr-8 py-1.5 rounded-lg border border-studio-line-soft panel:rounded-none panel:border-studio-ink focus:border-accent text-studio-ink placeholder:text-studio-ink-faint text-xs font-medium shadow-2xs motion-safe:transition-studio font-sans'
            />
            {searchQuery && (
              <button
                type='button'
                onClick={onClearSearch}
                className='focus-ring absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-studio-ink-subtle hover:text-studio-ink-muted cursor-pointer'
                aria-label={t('workspace.portal.clearSearch')}
              >
                <X className='w-3.5 h-3.5' aria-hidden='true' />
              </button>
            )}
          </div>

          <select
            id='series-sort-select'
            aria-label={t('workspace.shelf.search.sort')}
            value={sortBy}
            onChange={(e) => {
              const next = (sortOptions ?? []).find((o) => o.value === e.target.value);
              if (next) onSortByChange(next.value);
              else onSortByChange(e.target.value as S);
            }}
            className='focus-ring min-h-9 shrink-0 cursor-pointer rounded-lg border border-studio-line-soft panel:rounded-none panel:border-studio-ink bg-studio-paper-pure py-1.5 pl-3 pr-8 text-xs font-medium text-studio-ink-muted shadow-2xs motion-safe:transition-studio hover:border-head-line font-sans'
          >
            {sortOptions ? (
              sortOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))
            ) : (
              <>
                <option value='recent'>{t('workspace.studioHub.series.sortRecent')}</option>
                <option value='az'>{t('workspace.studioHub.series.sortAz')}</option>
                <option value='za'>{t('workspace.studioHub.series.sortZa')}</option>
                <option value='chapters'>{t('workspace.studioHub.series.sortChapters')}</option>
              </>
            )}
          </select>

          <div className={showFilters ? 'relative shrink-0' : 'hidden'}>
            <button
              ref={triggerRef}
              type='button'
              aria-expanded={menuOpen}
              aria-controls={menuId}
              {...invokerAttrs(menuId)}
              onClick={handleToggleClick}
              data-testid='series-filters-trigger'
              className={`focus-ring inline-flex min-h-9 items-center gap-1.5 rounded-lg panel:rounded-none border panel:border-studio-ink px-3 py-1.5 text-xs font-semibold shadow-2xs motion-safe:transition-studio cursor-pointer ${
                activeFilterCount > 0
                  ? 'border-accent bg-accent-soft text-accent-dark panel:bg-studio-ink panel:text-studio-paper-pure'
                  : 'border-studio-line-soft bg-studio-paper-pure text-studio-ink-muted hover:border-head-line hover:text-studio-ink'
              }`}
            >
              <SlidersHorizontal className='size-3.5' aria-hidden='true' />
              <span>
                {activeFilterCount > 0
                  ? t('workspace.studioHub.series.filtersButtonCount', {
                      count: activeFilterCount,
                    })
                  : t('workspace.studioHub.series.filtersButton')}
              </span>
            </button>

            <div
              ref={menuRef}
              id={menuId}
              popover='auto'
              data-placement='bottom-end'
              aria-label={t('workspace.studioHub.series.filtersButton')}
              className={`pf-sb-popover-menu w-72 max-w-[calc(100vw-2rem)] space-y-4 rounded-xl panel:rounded-none panel:border-studio-ink border border-studio-line-soft bg-studio-paper-pure p-4 text-studio-ink shadow-xl ${
                !hasNativeInvoker() && !menuOpen ? 'hidden' : ''
              }`}
            >
              {availableGenres && availableGenres.length > 0 && (
                <SelectField
                  id={`${menuId}-genre`}
                  label={t('workspace.studioHub.series.genreLabel')}
                  value={genreFilter}
                  onChange={onGenreFilterChange}
                >
                  <option value='ALL'>{t('workspace.studioHub.series.allGenres')}</option>
                  {availableGenres.map((g) => (
                    <option key={g} value={g}>
                      {formatGenre(g)}
                    </option>
                  ))}
                </SelectField>
              )}

              <SelectField
                id={`${menuId}-format`}
                label={t('workspace.studioHub.series.readingFormatLabel')}
                value={directionFilter}
                onChange={onDirectionFilterChange}
              >
                <option value='ALL'>{t('workspace.studioHub.series.allDirections')}</option>
                <option value='RTL'>{t('workspace.studioHub.series.rtlOption')}</option>
                <option value='LTR'>{t('workspace.studioHub.series.ltrOption')}</option>
                <option value='VERTICAL'>{t('workspace.studioHub.series.verticalOption')}</option>
              </SelectField>

              <div className='flex items-center justify-end border-t border-studio-line-soft pt-3'>
                <button
                  type='button'
                  onClick={onClearFilters}
                  disabled={!isFiltering}
                  className='focus-ring inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-head-line bg-accent-soft px-3.5 text-xs font-semibold text-accent-dark motion-safe:transition-studio hover:bg-studio-accent-soft disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer'
                >
                  <X className='w-3.5 h-3.5' aria-hidden='true' />
                  <span>{t('workspace.studioHub.series.clearFilters')}</span>
                </button>
              </div>
            </div>
          </div>

          {onViewModeChange && (
            <div
              role='group'
              aria-label={t('workspace.studioHub.series.viewToggleAria')}
              className='inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-studio-line-soft panel:rounded-none panel:border-studio-ink bg-studio-paper-pure p-0.5 shadow-2xs panel:gap-0 panel:p-0'
            >
              {viewOptions.map((opt) => {
                const isSelected = viewMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    title={opt.label}
                    type='button'
                    aria-pressed={isSelected}
                    onClick={() => onViewModeChange(opt.id)}
                    data-testid={`series-view-${opt.id}`}
                    className={`focus-ring inline-flex min-h-8 items-center gap-1.5 rounded-md panel:rounded-none px-2.5 text-xs font-medium motion-safe:transition-studio cursor-pointer ${
                      isSelected
                        ? 'bg-head-wash font-semibold text-studio-ink panel:bg-studio-ink panel:text-studio-paper-pure'
                        : 'text-studio-ink-subtle hover:text-studio-ink'
                    }`}
                  >
                    {opt.icon}
                    <span className={compactStatus ? 'sr-only' : ''}>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {activeChips.length > 0 && (
        <div className='flex flex-wrap items-center gap-2' data-testid='series-active-filters'>
          {activeChips.map((chip) => (
            <span
              key={chip.key}
              className='inline-flex max-w-full [overflow-wrap:anywhere] items-center gap-1 rounded-full panel:rounded-none border border-head-line bg-accent-soft py-0.5 pl-2.5 pr-1 text-xs font-medium text-accent-dark'
            >
              <span>{chip.label}</span>
              <button
                type='button'
                onClick={chip.onRemove}
                aria-label={t('workspace.studioHub.series.removeFilterAria', {
                  label: chip.label,
                })}
                className='focus-ring inline-flex size-5 items-center justify-center rounded-full hover:bg-studio-accent-soft cursor-pointer'
              >
                <X className='size-3' aria-hidden='true' />
              </button>
            </span>
          ))}
          <button
            type='button'
            onClick={onClearFilters}
            className='focus-ring min-h-7 rounded-lg px-2 text-xs font-semibold text-studio-ink-muted hover:text-studio-ink cursor-pointer'
          >
            {t('workspace.studioHub.series.clearAllChips')}
          </button>
        </div>
      )}
    </div>
  );
}
