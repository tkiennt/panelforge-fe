import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Badge, type BadgeSize } from '@/shared/ui/Badge';
import type { InputFreshness } from '@/types/pipeline';

export interface InputFreshnessBadgeProps {
  freshness?: InputFreshness | string | null;
  size?: BadgeSize;
  className?: string;
  'data-testid'?: string;
}

/**
 * Chỉ hiện nhãn "Đầu vào cũ" khi inputFreshness === 'Outdated'; chỉ để tham khảo, không chặn nộp/duyệt.
 */
export const InputFreshnessBadge: React.FC<InputFreshnessBadgeProps> = ({
  freshness,
  size = 'sm',
  className,
  'data-testid': testId,
}) => {
  const { t } = useTranslation('common');
  if (freshness !== 'Outdated') return null;

  return (
    <Badge
      tone='warning'
      size={size}
      icon={<AlertTriangle aria-hidden='true' />}
      title={t('artwork.inputOutdatedHint')}
      data-testid={testId ?? 'input-freshness-outdated-badge'}
      className={className}
    >
      {t('artwork.inputOutdatedLabel')}
    </Badge>
  );
};
