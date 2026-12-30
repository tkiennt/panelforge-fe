import { StatusText } from '@/shared/ui/dashboard/StatusText';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Download } from 'lucide-react';
import {
  adminService,
  type AiUsageReportItemDto,
  type AiUsageRecordDto,
  type AiUsageRecordsFilterParams,
  downloadBlob,
} from '@/services/admin.service';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import { CardBody, CardHeader } from '@/shared/ui';
import { StatBarChart, type StatBarDatum } from '@/shared/ui/charts/StatBarChart';
import { hasAnyValue } from '@/shared/ui/charts/chartData';
import {
  SummaryBand,
  Button,
  Card,
  Field,
  Pagination,
  TableStateRow,
  type SurfaceTone,
} from '@/shared/ui';
import { adminFieldClass, adminTable } from '../../components/adminUiStyles';
import type { ShowToast } from './AiProvidersPanel';

const STATUS_OPTIONS: { value: string; labelKey: string; tone: SurfaceTone }[] = [
  { value: '', labelKey: 'admin.aiConfig.status.all', tone: 'neutral' },
  { value: 'Succeeded', labelKey: 'admin.aiConfig.status.succeeded', tone: 'success' },
  { value: 'Failed', labelKey: 'admin.aiConfig.status.failed', tone: 'danger' },
  { value: 'QuotaExceeded', labelKey: 'admin.aiConfig.status.quotaExceeded', tone: 'warning' },
  {
    value: 'ProviderUnavailable',
    labelKey: 'admin.aiConfig.status.providerUnavailable',
    tone: 'danger',
  },
  { value: 'Disabled', labelKey: 'admin.aiConfig.status.disabled', tone: 'neutral' },
];

