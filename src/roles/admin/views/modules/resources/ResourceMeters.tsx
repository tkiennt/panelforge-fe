import React from 'react';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import { Badge, BulletBar } from '@/shared/ui';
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
                    ? 'bg-studio-warning'
                    : 'bg-studio-success',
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
    return (
      <Badge tone='danger' radius='md' wrap>
        <XCircle className='w-3.5 h-3.5' aria-hidden />
        {t('admin.resources.health.Exhausted')}
      </Badge>
    );
  if (health === 'NearLimit')
    return (
      <Badge tone='warning' radius='md' wrap>
        <AlertTriangle className='w-3.5 h-3.5' aria-hidden />
        {t('admin.resources.health.NearLimit')}
      </Badge>
    );
  return (
    <Badge tone='success' radius='md' wrap>
      <CheckCircle2 className='w-3.5 h-3.5' aria-hidden />
      {t('admin.resources.health.Ok')}
    </Badge>
  );
};
