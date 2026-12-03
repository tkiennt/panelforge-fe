import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RevealGrid } from '../components/Reveal';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  Building2,
  Check,
  HardDrive,
  QrCode,
  ShieldCheck,
  ShoppingBag,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { Alert, Badge, Button, Modal, Skeleton } from '@/shared/ui';
import {
  PurchaseStudioPlanResponseDto,
  StudioPlanDto,
  WalletApiError,
  walletService,
} from '@/services/wallet.service';
import { formatBytes } from '@/services/quota.service';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { useReaderContext } from '../layout/readerContext';
import { STUDIO_ROLES } from '../components/studioRoles';

interface ReaderPricingViewProps {
  /** Tài khoản đã có quyền tạo Studio: mua gói chỉ cộng thêm tài nguyên vào kho. */
  canCreateStudio: boolean;
  /** Lần mua đầu (hoặc bấm "Tạo Studio"): cập nhật tài khoản rồi sang màn tạo Studio. */
  onStudioUnlocked: () => Promise<void> | void;
}

const STEPS = [
  { key: 'stepTopup', Icon: QrCode },
  { key: 'stepBuy', Icon: ShoppingBag },
  { key: 'stepCreate', Icon: UserPlus },
] as const;

const FAQ_KEYS = [
  'faqPay',
  'faqCreate',
  'faqResources',
  'faqMore',
  'faqRefund',
  'faqRoles',
] as const;

/**
 * Trang Bảng giá (D13): danh mục gói Studio do Admin cấu hình. Mua bằng Ví; lần mua đầu mở quyền tạo Studio,
 * các lần sau cộng tài nguyên vào kho. Gửi kèm giá đang thấy để server từ chối (409) nếu Admin vừa đổi giá.
 */
