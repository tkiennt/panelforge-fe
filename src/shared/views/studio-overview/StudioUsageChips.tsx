import React from 'react';
import { Cpu, HardDrive, Gauge, Image as ImageIcon } from 'lucide-react';
import type { UsageMeterDto, WorkspaceUsageDto } from '@/services/workspace.service';
import { useTranslation } from '@/lib/i18n';
import { AI_IMAGE_STUDIO_QUOTA_UI_ENABLED } from '@/shared/features/ai-agents/aiImageFeature';
import { formatBytes } from './formatters';
import { StudioResourceDetails } from './StudioGovernanceBar';

export interface StudioUsageChipsProps {
  usage: WorkspaceUsageDto | null | undefined;
}

const meterPercent = (meter?: UsageMeterDto | null): number | null => {
  if (!meter || meter.isUnlimited || meter.quota <= 0) return null;
  return meter.percentUsed != null && Number.isFinite(meter.percentUsed)
    ? meter.percentUsed
    : (meter.used / meter.quota) * 100;
};

export const StudioUsageChips: React.FC<StudioUsageChipsProps> = ({ usage }) => {
  const { t, lang } = useTranslation();
  if (!usage) return null;
  const format = new Intl.NumberFormat(lang).format;
  const perMinute = usage.requestsPerMinuteLimit ?? 0;
  // Giữ ngưỡng của hai dòng tóm tắt và hai đồng hồ AI chi tiết.
  const resources = [
    {
      icon: HardDrive,
      label: t('workspace.studioHub.series.resourceStorage'),
      testId: 'studio-usage-storage',
      meter: usage.storage,
      format: formatBytes,
      tone: 'neutral',
      warning: 80,
      danger: 95,
    },
    {
      icon: Cpu,
      label: t('workspace.studioHub.series.resourceAiTokens'),
      testId: 'studio-usage-ai',
      meter: usage.aiTokens,
      format,
      tone: 'ai',
      warning: 80,
      danger: 95,
      note: usage.sharedTokenPool ? t('workspace.governance.sharedTokenPool') : undefined,
    },
    {
      icon: Gauge,
      label: t('workspace.governance.aiRequestHeading'),
      testId: 'ai-request-meter',
      meter: usage.aiRequests,
      format,
      tone: 'info',
      warning: 75,
      danger: 90,
      note:
        perMinute > 0
          ? t('workspace.governance.perMinuteLimit', { count: format(perMinute) })
          : undefined,
    },
    ...(AI_IMAGE_STUDIO_QUOTA_UI_ENABLED
      ? ([
          {
            icon: ImageIcon,
            label: t('workspace.governance.aiImageHeading'),
            testId: 'studio-usage-images',
            meter: usage.images,
            format,
            tone: 'ai',
            warning: 75,
            danger: 90,
          },
        ] as const)
      : []),
  ] as const;
  const rows = resources.map((row) => ({ ...row, percent: meterPercent(row.meter) }));
  const nearLimit = rows.flatMap(({ label, percent, warning }) =>
    percent !== null && percent >= warning ? [`${label} ${Math.round(percent)}%`] : [],
  );
  return (
    <div className='space-y-1.5'>
      <ul className='divide-y divide-studio-line-soft' data-testid='studio-usage-chips'>
        {rows.map((row) => (
          <StudioResourceDetails key={row.testId} {...row} />
        ))}
      </ul>
      {/* Gộp cảnh báo của các dòng vào một thông báo cho trình đọc màn hình. */}
      {nearLimit.length > 0 && (
        <p role='status' className='sr-only' data-testid='studio-usage-near-limit'>
          {t('workspace.producerStudioOverview.usage.nearLimit', { items: nearLimit.join(' · ') })}
        </p>
      )}
    </div>
  );
};
