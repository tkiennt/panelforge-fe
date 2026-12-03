import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { useDebounce } from '@/hooks/common/useDebounce';
import {
  SFX_SIZE_LEVELS,
  scriptOfLanguage,
  sfxLibraryKeys,
  sfxLibraryService,
  sfxSizeToPx,
  type SfxEntryDto,
  type SfxSizeLevel,
  type SfxVariantDto,
} from '@/services/sfxLibrary.service';

const MAX_SUGGESTIONS = 8;

const OPTION_BTN = (active: boolean) =>
  cn(
    'h-8 min-w-8 px-2.5 inline-flex items-center justify-center rounded-lg border text-xs font-semibold cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed',
    active
      ? 'bg-orange-50 border-orange-400 text-orange-700'
      : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50',
  );

export interface SfxStylePatch {
  fontFamily?: string;
  fontSize?: number;
}

export interface SfxInputProps {
  /** Chữ SFX đang lưu. */
  value: string;
  /** Ngôn ngữ đang nhập: lọc gợi ý trong kho và lọc font theo hệ chữ. */
  language: string;
  fontFamily: string;
  fontSize: number;
  /** Chiều cao trang (px) để quy bậc S/M/L/XL ra cỡ chữ. */
  pageHeight: number;
  /** Đổi sau mỗi lần lưu: chữ của gợi ý chỉ ghi sau khi kiểu đã lưu xong, tránh hai lệnh cùng một version. */
  version: number;
  readOnly?: boolean;
  /** SFX gắn dòng kịch bản: chữ theo kịch bản, chỉ chỉnh font và cỡ. */
  textLocked?: boolean;
  onCommitText: (text: string) => void;
  onChangeStyle: (patch: SfxStylePatch) => void;
}

const variantFor = (entry: SfxEntryDto, language: string): SfxVariantDto | undefined =>
  entry.variants.find((v) => v.language === language && v.isPrimary) ??
  entry.variants.find((v) => v.language === language);

/**
 * Ô nhập SFX (plan 14 §3.0): gõ chữ hoặc chọn từ kho SFX hệ thống, chọn font SFX xem trước bằng chính font,
 * chỉnh cỡ theo bậc S/M/L/XL. Phím: ↑/↓ chọn gợi ý, Enter áp, Esc đóng, Ctrl+[ / Ctrl+] đổi bậc cỡ.
 */
export const useFontCatalog = () =>
  useQuery({
    queryKey: sfxLibraryKeys.fonts,
    queryFn: sfxLibraryService.getFontCatalog,
    staleTime: Infinity,
  });

/** Danh sách font SFX theo hệ chữ của ngôn ngữ, mỗi dòng viết bằng chính font đó. */
export const SfxFontPicker: React.FC<{
  language: string;
  fontFamily: string;
  previewText: string;
  disabled?: boolean;
  onPick: (family: string) => void;
}> = ({ language, fontFamily, previewText, disabled = false, onPick }) => {
  const { t } = useTranslation();
  const fontsQuery = useFontCatalog();
  const script = scriptOfLanguage(language);
  const fonts = (fontsQuery.data?.fonts ?? []).filter(
    (f) => f.forSfx && f.scripts.includes(script),
  );
  const preview = previewText.trim() || t('production.sfxInput.previewFallback');
  return (
    <div>
      <p className='text-xs font-semibold text-stone-700'>{t('production.sfxInput.fontLabel')}</p>
      <div role='radiogroup' aria-label={t('production.sfxInput.fontLabel')} className='mt-1 grid gap-1.5'>
        {fonts.map((f) => {
          const selected = f.family === fontFamily;
          return (
            <button
              key={f.family}
              type='button'
              role='radio'
              aria-checked={selected}
              disabled={disabled}
              data-testid={`sfx-font-${f.family}`}
              onClick={() => !selected && onPick(f.family)}
              className={cn(
                'flex items-baseline justify-between gap-2 rounded-lg border px-2.5 py-1 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                selected
                  ? 'border-orange-400 bg-orange-50'
                  : 'cursor-pointer border-stone-200 bg-white hover:bg-stone-50',
              )}
            >
              <span className='truncate text-lg text-stone-900' style={{ fontFamily: f.family }}>
                {preview}
              </span>
              <span className='shrink-0 text-xs text-stone-500' style={{ fontFamily: f.family }}>
                {f.family}
              </span>
            </button>
          );
        })}
        {fontsQuery.isError && (
          <p className='text-xs text-rose-600'>{t('production.sfxInput.fontsError')}</p>
        )}
      </div>
    </div>
  );
};