export const AiUsageReportsPanel: React.FC<{ showToast: ShowToast }> = ({ showToast }) => {
  const { t, lang } = useTranslation();
  const locale = lang === 'en' ? 'en-US' : 'vi-VN';
  const fmt = (n?: number | null) => (n ?? 0).toLocaleString(locale);
  const [reports, setReports] = useState<AiUsageReportItemDto[]>([]);
  const [records, setRecords] = useState<AiUsageRecordDto[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [recordsError, setRecordsError] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);

  const [filterFeature, setFilterFeature] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [dateError, setDateError] = useState<string | null>(null);

  const buildFilterParams = useCallback((): AiUsageRecordsFilterParams | null => {
    setDateError(null);
    let fromIso: string | undefined;
    let toIso: string | undefined;
    if (filterFrom) fromIso = new Date(`${filterFrom}T00:00:00Z`).toISOString();
    if (filterTo) toIso = new Date(`${filterTo}T23:59:59Z`).toISOString();
    if (fromIso && toIso && fromIso > toIso) {
      setDateError(t('admin.aiConfig.reports.dateRangeError'));
      return null;
    }
    const params: AiUsageRecordsFilterParams = { page, pageSize };
    if (filterFeature.trim()) params.feature = filterFeature.trim();
    if (filterStatus) params.status = filterStatus;
    if (fromIso) params.from = fromIso;
    if (toIso) params.to = toIso;
    return params;
  }, [page, pageSize, filterFeature, filterStatus, filterFrom, filterTo, t]);

  const fetchReports = useCallback(async () => {
    try {
      let fromIso: string | undefined;
      let toIso: string | undefined;
      if (filterFrom) fromIso = new Date(`${filterFrom}T00:00:00Z`).toISOString();
      if (filterTo) toIso = new Date(`${filterTo}T23:59:59Z`).toISOString();
      const data = await adminService.getAiUsage({ from: fromIso, to: toIso });
      setReports(data || []);
    } catch (err: any) {
      console.warn('Cannot fetch AI usage report:', err);
    }
  }, [filterFrom, filterTo]);

  const fetchRecords = useCallback(async () => {
    const params = buildFilterParams();
    if (!params) return;
    setLoadingRecords(true);
    setRecordsError(false);
    try {
      const res = await adminService.getAiUsageRecords(params);
      setRecords(res.items || []);
      setTotalRecords(res.totalCount || 0);
    } catch {
      setRecordsError(true);
    } finally {
      setLoadingRecords(false);
    }
  }, [buildFilterParams]);

  useEffect(() => {
    fetchReports();
    fetchRecords();
  }, [fetchReports, fetchRecords]);

  const handleApplyFilter = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    fetchReports();
    fetchRecords();
  };

  const handleResetFilter = () => {
    setFilterFeature('');
    setFilterStatus('');
    setFilterFrom('');
    setFilterTo('');
    setDateError(null);
    setPage(1);
  };

  const isFiltered = !!(filterFeature.trim() || filterStatus || filterFrom || filterTo);

  const handleExportCsv = async () => {
    const params = buildFilterParams();
    if (!params || exportingCsv) return;
    setExportingCsv(true);
    try {
      const result = await adminService.exportAiUsage(params);
      downloadBlob(result.blob, result.fileName);
      showToast(
        result.isTruncated
          ? t('admin.aiConfig.reports.exportTruncated', { count: fmt(result.rowCount) })
          : t('admin.aiConfig.reports.exportSuccess', { count: fmt(result.rowCount) }),
        result.isTruncated ? 'warning' : 'success',
      );
    } catch (err: any) {
      showToast(err.message || t('admin.aiConfig.reports.exportFailed'), 'error');
    } finally {
      setExportingCsv(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
  const sum = (k: keyof AiUsageReportItemDto) =>
    reports.reduce((acc, r) => acc + (Number(r[k]) || 0), 0);
  const hasPrice = reports.some((r) => r.totalCostUsd != null);
  const COLS = 6;

  const TOP_STUDIOS = 10;
  const quotaChartData: StatBarDatum[] = useMemo(() => {
    return reports
      .map((r) => ({
        key: r.workspaceId,
        label: r.workspaceName || r.workspaceId,
        value: Math.round(r.usagePercent ?? 0),
      }))
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
      .slice(0, TOP_STUDIOS);
  }, [reports]);

  const callsChartData: StatBarDatum[] = useMemo(
    () =>
      reports
        .map((r) => ({
          key: r.workspaceId,
          label: r.workspaceName || r.workspaceId,
          value: r.callCount,
        }))
        .filter((d) => d.value > 0)
        .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
        .slice(0, TOP_STUDIOS),
    [reports],
  );

  return (
    <>
      <SummaryBand
        className='admin-metrics'
        items={[
          {
            visible: Boolean(sum('callCount')),
            label: t('admin.aiConfig.reports.statCalls'),
            value: fmt(sum('callCount')),
            hint: t('admin.aiConfig.reports.statCallsHint', { count: fmt(sum('succeededCount')) }),
          },
          {
            visible: Boolean(sum('totalTokens')),
            label: t('admin.aiConfig.reports.statTokens'),
            value: fmt(sum('totalTokens')),
          },
          {
            visible: Boolean(sum('callCount')),
            label: t('admin.aiConfig.reports.statCost'),
            value: hasPrice
              ? `$${sum('totalCostUsd').toFixed(4)}`
              : t('admin.aiConfig.reports.costUnpriced'),
            hint: hasPrice ? t('admin.aiConfig.reports.statCostHint') : undefined,
          },
          {
            visible: Boolean(sum('blockedCount') || sum('failedCount')),
            label: t('admin.aiConfig.reports.statBlockedFailed'),
            value: (
              <StatusText
                className='[font-size:inherit] font-semibold text-studio-ink'
                tone={sum('failedCount') ? 'rework' : 'todo'}
              >{`${fmt(sum('blockedCount'))} / ${fmt(sum('failedCount'))}`}</StatusText>
            ),
          },
        ].filter((item) => item.visible)}
      />

      <div className='grid gap-4 xl:grid-cols-2 xl:[&>*:only-child]:col-span-2 empty:hidden'>
        {hasAnyValue(callsChartData) && (
          <Card className='admin-frame'>
            <CardHeader title={t('admin.aiConfig.reports.callsChartTitle')} />
            <CardBody>
              <StatBarChart
                data={callsChartData}
                variant='ranked'
                valueLabel={t('admin.aiConfig.reports.statCalls')}
                formatValue={(n) => fmt(n)}
                ariaLabel={t('admin.aiConfig.reports.callsChartTitle')}
              />
            </CardBody>
          </Card>
        )}

        {hasAnyValue(quotaChartData) && (
          <Card className='admin-frame'>
            <CardHeader
              title={t('admin.aiConfig.reports.quotaChartTitle')}
              subtitle={t('admin.aiConfig.reports.quotaChartSubtitle')}
            />
            <CardBody>
              <StatBarChart
                data={quotaChartData}
                variant='ranked'
                valueLabel={t('admin.aiConfig.reports.quotaChartValueLabel')}
                formatValue={(n) => `${n}%`}
                ariaLabel={t('admin.aiConfig.reports.quotaChartAriaLabel')}
              />
            </CardBody>
          </Card>
        )}
      </div>
      <Card className='admin-frame admin-frame-flush' bodyClassName='p-0'>
        <form
          onSubmit={handleApplyFilter}
          className='px-5 py-3.5 border-b border-studio-line flex flex-wrap items-end gap-3'
          aria-label={t('admin.aiConfig.reports.filterAriaLabel')}
        >
          <div className='grid flex-1 min-w-0 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3'>
            <Field
              labelSize='sm'
              label={t('admin.aiConfig.reports.featureLabel')}
              htmlFor='ai-f-feature'
            >
              <input
                id='ai-f-feature'
                type='text'
                placeholder={t('admin.aiConfig.reports.featurePlaceholder')}
                value={filterFeature}
                onChange={(e) => setFilterFeature(e.target.value)}
                className={adminFieldClass}
              />
            </Field>
            <Field
              labelSize='sm'
              label={t('admin.aiConfig.reports.statusLabel')}
              htmlFor='ai-f-status'
            >
              <select
                id='ai-f-status'
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className={adminFieldClass}
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {t(opt.labelKey)}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              labelSize='sm'
              label={t('admin.aiConfig.reports.fromDateLabel')}
              htmlFor='ai-f-from'
            >
              <input
                id='ai-f-from'
                type='date'
                value={filterFrom}
                onChange={(e) => setFilterFrom(e.target.value)}
                className={adminFieldClass}
              />
            </Field>
            <Field
              labelSize='sm'
              label={t('admin.aiConfig.reports.toDateLabel')}
              htmlFor='ai-f-to'
              error={dateError}
            >
              <input
                id='ai-f-to'
                type='date'
                value={filterTo}
                onChange={(e) => setFilterTo(e.target.value)}
                aria-invalid={!!dateError}
                className={cn(adminFieldClass, dateError && 'border-studio-danger/40')}
              />
            </Field>
          </div>
          <div className='flex flex-wrap justify-end gap-2 ml-auto'>
            <Button variant='secondary' onClick={handleResetFilter} disabled={!isFiltered}>
              {t('admin.aiConfig.reports.resetFilter')}
            </Button>
            <Button
              onClick={handleExportCsv}
              loading={exportingCsv}
              disabled={loadingRecords}
              leadingIcon={<Download className='w-4 h-4' />}
            >
              {t('admin.aiConfig.reports.exportCsv')}
            </Button>
            <Button type='submit' variant='primary'>
              {t('admin.aiConfig.reports.applyFilter')}
            </Button>
          </div>
        </form>
        <div className={adminTable.wrap}>
          <table className={`${adminTable.table} admin-rows`}>
            <thead className={adminTable.thead}>
              <tr>
                <th className={adminTable.th}>{t('admin.aiConfig.reports.colTime')}</th>
                <th className={adminTable.th}>{t('admin.aiConfig.reports.colFeature')}</th>
                <th className={adminTable.th}>{t('admin.aiConfig.reports.colProviderModel')}</th>
                <th className={`${adminTable.th} text-right`}>
                  {t('admin.aiConfig.reports.colTokens')}
                </th>
                <th className={`${adminTable.th} text-right`}>
                  {t('admin.aiConfig.reports.colCost')}
                </th>
                <th className={adminTable.th}>{t('admin.aiConfig.reports.colStatus')}</th>
              </tr>
            </thead>
            <tbody className={adminTable.tbody}>
              {loadingRecords ? (
                <TableStateRow
                  emptyTestId='admin-table-empty'
                  colSpan={COLS}
                  kind='loading'
                  message={t('admin.aiConfig.reports.loading')}
                />
              ) : recordsError ? (
                <TableStateRow
                  emptyTestId='admin-table-empty'
                  colSpan={COLS}
                  kind='error'
                  message={t('admin.aiConfig.reports.loadError')}
                  action={
                    <Button size='sm' onClick={fetchRecords}>
                      {t('admin.aiConfig.reports.retry')}
                    </Button>
                  }
                />
              ) : records.length === 0 ? (
                isFiltered ? (
                  <TableStateRow
                    emptyTestId='admin-table-empty'
                    colSpan={COLS}
                    kind='no-results'
                    message={t('admin.aiConfig.reports.noResults')}
                  />
                ) : (
                  <TableStateRow
                    emptyTestId='admin-table-empty'
                    colSpan={COLS}
                    kind='empty'
                    message={t('admin.aiConfig.reports.empty')}
                  />
                )
              ) : (
                records.map((rec) => {
                  const st = STATUS_OPTIONS.find((s) => s.value === rec.status);
                  return (
                    <tr key={rec.id} className={adminTable.tr}>
                      <td className={`${adminTable.td} whitespace-nowrap tabular-nums`}>
                        <div className='font-medium text-studio-ink'>
                          {new Date(rec.occurredAtUtc).toLocaleTimeString(locale)}
                        </div>
                        <div className='text-xs text-studio-ink-subtle'>
                          {new Date(rec.occurredAtUtc).toLocaleDateString(locale)}
                        </div>
                      </td>
                      <td
                        data-label={t('admin.aiConfig.reports.colFeature')}
                        className={adminTable.td}
                      >
                        <div className='font-medium'>{rec.feature}</div>
                        {rec.workspaceId && (
                          <div
                            className='text-xs text-studio-ink-subtle font-mono'
                            title={rec.workspaceId}
                          >
                            Studio {rec.workspaceId.substring(0, 8)}…
                          </div>
                        )}
                      </td>
                      <td
                        data-label={t('admin.aiConfig.reports.colProviderModel')}
                        className={adminTable.td}
                      >
                        <div className='font-medium'>{rec.provider}</div>
                        <div className='text-xs text-studio-ink-subtle font-mono'>
                          {rec.model || '—'}
                        </div>
                      </td>
                      <td
                        data-label={t('admin.aiConfig.reports.colTokens')}
                        className={`${adminTable.td} text-right tabular-nums whitespace-nowrap`}
                      >
                        <div className='font-medium'>{fmt(rec.totalTokens)}</div>
                        <div className='text-xs text-studio-ink-subtle'>
                          {t('admin.aiConfig.reports.tokensBreakdown', {
                            prompt: fmt(rec.promptTokens),
                            completion: fmt(rec.completionTokens),
                          })}
                        </div>
                      </td>
                      <td
                        data-label={t('admin.aiConfig.reports.colCost')}
                        className={`${adminTable.td} text-right tabular-nums whitespace-nowrap`}
                      >
                        {rec.costUsd == null ? '—' : `$${rec.costUsd.toFixed(5)}`}
                        {rec.durationMs ? (
                          <div className='text-xs text-studio-ink-subtle'>
                            {fmt(rec.durationMs)} ms
                          </div>
                        ) : null}
                      </td>
                      <td
                        data-label={t('admin.aiConfig.reports.colStatus')}
                        className={adminTable.td}
                      >
                        <StatusText
                          tone={
                            st?.tone === 'danger'
                              ? 'rework'
                              : st?.tone === 'warning'
                                ? 'todo'
                                : st?.tone === 'success'
                                  ? 'done'
                                  : 'waiting'
                          }
                        >
                          {st ? t(st.labelKey) : rec.status}
                        </StatusText>
                        {rec.errorMessage && (
                          <div
                            className='mt-1 text-xs text-studio-danger max-w-xs [overflow-wrap:anywhere]'
                            title={rec.errorMessage}
                          >
                            {rec.errorMessage}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          page={page}
          totalPages={totalPages}
          shown={records.length}
          total={totalRecords}
          unit={t('admin.aiConfig.reports.unit')}
          disabled={loadingRecords}
          onPageChange={setPage}
        />
      </Card>
    </>
  );
};
