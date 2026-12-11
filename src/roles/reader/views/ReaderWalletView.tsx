import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RevealGrid } from '../components/Reveal';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  QrCode,
  RefreshCw,
  ShoppingBag,
} from 'lucide-react';
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  PageHeader,
  Pagination,
  Skeleton,
  Spinner,
  useClientPagination,
} from '@/shared/ui';
import { SegTabs, SummaryBand } from '@/shared/ui/dashboard';
import { cn } from '@/lib/utils';
import {
  TOPUP_MAX_VND,
  TOPUP_MIN_VND,
  TopupResponseDto,
  UserWalletDto,
  walletService,
} from '@/services/wallet.service';
import { useTranslation } from '@/lib/i18n';
import { catalogBackPath, catalogReadPath } from '../readerPaths';

const PRESETS = [20_000, 50_000, 100_000, 200_000, 500_000, 1_000_000];
const POLL_MS = 3000;
/** Quá thời gian này mà Publisher chưa duyệt thì ngừng hỏi; người dùng tự bấm kiểm tra lại. */
const POLL_LIMIT_MS = 15 * 60 * 1000;
/** Đơn đang chờ giữ trong tab: rời trang Ví rồi quay lại vẫn thấy mã QR và tiếp tục chờ. */
const PENDING_ORDER_KEY = 'panelforge.reader.pendingTopup';

type OrderState = 'pending' | 'stalled' | 'approved' | 'rejected';
type HistoryFilter = 'all' | 'in' | 'out';
const HISTORY_FILTERS: HistoryFilter[] = ['all', 'in', 'out'];
const HISTORY_PAGE_SIZE = 20;
/** `GetMyWalletQuery` chỉ trả 50 giao dịch gần nhất: đủ 50 thì tổng của tháng có thể thiếu phần cũ hơn. */
const WALLET_HISTORY_LIMIT = 50;

interface StoredOrder {
  order: TopupResponseDto;
  startedAt: number;
}

const readStoredOrder = (): StoredOrder | null => {
  try {
    const raw = sessionStorage.getItem(PENDING_ORDER_KEY);
    return raw ? (JSON.parse(raw) as StoredOrder) : null;
  } catch {
    return null;
  }
};