/** Nút bậc cỡ S/M/L/XL, quy ra px theo chiều cao trang. */
export const SfxSizeLevelButtons: React.FC<{
  fontSize: number;
  pageHeight: number;
  disabled?: boolean;
  onPick: (px: number) => void;
}> = ({ fontSize, pageHeight, disabled = false, onPick }) => {
  const { t } = useTranslation();
  const catalog = useFontCatalog().data;
  const levelPx = (level: SfxSizeLevel) => (catalog ? sfxSizeToPx(catalog, level, pageHeight) : null);
  const activeLevel = SFX_SIZE_LEVELS.find((l) => levelPx(l) === fontSize) ?? null;
  return (
    <div>
      <p className='text-xs font-semibold text-stone-700'>{t('production.sfxInput.sizeLabel')}</p>
      <div className='mt-1 flex items-center gap-1.5' title={t('production.sfxInput.sizeShortcut')}>
        {SFX_SIZE_LEVELS.map((level) => {
          const px = levelPx(level);
          return (
            <button
              key={level}
              type='button'
              aria-pressed={activeLevel === level}
              aria-label={t(`production.sfxInput.levels.${level}`, { px: px ?? '' })}
              title={t(`production.sfxInput.levels.${level}`, { px: px ?? '' })}
              disabled={disabled || px == null}
              data-testid={`sfx-size-${level}`}
              onClick={() => px != null && px !== fontSize && onPick(px)}
              className={OPTION_BTN(activeLevel === level)}
            >
              {level}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const SfxInput: React.FC<SfxInputProps> = ({
  value,
  language,
  fontFamily,
  fontSize,
  pageHeight,
  version,
  readOnly = false,
  textLocked = false,
  onCommitText,
  onChangeStyle,
}) => {
  const { t } = useTranslation();
  const listId = useId();
  const [draft, setDraft] = useState(value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const pendingText = useRef<string | null>(null);
  useEffect(() => setDraft(value), [value]);

  // Kiểu của gợi ý đã lưu (version đổi) → mới ghi chữ
  useEffect(() => {
    const text = pendingText.current;
    if (text === null) return;
    pendingText.current = null;
    if (text !== value) onCommitText(text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  const catalog = useFontCatalog().data;

  const term = useDebounce(draft.trim(), 200);
  const searchParams = { q: term, language, limit: MAX_SUGGESTIONS };
  const searchQuery = useQuery({
    queryKey: sfxLibraryKeys.search(searchParams),
    queryFn: () => sfxLibraryService.search(searchParams),
    enabled: open && !textLocked && !readOnly,
    staleTime: 60_000,
  });
  const suggestions = useMemo(
    () =>
      (searchQuery.data ?? [])
        .map((entry) => ({ entry, variant: variantFor(entry, language) }))
        .filter((s): s is { entry: SfxEntryDto; variant: SfxVariantDto } => Boolean(s.variant))
        .slice(0, MAX_SUGGESTIONS),
    [searchQuery.data, language],
  );
  const showList = open && suggestions.length > 0;

  const levelPx = (level: SfxSizeLevel) => (catalog ? sfxSizeToPx(catalog, level, pageHeight) : null);
  const activeLevel = SFX_SIZE_LEVELS.find((l) => levelPx(l) === fontSize) ?? null;

  const commitDraft = () => {
    const text = draft.trim();
    if (!textLocked && text && text !== value) onCommitText(text);
  };

  const applySuggestion = (variant: SfxVariantDto) => {
    setOpen(false);
    setDraft(variant.text);
    const size = levelPx(variant.sizeLevel);
    const patch: SfxStylePatch = {};
    if (variant.fontFamily !== fontFamily) patch.fontFamily = variant.fontFamily;
    if (size != null && size !== fontSize) patch.fontSize = size;
    if (Object.keys(patch).length === 0) {
      if (variant.text !== value) onCommitText(variant.text);
      return;
    }
    pendingText.current = variant.text;
    onChangeStyle(patch);
  };

  const stepLevel = (delta: 1 | -1) => {
    const index = activeLevel
      ? SFX_SIZE_LEVELS.indexOf(activeLevel)
      : SFX_SIZE_LEVELS.findIndex((l) => (levelPx(l) ?? 0) >= fontSize);
    const next = SFX_SIZE_LEVELS[Math.min(SFX_SIZE_LEVELS.length - 1, Math.max(0, index + delta))];
    const px = next ? levelPx(next) : null;
    if (px != null && px !== fontSize) onChangeStyle({ fontSize: px });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.ctrlKey && (e.key === '[' || e.key === ']')) {
      e.preventDefault();
      stepLevel(e.key === ']' ? 1 : -1);
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!suggestions.length) return;
      e.preventDefault();
      setOpen(true);
      setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + suggestions.length) % suggestions.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const pick = showList ? suggestions[active] : undefined;
      if (pick) applySuggestion(pick.variant);
      else commitDraft();
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div data-testid='sfx-input' className='space-y-3'>
      <div className='relative'>
        <label htmlFor={`${listId}-text`} className='block text-xs font-semibold text-stone-700'>
          {t('production.sfxInput.textLabel')}
        </label>
        <input
          id={`${listId}-text`}
          role='combobox'
          aria-expanded={showList}
          aria-controls={`${listId}-list`}
          aria-autocomplete='list'
          aria-activedescendant={showList ? `${listId}-opt-${active}` : undefined}
          data-testid='sfx-input-text'
          value={draft}
          disabled={readOnly || textLocked}
          maxLength={24}
          placeholder={t('production.sfxInput.placeholder')}
          onChange={(e) => {
            setDraft(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            setOpen(false);
            commitDraft();
          }}
          onKeyDown={onKeyDown}
          className='mt-1 h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-sm text-stone-900 focus:border-orange-400 focus:outline-none disabled:bg-stone-50 disabled:text-stone-500'
        />
        {textLocked && (
          <p className='mt-1 text-xs text-stone-500'>{t('production.sfxInput.lockedHint')}</p>
        )}
        {showList && (
          <ul
            id={`${listId}-list`}
            role='listbox'
            aria-label={t('production.sfxInput.suggestions')}
            className='absolute left-0 right-0 top-full z-50 mt-1 max-h-72 overflow-y-auto rounded-lg border border-stone-200 bg-white py-1 shadow-md'
          >
            {suggestions.map(({ entry, variant }, i) => (
              <li
                key={entry.id}
                id={`${listId}-opt-${i}`}
                role='option'
                aria-selected={i === active}
                data-testid={`sfx-suggestion-${entry.key}`}
                // mousedown: chọn trước khi ô chữ mất focus (blur sẽ ghi nháp)
                onMouseDown={(e) => {
                  e.preventDefault();
                  applySuggestion(variant);
                }}
                onMouseEnter={() => setActive(i)}
                className={cn(
                  'flex cursor-pointer items-baseline justify-between gap-2 px-3 py-1.5',
                  i === active ? 'bg-orange-50' : 'hover:bg-stone-50',
                )}
              >
                <span className='truncate text-lg text-stone-900' style={{ fontFamily: variant.fontFamily }}>
                  {variant.text}
                </span>
                <span className='shrink-0 text-right text-xs text-stone-500'>
                  {variant.meaning ?? entry.key}
                  <span className='ml-1.5 font-mono text-stone-400'>{variant.sizeLevel}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <SfxFontPicker
        language={language}
        fontFamily={fontFamily}
        previewText={draft}
        disabled={readOnly}
        onPick={(family) => onChangeStyle({ fontFamily: family })}
      />
      <SfxSizeLevelButtons
        fontSize={fontSize}
        pageHeight={pageHeight}
        disabled={readOnly}
        onPick={(px) => onChangeStyle({ fontSize: px })}
      />
    </div>
  );
};
