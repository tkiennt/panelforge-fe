import { Panel } from '@/shared/ui/dashboard/Panel';
import { StatusText } from '@/shared/ui/dashboard/StatusText';
import { Tabs } from '@/shared/ui';
import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { resolveLocale } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Download, RefreshCw, Search } from 'lucide-react';
import {
  adminService,
  type PaymentExceptionDto,
  type SepayReconciliationDayDto,
} from '@/services/admin.service';
import { paymentService, type WorkspacePaymentsPagedResult } from '@/services/payment.service';
import { EmptyState, Modal } from '@/shared/ui';
import { DashboardErrorState } from '@/shared/ui/dashboard';
import { SummaryBand, Button } from '@/shared/ui';
import { SalesInflowCard, periodTotals, useYearSummary } from './components/SalesCharts';
import { adminFieldClass, adminTable, useAdminToast } from './components/adminUiStyles';

const DAY = 86_400_000;
const isoDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

const TX_STATUS_META: Record<string, { tone: 'success' | 'warning' | 'danger' | 'neutral' }> = {
  Approved: { tone: 'success' },
  Pending: { tone: 'warning' },
  Expired: { tone: 'danger' },
  Rejected: { tone: 'danger' },
  Cancelled: { tone: 'neutral' },
};

function formatVnd(n: number): string {
  return `${n.toLocaleString(resolveLocale())} ₫`;
}

