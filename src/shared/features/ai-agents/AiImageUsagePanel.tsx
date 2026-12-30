// src/shared/features/ai-agents/AiImageUsagePanel.tsx
/**
 * TASK-425.20 (BE TASK-425.15 / TASK-425.17):
 * Bảng thống kê ảnh AI: số ảnh, tỷ lệ dùng và chi phí. Số ảnh không có hạn mức, chi phí chặn bằng token (TASK-527).
 * Dành cho Producer và Editor ở cấp Series hoặc toàn Studio.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Button } from '@/shared/ui/Button';
import { DataTable } from '@/shared/ui/DataTable';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { SummaryBand } from '@/shared/ui/dashboard/SummaryBand';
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

function formatToolKey(key: string, t: (k: string) => string): string {
  if (key === 'TextToImage') return t('aiAgents.aiImage.toolTextToImage');
  if (key === 'LineArt') return t('aiAgents.aiImage.toolLineArt');
  if (key === 'FlatColor') return t('aiAgents.aiImage.toolFlatColor');
  if (key === 'None') return t('aiAgents.aiImage.toolNone');
  return key;
}

/** Ô ngày theo giờ máy → mốc UTC. `to` lấy đầu ngày kế tiếp vì API không gồm mốc cuối. */
function dayBoundary(day: string, offsetDays = 0): string | undefined {
  if (!day) return undefined;
  const date = new Date(`${day}T00:00:00`);
  date.setDate(date.getDate() + offsetDays);
  return date.toISOString();
}

