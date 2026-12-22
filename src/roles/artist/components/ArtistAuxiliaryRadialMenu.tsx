import { useThemeColors } from '@/shared/lib/themeColors';
/**
 * Lucian UX/UI Prompt #011 · Radial floating button
 * Ported for PanelForge Manga Production Platform (Artist Auxiliary Tools)
 * MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#011
 */

import React, { useState, useRef, useEffect } from 'react';
import {
  Sparkles,
  Eye,
  EyeOff,
  User,
  Grid2x2,
  Wand2,
  Layers,
  BookmarkCheck,
  ShieldAlert,
} from 'lucide-react';
import '@/styles/modules/lucian/lucian-011.css';
import { useTranslation } from '@/lib/i18n';

interface BibleEntryReference {
  id: string;
  name: string;
  referenceImageUrl?: string | null;
}

interface ArtistAuxiliaryRadialMenuProps {
  canEditPages: boolean;
  isPencilStage?: boolean;
  isInkStage?: boolean;

  // Storyboard Overlay
  hasStoryboard?: boolean;
  showStoryboardOverlay?: boolean;
  onToggleStoryboardOverlay?: () => void;
  storyboardOpacity?: number;
  onStoryboardOpacityChange?: (opacity: number) => void;

  // Model Sheet Reference
  bibleEntries?: BibleEntryReference[];
  selectedBibleEntryId?: string | null;
  onSelectBibleEntry?: (id: string | null) => void;

  // AI Prompt Assist
  onOpenAiAssist?: () => void;

  // Layout Edit
  layoutEdit?: boolean;
  onToggleLayoutEdit?: () => void;
  disabledLayoutEdit?: boolean;

  // Ink Extra Tools
  pencilUnderlayVisible?: boolean;
  onTogglePencilUnderlay?: () => void;
  hasPencilArt?: boolean;
  safeZoneVisible?: boolean;
  onToggleSafeZone?: () => void;
}

