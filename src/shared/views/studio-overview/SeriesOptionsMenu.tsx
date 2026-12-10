import React, { useEffect, useId, useRef, useState } from 'react';
import {
  MoreVertical,
  Sliders,
  ListOrdered,
  ImagePlus,
  ImageOff,
  Edit2,
  Trash2,
  Users,
} from 'lucide-react';
import type { SeriesDto } from '@/services/series.service';
import { useTranslation } from '@/lib/i18n';
import {
  hasNativeInvoker,
  invokerAttrs,
  positionPopoverFallback,
  safeHidePopover,
  safeShowPopover,
} from './popoverMenu';

export interface SeriesOptionsMenuProps {
  series: SeriesDto;
  onOpenPipeline: (series: { id: string; title: string }) => void;
  onOpenPresets: (series: { id: string; title: string }) => void;
  onOpenMembers?: (series: { id: string; title: string }) => void;
  onPickCover: (series: { id: string; title: string }) => void;
  onClearCover: (seriesId: string) => void;
  onEditSeries: (series: SeriesDto) => void;
  onDeleteSeries: (series: SeriesDto) => void;
}

/** Nút ⋮ (luôn hiển thị) + menu Popover API; hành động giữ nguyên như trước. */
export const SeriesOptionsMenu: React.FC<SeriesOptionsMenuProps> = ({
  series: s,
  onOpenPipeline,
  onOpenPresets,
  onOpenMembers,
  onPickCover,
  onClearCover,
  onEditSeries,
  onDeleteSeries,
}) => {
  const { t } = useTranslation();
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const onToggle = (e: Event) => {
      const open = (e as ToggleEvent).newState === 'open';
      setMenuOpen(open);
      if (open) {
        positionPopoverFallback(triggerRef.current, menu);
      }
    };
    menu.addEventListener('toggle', onToggle);
    return () => menu.removeEventListener('toggle', onToggle);
  }, []);

  const handleToggleMenuClick = () => {
    if (hasNativeInvoker()) return;
    const menu = menuRef.current;
    const nextOpen = !menuOpen;
    if (nextOpen) {
      positionPopoverFallback(triggerRef.current, menu);
      safeShowPopover(menu, triggerRef.current);
      setMenuOpen(true);
    } else {
      safeHidePopover(menu);
      setMenuOpen(false);
    }
  };

  const runMenuAction = (action: () => void) => {
    safeHidePopover(menuRef.current);
    setMenuOpen(false);
    action();
  };

  return (
    <div className='shrink-0' data-series-options-menu>
      <button
        ref={triggerRef}
        type='button'
        data-testid={`series-options-btn-${s.id}`}
        aria-label={t('workspace.seriesCard.optionsForSeries', { title: s.title })}
        aria-expanded={menuOpen}
        aria-controls={menuId}
        {...invokerAttrs(menuId)}
        onClick={handleToggleMenuClick}
        className='focus-ring inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-studio-ink-subtle transition-studio hover:bg-head-wash hover:text-studio-ink cursor-pointer'
      >
        <MoreVertical className='size-4' aria-hidden='true' />
      </button>

      <div
        ref={menuRef}
        id={menuId}
        popover='auto'
        data-placement='bottom-end'
        data-testid={`series-options-menu-${s.id}`}
        aria-label={t('workspace.seriesCard.optionsMenuAria', { title: s.title })}
        className={`pf-sb-popover-menu w-52 bg-studio-paper-pure rounded-xl shadow-xl border border-studio-line-soft p-1.5 text-studio-ink ${
          !hasNativeInvoker() && !menuOpen ? 'hidden' : ''
        }`}
      >
        <button
          type='button'
          onClick={() => runMenuAction(() => onOpenPipeline({ id: s.id, title: s.title }))}
          className='focus-ring w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-studio-ink-muted hover:bg-head-wash hover:text-studio-ink flex items-center gap-2 transition-studio cursor-pointer'
        >
          <Sliders className='w-3.5 h-3.5 text-blue-600 shrink-0' aria-hidden='true' />
          <span>{t('workspace.studioHub.series.menuPipeline')}</span>
        </button>
        <button
          type='button'
          onClick={() => runMenuAction(() => onOpenPresets({ id: s.id, title: s.title }))}
          className='focus-ring w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-studio-ink-muted hover:bg-head-wash hover:text-studio-ink flex items-center gap-2 transition-studio cursor-pointer'
        >
          <ListOrdered className='w-3.5 h-3.5 text-studio-ink-muted shrink-0' aria-hidden='true' />
          <span>{t('workspace.studioHub.series.menuTypography')}</span>
        </button>
        {onOpenMembers && (
          <button
            type='button'
            onClick={() => runMenuAction(() => onOpenMembers({ id: s.id, title: s.title }))}
            className='focus-ring w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-studio-ink-muted hover:bg-head-wash hover:text-studio-ink flex items-center gap-2 transition-studio cursor-pointer'
          >
            <Users className='w-3.5 h-3.5 text-emerald-600 shrink-0' aria-hidden='true' />
            <span>{t('workspace.studioHub.series.menuCrew')}</span>
          </button>
        )}
        <hr className='border-studio-line-soft my-1' />
        <button
          type='button'
          onClick={() => runMenuAction(() => onPickCover({ id: s.id, title: s.title }))}
          className='focus-ring w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-studio-ink-muted hover:bg-head-wash hover:text-studio-ink flex items-center gap-2 transition-studio cursor-pointer'
        >
          <ImagePlus className='w-3.5 h-3.5 text-accent-dark shrink-0' aria-hidden='true' />
          <span>
            {s.coverUrl
              ? t('workspace.studioHub.series.menuChangeCover')
              : t('workspace.studioHub.series.menuAddCover')}
          </span>
        </button>
        {s.coverUrl && (
          <button
            type='button'
            onClick={() => runMenuAction(() => onClearCover(s.id))}
            className='focus-ring w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-studio-ink-muted hover:bg-head-wash hover:text-studio-ink flex items-center gap-2 transition-studio cursor-pointer'
          >
            <ImageOff className='w-3.5 h-3.5 text-studio-ink-subtle shrink-0' aria-hidden='true' />
            <span>{t('workspace.studioHub.series.menuClearCover')}</span>
          </button>
        )}
        <button
          type='button'
          onClick={() => runMenuAction(() => onEditSeries(s))}
          className='focus-ring w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-studio-ink-muted hover:bg-head-wash hover:text-studio-ink flex items-center gap-2 transition-studio cursor-pointer'
        >
          <Edit2 className='w-3.5 h-3.5 text-studio-ink-muted shrink-0' aria-hidden='true' />
          <span>{t('workspace.studioHub.series.menuEdit')}</span>
        </button>
        <button
          type='button'
          onClick={() => runMenuAction(() => onDeleteSeries(s))}
          className='focus-ring w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-rose-700 hover:bg-rose-50 flex items-center gap-2 transition-studio cursor-pointer'
        >
          <Trash2 className='w-3.5 h-3.5 shrink-0' aria-hidden='true' />
          <span>{t('workspace.studioHub.series.menuDelete')}</span>
        </button>
      </div>
    </div>
  );
};
