import React, { useDeferredValue, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, QrCode, RefreshCw, X } from 'lucide-react';
import {
  paymentService,
  type PackageSalesBucket,
  type PaymentStatusFilter,
  type PaymentTransactionDto,
  type PaymentTransactionType,
} from '@/services/payment.service';
import { useTranslation } from '@/lib/i18n';
import { paymentsKey } from './paymentKeys';
import { getApiErrorMessage } from '@/lib/api-error';
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  DataTable,
  HBarList,
  IconButton,
  KpiCard,
  KpiRow,
  Modal,
  SearchInput,
  Tabs,
  Spinner,
  Textarea,
} from '@/shared/ui';
import { StatusText } from '@/shared/ui/dashboard/StatusText';
const STATUS_TABS: PaymentStatusFilter[] = ['All', 'Pending', 'Approved', 'Rejected', 'Expired'];
// OPS-06/11: mỗi loại giao dịch một nhãn riêng; Hoàn tiền / gói Studio không bị hiện là "Mở khóa chương".
const TYPE_LABEL_KEYS: Record<PaymentTransactionType, string> = {
  Topup: 'type.topup',
  ChapterUnlock: 'type.chapterUnlock',
  VipSubscription: 'type.vipSubscription',
  Refund: 'type.refund',
  StudioPackage: 'type.studioPackage',
  StudioResources: 'type.studioResources',
};
const DETAIL_LABEL_KEYS: Partial<Record<PaymentTransactionType, string>> = {
  Topup: 'detail.topup',
  VipSubscription: 'detail.vipSubscription',
  Refund: 'detail.refund',
  StudioPackage: 'detail.studioPackage',
  StudioResources: 'detail.studioResources',
};

interface PaymentLedgerProps {
  renderSales?: (rows: PackageSalesBucket[]) => React.ReactNode;
  filters?: { packageType?: string; from?: string; to?: string };
  initialStatus?: PaymentStatusFilter;
  /** null: gói Studio và tài nguyên (Admin). Có giá trị: giao dịch của một Studio. */
  workspaceId: string | null;
  /** Người xem được duyệt / từ chối dòng nào: chỉ Admin với gói Studio / tài nguyên. Máy chủ vẫn kiểm lại. */
  canReview: (tx: PaymentTransactionDto) => boolean;
  seriesId?: string;
  onClearSeries?: () => void;
  onShowToast?: (title: string, desc: string, variant?: 'success' | 'error') => void;
}

