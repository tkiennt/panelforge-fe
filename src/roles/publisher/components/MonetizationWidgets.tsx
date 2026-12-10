import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { useMoney } from './useMoney';
import { KpiCard, KpiRow } from '@/shared/ui';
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

export const StatCards: React.FC<{ stats: InsightStatsDto; showRating?: boolean }> = ({
  stats,
  showRating = true,
}) => {
  const { t } = useTranslation('payments');
  const { num, vnd } = useMoney();
  const cards = [
    {
      label: t('insights.views'),
      value: num(stats.views),
      sub: t('insights.viewsSub', { readers: num(stats.uniqueReaders) }),
    },
    {
      label: t('insights.purchases'),
      value: num(stats.purchases),
      sub: t('insights.purchasesSub', { chapters: num(stats.chapterPurchases) }),
    },
    ...(showRating
      ? [
          {
            label: t('insights.rating'),
            value: stats.ratingCount ? `${stats.ratingAverage.toFixed(1)}` : '—',
            sub: t('insights.ratingSub', { count: num(stats.ratingCount) }),
          },
        ]
      : []),
    {
      label: t('insights.revenue'),
      value: vnd(stats.revenueVnd),
      sub: t('insights.revenueSub'),
    },
  ];
  return (
    <KpiRow>
      {cards.map((c) => (
        <KpiCard key={c.label} label={c.label} value={c.value} subLine={c.sub} />
      ))}
    </KpiRow>
  );
};
