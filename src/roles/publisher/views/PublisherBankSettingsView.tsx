import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { publisherPaths } from '../lib/publisherPaths';
import {
  ArrowLeft,
  AlertTriangle,
  Check,
  QrCode,
  CreditCard,
  Clock,
  CheckCircle2,
  XCircle,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  paymentService,
  type PaymentStatusFilter,
  type PaymentTransactionDto,
  type PaymentTransactionType,
} from '@/services/payment.service';
import { useTranslation } from '@/lib/i18n';
import {
  Alert,
  Badge,
  Button,
  DataTable,
  IconButton,
  Modal,
  PageHeader,
  SearchInput,
  SegTabs,
  Spinner,
  Textarea,
} from '@/shared/ui';
import { getApiErrorMessage } from '@/lib/api-error';

const STATUS_TABS: PaymentStatusFilter[] = ['All', 'Pending', 'Approved', 'Rejected'];
// OPS-06/11: mỗi loại giao dịch một nhãn riêng; Hoàn tiền / gói Studio không còn bị hiện là "Mở khóa chương".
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
const formatVnd = (amount: number) => `${Number(amount || 0).toLocaleString('vi-VN')} ₫`;

interface PublisherBankSettingsViewProps {
  onShowToast?: (title: string, desc: string, variant?: 'success' | 'error') => void;
}

