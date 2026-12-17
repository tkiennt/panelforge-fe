import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { useMoney } from './useMoney';
import { SummaryBand, type SummaryBandItem } from '@/shared/ui';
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
    <div
      role='radiogroup'
      aria-label={t('insights.filterLabel')}
      className='inline-flex rounded-xl border border-studio-line-soft bg-studio-paper-pure p-0.5'
    >
      {(['', ...CONTENT_LANGUAGES] as const).map((l) => (
        <button
          key={l || 'all'}
          type='button'
          role='radio'
          aria-checked={value === l}
          onClick={() => onChange(l)}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
            value === l
              ? 'bg-studio-accent text-studio-accent-ink'
              : 'text-studio-ink-muted hover:bg-studio-paper-warm'
          }`}
        >
          {l ? t(`lang.${l}`) : t('lang.all')}
        </button>
      ))}
    </div>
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
  return <SummaryBand aria-label={t('insights.statsLabel')} items={items} />;
};
