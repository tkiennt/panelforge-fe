import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BookOpen, CheckCircle2, Download, Package, RefreshCw, Wallet } from 'lucide-react';
import {
  adminService,
  type PaymentExceptionDto,
  type SepayReconciliationDayDto,
} from '@/services/admin.service';
import { paymentService, type WorkspacePaymentsPagedResult } from '@/services/payment.service';
import {
  Badge,
  Button,
  DataTable,
  EmptyState,
  Modal,
  Select,
} from '@/shared/ui';
import { StatLineChart } from '@/shared/ui/charts/StatLineChart';
import { DashboardErrorState, SegTabs } from '@/shared/ui/dashboard';
import {
  AdminButton,
  AdminCard,
  AdminPageHeader,
  AdminStat,
  AdminToast,
} from './components/AdminUi';
import { useAdminToast } from './components/adminUiStyles';

const DAY = 86_400_000;
const isoDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function formatVnd(n: number): string {
  return `${n.toLocaleString('vi-VN')} ₫`;
}

export function AdminSalesView({ pending = false }: { pending?: boolean }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const { toast, show: showToast, clear: clearToast } = useAdminToast();
  const tabParam = searchParams.get('tab');
  const activeTab =
    tabParam === 'exceptions' || tabParam === 'reconciliation'
      ? tabParam
      : pending
        ? 'exceptions'
        : 'ledger';

  const setTab = (next: string) => {
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      if (next === 'ledger') p.delete('tab');
      else p.set('tab', next);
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
                <div className='grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'>
                  <AdminStat
                    label='Nạp Ví'
                    value={formatVnd(summary.totalTopupsVnd ?? 0)}
                    tone='accent'
                    icon={<Wallet className='size-5' />}
                  />
                  <AdminStat
                    label='Bán gói'
                    value={formatVnd(summary.totalPackagesVnd ?? 0)}
                    tone='accent'
                    icon={<Package className='size-5' />}
                  />
                  <AdminStat
                    label='Doanh thu chương'
                    value={formatVnd(summary.totalUnlockRevenueVnd ?? 0)}
                    icon={<BookOpen className='size-5' />}
                  />
                  <AdminStat
                    label='Giao dịch duyệt'
                    value={summary.paidTransactionsCount}
                    icon={<CheckCircle2 className='size-5' />}
                  />
                </div>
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

              <div className='flex flex-wrap items-center gap-3'>
                <div className='w-44'>
                  <Select
                    aria-label='Kỳ'
                    value={daysPreset}
                    onChange={(e) => {
                      setDaysPreset(e.target.value);
                      setPageIndex(1);
                    }}
                  >
                    <option value='7'>7 ngày</option>
                    <option value='30'>30 ngày</option>
                    <option value='90'>90 ngày</option>
                    <option value='all'>Tất cả</option>
                  </Select>
                </div>
                <div className='w-44'>
                  <Select
                    aria-label='Loại giao dịch'
                    value={txType}
                    onChange={(e) => {
                      setTxType(e.target.value);
                      setPageIndex(1);
                    }}
                  >
                    <option value=''>Tất cả loại</option>
                    <option value='Topup'>Nạp Ví</option>
                    <option value='StudioPackage'>Gói mở Studio</option>
                    <option value='StudioResources'>Gói mua thêm</option>
                    <option value='ChapterUnlock'>Mở khoá chương</option>
                    <option value='Refund'>Hoàn tiền</option>
                  </Select>
                </div>
                <div className='w-40'>
                  <Select
                    aria-label='Trạng thái'
                    value={txStatus}
                    onChange={(e) => {
                      setTxStatus(e.target.value);
                      setPageIndex(1);
                    }}
                  >
                    <option value=''>Tất cả trạng thái</option>
                    <option value='Approved'>Approved</option>
                    <option value='Pending'>Pending</option>
                    <option value='Rejected'>Rejected</option>
                    <option value='Expired'>Expired</option>
                  </Select>
                </div>
                <input
                  type='search'
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPageIndex(1);
                  }}
                  placeholder='Mã đơn hoặc email'
                  className='h-9 w-56 rounded-md border border-admin-line bg-admin-surface px-3 text-sm text-admin-ink'
                />
              </div>

              {!ledgerLoading && ledger?.items.length === 0 ? (
                <EmptyState title='Chưa có dữ liệu' />
              ) : (
                <DataTable>
                  <thead>
                    <tr>
                      <th>Mã đơn</th>
                      <th>Người dùng</th>
                      <th>Loại</th>
                      <th>Số tiền</th>
                      <th>Trạng thái</th>
                      <th>Thời điểm</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(ledger?.items ?? []).map((r) => (
                      <tr key={r.id}>
                        <td className='font-mono text-xs'>{r.orderCode}</td>
                        <td>
                          <div className='text-xs'>
                            <div className='text-admin-ink'>{r.readerName}</div>
                            <div className='text-admin-muted'>{r.readerEmail}</div>
                          </div>
                        </td>
                        <td>{r.type}</td>
                        <td className='tabular-nums font-medium'>{formatVnd(r.amountVnd)}</td>
                        <td>
                          <Badge
                            tone={
                              r.status === 'Approved'
                                ? 'success'
                                : r.status === 'Pending'
                                  ? 'warning'
                                  : 'neutral'
                            }
                          >
                            {r.status}
                          </Badge>
                        </td>
                        <td className='text-xs tabular-nums text-admin-muted'>
                          {new Date(r.confirmedAt ?? r.createdAt).toLocaleString('vi-VN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </DataTable>
              )}
            </>
          )}
        </>
      )}

      {activeTab === 'exceptions' && (
        <>
          <div className='w-44'>
            <Select
              aria-label='Trạng thái ngoại lệ'
              value={exStatus}
              onChange={(e) => setExStatus(e.target.value)}
            >
              <option value='Open'>Chờ xử lý</option>
              <option value='Resolved'>Đã xử lý</option>
              <option value='All'>Tất cả</option>
            </Select>
          </div>
          {exError ? (
            <DashboardErrorState description={exError} onRetry={() => loadExceptions()} />
          ) : !exLoading && exceptions.length === 0 ? (
            <EmptyState title='Không có việc chờ' />
          ) : (
            <DataTable>
              <thead>
                <tr>
                  <th>Mã đơn</th>
                  <th>Người dùng</th>
                  <th>Lý do</th>
                  <th>Số tiền</th>
                  <th>Chi tiết</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {exceptions.map((r) => (
                  <tr key={r.id}>
                    <td className='font-mono text-xs'>{r.orderCode}</td>
                    <td>
                      <div className='text-xs'>
                        <div className='text-admin-ink'>{r.userName ?? '-'}</div>
                        <div className='text-admin-muted'>{r.userEmail ?? '-'}</div>
                      </div>
                    </td>
                    <td>{r.reason}</td>
                    <td className='tabular-nums font-medium'>{formatVnd(r.amountVnd)}</td>
                    <td className='text-xs text-admin-muted'>{r.details ?? '-'}</td>
                    <td className='text-right'>
                      {r.status === 'Open' ? (
                        <div className='flex items-center justify-end gap-2'>
                          {r.userId && (
                            <Button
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
                            </Button>
                          )}
                          <Button
                            size='sm'
                            variant='secondary'
                            disabled={busy}
                            onClick={() => void handleResolveException(r)}
                          >
                            Đã xử lý
                          </Button>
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
            </DataTable>
          )}
        </>
      )}

      {activeTab === 'reconciliation' && (
        <>
          <div className='flex items-center gap-3'>
            <label className='flex items-center gap-2 text-xs text-admin-muted'>
              <span>Ngày đối soát</span>
              <input
                type='date'
                value={reconDate}
                onChange={(e) => setReconDate(e.target.value)}
                className='h-9 rounded-md border border-admin-line bg-admin-surface px-2.5 text-sm text-admin-ink tabular-nums'
              />
            </label>
          </div>
          {reconError ? (
            <DashboardErrorState description={reconError} onRetry={() => loadReconciliation()} />
          ) : !reconLoading && reconDays.length === 0 ? (
            <EmptyState title='Chưa có dữ liệu' />
          ) : (
            <DataTable>
              <thead>
                <tr>
                  <th>Ngày</th>
                  <th>Hệ thống</th>
                  <th>SePay</th>
                  <th>Chênh lệch</th>
                  <th>Trạng thái</th>
                  <th>Ghi chú</th>
                </tr>
              </thead>
              <tbody>
                {reconDays.map((r) => (
                  <tr key={r.id}>
                    <td className='tabular-nums font-medium'>{r.date}</td>
                    <td className='tabular-nums'>{formatVnd(r.systemTotalVnd)}</td>
                    <td className='tabular-nums'>{formatVnd(r.sepayTotalVnd)}</td>
                    <td className='tabular-nums font-medium'>{formatVnd(r.differenceVnd)}</td>
                    <td>
                      <Badge
                        tone={
                          r.status === 'Matched'
                            ? 'success'
                            : r.status === 'Mismatch'
                              ? 'warning'
                              : 'danger'
                        }
                      >
                        {r.status}
                      </Badge>
                    </td>
                    <td className='text-xs text-admin-muted'>
                      {r.errorMessage ??
                        (r.discrepancies.length > 0
                          ? `${r.discrepancies.length} giao dịch lệch`
                          : 'Khớp')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
        </>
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
            <label className='block text-xs font-medium text-admin-muted mb-1'>
              Số tiền (VNĐ)
            </label>
            <input
              type='number'
              min={1000}
              step={1000}
              required
              value={refundAmount}
              onChange={(e) => setRefundAmount(e.target.value)}
              className='w-full h-9 rounded-md border border-admin-line bg-admin-surface px-3 text-sm tabular-nums'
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
              className='w-full h-9 rounded-md border border-admin-line bg-admin-surface px-3 text-sm'
            />
          </div>
          <div className='flex justify-end gap-2'>
            <Button type='button' variant='secondary' size='sm' onClick={() => setRefundTarget(null)}>
              Huỷ
            </Button>
            <Button type='submit' variant='primary' size='sm' disabled={busy}>
              Xác nhận hoàn Ví
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