export const PublisherBankSettingsView: React.FC<PublisherBankSettingsViewProps> = ({
  onShowToast,
}) => {
  const { t, lang } = useTranslation('payments');
  // Không có workspaceId: toàn nền tảng (gồm đơn nạp Ví). Tài khoản nhận tiền luôn là của nền tảng (Q13).
  const { workspaceId } = useParams<{ workspaceId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();

  const [error, setError] = useState<string | null>(null);

  // Danh sách giao dịch VietQR của Studio (Đối soát & Duyệt)
  const [txLoading, setTxLoading] = useState(false);
  const [transactions, setTransactions] = useState<PaymentTransactionDto[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [totalUnlockRevenueVnd, setTotalUnlockRevenueVnd] = useState(0);
  const [totalTopupsVnd, setTotalTopupsVnd] = useState(0);
  const [selectedStatus, setSelectedStatus] = useState<PaymentStatusFilter>('All');
  const [seriesIdFilter, setSeriesIdFilter] = useState<string>(
    () => searchParams.get('seriesId') ?? '',
  );
  const [searchInput, setSearchInput] = useState('');
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [previewQrTx, setPreviewQrTx] = useState<PaymentTransactionDto | null>(null);
  const [rejectTx, setRejectTx] = useState<PaymentTransactionDto | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

  const fetchTransactions = useCallback(async () => {
    if (typeof paymentService.getPayments !== 'function') return;
    setTxLoading(true);
    try {
      const res = await paymentService.getPayments(workspaceId ?? null, {
        status: selectedStatus,
        seriesId: seriesIdFilter || undefined,
        search: searchInput.trim() || undefined,
        pageIndex: 1,
        pageSize: 30,
      });
      setTransactions(res?.items ?? []);
      setPendingCount(res?.summary?.pendingCount ?? 0);
      setTotalUnlockRevenueVnd(
        res?.summary?.totalUnlockRevenueVnd ?? res?.summary?.totalRevenueVnd ?? 0,
      );
      setTotalTopupsVnd(res?.summary?.totalTopupsVnd ?? 0);
    } catch {
      // Giữ nguyên danh sách nếu lỗi mạng tạm thời
    } finally {
      setTxLoading(false);
    }
  }, [workspaceId, selectedStatus, seriesIdFilter, searchInput]);

  useEffect(() => {
    void fetchTransactions();
  }, [fetchTransactions]);

  const handleApproveTx = async (tx: PaymentTransactionDto) => {
    if (typeof paymentService.approvePayment !== 'function') return;
    setActionLoadingId(tx.id);
    try {
      const res = await paymentService.approvePayment(tx.id);
      onShowToast?.(
        t('toast.approvedTitle'),
        res?.message || t('toast.approvedDesc', { orderCode: tx.orderCode }),
        'success',
      );
      await fetchTransactions();
    } catch (err) {
      const msg = getApiErrorMessage(err) || t('toast.approveErrorDesc');
      setError(msg);
      onShowToast?.(t('toast.approveErrorTitle'), msg, 'error');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleRejectTx = async () => {
    if (!rejectTx || !rejectionReason.trim() || typeof paymentService.rejectPayment !== 'function')
      return;
    setActionLoadingId(rejectTx.id);
    try {
      const res = await paymentService.rejectPayment(rejectTx.id, rejectionReason.trim());
      onShowToast?.(
        t('toast.rejectedTitle'),
        res?.message || t('toast.rejectedDesc', { orderCode: rejectTx.orderCode }),
        'success',
      );
      setRejectTx(null);
      await fetchTransactions();
    } catch (err) {
      const msg = getApiErrorMessage(err) || t('toast.rejectErrorDesc');
      setError(msg);
      onShowToast?.(t('toast.rejectErrorTitle'), msg, 'error');
    } finally {
      setActionLoadingId(null);
    }
  };

  return (
    <div className='p-6 max-w-4xl mx-auto space-y-6'>
      {/* ─── Header ─── */}
      <PageHeader
        icon={<CreditCard className='w-6 h-6' />}
        eyebrow={
          <Link
            to={workspaceId ? publisherPaths.revenue(workspaceId) : '/admin'}
            className='inline-flex items-center gap-1.5 text-xs text-studio-ink-subtle hover:text-studio-ink font-medium transition-colors normal-case tracking-normal'
          >
            <ArrowLeft className='w-3.5 h-3.5' />
            {t('revenue.back')}
          </Link>
        }
        title={t('insights.transactions')}
      />

      {error && (
        <Alert tone='danger' icon={<AlertTriangle className='w-4 h-4' />}>
          {error}
        </Alert>
      )}

      {/* ─── Danh sách Giao dịch & Đối soát VietQR ─── */}
      {typeof paymentService.getPayments === 'function' && (
        <div className='pt-6 border-t border-studio-line-soft space-y-4'>
          <div className='flex flex-wrap items-center justify-between gap-3'>
            <div className='flex items-center gap-2.5'>
              <div className='p-2 rounded-xl bg-studio-accent/10 text-studio-accent'>
                <CreditCard className='w-5 h-5' />
              </div>
              <div>
                <h2 className='text-base font-bold text-studio-ink flex items-center gap-2'>
                  <span>{t('insights.transactions')}</span>
                  {pendingCount > 0 && (
                    <Badge tone='warning' appearance='solid' size='sm' className='font-bold'>
                      {pendingCount} {t('status.pending')}
                    </Badge>
                  )}
                </h2>
                <p className='text-xs text-studio-ink-subtle'>
                  {workspaceId ? t('bank.scopeWorkspace') : t('bank.scopePlatform')}
                </p>
              </div>
            </div>

            <div className='flex items-center gap-2'>
              {seriesIdFilter && (
                <Button
                  size='sm'
                  variant='warning'
                  onClick={() => {
                    setSeriesIdFilter('');
                    searchParams.delete('seriesId');
                    setSearchParams(searchParams, { replace: true });
                  }}
                  trailingIcon={<X />}
                >
                  {t('publisher.bank.filteredBySeriesClear')}
                </Button>
              )}
              <Button
                size='sm'
                onClick={() => void fetchTransactions()}
                loading={txLoading}
                leadingIcon={<RefreshCw />}
              >
                {t('refresh')}
              </Button>
            </div>
          </div>

          <div className={`grid grid-cols-1 gap-3 ${workspaceId ? '' : 'sm:grid-cols-2'}`}>
            <div className='p-4 rounded-2xl bg-studio-paper-pure border border-studio-line-soft'>
              <p className='text-xs font-semibold text-studio-ink-subtle'>
                {t('kpi.unlockRevenue')}
              </p>
              <p
                data-testid='kpi-unlock-revenue'
                className='text-lg font-bold text-studio-ink mt-1 tabular-nums'
              >
                {`${new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'vi-VN').format(totalUnlockRevenueVnd)} VND`}
              </p>
              <p className='text-xs text-studio-ink-subtle mt-0.5'>{t('kpi.unlockRevenueSub')}</p>
            </div>
            {/* Q13: tiền nạp Ví thuộc nền tảng, chỉ hiện ở trang toàn nền tảng */}
            {!workspaceId && (
              <div className='p-4 rounded-2xl bg-studio-paper-pure border border-studio-line-soft'>
                <p className='text-xs font-semibold text-studio-ink-subtle'>
                  {t('kpi.totalTopups')}
                </p>
                <p
                  data-testid='kpi-total-topups'
                  className='text-lg font-bold text-studio-ink mt-1 tabular-nums'
                >
                  {`${new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'vi-VN').format(totalTopupsVnd)} VND`}
                </p>
                <p className='text-xs text-studio-ink-subtle mt-0.5'>{t('kpi.totalTopupsSub')}</p>
              </div>
            )}
          </div>

          <div className='flex flex-wrap items-center justify-between gap-3 bg-studio-paper-pure p-3 rounded-2xl border border-studio-line-soft'>
            <SegTabs
              aria-label={t('status.all')}
              value={selectedStatus}
              onChange={(id) => setSelectedStatus(id as PaymentStatusFilter)}
              items={STATUS_TABS.map((tab) => ({
                id: tab,
                label: {
                  All: t('status.all'),
                  Pending: t('status.pending'),
                  Approved: t('status.approved'),
                  Rejected: t('status.rejected'),
                }[tab],
              }))}
            />

            <SearchInput
              type='text'
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t('filters.searchPlaceholder')}
              aria-label={t('filters.searchPlaceholder')}
              clearLabel={t('common.clear')}
              className='w-64'
            />
          </div>

          <DataTable
            minWidth={760}
            density='compact'
            wrapperClassName='rounded-2xl border border-studio-line-soft bg-studio-paper-pure'
          >
            <thead>
              <tr>
                <th>{t('table.orderCode')}</th>
                <th>{t('table.reader')}</th>
                <th>{t('table.content')}</th>
                <th className='text-right'>{t('table.amount')}</th>
                <th>{t('table.createdAt')}</th>
                <th>{t('table.status')}</th>
                <th className='text-right'>{t('table.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {txLoading ? (
                <tr>
                  <td colSpan={7} className='py-10 text-center text-studio-ink-subtle'>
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
                  <td colSpan={7} className='py-10 text-center text-studio-ink-subtle'>
                    {t('table.emptyTitle')}
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => {
                  const busy = actionLoadingId === tx.id;
                  const typeName = t(TYPE_LABEL_KEYS[tx.type] ?? 'type.chapterUnlock');
                  return (
                    <tr key={tx.id} className='hover:bg-studio-paper-warm'>
                      <td className='px-4 py-3 font-mono font-bold text-studio-ink'>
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
                      <td className='px-4 py-3'>
                        <div className='font-semibold text-studio-ink'>
                          {tx.readerName || t('table.unknownReader')}
                        </div>
                        <div className='text-xs text-studio-ink-subtle'>
                          {tx.readerEmail || '—'}
                        </div>
                      </td>
                      <td className='px-4 py-3'>
                        <div className='font-medium text-studio-ink'>{typeName}</div>
                        <div className='text-xs text-studio-ink-subtle'>
                          {tx.seriesTitle
                            ? `${tx.seriesTitle}${tx.chapterNumber != null ? ` · Ch. ${tx.chapterNumber}` : ''}`
                            : DETAIL_LABEL_KEYS[tx.type]
                              ? t(DETAIL_LABEL_KEYS[tx.type]!)
                              : '—'}
                        </div>
                      </td>
                      <td className='px-4 py-3 text-right font-mono font-bold text-studio-ink'>
                        {formatVnd(tx.amountVnd)}
                      </td>
                      <td className='px-4 py-3 font-mono text-xs text-studio-ink-subtle'>
                        {tx.createdAt
                          ? new Date(tx.createdAt).toLocaleString(lang === 'en' ? 'en-US' : 'vi-VN')
                          : '—'}
                      </td>
                      <td className='px-4 py-3'>
                        {tx.status === 'Pending' ? (
                          <Badge tone='warning' size='sm' className='gap-1 font-semibold'>
                            <Clock className='w-3 h-3' />
                            {t('status.pending')}
                          </Badge>
                        ) : tx.status === 'Approved' ? (
                          <Badge tone='success' size='sm' className='gap-1 font-semibold'>
                            <CheckCircle2 className='w-3 h-3' />
                            {t('status.approved')}
                          </Badge>
                        ) : (
                          <Badge tone='danger' size='sm' className='gap-1 font-semibold'>
                            <XCircle className='w-3 h-3' />
                            {tx.status === 'Rejected' ? t('status.rejected') : t('status.expired')}
                          </Badge>
                        )}
                      </td>
                      <td className='px-4 py-3 text-right'>
                        {tx.status === 'Pending' && !workspaceId ? (
                          <div className='inline-flex items-center gap-1.5'>
                            <Button
                              size='sm'
                              variant='success'
                              loading={busy}
                              onClick={() => void handleApproveTx(tx)}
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
      )}

      {/* Modal xem mã QR giao dịch */}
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
              className='w-56 h-56 object-contain mx-auto rounded-xl border border-studio-line-soft p-2'
            />
            <div className='text-xs space-y-1 text-left bg-studio-paper-warm p-3 rounded-xl border border-studio-line-soft'>
              <div className='flex justify-between'>
                <span className='text-studio-ink-subtle'>{t('qrModal.amount')}</span>
                <span className='font-mono font-bold text-emerald-700'>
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

      {/* Modal từ chối giao dịch */}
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
              loading={rejectTx !== null && actionLoadingId === rejectTx.id}
              onClick={() => void handleRejectTx()}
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
          className='text-xs'
        />
      </Modal>
    </div>
  );
};

export default PublisherBankSettingsView;
