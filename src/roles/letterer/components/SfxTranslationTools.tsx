import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { Button } from '@/shared/ui/Button';
import {
  sfxLibraryKeys,
  sfxLibraryService,
  sfxSizeToPx,
  type SfxEntryDto,
  type SfxVariantDto,
} from '@/services/sfxLibrary.service';
import {
  SfxFontPicker,
  SfxSizeLevelButtons,
  useFontCatalog,
} from '@/shared/features/lettering/SfxInput';

const MAX_MATCHES = 3;

export interface SfxApplyPatch {
  text?: string;
  fontFamily?: string;
  fontSize?: number;
}

interface SfxTranslationToolsProps {
  sourceText: string | null;
  originalLang: string;
  lang: string;
  text: string;
  fontFamily: string;
  fontSize: number;
  pageHeight: number;
  onApply: (patch: SfxApplyPatch) => void;
}

const norm = (s: string) => s.trim().toLocaleLowerCase();

/**
 * Ô dịch SFX (plan 14 §3.0): tra SFX gốc trong kho, hiện cách viết ở ngôn ngữ đích kèm font và cỡ gợi ý.
 * Chỉ ghi bóng dịch khi bấm Dùng. Thêm chọn font SFX theo hệ chữ ngôn ngữ đích và cỡ theo bậc.
 */
export const SfxTranslationTools: React.FC<SfxTranslationToolsProps> = ({
  sourceText,
  originalLang,
  lang,
  text,
  fontFamily,
  fontSize,
  pageHeight,
  onApply,
}) => {
  const { t } = useTranslation();
  const catalog = useFontCatalog().data;
  const source = sourceText?.trim() ?? '';
  const params = { q: source, language: originalLang, limit: 10 };
  const matchQuery = useQuery({
    queryKey: sfxLibraryKeys.search(params),
    queryFn: () => sfxLibraryService.search(params),
    enabled: source.length > 0,
    staleTime: 60_000,
  });

  const withTarget = (matchQuery.data ?? [])
    .map((entry) => ({
      entry,
      exact: entry.variants.some((v) => v.language === originalLang && norm(v.text) === norm(source)),
      targets: entry.variants
        .filter((v) => v.language === lang)
        .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary)),
    }))
    .filter((m) => m.targets.length > 0);
  const exact = withTarget.filter((m) => m.exact);
  const matches = (exact.length > 0 ? exact : withTarget).slice(0, MAX_MATCHES);

  const use = (variant: SfxVariantDto) => {
    const px = catalog ? sfxSizeToPx(catalog, variant.sizeLevel, pageHeight) : undefined;
    onApply({ text: variant.text, fontFamily: variant.fontFamily, fontSize: px });
  };

  const entryLabel = (entry: SfxEntryDto) =>
    entry.variants.find((v) => v.language === originalLang && v.isPrimary)?.text ?? entry.key;

  return (
    <div
      data-testid='sfx-translation-tools'
      className='space-y-3 rounded-md border border-stone-200/80 bg-stone-50 p-2 text-xs'
      onClick={(e) => e.stopPropagation()}
    >
      <div className='space-y-1.5'>
        <p className='font-semibold text-stone-700'>{t('production.sfxInput.fromLibrary')}</p>
        {matchQuery.isLoading && source && (
          <p className='text-stone-500'>{t('production.sfxInput.searching')}</p>
        )}
        {!matchQuery.isLoading && matches.length === 0 && (
          <p className='text-stone-500'>{t('production.sfxInput.noLibraryMatch')}</p>
        )}
        {matches.length > 0 && !exact.length && (
          <p className='text-stone-500'>{t('production.sfxInput.nearMatches')}</p>
        )}
        <ul className='space-y-1'>
          {matches.map(({ entry, targets }) =>
            targets.map((variant) => {
              const inUse = norm(variant.text) === norm(text) && variant.fontFamily === fontFamily;
              return (
                <li
                  key={`${entry.id}-${variant.id}`}
                  data-testid={`sfx-library-match-${entry.key}`}
                  className='flex items-center justify-between gap-2 rounded-md border border-stone-200/80 bg-white px-2 py-1'
                >
                  <span className='min-w-0'>
                    <span className='block truncate text-lg text-stone-900' style={{ fontFamily: variant.fontFamily }}>
                      {variant.text}
                    </span>
                    <span className='block truncate text-stone-500'>
                      {entryLabel(entry)} · {variant.meaning ?? entry.key} · {variant.fontFamily} {variant.sizeLevel}
                    </span>
                  </span>
                  <Button size='sm' variant={inUse ? 'ghost' : 'secondary'} disabled={inUse} onClick={() => use(variant)}>
                    {inUse ? t('production.sfxInput.inUse') : t('production.lettererTranslate.use')}
                  </Button>
                </li>
              );
            }),
          )}
        </ul>
      </div>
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
};
