import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { useMoney } from './useMoney';
import { Tabs, type SummaryBandItem } from '@/shared/ui';
import {
  CONTENT_LANGUAGES,
  type ContentLanguage,
  type InsightStatsDto,
} from '@/services/payment.service';

export const LanguageFilter: React.FC<{
  value: ContentLanguage | '';
  onChange: (v: ContentLanguage | '') => void;
}> = ({ value, onChange }) => {
  const { t } = useTranslation('payments');
  return (
    <Tabs
      idPrefix='language'
      className='max-sm:[&_button]:px-1.5 max-sm:[&_button]:text-xs'
      aria-label={t('insights.filterLabel')}
      value={value || 'all'}
      onChange={(id) => onChange(id === 'all' ? '' : (id as ContentLanguage))}
      items={(['', ...CONTENT_LANGUAGES] as const).map((l) => ({
        id: l || 'all',
        label: l ? t(`lang.${l}`) : t('lang.all'),
      }))}
    />
  );
};

export const StatCards: React.FC<{ stats: InsightStatsDto; showRating?: boolean }> = ({
  stats,
  showRating = true,
}) => {
  const { t } = useTranslation('payments');
  const { num, vnd } = useMoney();
  const items: SummaryBandItem[] = [
    {
      id: 'views',
      label: t('insights.views'),
      value: num(stats.views),
      hint: t('insights.viewsSub', { readers: num(stats.uniqueReaders) }),
      muted: stats.views === 0,
    },
    {
      id: 'purchases',
      label: t('insights.purchases'),
      value: num(stats.purchases),
      hint: t('insights.purchasesSub', { chapters: num(stats.chapterPurchases) }),
      muted: stats.purchases === 0,
    },
    ...(showRating
      ? [
          {
            id: 'rating',
            label: t('insights.rating'),
            value: stats.ratingCount ? stats.ratingAverage.toFixed(1) : '—',
            hint: t('insights.ratingSub', { count: num(stats.ratingCount) }),
            muted: !stats.ratingCount,
          },
        ]
      : []),
    {
      id: 'revenue',
      label: t('insights.revenue'),
      value: vnd(stats.revenueVnd),
      hint: t('insights.revenueSub'),
      muted: stats.revenueVnd === 0,
    },
  ];
  const visible = items.filter((item) => !item.muted);
  return visible.length ? (
    <dl
      aria-label={t('insights.statsLabel')}
      className='grid border border-studio-ink bg-studio-paper-pure max-sm:divide-y sm:grid-flow-col sm:auto-cols-fr sm:divide-x divide-studio-line-soft text-sm text-studio-ink-muted'
    >
      {visible.map((item) => (
        <div key={item.id} className='min-w-0 px-4 py-3 [overflow-wrap:anywhere]'>
          <dt>{item.label}</dt>
          <dd className='text-xl font-bold tabular-nums text-studio-ink'>{item.value}</dd>
          <dd className='text-xs'>{item.hint}</dd>
        </div>
      ))}
    </dl>
  ) : (
    <p className='py-6 text-sm text-studio-ink-muted'>{t('publisher.noActivity')}</p>
  );
};
