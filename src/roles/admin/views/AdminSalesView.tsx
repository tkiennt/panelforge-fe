import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { BookOpen, CheckCircle2, Download, Package, RefreshCw, Search, Wallet } from 'lucide-react';
import {
  adminService,
  type PaymentExceptionDto,
  type SepayReconciliationDayDto,
} from '@/services/admin.service';
import { paymentService, type WorkspacePaymentsPagedResult } from '@/services/payment.service';
import { EmptyState, Modal } from '@/shared/ui';
import { StatLineChart } from '@/shared/ui/charts/StatLineChart';
import { DashboardErrorState, SegTabs } from '@/shared/ui/dashboard';
import {
  AdminAnchorStrip,
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminPageHeader,
  AdminToast,
} from './components/AdminUi';
import { adminFieldClass, adminTable, useAdminToast } from './components/adminUiStyles';

const DAY = 86_400_000;
const isoDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

const TX_TYPE_LABELS: Record<string, string> = {
  Topup: 'Nạp Ví',
  StudioPackage: 'Mua gói Studio',
  StudioResources: 'Gói tài nguyên',
  ChapterUnlock: 'Mở khoá chương',
  Refund: 'Hoàn tiền',
};

const TX_STATUS_META: Record<
  string,
  { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' }
> = {
  Approved: { label: 'Đã duyệt', tone: 'success' },
  Pending: { label: 'Chờ thanh toán', tone: 'warning' },
  Expired: { label: 'Hết hạn', tone: 'neutral' },
  Rejected: { label: 'Từ chối', tone: 'danger' },
  Cancelled: { label: 'Đã huỷ', tone: 'neutral' },
};

const RECON_STATUS_LABELS: Record<string, string> = {
  Matched: 'Khớp',
  Mismatch: 'Lệch',
  FetchError: 'Không lấy được SePay',
};

function formatVnd(n: number): string {
  return `${n.toLocaleString('vi-VN')} ₫`;
}

export function AdminSalesView({ pending = false }: { pending?: boolean }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const { toast, show: showToast, clear: clearToast } = useAdminToast();
  // `view`, not `tab`: AdminDashboard reads ?tab= as an old link and redirects it.
  const tabParam = searchParams.get('view');
  const activeTab =
    tabParam === 'exceptions' || tabParam === 'reconciliation'
      ? tabParam
      : pending
        ? 'exceptions'
        : 'ledger';

  const setTab = (next: string) => {
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      if (next === 'ledger') p.delete('view');
      else p.set('view', next);
      return p;
    });
  };

  const [daysPreset, setDaysPreset] = useState('30');
  const [txType, setTxType] = useState('');
  const [txStatus, setTxStatus] = useState('');
  const [search, setSearch] = useState('');
  const [pageIndex, setPageIndex] = useState(1);
  const [ledger, setLedger] = useState<WorkspacePaymentsPagedResult | null>(null);
  const [ledgerLoading, setLedgerLoading] = useState(true);
  const [ledgerError, setLedgerError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const [exStatus, setExStatus] = useState('Open');
  const [exceptions, setExceptions] = useState<PaymentExceptionDto[]>([]);
  const [exLoading, setExLoading] = useState(false);
  const [exError, setExError] = useState<string | null>(null);
  const [refundTarget, setRefundTarget] = useState<PaymentExceptionDto | null>(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [busy, setBusy] = useState(false);

  const [reconDays, setReconDays] = useState<SepayReconciliationDayDto[]>([]);
  const [reconLoading, setReconLoading] = useState(false);
  const [reconError, setReconError] = useState<string | null>(null);
  const [reconDate, setReconDate] = useState(() => isoDate(Date.now() - DAY));

  const rangeParams = () => {
    if (daysPreset === 'all') return { from: undefined, to: undefined };
    const d = Number(daysPreset) || 30;
    const end = isoDate(Date.now());
    const start = isoDate(Date.now() - (d - 1) * DAY);
    return {
      from: `${start}T00:00:00Z`,
      to: new Date(Date.parse(end) + DAY).toISOString(),
    };
  };

  const loadLedger = async () => {
    setLedgerLoading(true);
    setLedgerError(null);
    try {
      const { from, to } = rangeParams();
      const res = await paymentService.getPayments(null, {
        packageType: txType || undefined,
        status: (txStatus as any) || undefined,
        search: search.trim() || undefined,
        from,
        to,
        pageIndex,
        pageSize: 20,
      });
      setLedger(res);
    } catch (e: any) {
      setLedgerError(e?.message ?? 'Không tải được sổ giao dịch.');
    } finally {
      setLedgerLoading(false);
    }
  };

  const loadExceptions = async () => {
    setExLoading(true);
    setExError(null);
    try {
      setExceptions(await adminService.getPaymentExceptions(exStatus));
    } catch (e: any) {
      setExError(e?.message ?? 'Không tải được danh sách ngoại lệ.');
    } finally {
      setExLoading(false);
    }
  };

  const loadReconciliation = async () => {
    setReconLoading(true);
    setReconError(null);
    try {
      setReconDays(await adminService.getPaymentReconciliation());
    } catch (e: any) {
      setReconError(e?.message ?? 'Không tải được dữ liệu đối soát.');
    } finally {
      setReconLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'ledger') void loadLedger();
  }, [activeTab, daysPreset, txType, txStatus, search, pageIndex]);

  useEffect(() => {
    if (activeTab === 'exceptions') void loadExceptions();
  }, [activeTab, exStatus]);

  useEffect(() => {
    if (activeTab === 'reconciliation') void loadReconciliation();
  }, [activeTab]);

  const handleExport = async () => {
    setExporting(true);
    try {
      const { from, to } = rangeParams();
      const blob = await adminService.exportPlatformPaymentsCsv({
        type: txType || undefined,
        status: txStatus || undefined,
        search: search.trim() || undefined,
        from,
        to,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `platform-payments-${isoDate(Date.now())}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Đã xuất CSV giao dịch.');
    } catch (e: any) {
      showToast(e?.message ?? 'Không xuất được CSV.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleResolveException = async (ex: PaymentExceptionDto) => {
    setBusy(true);
    try {
      await adminService.resolvePaymentException(ex.id);
      showToast(`Đã đánh dấu xử lý đơn ${ex.orderCode}.`);
      await loadExceptions();
    } catch (e: any) {
      showToast(e?.message ?? 'Không xử lý được ngoại lệ.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget?.userId) return;
    const amount = Math.floor(Number(refundAmount) || 0);
    if (amount <= 0 || refundReason.trim().length < 5) {
      showToast('Nhập số tiền > 0 và lý do tối thiểu 5 ký tự.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await adminService.refundUserWallet(refundTarget.userId, {
        amountVnd: amount,
        reason: refundReason.trim(),
        referenceOrderCode: refundTarget.orderCode,
        paymentExceptionId: refundTarget.id,
      });
      showToast(res.message);
      setRefundTarget(null);
      await loadExceptions();
    } catch (err: any) {
      showToast(err?.message ?? 'Không hoàn được vào Ví.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRunReconciliation = async () => {
    setBusy(true);
    try {
      const day = await adminService.runPaymentReconciliation(reconDate);
      showToast(`Đã đối soát ngày ${day.date}: ${day.status}.`);
      await loadReconciliation();
    } catch (e: any) {
      showToast(e?.message ?? 'Không chạy được đối soát SePay.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const summary = ledger?.summary;
  const linePoints = (summary?.dailySeries ?? []).map((b) => ({
    periodStart: `${b.day}T00:00:00Z`,
    value: b.topupsVnd + b.packagesVnd,
  }));

  return (
    <div className='space-y-6'>
      <AdminToast toast={toast} onClose={clearToast} />
      <AdminPageHeader
        title='Giao dịch'
        actions={
          activeTab === 'ledger' ? (
            <AdminButton
              variant='secondary'
              size='sm'
              onClick={handleExport}
              disabled={exporting}
              icon={<Download className='size-4' />}
            >
              Xuất CSV
            </AdminButton>
          ) : activeTab === 'reconciliation' ? (
            <AdminButton
              variant='primary'
              size='sm'
              onClick={handleRunReconciliation}
              disabled={busy}
              icon={<RefreshCw className='size-4' />}
            >
              Chạy đối soát
            </AdminButton>
          ) : null
        }
      />

      <SegTabs
        aria-label='Chế độ xem giao dịch'
        sliding
        value={activeTab}
        onChange={setTab}
        items={[
          { id: 'ledger', label: 'Sổ giao dịch' },
          { id: 'exceptions', label: 'Cần xử lý' },
          { id: 'reconciliation', label: 'Đối soát SePay' },
        ]}
      />

      {activeTab === 'ledger' && (
        <>
          {ledgerError ? (
            <DashboardErrorState description={ledgerError} onRetry={() => loadLedger()} />
          ) : (
            <>
              {summary && (
                <AdminAnchorStrip
                  items={[
                    {
                      label: 'Nạp Ví',
                      value: formatVnd(summary.totalTopupsVnd ?? 0),
                      icon: <Wallet className='size-5' />,
                    },
                    {
                      label: 'Bán gói',
                      value: formatVnd(summary.totalPackagesVnd ?? 0),
                      icon: <Package className='size-5' />,
                    },
                    {
                      label: 'Doanh thu chương',
                      value: formatVnd(summary.totalUnlockRevenueVnd ?? 0),
                      icon: <BookOpen className='size-5' />,
                    },
                    {
                      label: 'Giao dịch duyệt',
                      value: summary.paidTransactionsCount.toLocaleString('vi-VN'),
                      icon: <CheckCircle2 className='size-5' />,
                    },
                  ]}
                />
              )}

              {linePoints.length > 0 && (
                <AdminCard title='Tiền vào nền tảng theo ngày' description='VNĐ'>
                  <StatLineChart
                    data={linePoints}
                    granularity='Day'
                    locale='vi'
                    valueLabel='Tiền vào'
                    formatValue={formatVnd}
                    ariaLabel='Tiền vào nền tảng theo ngày'
                    height={200}
                  />
                </AdminCard>
              )}

              <AdminCard bodyClassName='p-0'>
                <div className='flex flex-wrap items-center gap-3 px-5 py-3.5 border-b border-admin-line'>
                  <div className='relative flex-1 min-w-[200px] max-w-xs'>
                    <Search
                      className='size-4 text-admin-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none'
                      aria-hidden
                    />
                    <input
                      type='search'
                      value={search}
                      onChange={(e) => {
                        setSearch(e.target.value);
                        setPageIndex(1);
                      }}
                      placeholder='Mã đơn hoặc email'
                      className={`${adminFieldClass} pl-9`}
                    />
                  </div>
                  <select
                    aria-label='Kỳ'
                    value={daysPreset}
                    onChange={(e) => {
                      setDaysPreset(e.target.value);
                      setPageIndex(1);
                    }}
                    className={`${adminFieldClass} w-auto min-w-[120px]`}
                  >
                    <option value='7'>7 ngày</option>
                    <option value='30'>30 ngày</option>
                    <option value='90'>90 ngày</option>
                    <option value='all'>Tất cả</option>
                  </select>
                  <select
                    aria-label='Loại giao dịch'
                    value={txType}
                    onChange={(e) => {
                      setTxType(e.target.value);
                      setPageIndex(1);
                    }}
                    className={`${adminFieldClass} w-auto min-w-[160px]`}
                  >
                    <option value=''>Tất cả loại</option>
                    <option value='Topup'>Nạp Ví</option>
                    <option value='StudioPackage'>Mua gói Studio</option>
                    <option value='StudioResources'>Gói tài nguyên</option>
                    <option value='ChapterUnlock'>Mở khoá chương</option>
                    <option value='Refund'>Hoàn tiền</option>
                  </select>
                  <select
                    aria-label='Trạng thái'
                    value={txStatus}
                    onChange={(e) => {
                      setTxStatus(e.target.value);
                      setPageIndex(1);
                    }}
                    className={`${adminFieldClass} w-auto min-w-[155px]`}
                  >
                    <option value=''>Tất cả trạng thái</option>
                    <option value='Approved'>Đã duyệt</option>
                    <option value='Pending'>Chờ thanh toán</option>
                    <option value='Rejected'>Từ chối</option>
                    <option value='Expired'>Hết hạn</option>
                  </select>
                </div>

                {!ledgerLoading && ledger?.items.length === 0 ? (
                  <div className='p-6'>
                    <EmptyState title='Chưa có dữ liệu' />
                  </div>
                ) : (
                  <div className={adminTable.wrap}>
                    <table className={adminTable.table}>
                      <thead className={adminTable.thead}>
                        <tr>
                          <th className={adminTable.th}>Mã đơn</th>
                          <th className={adminTable.th}>Người dùng</th>
                          <th className={adminTable.th}>Loại</th>
                          <th className={`${adminTable.th} text-right`}>Số tiền</th>
                          <th className={adminTable.th}>Trạng thái</th>
                          <th className={`${adminTable.th} text-right`}>Thời điểm</th>
                        </tr>
                      </thead>
                      <tbody className={adminTable.tbody}>
                        {(ledger?.items ?? []).map((r) => {
                          const statusMeta = TX_STATUS_META[r.status] ?? {
                            label: r.status,
                            tone: 'neutral' as const,
                          };
                          return (
                            <tr key={r.id} className={adminTable.tr}>
                              <td
                                className={`${adminTable.td} font-mono text-xs font-semibold text-admin-ink-strong whitespace-nowrap`}
                              >
                                {r.orderCode}
                              </td>
                              <td className={adminTable.td}>
                                <div className='font-medium text-admin-ink-strong'>
                                  {r.readerName}
                                </div>
                                <div className='text-xs text-admin-muted'>{r.readerEmail}</div>
                              </td>
                              <td className={adminTable.td}>
                                <AdminBadge tone='neutral'>
                                  {TX_TYPE_LABELS[r.type] ?? r.type}
                                </AdminBadge>
                              </td>
                              <td
                                className={`${adminTable.td} text-right tabular-nums font-semibold text-admin-ink-strong whitespace-nowrap`}
                              >
                                {formatVnd(r.amountVnd)}
                              </td>
                              <td className={adminTable.td}>
                                <AdminBadge tone={statusMeta.tone}>{statusMeta.label}</AdminBadge>
                              </td>
                              <td
                                className={`${adminTable.td} text-right text-xs tabular-nums text-admin-muted whitespace-nowrap`}
                              >
                                {new Date(r.confirmedAt ?? r.createdAt).toLocaleString('vi-VN')}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </AdminCard>
            </>
          )}
        </>
      )}

      {activeTab === 'exceptions' && (
        <AdminCard bodyClassName='p-0'>
          <div className='flex items-center gap-3 px-5 py-3.5 border-b border-admin-line'>
            <select
              aria-label='Trạng thái ngoại lệ'
              value={exStatus}
              onChange={(e) => setExStatus(e.target.value)}
              className={`${adminFieldClass} w-auto min-w-[160px]`}
            >
              <option value='Open'>Chờ xử lý</option>
              <option value='Resolved'>Đã xử lý</option>
              <option value='All'>Tất cả</option>
            </select>
          </div>
          {exError ? (
            <div className='p-5'>
              <DashboardErrorState description={exError} onRetry={() => loadExceptions()} />
            </div>
          ) : !exLoading && exceptions.length === 0 ? (
            <div className='p-6'>
              <EmptyState title='Không có việc chờ' />
            </div>
          ) : (
            <div className={adminTable.wrap}>
              <table className={adminTable.table}>
                <thead className={adminTable.thead}>
                  <tr>
                    <th className={adminTable.th}>Mã đơn</th>
                    <th className={adminTable.th}>Người dùng</th>
                    <th className={adminTable.th}>Lý do</th>
                    <th className={`${adminTable.th} text-right`}>Số tiền</th>
                    <th className={adminTable.th}>Chi tiết</th>
                    <th className={`${adminTable.th} text-right`}>Thao tác</th>
                  </tr>
                </thead>
                <tbody className={adminTable.tbody}>
                  {exceptions.map((r) => (
                    <tr key={r.id} className={adminTable.tr}>
                      <td
                        className={`${adminTable.td} font-mono text-xs font-semibold text-admin-ink-strong whitespace-nowrap`}
                      >
                        {r.orderCode}
                      </td>
                      <td className={adminTable.td}>
                        <div className='font-medium text-admin-ink-strong'>{r.userName ?? '—'}</div>
                        <div className='text-xs text-admin-muted'>{r.userEmail ?? '—'}</div>
                      </td>
                      <td className={adminTable.td}>{r.reason}</td>
                      <td
                        className={`${adminTable.td} text-right tabular-nums font-semibold text-admin-ink-strong whitespace-nowrap`}
                      >
                        {formatVnd(r.amountVnd)}
                      </td>
                      <td className={`${adminTable.td} text-xs text-admin-muted`}>
                        {r.details ?? '—'}
                      </td>
                      <td className={`${adminTable.td} text-right`}>
                        {r.status === 'Open' ? (
                          <div className='flex items-center justify-end gap-2'>
                            {r.userId && (
                              <AdminButton
                                size='sm'
                                variant='primary'
                                disabled={busy}
                                onClick={() => {
                                  setRefundTarget(r);
                                  setRefundAmount(String(r.amountVnd));
                                  setRefundReason(`Hoàn tiền ngoại lệ ${r.orderCode}`);
                                }}
                              >
                                Hoàn vào Ví
                              </AdminButton>
                            )}
                            <AdminButton
                              size='sm'
                              variant='secondary'
                              disabled={busy}
                              onClick={() => void handleResolveException(r)}
                            >
                              Đã xử lý
                            </AdminButton>
                          </div>
                        ) : (
                          <span className='text-xs text-admin-muted'>
                            {r.refundOrderCode ?? 'Đã xử lý'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AdminCard>
      )}

      {activeTab === 'reconciliation' && (
        <AdminCard bodyClassName='p-0'>
          <div className='flex items-center gap-3 px-5 py-3.5 border-b border-admin-line'>
            <label className='flex items-center gap-2 whitespace-nowrap text-xs text-admin-muted'>
              <span>Ngày đối soát</span>
              <input
                type='date'
                value={reconDate}
                onChange={(e) => setReconDate(e.target.value)}
                className={`${adminFieldClass} w-auto tabular-nums`}
              />
            </label>
          </div>
          {reconError ? (
            <div className='p-5'>
              <DashboardErrorState description={reconError} onRetry={() => loadReconciliation()} />
            </div>
          ) : !reconLoading && reconDays.length === 0 ? (
            <div className='p-6'>
              <EmptyState title='Chưa có dữ liệu' />
            </div>
          ) : (
            <div className={adminTable.wrap}>
              <table className={adminTable.table}>
                <thead className={adminTable.thead}>
                  <tr>
                    <th className={adminTable.th}>Ngày</th>
                    <th className={`${adminTable.th} text-right`}>Hệ thống</th>
                    <th className={`${adminTable.th} text-right`}>SePay</th>
                    <th className={`${adminTable.th} text-right`}>Chênh lệch</th>
                    <th className={adminTable.th}>Trạng thái</th>
                    <th className={adminTable.th}>Ghi chú</th>
                  </tr>
                </thead>
                <tbody className={adminTable.tbody}>
                  {reconDays.map((r) => (
                    <tr
                      key={r.id}
                      className={cn(
                        adminTable.tr,
                        'border-l-4',
                        r.status === 'Matched'
                          ? 'border-l-transparent'
                          : r.status === 'Mismatch'
                            ? 'border-l-amber-400'
                            : 'border-l-rose-400',
                      )}
                    >
                      <td
                        className={`${adminTable.td} tabular-nums font-semibold text-admin-ink-strong whitespace-nowrap`}
                      >
                        {new Date(`${r.date}T00:00:00`).toLocaleDateString('vi-VN', {
                          weekday: 'short',
                          day: '2-digit',
                          month: '2-digit',
                        })}
                      </td>
                      <td className={`${adminTable.td} text-right tabular-nums whitespace-nowrap`}>
                        {formatVnd(r.systemTotalVnd)}
                      </td>
                      <td className={`${adminTable.td} text-right tabular-nums whitespace-nowrap`}>
                        {formatVnd(r.sepayTotalVnd)}
                      </td>
                      <td
                        className={cn(
                          adminTable.td,
                          'text-right tabular-nums font-semibold whitespace-nowrap',
                          r.differenceVnd === 0
                            ? 'text-admin-muted'
                            : r.differenceVnd < 0
                              ? 'text-rose-700'
                              : 'text-amber-700',
                        )}
                      >
                        {r.differenceVnd > 0 ? '+' : ''}
                        {formatVnd(r.differenceVnd)}
                      </td>
                      <td className={adminTable.td}>
                        <AdminBadge
                          tone={
                            r.status === 'Matched'
                              ? 'success'
                              : r.status === 'Mismatch'
                                ? 'warning'
                                : 'danger'
                          }
                          title={r.status}
                        >
                          {RECON_STATUS_LABELS[r.status] ?? r.status}
                        </AdminBadge>
                      </td>
                      <td className={`${adminTable.td} text-xs text-admin-muted`}>
                        {r.errorMessage ??
                          (r.discrepancies.length > 0
                            ? `${r.discrepancies.length} giao dịch lệch`
                            : null)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AdminCard>
      )}

      <Modal
        isOpen={!!refundTarget}
        title='Hoàn tiền vào Ví'
        size='sm'
        closeLabel='Đóng'
        onClose={() => setRefundTarget(null)}
      >
        <form onSubmit={handleRefundSubmit} className='space-y-4'>
          <div className='text-xs text-admin-muted'>
            Đơn: <span className='font-mono text-admin-ink'>{refundTarget?.orderCode}</span>
          </div>
          <div>
            <label className='block text-xs font-medium text-admin-muted mb-1'>Số tiền (VNĐ)</label>
            <input
              type='number'
              min={1000}
              step={1000}
              required
              value={refundAmount}
              onChange={(e) => setRefundAmount(e.target.value)}
              className={`${adminFieldClass} tabular-nums`}
            />
          </div>
          <div>
            <label className='block text-xs font-medium text-admin-muted mb-1'>Lý do</label>
            <input
              type='text'
              required
              minLength={5}
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              className={adminFieldClass}
            />
          </div>
          <div className='flex justify-end gap-2'>
            <AdminButton
              type='button'
              variant='secondary'
              size='sm'
              onClick={() => setRefundTarget(null)}
            >
              Huỷ
            </AdminButton>
            <AdminButton type='submit' variant='primary' size='sm' disabled={busy}>
              Xác nhận hoàn Ví
            </AdminButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
