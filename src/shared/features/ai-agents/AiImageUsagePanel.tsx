// src/shared/features/ai-agents/AiImageUsagePanel.tsx
/**
 * TASK-425.20 (BE TASK-425.15 / TASK-425.17):
 * Bảng hạn mức ảnh AI (tháng + ngày UTC), cảnh báo ngưỡng 80%, và bảng chi phí / tỷ lệ dùng
 * cho Producer và Editor ở cấp Series hoặc toàn Studio.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, Sparkles } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Alert } from '@/shared/ui';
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
      <h4 className='text-[11px] font-bold uppercase tracking-wide text-stone-600 dark:text-stone-400'>
        {title}
      </h4>
      <div className='overflow-x-auto rounded-lg border border-stone-200 dark:border-stone-700'>
        <table className='w-full text-left text-xs'>
          <thead className='bg-stone-50 text-[11px] text-stone-500 dark:bg-stone-800/70 dark:text-stone-400'>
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
          <tbody className='divide-y divide-stone-100 dark:divide-stone-800'>
            {rows.map((row) => (
              <tr key={row.key} className='hover:bg-stone-50/70 dark:hover:bg-stone-800/40'>
                <td className='max-w-[180px] truncate px-2.5 py-1.5 font-medium text-stone-800 dark:text-stone-200'>
                  {resolveLabel(row.key)}
                </td>
                <td className='px-2.5 py-1.5 text-right font-mono tabular-nums'>{row.generated}</td>
                <td className='px-2.5 py-1.5 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400'>
                  {row.used}
                </td>
                <td className='px-2.5 py-1.5 text-right font-mono tabular-nums text-stone-500'>
                  {row.discarded}
                </td>
                <td className='px-2.5 py-1.5 text-right font-mono tabular-nums text-rose-600'>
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
      className={props.className ?? 'p-5 space-y-4'}
    >
      <div className='space-y-4' data-testid={`ai-image-usage-panel-${scope}`}>
        {/* Bộ lọc ngày bằng <input type="date"> gốc */}
        <div className='flex flex-wrap items-end gap-2'>
          <label className='flex flex-col gap-1 text-[11px] font-semibold text-stone-600 dark:text-stone-400'>
            <span>{t('aiAgents.aiImage.usageFrom')}</span>
            <input
              type='date'
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              data-testid='ai-usage-from-input'
              className='rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs text-stone-800 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100'
            />
          </label>
          <label className='flex flex-col gap-1 text-[11px] font-semibold text-stone-600 dark:text-stone-400'>
            <span>{t('aiAgents.aiImage.usageTo')}</span>
            <input
              type='date'
              value={to}
              onChange={(e) => setTo(e.target.value)}
              data-testid='ai-usage-to-input'
              className='rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs text-stone-800 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100'
            />
          </label>
          <button
            type='button'
            onClick={() => setAppliedRange({ from: from || undefined, to: to || undefined })}
            disabled={loading}
            data-testid='ai-usage-apply-btn'
            className='inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-50 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-200'
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              aria-hidden='true'
            />
            <span>{t('aiAgents.aiImage.usageApplyFilter')}</span>
          </button>
        </div>

        {error && !data ? (
          <div className='flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-600 dark:border-stone-700 dark:bg-stone-800/60 dark:text-stone-300'>
            <span>{error}</span>
            <button
              type='button'
              onClick={() => void loadUsage(appliedRange)}
              className='cursor-pointer font-semibold text-violet-700 hover:underline dark:text-violet-400'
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
                className='rounded-lg border border-stone-200 bg-[#FAF9F5] p-3 dark:border-stone-700 dark:bg-stone-800/60'
              >
                <div className='flex items-center justify-between text-xs'>
                  <span className='font-semibold text-stone-700 dark:text-stone-300'>
                    {t('aiAgents.aiImage.usageMonthlyQuota')}
                  </span>
                  <span className='font-mono font-bold tabular-nums text-stone-900 dark:text-stone-100'>
                    {fmt(data.usedImagesCurrentMonth)} /{' '}
                    {data.monthlyImageQuota > 0
                      ? fmt(data.monthlyImageQuota)
                      : t('aiAgents.aiImage.usageUnlimited')}
                  </span>
                </div>
                {monthlyPct !== null && (
                  <div className='mt-2 h-2 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-stone-700'>
                    <div
                      className={`h-full rounded-full transition-all ${
                        monthlyPct >= 80 ? 'bg-amber-500' : 'bg-violet-600'
                      }`}
                      style={{ width: `${monthlyPct}%` }}
                    />
                  </div>
                )}
              </div>

              <div
                data-testid='ai-usage-daily-quota'
                className='rounded-lg border border-stone-200 bg-[#FAF9F5] p-3 dark:border-stone-700 dark:bg-stone-800/60'
              >
                <div className='flex items-center justify-between text-xs'>
                  <span className='font-semibold text-stone-700 dark:text-stone-300'>
                    {t('aiAgents.aiImage.usageDailyQuota')}
                  </span>
                  <span className='font-mono font-bold tabular-nums text-stone-900 dark:text-stone-100'>
                    {fmt(data.usedImagesToday)} /{' '}
                    {data.dailyImageQuota > 0
                      ? fmt(data.dailyImageQuota)
                      : t('aiAgents.aiImage.usageUnlimited')}
                  </span>
                </div>
                {dailyPct !== null && (
                  <div className='mt-2 h-2 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-stone-700'>
                    <div
                      className={`h-full rounded-full transition-all ${
                        dailyPct >= 80 ? 'bg-amber-500' : 'bg-violet-600'
                      }`}
                      style={{ width: `${dailyPct}%` }}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* 7 chỉ số nhanh (bao gồm tỷ lệ lệch bước trước — TASK-425.36) */}
            <div className='grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4'>
              <div className='rounded-lg border border-stone-200 bg-white p-2.5 dark:border-stone-700 dark:bg-stone-900'>
                <div className='text-[11px] text-stone-500'>
                  {t('aiAgents.aiImage.usageMetricGenerated')}
                </div>
                <div className='mt-0.5 flex items-baseline gap-1 font-mono text-base font-bold tabular-nums text-stone-900 dark:text-stone-100'>
                  <span>{fmt(data.generated)}</span>
                  {data.thumbnailsGenerated > 0 && (
                    <span className='text-[10px] font-normal text-stone-500'>
                      +{fmt(data.thumbnailsGenerated)} thumb
                    </span>
                  )}
                </div>
              </div>

              <div className='rounded-lg border border-stone-200 bg-white p-2.5 dark:border-stone-700 dark:bg-stone-900'>
                <div className='text-[11px] text-stone-500'>
                  {t('aiAgents.aiImage.usageMetricUsed', { rate: useRatePct })}
                </div>
                <div className='mt-0.5 font-mono text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-400'>
                  {fmt(data.used)}
                </div>
              </div>

              <div className='rounded-lg border border-stone-200 bg-white p-2.5 dark:border-stone-700 dark:bg-stone-900'>
                <div className='text-[11px] text-stone-500'>
                  {t('aiAgents.aiImage.usageMetricCost')}
                </div>
                <div
                  data-testid='ai-usage-estimated-cost'
                  className='mt-0.5 font-mono text-base font-bold tabular-nums text-violet-700 dark:text-violet-400'
                >
                  ${data.estimatedCostUsd.toFixed(2)}
                </div>
              </div>

              <div className='rounded-lg border border-stone-200 bg-white p-2.5 dark:border-stone-700 dark:bg-stone-900'>
                <div className='text-[11px] text-stone-500'>
                  {t('aiAgents.aiImage.usageMetricTiming')}
                </div>
                <div className='mt-0.5 font-mono text-sm font-bold tabular-nums text-stone-900 dark:text-stone-100'>
                  {data.avgSeconds != null
                    ? `${data.avgSeconds.toFixed(1)}s / ${(data.p95Seconds ?? data.avgSeconds).toFixed(1)}s`
                    : '—'}
                </div>
              </div>

              <div className='rounded-lg border border-stone-200 bg-white p-2.5 dark:border-stone-700 dark:bg-stone-900'>
                <div className='text-[11px] text-stone-500'>
                  {t('aiAgents.aiImage.usageMetricReturned')}
                </div>
                <div className='mt-0.5 font-mono text-base font-bold tabular-nums text-amber-700 dark:text-amber-400'>
                  {fmt(data.returnedAiSubmissions)}
                </div>
              </div>

              <div className='rounded-lg border border-stone-200 bg-white p-2.5 dark:border-stone-700 dark:bg-stone-900'>
                <div className='text-[11px] text-stone-500'>
                  {t('aiAgents.aiImage.usageMetricReuse')}
                </div>
                <div className='mt-0.5 font-mono text-base font-bold tabular-nums text-stone-900 dark:text-stone-100'>
                  {fmt(data.usersReusingAcrossChapters)}
                </div>
              </div>

              <div
                data-testid='ai-usage-deviation-metric'
                className='rounded-lg border border-stone-200 bg-white p-2.5 dark:border-stone-700 dark:bg-stone-900'
              >
                <div className='text-[11px] text-stone-500'>Tỷ lệ lệch bước trước</div>
                <div
                  data-testid='ai-usage-deviation-rate'
                  className='mt-0.5 font-mono text-sm font-bold tabular-nums text-rose-700 dark:text-rose-400'
                >
                  {data.deviationRate != null
                    ? `${Math.round(data.deviationRate * 100)}%`
                    : 'Chưa có dữ liệu'}
                </div>
                {typeof data.aiTransformUsed === 'number' && data.aiTransformUsed > 0 && (
                  <div className='mt-0.5 text-[10px] text-stone-500'>
                    {fmt(data.deviatesFromPreviousStage ?? 0)} / {fmt(data.aiTransformUsed)} bản
                    chuyển bước AI
                  </div>
                )}
              </div>
            </div>

            {!hasAnyActivity ? (
              <div className='flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-stone-300 py-5 text-xs text-stone-500 dark:border-stone-700'>
                <Sparkles className='h-3.5 w-3.5 text-violet-500' aria-hidden='true' />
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
