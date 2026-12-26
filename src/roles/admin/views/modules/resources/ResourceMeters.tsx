import { StatusText } from '@/shared/ui/dashboard/StatusText';
import React from 'react';

import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import { BulletBar } from '@/shared/ui';
import { formatAmount, useLocale } from './resourceFormat';
import { QuotaResourceType, ResourceHealth, UsageMeter } from '@/services/quota.service';

/** Usage bar: used / limit, % and threshold color. Includes % and label (not color-only). */
export const UsageBar: React.FC<{
  meter: UsageMeter;
  type: QuotaResourceType;
  warningPercent: number;
  label: string;
}> = ({ meter, type, warningPercent, label }) => {
  const { t } = useTranslation();
  const locale = useLocale();
  const pct = meter.percentUsed ?? 0;
  const tone = pct >= 100 ? 'danger' : pct >= warningPercent ? 'warning' : 'success';
  return (
    <div className='min-w-[148px]'>
      <div className='flex items-baseline justify-between gap-2 text-xs tabular-nums'>
        <div className='min-w-0 truncate'>
          <span className='text-sm font-semibold text-studio-ink'>
            {formatAmount(type, meter.used, locale)}
          </span>{' '}
          <span className='text-studio-ink-subtle'>
            /{' '}
            {meter.isUnlimited
              ? t('admin.resources.unlimited')
              : formatAmount(type, meter.quota, locale)}
          </span>
        </div>
        {!meter.isUnlimited && (
          <span
            className={cn(
              'shrink-0 font-medium',
              pct >= 100 ? 'text-studio-danger' : 'text-studio-ink-subtle',
            )}
          >
            {pct.toLocaleString(locale, { maximumFractionDigits: 1 })}%
          </span>
        )}
      </div>
      {!meter.isUnlimited && (
        <BulletBar
          trackClassName='pf-admin-meter-track'
          segments={[
            {
              value: Math.min(pct, 100),
              className:
                tone === 'danger'
                  ? 'bg-studio-danger'
                  : tone === 'warning'
                    ? 'bg-studio-accent'
                    : 'bg-studio-ink',
            },
          ]}
          target={warningPercent}
          max={100}
          label={label}
          className='mt-2.5 w-full'
        />
      )}
    </div>
  );
};

export const HealthBadge: React.FC<{ health: ResourceHealth }> = ({ health }) => {
  const { t } = useTranslation();
  if (health === 'Exhausted')
    return <StatusText tone='rework'>{t('admin.resources.health.Exhausted')}</StatusText>;
  if (health === 'NearLimit')
    return <StatusText tone='todo'>{t('admin.resources.health.NearLimit')}</StatusText>;
  return <StatusText tone='done'>{t('admin.resources.health.Ok')}</StatusText>;
};
