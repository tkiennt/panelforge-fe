import React from 'react';
import { X } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { SFX_SIZE_LEVELS, type SfxSizeLevel } from '@/services/sfxLibrary.service';
import type { ScriptLineSfxHint } from '@/services/chapter.service';
import { useFontCatalog } from '@/shared/features/lettering/SfxInput';

/**
 * Gợi ý SFX của Writer trên dòng sfx (TASK-14.11): chọn font SFX và bậc cỡ S/M/L/XL.
 * Writer không biết khổ trang nên lưu bậc; Letterer quy ra px khi đặt chữ.
 */
export const WriterSfxHintBar: React.FC<{
  hint: ScriptLineSfxHint | null;
  disabled?: boolean;
  onChange: (hint: ScriptLineSfxHint | null) => void;
}> = ({ hint, disabled = false, onChange }) => {
  const { t } = useTranslation();
  const fonts = (useFontCatalog().data?.fonts ?? []).filter((f) => f.forSfx);

  const update = (patch: Partial<ScriptLineSfxHint>) => {
    const next = {
      entryId: hint?.entryId ?? null,
      fontFamily: hint?.fontFamily ?? null,
      sizeLevel: hint?.sizeLevel ?? null,
      ...patch,
    };
    onChange(next.entryId || next.fontFamily || next.sizeLevel ? next : null);
  };

  return (
    <div
      role='group'
      aria-label={t('scriptStudio.gn.sfxHint.label')}
      data-testid='writer-sfx-hint'
      className='flex items-center gap-2 shrink-0 text-xs text-studio-ink-muted'
    >
      <span className='font-semibold text-studio-ink-muted'>
        {t('scriptStudio.gn.sfxHint.label')}
      </span>
      <select
        aria-label={t('scriptStudio.gn.sfxHint.font')}
        disabled={disabled}
        value={hint?.fontFamily ?? ''}
        onChange={(e) => update({ fontFamily: e.target.value || null })}
        className='rounded-md border border-studio-line-soft bg-studio-paper-pure px-2 py-1 text-xs text-studio-ink'
        style={hint?.fontFamily ? { fontFamily: hint.fontFamily } : undefined}
      >
        <option value=''>{t('scriptStudio.gn.sfxHint.anyFont')}</option>
        {fonts.map((f) => (
          <option key={f.family} value={f.family} style={{ fontFamily: f.family }}>
            {f.family}
          </option>
        ))}
      </select>
      <div
        role='radiogroup'
        aria-label={t('scriptStudio.gn.sfxHint.size')}
        className='flex items-center gap-1'
      >
        {SFX_SIZE_LEVELS.map((level: SfxSizeLevel) => {
          const selected = hint?.sizeLevel === level;
          return (
            <button
              key={level}
              type='button'
              role='radio'
              aria-checked={selected}
              disabled={disabled}
              title={t(`scriptStudio.gn.sfxHint.levels.${level}`)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => update({ sizeLevel: selected ? null : level })}
              className={cn(
                'min-w-7 rounded-md border px-1.5 py-0.5 font-semibold transition-colors disabled:opacity-50',
                selected
                  ? 'border-studio-accent-hover bg-studio-accent-hover/10 text-studio-accent-hover'
                  : 'border-studio-line-soft bg-studio-paper-pure text-studio-ink-muted hover:bg-studio-hover',
              )}
            >
              {level}
            </button>
          );
        })}
      </div>
      {hint && !disabled && (
        <button
          type='button'
          title={t('scriptStudio.gn.sfxHint.clear')}
          aria-label={t('scriptStudio.gn.sfxHint.clear')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onChange(null)}
          className='rounded-md p-1 text-studio-ink-subtle hover:bg-studio-hover hover:text-studio-ink'
        >
          <X className='w-3.5 h-3.5' />
        </button>
      )}
    </div>
  );
};
