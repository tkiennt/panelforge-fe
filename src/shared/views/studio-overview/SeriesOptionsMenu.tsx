import React, { useEffect, useId, useRef, useState } from 'react';
import { MoreVertical, ImagePlus, ImageOff, Edit2, Trash2, Users } from 'lucide-react';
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
  onOpenMembers?: (series: { id: string; title: string }) => void;
  onPickCover: (series: { id: string; title: string }) => void;
  onClearCover: (seriesId: string) => void;
  onEditSeries: (series: SeriesDto) => void;
  onDeleteSeries: (series: SeriesDto) => void;
}

/** Nút ⋮ (luôn hiển thị) + menu Popover API; hành động giữ nguyên như trước. */
export const SeriesOptionsMenu: React.FC<SeriesOptionsMenuProps> = ({
  series: s,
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
        className='focus-ring inline-flex size-9 shrink-0 items-center justify-center rounded-lg panel:rounded-none text-studio-ink-subtle transition-studio hover:bg-head-wash hover:text-studio-ink cursor-pointer'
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
        className={`pf-sb-popover-menu w-52 bg-studio-paper-pure rounded-xl panel:rounded-none shadow-xl panel:shadow-none border border-studio-line-soft panel:border-studio-ink p-1.5 text-studio-ink ${
          !hasNativeInvoker() && !menuOpen ? 'hidden' : ''
        }`}
      >
        {onOpenMembers && (
          <button
            type='button'
            onClick={() => runMenuAction(() => onOpenMembers({ id: s.id, title: s.title }))}
            className='focus-ring w-full text-left px-3 py-2 rounded-lg panel:rounded-none text-xs font-medium text-studio-ink-muted hover:bg-head-wash hover:text-studio-ink flex items-center gap-2 transition-studio cursor-pointer'
          >
            <Users className='w-3.5 h-3.5 text-studio-success shrink-0' aria-hidden='true' />
            <span>{t('workspace.studioHub.series.menuCrew')}</span>
          </button>
        )}
        <hr className='border-studio-line-soft my-1' />
        <button
          type='button'
          onClick={() => runMenuAction(() => onPickCover({ id: s.id, title: s.title }))}
          className='focus-ring w-full text-left px-3 py-2 rounded-lg panel:rounded-none text-xs font-medium text-studio-ink-muted hover:bg-head-wash hover:text-studio-ink flex items-center gap-2 transition-studio cursor-pointer'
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
            className='focus-ring w-full text-left px-3 py-2 rounded-lg panel:rounded-none text-xs font-medium text-studio-ink-muted hover:bg-head-wash hover:text-studio-ink flex items-center gap-2 transition-studio cursor-pointer'
          >
            <ImageOff className='w-3.5 h-3.5 text-studio-ink-subtle shrink-0' aria-hidden='true' />
            <span>{t('workspace.studioHub.series.menuClearCover')}</span>
          </button>
        )}
        <button
          type='button'
          onClick={() => runMenuAction(() => onEditSeries(s))}
          className='focus-ring w-full text-left px-3 py-2 rounded-lg panel:rounded-none text-xs font-medium text-studio-ink-muted hover:bg-head-wash hover:text-studio-ink flex items-center gap-2 transition-studio cursor-pointer'
        >
          <Edit2 className='w-3.5 h-3.5 text-studio-ink-muted shrink-0' aria-hidden='true' />
          <span>{t('workspace.studioHub.series.menuEdit')}</span>
        </button>
        <button
          type='button'
          onClick={() => runMenuAction(() => onDeleteSeries(s))}
          className='focus-ring w-full text-left px-3 py-2 rounded-lg panel:rounded-none text-xs font-medium text-studio-danger hover:bg-studio-danger-soft flex items-center gap-2 transition-studio cursor-pointer'
        >
          <Trash2 className='w-3.5 h-3.5 shrink-0' aria-hidden='true' />
          <span>{t('workspace.studioHub.series.menuDelete')}</span>
        </button>
      </div>
    </div>
  );
};
