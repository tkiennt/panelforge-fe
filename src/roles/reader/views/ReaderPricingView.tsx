import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { Alert, Button, Modal, Skeleton } from '@/shared/ui';
import {
  PurchaseStudioPlanResponseDto,
  StudioPlanDto,
  WalletApiError,
  walletService,
} from '@/services/wallet.service';
import { GB, formatBytes } from '@/services/quota.service';
import { useTranslation } from '@/lib/i18n';
import art from '@/roles/guest/landing/homepage/art/artist.webp';
import '../components/reader-pricing.css';
import { useReaderContext } from '../layout/readerContext';
import { STUDIO_ROLES } from '../components/studioRoles';

interface ReaderPricingViewProps {
  /** Tài khoản đã có quyền tạo Studio: mua gói chỉ cộng thêm tài nguyên vào kho. */
  canCreateStudio: boolean;
  /** Lần mua đầu (hoặc bấm "Tạo Studio"): cập nhật tài khoản rồi sang màn tạo Studio. */
  onStudioUnlocked: () => Promise<void> | void;
  /** Mở Bàn viết (plan 40 A+); khách chưa đăng nhập thì không có, nút mời đăng nhập. */
  onStartWriting?: () => Promise<void>;
}

const STEPS = ['stepTopup', 'stepBuy', 'stepCreate'] as const;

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
  onStartWriting,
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
    const withStorage = (plans ?? []).filter((p) => p.storageBytes > 0);
    if (withStorage.length < 2) return null;
    return withStorage.reduce((best, p) =>
      p.priceVnd / p.storageBytes < best.priceVnd / best.storageBytes ? p : best,
    ).id;
  }, [plans]);

  const planAction = (plan: StudioPlanDto) => {
    const look = {
      variant: plan.isHighlighted ? 'primary' : 'secondary',
      className: 'pf-boxed',
    } as const;
    if (!isSignedIn) {
      return (
        <Button {...look} onClick={requestLogin}>
          {t('workspace.reader.pricing.loginToBuy')}
        </Button>
      );
    }
    if (balance === null) return <Skeleton className='h-12 w-full rounded-sm' />;
    const shortfall = Math.max(0, plan.priceVnd - balance);
    if (shortfall > 0) {
      return (
        <Button
          {...look}
          onClick={() =>
            navigate(`/catalog/wallet?amount=${shortfall}&plan=${encodeURIComponent(plan.id)}`)
          }
        >
          {t('workspace.reader.pricing.topup', { amount: money.format(shortfall) })}
        </Button>
      );
    }
    return (
      <Button {...look} onClick={() => openConfirm(plan)}>
        {t(canCreateStudio ? 'workspace.reader.pricing.buyMore' : 'workspace.reader.pricing.buy')}
      </Button>
    );
  };

  return (
    <main className='pf-pricing pf-reader-main pf-reader-frame flex-1'>
      <header className='pf-price-head'>
        <div className='pf-price-copy'>
          {/* Producer đã có quyền tạo Studio: trang là nơi mua thêm tài nguyên, không phải "mở Studio" */}
          <h1>
            {t(
              canCreateStudio
                ? 'workspace.reader.pricing.titleOwned'
                : 'workspace.reader.pricing.title',
            )}
          </h1>
          <p>
            {t(
              canCreateStudio
                ? 'workspace.reader.pricing.subtitleOwned'
                : 'workspace.reader.pricing.subtitle',
            )}
          </p>
          <div className='pf-price-links'>
            {isSignedIn && balance !== null && (
              <span>
                {t('workspace.reader.wallet.balance')}
                <strong data-testid='pricing-balance'>{money.format(balance)}</strong>
                <Button
                  variant='ghost'
                  onClick={() => navigate('/catalog/wallet')}
                  data-testid='pricing-topup-btn'
                >
                  {t('workspace.reader.pricing.topupWallet')}
                </Button>
              </span>
            )}
            {canCreateStudio && (
              <span data-testid='pricing-owned-chip'>
                {t('workspace.reader.pricing.ownedChip')}
                <button type='button' onClick={() => void onStudioUnlocked()}>
                  {t('workspace.reader.pricing.goStudio')}
                  <ArrowRight size={16} aria-hidden='true' />
                </button>
              </span>
            )}
            {/* Q67: Viết riêng không cần gói */}
            <span data-testid='pricing-free-writing'>
              {t('workspace.personal.freeNote')}
              <button
                type='button'
                onClick={() => (onStartWriting ? void onStartWriting() : requestLogin())}
              >
                {t('workspace.personal.desk')}
                <ArrowRight size={16} aria-hidden='true' />
              </button>
            </span>
          </div>
        </div>
        <img src={art} alt='' width={1200} height={1200} />
      </header>

      <div className='space-y-14'>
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

        <section aria-labelledby='pricing-plans'>
          <h2 id='pricing-plans' className='sr-only'>
            {t('workspace.reader.pricing.plansTitle')}
          </h2>
          {plans === null ? (
            <div className='pf-plans'>
              {[0, 1].map((i) => (
                <Skeleton key={i} className='h-96 rounded-none' />
              ))}
            </div>
          ) : plans.length === 0 ? (
            <div className='pf-price-empty' data-testid='pricing-empty'>
              <h3>{t('workspace.reader.pricing.emptyTitle')}</h3>
              <p>
                {t('workspace.reader.pricing.notOnSale')}{' '}
                {isSignedIn && t('workspace.reader.pricing.emptyHint')}
              </p>
              {isSignedIn && (
                <Button className='pf-boxed' onClick={() => navigate('/catalog/wallet')}>
                  {t('workspace.reader.pricing.topupWallet')}
                </Button>
              )}
            </div>
          ) : (
            <ul className='pf-plans'>
              {plans.map((plan) => (
                <li
                  key={plan.id}
                  id={`studio-plan-${plan.id}`}
                  data-highlighted={plan.isHighlighted || undefined}
                >
                  <div className='pf-plan-name'>
                    <h3>{plan.name}</h3>
                    {plan.isHighlighted && <span>{t('workspace.reader.pricing.popular')}</span>}
                  </div>
                  <p className='pf-plan-price'>{money.format(plan.priceVnd)}</p>
                  <p className='pf-plan-note'>{t('workspace.reader.pricing.oneTime')}</p>
                  {comparing && unitPrice(plan) && (
                    <p className='pf-plan-note' data-testid={`plan-unit-${plan.id}`}>
                      {unitPrice(plan)}{' '}
                      {bestValueId === plan.id && <b>{t('workspace.reader.pricing.bestValue')}</b>}
                    </p>
                  )}
                  {plan.description && <p className='mt-4'>{plan.description}</p>}
                  <ul className='pf-plan-list'>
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
                  <div className='pf-plan-action'>
                    {/* Ví thiếu thì nút nạp đã ghi đúng số còn thiếu, không nhắc lại. */}
                    {isSignedIn && balance !== null && balance >= plan.priceVnd && (
                      <p data-testid={`plan-wallet-${plan.id}`}>
                        {t('workspace.reader.pricing.walletEnough')}
                      </p>
                    )}
                    {planAction(plan)}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className='pf-price-promise'>{t('workspace.reader.pricing.guarantee')}</p>
        </section>

        {/* Ba bước và giới thiệu đội ngũ dành cho người chưa có Studio */}
        {!canCreateStudio && (
          <section aria-labelledby='pricing-steps' className='pf-price-steps'>
            <h2 id='pricing-steps'>{t('workspace.reader.pricing.stepsTitle')}</h2>
            <ol>
              {STEPS.map((key, i) => (
                <li key={key}>
                  <b aria-hidden='true'>{i + 1}</b>
                  <h3>{t(`workspace.reader.pricing.${key}`)}</h3>
                  <p>{t(`workspace.reader.pricing.${key}Desc`)}</p>
                </li>
              ))}
            </ol>
          </section>
        )}

        <div className='pf-price-split'>
          {!canCreateStudio && (
            <section aria-labelledby='pricing-team' className='pf-price-team'>
              <h2 id='pricing-team'>{t('workspace.reader.pricing.teamTitle')}</h2>
              <p>{t('workspace.reader.pricing.teamSubtitle')}</p>
              <ul>
                {STUDIO_ROLES.map(({ id }) => (
                  <li key={id} data-testid={`pricing-role-${id}`}>
                    <h3>
                      {t(`workspace.shelf.role.${id}`)}
                      {id === 'producer' && <span>{t('workspace.reader.pricing.youBecome')}</span>}
                    </h3>
                    <p>{t(`workspace.reader.studioRoles.${id}.summary`)}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section
            aria-labelledby='pricing-faq'
            className='pf-price-faq'
            data-wide={canCreateStudio || undefined}
          >
            <h2 id='pricing-faq'>{t('workspace.reader.pricing.faqTitle')}</h2>
            <div>
              {FAQ_KEYS.map((key) => (
                // Same `name` makes the list an exclusive accordion where supported; older browsers
                // just allow several answers open at once.
                <details key={key} name='pricing-faq'>
                  <summary>
                    {t(`workspace.reader.pricing.${key}Q`)}
                    <ChevronDown size={18} aria-hidden='true' />
                  </summary>
                  <p>{t(`workspace.reader.pricing.${key}A`)}</p>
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
