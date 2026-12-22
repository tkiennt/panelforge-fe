import React, { useMemo, useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { SURFACE } from '../cta';
import { LandingCover } from './LandingCover';
import { Badge } from '@/shared/ui/Badge';
import { latestUpdated, topOfWeek, type LandingSeries } from './landingSeries';

const HOUR_MS = 60 * 60 * 1000;
const LATEST_SLOTS = 5;
const RANK_SLOTS = 5;

interface RailProps {
  series: LandingSeries[];
  loading: boolean;
  onOpenSeries: (series: LandingSeries) => void;
}

/**
 * Cột phải của màn đầu: xếp hạng theo lượt đọc thật 7 ngày (BR-32). Chưa có lượt đọc thì giữ khung
 * và một dòng giải thích, không dựng số liệu.
 */
export const RankingAside: React.FC<RailProps> = ({ series, loading, onOpenSeries }) => {
  const { t, lang } = useTranslation('landingReader');
  const top = useMemo(() => topOfWeek(series, RANK_SLOTS), [series]);
  const compact = useMemo(() => new Intl.NumberFormat(lang, { notation: 'compact' }), [lang]);

  return (
    <aside aria-labelledby='landing-rank-title' className={cn(SURFACE, 'p-5')}>
      <h2 id='landing-rank-title' className='font-serif text-xl font-bold text-studio-ink'>
        {t('trending.topTitle')}
      </h2>
      <p className='mt-1 text-sm text-studio-ink-subtle'>{t('trending.topHint')}</p>
      {top.length > 0 ? (
        <ol className='mt-4 space-y-1'>
          {top.map((s, i) => (
            <li key={s.id}>
              <button
                type='button'
                onClick={() => onOpenSeries(s)}
                aria-label={t('catalog.openSeries', { title: s.title })}
                className='group flex w-full items-center gap-3 rounded-lg p-1.5 text-left transition-colors hover:bg-studio-paper-warm active:bg-studio-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-studio-ink'
              >
                <span
                  aria-hidden='true'
                  className={cn(
                    'w-6 shrink-0 text-center font-serif text-2xl font-bold tabular-nums',
                    i === 0 ? 'text-studio-accent' : 'text-studio-ink-subtle',
                  )}
                >
                  {i + 1}
                </span>
                <LandingCover series={s} compact className='w-12 shrink-0 rounded-md' />
                <span className='min-w-0'>
                  <span className='block truncate text-sm font-bold text-studio-ink'>
                    {s.title}
                  </span>
                  <span className='block truncate text-xs text-studio-ink-subtle'>
                    {s.studioName}
                  </span>
                  <span className='block text-xs tabular-nums text-studio-ink-muted'>
                    {t('trending.weekViews', { count: compact.format(s.viewsLast7Days ?? 0) })}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <ol className='mt-4 space-y-3' aria-busy={loading || undefined}>
          {Array.from({ length: RANK_SLOTS }, (_, i) => (
            <li key={i} className='flex items-center gap-3' aria-hidden='true'>
              <span className='w-6 text-center font-serif text-2xl font-bold text-studio-line'>
                {i + 1}
              </span>
              <span
                className={cn(
                  'aspect-[3/4] w-12 rounded-md border border-dashed border-studio-line bg-studio-paper-warm',
                  loading && 'motion-safe:animate-pulse',
                )}
              />
              <span className='h-3 flex-1 rounded bg-studio-paper-warm' />
            </li>
          ))}
          {!loading && <li className='text-sm text-studio-ink-muted'>{t('trending.rankEmpty')}</li>}
        </ol>
      )}
    </aside>
  );
};

/** Hàng bìa ngay dưới banner: truyện có chương phát hành gần nhất. Chưa có thì giữ 5 khung trống. */
export const LatestRow: React.FC<RailProps> = ({ series, loading, onOpenSeries }) => {
  const { t, lang } = useTranslation('landingReader');
  const [now] = useState(() => Date.now());
  const latest = useMemo(() => latestUpdated(series, LATEST_SLOTS), [series]);
  const relative = useMemo(
    () => new Intl.RelativeTimeFormat(lang, { numeric: 'auto', style: 'short' }),
    [lang],
  );
  const ago = (iso: string) => {
    const hours = Math.round((Date.parse(iso) - now) / HOUR_MS);
    return Math.abs(hours) < 24
      ? relative.format(Math.min(hours, -1), 'hour')
      : relative.format(Math.round(hours / 24), 'day');
  };

  return (
    <section aria-labelledby='landing-latest-title' className='mt-8'>
      <h2 id='landing-latest-title' className='font-serif text-xl font-bold text-studio-ink'>
        {t('trending.latestTitle')}
      </h2>
      <ul className='-mx-4 mt-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-5 sm:overflow-visible sm:px-0'>
        {latest.length > 0
          ? latest.map((s) => (
              <li key={s.id} className='w-32 shrink-0 snap-start sm:w-auto'>
                <button
                  type='button'
                  onClick={() => onOpenSeries(s)}
                  aria-label={t('catalog.openSeries', { title: s.title })}
                  className='group block w-full rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-studio-ink'
                >
                  <span className='relative block'>
                    <LandingCover
                      series={s}
                      className='rounded-xl border border-studio-line-soft shadow-studio-2 transition-[transform,box-shadow] motion-safe:group-hover:-translate-y-1 group-hover:shadow-studio-3'
                    />
                    <Badge
                      tone='brand'
                      appearance='solid'
                      size='sm'
                      className='absolute left-2 top-2'
                    >
                      {t('catalog.latest', { number: s.chapterCount })}
                    </Badge>
                  </span>
                  <span className='mt-2 block truncate text-sm font-bold text-studio-ink'>
                    {s.title}
                  </span>
                  {s.latestPublishedAt && (
                    <time
                      dateTime={s.latestPublishedAt}
                      className='block text-xs text-studio-ink-subtle'
                    >
                      {ago(s.latestPublishedAt)}
                    </time>
                  )}
                </button>
              </li>
            ))
          : Array.from({ length: LATEST_SLOTS }, (_, i) => (
              <li key={i} aria-hidden='true' className='w-32 shrink-0 sm:w-auto'>
                <span
                  className={cn(
                    'block aspect-[3/4] rounded-xl border border-dashed border-studio-line bg-studio-paper-card/60',
                    loading && 'motion-safe:animate-pulse',
                  )}
                />
                <span className='mt-2 block h-3 w-3/4 rounded bg-studio-paper-warm' />
              </li>
            ))}
      </ul>
      {!loading && latest.length === 0 && (
        <p className='mt-2 text-sm text-studio-ink-muted'>{t('trending.latestEmpty')}</p>
      )}
    </section>
  );
};
