import { Lock } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Alert } from '@/shared/ui/Alert';

/**
 * Plan 43 A7: C-11 khi biết lô đã chuyển cho ai, ngược lại C-10.
 * Mặc định `rounded-none` để Alert thành dải ngang ngay dưới thanh đầu.
 */
export function ReadOnlyBanner({
  movedToName,
  className,
}: {
  movedToName?: string | null;
  className?: string;
}) {
  const { t } = useTranslation('production');
  return (
    <Alert
      tone='info'
      className={className ?? 'rounded-none'}
      data-testid='read-only-banner'
      icon={<Lock className='size-4' aria-hidden='true' />}
      title={
        movedToName
          ? t('readOnlyBanner.movedTo', { name: movedToName })
          : t('readOnlyBanner.noWork')
      }
    />
  );
}
