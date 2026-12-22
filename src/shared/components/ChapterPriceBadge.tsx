import React from 'react';
import { Lock } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';

const formatVnd = (amount: number) => `${amount.toLocaleString('vi-VN')}đ`;

/** Badge phân biệt chương Miễn phí / chương trả phí 🔒 {priceVnd}đ. */
export const ChapterPriceBadge: React.FC<{
  isLocked?: boolean;
  priceVnd?: number;
  /** D4: false → Publisher chưa đặt giá; undefined = không biết (giữ hành vi cũ). */
  isMonetizationConfigured?: boolean;
}> = ({ isLocked, priceVnd, isMonetizationConfigured }) => {
  const { t } = useTranslation();
  if (isMonetizationConfigured === false) {
    return (
      <span className='inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium bg-studio-hover text-studio-ink-muted border border-studio-line-soft'>
        {t('payments.chapterPricing.notConfigured')}
      </span>
    );
  }
  if (!isLocked) {
    return (
      <span
        className='inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-mono font-medium bg-studio-mint-soft text-studio-success border border-studio-success/40'
        title={t('payments.chapterPricing.freeTitle')}
      >
        {t('payments.chapterPricing.free')}
      </span>
    );
  }
  const price = priceVnd ?? 0;
  return (
    <span
      className='inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-mono font-bold bg-studio-warning-soft text-studio-warning border border-studio-warning-line'
      title={t('payments.chapterPricing.paidTitle', { price: formatVnd(price) })}
    >
      <Lock className='w-3 h-3 shrink-0' aria-hidden='true' />
      <span>{formatVnd(price)}</span>
    </span>
  );
};
