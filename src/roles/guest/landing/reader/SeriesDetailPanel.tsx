import React, { useMemo, useState } from 'react';
import { BookOpen, Info, Loader2, Lock, RefreshCw, Star, X } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { LandingCover } from './LandingCover';
import type { LandingChapter, LandingSeries } from './landingSeries';

export interface SeriesDetailPanelProps {
  series: LandingSeries;
  chapters: LandingChapter[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  onRead: (chapter: LandingChapter) => void;
  onUnlock: (chapter: LandingChapter) => void;
  onLogin: () => void;
  /** Panel cố định trên desktop có nút đóng riêng; trong drawer thì Drawer lo phần đầu. */
  onClose?: () => void;
  /** Trong drawer: tên truyện đã nằm ở tiêu đề Drawer. */
  hideTitle?: boolean;
  className?: string;
}

type PanelTab = 'chapters' | 'info';

/** Nội dung xem nhanh một bộ: chương miễn phí đọc ngay, chương trả phí đi qua cổng đăng nhập. */
export const SeriesDetailPanel: React.FC<SeriesDetailPanelProps> = ({
  series,
  chapters,
  loading,
  error,
  onRetry,
  onRead,
  onUnlock,
  onLogin,
  onClose,
  hideTitle = false,
  className,
}) => {
  const { t, lang } = useTranslation('landingReader');
  const [tab, setTab] = useState<PanelTab>('chapters');
  const price = useMemo(
    () =>
      new Intl.NumberFormat(lang, { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }),
    [lang],
  );
  const compact = useMemo(() => new Intl.NumberFormat(lang, { notation: 'compact' }), [lang]);
  const ratingFormat = useMemo(
    () => new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }),
    [lang],
  );
  const hasLocked = chapters.some((c) => !c.isFree);
  const tabId = (k: PanelTab) => `landing-series-${series.id}-${k}`;

  return (
    <div className={cn('flex flex-col', className)}>
      <div className='flex gap-4'>
        <LandingCover series={series} compact className='w-16 shrink-0 rounded-md' />
        <div className='min-w-0 flex-1'>
          {!hideTitle && (
            <h3 className='font-serif text-lg font-bold leading-snug text-studio-ink'>
              {series.title}
            </h3>
          )}
          <p className='text-sm text-studio-ink-muted'>{series.studioName}</p>
          {(series.rating != null || series.viewCount != null) && (
            <p className='mt-1 flex items-center gap-2 text-xs tabular-nums text-studio-ink-subtle'>
              {series.rating != null && (
                <span className='inline-flex items-center gap-1'>
                  <Star className='w-3.5 h-3.5 fill-amber-400 text-amber-400' aria-hidden='true' />
                  {ratingFormat.format(series.rating)}
                </span>
              )}
              {series.viewCount != null && (
                <span>{t('views', { count: compact.format(series.viewCount) })}</span>
              )}
            </p>
          )}
        </div>
        {onClose && (
          <button
            type='button'
            onClick={onClose}
            aria-label={t('drawer.close')}
            className='-mr-1 -mt-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-studio-ink-subtle hover:bg-studio-paper hover:text-studio-ink'
          >
            <X className='w-4 h-4' aria-hidden='true' />
          </button>
        )}
      </div>

      <div role='tablist' className='mt-4 flex gap-6 border-b border-studio-line-soft'>
        {(['chapters', 'info'] as const).map((k) => (
          <button
            key={k}
            type='button'
            role='tab'
            id={`${tabId(k)}-tab`}
            aria-selected={tab === k}
            aria-controls={tabId(k)}
            onClick={() => setTab(k)}
            className={cn(
              '-mb-px min-h-10 border-b-2 text-sm font-semibold transition-colors',
              tab === k
                ? 'border-studio-accent text-studio-ink'
                : 'border-transparent text-studio-ink-subtle hover:text-studio-ink',
            )}
          >
            {t(k === 'chapters' ? 'drawer.chapterList' : 'drawer.info')}
          </button>
        ))}
      </div>

      {tab === 'info' ? (
        <div
          role='tabpanel'
          id={tabId('info')}
          aria-labelledby={`${tabId('info')}-tab`}
          className='space-y-3 py-4 text-sm text-studio-ink-muted'
        >
          <div className='flex flex-wrap gap-1.5'>
            <span className='rounded-full border border-studio-line-soft px-2 py-0.5 text-xs'>
              {series.genreLabel}
            </span>
            <span className='rounded-full border border-studio-line-soft px-2 py-0.5 font-mono text-xs'>
              {t(`format.${series.format}`)}
            </span>
            <span className='rounded-full border border-studio-line-soft px-2 py-0.5 font-mono text-xs'>
              {t('chapters', { count: series.chapterCount })}
            </span>
          </div>
          {series.synopsis && <p className='leading-relaxed'>{series.synopsis}</p>}
        </div>
      ) : (
        <div role='tabpanel' id={tabId('chapters')} aria-labelledby={`${tabId('chapters')}-tab`}>
          {loading ? (
            <p
              className='flex items-center gap-2 py-6 text-sm text-studio-ink-subtle'
              role='status'
            >
              <Loader2 className='w-4 h-4 animate-spin' aria-hidden='true' />
              {t('drawer.loading')}
            </p>
          ) : error ? (
            <div className='py-6 text-sm text-studio-ink-muted'>
              <p>{t('drawer.error')}</p>
              <button
                type='button'
                onClick={onRetry}
                className='mt-3 inline-flex min-h-9 items-center gap-2 rounded-full border border-studio-line-soft px-3 text-sm font-semibold text-studio-ink hover:bg-studio-paper-warm'
              >
                <RefreshCw className='w-4 h-4' aria-hidden='true' />
                {t('drawer.retry')}
              </button>
            </div>
          ) : chapters.length === 0 ? (
            <p className='py-6 text-sm text-studio-ink-subtle'>{t('drawer.empty')}</p>
          ) : (
            <ul
              className={cn(
                'divide-y divide-studio-line-soft',
                onClose && 'max-h-[min(55vh,480px)] overflow-y-auto pr-1',
              )}
            >
              {chapters.map((c) => (
                <li key={c.id} className='flex items-center gap-2 py-3'>
                  <span className='flex w-14 shrink-0 items-center gap-1 font-mono text-xs font-semibold text-studio-ink'>
                    {!c.isFree && (
                      <Lock className='w-3.5 h-3.5 text-studio-ink-faint' aria-hidden='true' />
                    )}
                    {t('drawer.chapter', { number: c.number })}
                  </span>
                  <span className='min-w-0 flex-1 truncate text-sm text-studio-ink-muted'>
                    {c.title || t('drawer.chapter', { number: c.number })}
                  </span>
                  {c.isFree ? (
                    <>
                      <span className='shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700'>
                        {t('drawer.freeTag')}
                      </span>
                      <button
                        type='button'
                        onClick={() => onRead(c)}
                        className='inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg border border-studio-ink px-2.5 text-xs font-semibold text-studio-ink hover:bg-studio-ink hover:text-studio-paper-pure'
                      >
                        {t('drawer.readNow')}
                      </button>
                    </>
                  ) : (
                    <>
                      <span className='shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700'>
                        {c.priceVnd > 0 ? price.format(c.priceVnd) : t('drawer.locked')}
                      </span>
                      {series.source === 'api' && (
                        <button
                          type='button'
                          onClick={() => onRead(c)}
                          title={t('drawer.previewPages')}
                          aria-label={`${t('drawer.previewPages')} ${t('drawer.chapter', { number: c.number })}`}
                          className='inline-flex min-h-8 shrink-0 items-center rounded-lg px-1.5 text-studio-ink-subtle hover:bg-studio-paper hover:text-studio-ink'
                        >
                          <BookOpen className='w-4 h-4' aria-hidden='true' />
                        </button>
                      )}
                      <button
                        type='button'
                        onClick={() => onUnlock(c)}
                        className='inline-flex min-h-8 shrink-0 items-center rounded-lg border border-studio-accent px-2.5 text-xs font-semibold text-studio-accent-hover hover:bg-studio-accent-soft'
                      >
                        {t('drawer.unlock')}
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          {hasLocked && (
            <p className='mt-3 flex gap-2 rounded-lg bg-studio-paper-warm p-3 text-xs leading-relaxed text-studio-ink-muted'>
              <Info className='mt-0.5 w-3.5 h-3.5 shrink-0' aria-hidden='true' />
              <span>
                <button
                  type='button'
                  onClick={onLogin}
                  className='font-semibold text-studio-accent-hover underline-offset-2 hover:underline'
                >
                  {t('drawer.loginLink')}
                </button>{' '}
                {t('drawer.loginNote')}
              </span>
            </p>
          )}
        </div>
      )}
    </div>
  );
};
