import React from 'react';
import { AlertTriangle, type LucideIcon } from 'lucide-react';
import type { UsageMeterDto } from '@/services/workspace.service';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { ProgressBar } from '@/shared/ui/ProgressBar';

interface ResourceProps {
  icon: LucideIcon;
  label: string;
  testId: string;
  meter?: UsageMeterDto | null;
  format: (value: number) => string;
  note?: string;
  tone: 'neutral' | 'ai' | 'info';
  percent: number | null;
  warning: number;
  danger: number;
}

export const StudioResourceDetails: React.FC<ResourceProps> = ({
  icon: Icon,
  label,
  testId,
  meter,
  format,
  note,
  tone,
  percent,
  warning,
  danger,
}) => {
  const { t } = useTranslation();
  const alert =
    percent != null && percent >= danger
      ? 'bad'
      : percent != null && percent >= warning
        ? 'warn'
        : null;
  const value = !meter
    ? t('workspace.governance.noQuota')
    : percent === null
      ? `${format(meter.used)} · ${t('workspace.producerStudioOverview.usage.unlimited')}`
      : `${format(meter.used)} / ${format(meter.quota)}`;
  const caption = meter ? note : t('workspace.governance.contactAdminQuota');
  return (
    <li
      data-testid={testId}
      className={cn(
        'grid grid-cols-[1rem_minmax(min-content,1fr)_minmax(0,auto)] items-center gap-x-2 gap-y-1.5 py-2 text-xs',
        alert && toneTokens[alert].text,
      )}
    >
      <Icon aria-hidden='true' className='size-3.5 text-studio-ink-muted' />
      <span className='font-semibold text-studio-ink'>{label}</span>
      <span
        className={cn(
          'text-right tabular-nums [overflow-wrap:anywhere]',
          alert ? 'font-semibold' : 'text-studio-ink-muted',
        )}
      >
        {value}
      </span>
      {percent !== null && (
        <ProgressBar
          className='col-span-2 col-start-2 h-1.5 rounded-none [&>div]:rounded-none motion-reduce:[&>div]:transition-none'
          value={percent}
          max={100}
          tone={alert === 'bad' ? 'danger' : alert === 'warn' ? 'warning' : tone}
          label={label}
        />
      )}
      {alert && percent !== null && (
        <span
          aria-hidden='true'
          className='col-span-2 col-start-2 flex items-center gap-1 font-medium'
        >
          <AlertTriangle className='size-3.5 shrink-0' />
          {t('workspace.producerStudioOverview.usage.nearLimit', {
            items: Math.round(percent) + '%',
          })}
        </span>
      )}
      {caption && <span className='col-span-2 col-start-2 text-studio-ink-muted'>{caption}</span>}
    </li>
  );
};
