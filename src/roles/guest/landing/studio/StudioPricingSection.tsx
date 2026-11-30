import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Bot,
  Building2,
  Check,
  HardDrive,
  Minus,
  RotateCw,
  ShieldCheck,
} from 'lucide-react';
import { Badge, Button, Skeleton } from '@/shared/ui';
import { StudioPlanDto, walletService } from '@/services/wallet.service';
import { formatBytes } from '@/services/quota.service';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { LandingSection, Reveal, SectionLabel } from '../LandingSection';

interface StudioPricingSectionProps {
  id?: string;
  /** Mua gói: khách bị chặn đăng nhập rồi tiếp tục; đã đăng nhập thì sang luồng mua bằng Ví. */
  onBuyPlan: (planId: string) => void;
  /** Thẻ miễn phí: đưa độc giả về khu đọc truyện. */
  onStartReading: () => void;
}

const FREE_FEATURES = ['freeRead', 'freeBuyChapter', 'freeShelf'] as const;

/** Hàng so sánh: chỉ quyền lợi có thật. `true`/`false` = có/không, chuỗi = khóa i18n của ô. */
const COMPARE_ROWS: { key: string; reader: boolean | string; studio: boolean | string }[] = [
  { key: 'rowRead', reader: true, studio: true },
  { key: 'rowShelf', reader: true, studio: true },
  { key: 'rowStudios', reader: false, studio: true },
  { key: 'rowStorage', reader: false, studio: 'byPlan' },
  { key: 'rowTokens', reader: false, studio: 'byPlan' },
  { key: 'rowPay', reader: 'free', studio: 'oncePay' },
];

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
    setPlans(null);
    walletService
      .getStudioPlans()
      .then((next) => {
        if (active) setPlans([...next].sort((a, b) => a.sortOrder - b.sortOrder));
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  // Đang tải / lỗi / chưa bán gói: vẫn giữ khung 3 cột, không để thẻ Độc giả đứng lẻ.
  const showPlaceholders = plans === null || plans.length === 0;
  const cell = (value: boolean | string) =>
    value === true ? (
      <Check className='mx-auto w-4 h-4 text-emerald-600' aria-label={t('portal.pricing.yes')} />
    ) : value === false ? (
      <Minus className='mx-auto w-4 h-4 text-stone-300' aria-label={t('portal.pricing.no')} />
    ) : (
      t(`portal.pricing.${value}`)
    );

  return (
    <LandingSection id={id} tone='white' aria-labelledby={`${id}-title`}>
      <Reveal className='max-w-2xl'>
        <SectionLabel index='04'>{t('portal.pricing.label')}</SectionLabel>
        <h2
          id={`${id}-title`}
          className='mt-3 font-serif text-3xl font-bold leading-tight text-[#171717] sm:text-4xl'
        >
          {t('portal.pricing.title')}
        </h2>
        <p className='mt-3 text-base leading-relaxed text-stone-600 [text-wrap:pretty]'>
          {t('portal.pricing.subtitle')}
        </p>
      </Reveal>

      <ul className='mt-10 grid items-stretch gap-6 md:grid-cols-2 lg:grid-cols-3'>
        <li>
          <Reveal className='flex h-full flex-col rounded-2xl border border-stone-200/80 bg-[#FAF8F5] p-6'>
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
          </Reveal>
        </li>

        {showPlaceholders
          ? [0, 1].map((i) => (
              <li key={i} className={cn(i === 1 && 'hidden lg:block')}>
                <div
                  className='flex h-full min-h-96 flex-col rounded-2xl border border-dashed border-stone-300 bg-white p-6'
                  aria-busy={plans === null && !loadFailed}
                >
                  {plans === null && !loadFailed ? (
                    <>
                      <span className='sr-only'>{t('portal.pricing.placeholder')}</span>
                      <Skeleton className='h-7 w-2/3 rounded-lg' />
                      <Skeleton className='mt-3 h-9 w-1/2 rounded-lg' />
                      <Skeleton className='mt-6 h-4 w-full rounded' />
                      <Skeleton className='mt-3 h-4 w-5/6 rounded' />
                      <Skeleton className='mt-3 h-4 w-4/6 rounded' />
                      <Skeleton className='mt-auto h-9 w-full rounded-full' />
                    </>
                  ) : (
                    i === 0 && (
                      <div className='m-auto max-w-xs text-center text-sm text-stone-600'>
                        <Building2
                          className='mx-auto mb-3 w-4 h-4 text-stone-400'
                          aria-hidden='true'
                        />
                        <p>
                          {t(loadFailed ? 'portal.pricing.loadFailed' : 'portal.pricing.notOnSale')}
                        </p>
                        {loadFailed && (
                          <Button
                            size='sm'
                            variant='secondary'
                            className='mt-4'
                            leadingIcon={<RotateCw className='w-4 h-4' />}
                            onClick={() => setAttempt((n) => n + 1)}
                          >
                            {t('portal.pricing.retry')}
                          </Button>
                        )}
                      </div>
                    )
                  )}
                </div>
              </li>
            ))
          : plans.map((plan, i) => (
              <li key={plan.id}>
                <Reveal
                  delay={(i + 1) * 80}
                  className={cn(
                    'relative flex h-full flex-col rounded-2xl border bg-white p-6 shadow-xs',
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
                </Reveal>
              </li>
            ))}
      </ul>

      <Reveal className='mt-12'>
        <h3 className='font-serif text-xl font-bold text-[#171717]'>
          {t('portal.pricing.compareTitle')}
        </h3>
        <div className='mt-4 overflow-x-auto rounded-xl border border-stone-200/80'>
          <table className='w-full min-w-[28rem] text-sm'>
            <thead className='bg-[#FAF8F5] text-left text-xs uppercase tracking-wider text-stone-500'>
              <tr>
                <th scope='col' className='px-4 py-3 font-mono font-semibold'>
                  {t('portal.pricing.compareBenefit')}
                </th>
                <th scope='col' className='w-32 px-4 py-3 text-center font-mono font-semibold'>
                  {t('portal.pricing.compareReader')}
                </th>
                <th
                  scope='col'
                  className='w-36 px-4 py-3 text-center font-mono font-semibold text-[#EA580C]'
                >
                  {t('portal.pricing.compareStudio')}
                </th>
              </tr>
            </thead>
            <tbody className='divide-y divide-stone-200/80'>
              {COMPARE_ROWS.map(({ key, reader, studio }) => (
                <tr key={key}>
                  <th scope='row' className='px-4 py-3 text-left font-normal text-stone-800'>
                    {t(`portal.pricing.${key}`)}
                  </th>
                  <td className='px-4 py-3 text-center text-stone-700'>{cell(reader)}</td>
                  <td className='px-4 py-3 text-center font-semibold text-[#171717]'>
                    {cell(studio)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Reveal>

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
    </LandingSection>
  );
};
