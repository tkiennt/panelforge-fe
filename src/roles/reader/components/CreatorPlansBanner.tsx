import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { walletService } from '@/services/wallet.service';
import { useTranslation } from '@/lib/i18n';
import team from '@/roles/guest/landing/homepage/art/team.webp';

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
    <section aria-labelledby='creator-plans-title' className='pf-creator'>
      <div>
        <h2 id='creator-plans-title'>{t('workspace.reader.catalog.creatorTitle')}</h2>
        <p>
          {priceText
            ? t('workspace.reader.catalog.creatorDescFrom', { price: priceText })
            : t('workspace.reader.catalog.creatorDesc')}
        </p>
        <Link to='/catalog/pricing'>
          {t('workspace.reader.catalog.creatorCta')}
          <ArrowRight size={18} aria-hidden='true' />
        </Link>
      </div>
      <img src={team} alt='' width={1672} height={941} loading='lazy' />
    </section>
  );
};
