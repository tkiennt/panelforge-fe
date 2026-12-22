import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Activity, AlertTriangle, Coins, DollarSign, Download, RefreshCw } from 'lucide-react';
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
  Badge,
  Button,
  Card,
  Field,
  Pagination,
  TableStateRow,
  type SurfaceTone,
} from '@/shared/ui';
import { adminFieldClass, adminFocusRing, adminTable } from '../../components/adminUiStyles';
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
    } catch (err: any) {
      setRecordsError(true);
      showToast(err.message || t('admin.aiConfig.reports.loadFailed'), 'error');
    } finally {
      setLoadingRecords(false);
    }
  }, [buildFilterParams, showToast, t]);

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
        layout='anchor'
        items={[
          {
            label: t('admin.aiConfig.reports.statCalls'),
            value: fmt(sum('callCount')),
            hint: t('admin.aiConfig.reports.statCallsHint', { count: fmt(sum('succeededCount')) }),
            icon: <Activity className='size-5' />,
          },
          {
            label: t('admin.aiConfig.reports.statTokens'),
            value: fmt(sum('totalTokens')),
            icon: <Coins className='size-5' />,
          },
          {
            label: t('admin.aiConfig.reports.statCost'),
            value: `$${sum('totalCostUsd').toFixed(4)}`,
            hint: t('admin.aiConfig.reports.statCostHint'),
            icon: <DollarSign className='size-5' />,
          },
          {
            label: t('admin.aiConfig.reports.statBlockedFailed'),
            value: `${fmt(sum('blockedCount'))} / ${fmt(sum('failedCount'))}`,
            icon: <AlertTriangle className='size-5' />,
            tone: sum('blockedCount') + sum('failedCount') > 0 ? 'warning' : 'default',
          },
        ]}
      />

      {hasAnyValue(callsChartData) && (
        <Card>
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
        <Card>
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

      <Card radius='2xl' bodyClassName='p-0'>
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
            <Button
              radius='xl'
              density='comfortable'
              variant='ghost'
              onClick={handleResetFilter}
              disabled={!isFiltered}
            >
              {t('admin.aiConfig.reports.resetFilter')}
            </Button>
            <Button
              radius='xl'
              density='comfortable'
              onClick={handleExportCsv}
              loading={exportingCsv}
              disabled={loadingRecords}
              leadingIcon={<Download className='w-4 h-4' />}
            >
              {t('admin.aiConfig.reports.exportCsv')}
            </Button>
            <Button radius='xl' density='comfortable' type='submit' variant='primary'>
              {t('admin.aiConfig.reports.applyFilter')}
            </Button>
          </div>
        </form>
        <div className={adminTable.wrap}>
          <table className={adminTable.table}>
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
                    <Button radius='xl' density='comfortable' size='sm' onClick={fetchRecords}>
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
                      <td className={adminTable.td}>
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
                      <td className={adminTable.td}>
                        <div className='font-medium'>{rec.provider}</div>
                        <div className='text-xs text-studio-ink-subtle font-mono'>
                          {rec.model || '—'}
                        </div>
                      </td>
                      <td className={`${adminTable.td} text-right tabular-nums whitespace-nowrap`}>
                        <div className='font-medium'>{fmt(rec.totalTokens)}</div>
                        <div className='text-xs text-studio-ink-subtle'>
                          {t('admin.aiConfig.reports.tokensBreakdown', {
                            prompt: fmt(rec.promptTokens),
                            completion: fmt(rec.completionTokens),
                          })}
                        </div>
                      </td>
                      <td className={`${adminTable.td} text-right tabular-nums whitespace-nowrap`}>
                        ${(rec.costUsd || 0).toFixed(5)}
                        {rec.durationMs ? (
                          <div className='text-xs text-studio-ink-subtle'>
                            {fmt(rec.durationMs)} ms
                          </div>
                        ) : null}
                      </td>
                      <td className={adminTable.td}>
                        <Badge radius='md' wrap tone={st?.tone ?? 'neutral'}>
                          {st ? t(st.labelKey) : rec.status}
                        </Badge>
                        {rec.errorMessage && (
                          <div
                            className='mt-1 text-xs text-studio-danger max-w-xs line-clamp-2 break-words'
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
