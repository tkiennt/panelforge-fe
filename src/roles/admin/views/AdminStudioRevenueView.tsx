import { Panel } from '@/shared/ui/dashboard/Panel';

import React, { useEffect, useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import { Download, X } from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import {
  adminService,
  type AdminStudioRevenueResponseDto,
  type AdminStudioRevenueRowDto,
} from '@/services/admin.service';
import { EmptyState, Pagination, useClientPagination } from '@/shared/ui';
import { StatBarChart } from '@/shared/ui/charts/StatBarChart';
import { DashboardErrorState } from '@/shared/ui/dashboard';
import { SummaryBand, Button } from '@/shared/ui';
import {
  adminChartColors,
  adminFieldClass,
  adminTable,
  useAdminToast,
} from './components/adminUiStyles';
import { resolveLocale } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';

function formatVnd(n: number): string {
  return `${n.toLocaleString(resolveLocale())} ₫`;
}

const TOP_STUDIOS = 10;

const compactVnd = (n: number) =>
  new Intl.NumberFormat(resolveLocale(), { notation: 'compact', maximumFractionDigits: 1 }).format(
    n,
  );

function defaultMonth(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const StudioLanguageCard: React.FC<{ studio: AdminStudioRevenueRowDto; onClose: () => void }> = ({
  studio,
  onClose,
}) => {
  const { t } = useTranslation();
  const rows = [...studio.byLanguage].sort((a, b) => b.revenueVnd - a.revenueVnd);
  const total = rows.reduce((n, l) => n + l.revenueVnd, 0);
  const label = (code: string) => t(`admin.studioRevenue.languages.${code.toLowerCase()}`, code);
  return (
    <Panel
      emphasis='frame'
      title={t('admin.studioRevenue.languageCard.title', { name: studio.workspaceName })}
      className='h-full'
      actions={
        <Button
          variant='secondary'
          size='sm'
          onClick={onClose}
          aria-label={t('admin.studioRevenue.languageCard.close')}
          leadingIcon={<X className='size-4' />}
        />
      }
    >
      {total === 0 ? (
        <p className='text-sm text-studio-ink-subtle'>
          {t('admin.studioRevenue.languageCard.empty')}
        </p>
      ) : (
        <div className='grid items-center gap-4 sm:grid-cols-[10rem_minmax(0,1fr)]'>
          <div
            role='img'
            aria-label={t('admin.studioRevenue.languageCard.chartAriaLabel')}
            className='h-40'
          >
            <ResponsiveContainer width='100%' height='100%'>
              <PieChart>
                <Pie
                  data={rows}
                  dataKey='revenueVnd'
                  nameKey='language'
                  innerRadius='55%'
                  outerRadius='95%'
                  paddingAngle={2}
                  stroke='none'
                  isAnimationActive={false}
                >
                  {rows.map((l, i) => (
                    <Cell key={l.language} fill={adminChartColors[i % adminChartColors.length]} />
                  ))}
                </Pie>
                <Tooltip
                  isAnimationActive={false}
                  formatter={(v, name) => [formatVnd(Number(v)), label(String(name))]}
                  contentStyle={{
                    borderRadius: 0,
                    backgroundColor: 'var(--studio-paper-pure)',
                    color: 'var(--studio-ink)',
                    border: '1px solid var(--studio-ink)',
                    fontSize: 12,
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className='divide-y divide-studio-line text-sm'>
            {rows.map((l, i) => (
              <li key={l.language} className='flex items-center gap-3 py-2'>
                <span
                  aria-hidden
                  className='size-2.5 shrink-0 rounded-none'
                  style={{ background: adminChartColors[i % adminChartColors.length] }}
                />
                <span className='min-w-0 flex-1 truncate font-medium text-studio-ink'>
                  {label(l.language)}
                </span>
                <span className='tabular-nums text-studio-ink-subtle'>
                  {t('admin.studioRevenue.unlockCount', { count: l.unlockCount })}
                </span>
                <span className='w-11 text-right font-semibold tabular-nums text-studio-ink'>
                  {Math.round((l.revenueVnd / total) * 100)}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
};

export const AdminStudioRevenueView: React.FC = () => {
  const { t } = useTranslation();
  const { show: showToast } = useAdminToast();
  const [month, setMonth] = useState(defaultMonth);
  const [ownerId, setOwnerId] = useState('');
  const [data, setData] = useState<AdminStudioRevenueResponseDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const load = async (m = month, o = ownerId) => {
    setLoading(true);
    setError(null);
    try {
      setData(await adminService.getAdminStudioRevenue(m, o));
    } catch (e: any) {
      setError(e?.message ?? t('admin.overview.errorLoading'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [month, ownerId]);

  const owners = useMemo(() => {
    if (!data) return [];
    const seen = new Map<string, string>();
    for (const r of data.studios) {
      if (!seen.has(r.ownerId)) seen.set(r.ownerId, `${r.ownerName} (${r.ownerEmail})`);
    }
    return Array.from(seen.entries());
  }, [data]);

  const maxRev = useMemo(
    () => Math.max(...(data?.studios.map((s) => s.revenueVnd) ?? [0]), 1),
    [data],
  );

  // Nhiều Studio: giữ 10 Studio cao nhất, gộp phần còn lại thành một thanh; danh sách đầy đủ ở bảng dưới.
  const studioBars = useMemo(() => {
    const sorted = [...(data?.studios ?? [])].sort((a, b) => b.revenueVnd - a.revenueVnd);
    const top = sorted
      .slice(0, TOP_STUDIOS)
      .map((s) => ({ key: s.workspaceId, label: s.workspaceName, value: s.revenueVnd }));
    const rest = sorted.slice(TOP_STUDIOS);
    if (rest.length > 0)
      top.push({
        key: 'others',
        label: t('admin.studioRevenue.otherStudios', { count: rest.length }),
        value: rest.reduce((n, s) => n + s.revenueVnd, 0),
      });
    return top;
  }, [data, t]);

  const selected = data?.studios.find((s) => s.workspaceId === selectedId) ?? null;
  const {
    page,
    totalPages,
    pageItems: studioPageItems,
    total,
    setPage,
  } = useClientPagination(data?.studios ?? [], 20);

  const handleExport = async () => {
    setExporting(true);
    try {
      const blob = await adminService.exportAdminStudioRevenueCsv(month, ownerId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `studio-revenue-${month}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(t('admin.studioRevenue.toasts.exported'));
    } catch (e: any) {
      showToast(e?.message ?? t('admin.studioRevenue.errors.export'), 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className='space-y-4'>
      <h1 className='sr-only'>{t('admin.studioRevenue.title')}</h1>
      <div className='flex items-center flex-wrap gap-3'>
        {' '}
        <label className='flex items-center gap-2 text-xs text-studio-ink-subtle'>
          <span>{t('admin.studioRevenue.filters.month')}</span>
          <input
            type='month'
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className={cn(adminFieldClass, 'w-auto tabular-nums')}
          />
        </label>
        <div className='w-64'>
          <select
            aria-label={t('admin.studioRevenue.filters.ownerAriaLabel')}
            value={ownerId}
            onChange={(e) => setOwnerId(e.target.value)}
            className={adminFieldClass}
          >
            <option value=''>{t('admin.studioRevenue.filters.allOwners')}</option>
            {owners.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <Button
          variant='primary'
          className='sm:ml-auto'
          size='sm'
          onClick={handleExport}
          disabled={exporting || loading}
          leadingIcon={<Download className='size-4' />}
        >
          {t('admin.studioRevenue.actions.export')}
        </Button>
      </div>

      {error ? (
        <DashboardErrorState description={error} onRetry={() => load()} />
      ) : (
        <>
          {data && (
            <SummaryBand
              className='admin-metrics'
              items={[
                {
                  visible: Boolean(data.totalRevenueVnd),
                  label: t('admin.studioRevenue.metrics.totalRevenue'),
                  value: formatVnd(data.totalRevenueVnd),
                },
                {
                  visible: Boolean(data.totalUnlocks),
                  label: t('admin.studioRevenue.metrics.totalUnlocks'),
                  value: data.totalUnlocks.toLocaleString(resolveLocale()),
                },
                {
                  visible: Boolean(data.studios.length),
                  label: t('admin.studioRevenue.metrics.studiosWithRevenue'),
                  value: data.studios.length.toLocaleString(resolveLocale()),
                },
              ].filter((item) => item.visible)}
            />
          )}

          {data && data.studios.length > 0 && (
            <div className='grid gap-4 grid-cols-1 lg:grid-cols-12'>
              <div className={selected ? 'lg:col-span-7' : 'lg:col-span-12'}>
                <Panel emphasis='frame' title={t('admin.studioRevenue.chart.title')}>
                  <StatBarChart
                    data={studioBars}
                    variant='ranked'
                    valueLabel={t('admin.studioRevenue.chart.valueLabel')}
                    formatValue={compactVnd}
                    ariaLabel={t('admin.studioRevenue.chart.ariaLabel')}
                  />
                </Panel>
              </div>
              {selected && (
                <div className='lg:col-span-5'>
                  <StudioLanguageCard studio={selected} onClose={() => setSelectedId(null)} />
                </div>
              )}
            </div>
          )}

          {!loading && data?.studios.length === 0 ? (
            <EmptyState title={t('admin.studioRevenue.empty')} />
          ) : (
            <Panel emphasis='frame' flush>
              <div className={adminTable.wrap}>
                <table className={`${adminTable.table} admin-rows`}>
                  <thead className={adminTable.thead}>
                    <tr>
                      <th className={adminTable.th}>{t('admin.studioRevenue.table.studio')}</th>
                      <th className={adminTable.th}>{t('admin.studioRevenue.table.owner')}</th>
                      <th className={adminTable.th}>{t('admin.studioRevenue.table.unlocks')}</th>
                      <th className={adminTable.th}>{t('admin.studioRevenue.table.revenue')}</th>
                    </tr>
                  </thead>
                  <tbody className={adminTable.tbody}>
                    {studioPageItems.map((r) => {
                      const pct = Math.min(100, Math.round((r.revenueVnd / maxRev) * 100));
                      return (
                        <tr
                          key={r.workspaceId}
                          className={cn(
                            adminTable.tr,
                            'cursor-pointer',
                            r.workspaceId === selectedId && 'bg-studio-accent-soft',
                          )}
                          onClick={() =>
                            setSelectedId(r.workspaceId === selectedId ? null : r.workspaceId)
                          }
                          aria-selected={r.workspaceId === selectedId}
                        >
                          <td className={`${adminTable.td} font-medium text-studio-ink`}>
                            <button
                              type='button'
                              className='text-left hover:underline'
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedId(r.workspaceId === selectedId ? null : r.workspaceId);
                              }}
                            >
                              {r.workspaceName}
                            </button>
                          </td>
                          <td
                            data-label={t('admin.studioRevenue.table.owner')}
                            className={adminTable.td}
                          >
                            <div className='text-xs'>
                              <div className='text-studio-ink-muted'>{r.ownerName}</div>
                              <div className='text-studio-ink-subtle'>{r.ownerEmail}</div>
                            </div>
                          </td>
                          <td
                            data-label={t('admin.studioRevenue.table.unlocks')}
                            className={`${adminTable.td} tabular-nums`}
                          >
                            {r.unlockCount.toLocaleString(resolveLocale())}
                          </td>
                          <td
                            data-label={t('admin.studioRevenue.table.revenue')}
                            className={adminTable.td}
                          >
                            <div className='flex items-center gap-3 min-w-0'>
                              <div className='h-2 flex-1 rounded-none bg-studio-line/60 overflow-hidden'>
                                <div
                                  className='h-full bg-studio-accent'
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span className='tabular-nums font-medium text-studio-ink'>
                                {formatVnd(r.revenueVnd)}
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {totalPages > 1 && (
                <Pagination
                  page={page}
                  totalPages={totalPages}
                  shown={studioPageItems.length}
                  total={total}
                  unit={t('admin.studioRevenue.paginationUnit')}
                  onPageChange={setPage}
                />
              )}
            </Panel>
          )}
        </>
      )}
    </div>
  );
};
