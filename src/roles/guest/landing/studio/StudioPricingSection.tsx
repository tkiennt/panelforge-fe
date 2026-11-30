import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Check,
  ChevronRight,
  Minus,
  RotateCw,
  UserRound,
  UsersRound,
} from 'lucide-react';
import { Button, Skeleton } from '@/shared/ui';
import { StudioPlanDto, walletService } from '@/services/wallet.service';
import { formatBytes } from '@/services/quota.service';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { LandingSection, Reveal } from '../LandingSection';

interface StudioPricingSectionProps {
  id?: string;
  /** Mua gói: khách bị chặn đăng nhập rồi tiếp tục; đã đăng nhập thì sang luồng mua bằng Ví. */
  onBuyPlan: (planId: string) => void;
  /** Thẻ Độc giả: mở hộp tạo tài khoản. */
  onRegister: () => void;
  /** Gói mẫu (chỉ DEV) không mua được: đi luồng Mở Studio chung tới trang gói thật. */
  onOpenStudio: () => void;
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
 * Chỉ khi chạy dev mà không có backend / chưa có gói: gói mẫu để xem bố cục 3 thẻ.
 * Production không bao giờ hiện gói mẫu, lỗi thì báo lỗi + Thử lại.
 */
const SAMPLE_PLANS: StudioPlanDto[] = [
  {
    id: 'sample-indie',
    name: 'Indie Studio',
    description: null,
    priceVnd: 149_000,
    storageBytes: 20 * 1024 ** 3,
    aiTokens: 2_000_000,
    isHighlighted: true,
    sortOrder: 1,
  },
  {
    id: 'sample-pro',
    name: 'Pro Studio',
    description: null,
    priceVnd: 499_000,
    storageBytes: 500 * 1024 ** 3,
    aiTokens: 10_000_000,
    isHighlighted: false,
    sortOrder: 2,
  },
];

/**
 * Mục 5 landing: bảng giá Studio. Gói lấy từ GET /api/catalog/studio-plans (Admin cấu hình, mua một lần,
 * cộng dung lượng + AI token vào kho của Producer, không gia hạn tháng). Thẻ "Độc giả" là quyền miễn phí sẵn có.
 */
export const StudioPricingSection: React.FC<StudioPricingSectionProps> = ({
  id = 'bang-gia',
  onBuyPlan,
  onRegister,
  onOpenStudio,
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

  const loading = plans === null && !loadFailed;
  const useSamples = import.meta.env.DEV && !loading && (loadFailed || plans?.length === 0);
  const shownPlans = useSamples ? SAMPLE_PLANS : (plans ?? []);
  // Đang tải / lỗi / chưa bán gói: vẫn giữ khung 3 cột, không để thẻ Độc giả đứng lẻ.
  const showPlaceholders = !useSamples && shownPlans.length === 0;

  const cell = (value: boolean | string) =>
    value === true ? (
      <Check className='mx-auto w-4 h-4 text-emerald-600' aria-label={t('portal.pricing.yes')} />
    ) : value === false ? (
      <Minus className='mx-auto w-4 h-4 text-studio-ink-faint' aria-label={t('portal.pricing.no')} />
    ) : (
      t(`portal.pricing.${value}`)
    );

  const featureItem = (key: string, text: string) => (
    <li key={key} className='flex gap-2.5'>
      <Check className='mt-0.5 w-4 h-4 shrink-0 text-emerald-600' aria-hidden='true' />
      <span>{text}</span>
    </li>
  );

  return (
    <LandingSection id={id} tone='white' aria-labelledby={`${id}-title`}>
      <Reveal className='mx-auto max-w-2xl text-center'>
        <h2
          id={`${id}-title`}
          className='font-serif text-3xl font-bold leading-tight text-studio-ink sm:text-4xl'
        >
          {t('portal.pricing.title')}
        </h2>
        <p className='mt-3 text-base leading-relaxed text-studio-ink-muted [text-wrap:pretty]'>
          {t('portal.pricing.subtitle')}
        </p>
      </Reveal>

      <ul className='mt-10 grid items-stretch gap-6 md:grid-cols-2 lg:grid-cols-3'>
        <li>
          <Reveal className='flex h-full flex-col rounded-2xl border border-studio-line-soft bg-studio-paper-pure p-6 shadow-xs'>
            <UserRound className='w-6 h-6 text-studio-ink' strokeWidth={1.5} aria-hidden='true' />
            <h3 className='mt-3 font-serif text-xl font-bold text-studio-ink'>
              {t('portal.pricing.freeName')}
            </h3>
            <p className='mt-2 font-serif text-3xl font-bold text-emerald-600'>
              {t('portal.pricing.freeBadge')}
            </p>
            <ul className='mt-5 space-y-2.5 text-sm text-studio-ink-muted'>
              {FREE_FEATURES.map((key) => featureItem(key, t(`portal.pricing.${key}`)))}
            </ul>
            <div className='mt-auto pt-6'>
              <Button variant='secondary' className='w-full' onClick={onRegister}>
                {t('portal.pricing.freeCta')}
              </Button>
            </div>
          </Reveal>
        </li>

        {showPlaceholders
          ? [0, 1].map((i) => (
              <li key={i} className={cn(i === 1 && 'hidden lg:block')}>
                <div
                  className='flex h-full min-h-80 flex-col rounded-2xl border border-dashed border-studio-line bg-studio-paper-pure p-6'
                  aria-busy={loading}
                >
                  {loading ? (
                    <>
                      <span className='sr-only'>{t('portal.pricing.placeholder')}</span>
                      <Skeleton className='h-6 w-6 rounded' />
                      <Skeleton className='mt-3 h-6 w-2/3 rounded-lg' />
                      <Skeleton className='mt-3 h-9 w-1/2 rounded-lg' />
                      <Skeleton className='mt-6 h-4 w-full rounded' />
                      <Skeleton className='mt-3 h-4 w-5/6 rounded' />
                      <Skeleton className='mt-auto h-9 w-full rounded-full' />
                    </>
                  ) : (
                    i === 0 && (
                      <div className='m-auto max-w-xs text-center text-sm text-studio-ink-muted'>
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
          : shownPlans.map((plan, i) => {
              const Icon = plan.isHighlighted ? UsersRound : Building2;
              return (
                <li key={plan.id}>
                  <Reveal
                    delay={(i + 1) * 80}
                    className={cn(
                      'relative flex h-full flex-col rounded-2xl border bg-studio-paper-pure p-6',
                      plan.isHighlighted
                        ? 'border-studio-accent shadow-studio-2'
                        : 'border-studio-line-soft shadow-xs',
                    )}
                  >
                    {plan.isHighlighted && (
                      <span className='absolute right-4 top-0 rounded-b-lg bg-studio-accent px-3 py-1 text-xs font-semibold text-studio-accent-ink'>
                        {t('portal.pricing.popular')}
                      </span>
                    )}
                    <div className='flex items-center gap-2'>
                      <Icon
                        className='w-6 h-6 text-studio-ink'
                        strokeWidth={1.5}
                        aria-hidden='true'
                      />
                      {useSamples && (
                        <span className='rounded-full border border-dashed border-studio-line px-2 py-0.5 font-mono text-xs text-studio-ink-subtle'>
                          {t('portal.pricing.sample')}
                        </span>
                      )}
                    </div>
                    <h3 className='mt-3 font-serif text-xl font-bold text-studio-ink'>
                      {plan.name}
                    </h3>
                    <p className='mt-2 flex flex-wrap items-baseline gap-x-2'>
                      <span className='font-serif text-3xl font-bold tabular-nums text-studio-accent-hover'>
                        {money.format(plan.priceVnd)}
                      </span>
                      <span className='text-sm text-studio-ink-subtle'>{t('portal.pricing.oneTime')}</span>
                    </p>
                    {plan.description && (
                      <p className='mt-3 text-sm leading-relaxed text-studio-ink-muted'>
                        {plan.description}
                      </p>
                    )}
                    <ul className='mt-5 space-y-2.5 text-sm text-studio-ink-muted'>
                      {featureItem('studios', t('portal.pricing.studioRight'))}
                      {plan.storageBytes > 0 &&
                        featureItem(
                          'storage',
                          t('portal.pricing.storage', {
                            amount: formatBytes(plan.storageBytes, lang),
                          }),
                        )}
                      {plan.aiTokens > 0 &&
                        featureItem(
                          'tokens',
                          t('portal.pricing.aiTokens', { amount: tokens.format(plan.aiTokens) }),
                        )}
                      {featureItem('addon', t('portal.pricing.addOn'))}
                    </ul>
                    <div className='mt-auto pt-6'>
                      <Button
                        variant={plan.isHighlighted ? 'primary' : 'secondary'}
                        className='w-full'
                        trailingIcon={<ChevronRight className='w-4 h-4' />}
                        onClick={() => (useSamples ? onOpenStudio() : onBuyPlan(plan.id))}
                      >
                        {t('portal.pricing.buyCta')}
                      </Button>
                    </div>
                  </Reveal>
                </li>
              );
            })}
      </ul>

      <Reveal id={`${id}-so-sanh`} className='mt-12 scroll-mt-20'>
        <h3 className='text-center font-serif text-xl font-bold text-studio-ink'>
          {t('portal.pricing.compareTitle')}
        </h3>
        <div className='mx-auto mt-4 max-w-3xl overflow-x-auto rounded-xl border border-studio-line-soft'>
          <table className='w-full min-w-[28rem] text-sm'>
            <thead className='bg-studio-paper-warm text-left text-sm text-studio-ink-subtle'>
              <tr>
                <th scope='col' className='px-4 py-3 font-semibold'>
                  {t('portal.pricing.compareBenefit')}
                </th>
                <th scope='col' className='w-32 px-4 py-3 text-center font-semibold'>
                  {t('portal.pricing.compareReader')}
                </th>
                <th
                  scope='col'
                  className='w-36 px-4 py-3 text-center font-semibold text-studio-accent-hover'
                >
                  {t('portal.pricing.compareStudio')}
                </th>
              </tr>
            </thead>
            <tbody className='divide-y divide-studio-line-soft'>
              {COMPARE_ROWS.map(({ key, reader, studio }) => (
                <tr key={key}>
                  <th scope='row' className='px-4 py-3 text-left font-normal text-studio-ink'>
                    {t(`portal.pricing.${key}`)}
                  </th>
                  <td className='px-4 py-3 text-center text-studio-ink-muted'>{cell(reader)}</td>
                  <td className='px-4 py-3 text-center font-semibold text-studio-ink'>
                    {cell(studio)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className='mx-auto mt-4 max-w-3xl text-center text-sm text-studio-ink-muted'>
          {t('portal.pricing.notePay')}
        </p>
      </Reveal>
    </LandingSection>
  );
};
