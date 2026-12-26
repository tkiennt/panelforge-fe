import React, { useEffect, useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import {
  SFX_SIZE_LEVELS,
  fontKeys,
  fontService,
  scriptOfLanguage,
  sfxSizeToPx,
  type SfxSizeLevel,
} from '@/services/font.service';

const OPTION_BTN = (active: boolean) =>
  cn(
    'h-8 min-w-8 px-2.5 inline-flex items-center justify-center rounded-none border text-xs font-semibold cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed',
    active
      ? 'bg-studio-accent-soft border-studio-accent-border text-studio-accent-text'
      : 'bg-studio-paper-pure border-studio-line-soft text-studio-ink-muted hover:bg-studio-hover',
  );

export interface SfxStylePatch {
  fontFamily?: string;
  fontSize?: number;
}

export interface SfxInputProps {
  /** Chữ SFX đang lưu. */
  value: string;
  /** Ngôn ngữ đang nhập: lọc font theo hệ chữ. */
  language: string;
  fontFamily: string;
  fontSize: number;
  /** Chiều cao trang (px) để quy bậc S/M/L/XL ra cỡ chữ. */
  pageHeight: number;
  readOnly?: boolean;
  /** SFX gắn dòng kịch bản: chữ theo kịch bản, chỉ chỉnh font và cỡ. */
  textLocked?: boolean;
  onCommitText: (text: string) => void;
  onChangeStyle: (patch: SfxStylePatch) => void;
}

/**
 * Ô nhập SFX (plan 14 §3.0): gõ chữ, chọn font SFX xem trước bằng chính font, chỉnh cỡ theo bậc S/M/L/XL.
 * SFX chỉ đến từ dòng `sfx` của kịch bản hoặc chữ gõ tay, không có kho SFX.
 * Phím: Enter ghi chữ, Ctrl+[ / Ctrl+] đổi bậc cỡ.
 */
export const useFontCatalog = () =>
  useQuery({
    queryKey: fontKeys.catalog,
    queryFn: fontService.getCatalog,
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
      <p className='text-xs font-semibold text-studio-ink-muted'>
        {t('production.sfxInput.fontLabel')}
      </p>
      <div
        role='radiogroup'
        aria-label={t('production.sfxInput.fontLabel')}
        className='mt-1 grid gap-1.5'
      >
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
                'flex items-baseline justify-between gap-2 rounded-none border px-2.5 py-1 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                selected
                  ? 'border-studio-accent-border bg-studio-accent-soft'
                  : 'cursor-pointer border-studio-line-soft bg-studio-paper-pure hover:bg-studio-hover',
              )}
            >
              <span className='truncate text-lg text-studio-ink' style={{ fontFamily: f.family }}>
                {preview}
              </span>
              <span
                className='shrink-0 text-xs text-studio-ink-subtle'
                style={{ fontFamily: f.family }}
              >
                {f.family}
              </span>
            </button>
          );
        })}
        {fontsQuery.isError && (
          <p className='text-xs text-studio-danger'>{t('production.sfxInput.fontsError')}</p>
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
  const levelPx = (level: SfxSizeLevel) =>
    catalog ? sfxSizeToPx(catalog, level, pageHeight) : null;
  const activeLevel = SFX_SIZE_LEVELS.find((l) => levelPx(l) === fontSize) ?? null;
  return (
    <div>
      <p className='text-xs font-semibold text-studio-ink-muted'>
        {t('production.sfxInput.sizeLabel')}
      </p>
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
  readOnly = false,
  textLocked = false,
  onCommitText,
  onChangeStyle,
}) => {
  const { t } = useTranslation();
  const inputId = useId();
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);

  const catalog = useFontCatalog().data;
  const levelPx = (level: SfxSizeLevel) =>
    catalog ? sfxSizeToPx(catalog, level, pageHeight) : null;
  const activeLevel = SFX_SIZE_LEVELS.find((l) => levelPx(l) === fontSize) ?? null;

  const commitDraft = () => {
    const text = draft.trim();
    if (!textLocked && text && text !== value) onCommitText(text);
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
    } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      commitDraft();
    }
  };

  return (
    <div data-testid='sfx-input' className='space-y-3'>
      <div>
        <label htmlFor={inputId} className='block text-xs font-semibold text-studio-ink-muted'>
          {t('production.sfxInput.textLabel')}
        </label>
        <input
          id={inputId}
          data-testid='sfx-input-text'
          value={draft}
          disabled={readOnly || textLocked}
          maxLength={24}
          placeholder={t('production.sfxInput.placeholder')}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitDraft}
          onKeyDown={onKeyDown}
          className='mt-1 h-9 max-sm:min-h-10 w-full rounded-none border border-studio-line-soft bg-studio-paper-pure px-2.5 text-sm text-studio-ink focus:border-studio-accent-border focus:outline-none disabled:bg-studio-hover disabled:text-studio-ink-subtle'
        />
        {textLocked && (
          <p className='mt-1 text-xs text-studio-ink-subtle'>
            {t('production.sfxInput.lockedHint')}
          </p>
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
