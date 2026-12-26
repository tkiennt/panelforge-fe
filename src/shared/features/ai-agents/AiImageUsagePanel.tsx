// src/shared/features/ai-agents/AiImageUsagePanel.tsx
/**
 * TASK-425.20 (BE TASK-425.15 / TASK-425.17):
 * Bảng hạn mức ảnh AI (tháng + ngày UTC), cảnh báo ngưỡng 80%, và bảng chi phí / tỷ lệ dùng
 * cho Producer và Editor ở cấp Series hoặc toàn Studio.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, Sparkles } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Alert, ProgressBar } from '@/shared/ui';
import { Panel } from '@/shared/ui/dashboard/Panel';
import {
  aiImageDraftsService,
  AiImageApiError,
  type AiImageUsageDto,
  type AiImageUsageRowDto,
} from '@/services/aiImageDrafts.service';

export type AiImageUsagePanelProps =
  | {
      scope: 'series';
      seriesId: string;
      nameById?: Record<string, string>;
      className?: string;
    }
  | {
      scope: 'workspace';
      workspaceId: string;
      nameById?: Record<string, string>;
      seriesNameById?: Record<string, string>;
      className?: string;
    };

function quotaPercent(used: number, quota: number): number | null {
  if (!quota || quota <= 0) return null;
  return Math.min(100, Math.round((used / quota) * 100));
}

function formatToolKey(key: string, t: (k: string) => string): string {
  if (key === 'TextToImage') return t('aiAgents.aiImage.toolTextToImage');
  if (key === 'LineArt') return t('aiAgents.aiImage.toolLineArt');
  if (key === 'FlatColor') return t('aiAgents.aiImage.toolFlatColor');
  if (key === 'None') return t('aiAgents.aiImage.toolNone');
  return key;
}

const UsageBreakdownTable: React.FC<{
  title: string;
  rows: AiImageUsageRowDto[];
  resolveLabel: (key: string) => string;
  testId: string;
}> = ({ title, rows, resolveLabel, testId }) => {
  const { t } = useTranslation('features');
  if (rows.length === 0) return null;
  return (
    <div className='space-y-1.5' data-testid={testId}>
      <h4 className='text-xs font-bold uppercase tracking-wide text-studio-ink-muted'>{title}</h4>
      <div className='overflow-x-auto'>
        <table className='w-full text-left text-xs'>
          <thead className='bg-studio-hover text-xs text-studio-ink-muted'>
            <tr>
              <th className='px-2.5 py-1.5 font-semibold'>{t('aiAgents.aiImage.usageColName')}</th>
              <th className='px-2.5 py-1.5 text-right font-semibold'>
                {t('aiAgents.aiImage.usageColGenerated')}
              </th>
              <th className='px-2.5 py-1.5 text-right font-semibold'>
                {t('aiAgents.aiImage.usageColUsed')}
              </th>
              <th className='px-2.5 py-1.5 text-right font-semibold'>
                {t('aiAgents.aiImage.usageColDiscarded')}
              </th>
              <th className='px-2.5 py-1.5 text-right font-semibold'>
                {t('aiAgents.aiImage.usageColFailed')}
              </th>
              <th className='px-2.5 py-1.5 text-right font-semibold'>
                {t('aiAgents.aiImage.usageColCost')}
              </th>
            </tr>
          </thead>
          <tbody className='divide-y divide-studio-line-soft'>
            {rows.map((row) => (
              <tr key={row.key} className='hover:bg-studio-hover'>
                <td className='max-w-[180px] truncate px-2.5 py-1.5 font-medium text-studio-ink'>
                  {resolveLabel(row.key)}
                </td>
                <td className='px-2.5 py-1.5 text-right font-mono tabular-nums'>{row.generated}</td>
                <td className='px-2.5 py-1.5 text-right font-mono tabular-nums text-studio-ink'>
                  {row.used}
                </td>
                <td className='px-2.5 py-1.5 text-right font-mono tabular-nums text-studio-ink-muted'>
                  {row.discarded}
                </td>
                <td className='px-2.5 py-1.5 text-right font-mono tabular-nums text-studio-danger'>
                  {row.failed}
                </td>
                <td className='px-2.5 py-1.5 text-right font-mono tabular-nums'>
                  ${row.estimatedCostUsd.toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const AiImageUsagePanel: React.FC<AiImageUsagePanelProps> = (props) => {
  const { t, lang } = useTranslation('features');
  const locale = lang === 'en' ? 'en-US' : 'vi-VN';
  const fmt = (n: number) => n.toLocaleString(locale);

  const scope = props.scope;
  const targetId = scope === 'series' ? props.seriesId : props.workspaceId;
  const nameById = props.nameById;
  const seriesNameById = scope === 'workspace' ? props.seriesNameById : undefined;

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [appliedRange, setAppliedRange] = useState<{ from?: string; to?: string }>({});
  const [data, setData] = useState<AiImageUsageDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  const loadUsage = useCallback(
    async (range: { from?: string; to?: string }) => {
      if (!targetId) return;
      const fn =
        scope === 'series'
          ? aiImageDraftsService?.getSeriesUsage
          : aiImageDraftsService?.getWorkspaceUsage;
      if (typeof fn !== 'function') return;

      setLoading(true);
      setError(null);
      setForbidden(false);
      try {
        const res = await fn(targetId, {
          from: range.from || undefined,
          to: range.to || undefined,
        });
        setData(res);
      } catch (err) {
        if (err instanceof AiImageApiError && err.status === 403) {
          setForbidden(true);
          setData(null);
        } else {
          setError(err instanceof Error ? err.message : t('aiAgents.aiImage.usageEmpty'));
        }
      } finally {
        setLoading(false);
      }
    },
    [scope, targetId, t],
  );

  useEffect(() => {
    void loadUsage(appliedRange);
  }, [loadUsage, appliedRange]);

  if (!targetId || forbidden) return null;

  const monthlyPct = data
    ? quotaPercent(data.usedImagesCurrentMonth, data.monthlyImageQuota)
    : null;
  const dailyPct = data ? quotaPercent(data.usedImagesToday, data.dailyImageQuota) : null;
  const useRatePct = data ? Math.round((data.useRate ?? 0) * 100) : 0;
  const hasAnyActivity =
    data &&
    (data.requested > 0 ||
      data.generated > 0 ||
      data.thumbnailsGenerated > 0 ||
      data.bySeries.length > 0 ||
      data.byUser.length > 0 ||
      data.byTool.length > 0);

  return (
    <Panel
      title={t('aiAgents.aiImage.usageTitle')}
      note={
        scope === 'series'
          ? t('aiAgents.aiImage.usageNoteSeries')
          : t('aiAgents.aiImage.usageNoteStudio')
      }
      className={props.className ?? 'p-4 space-y-4'}
    >
      <div
        className='space-y-4 max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10 max-sm:[&_input:not([type=checkbox])]:min-h-10 max-sm:[&_select]:min-h-10 max-sm:[&_a]:min-h-10'
        data-testid={`ai-image-usage-panel-${scope}`}
      >
        {/* Bộ lọc ngày bằng <input type="date"> gốc */}
        <div className='flex flex-wrap items-end gap-2'>
          <label className='flex flex-col gap-1 text-xs font-semibold text-studio-ink-muted'>
            <span>{t('aiAgents.aiImage.usageFrom')}</span>
            <input
              type='date'
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              data-testid='ai-usage-from-input'
              className='rounded-none border border-studio-line-soft bg-studio-paper-pure px-2.5 py-1 text-xs text-studio-ink'
            />
          </label>
          <label className='flex flex-col gap-1 text-xs font-semibold text-studio-ink-muted'>
            <span>{t('aiAgents.aiImage.usageTo')}</span>
            <input
              type='date'
              value={to}
              onChange={(e) => setTo(e.target.value)}
              data-testid='ai-usage-to-input'
              className='rounded-none border border-studio-line-soft bg-studio-paper-pure px-2.5 py-1 text-xs text-studio-ink'
            />
          </label>
          <button
            type='button'
            onClick={() => setAppliedRange({ from: from || undefined, to: to || undefined })}
            disabled={loading}
            data-testid='ai-usage-apply-btn'
            className='inline-flex cursor-pointer items-center gap-1.5 rounded-none border border-studio-line-soft bg-studio-paper-pure px-3 py-1.5 text-xs font-semibold text-studio-ink hover:bg-studio-hover disabled:opacity-50'
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              aria-hidden='true'
            />
            <span>{t('aiAgents.aiImage.usageApplyFilter')}</span>
          </button>
        </div>

        {error && !data ? (
          <div className='border-l border-studio-line py-1 pl-3 flex flex-wrap items-center justify-between gap-2 text-xs text-studio-ink-muted'>
            <span>{error}</span>
            <button
              type='button'
              onClick={() => void loadUsage(appliedRange)}
              className='cursor-pointer font-semibold text-studio-ink hover:underline'
            >
              {t('aiAgents.aiImage.usageRetry')}
            </button>
          </div>
        ) : data ? (
          <>
            {/* Cảnh báo ngưỡng 80% hạn mức ảnh tháng / ngày */}
            {data.imageQuotaWarning && (
              <div data-testid='ai-image-quota-warning'>
                <Alert
                  tone='warning'
                  icon={<AlertTriangle className='h-4 w-4' aria-hidden='true' />}
                >
                  {t('aiAgents.aiImage.usageQuotaWarning')}
                </Alert>
              </div>
            )}

            {/* Thanh tiến độ hạn mức tháng & hạn mức ngày (UTC) */}
            <div className='grid grid-cols-1 gap-3 sm:grid-cols-2'>
              <div
                data-testid='ai-usage-monthly-quota'
                className='border-l border-studio-line py-1 pl-3'
              >
                <div className='flex items-center justify-between text-xs'>
                  <span className='font-semibold text-studio-ink'>
                    {t('aiAgents.aiImage.usageMonthlyQuota')}
                  </span>
                  <span className='font-mono font-bold tabular-nums text-studio-ink'>
                    {fmt(data.usedImagesCurrentMonth)} /{' '}
                    {data.monthlyImageQuota > 0
                      ? fmt(data.monthlyImageQuota)
                      : t('aiAgents.aiImage.usageUnlimited')}
                  </span>
                </div>
                {monthlyPct !== null && (
                  <ProgressBar
                    value={monthlyPct}
                    max={100}
                    tone={monthlyPct >= 80 ? 'warning' : 'ai'}
                    label={t('aiAgents.aiImage.usageMonthlyQuota')}
                    className='mt-2 rounded-none [&>div]:rounded-none [&>div]:bg-studio-ink'
                  />
                )}
              </div>

              <div
                data-testid='ai-usage-daily-quota'
                className='border-l border-studio-line py-1 pl-3'
              >
                <div className='flex items-center justify-between text-xs'>
                  <span className='font-semibold text-studio-ink'>
                    {t('aiAgents.aiImage.usageDailyQuota')}
                  </span>
                  <span className='font-mono font-bold tabular-nums text-studio-ink'>
                    {fmt(data.usedImagesToday)} /{' '}
                    {data.dailyImageQuota > 0
                      ? fmt(data.dailyImageQuota)
                      : t('aiAgents.aiImage.usageUnlimited')}
                  </span>
                </div>
                {dailyPct !== null && (
                  <ProgressBar
                    value={dailyPct}
                    max={100}
                    tone={dailyPct >= 80 ? 'warning' : 'ai'}
                    label={t('aiAgents.aiImage.usageDailyQuota')}
                    className='mt-2 rounded-none [&>div]:rounded-none [&>div]:bg-studio-ink'
                  />
                )}
              </div>
            </div>

            {/* 7 chỉ số nhanh (bao gồm tỷ lệ lệch bước trước — TASK-425.36) */}
            <div className='grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4'>
              <div className='border-l border-studio-line py-1 pl-3'>
                <div className='text-xs text-studio-ink-muted'>
                  {t('aiAgents.aiImage.usageMetricGenerated')}
                </div>
                <div className='mt-0.5 flex items-baseline gap-1 font-mono text-base font-bold tabular-nums text-studio-ink'>
                  <span>{fmt(data.generated)}</span>
                  {data.thumbnailsGenerated > 0 && (
                    <span className='text-xs font-normal text-studio-ink-muted'>
                      +{fmt(data.thumbnailsGenerated)} thumb
                    </span>
                  )}
                </div>
              </div>

              <div className='border-l border-studio-line py-1 pl-3'>
                <div className='text-xs text-studio-ink-muted'>
                  {t('aiAgents.aiImage.usageMetricUsed', { rate: useRatePct })}
                </div>
                <div className='mt-0.5 font-mono text-base font-bold tabular-nums text-studio-ink'>
                  {fmt(data.used)}
                </div>
              </div>

              <div className='border-l border-studio-line py-1 pl-3'>
                <div className='text-xs text-studio-ink-muted'>
                  {t('aiAgents.aiImage.usageMetricCost')}
                </div>
                <div
                  data-testid='ai-usage-estimated-cost'
                  className='mt-0.5 font-mono text-base font-bold tabular-nums text-studio-ink'
                >
                  ${data.estimatedCostUsd.toFixed(2)}
                </div>
              </div>

              <div className='border-l border-studio-line py-1 pl-3'>
                <div className='text-xs text-studio-ink-muted'>
                  {t('aiAgents.aiImage.usageMetricTiming')}
                </div>
                <div className='mt-0.5 font-mono text-sm font-bold tabular-nums text-studio-ink'>
                  {data.avgSeconds != null
                    ? `${data.avgSeconds.toFixed(1)}s / ${(data.p95Seconds ?? data.avgSeconds).toFixed(1)}s`
                    : '—'}
                </div>
              </div>

              <div className='border-l border-studio-line py-1 pl-3'>
                <div className='text-xs text-studio-ink-muted'>
                  {t('aiAgents.aiImage.usageMetricReturned')}
                </div>
                <div className='mt-0.5 font-mono text-base font-bold tabular-nums text-studio-ink'>
                  {fmt(data.returnedAiSubmissions)}
                </div>
              </div>

              <div className='border-l border-studio-line py-1 pl-3'>
                <div className='text-xs text-studio-ink-muted'>
                  {t('aiAgents.aiImage.usageMetricReuse')}
                </div>
                <div className='mt-0.5 font-mono text-base font-bold tabular-nums text-studio-ink'>
                  {fmt(data.usersReusingAcrossChapters)}
                </div>
              </div>

              <div
                data-testid='ai-usage-deviation-metric'
                className='border-l border-studio-line py-1 pl-3'
              >
                <div className='text-xs text-studio-ink-muted'>
                  {t('aiAgents.aiImage.deviationLabel')}
                </div>
                <div
                  data-testid='ai-usage-deviation-rate'
                  className='mt-0.5 font-mono text-sm font-bold tabular-nums text-studio-danger'
                >
                  {data.deviationRate != null
                    ? `${Math.round(data.deviationRate * 100)}%`
                    : t('aiAgents.aiImage.deviationNoData')}
                </div>
                {typeof data.aiTransformUsed === 'number' && data.aiTransformUsed > 0 && (
                  <div className='mt-0.5 text-xs text-studio-ink-muted'>
                    {t('aiAgents.aiImage.deviationCount', {
                      count: fmt(data.deviatesFromPreviousStage ?? 0),
                      total: fmt(data.aiTransformUsed),
                    })}
                  </div>
                )}
              </div>
            </div>

            {!hasAnyActivity ? (
              <div className='flex items-center justify-center gap-1.5 rounded-none border border-dashed border-studio-line-soft py-5 text-xs text-studio-ink-muted'>
                <Sparkles className='h-3.5 w-3.5 text-studio-ink-muted' aria-hidden='true' />
                <span>{t('aiAgents.aiImage.usageEmpty')}</span>
              </div>
            ) : (
              <div className='space-y-4'>
                {scope === 'workspace' && (
                  <UsageBreakdownTable
                    title={t('aiAgents.aiImage.usageBreakdownSeries')}
                    rows={data.bySeries}
                    resolveLabel={(k) => seriesNameById?.[k] ?? k}
                    testId='ai-usage-by-series'
                  />
                )}
                <UsageBreakdownTable
                  title={t('aiAgents.aiImage.usageBreakdownUser')}
                  rows={data.byUser}
                  resolveLabel={(k) => nameById?.[k] ?? k}
                  testId='ai-usage-by-user'
                />
                <UsageBreakdownTable
                  title={t('aiAgents.aiImage.usageBreakdownTool')}
                  rows={data.byTool}
                  resolveLabel={(k) => formatToolKey(k, t)}
                  testId='ai-usage-by-tool'
                />
              </div>
            )}
          </>
        ) : null}
      </div>
    </Panel>
  );
};