export const ReaderPricingView: React.FC<ReaderPricingViewProps> = ({
  canCreateStudio,
  onStudioUnlocked,
}) => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const { isSignedIn, requestLogin } = useReaderContext();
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
  const [balance, setBalance] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<StudioPlanDto | null>(null);
  const [buying, setBuying] = useState(false);
  const [buyError, setBuyError] = useState<string | null>(null);
  const [priceChanged, setPriceChanged] = useState(false);
  const [bought, setBought] = useState<PurchaseStudioPlanResponseDto | null>(null);

  // Chỉ nhận kết quả của lần tải mới nhất: đổi tài khoản / tải lại nhanh không để response cũ đè lên.
  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setLoadError(null);
    try {
      const [nextPlans, wallet] = await Promise.all([
        walletService.getStudioPlans(),
        isSignedIn ? walletService.getMyWallet() : Promise.resolve(null),
      ]);
      if (seq !== loadSeq.current) return;
      setPlans(nextPlans);
      setBalance(wallet?.balanceVnd ?? null);
    } catch (err) {
      if (seq === loadSeq.current) setLoadError((err as Error).message);
    }
  }, [isSignedIn]);

  useEffect(() => {
    void load();
    const seq = loadSeq;
    return () => {
      seq.current++;
    };
  }, [load]);

  const openConfirm = (plan: StudioPlanDto) => {
    setBuyError(null);
    setPriceChanged(false);
    setSelected(plan);
  };

  // Trang chủ gửi khách sang đây sau khi đăng nhập để mua đúng gói đã chọn (?plan=<id>).
  // Đủ tiền thì mở luôn hộp xác nhận; thiếu thì cuộn tới gói đó để thấy nút nạp đúng số còn thiếu.
  const [searchParams, setSearchParams] = useSearchParams();
  const planParam = searchParams.get('plan');
  useEffect(() => {
    if (!planParam || !plans || (isSignedIn && balance === null)) return;
    const plan = plans.find((p) => p.id === planParam);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('plan');
        return next;
      },
      { replace: true },
    );
    if (!plan) return;
    if (isSignedIn && balance !== null && balance >= plan.priceVnd) {
      setBuyError(null);
      setPriceChanged(false);
      setSelected(plan);
    } else {
      document.getElementById(`studio-plan-${plan.id}`)?.scrollIntoView({ block: 'center' });
    }
  }, [planParam, plans, balance, isSignedIn, setSearchParams]);

  const buy = async () => {
    if (!selected || buying) return;
    setBuying(true);
    setBuyError(null);
    let result: PurchaseStudioPlanResponseDto | null = null;
    try {
      result = await walletService.purchaseStudioPlan(selected.id, selected.priceVnd);
    } catch (err) {
      const e = err as WalletApiError;
      setBuyError(e.message);
      if (e.code === 'PRICE_CHANGED' || e.status === 404) setPriceChanged(true);
      // 400 = Ví không đủ (số dư vừa đổi ở nơi khác): tải lại để hiện số còn thiếu và nút nạp.
      else if (e.status === 400) void load();
    } finally {
      setBuying(false);
    }
    if (!result) return;

    // Tiền đã trừ: đóng hộp thoại trước, lỗi ở bước chuyển trang không bị báo thành "mua thất bại".
    setSelected(null);
    setBalance(result.remainingBalanceVnd);
    setBought(result);
    if (result.openedStudio) {
      try {
        await onStudioUnlocked();
      } catch {
        setLoadError(t('workspace.reader.pricing.ownedButRedirectFailed'));
      }
    }
  };

  const planAction = (plan: StudioPlanDto) => {
    const primary = plan.isHighlighted;
    if (!isSignedIn) {
      return (
        <Button
          variant={primary ? 'primary' : 'secondary'}
          className='w-full'
          onClick={requestLogin}
        >
          {t('workspace.reader.pricing.loginToBuy')}
        </Button>
      );
    }
    if (balance === null) return <Skeleton className='h-9 w-full rounded-full' />;
    const shortfall = Math.max(0, plan.priceVnd - balance);
    if (shortfall > 0) {
      return (
        <Button
          variant={primary ? 'primary' : 'secondary'}
          className='w-full'
          leadingIcon={<Wallet className='w-4 h-4' />}
          onClick={() => navigate(`/catalog/wallet?amount=${shortfall}`)}
        >
          {t('workspace.reader.pricing.topup', { amount: money.format(shortfall) })}
        </Button>
      );
    }
    return (
      <Button
        variant={primary ? 'primary' : 'secondary'}
        className='w-full'
        leadingIcon={<Wallet className='w-4 h-4' />}
        onClick={() => openConfirm(plan)}
      >
        {t(canCreateStudio ? 'workspace.reader.pricing.buyMore' : 'workspace.reader.pricing.buy')}
      </Button>
    );
  };

  return (
    <main className='w-full flex-1'>
      <section className='border-b border-studio-line-soft/80 bg-studio-paper-pure'>
        <div className='mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1.2fr_1fr] md:items-center md:py-14'>
          <div>
            <p className='text-xs font-bold uppercase tracking-widest text-studio-accent-hover'>
              {t('workspace.reader.pricing.eyebrow')}
            </p>
            <h1 className='mt-2 font-serif text-4xl font-bold leading-tight text-studio-ink sm:text-5xl'>
              {t('workspace.reader.pricing.title')}
            </h1>
            <p className='mt-3 max-w-xl text-base leading-relaxed text-studio-ink-muted'>
              {t('workspace.reader.pricing.subtitle')}
            </p>
            {isSignedIn && balance !== null && (
              <p className='mt-5 inline-flex items-center gap-2 rounded-full border border-orange-200 bg-studio-accent-soft px-3 py-1.5 text-sm font-semibold text-orange-900'>
                <Wallet className='w-4 h-4' aria-hidden='true' />
                {t('workspace.reader.pricing.balance', { amount: money.format(balance) })}
              </p>
            )}
          </div>

          {/* Minh hoạ trang truyện: khung panel đi nét, không phải số liệu. */}
          <div aria-hidden='true' className='relative hidden md:block'>
            <div className='grid aspect-[4/3] -rotate-2 grid-cols-3 grid-rows-3 gap-2 rounded-xl border-2 border-stone-900 bg-studio-paper-warm p-2 shadow-soft-sm'>
              <span className='col-span-2 rounded-sm border-2 border-stone-900 bg-studio-paper-pure' />
              <span className='row-span-2 rounded-sm border-2 border-stone-900 bg-orange-100' />
              <span className='rounded-sm border-2 border-stone-900 bg-studio-paper-pure' />
              <span className='rounded-sm border-2 border-stone-900 bg-studio-track' />
              <span className='col-span-3 rounded-sm border-2 border-stone-900 bg-studio-paper-pure' />
            </div>
            <span className='absolute -bottom-3 left-6 rotate-1 rounded-lg border-2 border-stone-900 bg-studio-paper-pure px-3 py-1.5 font-comic text-sm text-studio-ink'>
              {t('workspace.reader.pricing.balloon')}
            </span>
          </div>
        </div>
      </section>

      <div className='mx-auto max-w-6xl space-y-12 px-4 py-10 sm:px-6'>
        {loadError && (
          <Alert tone='danger' className='text-sm'>
            {loadError}
          </Alert>
        )}

        {canCreateStudio && (
          <Alert tone='info' className='text-sm'>
            <div className='flex flex-wrap items-center justify-between gap-3'>
              <span>{t('workspace.reader.pricing.alreadyOwned')}</span>
              <Button
                size='sm'
                variant='secondary'
                trailingIcon={<ArrowRight className='w-4 h-4' />}
                onClick={() => void onStudioUnlocked()}
              >
                {t('workspace.reader.pricing.goStudio')}
              </Button>
            </div>
          </Alert>
        )}

        {bought && !bought.openedStudio && (
          <Alert tone='success' className='text-sm' role='status'>
            {t('workspace.reader.pricing.boughtMore', {
              plan: bought.planName,
              storage: formatBytes(bought.storageBytesAdded, lang),
              tokens: tokens.format(bought.aiTokensAdded),
            })}
          </Alert>
        )}

        <section aria-labelledby='pricing-plans'>
          <h2 id='pricing-plans' className='sr-only'>
            {t('workspace.reader.pricing.plansTitle')}
          </h2>
          {plans === null ? (
            <RevealGrid className='grid gap-5 md:grid-cols-3'>
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className='h-80 rounded-2xl' />
              ))}
            </RevealGrid>
          ) : plans.length === 0 ? (
            <Alert tone='info' className='text-sm'>
              {t('workspace.reader.pricing.notOnSale')}
            </Alert>
          ) : (
            <ul
              className={cn(
                'grid items-stretch gap-5',
                plans.length === 1 ? 'mx-auto max-w-sm' : 'sm:grid-cols-2',
                plans.length >= 3 && 'lg:grid-cols-3',
              )}
            >
              {plans.map((plan) => (
                <li
                  key={plan.id}
                  id={`studio-plan-${plan.id}`}
                  className={cn(
                    'relative flex flex-col rounded-2xl border bg-studio-paper-pure p-6 shadow-xs',
                    plan.isHighlighted
                      ? 'border-studio-accent-hover ring-1 ring-studio-accent-hover md:-translate-y-2'
                      : 'border-studio-line-soft/80',
                  )}
                >
                  <div className='flex items-start justify-between gap-3'>
                    <h3 className='font-serif text-2xl font-bold text-studio-ink'>{plan.name}</h3>
                    {plan.isHighlighted && (
                      <Badge tone='brand'>{t('workspace.reader.pricing.popular')}</Badge>
                    )}
                  </div>
                  <p className='mt-2 font-serif text-3xl font-bold tabular-nums text-studio-accent-hover'>
                    {money.format(plan.priceVnd)}
                  </p>
                  <p className='text-xs text-studio-ink-subtle'>
                    {t('workspace.reader.pricing.oneTime')}
                  </p>
                  {plan.description && (
                    <p className='mt-4 text-sm leading-relaxed text-studio-ink-muted'>
                      {plan.description}
                    </p>
                  )}
                  <ul className='mt-5 space-y-3 border-t border-studio-line-soft/80 pt-5 text-sm text-studio-ink'>
                    {plan.storageBytes > 0 && (
                      <li className='flex items-center gap-3'>
                        <span className='grid size-8 shrink-0 place-items-center rounded-lg bg-studio-hover text-studio-ink-muted'>
                          <HardDrive className='w-4 h-4' aria-hidden='true' />
                        </span>
                        {t('workspace.reader.pricing.storage', {
                          amount: formatBytes(plan.storageBytes, lang),
                        })}
                      </li>
                    )}
                    {plan.aiTokens > 0 && (
                      <li className='flex items-center gap-3'>
                        <span className='grid size-8 shrink-0 place-items-center rounded-lg bg-violet-50 text-violet-700'>
                          <Bot className='w-4 h-4' aria-hidden='true' />
                        </span>
                        {t('workspace.reader.pricing.aiTokens', {
                          amount: tokens.format(plan.aiTokens),
                        })}
                      </li>
                    )}
                    {!canCreateStudio && (
                      <li className='flex items-center gap-3'>
                        <span className='grid size-8 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700'>
                          <Building2 className='w-4 h-4' aria-hidden='true' />
                        </span>
                        {t('workspace.reader.pricing.studioRight')}
                      </li>
                    )}
                  </ul>
                  <div className='mt-auto pt-6'>{planAction(plan)}</div>
                </li>
              ))}
            </ul>
          )}
          <p className='mt-4 flex items-center justify-center gap-2 text-xs text-studio-ink-subtle'>
            <ShieldCheck className='w-4 h-4 shrink-0 text-emerald-600' aria-hidden='true' />
            {t('workspace.reader.pricing.guarantee')}
          </p>
        </section>

        <section aria-labelledby='pricing-steps'>
          <h2 id='pricing-steps' className='font-serif text-2xl font-bold text-studio-ink'>
            {t('workspace.reader.pricing.stepsTitle')}
          </h2>
          <ol className='mt-4 grid gap-3 md:grid-cols-3'>
            {STEPS.map(({ key, Icon }, i) => (
              <li
                key={key}
                className='flex gap-3 rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure p-4 shadow-xs'
              >
                <span className='grid size-10 shrink-0 place-items-center rounded-lg bg-studio-accent-soft text-studio-accent-hover'>
                  <Icon className='w-4 h-4' aria-hidden='true' />
                </span>
                <div>
                  <p className='text-sm font-semibold text-studio-ink'>
                    <span className='mr-1 font-mono text-studio-ink-faint'>{i + 1}.</span>
                    {t(`workspace.reader.pricing.${key}`)}
                  </p>
                  <p className='mt-1 text-xs leading-relaxed text-studio-ink-muted'>
                    {t(`workspace.reader.pricing.${key}Desc`)}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <div className='grid gap-10 lg:grid-cols-[1fr_1fr]'>
          <section aria-labelledby='pricing-team'>
            <h2 id='pricing-team' className='font-serif text-2xl font-bold text-studio-ink'>
              {t('workspace.reader.pricing.teamTitle')}
            </h2>
            <p className='mt-1 text-sm text-studio-ink-muted'>
              {t('workspace.reader.pricing.teamSubtitle')}
            </p>
            <ul className='mt-4 grid gap-2 sm:grid-cols-2'>
              {STUDIO_ROLES.map(({ id, Icon, tone }) => (
                <li
                  key={id}
                  className='flex gap-3 rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure p-3 shadow-xs'
                >
                  <span
                    className={`grid size-8 shrink-0 place-items-center rounded-lg ring-1 ${tone}`}
                  >
                    <Icon className='w-4 h-4' aria-hidden='true' />
                  </span>
                  <div className='min-w-0'>
                    <p className='flex items-center gap-2 text-sm font-bold text-studio-ink'>
                      {t(`workspace.shelf.role.${id}`)}
                      {id === 'producer' && (
                        <Check
                          className='w-3.5 h-3.5 text-studio-accent-hover'
                          aria-hidden='true'
                        />
                      )}
                    </p>
                    <p className='mt-0.5 text-xs leading-relaxed text-studio-ink-muted'>
                      {t(`workspace.reader.studioRoles.${id}.summary`)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby='pricing-faq'>
            <h2 id='pricing-faq' className='font-serif text-2xl font-bold text-studio-ink'>
              {t('workspace.reader.pricing.faqTitle')}
            </h2>
            <div className='mt-4 divide-y divide-studio-line-soft/80 rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure'>
              {FAQ_KEYS.map((key) => (
                <details key={key} className='group px-4 py-3'>
                  <summary className='cursor-pointer list-none text-sm font-semibold text-studio-ink marker:hidden'>
                    <span className='flex items-center justify-between gap-3'>
                      {t(`workspace.reader.pricing.${key}Q`)}
                      <ArrowRight
                        className='w-4 h-4 shrink-0 text-studio-ink-faint transition-transform group-open:rotate-90'
                        aria-hidden='true'
                      />
                    </span>
                  </summary>
                  <p className='mt-2 text-sm leading-relaxed text-studio-ink-muted'>
                    {t(`workspace.reader.pricing.${key}A`)}
                  </p>
                </details>
              ))}
            </div>
          </section>
        </div>
      </div>

      <Modal
        isOpen={selected !== null}
        onClose={() => !buying && setSelected(null)}
        size='sm'
        title={t('workspace.reader.pricing.confirmTitle')}
        closeLabel={t('workspace.reader.catalog.close')}
        footer={
          priceChanged ? (
            <Button
              variant='primary'
              onClick={() => {
                setSelected(null);
                void load();
              }}
            >
              {t('workspace.reader.pricing.reload')}
            </Button>
          ) : (
            <>
              <Button variant='secondary' disabled={buying} onClick={() => setSelected(null)}>
                {t('workspace.reader.pricing.cancel')}
              </Button>
              <Button variant='primary' loading={buying} onClick={() => void buy()}>
                {t('workspace.reader.pricing.confirm')}
              </Button>
            </>
          )
        }
      >
        {selected && (
          <div className='space-y-3 text-sm text-studio-ink-muted'>
            <dl className='space-y-1.5 rounded-xl border border-studio-line-soft/80 bg-studio-paper-warm p-3'>
              <div className='flex justify-between gap-4'>
                <dt className='text-studio-ink-subtle'>
                  {t('workspace.reader.pricing.confirmPlan')}
                </dt>
                <dd className='font-semibold text-studio-ink'>{selected.name}</dd>
              </div>
              <div className='flex justify-between gap-4'>
                <dt className='text-studio-ink-subtle'>
                  {t('workspace.reader.pricing.confirmPrice')}
                </dt>
                <dd className='font-mono font-semibold tabular-nums'>
                  {money.format(selected.priceVnd)}
                </dd>
              </div>
              {balance !== null && (
                <div className='flex justify-between gap-4'>
                  <dt className='text-studio-ink-subtle'>
                    {t('workspace.reader.pricing.confirmAfter')}
                  </dt>
                  <dd className='font-mono tabular-nums'>
                    {money.format(Math.max(0, balance - selected.priceVnd))}
                  </dd>
                </div>
              )}
            </dl>
            <p>
              {t(
                canCreateStudio
                  ? 'workspace.reader.pricing.confirmDescMore'
                  : 'workspace.reader.pricing.confirmDesc',
              )}
            </p>
            {buyError && (
              <Alert tone='danger' className='text-xs'>
                {buyError}
              </Alert>
            )}
          </div>
        )}
      </Modal>
    </main>
  );
};
