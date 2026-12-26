import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { MAX_TEXT_FONT_PX, MIN_LETTERING_FONT_PX, clampFontSize } from '@/shared/utils/textStyle';
import { Pressable } from '@/shared/ui/Pressable';

/** Ô chọn nhỏ dùng chung cho cột thuộc tính và thanh công cụ nổi. */
export const optionButton = (active: boolean) =>
  cn(
    'focus-ring h-8 min-w-8 px-2.5 inline-flex items-center justify-center rounded-none border text-xs font-semibold cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed',
    active
      ? 'bg-studio-accent-soft border-studio-accent-border text-studio-accent-text'
      : 'bg-studio-paper-pure border-studio-line-soft text-studio-ink-muted hover:bg-studio-hover',
  );

export const FontSizeStepper: React.FC<{
  size: number;
  readOnly: boolean;
  onChange: (size: number) => void;
}> = ({ size, readOnly, onChange }) => {
  const { t } = useTranslation();
  return (
    <div className='flex items-center gap-1'>
      <Pressable
        type='button'
        aria-label={t('production.lettererProps.sizeDown')}
        disabled={readOnly || size <= MIN_LETTERING_FONT_PX}
        onClick={() => onChange(clampFontSize(size - 2))}
        className={optionButton(false)}
      >
        <Minus className='h-3.5 w-3.5' aria-hidden='true' />
      </Pressable>
      <span className='min-w-10 text-center text-xs font-semibold tabular-nums text-studio-ink'>
        {t('production.lettererProps.sizePx', { size })}
      </span>
      <Pressable
        type='button'
        aria-label={t('production.lettererProps.sizeUp')}
        disabled={readOnly || size >= MAX_TEXT_FONT_PX}
        onClick={() => onChange(clampFontSize(size + 2))}
        className={optionButton(false)}
      >
        <Plus className='h-3.5 w-3.5' aria-hidden='true' />
      </Pressable>
    </div>
  );
};
