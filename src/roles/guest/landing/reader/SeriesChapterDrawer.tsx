import React, { useMemo } from 'react';
import { BookOpen, Loader2, Lock, RefreshCw } from 'lucide-react';
import { Drawer } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';
import { SeriesCover } from '@/shared/components/SeriesCover';
import type { LandingChapter, LandingSeries } from './landingSeries';

interface SeriesChapterDrawerProps {
  series: LandingSeries | null;
  chapters: LandingChapter[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  onRead: (chapter: LandingChapter) => void;
  onUnlock: (chapter: LandingChapter) => void;
  onUnlockAll: () => void;
  onClose: () => void;
}

/** Xem nhanh một bộ: chương miễn phí đọc ngay, chương trả phí đi qua cổng đăng nhập. */
export const SeriesChapterDrawer: React.FC<SeriesChapterDrawerProps> = ({
  series,
  chapters,
  loading,
  error,
  onRetry,
  onRead,
  onUnlock,
  onUnlockAll,
  onClose,
}) => {
  const { t, lang } = useTranslation('landingReader');
  const price = useMemo(
    () =>
      new Intl.NumberFormat(lang, { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }),
    [lang],
  );
  const freeCount = chapters.filter((c) => c.isFree).length;
  const hasLocked = chapters.some((c) => !c.isFree);

  return (
    <Drawer
      isOpen={!!series}
      title={series?.title ?? ''}
      closeLabel={t('drawer.close')}
      onClose={onClose}
      size='md'
      footer={
        hasLocked ? (
          <div className='w-full space-y-2'>
            <p className='text-xs text-stone-500'>{t('drawer.loginHint')}</p>
            <button
              type='button'
              onClick={onUnlockAll}
              className='inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-full border border-[#171717] text-sm font-semibold text-[#171717] hover:bg-[#171717] hover:text-white'
            >
              <Lock className='w-4 h-4' aria-hidden='true' />
              {t('drawer.unlockAll')}
            </button>
          </div>
        ) : undefined
      }
    >
      {series && (
        <div className='space-y-5 px-5 py-4'>
          <div className='flex gap-4'>
            <SeriesCover
              title={series.title}
              coverUrl={series.coverUrl}
              className='w-24 shrink-0'
            />
            <div className='min-w-0'>
              <p className='text-sm font-medium text-stone-600'>{series.studioName}</p>
              <div className='mt-2 flex flex-wrap gap-1.5'>
                <span className='rounded-full border border-stone-200/80 px-2 py-0.5 text-xs text-stone-600'>
                  {series.genreLabel}
                </span>
                <span className='rounded-full border border-stone-200/80 px-2 py-0.5 font-mono text-xs text-stone-600'>
                  {t(`format.${series.format}`)}
                </span>
              </div>
              {series.synopsis && (
                <p className='mt-2 text-sm leading-relaxed text-stone-600 line-clamp-4'>
                  {series.synopsis}
                </p>
              )}
            </div>
          </div>

          <div>
            <div className='flex items-baseline justify-between border-b border-stone-200/80 pb-2'>
              <h3 className='font-serif text-lg font-bold text-[#171717]'>
                {t('drawer.chapterList')}
              </h3>
              {freeCount > 0 && (
                <span className='text-xs font-medium text-emerald-700'>
                  {t('drawer.freeCount', { count: freeCount })}
                </span>
              )}
            </div>

            {loading ? (
              <p className='flex items-center gap-2 py-6 text-sm text-stone-500' role='status'>
                <Loader2 className='w-4 h-4 animate-spin' aria-hidden='true' />
                {t('drawer.loading')}
              </p>
            ) : error ? (
              <div className='py-6 text-sm text-stone-600'>
                <p>{t('drawer.error')}</p>
                <button
                  type='button'
                  onClick={onRetry}
                  className='mt-3 inline-flex min-h-9 items-center gap-2 rounded-full border border-stone-200/80 px-3 text-sm font-semibold text-[#171717] hover:bg-stone-50'
                >
                  <RefreshCw className='w-4 h-4' aria-hidden='true' />
                  {t('drawer.retry')}
                </button>
              </div>
            ) : chapters.length === 0 ? (
              <p className='py-6 text-sm text-stone-500'>{t('drawer.empty')}</p>
            ) : (
              <ul className='divide-y divide-stone-200/80'>
                {chapters.map((c) => (
                  <li key={c.id} className='flex items-center gap-3 py-3'>
                    <span className='w-14 shrink-0 font-mono text-xs font-semibold text-stone-500'>
                      {t('drawer.chapter', { number: c.number })}
                    </span>
                    <div className='min-w-0 flex-1'>
                      <p className='truncate text-sm font-medium text-[#171717]'>
                        {c.title || t('drawer.chapter', { number: c.number })}
                      </p>
                      {c.isFree ? (
                        <span className='text-xs font-medium text-emerald-700'>
                          {t('drawer.freeTag')}
                        </span>
                      ) : (
                        <span className='inline-flex items-center gap-1 text-xs font-medium text-amber-700'>
                          <Lock className='w-3.5 h-3.5' aria-hidden='true' />
                          {c.priceVnd > 0 ? price.format(c.priceVnd) : t('drawer.locked')}
                        </span>
                      )}
                    </div>
                    {c.isFree ? (
                      <button
                        type='button'
                        onClick={() => onRead(c)}
                        className='inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-[#F97316] px-3 text-xs font-semibold text-white hover:bg-orange-600'
                      >
                        <BookOpen className='w-3.5 h-3.5' aria-hidden='true' />
                        {t('drawer.readNow')}
                      </button>
                    ) : (
                      <div className='flex shrink-0 items-center gap-1'>
                        {series.source === 'api' && (
                          <button
                            type='button'
                            onClick={() => onRead(c)}
                            title={t('drawer.previewPages')}
                            aria-label={`${t('drawer.previewPages')} ${t('drawer.chapter', { number: c.number })}`}
                            className='inline-flex min-h-9 items-center rounded-full px-2 text-stone-500 hover:bg-stone-100 hover:text-[#171717]'
                          >
                            <BookOpen className='w-4 h-4' aria-hidden='true' />
                          </button>
                        )}
                        <button
                          type='button'
                          onClick={() => onUnlock(c)}
                          className='inline-flex min-h-9 items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100'
                        >
                          <Lock className='w-3.5 h-3.5' aria-hidden='true' />
                          {t('drawer.unlock')}
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </Drawer>
  );
};