const UsageBreakdownTable: React.FC<{
  title: string;
  rows: AiImageUsageRowDto[];
  resolveLabel: (key: string) => string;
  testId: string;
}> = ({ title, rows, resolveLabel, testId }) => {
  const { t } = useTranslation('features');
  if (rows.length === 0) return null;
  // Chưa có giá thì cả cột chỉ toàn dấu gạch, nên ẩn luôn.
  const hasPrice = rows.some((row) => row.estimatedCostUsd != null);
  const dim = (value: number, tone = 'text-studio-ink') =>
    value > 0 ? tone : 'text-studio-ink-subtle';
  return (
    <section className='min-w-0 space-y-2' data-testid={testId}>
      <h4 className='text-sm font-semibold text-studio-ink'>{title}</h4>
      <DataTable density='compact' className='tabular-nums'>
        <thead>
          <tr>
            <th scope='col'>{t('aiAgents.aiImage.usageColName')}</th>
            <th scope='col' className='text-right'>
              {t('aiAgents.aiImage.usageColGenerated')}
            </th>
            <th scope='col' className='text-right'>
              {t('aiAgents.aiImage.usageColUsed')}
            </th>
            <th scope='col' className='text-right'>
              {t('aiAgents.aiImage.usageColDiscarded')}
            </th>
            <th scope='col' className='text-right'>
              {t('aiAgents.aiImage.usageColFailed')}
            </th>
            {hasPrice && (
              <th scope='col' className='text-right'>
                {t('aiAgents.aiImage.usageColCost')}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const label = resolveLabel(row.key);
            return (
              <tr key={row.key}>
                <th scope='row' title={label} className='max-w-44 truncate text-studio-ink'>
                  {label}
                </th>
                <td className={cn('text-right', dim(row.generated))}>{row.generated}</td>
                <td className={cn('text-right', dim(row.used))}>{row.used}</td>
                <td className={cn('text-right', dim(row.discarded))}>{row.discarded}</td>
                <td
                  className={cn('text-right', dim(row.failed, 'font-semibold text-studio-danger'))}
                >
                  {row.failed}
                </td>
                {hasPrice && (
                  <td className='text-right'>
                    {row.estimatedCostUsd == null ? '—' : `$${row.estimatedCostUsd.toFixed(2)}`}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </DataTable>
    </section>
  );
};

export const AiImageUsagePanel: React.FC<AiImageUsagePanelProps> = (props) => {
  const { t, lang } = useTranslation('features');
  const locale = lang === 'en' ? 'en-US' : 'vi-VN';
  const fmt = (n: number) => n.toLocaleString(locale);
  const seconds = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 1 });
  const day = (date: Date) => date.toLocaleDateString(locale);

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
        data
          ? t('aiAgents.aiImage.usagePeriod', {
              from: day(new Date(data.from)),
              to: day(new Date(new Date(data.to).getTime() - 1)),
            })
          : undefined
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
          <Button
            size='sm'
            variant='secondary'
            onClick={() => setAppliedRange({ from: dayBoundary(from), to: dayBoundary(to, 1) })}
            loading={loading}
            data-testid='ai-usage-apply-btn'
            className='rounded-none'
          >
            {t('aiAgents.aiImage.usageApplyFilter')}
          </Button>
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
            {!hasAnyActivity ? (
              <div className='flex items-center justify-center gap-1.5 rounded-none border border-dashed border-studio-line-soft py-5 text-xs text-studio-ink-muted'>
                <Sparkles className='h-3.5 w-3.5 text-studio-ink-muted' aria-hidden='true' />
                <span>{t('aiAgents.aiImage.usageEmpty')}</span>
              </div>
            ) : (
              <div className='space-y-5'>
                <SummaryBand
                  aria-label={t('aiAgents.aiImage.usageTitle')}
                  items={[
                    {
                      label: t('aiAgents.aiImage.usageMetricGenerated'),
                      value: fmt(data.generated),
                      hint:
                        data.thumbnailsGenerated > 0
                          ? t('aiAgents.aiImage.usageThumbnailHint', {
                              count: fmt(data.thumbnailsGenerated),
                            })
                          : undefined,
                    },
                    {
                      label: t('aiAgents.aiImage.usageMetricUsed'),
                      value: fmt(data.used),
                      hint: t('aiAgents.aiImage.usageUsedHint', { rate: useRatePct }),
                      meter: {
                        value: useRatePct,
                        max: 100,
                        label: t('aiAgents.aiImage.usageUsedHint', { rate: useRatePct }),
                      },
                    },
                    {
                      label: t('aiAgents.aiImage.usageMetricTiming'),
                      value:
                        data.avgSeconds == null
                          ? '—'
                          : t('aiAgents.aiImage.usageSeconds', { count: seconds(data.avgSeconds) }),
                      hint:
                        data.p95Seconds == null
                          ? undefined
                          : t('aiAgents.aiImage.usageTimingHint', {
                              count: seconds(data.p95Seconds),
                            }),
                    },
                    {
                      label: t('aiAgents.aiImage.usageMetricReturned'),
                      value: fmt(data.returnedAiSubmissions),
                      muted: data.returnedAiSubmissions === 0,
                    },
                  ]}
                />

                <dl className='flex flex-wrap gap-x-6 gap-y-1.5 text-xs text-studio-ink-muted [&_dd]:font-semibold [&_dd]:text-studio-ink [&_div]:flex [&_div]:gap-1.5'>
                  <div data-testid='ai-usage-deviation-metric'>
                    <dt>{t('aiAgents.aiImage.deviationLabel')}</dt>
                    <dd
                      data-testid='ai-usage-deviation-rate'
                      className={data.deviationRate ? '!text-studio-danger' : undefined}
                    >
                      {data.deviationRate == null
                        ? t('aiAgents.aiImage.deviationNoData')
                        : `${Math.round(data.deviationRate * 100)}%`}
                    </dd>
                    {Boolean(data.aiTransformUsed) && (
                      <dd className='!font-normal !text-studio-ink-muted'>
                        {t('aiAgents.aiImage.deviationCount', {
                          count: fmt(data.deviatesFromPreviousStage ?? 0),
                          total: fmt(data.aiTransformUsed ?? 0),
                        })}
                      </dd>
                    )}
                  </div>
                  <div>
                    <dt>{t('aiAgents.aiImage.usageMetricReuse')}</dt>
                    <dd>{fmt(data.usersReusingAcrossChapters)}</dd>
                  </div>
                  <div>
                    <dt>{t('aiAgents.aiImage.usageMetricCost')}</dt>
                    <dd data-testid='ai-usage-estimated-cost'>
                      {data.estimatedCostUsd == null
                        ? t('aiAgents.aiImage.usageCostUnpriced')
                        : `$${data.estimatedCostUsd.toFixed(2)}`}
                    </dd>
                  </div>
                </dl>

                <div className='grid grid-cols-1 gap-5 lg:grid-cols-2'>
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
              </div>
            )}
          </>
        ) : null}
      </div>
    </Panel>
  );
};
