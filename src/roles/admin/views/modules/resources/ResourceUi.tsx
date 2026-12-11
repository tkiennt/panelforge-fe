import React from 'react';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import { BulletBar } from '@/shared/ui/dashboard/BulletBar';
import { AdminBadge } from '../../components/AdminUi';
import { formatAmount, useLocale } from './resourceFormat';
import {
  QuotaIncreaseRequestStatus,
  QuotaResourceType,
  ResourceHealth,
  UsageMeter,
} from '@/services/quota.service';

/** Thanh mức dùng: số đã dùng / giới hạn, % và màu theo ngưỡng cảnh báo. Không chỉ dựa vào màu (có % và nhãn). */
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
          <span className='text-sm font-semibold text-admin-ink-strong'>
            {formatAmount(type, meter.used, locale)}
          </span>{' '}
          <span className='text-admin-muted'>
            /{' '}
            {meter.isUnlimited
              ? t('admin.resources.unlimited')
              : formatAmount(type, meter.quota, locale)}
          </span>
        </div>
        {!meter.isUnlimited && (
          <span
            className={cn('shrink-0 font-medium', pct >= 100 ? 'text-red-700' : 'text-admin-muted')}
          >
            {pct.toLocaleString(locale, { maximumFractionDigits: 1 })}%
          </span>
        )}
      </div>
      {!meter.isUnlimited && (
        <BulletBar
          segments={[
            {
              value: Math.min(pct, 100),
              className:
                tone === 'danger'
                  ? 'bg-rose-500'
                  : tone === 'warning'
                    ? 'bg-amber-500'
                    : 'bg-emerald-500',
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
      <AdminBadge tone='danger'>
        <XCircle className='w-3.5 h-3.5' aria-hidden />
        {t('admin.resources.health.Exhausted')}
      </AdminBadge>
    );
  if (health === 'NearLimit')
    return (
      <AdminBadge tone='warning'>
        <AlertTriangle className='w-3.5 h-3.5' aria-hidden />
        {t('admin.resources.health.NearLimit')}
      </AdminBadge>
    );
  return (
    <AdminBadge tone='success'>
      <CheckCircle2 className='w-3.5 h-3.5' aria-hidden />
      {t('admin.resources.health.Ok')}
    </AdminBadge>
  );
};

const STATUS_TONE: Record<
  QuotaIncreaseRequestStatus,
  'warning' | 'success' | 'danger' | 'neutral'
> = {
  Pending: 'warning',
  Approved: 'success',
  Rejected: 'danger',
};

export const RequestStatusBadge: React.FC<{ status: QuotaIncreaseRequestStatus }> = ({
  status,
}) => {
  const { t } = useTranslation();
  return (
    <AdminBadge tone={STATUS_TONE[status]}>
      {t(`admin.resources.requestStatus.${status}`)}
    </AdminBadge>
  );
};
