import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { useMoney } from './useMoney';
import { SegTabs, SummaryBand, type SummaryBandItem } from '@/shared/ui';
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
    <SegTabs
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

/** Số liệu tổng của series hoặc chương: một dải `SummaryBand`, số 0 làm mờ (plan 27, tối đa 5 số). */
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
  return <SummaryBand variant='tinted' aria-label={t('insights.statsLabel')} items={items} />;
};