/** Bảng tiền VietQR (mọi tiền vào tài khoản nền tảng, Q13): KPI, doanh thu theo ngôn ngữ ấn bản và danh sách giao dịch. */
export const PaymentLedger: React.FC<PaymentLedgerProps> = ({
  workspaceId,
  renderSales,
  filters,
  initialStatus,
  canReview,
  seriesId,
  onClearSeries,
  onShowToast,
}) => {
  const { t, lang } = useTranslation('payments');
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<PaymentStatusFilter>(initialStatus ?? 'All');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search.trim());
  const [previewQrTx, setPreviewQrTx] = useState<PaymentTransactionDto | null>(null);
  const [rejectTx, setRejectTx] = useState<PaymentTransactionDto | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const money = new Intl.NumberFormat(lang, {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  });
  const formatVnd = (v: number) => money.format(Number(v || 0));

  const query = useQuery({
    queryKey: [...paymentsKey(workspaceId), status, seriesId ?? '', deferredSearch, page, filters],
    queryFn: () =>
      paymentService.getPayments(workspaceId, {
        status,
        seriesId,
        search: deferredSearch || undefined,
        ...filters,
        pageIndex: page,
        pageSize: 30,
      }),
  });
  const summary = query.data?.summary;
  const transactions = (query.data?.items ?? []).filter((tx) =>
    workspaceId
      ? tx.type === 'ChapterUnlock'
      : tx.type === 'StudioPackage' || tx.type === 'StudioResources',
  );

  const refresh = () => queryClient.invalidateQueries({ queryKey: paymentsKey(workspaceId) });

  const approve = useMutation({
    mutationFn: (tx: PaymentTransactionDto) => paymentService.approvePayment(tx.id),
    onSuccess: (res, tx) => {
      setActionError(null);
      onShowToast?.(
        t('toast.approvedTitle'),
        res?.message || t('toast.approvedDesc', { orderCode: tx.orderCode }),
        'success',
      );
      void refresh();
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err) || t('toast.approveErrorDesc');
      setActionError(msg);
      onShowToast?.(t('toast.approveErrorTitle'), msg, 'error');
    },
  });

  const reject = useMutation({
    mutationFn: (tx: PaymentTransactionDto) =>
      paymentService.rejectPayment(tx.id, rejectionReason.trim()),
    onSuccess: (res, tx) => {
      setActionError(null);
      setRejectTx(null);
      onShowToast?.(
        t('toast.rejectedTitle'),
        res?.message || t('toast.rejectedDesc', { orderCode: tx.orderCode }),
        'success',
      );
      void refresh();
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err) || t('toast.rejectErrorDesc');
      setActionError(msg);
      onShowToast?.(t('toast.rejectErrorTitle'), msg, 'error');
    },
  });

  const unlockTotal = summary?.totalUnlockRevenueVnd ?? summary?.totalRevenueVnd ?? 0;
  const pendingCount = summary?.pendingCount ?? 0;
  const byLanguage = summary?.byLanguage ?? [];
  const languageMax = Math.max(0, ...byLanguage.map((l) => l.revenueVnd));
  const languageLabel = (code: string) =>
    ['vi', 'en', 'ja'].includes(code) ? t(`lang.${code}`) : code.toUpperCase();

  const loading = query.isLoading;

  return (
    <div className='space-y-4'>
      {!query.isError &&
        (workspaceId ? (
          <div className='flex flex-wrap gap-4 text-sm text-studio-ink-muted empty:hidden'>
            {!loading && unlockTotal !== 0 && (
              <span data-testid='kpi-unlock-revenue'>
                {t('ledger.kpiUnlock')}{' '}
                <strong className='font-mono text-studio-ink'>{formatVnd(unlockTotal)}</strong> ·{' '}
                {t('ledger.kpiUnlockSub', { count: summary?.paidTransactionsCount ?? 0 })}
              </span>
            )}
            {!loading && pendingCount > 0 && (
              <span data-testid='kpi-pending'>
                {t('ledger.kpiPendingAuto')} <strong>{pendingCount}</strong>
              </span>
            )}
          </div>
        ) : (
          <KpiRow>
            <KpiCard
              loading={loading}
              data-testid='kpi-package-revenue'
              label={t('ledger.packageRevenue')}
              value={formatVnd(summary?.totalRevenueVnd ?? 0)}
              subLine={t('ledger.packageCount', { count: summary?.paidTransactionsCount ?? 0 })}
            />

            <KpiCard
              loading={loading}
              data-testid='kpi-pending'
              label={t('ledger.kpiPendingMine')}
              value={String(pendingCount)}
              subLineTone={pendingCount > 0 ? 'warn' : undefined}
            />
          </KpiRow>
        ))}
      {!workspaceId && summary?.packageSales && renderSales?.(summary.packageSales)}

      {workspaceId && byLanguage.some((item) => item.revenueVnd !== 0 || item.unlockCount > 0) && (
        <Card
          as='section'
          padding='none'
          className='border border-studio-ink rounded-none px-3 py-2'
        >
          <CardHeader title={t('ledger.byLanguageTitle')} />
          <CardBody>
            <HBarList
              data-testid='revenue-by-language'
              items={byLanguage.map((l) => ({
                label: languageLabel(l.language),
                value: l.revenueVnd,
                max: languageMax || 1,
                countText: formatVnd(l.revenueVnd),
                tooltip: t('ledger.unlockCount', { count: l.unlockCount }),
              }))}
            />
          </CardBody>
        </Card>
      )}

      <Card as='section' padding='none' className='border border-studio-ink rounded-none px-3 py-2'>
        <CardHeader
          title={t('insights.transactions')}
          actions={
            <div className='flex flex-wrap items-center gap-2'>
              {seriesId && onClearSeries && (
                <Button size='sm' variant='warning' onClick={onClearSeries} trailingIcon={<X />}>
                  {t('ledger.clearSeries')}
                </Button>
              )}
              <Button
                size='sm'
                onClick={() => void refresh()}
                loading={query.isFetching}
                leadingIcon={<RefreshCw />}
              >
                {t('refresh')}
              </Button>
            </div>
          }
        />
        <CardBody className='space-y-3'>
          {actionError && <Alert tone='danger'>{actionError}</Alert>}
          {query.isError && (
            <Alert tone='danger'>
              {getApiErrorMessage(query.error) || t('toast.loadErrorDesc')}
            </Alert>
          )}
          <div className='flex flex-wrap items-center justify-between gap-3'>
            <div className='min-w-0 max-w-full overflow-x-auto'>
              <Tabs
                idPrefix='payment-status'
                aria-label={t('status.all')}
                value={status}
                onChange={(id) => {
                  setPage(1);
                  setStatus(id as PaymentStatusFilter);
                }}
                items={STATUS_TABS.map((tab) => ({
                  id: tab,
                  label: {
                    All: t('status.all'),
                    Pending: t('status.pending'),
                    Approved: t('status.approved'),
                    Rejected: t('status.rejected'),
                    Expired: t('status.expired'),
                  }[tab],
                }))}
              />
            </div>
            <SearchInput
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder={t('filters.searchPlaceholder')}
              aria-label={t('filters.searchPlaceholder')}
              clearLabel={t('common.clear')}
              className='w-64 max-w-full'
            />
          </div>

          <div
            role='tabpanel'
            id={'payment-status-panel-' + status}
            aria-labelledby={'payment-status-tab-' + status}
          >
            {' '}
            <DataTable minWidth={860} density='compact'>
              <thead>
                <tr>
                  <th>{t('table.orderCode')}</th>
                  <th>{workspaceId ? t('table.reader') : t('ledger.buyer')}</th>
                  <th>{t('table.content')}</th>
                  <th>{t('ledger.colAccount')}</th>
                  <th className='text-right'>{t('table.amount')}</th>
                  <th>{t('table.createdAt')}</th>
                  <th>{t('table.status')}</th>
                  <th className='text-right'>{t('table.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={8} className='py-10 text-center'>
                      <Spinner
                        size='md'
                        tone='muted'
                        label={t('common.loading')}
                        className='mx-auto'
                      />
                    </td>
                  </tr>
                ) : transactions.length === 0 ? (
                  <tr>
                    <td colSpan={8} className='py-10 text-left text-studio-ink-subtle'>
                      {t('table.emptyTitle')}
                    </td>
                  </tr>
                ) : (
                  transactions.map((tx) => {
                    const busy =
                      (approve.isPending && approve.variables?.id === tx.id) ||
                      (reject.isPending && reject.variables?.id === tx.id);
                    const reviewable = tx.status === 'Pending' && canReview(tx);
                    return (
                      <tr key={tx.id}>
                        <td className='font-mono font-bold text-studio-ink'>
                          <div className='inline-flex items-center gap-1.5'>
                            <span>{tx.orderCode}</span>
                            {tx.qrImageUrl && (
                              <IconButton
                                size='xs'
                                onClick={() => setPreviewQrTx(tx)}
                                title={t('actions.viewQr')}
                                aria-label={t('actions.viewQr')}
                                icon={<QrCode />}
                              />
                            )}
                          </div>
                        </td>
                        <td>
                          <div className='font-semibold text-studio-ink'>
                            {tx.readerName || (workspaceId ? t('table.unknownReader') : '—')}
                          </div>
                          <div className='text-xs text-studio-ink-subtle'>
                            {tx.readerEmail || '—'}
                          </div>
                        </td>
                        <td>
                          <div className='font-medium text-studio-ink'>
                            {t(TYPE_LABEL_KEYS[tx.type] ?? 'type.chapterUnlock')}
                          </div>
                          <div className='text-xs text-studio-ink-subtle'>
                            {workspaceId && tx.seriesTitle
                              ? `${tx.seriesTitle}${tx.chapterNumber != null ? ` · Ch. ${tx.chapterNumber}` : ''}`
                              : DETAIL_LABEL_KEYS[tx.type]
                                ? t(DETAIL_LABEL_KEYS[tx.type]!)
                                : '—'}
                          </div>
                        </td>
                        <td>
                          {!tx.qrImageUrl && tx.status === 'Approved'
                            ? t('ledger.wallet')
                            : t('ledger.accountPlatform')}
                        </td>
                        <td className='text-right font-mono font-bold text-studio-ink tabular-nums'>
                          {formatVnd(tx.amountVnd)}
                        </td>
                        <td className='font-mono text-xs text-studio-ink-subtle'>
                          {tx.createdAt
                            ? new Intl.DateTimeFormat(lang, {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              }).format(new Date(tx.createdAt))
                            : '—'}
                        </td>
                        <td>
                          {tx.status === 'Pending' ? (
                            <StatusText tone='waiting'> {t('status.pending')}</StatusText>
                          ) : tx.status === 'Approved' ? (
                            <StatusText tone='done'> {t('status.approved')}</StatusText>
                          ) : (
                            <StatusText tone={tx.status === 'Rejected' ? 'rework' : 'waiting'}>
                              {' '}
                              {tx.status === 'Rejected'
                                ? t('status.rejected')
                                : t('status.expired')}
                            </StatusText>
                          )}
                        </td>
                        <td className='text-right'>
                          {reviewable ? (
                            <div className='inline-flex items-center gap-1.5 whitespace-nowrap'>
                              <Button
                                size='sm'
                                variant='success'
                                loading={approve.isPending && approve.variables?.id === tx.id}
                                disabled={busy}
                                onClick={() => approve.mutate(tx)}
                                leadingIcon={<Check />}
                              >
                                {t('actions.approve')}
                              </Button>
                              <Button
                                size='sm'
                                variant='danger'
                                disabled={busy}
                                onClick={() => {
                                  setRejectTx(tx);
                                  setRejectionReason(t('reject.defaultReason'));
                                }}
                                leadingIcon={<X />}
                              >
                                {t('actions.reject')}
                              </Button>
                            </div>
                          ) : tx.status === 'Pending' ? (
                            <span className='text-xs text-studio-ink-subtle'>
                              {workspaceId ? t('ledger.automatic') : t('ledger.reviewedByAdmin')}
                            </span>
                          ) : (
                            <span className='text-studio-ink-subtle'>—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </DataTable>
          </div>
          {(page > 1 || (query.data?.totalPages ?? 1) > 1) && (
            <nav
              aria-label={lang === 'vi' ? 'Phân trang giao dịch' : 'Transaction pages'}
              className='flex flex-wrap items-center justify-end gap-3 text-sm'
            >
              <Button
                size='sm'
                disabled={page <= 1 || query.isFetching}
                onClick={() => setPage(page - 1)}
              >
                {lang === 'vi' ? 'Trang trước' : 'Previous'}
              </Button>
              <span>
                {page} / {query.data?.totalPages ?? '…'} · {query.data?.totalCount ?? '…'}{' '}
                {lang === 'vi' ? 'giao dịch' : 'orders'}
              </span>
              <Button
                size='sm'
                disabled={page >= (query.data?.totalPages ?? 1) || query.isFetching}
                onClick={() => setPage(page + 1)}
              >
                {lang === 'vi' ? 'Trang sau' : 'Next'}
              </Button>
            </nav>
          )}
        </CardBody>
      </Card>

      <Modal
        isOpen={previewQrTx !== null}
        onClose={() => setPreviewQrTx(null)}
        closeLabel={t('actions.close')}
        size='sm'
        title={previewQrTx ? t('qrModal.title', { orderCode: previewQrTx.orderCode }) : ''}
      >
        {previewQrTx && (
          <div className='space-y-4 text-center'>
            <img
              src={previewQrTx.qrImageUrl}
              alt={`VietQR ${previewQrTx.orderCode}`}
              width={224}
              height={224}
              className='w-56 h-56 object-contain mx-auto rounded-none border border-studio-line-soft p-2'
            />
            <div className='border-l border-studio-line py-1 pl-3 text-xs space-y-1 text-left'>
              <div className='flex justify-between'>
                <span className='text-studio-ink-subtle'>{t('qrModal.amount')}</span>
                <span className='font-mono font-bold text-studio-ink-muted'>
                  {formatVnd(previewQrTx.amountVnd)}
                </span>
              </div>
              <div className='flex justify-between'>
                <span className='text-studio-ink-subtle'>{t('qrModal.transferContent')}</span>
                <span className='font-mono font-bold text-studio-accent'>
                  {previewQrTx.orderCode}
                </span>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        isOpen={rejectTx !== null}
        onClose={() => setRejectTx(null)}
        closeLabel={t('actions.close')}
        size='sm'
        title={rejectTx ? t('reject.title', { orderCode: rejectTx.orderCode }) : ''}
        description={t('reject.description')}
        footer={
          <>
            <Button variant='secondary' size='sm' onClick={() => setRejectTx(null)}>
              {t('actions.cancel')}
            </Button>
            <Button
              variant='danger'
              size='sm'
              disabled={!rejectionReason.trim()}
              loading={reject.isPending}
              onClick={() => rejectTx && reject.mutate(rejectTx)}
            >
              {t('reject.submit')}
            </Button>
          </>
        }
      >
        <Textarea
          rows={3}
          value={rejectionReason}
          onChange={(e) => setRejectionReason(e.target.value)}
          placeholder={t('reject.placeholder')}
          aria-label={t('reject.placeholder')}
        />
      </Modal>
    </div>
  );
};
