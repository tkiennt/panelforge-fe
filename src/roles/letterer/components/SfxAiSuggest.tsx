import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Button } from '@/shared/ui/Button';
import type { SfxSuggestionDto } from '@/services/chapter-edition.service';

interface SfxAiSuggestProps {
  request: () => Promise<SfxSuggestionDto>;
  onUse: (text: string, acceptanceToken: string) => void;
  onKeepWithGloss: (gloss: string) => void;
}

/**
 * Plan 14 §3.5 (TASK-14.9): gợi ý AI cho một SFX gốc. Chỉ hiện kết quả; bóng dịch chỉ đổi khi bấm Dùng.
 * Mục kho khớp đứng trước chữ do mô hình sinh. Màu violet vì đây là đầu ra AI.
 */
export const SfxAiSuggest: React.FC<SfxAiSuggestProps> = ({
  request,
  onUse,
  onKeepWithGloss,
}) => {
  const { t } = useTranslation();
  const [result, setResult] = useState<SfxSuggestionDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  const ask = async () => {
    setAsking(true);
    setError(null);
    try {
      setResult(await request());
    } catch (err) {
      setError(err instanceof Error ? err.message : t('production.lettererTranslate.sfxAi.unavailable'));
    } finally {
      setAsking(false);
    }
  };

  return (
    <section
      data-testid='sfx-ai-suggest'
      aria-label={t('production.lettererTranslate.sfxAi.title')}
      className='space-y-1.5 rounded-md border border-violet-200 bg-violet-50/60 p-2 text-xs text-violet-950'
    >
      <div className='flex items-center justify-between gap-2'>
        <span className='flex items-center gap-1 font-semibold'>
          <Sparkles className='h-3.5 w-3.5 text-violet-600' aria-hidden='true' />
          {t('production.lettererTranslate.sfxAi.title')}
        </span>
        <Button size='sm' variant='ghost' disabled={asking} onClick={() => void ask()} data-testid='sfx-ai-ask'>
          {asking ? t('production.lettererTranslate.sfxAi.asking') : t('production.lettererTranslate.sfxAi.ask')}
        </Button>
      </div>

      {error && (
        <p role='alert' className='text-rose-700'>
          {error}
        </p>
      )}

      {result && (
        <div className='space-y-1.5'>
          {result.library.map((m) => (
            <p key={m.text} className='text-violet-800'>
              {t('production.lettererTranslate.sfxAi.library', { text: m.text })}
              {m.meaning ? ` · ${m.meaning}` : ''}
            </p>
          ))}
          {(result.reading || result.meaning) && (
            <dl className='grid grid-cols-[auto_1fr] gap-x-2'>
              {result.reading && (
                <>
                  <dt className='text-violet-700'>{t('production.lettererTranslate.sfxAi.reading')}</dt>
                  <dd>{result.reading}</dd>
                </>
              )}
              {result.meaning && (
                <>
                  <dt className='text-violet-700'>{t('production.lettererTranslate.sfxAi.meaning')}</dt>
                  <dd>{result.meaning}</dd>
                </>
              )}
            </dl>
          )}
          <p className='text-violet-700'>{t('production.lettererTranslate.sfxAi.options')}</p>
          <ul className='flex flex-wrap gap-1.5'>
            {result.options.map((o) => (
              <li key={o.text}>
                <Button
                  size='sm'
                  variant='secondary'
                  data-testid='sfx-ai-option'
                  onClick={() => onUse(o.text, o.acceptanceToken)}
                  aria-label={`${t('production.lettererTranslate.sfxAi.use')} ${o.text}`}
                >
                  <span className='font-comic'>{o.text}</span>
                </Button>
              </li>
            ))}
          </ul>
          {result.gloss && (
            <Button size='sm' variant='ghost' data-testid='sfx-ai-keep' onClick={() => onKeepWithGloss(result.gloss!)}>
              {t('production.lettererTranslate.sfxAi.keepWithGloss', { gloss: result.gloss })}
            </Button>
          )}
        </div>
      )}
    </section>
  );
};
