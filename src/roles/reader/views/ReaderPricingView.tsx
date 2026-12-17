import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RevealGrid } from '../components/Reveal';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, QrCode, ShieldCheck, ShoppingBag, UserPlus, Wallet } from 'lucide-react';
import { Alert, Badge, Button, Modal, PageHeader, Skeleton } from '@/shared/ui';
import {
  PurchaseStudioPlanResponseDto,
  StudioPlanDto,
  WalletApiError,
  walletService,
} from '@/services/wallet.service';
import { GB, formatBytes } from '@/services/quota.service';
import '@/styles/modules/lucian/lucian-424-faq.css';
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
  const selectedIsFree = selected?.priceVnd === 0;
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const faqButtons = useRef<Array<HTMLButtonElement | null>>([]);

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
      // OPS-43: Bảng giá chỉ bán gói mở Studio; gói mua thêm nằm ở màn Tài nguyên Studio.
      setPlans(nextPlans.filter((p) => p.kind !== 'TopUp'));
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

  // Giá đơn vị chỉ có nghĩa khi có từ 2 gói để so: giá mỗi GB (hoặc mỗi 1 triệu token nếu gói không có dung lượng).
  const comparing = (plans?.length ?? 0) >= 2;
  const unitPrice = (plan: StudioPlanDto) => {
    if (plan.priceVnd === 0) return null;
    if (plan.storageBytes > 0)
      return t('workspace.reader.pricing.perGb', {
        amount: money.format(plan.priceVnd / (plan.storageBytes / GB)),
      });
    if (plan.aiTokens > 0)
      return t('workspace.reader.pricing.perMillionTokens', {
        amount: money.format(plan.priceVnd / (plan.aiTokens / 1_000_000)),
      });
    return null;
  };
  const bestValueId = useMemo(() => {
    const withStorage = (plans ?? []).filter((p) => p.storageBytes > 0 && p.priceVnd > 0);
    if (withStorage.length < 2) return null;
    return withStorage.reduce((best, p) =>
      p.priceVnd / p.storageBytes < best.priceVnd / best.storageBytes ? p : best,
    ).id;
  }, [plans]);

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
    // Gói Miễn phí chỉ để mở Studio đầu tiên (OPS-43): đã có quyền tạo Studio thì không nhận được nữa.
    if (plan.priceVnd === 0) {
      return canCreateStudio ? (
        <p className='text-center text-xs text-studio-ink-subtle'>
          {t('workspace.reader.pricing.freeUsed')}
        </p>
      ) : (
        <Button
          variant={primary ? 'primary' : 'secondary'}
          className='w-full'
          onClick={() => openConfirm(plan)}
        >
          {t('workspace.reader.pricing.useFree')}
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
          onClick={() =>
            navigate(`/catalog/wallet?amount=${shortfall}&plan=${encodeURIComponent(plan.id)}`)
          }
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
      <div className='mx-auto max-w-6xl px-4 pt-8 sm:px-6'>
        {/* Producer đã có quyền tạo Studio: trang là nơi mua thêm tài nguyên, không phải "mở Studio" */}
        <PageHeader
          title={t(
            canCreateStudio
              ? 'workspace.reader.pricing.titleOwned'
              : 'workspace.reader.pricing.title',
          )}
          description={
            <>
              {t(
                canCreateStudio
                  ? 'workspace.reader.pricing.subtitleOwned'
                  : 'workspace.reader.pricing.subtitle',
              )}
              {canCreateStudio && (
                <span
                  className='mt-1 flex flex-wrap items-center gap-x-2'
                  data-testid='pricing-owned-chip'
                >
                  {t('workspace.reader.pricing.ownedChip')}
                  <button
                    type='button'
                    onClick={() => void onStudioUnlocked()}
                    className='focus-ring inline-flex cursor-pointer items-center gap-1 rounded font-semibold text-accent-dark hover:underline'
                  >
                    {t('workspace.reader.pricing.goStudio')}
                    <ArrowRight className='w-4 h-4' aria-hidden='true' />
                  </button>
                </span>
              )}
            </>
          }
          actions={
            isSignedIn && balance !== null ? (
              <>
                <p className='mr-2 text-sm text-studio-ink-muted sm:text-right'>
                  <span className='block text-xs text-studio-ink-subtle'>
                    {t('workspace.reader.wallet.balance')}
                  </span>
                  <span
                    className='font-mono text-xl font-bold tabular-nums text-studio-ink'
                    data-testid='pricing-balance'
                  >
                    {money.format(balance)}
                  </span>
                </p>
                <Button
                  variant='secondary'
                  leadingIcon={<QrCode className='w-4 h-4' />}
                  onClick={() => navigate('/catalog/wallet')}
                  data-testid='pricing-topup-btn'
                >
                  {t('workspace.reader.pricing.topupWallet')}
                </Button>
              </>
            ) : undefined
          }
        />
      </div>

      <div className='mx-auto max-w-6xl space-y-12 px-4 pb-10 pt-6 sm:px-6'>
        {loadError && (
          <Alert tone='danger' className='text-sm'>
            {loadError}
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

        <section
          aria-labelledby='pricing-plans'
          id='pricing-plans-section'
          className='scroll-mt-20'
        >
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
            <div
              className='flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-head-line bg-head-wash/50 px-6 py-10 text-center'
              data-testid='pricing-empty'
            >
              <span className='grid size-12 place-items-center rounded-xl bg-studio-paper-pure text-accent-dark shadow-xs'>
                <ShoppingBag className='w-5 h-5' aria-hidden='true' />
              </span>
              <h3 className='font-serif text-xl font-bold text-studio-ink'>
                {t('workspace.reader.pricing.emptyTitle')}
              </h3>
              <p className='max-w-md text-sm leading-relaxed text-studio-ink-muted'>
                {t('workspace.reader.pricing.notOnSale')}{' '}
                {isSignedIn && t('workspace.reader.pricing.emptyHint')}
              </p>
              {isSignedIn && (
                <Button
                  size='sm'
                  variant='secondary'
                  leadingIcon={<QrCode className='w-4 h-4' />}
                  onClick={() => navigate('/catalog/wallet')}
                >
                  {t('workspace.reader.pricing.topupWallet')}
                </Button>
              )}
            </div>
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
                      ? 'border-accent ring-1 ring-accent md:-translate-y-2'
                      : 'border-studio-line-soft/80',
                  )}
                >
                  <div className='flex items-start justify-between gap-3'>
                    <h3 className='font-serif text-2xl font-bold text-studio-ink'>{plan.name}</h3>
                    {plan.isHighlighted && (
                      <Badge tone='brand'>{t('workspace.reader.pricing.popular')}</Badge>
                    )}
                  </div>
                  <p className='mt-2 font-serif text-3xl font-bold tabular-nums text-accent-dark'>
                    {money.format(plan.priceVnd)}
                  </p>
                  <p className='text-xs text-studio-ink-subtle'>
                    {t(
                      plan.priceVnd === 0
                        ? 'workspace.reader.pricing.freeOnce'
                        : 'workspace.reader.pricing.oneTime',
                    )}
                  </p>
                  {comparing && unitPrice(plan) && (
                    <p
                      className='mt-2 flex flex-wrap items-center gap-2 text-xs text-studio-ink-muted tabular-nums'
                      data-testid={`plan-unit-${plan.id}`}
                    >
                      {unitPrice(plan)}
                      {bestValueId === plan.id && (
                        <span className='font-semibold text-emerald-700'>
                          {t('workspace.reader.pricing.bestValue')}
                        </span>
                      )}
                    </p>
                  )}
                  {plan.description && (
                    <p className='mt-4 text-sm leading-relaxed text-studio-ink-muted'>
                      {plan.description}
                    </p>
                  )}
                  <ul className='mt-5 space-y-2 border-t border-studio-line-soft/80 pt-5 text-sm text-studio-ink'>
                    {plan.maxStudios != null && (
                      <li>
                        {t('workspace.reader.pricing.maxStudios', { count: plan.maxStudios })}
                      </li>
                    )}
                    {plan.storageBytes > 0 && (
                      <li>
                        {t('workspace.reader.pricing.storage', {
                          amount: formatBytes(plan.storageBytes, lang),
                        })}
                      </li>
                    )}
                    {plan.aiTokens > 0 && (
                      <li>
                        {t('workspace.reader.pricing.aiTokens', {
                          amount: tokens.format(plan.aiTokens),
                        })}
                      </li>
                    )}
                    {!canCreateStudio && plan.maxStudios == null && (
                      <li>{t('workspace.reader.pricing.studioRight')}</li>
                    )}
                  </ul>
                  <div className='mt-auto space-y-2 pt-6'>
                    {/* Gói 0đ không trừ Ví nên không nói chuyện số dư. */}
                    {isSignedIn && balance !== null && plan.priceVnd > 0 && (
                      <p
                        className={cn(
                          'flex items-center justify-center gap-1.5 text-xs font-semibold tabular-nums',
                          balance >= plan.priceVnd ? 'text-emerald-700' : 'text-amber-700',
                        )}
                        data-testid={`plan-wallet-${plan.id}`}
                      >
                        <Wallet className='w-3.5 h-3.5' aria-hidden='true' />
                        {balance >= plan.priceVnd
                          ? t('workspace.reader.pricing.walletEnough')
                          : t('workspace.reader.pricing.walletShort', {
                              amount: money.format(plan.priceVnd - balance),
                            })}
                      </p>
                    )}
                    {planAction(plan)}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className='mt-4 flex items-center justify-center gap-2 text-xs text-studio-ink-subtle'>
            <ShieldCheck className='w-4 h-4 shrink-0 text-emerald-600' aria-hidden='true' />
            {t('workspace.reader.pricing.guarantee')}
          </p>
        </section>

        {/* Ba bước và giới thiệu đội ngũ dành cho người chưa có Studio */}
        {!canCreateStudio && (
          <section aria-labelledby='pricing-steps'>
            <h2 id='pricing-steps' className='font-serif text-2xl font-bold text-studio-ink'>
              {t('workspace.reader.pricing.stepsTitle')}
            </h2>
            <ol className='mt-6 grid gap-6 md:grid-cols-3 md:gap-0'>
              {STEPS.map(({ key, Icon }, i) => (
                <li key={key} className='relative flex gap-4 md:flex-col md:gap-3 md:pr-8'>
                  {i < STEPS.length - 1 && (
                    <span
                      aria-hidden='true'
                      className='absolute left-5 top-12 bottom-[-1.5rem] w-px bg-studio-line md:left-12 md:right-0 md:top-5 md:bottom-auto md:h-px md:w-auto'
                    />
                  )}
                  <span className='relative z-10 grid size-10 shrink-0 place-items-center rounded-full border border-accent/40 bg-studio-paper-pure font-serif text-lg font-bold tabular-nums text-accent-dark'>
                    {i + 1}
                  </span>
                  <div className='min-w-0'>
                    <p className='flex items-center gap-2 text-sm font-semibold text-studio-ink'>
                      <Icon className='w-4 h-4 shrink-0 text-accent-dark' aria-hidden='true' />
                      {t(`workspace.reader.pricing.${key}`)}
                    </p>
                    <p className='mt-1 max-w-xs text-sm leading-relaxed text-studio-ink-muted'>
                      {t(`workspace.reader.pricing.${key}Desc`)}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}

        <div className={cn('grid gap-10', !canCreateStudio && 'lg:grid-cols-[1fr_1fr]')}>
          {!canCreateStudio && (
            <section aria-labelledby='pricing-team'>
              <h2 id='pricing-team' className='font-serif text-2xl font-bold text-studio-ink'>
                {t('workspace.reader.pricing.teamTitle')}
              </h2>
              <p className='mt-1 text-sm text-studio-ink-muted'>
                {t('workspace.reader.pricing.teamSubtitle')}
              </p>
              <ul className='mt-4 divide-y divide-studio-line-soft/80'>
                {STUDIO_ROLES.map(({ id }) => (
                  <li key={id} className='py-3' data-testid={`pricing-role-${id}`}>
                    <p className='flex flex-wrap items-baseline gap-x-2 text-sm font-bold text-studio-ink'>
                      {t(`workspace.shelf.role.${id}`)}
                      {id === 'producer' && (
                        <span className='text-xs font-semibold text-accent-dark'>
                          {t('workspace.reader.pricing.youBecome')}
                        </span>
                      )}
                    </p>
                    <p className='mt-0.5 text-xs leading-relaxed text-studio-ink-muted'>
                      {t(`workspace.reader.studioRoles.${id}.summary`)}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section
            aria-labelledby='pricing-faq'
            className={cn(canCreateStudio && 'mx-auto w-full max-w-3xl')}
          >
            <h2 id='pricing-faq' className='font-serif text-2xl font-bold text-studio-ink'>
              {t('workspace.reader.pricing.faqTitle')}
            </h2>
            <div className='mt-4'>
              <ul className='ux u424f-ls'>
                {FAQ_KEYS.map((key, i) => {
                  const open = openFaq === i;
                  return (
                    <li key={key} className={cn('u424f-it', open && 'open')}>
                      <button
                        ref={(el) => {
                          faqButtons.current[i] = el;
                        }}
                        type='button'
                        id={`pricing-faq-q-${key}`}
                        className='u424f-q'
                        aria-expanded={open}
                        aria-controls={`pricing-faq-a-${key}`}
                        onClick={() => setOpenFaq(open ? null : i)}
                        onKeyDown={(e) => {
                          const n = FAQ_KEYS.length;
                          const to =
                            e.key === 'ArrowDown'
                              ? i + 1
                              : e.key === 'ArrowUp'
                                ? i - 1
                                : e.key === 'Home'
                                  ? 0
                                  : e.key === 'End'
                                    ? n - 1
                                    : null;
                          if (to === null) return;
                          e.preventDefault();
                          faqButtons.current[(to + n) % n]?.focus();
                        }}
                      >
                        <span>{t(`workspace.reader.pricing.${key}Q`)}</span>
                        <i className='u424f-pm' aria-hidden='true' />
                      </button>
                      <div
                        id={`pricing-faq-a-${key}`}
                        role='region'
                        aria-labelledby={`pricing-faq-q-${key}`}
                        className='u424f-a'
                        inert={!open}
                      >
                        <div>
                          <p>{t(`workspace.reader.pricing.${key}A`)}</p>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        </div>
      </div>

      <Modal
        isOpen={selected !== null}
        onClose={() => !buying && setSelected(null)}
        size='sm'
        title={t(
          selectedIsFree
            ? 'workspace.reader.pricing.confirmFreeTitle'
            : 'workspace.reader.pricing.confirmTitle',
        )}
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
                {t(
                  selectedIsFree
                    ? 'workspace.reader.pricing.confirmFree'
                    : 'workspace.reader.pricing.confirm',
                )}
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
              {balance !== null && !selectedIsFree && (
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
                selectedIsFree
                  ? 'workspace.reader.pricing.confirmFreeDesc'
                  : canCreateStudio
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