export const ArtistAuxiliaryRadialMenu: React.FC<ArtistAuxiliaryRadialMenuProps> = ({
  canEditPages,
  isPencilStage = true,
  isInkStage = false,
  hasStoryboard = false,
  showStoryboardOverlay = false,
  onToggleStoryboardOverlay,
  storyboardOpacity = 50,
  onStoryboardOpacityChange,
  bibleEntries = [],
  selectedBibleEntryId = null,
  onSelectBibleEntry,
  onOpenAiAssist,
  layoutEdit = false,
  onToggleLayoutEdit,
  disabledLayoutEdit = false,
  pencilUnderlayVisible = true,
  onTogglePencilUnderlay,
  hasPencilArt = false,
  safeZoneVisible = false,
  onToggleSafeZone,
}) => {
  const { t } = useTranslation('artist');
  const colors = useThemeColors();
  const [isOpen, setIsOpen] = useState(false);
  const [modelSheetOpen, setModelSheetOpen] = useState(false);
  const [storyboardSliderOpen, setStoryboardSliderOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  // Click outside to close menu
  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setModelSheetOpen(false);
        setStoryboardSliderOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        setModelSheetOpen(false);
        setStoryboardSliderOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  return (
    <div
      ref={rootRef}
      className={`u011-wrapper ${isOpen ? 'is-open' : ''} shrink-0`}
      data-testid='artist-auxiliary-radial-menu'
    >
      {/* =========================================================================
          RADIAL SATELLITE ITEMS (Xòe rẻ quạt 90° từ góc dưới phải hướng vào Canvas)
          Tọa độ Arc:
          Item 0: x = -86px, y = -12px  (chếch ngang sang trái)
          Item 1: x = -74px, y = -50px  (chếch góc 45°)
          Item 2: x = -48px, y = -76px  (chếch góc 65°)
          Item 3: x = -12px, y = -88px  (hướng thẳng lên trên)
         ========================================================================= */}

      {/* 1. NÚT AI SINH MÔ TẢ VẼ (CẢ CẢNH) */}
      {canEditPages && onOpenAiAssist && (
        <button
          type='button'
          data-testid='radial-item-ai'
          onClick={() => {
            onOpenAiAssist();
            setIsOpen(false);
          }}
          className='u011-item'
          style={
            {
              '--item-x': '-86px',
              '--item-y': '-12px',
              '--item-bg': `linear-gradient(135deg, ${colors.decorativeViolet}, ${colors.decorativeVioletDeep})`,
            } as React.CSSProperties
          }
          title={t('radialMenu.aiTitle')}
          aria-label={t('radialMenu.aiLabel')}
        >
          <div className='u011-item-inner'>
            <Sparkles className='w-4 h-4' />
          </div>
          <span className='u011-item-label'>{t('radialMenu.aiLabel')}</span>
        </button>
      )}

      {/* 2. NÚT STORYBOARD HOẶC CHÌ NỀN (UNDERLAY) */}
      {isPencilStage ? (
        <div
          className='u011-item'
          style={
            {
              '--item-x': '-74px',
              '--item-y': '-50px',
              '--item-bg': showStoryboardOverlay
                ? `linear-gradient(135deg, ${colors.decorativeAccentStrong}, ${colors.decorativeAccentDeep})`
                : `linear-gradient(135deg, #78716C, ${colors.decorativeMuted})`,
            } as React.CSSProperties
          }
        >
          <button
            type='button'
            data-testid='radial-item-storyboard'
            onClick={() => {
              if (onToggleStoryboardOverlay) onToggleStoryboardOverlay();
              setStoryboardSliderOpen((v) => !v);
            }}
            disabled={!hasStoryboard}
            className='w-full h-full flex items-center justify-center rounded-full cursor-pointer disabled:opacity-40'
            title={
              hasStoryboard
                ? t('radialMenu.storyboardShowHideTitle')
                : t('radialMenu.storyboardEmptyTitle')
            }
            aria-label={t('radialMenu.storyboardAriaLabel')}
          >
            <div className='u011-item-inner'>
              {showStoryboardOverlay && hasStoryboard ? (
                <Eye className='w-4 h-4' />
              ) : (
                <EyeOff className='w-4 h-4' />
              )}
            </div>
            <span className='u011-item-label'>
              Storyboard{' '}
              {hasStoryboard ? `(${storyboardOpacity}%)` : t('radialMenu.storyboardMissing')}
            </span>
          </button>
        </div>
      ) : isInkStage && onTogglePencilUnderlay ? (
        <div
          className='u011-item'
          style={
            {
              '--item-x': '-74px',
              '--item-y': '-50px',
              '--item-bg': pencilUnderlayVisible
                ? 'linear-gradient(135deg, #0284C7, #0369A1)'
                : `linear-gradient(135deg, #78716C, ${colors.decorativeMuted})`,
            } as React.CSSProperties
          }
        >
          <button
            type='button'
            data-testid='radial-item-pencil-underlay'
            onClick={onTogglePencilUnderlay}
            disabled={!hasPencilArt}
            className='w-full h-full flex items-center justify-center rounded-full cursor-pointer disabled:opacity-40'
            title={
              hasPencilArt
                ? t('radialMenu.pencilUnderlayTitle')
                : t('radialMenu.pencilUnderlayEmptyTitle')
            }
            aria-label={t('radialMenu.pencilUnderlayAriaLabel')}
          >
            <div className='u011-item-inner'>
              <Layers className='w-4 h-4' />
            </div>
            <span className='u011-item-label'>{t('radialMenu.pencilUnderlayLabel')}</span>
          </button>
        </div>
      ) : null}

      {/* 3. NÚT MODEL SHEET QUICK-PICKER */}
      {onSelectBibleEntry && (
        <div
          className='u011-item'
          style={
            {
              '--item-x': '-48px',
              '--item-y': '-76px',
              '--item-bg':
                selectedBibleEntryId || modelSheetOpen
                  ? 'linear-gradient(135deg, #9333EA, #7E22CE)'
                  : 'linear-gradient(135deg, #64748B, #475569)',
            } as React.CSSProperties
          }
        >
          <button
            type='button'
            data-testid='radial-item-model-sheet'
            onClick={() => setModelSheetOpen((v) => !v)}
            className='w-full h-full flex items-center justify-center rounded-full cursor-pointer'
            title={t('radialMenu.modelSheetTitle', { count: bibleEntries.length })}
            aria-label={t('radialMenu.modelSheetTitle', { count: bibleEntries.length })}
          >
            <div className='u011-item-inner'>
              <User className='w-4 h-4' />
            </div>
            <span className='u011-item-label'>Model Sheet ({bibleEntries.length})</span>
          </button>
        </div>
      )}

      {/* 4. NÚT SỬA BỐ CỤC KHUNG HOẶC SAFE-ZONE */}
      {onToggleLayoutEdit ? (
        <button
          type='button'
          data-testid='radial-item-layout-edit'
          aria-pressed={layoutEdit}
          disabled={disabledLayoutEdit}
          onClick={() => {
            onToggleLayoutEdit();
            setIsOpen(false);
          }}
          className='u011-item'
          style={
            {
              '--item-x': '-12px',
              '--item-y': '-88px',
              '--item-bg': layoutEdit
                ? `linear-gradient(135deg, ${colors.decorativeAccentStrong}, #9A3412)`
                : 'linear-gradient(135deg, #52525B, #3F3F46)',
            } as React.CSSProperties
          }
          title={
            disabledLayoutEdit
              ? t('radialMenu.layoutDisabledTitle')
              : layoutEdit
                ? t('radialMenu.layoutTurnOffTitle')
                : t('radialMenu.layoutTurnOnTitle')
          }
          aria-label={t('radialMenu.layoutAriaLabel')}
        >
          <div className='u011-item-inner'>
            <Grid2x2 className='w-4 h-4' />
          </div>
          <span className='u011-item-label'>{t('radialMenu.layoutLabel')}</span>
        </button>
      ) : isInkStage && onToggleSafeZone ? (
        <button
          type='button'
          data-testid='radial-item-safe-zone'
          onClick={() => {
            onToggleSafeZone();
            setIsOpen(false);
          }}
          className='u011-item'
          style={
            {
              '--item-x': '-12px',
              '--item-y': '-88px',
              '--item-bg': safeZoneVisible
                ? 'linear-gradient(135deg, #0D9488, #0F766E)'
                : 'linear-gradient(135deg, #52525B, #3F3F46)',
            } as React.CSSProperties
          }
          title={t('radialMenu.safeZoneTitle')}
          aria-label={t('radialMenu.safeZoneAriaLabel')}
        >
          <div className='u011-item-inner'>
            <ShieldAlert className='w-4 h-4' />
          </div>
          <span className='u011-item-label'>{t('radialMenu.safeZoneLabel')}</span>
        </button>
      ) : null}

      {/* =========================================================================
          NÚT FAB CHÍNH (LUCIAN #011 RADIAL BUTTON)
         ========================================================================= */}
      <button
        type='button'
        data-testid='btn-radial-auxiliary-fab'
        onClick={() => {
          setIsOpen((v) => !v);
          if (isOpen) {
            setModelSheetOpen(false);
            setStoryboardSliderOpen(false);
          }
        }}
        aria-expanded={isOpen}
        aria-label={isOpen ? t('radialMenu.closeFabAriaLabel') : t('radialMenu.openFabAriaLabel')}
        title={t('radialMenu.fabTitle')}
        className='u011-fab'
      >
        <Wand2 className='u011-icon' />
      </button>

      {/* =========================================================================
          POPOVER: THANH TRƯỢT STORYBOARD OPACITY (Mở về phía trên bên trái)
         ========================================================================= */}
      {storyboardSliderOpen && hasStoryboard && onStoryboardOpacityChange && (
        <div
          className='absolute bottom-full right-0 mb-3 bg-studio-paper-pure border border-studio-line rounded-xl shadow-2xl p-2.5 z-50 flex items-center gap-2 min-w-[210px]'
          onClick={(e) => e.stopPropagation()}
        >
          <Eye className='w-3.5 h-3.5 text-orange-600 shrink-0' />
          <span className='text-xs font-bold text-studio-ink-muted whitespace-nowrap'>
            {t('radialMenu.opacityLabel')}
          </span>
          <input
            type='range'
            data-testid='radial-storyboard-opacity-input'
            min={0}
            max={100}
            value={storyboardOpacity}
            onChange={(e) => onStoryboardOpacityChange(Number(e.target.value))}
            className='w-20 accent-orange-600 h-1 bg-stone-300 rounded cursor-pointer'
          />
          <span className='text-xs font-mono font-bold text-studio-ink-muted min-w-[2rem] text-right'>
            {storyboardOpacity}%
          </span>
        </div>
      )}

      {/* =========================================================================
          POPOVER: MODEL SHEET DROPDOWN (Mở về phía trên bên trái)
         ========================================================================= */}
      {modelSheetOpen && onSelectBibleEntry && (
        <div
          data-testid='radial-model-sheet-dropdown'
          className='absolute bottom-full right-0 mb-3 w-64 bg-studio-paper-pure border border-studio-line-soft rounded-xl shadow-2xl p-2.5 z-50 space-y-1.5'
          onClick={(e) => e.stopPropagation()}
        >
          <div className='text-xs font-bold text-studio-ink-faint uppercase px-1 pb-1 border-b border-studio-line-soft flex items-center justify-between'>
            <span>{t('radialMenu.modelSheetHeader')}</span>
            {selectedBibleEntryId && (
              <button
                type='button'
                onClick={() => onSelectBibleEntry(null)}
                className='text-orange-600 hover:underline text-xs cursor-pointer'
              >
                {t('radialMenu.unpin')}
              </button>
            )}
          </div>
          <div className='max-h-48 overflow-y-auto space-y-1 py-1'>
            {bibleEntries.length === 0 ? (
              <p className='text-xs text-studio-ink-subtle p-2 italic'>
                {t('radialMenu.emptyModelSheet')}
              </p>
            ) : (
              bibleEntries.map((b) => (
                <button
                  key={b.id}
                  type='button'
                  onClick={() => {
                    onSelectBibleEntry(b.id === selectedBibleEntryId ? null : b.id);
                    setModelSheetOpen(false);
                    setIsOpen(false);
                  }}
                  className={`w-full flex items-center gap-2 p-1.5 rounded-lg text-xs text-left cursor-pointer transition-colors ${
                    selectedBibleEntryId === b.id
                      ? 'bg-purple-100 text-purple-900 font-bold'
                      : 'hover:bg-studio-paper-warm text-studio-ink'
                  }`}
                >
                  {b.referenceImageUrl ? (
                    <img
                      src={b.referenceImageUrl}
                      alt={b.name}
                      className='w-6 h-6 rounded object-cover border border-studio-line-soft'
                    />
                  ) : (
                    <div className='w-6 h-6 rounded bg-studio-hover flex items-center justify-center text-studio-ink-faint'>
                      <User className='w-3 h-3' />
                    </div>
                  )}
                  <span className='truncate flex-1'>{b.name}</span>
                  {selectedBibleEntryId === b.id && (
                    <BookmarkCheck className='w-3 h-3 text-purple-700 shrink-0' />
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
