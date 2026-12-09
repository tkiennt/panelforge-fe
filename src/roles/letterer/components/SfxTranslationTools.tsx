import React from 'react';
import { SfxFontPicker, SfxSizeLevelButtons } from '@/shared/features/lettering/SfxInput';

export interface SfxApplyPatch {
  text?: string;
  fontFamily?: string;
  fontSize?: number;
}

interface SfxTranslationToolsProps {
  lang: string;
  text: string;
  fontFamily: string;
  fontSize: number;
  pageHeight: number;
  onApply: (patch: SfxApplyPatch) => void;
}

/** Ô dịch SFX (plan 14 §3.0): chọn font SFX theo hệ chữ ngôn ngữ đích và cỡ theo bậc S/M/L/XL. */
export const SfxTranslationTools: React.FC<SfxTranslationToolsProps> = ({
  lang,
  text,
  fontFamily,
  fontSize,
  pageHeight,
  onApply,
}) => (
  <div
    data-testid='sfx-translation-tools'
    className='space-y-3 rounded-md border border-studio-line-soft/80 bg-studio-paper-warm p-2 text-xs'
    onClick={(e) => e.stopPropagation()}
  >
    <SfxFontPicker
      language={lang}
      fontFamily={fontFamily}
      previewText={text}
      onPick={(family) => onApply({ fontFamily: family })}
    />
    <SfxSizeLevelButtons
      fontSize={fontSize}
      pageHeight={pageHeight}
      onPick={(px) => onApply({ fontSize: px })}
    />
  </div>
);
