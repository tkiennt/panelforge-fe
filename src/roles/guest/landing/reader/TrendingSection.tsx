import React, { useMemo, useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import { LandingSection, Reveal } from '../LandingSection';
import { LandingCover } from './LandingCover';
import { latestUpdated, topOfWeek, type LandingSeries } from './landingSeries';

interface TrendingSectionProps {
  series: LandingSeries[];
  onOpenSeries: (series: LandingSeries) => void;
}

const HOUR_MS = 60 * 60 * 1000;

/** "Top tuần" theo lượt đọc thật 7 ngày và hàng "Mới cập nhật"; khối nào không có dữ liệu thì ẩn. */
export const TrendingSection: React.FC<TrendingSectionProps> = ({ series, onOpenSeries }) => {
  const { t, lang } = useTranslation('landingReader');
  // Mốc "bây giờ" chốt một lần khi dựng khối để nhãn thời gian render thuần.
  const [now] = useState(() => Date.now());
  const top = useMemo(() => topOfWeek(series), [series]);
  const latest = useMemo(() => latestUpdated(series), [series]);
  const compact = useMemo(() => new Intl.NumberFormat(lang, { notation: 'compact' }), [lang]);
  const relative = useMemo(
    () => new Intl.RelativeTimeFormat(lang, { numeric: 'auto', style: 'short' }),
    [lang],
  );

  if (top.length === 0 && latest.length === 0) return null;

  const ago = (iso: string) => {
    const hours = Math.round((Date.parse(iso) - now) / HOUR_MS);
    return Math.abs(hours) < 24
      ? relative.format(Math.min(hours, -1), 'hour')
      : relative.format(Math.round(hours / 24), 'day');
  };

  return (
    <LandingSection tone='gray'>
      {top.length > 0 && (
        <div>
          <h2 className='font-serif text-2xl font-bold text-studio-ink sm:text-[1.75rem]'>
            {t('trending.topTitle')}
          </h2>
          <p className='mt-2 text-sm text-studio-ink-muted'>{t('trending.topHint')}</p>
          <ol className='mt-8 grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-5'>
            {top.map((s, i) => (
              <li key={s.id}>
                <Reveal delay={i * 60}>
                  <button
                    type='button'
                    onClick={() => onOpenSeries(s)}
                    aria-label={t('catalog.openSeries', { title: s.title })}
                    className='group flex w-full items-end gap-3 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-studio-ink lg:flex-col lg:items-start'
                  >
                    <div className='flex items-end gap-2'>
                      <span
                        aria-hidden='true'
                        className='font-serif text-6xl font-bold leading-none text-studio-ink-faint transition-colors group-hover:text-studio-accent lg:text-7xl'
                      >
                        {i + 1}
                      </span>
                      <LandingCover
                        series={s}
                        compact
                        className='w-16 shrink-0 rounded-md transition-transform motion-safe:group-hover:-translate-y-1 lg:w-24'
                      />
                    </div>
                    <div className='min-w-0'>
                      <p className='truncate text-sm font-bold text-studio-ink'>{s.title}</p>
                      <p className='truncate text-xs text-studio-ink-subtle'>{s.studioName}</p>
                      <p className='mt-1 font-mono text-xs text-studio-ink-subtle'>
                        {t('trending.weekViews', {
                          count: compact.format(s.viewsLast7Days ?? 0),
                        })}
                      </p>
                    </div>
                  </button>
                </Reveal>
              </li>
            ))}
          </ol>
        </div>
      )}

      {latest.length > 0 && (
        <div className={top.length > 0 ? 'mt-12' : ''}>
          <h3 className='font-serif text-xl font-bold text-studio-ink sm:text-2xl'>
            {t('trending.latestTitle')}
          </h3>
          <ul className='-mx-4 mt-6 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:scroll-px-0 sm:px-0'>
            {latest.map((s) => (
              <li key={s.id} className='w-32 shrink-0 snap-start sm:w-36'>
                <button
                  type='button'
                  onClick={() => onOpenSeries(s)}
                  aria-label={t('catalog.openSeries', { title: s.title })}
                  className='group block w-full rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-studio-ink'
                >
                  <LandingCover
                    series={s}
                    className='rounded-lg transition-transform motion-safe:group-hover:-translate-y-1'
                  />
                  <p className='mt-2 truncate text-sm font-bold text-studio-ink'>{s.title}</p>
                  <p className='truncate whitespace-nowrap font-mono text-xs text-studio-ink-subtle'>
                    {t('catalog.latest', { number: s.chapterCount })}
                    {s.latestPublishedAt && (
                      <>
                        <span aria-hidden='true'> · </span>
                        <time dateTime={s.latestPublishedAt}>{ago(s.latestPublishedAt)}</time>
                      </>
                    )}
                  </p>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </LandingSection>
  );
};