const writeStoredOrder = (value: StoredOrder | null) => {
  try {
    if (value) sessionStorage.setItem(PENDING_ORDER_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(PENDING_ORDER_KEY);
  } catch {
    // Không lưu được (chế độ riêng tư): đơn vẫn chờ bình thường khi còn ở trang này.
  }
};

const clampSuggestedAmount = (raw: string | null) => {
  const suggested = Number(raw);
  if (!Number.isFinite(suggested) || suggested < TOPUP_MIN_VND) return '';
  return String(Math.min(TOPUP_MAX_VND, Math.ceil(suggested / 1000) * 1000));
};

/** Ví VNĐ của độc giả (BR-33, Q13): số dư, nạp qua VietQR vào tài khoản nền tảng, lịch sử giao dịch. */
export const ReaderWalletView: React.FC = () => {
  const { t, lang } = useTranslation();
  const money = useMemo(
    () =>
      new Intl.NumberFormat(lang, { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }),
    [lang],
  );
  const dateTime = useMemo(
    () => new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }),
    [lang],
  );
  const [params] = useSearchParams();
  const catalogBackTo = catalogBackPath(useLocation().state);
  const chapterId = params.get('chapter');
  const page = Number(params.get('page'));
  const chapterLink = chapterId
    ? catalogReadPath(chapterId, {
        lang: params.get('lang'),
        page: Number.isSafeInteger(page) && page > 0 ? page : undefined,
      })
    : null;

  // Bảng giá gửi sang kèm ?plan=<id> khi Ví thiếu tiền mua gói: nói rõ đang nạp để làm gì và đưa về đúng gói.
  const planId = params.get('plan');
  const [planName, setPlanName] = useState<string | null>(null);
  useEffect(() => {
    if (!planId) return;
    let active = true;
    walletService
      .getStudioPlans()
      .then((plans) => {
        if (active) setPlanName(plans.find((p) => p.id === planId)?.name ?? null);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [planId]);
  const planLink = planId ? `/catalog/pricing?plan=${encodeURIComponent(planId)}` : null;

  const [wallet, setWallet] = useState<UserWalletDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [amount, setAmount] = useState(() => clampSuggestedAmount(params.get('amount')));
  const [creating, setCreating] = useState(false);
  const [topupError, setTopupError] = useState<string | null>(null);
  const [stored] = useState(readStoredOrder);
  const [order, setOrder] = useState<TopupResponseDto | null>(stored?.order ?? null);
  const [pollStartedAt, setPollStartedAt] = useState(stored?.startedAt ?? 0);
  const [orderState, setOrderState] = useState<OrderState>('pending');
  const [orderNote, setOrderNote] = useState<string | null>(null);
  const [pollError, setPollError] = useState<string | null>(null);

  const walletRequest = useRef(0);
  const topupCardRef = useRef<HTMLDivElement>(null);
  const [revealOrder, setRevealOrder] = useState(0);
  const loadWallet = useCallback(async () => {
    const request = ++walletRequest.current;
    setLoadError(null);
    try {
      const updated = await walletService.getMyWallet();
      if (request === walletRequest.current) setWallet(updated);
    } catch (err) {
      if (request === walletRequest.current) setLoadError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void loadWallet();
    const onFocus = () => void loadWallet();
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      walletRequest.current++;
    };
  }, [loadWallet]);

  // Chờ Publisher duyệt / webhook xác nhận: hỏi lần lượt (không chồng request) tới khi đơn kết thúc,
  // rời trang hoặc quá POLL_LIMIT_MS.
  useEffect(() => {
    if (!order || orderState !== 'pending') return;
    let active = true;
    let timer: number | undefined;
    const tick = async () => {
      if (Date.now() - pollStartedAt > POLL_LIMIT_MS) {
        setOrderState('stalled');
        return;
      }
      try {
        const status = await walletService.getTransactionStatus(order.orderId);
        if (!active) return;
        setPollError(null);
        if (status.isCompleted || status.status === 'Approved') {
          writeStoredOrder(null);
          setOrderState('approved');
          void loadWallet();
          return;
        }
        if (status.status === 'Rejected' || status.status === 'Expired') {
          writeStoredOrder(null);
          setOrderState('rejected');
          setOrderNote(status.rejectionReason ?? null);
          return;
        }
      } catch (err) {
        if (!active) return;
        setPollError((err as Error).message);
      }
      timer = window.setTimeout(() => void tick(), POLL_MS);
    };
    timer = window.setTimeout(() => void tick(), POLL_MS);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [order, orderState, pollStartedAt, loadWallet]);

  const checkAgain = () => {
    const now = Date.now();
    setPollStartedAt(now);
    if (order) writeStoredOrder({ order, startedAt: now });
    setPollError(null);
    setOrderState('pending');
  };

  // Về bước 1 để chọn số tiền khác. Đơn cũ vẫn còn ở máy chủ: nếu người dùng đã chuyển khoản, tiền vẫn được cộng.
  const startOver = () => {
    writeStoredOrder(null);
    setOrder(null);
    setOrderState('pending');
    setOrderNote(null);
    setPollError(null);
  };

  const goToTopup = () => {
    topupCardRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    document.getElementById('wallet-amount')?.focus({ preventScroll: true });
  };

  const amountVnd = Number(amount);
  const amountValid =
    Number.isInteger(amountVnd) && amountVnd >= TOPUP_MIN_VND && amountVnd <= TOPUP_MAX_VND;

  const createOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amountValid) return;
    setCreating(true);
    setTopupError(null);
    try {
      const created = await walletService.createTopup(amountVnd);
      const now = Date.now();
      setOrder(created);
      setPollStartedAt(now);
      setOrderNote(null);
      setPollError(null);
      setOrderState(created.isCompleted ? 'approved' : 'pending');
      writeStoredOrder(created.isCompleted ? null : { order: created, startedAt: now });
      setRevealOrder((n) => n + 1);
      if (created.isCompleted) void loadWallet();
    } catch (err) {
      setTopupError((err as Error).message);
    } finally {
      setCreating(false);
    }
  };

  // Bước 2 thay chỗ form: trên điện thoại khung QR dài hơn form nên đưa đầu thẻ vào tầm nhìn.
  useEffect(() => {
    if (revealOrder)
      topupCardRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }, [revealOrder]);

  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 1500);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const copy = (label: string, text?: string | null) => {
    if (!text || !navigator.clipboard) return;
    navigator.clipboard
      .writeText(text)
      .then(() => setCopied(label))
      .catch(() => undefined);
  };

  // Lịch sử: lọc tiền vào (nạp, hoàn) / tiền ra theo dấu số tiền, gom theo tháng.
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');
  const monthLabel = useMemo(
    () => new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' }),
    [lang],
  );
  const filteredHistory = useMemo(
    () =>
      (wallet?.transactions ?? []).filter((tx) =>
        historyFilter === 'in'
          ? tx.amountVnd >= 0
          : historyFilter === 'out'
            ? tx.amountVnd < 0
            : true,
      ),
    [wallet, historyFilter],
  );
  const history = useClientPagination(filteredHistory, HISTORY_PAGE_SIZE, historyFilter);
  const historyGroups = useMemo(() => {
    const groups: { key: string; label: string; items: UserWalletDto['transactions'] }[] = [];
    for (const tx of history.pageItems) {
      const d = new Date(tx.createdAt);
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      let group = groups.find((g) => g.key === key);
      if (!group) {
        group = { key, label: monthLabel.format(d), items: [] };
        groups.push(group);
      }
      group.items.push(tx);
    }
    return groups;
  }, [history.pageItems, monthLabel]);

  // Tiền vào / ra trong tháng hiện tại, chỉ cộng từ giao dịch API trả về (DTO không có loại giao dịch nên hoàn tiền tính là tiền vào).
  const monthSummary = useMemo(() => {
    if (!wallet) return null;
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    let moneyIn = 0;
    let moneyOut = 0;
    for (const tx of wallet.transactions) {
      if (new Date(tx.createdAt).getTime() < monthStart) continue;
      if (tx.amountVnd >= 0) moneyIn += tx.amountVnd;
      else moneyOut -= tx.amountVnd;
    }
    const oldest = wallet.transactions.at(-1)?.createdAt;
    const partialFrom =
      wallet.transactions.length >= WALLET_HISTORY_LIMIT &&
      oldest &&
      new Date(oldest).getTime() >= monthStart
        ? oldest
        : null;
    return { month: monthLabel.format(now), moneyIn, moneyOut, partialFrom };
  }, [wallet, monthLabel]);
  const dateOnly = useMemo(() => new Intl.DateTimeFormat(lang, { dateStyle: 'medium' }), [lang]);

  const infoRow = (label: string, value?: string | null, copyable = false) =>
    value ? (
      <div className='flex items-center justify-between gap-3 py-2'>
        <dt className='min-w-0 text-xs text-studio-ink-subtle'>{label}</dt>
        <dd
          className={cn(
            'flex items-center gap-1.5 text-sm font-semibold text-studio-ink',
            copyable ? 'max-w-full shrink-0' : 'min-w-0',
          )}
        >
          {/* Mã chuyển khoản phải đọc được trọn vẹn để gõ vào app ngân hàng: nhãn xuống dòng, mã thì không cắt. */}
          <span className={copyable ? 'font-mono [overflow-wrap:anywhere]' : 'truncate'}>
            {value}
          </span>
          {copyable && (
            <button
              type='button'
              onClick={() => copy(label, value)}
              className={cn(
                'inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs',
                copied === label
                  ? 'text-emerald-700'
                  : 'text-studio-ink-subtle hover:bg-studio-hover hover:text-studio-ink',
              )}
              aria-label={t('workspace.reader.wallet.copy', { label })}
            >
              {copied === label ? (
                <>
                  <Check className='w-3.5 h-3.5' aria-hidden='true' />
                  <span aria-live='polite'>{t('workspace.reader.wallet.copied')}</span>
                </>
              ) : (
                <Copy className='w-3.5 h-3.5' aria-hidden='true' />
              )}
            </button>
          )}
        </dd>
      </div>
    ) : null;

  return (
    <main className='mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-8 sm:px-6'>
      <PageHeader
        title={t('workspace.reader.wallet.title')}
        actions={
          <>
            <div className='mr-2 sm:text-right'>
              <p className='text-xs text-studio-ink-subtle'>
                {t('workspace.reader.wallet.balance')}
              </p>
              <p
                className='font-mono text-2xl font-bold tabular-nums text-studio-ink'
                data-testid='wallet-balance'
              >
                {wallet ? money.format(wallet.balanceVnd) : '…'}
              </p>
            </div>
            <Button
              variant='primary'
              leadingIcon={<QrCode className='w-4 h-4' />}
              onClick={goToTopup}
            >
              {t('workspace.reader.wallet.topupNow')}
            </Button>
          </>
        }
      />

      {monthSummary && (
        <SummaryBand
          variant='tinted'
          aria-label={t('workspace.reader.wallet.summaryLabel', { month: monthSummary.month })}
          items={[
            {
              id: 'in',
              icon: <ArrowDownLeft />,
              tone: 'success',
              label: t('workspace.reader.wallet.monthIn', { month: monthSummary.month }),
              value: money.format(monthSummary.moneyIn),
              muted: monthSummary.moneyIn === 0,
              hint: monthSummary.partialFrom
                ? t('workspace.reader.wallet.monthPartial', {
                    date: dateOnly.format(new Date(monthSummary.partialFrom)),
                  })
                : undefined,
              testId: 'wallet-month-in',
            },
            {
              id: 'out',
              icon: <ArrowUpRight />,
              label: t('workspace.reader.wallet.monthOut', { month: monthSummary.month }),
              value: money.format(monthSummary.moneyOut),
              muted: monthSummary.moneyOut === 0,
              testId: 'wallet-month-out',
            },
          ]}
        />
      )}

      {planId && (
        <Alert tone='info' className='text-sm' data-testid='wallet-plan-purpose'>
          <span className='inline-flex flex-wrap items-center gap-x-3 gap-y-1'>
            <span className='inline-flex items-center gap-2'>
              <ShoppingBag className='w-4 h-4 shrink-0' aria-hidden='true' />
              {amountValid
                ? t('workspace.reader.wallet.planPurpose', {
                    amount: money.format(amountVnd),
                    plan: planName ?? t('workspace.reader.wallet.planFallback'),
                  })
                : t('workspace.reader.wallet.planPurposeNoAmount', {
                    plan: planName ?? t('workspace.reader.wallet.planFallback'),
                  })}
            </span>
            {planLink && (
              <Link to={planLink} className='font-semibold underline-offset-2 hover:underline'>
                {t('workspace.reader.wallet.backToPricing')}
              </Link>
            )}
          </span>
        </Alert>
      )}

      {loadError && (
        <Alert tone='danger' className='text-sm'>
          {loadError}
        </Alert>
      )}

      <RevealGrid className='grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start'>
        <Card ref={topupCardRef} as='section' className='scroll-mt-20' data-testid='wallet-topup'>
          <CardHeader
            icon={<QrCode className='w-4 h-4' aria-hidden='true' />}
            title={t('workspace.reader.wallet.topupTitle')}
            subtitle={t('workspace.reader.wallet.stepOf', {
              step: order ? 2 : 1,
              label: t(
                order ? 'workspace.reader.wallet.stepScan' : 'workspace.reader.wallet.stepAmount',
              ),
            })}
            actions={
              order && orderState !== 'approved' ? (
                <Button variant='ghost' size='sm' onClick={startOver}>
                  {t('workspace.reader.wallet.changeAmount')}
                </Button>
              ) : undefined
            }
          />
          <CardBody>
            {!order ? (
              <form onSubmit={(e) => void createOrder(e)} className='space-y-4'>
                <div className='grid grid-cols-2 gap-3 sm:grid-cols-3'>
                  {PRESETS.map((value) => (
                    <button
                      key={value}
                      type='button'
                      aria-pressed={amountVnd === value}
                      onClick={() => setAmount(String(value))}
                      className={`rounded-xl border px-4 py-3 text-base font-bold tabular-nums ${
                        amountVnd === value
                          ? 'border-accent bg-accent-soft text-accent-dark'
                          : 'border-studio-line-soft bg-studio-paper-pure text-studio-ink-muted hover:bg-studio-paper-warm'
                      }`}
                    >
                      {money.format(value)}
                    </button>
                  ))}
                </div>
                <label className='block space-y-1'>
                  <span className='text-sm font-medium text-studio-ink-muted'>
                    {t('workspace.reader.wallet.amountLabel')}
                  </span>
                  <input
                    id='wallet-amount'
                    type='number'
                    inputMode='numeric'
                    min={TOPUP_MIN_VND}
                    max={TOPUP_MAX_VND}
                    step={1000}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    aria-describedby='wallet-amount-hint'
                    className='w-full rounded-lg border border-studio-line-soft bg-studio-paper-pure px-4 py-3 font-mono text-lg tabular-nums focus:border-accent focus:outline-none'
                  />
                  <span
                    id='wallet-amount-hint'
                    className={`block text-sm tabular-nums ${
                      amount !== '' && !amountValid ? 'text-rose-700' : 'text-studio-ink-subtle'
                    }`}
                    data-testid='wallet-amount-hint'
                  >
                    {amountValid
                      ? t('workspace.reader.wallet.amountPreview', {
                          amount: money.format(amountVnd),
                          after: money.format((wallet?.balanceVnd ?? 0) + amountVnd),
                        })
                      : t('workspace.reader.wallet.amountRange', {
                          min: money.format(TOPUP_MIN_VND),
                          max: money.format(TOPUP_MAX_VND),
                        })}
                  </span>
                </label>
                {topupError && (
                  <Alert tone='danger' className='text-xs'>
                    {topupError}
                  </Alert>
                )}
                <Button
                  type='submit'
                  variant='primary'
                  loading={creating}
                  className='h-12 w-full text-base'
                  disabled={!amountValid}
                  leadingIcon={<QrCode className='w-5 h-5' />}
                >
                  {t('workspace.reader.wallet.createOrder')}
                </Button>
              </form>
            ) : orderState === 'approved' ? (
              <div
                role='status'
                className='flex flex-col items-center gap-3 py-10 text-center'
                data-testid='wallet-topup-success'
              >
                <CheckCircle2 className='size-16 text-emerald-600' aria-hidden='true' />
                <p className='text-2xl font-bold text-emerald-800'>
                  {t('workspace.reader.wallet.orderApprovedTitle')}
                </p>
                <p className='text-base font-semibold text-studio-ink'>
                  {t('workspace.reader.wallet.orderApproved', {
                    amount: money.format(order.amountVnd),
                  })}
                </p>
                <div className='flex flex-wrap justify-center gap-2'>
                  {planLink && !chapterLink && (
                    <Link
                      to={planLink}
                      replace
                      className='btn-cta-primary rounded-full px-4 py-2 text-sm font-semibold'
                      data-testid='wallet-back-to-plan'
                    >
                      {t('workspace.reader.wallet.backToPlan')}
                    </Link>
                  )}
                  {chapterLink && (
                    <Link
                      to={chapterLink}
                      replace
                      state={{ catalogBackTo }}
                      className='btn-cta-primary rounded-full px-4 py-2 text-sm font-semibold'
                    >
                      {t('workspace.reader.wallet.backToChapter')}
                    </Link>
                  )}
                  <Button variant='secondary' onClick={startOver}>
                    {t('workspace.reader.wallet.topupMore')}
                  </Button>
                </div>
              </div>
            ) : (
              <div className='space-y-4'>
                {order.qrCodeUrl && (
                  <img
                    src={order.qrCodeUrl}
                    alt={t('workspace.reader.wallet.qrAlt')}
                    width={320}
                    height={320}
                    className='mx-auto aspect-square w-full max-w-72 rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure object-contain'
                  />
                )}
                <dl className='divide-y divide-studio-line-soft/80 border-y border-studio-line-soft/80'>
                  {infoRow(t('workspace.reader.wallet.amount'), money.format(order.amountVnd))}
                  {infoRow(t('workspace.reader.wallet.bank'), order.bankName)}
                  {infoRow(t('workspace.reader.wallet.accountNumber'), order.accountNumber, true)}
                  {infoRow(t('workspace.reader.wallet.accountName'), order.accountName)}
                  {infoRow(
                    t('workspace.reader.wallet.transferContent'),
                    order.transferContent,
                    true,
                  )}
                </dl>
                {orderState === 'pending' ? (
                  <>
                    <p className='flex items-center gap-2 text-xs text-amber-800'>
                      <Spinner />
                      {t('workspace.reader.wallet.orderPending')}
                    </p>
                    {pollError && (
                      <Alert tone='warning' className='text-xs'>
                        {t('workspace.reader.wallet.orderPollError', { message: pollError })}
                      </Alert>
                    )}
                  </>
                ) : orderState === 'stalled' ? (
                  <div className='space-y-2'>
                    <Alert tone='warning' className='text-xs'>
                      {t('workspace.reader.wallet.orderStalled')}
                    </Alert>
                    <Button
                      variant='secondary'
                      leadingIcon={<RefreshCw className='w-4 h-4' />}
                      onClick={checkAgain}
                    >
                      {t('workspace.reader.wallet.orderCheckAgain')}
                    </Button>
                  </div>
                ) : (
                  <Alert tone='danger' className='text-xs'>
                    {t('workspace.reader.wallet.orderRejected')}
                    {orderNote ? ` ${orderNote}` : ''}
                  </Alert>
                )}
              </div>
            )}
          </CardBody>
        </Card>

        <Card as='section'>
          <CardHeader
            className='flex-wrap'
            title={t('workspace.reader.wallet.historyTitle')}
            actions={
              wallet && wallet.transactions.length > 0 ? (
                <SegTabs
                  aria-label={t('workspace.reader.wallet.historyFilter')}
                  idPrefix='wallet-history'
                  sliding
                  value={historyFilter}
                  onChange={(id) => setHistoryFilter(id as HistoryFilter)}
                  items={HISTORY_FILTERS.map((key) => ({
                    id: key,
                    label: t(`workspace.reader.wallet.filter.${key}`),
                  }))}
                />
              ) : undefined
            }
          />
          <CardBody>
            {!wallet && !loadError ? (
              <Skeleton className='h-24 w-full' />
            ) : !wallet || wallet.transactions.length === 0 ? (
              <p className='py-4 text-sm text-studio-ink-muted' data-testid='wallet-history-empty'>
                {t('workspace.reader.wallet.historyEmpty')}{' '}
                {t('workspace.reader.wallet.historyEmptyHint')}
              </p>
            ) : (
              <div
                role='tabpanel'
                id={`wallet-history-panel-${historyFilter}`}
                aria-labelledby={`wallet-history-segtab-${historyFilter}`}
              >
                {historyGroups.length === 0 ? (
                  <p className='py-6 text-center text-xs text-studio-ink-subtle'>
                    {t('workspace.reader.wallet.historyFilterEmpty')}
                  </p>
                ) : (
                  <div className='space-y-5'>
                    {historyGroups.map((group) => (
                      <section key={group.key} aria-label={group.label}>
                        <h3 className='mb-1 text-xs font-semibold uppercase tracking-wider text-studio-ink-subtle'>
                          {group.label}
                        </h3>
                        <ul className='divide-y divide-studio-line-soft/80'>
                          {group.items.map((tx) => {
                            const incoming = tx.amountVnd >= 0;
                            const Icon = incoming ? ArrowDownLeft : ArrowUpRight;
                            return (
                              <li
                                key={tx.id}
                                className='flex items-center justify-between gap-3 py-2.5'
                                data-testid={`wallet-tx-${tx.id}`}
                              >
                                <div className='flex min-w-0 items-center gap-3'>
                                  <span
                                    className={cn(
                                      'grid size-8 shrink-0 place-items-center rounded-lg',
                                      incoming
                                        ? 'bg-emerald-50 text-emerald-700'
                                        : 'bg-studio-hover text-studio-ink-muted',
                                    )}
                                  >
                                    <Icon className='w-4 h-4' aria-hidden='true' />
                                  </span>
                                  <div className='min-w-0'>
                                    <p className='truncate text-sm font-medium text-studio-ink'>
                                      {tx.title}
                                    </p>
                                    <p className='text-xs text-studio-ink-subtle'>
                                      <time dateTime={tx.createdAt}>
                                        {dateTime.format(new Date(tx.createdAt))}
                                      </time>
                                    </p>
                                  </div>
                                </div>
                                <div className='shrink-0 text-right'>
                                  <p
                                    className={cn(
                                      'font-mono text-sm font-semibold tabular-nums',
                                      incoming ? 'text-emerald-700' : 'text-rose-700',
                                    )}
                                  >
                                    {incoming ? '+' : ''}
                                    {money.format(tx.amountVnd)}
                                  </p>
                                  <p className='font-mono text-xs text-studio-ink-subtle tabular-nums'>
                                    {money.format(tx.balanceAfter)}
                                  </p>
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      </section>
                    ))}
                  </div>
                )}
              </div>
            )}
          </CardBody>
          {history.totalPages > 1 && (
            <Pagination
              page={history.page}
              totalPages={history.totalPages}
              onPageChange={history.setPage}
              shown={history.pageItems.length}
              total={history.total}
              unit={t('workspace.reader.wallet.historyUnit')}
            />
          )}
        </Card>
      </RevealGrid>
    </main>
  );
};
