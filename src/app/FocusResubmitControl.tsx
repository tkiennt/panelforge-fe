import React from 'react';
import { Lock, UploadCloud } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Badge, Button } from '@/shared/ui';

export interface FocusResubmitControlProps {
  /** Ô còn chờ duyệt (Submitted): nộp bản mới thay bản đang chờ (BR-27). */
  onResubmit?: () => void;
  isResubmitting?: boolean;
  /** Editor đã mở duyệt (UnderReview): không nộp bản mới được, hiện lý do thay cho nút. */
  lockedReason?: string;
}

/** Nút "Nộp bản mới" trên header bàn làm việc, hoặc nhãn khoá kèm lý do khi Editor đang duyệt. */
export const FocusResubmitControl: React.FC<FocusResubmitControlProps> = ({
  onResubmit,
  isResubmitting = false,
  lockedReason,
}) => {
  const { t } = useTranslation();

  if (onResubmit) {
    return (
      <Button
        size='sm'
        variant='secondary'
        onClick={onResubmit}
        loading={isResubmitting}
        leadingIcon={<UploadCloud aria-hidden='true' />}
        title={t('navigation.focus.resubmitTooltip')}
        data-testid='focus-resubmit-btn'
        className='shrink-0 whitespace-nowrap'
      >
        {isResubmitting ? t('navigation.focus.resubmitting') : t('navigation.focus.resubmitBtn')}
      </Button>
    );
  }

  if (!lockedReason) return null;

  return (
    <Badge
      tone='warning'
      size='sm'
      icon={<Lock className='w-3.5 h-3.5' aria-hidden='true' />}
      title={lockedReason}
      data-testid='focus-resubmit-locked'
      className='shrink-0 whitespace-nowrap'
    >
      {t('navigation.focus.resubmitLockedBadge')}
      <span className='sr-only'>{lockedReason}</span>
    </Badge>
  );
};
