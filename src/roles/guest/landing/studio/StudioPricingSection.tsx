import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, BookOpen, Bot, Building2, Check, HardDrive, ShieldCheck } from 'lucide-react';
import { Alert, Badge, Button, Skeleton } from '@/shared/ui';
import { StudioPlanDto, walletService } from '@/services/wallet.service';
import { formatBytes } from '@/services/quota.service';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';

interface StudioPricingSectionProps {
  id?: string;
  /** Mua gói: khách bị chặn đăng nhập rồi tiếp tục; đã đăng nhập thì sang luồng mua bằng Ví. */
  onBuyPlan: (planId: string) => void;
  /** Thẻ miễn phí: đưa độc giả về khu đọc truyện. */
  onStartReading: () => void;
}

const FREE_FEATURES = ['freeRead', 'freeBuyChapter', 'freeShelf'] as const;

/**
 * Mục 5 landing: bảng giá Studio. Gói lấy từ GET /api/catalog/studio-plans (Admin cấu hình, mua một lần,
 * cộng dung lượng + AI token vào kho của Producer, không gia hạn tháng). Thẻ "Độc giả" là quyền miễn phí sẵn có.
 */
export const StudioPricingSection: React.FC<StudioPricingSectionProps> = ({
  id = 'bang-gia',
  onBuyPlan,
  onStartReading,
}) => {
  const { t, lang } = useTranslation('landing');
  const money = useMemo(
    () =>
      new Intl.NumberFormat(lang, { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }),
    [lang],
  );
  const tokens = useMemo(
    () => new Intl.NumberFormat(lang, { notation: 'compact', compactDisplay: 'long' }),
    [lang],
  );

  const [plans, setPlans] = useState<StudioPlanDto[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoadFailed(false);
    walletService
      .getStudioPlans()
      .then((next) => {
        if (active) setPlans([...next].sort((a, b) => a.sortOrder - b.sortOrder));
      })
      .catch(() => {
        if (active) {
          setPlans([]);
          setLoadFailed(true);
        }
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  const cardCount = 1 + (plans?.length ?? 2);

  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className='scroll-mt-20 bg-white border-b border-stone-200/80'
    >
      <div className='mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-20'>
        <div className='max-w-2xl'>
          <p className='font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[#EA580C]'>
            {t('portal.pricing.eyebrow')}
          </p>
          <h2
            id={`${id}-title`}
            className='mt-3 font-serif text-3xl font-bold leading-tight text-[#171717] sm:text-4xl'
          >
            {t('portal.pricing.title')}
          </h2>
          <p className='mt-3 text-base leading-relaxed text-stone-600 [text-wrap:pretty]'>
            {t('portal.pricing.subtitle')}
          </p>
        </div>

        {loadFailed && (
          <Alert tone='warning' className='mt-8 text-sm'>
            <div className='flex flex-wrap items-center justify-between gap-3'>
              <span>{t('portal.pricing.loadFailed')}</span>
              <Button size='sm' variant='secondary' onClick={() => setAttempt((n) => n + 1)}>
                {t('portal.pricing.retry')}
              </Button>
            </div>
          </Alert>
        )}

        <ul
          className={cn(
            'mt-10 grid items-stretch gap-6 md:grid-cols-2',
            cardCount >= 3 && 'lg:grid-cols-3',
          )}
        >
          {/* Độc giả: miễn phí, không cần mua gì. */}
          <li className='flex flex-col rounded-2xl border border-stone-200/80 bg-[#FAF8F5] p-6'>
            <div className='flex items-start justify-between gap-3'>
              <h3 className='font-serif text-2xl font-bold text-[#171717]'>
                {t('portal.pricing.freeName')}
              </h3>
              <Badge tone='success'>{t('portal.pricing.freeBadge')}</Badge>
            </div>
            <p className='mt-2 font-serif text-3xl font-bold text-[#171717]'>
              {t('portal.pricing.freePrice')}
            </p>
            <p className='text-xs text-stone-500'>{t('portal.pricing.freeNote')}</p>
            <ul className='mt-5 space-y-3 border-t border-stone-200/80 pt-5 text-sm text-stone-800'>
              {FREE_FEATURES.map((key) => (
                <li key={key} className='flex gap-3'>
                  <Check className='mt-0.5 w-4 h-4 shrink-0 text-emerald-600' aria-hidden='true' />
                  {t(`portal.pricing.${key}`)}
                </li>
              ))}
            </ul>
            <div className='mt-auto pt-6'>
              <Button
                variant='secondary'
                className='w-full'
                leadingIcon={<BookOpen className='w-4 h-4' />}
                onClick={onStartReading}
              >
                {t('portal.pricing.freeCta')}
              </Button>
            </div>
          </li>

          {plans === null
            ? [0, 1].map((i) => (
                <li key={i}>
                  <Skeleton className='h-96 rounded-2xl' />
                </li>
              ))
            : plans.map((plan) => (
                <li
                  key={plan.id}
                  className={cn(
                    'relative flex flex-col rounded-2xl border bg-white p-6 shadow-xs',
                    plan.isHighlighted
                      ? 'border-[#F97316] ring-1 ring-[#F97316]'
                      : 'border-stone-200/80',
                  )}
                >
                  <div className='flex items-start justify-between gap-3'>
                    <h3 className='font-serif text-2xl font-bold text-[#171717]'>{plan.name}</h3>
                    {plan.isHighlighted && (
                      <Badge tone='brand'>{t('portal.pricing.popular')}</Badge>
                    )}
                  </div>
                  <p className='mt-2 font-serif text-3xl font-bold tabular-nums text-[#171717]'>
                    {money.format(plan.priceVnd)}
                  </p>
                  <p className='text-xs text-stone-500'>{t('portal.pricing.oneTime')}</p>
                  {plan.description && (
                    <p className='mt-4 text-sm leading-relaxed text-stone-600'>
                      {plan.description}
                    </p>
                  )}
                  <ul className='mt-5 space-y-3 border-t border-stone-200/80 pt-5 text-sm text-stone-800'>
                    <li className='flex items-center gap-3'>
                      <span className='grid size-8 shrink-0 place-items-center rounded-lg bg-orange-50 text-[#EA580C]'>
                        <Building2 className='w-4 h-4' aria-hidden='true' />
                      </span>
                      {t('portal.pricing.studioRight')}
                    </li>
                    {plan.storageBytes > 0 && (
                      <li className='flex items-center gap-3'>
                        <span className='grid size-8 shrink-0 place-items-center rounded-lg bg-stone-100 text-stone-700'>
                          <HardDrive className='w-4 h-4' aria-hidden='true' />
                        </span>
                        {t('portal.pricing.storage', {
                          amount: formatBytes(plan.storageBytes, lang),
                        })}
                      </li>
                    )}
                    {plan.aiTokens > 0 && (
                      <li className='flex items-center gap-3'>
                        <span className='grid size-8 shrink-0 place-items-center rounded-lg bg-violet-50 text-violet-700'>
                          <Bot className='w-4 h-4' aria-hidden='true' />
                        </span>
                        {t('portal.pricing.aiTokens', { amount: tokens.format(plan.aiTokens) })}
                      </li>
                    )}
                  </ul>
                  <div className='mt-auto pt-6'>
                    <Button
                      variant={plan.isHighlighted ? 'primary' : 'secondary'}
                      className='w-full'
                      trailingIcon={<ArrowRight className='w-4 h-4' />}
                      onClick={() => onBuyPlan(plan.id)}
                    >
                      {t('portal.pricing.buyCta')}
                    </Button>
                  </div>
                </li>
              ))}

          {plans !== null && plans.length === 0 && !loadFailed && (
            <li className='flex items-center rounded-2xl border border-dashed border-stone-300 p-6 text-sm text-stone-600'>
              {t('portal.pricing.notOnSale')}
            </li>
          )}
        </ul>

        <div className='mt-8 grid gap-3 text-sm text-stone-600 md:grid-cols-2'>
          <p className='flex gap-2'>
            <ShieldCheck className='mt-0.5 w-4 h-4 shrink-0 text-emerald-600' aria-hidden='true' />
            {t('portal.pricing.notePool')}
          </p>
          <p className='flex gap-2'>
            <ShieldCheck className='mt-0.5 w-4 h-4 shrink-0 text-emerald-600' aria-hidden='true' />
            {t('portal.pricing.notePay')}
          </p>
        </div>
      </div>
    </section>
  );
};
