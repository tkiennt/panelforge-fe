import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, PenTool } from 'lucide-react';
import { walletService } from '@/services/wallet.service';
import { useTranslation } from '@/lib/i18n';

/** Lời mời mở Studio ở trang chủ đọc truyện, kèm giá gói rẻ nhất đang bán (spec D13). */
export const CreatorPlansBanner: React.FC = () => {
  const { t, lang } = useTranslation();
  const [lowestPrice, setLowestPrice] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    walletService
      .getStudioPlans()
      .then((plans) => {
        const openStudio = plans.filter((p) => p.kind !== 'TopUp');
        if (active && openStudio.length > 0) {
          setLowestPrice(Math.min(...openStudio.map((p) => p.priceVnd)));
        }
      })
      // Không tải được giá thì banner vẫn hiện, chỉ bỏ dòng "từ ... ₫".
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const priceText = useMemo(
    () =>
      lowestPrice === null
        ? null
        : new Intl.NumberFormat(lang, {
            style: 'currency',
            currency: 'VND',
            maximumFractionDigits: 0,
          }).format(lowestPrice),
    [lowestPrice, lang],
  );

  return (
    <section
      aria-labelledby='creator-plans-title'
      className='flex flex-col gap-4 rounded-2xl border border-studio-line-soft bg-studio-paper-pure p-6 text-studio-ink sm:flex-row sm:items-center sm:justify-between sm:p-8'
    >
      <div className='flex items-start gap-4'>
        <span className='flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-studio-accent-soft text-studio-accent-text'>
          <PenTool className='w-4 h-4' aria-hidden='true' />
        </span>
        <div>
          <h2 id='creator-plans-title' className='font-serif text-xl font-semibold'>
            {t('workspace.reader.catalog.creatorTitle')}
          </h2>
          <p className='mt-1 text-sm text-studio-ink-muted'>
            {lowestPrice === 0
              ? t('workspace.reader.catalog.creatorDescFree')
              : priceText
                ? t('workspace.reader.catalog.creatorDescFrom', { price: priceText })
                : t('workspace.reader.catalog.creatorDesc')}
          </p>
        </div>
      </div>
      <Link
        to='/catalog/pricing'
        className='btn-cta-primary inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full px-5 py-2.5 text-sm font-semibold'
      >
        {t('workspace.reader.catalog.creatorCta')}
        <ArrowRight className='w-4 h-4' aria-hidden='true' />
      </Link>
    </section>
  );
};