export function AdminSalesView({ pending = false }: { pending?: boolean }) {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { show: showToast } = useAdminToast();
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
  const [chartYear, setChartYear] = useState(() => new Date().getFullYear());
  const [chartMonth, setChartMonth] = useState<number | null>(null);
  const chartData = useYearSummary(chartYear);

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
      setLedgerError(e?.message ?? t('admin.sales.errors.loadLedger'));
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
      setExError(e?.message ?? t('admin.sales.errors.loadExceptions'));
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
      setReconError(e?.message ?? t('admin.sales.errors.loadReconciliation'));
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
      showToast(t('admin.sales.toast.exported'));
    } catch (e: any) {
      showToast(e?.message ?? t('admin.sales.errors.exportCsv'), 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleResolveException = async (ex: PaymentExceptionDto) => {
    setBusy(true);
    try {
      await adminService.resolvePaymentException(ex.id);
      showToast(t('admin.sales.toast.exceptionResolved', { orderCode: ex.orderCode }));
      await loadExceptions();
    } catch (e: any) {
      showToast(e?.message ?? t('admin.sales.errors.resolveException'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget?.userId) return;
    const amount = Math.floor(Number(refundAmount) || 0);
    if (amount <= 0 || refundReason.trim().length < 5) {
      showToast(t('admin.sales.errors.invalidRefund'), 'error');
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
      showToast(err?.message ?? t('admin.sales.errors.refund'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRunReconciliation = async () => {
    setBusy(true);
    try {
      const day = await adminService.runPaymentReconciliation(reconDate);
      showToast(
        t('admin.sales.toast.reconciled', {
          date: day.date,
          status: t(`admin.sales.reconciliation.status.${day.status}`, day.status),
        }),
      );
      await loadReconciliation();
    } catch (e: any) {
      showToast(e?.message ?? t('admin.sales.errors.runReconciliation'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const totals = periodTotals(chartData.summary, chartMonth);

  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h1 className='sr-only'>{t('admin.sales.title')}</h1>{' '}
        <Tabs
          idPrefix='sales'
          aria-label={t('admin.sales.tabs.ariaLabel')}
          value={activeTab}
          onChange={setTab}
          items={[
            { id: 'ledger', label: t('admin.sales.tabs.ledger') },
            { id: 'exceptions', label: t('admin.sales.tabs.exceptions') },
            { id: 'reconciliation', label: t('admin.sales.tabs.reconciliation') },
          ]}
        />{' '}
        {activeTab === 'ledger' ? (
          <Button
            variant='secondary'
            size='sm'
            onClick={handleExport}
            disabled={exporting}
            leadingIcon={<Download className='size-4' />}
          >
            {t('admin.sales.actions.exportCsv')}
          </Button>
        ) : activeTab === 'reconciliation' ? (
          <Button
            variant='primary'
            size='sm'
            onClick={handleRunReconciliation}
            disabled={busy}
            leadingIcon={<RefreshCw className='size-4' />}
          >
            {t('admin.sales.actions.runReconciliation')}
          </Button>
        ) : null}
      </div>
      <div
        className='space-y-4'
        role='tabpanel'
        id={`sales-panel-${activeTab}`}
        aria-labelledby={`sales-tab-${activeTab}`}
      >
        {activeTab === 'ledger' && (
          <>
            {ledgerError ? (
              <DashboardErrorState description={ledgerError} onRetry={() => loadLedger()} />
            ) : (
              <>
                {!chartData.loading && !chartData.error && (
                  <SummaryBand
                    className='admin-metrics'
                    items={[
                      {
                        visible: Boolean(totals.packagesVnd),
                        label: t('admin.sales.kpi.studioPackages'),
                        value: formatVnd(totals.packagesVnd),
                      },
                      {
                        visible: Boolean(totals.resourcesVnd),
                        label: t('admin.sales.kpi.resources'),
                        value: formatVnd(totals.resourcesVnd),
                      },
                      {
                        visible: Boolean(totals.unlocksVnd),
                        label: t('admin.sales.kpi.chapterRevenue'),
                        value: formatVnd(totals.unlocksVnd),
                      },
                    ].filter((item) => item.visible)}
                  />
                )}

                <SalesInflowCard
                  period={{
                    year: chartYear,
                    month: chartMonth,
                    onYear: setChartYear,
                    onMonth: setChartMonth,
                    data: chartData,
                  }}
                />

                <Panel emphasis='frame' flush>
                  <div className='flex flex-wrap items-center gap-3 px-5 py-3.5 border-b border-studio-line'>
                    <div className='relative flex-1 min-w-[200px] max-w-xs'>
                      <Search
                        className='size-4 text-studio-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none'
                        aria-hidden
                      />
                      <input
                        type='search'
                        value={search}
                        onChange={(e) => {
                          setSearch(e.target.value);
                          setPageIndex(1);
                        }}
                        placeholder={t('admin.sales.filters.searchPlaceholder')}
                        className={cn(adminFieldClass, 'pl-9')}
                      />
                    </div>
                    <select
                      aria-label={t('admin.sales.filters.periodAriaLabel')}
                      value={daysPreset}
                      onChange={(e) => {
                        setDaysPreset(e.target.value);
                        setPageIndex(1);
                      }}
                      className={cn(adminFieldClass, 'w-auto min-w-[120px]')}
                    >
                      <option value='7'>{t('admin.sales.filters.days', { count: 7 })}</option>
                      <option value='30'>{t('admin.sales.filters.days', { count: 30 })}</option>
                      <option value='90'>{t('admin.sales.filters.days', { count: 90 })}</option>
                      <option value='all'>{t('admin.sales.common.all')}</option>
                    </select>
                    <select
                      aria-label={t('admin.sales.filters.typeAriaLabel')}
                      value={txType}
                      onChange={(e) => {
                        setTxType(e.target.value);
                        setPageIndex(1);
                      }}
                      className={cn(adminFieldClass, 'w-auto min-w-[160px]')}
                    >
                      <option value=''>{t('admin.sales.filters.allTypes')}</option>
                      {['Topup', 'StudioPackage', 'StudioResources', 'ChapterUnlock', 'Refund'].map(
                        (type) => (
                          <option key={type} value={type}>
                            {t(`admin.sales.type.${type}`, type)}
                          </option>
                        ),
                      )}
                    </select>
                    <select
                      aria-label={t('admin.sales.filters.statusAriaLabel')}
                      value={txStatus}
                      onChange={(e) => {
                        setTxStatus(e.target.value);
                        setPageIndex(1);
                      }}
                      className={cn(adminFieldClass, 'w-auto min-w-[155px]')}
                    >
                      <option value=''>{t('admin.sales.filters.allStatuses')}</option>
                      {['Approved', 'Pending', 'Rejected', 'Expired'].map((status) => (
                        <option key={status} value={status}>
                          {t(`admin.details.user.txStatus.${status}`, status)}
                        </option>
                      ))}
                    </select>
                  </div>

                  {!ledgerLoading && ledger?.items.length === 0 ? (
                    <div className='p-6'>
                      <EmptyState title={t('admin.sales.common.noData')} />
                    </div>
                  ) : (
                    <div className={adminTable.wrap}>
                      <table className={`${adminTable.table} admin-rows`}>
                        <thead className={adminTable.thead}>
                          <tr>
                            <th className={adminTable.th}>{t('admin.sales.table.orderCode')}</th>
                            <th className={adminTable.th}>{t('admin.sales.table.user')}</th>
                            <th className={adminTable.th}>{t('admin.sales.table.type')}</th>
                            <th className={`${adminTable.th} text-right`}>
                              {t('admin.sales.table.amount')}
                            </th>
                            <th className={adminTable.th}>{t('admin.sales.table.status')}</th>
                            <th className={`${adminTable.th} text-right`}>
                              {t('admin.sales.table.time')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className={adminTable.tbody}>
                          {(ledger?.items ?? []).map((r) => {
                            const statusMeta = TX_STATUS_META[r.status] ?? {
                              tone: 'neutral' as const,
                            };
                            return (
                              <tr key={r.id} className={adminTable.tr}>
                                <td
                                  className={`${adminTable.td} font-mono text-xs font-semibold text-studio-ink whitespace-nowrap`}
                                >
                                  {r.orderCode}
                                </td>
                                <td
                                  data-label={t('admin.sales.table.user')}
                                  className={adminTable.td}
                                >
                                  <div className='font-medium text-studio-ink'>{r.readerName}</div>
                                  <div className='text-xs text-studio-ink-subtle'>
                                    {r.readerEmail}
                                  </div>
                                </td>
                                <td
                                  data-label={t('admin.sales.table.type')}
                                  className={adminTable.td}
                                >
                                  {t(`admin.sales.type.${r.type}`, r.type)}
                                </td>
                                <td
                                  data-label={t('admin.sales.table.amount')}
                                  className={`${adminTable.td} text-right tabular-nums font-semibold text-studio-ink whitespace-nowrap`}
                                >
                                  {formatVnd(r.amountVnd)}
                                </td>
                                <td
                                  data-label={t('admin.sales.table.status')}
                                  className={adminTable.td}
                                >
                                  <StatusText
                                    tone={
                                      statusMeta.tone === 'danger'
                                        ? 'rework'
                                        : statusMeta.tone === 'success'
                                          ? 'done'
                                          : statusMeta.tone === 'warning'
                                            ? 'todo'
                                            : 'waiting'
                                    }
                                  >
                                    {' '}
                                    {t(`admin.details.user.txStatus.${r.status}`, r.status)}
                                  </StatusText>
                                  {r.rejectionReason && (
                                    <p className='mt-1 text-xs text-studio-danger [overflow-wrap:anywhere]'>
                                      {r.rejectionReason}
                                    </p>
                                  )}
                                </td>
                                <td
                                  data-label={t('admin.sales.table.time')}
                                  className={`${adminTable.td} text-right text-xs tabular-nums text-studio-ink-subtle whitespace-nowrap`}
                                >
                                  {new Date(r.confirmedAt ?? r.createdAt).toLocaleString(
                                    resolveLocale(),
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Panel>
              </>
            )}
          </>
        )}

        {activeTab === 'exceptions' && (
          <Panel emphasis='frame' flush>
            <div className='flex items-center gap-3 px-5 py-3.5 border-b border-studio-line'>
              <select
                aria-label={t('admin.sales.exceptions.statusAriaLabel')}
                value={exStatus}
                onChange={(e) => setExStatus(e.target.value)}
                className={cn(adminFieldClass, 'w-auto min-w-[160px]')}
              >
                <option value='Open'>{t('admin.sales.exceptions.status.Open')}</option>
                <option value='Resolved'>{t('admin.sales.exceptions.status.Resolved')}</option>
                <option value='All'>{t('admin.sales.common.all')}</option>
              </select>
            </div>
            {exError ? (
              <div className='p-5'>
                <DashboardErrorState description={exError} onRetry={() => loadExceptions()} />
              </div>
            ) : !exLoading && exceptions.length === 0 ? (
              <div className='p-6'>
                <EmptyState title={t('admin.sales.exceptions.empty')} />
              </div>
            ) : (
              <div className={adminTable.wrap}>
                <table className={`${adminTable.table} admin-rows`}>
                  <thead className={adminTable.thead}>
                    <tr>
                      <th className={adminTable.th}>{t('admin.sales.table.orderCode')}</th>
                      <th className={adminTable.th}>{t('admin.sales.table.user')}</th>
                      <th className={adminTable.th}>{t('admin.sales.table.reason')}</th>
                      <th className={`${adminTable.th} text-right`}>
                        {t('admin.sales.table.amount')}
                      </th>
                      <th className={adminTable.th}>{t('admin.sales.table.details')}</th>
                      <th className={`${adminTable.th} text-right`}>
                        {t('admin.sales.table.actions')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className={adminTable.tbody}>
                    {exceptions.map((r) => (
                      <tr key={r.id} className={adminTable.tr}>
                        <td
                          className={`${adminTable.td} font-mono text-xs font-semibold text-studio-ink whitespace-nowrap`}
                        >
                          {r.orderCode}
                        </td>
                        <td data-label={t('admin.sales.table.user')} className={adminTable.td}>
                          <div className='font-medium text-studio-ink'>{r.userName ?? '—'}</div>
                          <div className='text-xs text-studio-ink-subtle'>{r.userEmail ?? '—'}</div>
                        </td>
                        <td data-label={t('admin.sales.table.reason')} className={adminTable.td}>
                          <StatusText tone={r.status === 'Open' ? 'rework' : 'done'}>
                            {t(`admin.sales.exceptionReasons.${r.reason}`)}
                          </StatusText>
                        </td>
                        <td
                          data-label={t('admin.sales.table.amount')}
                          className={`${adminTable.td} text-right tabular-nums font-semibold text-studio-ink whitespace-nowrap`}
                        >
                          {formatVnd(r.amountVnd)}
                        </td>
                        <td
                          data-label={t('admin.sales.table.details')}
                          className={`${adminTable.td} text-xs text-studio-ink-subtle`}
                        >
                          {r.details ?? '—'}
                        </td>
                        <td className={`${adminTable.td} text-right`}>
                          {r.status === 'Open' ? (
                            <div className='flex flex-wrap items-center justify-end gap-2'>
                              {r.userId && (
                                <Button
                                  size='sm'
                                  variant='secondary'
                                  disabled={busy}
                                  onClick={() => {
                                    setRefundTarget(r);
                                    setRefundAmount(String(r.amountVnd));
                                    setRefundReason(
                                      t('admin.sales.refund.defaultReason', {
                                        orderCode: r.orderCode,
                                      }),
                                    );
                                  }}
                                >
                                  {t('admin.sales.actions.refundToWallet')}
                                </Button>
                              )}
                              <Button
                                size='sm'
                                variant='secondary'
                                disabled={busy}
                                onClick={() => void handleResolveException(r)}
                              >
                                {t('admin.sales.actions.resolved')}
                              </Button>
                            </div>
                          ) : (
                            <span className='text-xs text-studio-ink-subtle'>
                              {r.refundOrderCode ?? t('admin.sales.actions.resolved')}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        )}

        {activeTab === 'reconciliation' && (
          <Panel emphasis='frame' flush>
            <div className='flex items-center gap-3 px-5 py-3.5 border-b border-studio-line'>
              <label className='flex items-center gap-2 whitespace-nowrap text-xs text-studio-ink-subtle'>
                <span>{t('admin.sales.reconciliation.dateLabel')}</span>
                <input
                  type='date'
                  value={reconDate}
                  onChange={(e) => setReconDate(e.target.value)}
                  className={cn(adminFieldClass, 'w-auto tabular-nums')}
                />
              </label>
            </div>
            {reconError ? (
              <div className='p-5'>
                <DashboardErrorState
                  description={reconError}
                  onRetry={() => loadReconciliation()}
                />
              </div>
            ) : !reconLoading && reconDays.length === 0 ? (
              <div className='p-6'>
                <EmptyState title={t('admin.sales.common.noData')} />
              </div>
            ) : (
              <div className={adminTable.wrap}>
                <table className={`${adminTable.table} admin-rows`}>
                  <thead className={adminTable.thead}>
                    <tr>
                      <th className={adminTable.th}>{t('admin.sales.table.date')}</th>
                      <th className={`${adminTable.th} text-right`}>
                        {t('admin.sales.table.system')}
                      </th>
                      <th className={`${adminTable.th} text-right`}>
                        {t('admin.sales.table.sepay')}
                      </th>
                      <th className={`${adminTable.th} text-right`}>
                        {t('admin.sales.table.difference')}
                      </th>
                      <th className={adminTable.th}>{t('admin.sales.table.status')}</th>
                      <th className={adminTable.th}>{t('admin.sales.table.notes')}</th>
                    </tr>
                  </thead>
                  <tbody className={adminTable.tbody}>
                    {reconDays.map((r) => (
                      <tr key={r.id} className={adminTable.tr}>
                        <td
                          className={`${adminTable.td} tabular-nums font-semibold text-studio-ink whitespace-nowrap`}
                        >
                          {new Date(`${r.date}T00:00:00`).toLocaleDateString(resolveLocale(), {
                            weekday: 'short',
                            day: '2-digit',
                            month: '2-digit',
                          })}
                        </td>
                        <td
                          data-label={t('admin.sales.table.system')}
                          className={`${adminTable.td} text-right tabular-nums whitespace-nowrap`}
                        >
                          {formatVnd(r.systemTotalVnd)}
                        </td>
                        <td
                          data-label={t('admin.sales.table.sepay')}
                          className={`${adminTable.td} text-right tabular-nums whitespace-nowrap`}
                        >
                          {formatVnd(r.sepayTotalVnd)}
                        </td>
                        <td
                          data-label={t('admin.sales.table.difference')}
                          className={cn(
                            adminTable.td,
                            'text-right tabular-nums font-semibold whitespace-nowrap',
                            r.differenceVnd === 0
                              ? 'text-studio-ink-subtle'
                              : r.differenceVnd < 0
                                ? 'text-studio-danger'
                                : 'text-studio-danger',
                          )}
                        >
                          {r.differenceVnd > 0 ? '+' : ''}
                          {formatVnd(r.differenceVnd)}
                        </td>
                        <td data-label={t('admin.sales.table.status')} className={adminTable.td}>
                          <StatusText tone={r.status === 'Matched' ? 'done' : 'rework'}>
                            {' '}
                            {t(`admin.sales.reconciliation.status.${r.status}`, r.status)}
                          </StatusText>
                        </td>
                        <td
                          data-label={t('admin.sales.table.notes')}
                          className={`${adminTable.td} text-xs text-studio-ink-subtle`}
                        >
                          {r.errorMessage ??
                            (r.discrepancies.length > 0
                              ? t('admin.sales.reconciliation.discrepancies', {
                                  count: r.discrepancies.length,
                                })
                              : null)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        )}
      </div>
      <Modal
        isOpen={!!refundTarget}
        className='pf-admin'
        title={t('admin.sales.refund.title')}
        size='sm'
        closeLabel={t('admin.sales.actions.close')}
        onClose={() => setRefundTarget(null)}
      >
        <form onSubmit={handleRefundSubmit} className='space-y-4'>
          <div className='text-xs text-studio-ink-subtle'>
            {t('admin.sales.refund.orderLabel')}{' '}
            <span className='font-mono text-studio-ink-muted'>{refundTarget?.orderCode}</span>
          </div>
          <div>
            <label className='block text-xs font-medium text-studio-ink-subtle mb-1'>
              {t('admin.sales.refund.amountLabel')}
            </label>
            <input
              type='number'
              min={1000}
              step={1000}
              required
              value={refundAmount}
              onChange={(e) => setRefundAmount(e.target.value)}
              className={cn(adminFieldClass, 'tabular-nums')}
            />
          </div>
          <div>
            <label className='block text-xs font-medium text-studio-ink-subtle mb-1'>
              {t('admin.sales.refund.reasonLabel')}
            </label>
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
            <Button
              type='button'
              variant='secondary'
              size='sm'
              onClick={() => setRefundTarget(null)}
            >
              {t('admin.sales.actions.cancel')}
            </Button>
            <Button type='submit' variant='primary' size='sm' disabled={busy}>
              {t('admin.sales.actions.confirmRefund')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
