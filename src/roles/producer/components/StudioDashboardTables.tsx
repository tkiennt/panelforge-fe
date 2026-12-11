import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { DataTable } from '@/shared/ui/DataTable';
import { ProgressBar } from '@/shared/ui/ProgressBar';
import { Tabs } from '@/shared/ui/Tabs';
import { Pagination, Skeleton, useClientPagination } from '@/shared/ui';
import { Select } from '@/shared/ui/Field';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';
import { seriesService, type SeriesDto } from '@/services/series.service';
import { workspaceService } from '@/services/workspace.service';
import { buildChapterProductionUrl } from '@/app/routePaths';
import { aggregateWorkload, buildChapterRows } from '../lib/studioDashboard';
import { StudioMemberWorkload } from './StudioMemberWorkload';

type DashboardTab = 'chapters' | 'members' | 'sales';

export interface StudioDashboardTablesProps {
  workspaceId: string;
  seriesList: SeriesDto[];
}

/** 10 dòng giữ cả bảng trong một màn hình 900 px, kể cả tab và thanh phân trang. */
const CHAPTER_PAGE_SIZE = 10;
const SALES_SERIES_PAGE_SIZE = 5;

const toneForPercent = (p: number) => (p >= 100 ? 'success' : p >= 50 ? 'brand' : 'warning');

/** Bảng điều khiển chi tiết của Producer: tiến độ chương, tiến độ thành viên, lượt mua & doanh thu. */
export const StudioDashboardTables: React.FC<StudioDashboardTablesProps> = ({
  workspaceId,
  seriesList,
}) => {
  const { t } = useTranslation('workspace');
  const k = (key: string, params?: Record<string, string | number>) =>
    t(`producerStudioOverview.dashboard.${key}`, params);
  const [tab, setTab] = useState<DashboardTab>('chapters');
  const [seriesFilter, setSeriesFilter] = useState('all');
  const inFilter = (seriesId: string) => seriesFilter === 'all' || seriesId === seriesFilter;

  // Cùng query key với phần trên của Tổng quan nên dùng lại cache, không gọi API lần hai.
  const progressQueries = useQueries({
    queries: seriesList.map((s) => ({
      queryKey: ['series', s.id, 'progress'],
      queryFn: () => seriesService.getSeriesProgress(s.id),
    })),
  });
  const progress = progressQueries.map((q) => q.data);
  const progressPending = progressQueries.some((q) => q.isPending);
  const progressError = progressQueries.some((q) => q.isError);

  const sales = useQuery({
    queryKey: ['workspace', workspaceId, 'readershipDashboard'],
    queryFn: () => workspaceService.getReadershipDashboard(workspaceId),
    enabled: tab === 'sales',
  });

  const chapterRows = useMemo(
    () =>
      buildChapterRows(seriesList, progress).filter(
        (r) => seriesFilter === 'all' || r.seriesId === seriesFilter,
      ),
    [seriesList, progress, seriesFilter],
  );
  const chapterPage = useClientPagination(chapterRows, CHAPTER_PAGE_SIZE, seriesFilter);
  const membersQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'members'],
    queryFn: () => workspaceService.getMembers(workspaceId),
  });
  const memberRows = useMemo(
    () =>
      aggregateWorkload(
        seriesFilter === 'all'
          ? progress
          : progress.filter((_, i) => seriesList[i]?.id === seriesFilter),
        membersQuery.data ?? [],
      ),
    [progress, membersQuery.data, seriesFilter, seriesList],
  );

  const retryProgress = () =>
    progressQueries.filter((q) => q.isError).forEach((q) => void q.refetch());

  const statusLabel = (status: string) =>
    t(`features.productionWorkspace.chapterStatus.${status}`, status);

  const empty = (text: string) => <p className='py-3 text-xs text-studio-ink-subtle'>{text}</p>;

  const progressBody = (content: React.ReactNode) =>
    progressError ? (
      <InlineRetry
        message={k('loadError')}
        retryLabel={t('producerStudioOverview.kpi.retry')}
        onRetry={retryProgress}
        block
      />
    ) : (
      content
    );

  const chaptersTable = progressBody(
    chapterRows.length === 0 ? (
      empty(k('chapters.empty'))
    ) : (
      <>
        <DataTable density='compact' minWidth={720} data-testid='dashboard-chapters-table'>
          <thead>
            <tr>
              <th scope='col'>{k('chapters.series')}</th>
              <th scope='col'>{k('chapters.chapter')}</th>
              <th scope='col'>{k('chapters.status')}</th>
              <th scope='col' className='text-right'>
                {k('chapters.pages')}
              </th>
              <th scope='col' className='w-48'>
                {k('chapters.progress')}
              </th>
              <th scope='col'>{k('chapters.deadline')}</th>
              <th scope='col' className='text-right'>
                {k('chapters.overdue')}
              </th>
            </tr>
          </thead>
          <tbody>
            {chapterPage.pageItems.map((r) => {
              const pct = Math.round(r.percentComplete);
              return (
                <tr key={r.chapterId}>
                  <td className='max-w-40 truncate font-medium' title={r.seriesTitle}>
                    {r.seriesTitle}
                  </td>
                  <td>
                    <Link
                      className='focus-ring font-semibold text-studio-accent-hover hover:underline'
                      to={buildChapterProductionUrl(workspaceId, r.seriesId, {
                        chapterId: r.chapterId,
                      })}
                    >
                      {k('chapters.chapterNo', { number: r.chapterNumber })}
                    </Link>
                    {r.title && <span className='ml-1 text-studio-ink-muted'>{r.title}</span>}
                  </td>
                  <td className='whitespace-nowrap'>{statusLabel(String(r.status))}</td>
                  <td className='text-right tabular-nums'>{r.pageCount}</td>
                  <td>
                    <div className='flex items-center gap-2'>
                      <ProgressBar
                        className='flex-1'
                        value={pct}
                        max={100}
                        tone={toneForPercent(pct)}
                        label={k('chapters.progressLabel', {
                          number: r.chapterNumber,
                          percent: pct,
                        })}
                      />
                      <span className='w-9 text-right font-mono tabular-nums'>{pct}%</span>
                    </div>
                  </td>
                  <td className='whitespace-nowrap tabular-nums'>
                    {r.targetReleaseDate ? formatDate(r.targetReleaseDate) : '-'}
                  </td>
                  <td
                    className={`text-right tabular-nums ${r.overdueAssignments > 0 ? 'font-bold text-rose-700' : 'text-studio-ink-subtle'}`}
                  >
                    {r.overdueAssignments}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </DataTable>
        {chapterPage.totalPages > 1 && (
          <Pagination
            className='-mx-4 -mb-4 mt-1 px-4'
            page={chapterPage.page}
            totalPages={chapterPage.totalPages}
            onPageChange={chapterPage.setPage}
            shown={chapterPage.pageItems.length}
            total={chapterPage.total}
            unit={k('chapters.unit')}
          />
        )}
      </>
    ),
  );

  const membersTable = progressBody(<StudioMemberWorkload rows={memberRows} />);

  const salesData = sales.data;
  const salesSeries = useMemo(
    () => (salesData?.series ?? []).filter((x) => inFilter(x.seriesId)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- inFilter only reads seriesFilter
    [salesData, seriesFilter],
  );
  const salesPage = useClientPagination(salesSeries, SALES_SERIES_PAGE_SIZE, seriesFilter);
  const salesTable = sales.isError ? (
    <InlineRetry
      message={k('sales.loadError')}
      retryLabel={t('producerStudioOverview.kpi.retry')}
      onRetry={() => void sales.refetch()}
      block
    />
  ) : !salesData ? null : (
    <div className='space-y-3'>
      <dl className='grid grid-cols-2 gap-2 md:grid-cols-4' data-testid='dashboard-sales-totals'>
        {[
          { label: k('sales.unlocks'), value: formatNumber(salesData.totals.unlocks) },
          { label: k('sales.revenue'), value: formatCurrency(salesData.totals.revenueVnd) },
          { label: k('sales.views'), value: formatNumber(salesData.totals.views) },
          { label: k('sales.readers'), value: formatNumber(salesData.totals.uniqueReaders) },
        ].map((s) => (
          <div
            key={s.label}
            className='rounded-lg border border-studio-line-soft bg-studio-paper-warm px-3 py-2'
          >
            <dt className='text-xs text-studio-ink-subtle'>{s.label}</dt>
            <dd className='font-mono text-base font-bold tabular-nums text-studio-ink'>
              {s.value}
            </dd>
          </div>
        ))}
      </dl>
      {salesSeries.length === 0 ? (
        empty(k('sales.empty'))
      ) : (
        <DataTable density='compact' minWidth={560} data-testid='dashboard-sales-table'>
          <thead>
            <tr>
              <th scope='col'>{k('sales.seriesChapter')}</th>
              <th scope='col' className='text-right'>
                {k('sales.unlocks')}
              </th>
              <th scope='col' className='text-right'>
                {k('sales.revenue')}
              </th>
              <th scope='col' className='text-right'>
                {k('sales.views')}
              </th>
            </tr>
          </thead>
          <tbody>
            {salesPage.pageItems.flatMap((s) => [
              <tr key={s.seriesId} className='bg-studio-paper-warm/60 font-semibold'>
                <td>{s.title}</td>
                <td className='text-right tabular-nums'>{formatNumber(s.stats.unlocks)}</td>
                <td className='text-right tabular-nums'>{formatCurrency(s.stats.revenueVnd)}</td>
                <td className='text-right tabular-nums'>{formatNumber(s.stats.views)}</td>
              </tr>,
              ...s.chapters
                .filter((c) => c.stats.unlocks > 0 || c.stats.views > 0)
                .map((c) => (
                  <tr key={c.chapterId} className='text-studio-ink-muted'>
                    <td className='pl-6'>
                      {k('chapters.chapterNo', { number: c.chapterNumber })}
                      {c.title ? ` · ${c.title}` : ''}
                    </td>
                    <td className='text-right tabular-nums'>{formatNumber(c.stats.unlocks)}</td>
                    <td className='text-right tabular-nums'>
                      {formatCurrency(c.stats.revenueVnd)}
                    </td>
                    <td className='text-right tabular-nums'>{formatNumber(c.stats.views)}</td>
                  </tr>
                )),
            ])}
          </tbody>
        </DataTable>
      )}
      {salesPage.totalPages > 1 && (
        <Pagination
          className='-mx-4 -mb-4 px-4'
          page={salesPage.page}
          totalPages={salesPage.totalPages}
          onPageChange={salesPage.setPage}
          shown={salesPage.pageItems.length}
          total={salesPage.total}
          unit={k('sales.unit')}
        />
      )}
    </div>
  );

  const body = { chapters: chaptersTable, members: membersTable, sales: salesTable }[tab];
  const loading =
    tab === 'sales'
      ? sales.isPending
      : (progressPending && !progressError) || (tab === 'members' && membersQuery.isPending);

  return (
    <Panel
      data-testid='panel-studio-dashboard'
      title={k('title')}
      note={k('note')}
      actions={
        seriesList.length > 1 ? (
          <Select
            aria-label={k('seriesFilter')}
            data-testid='dashboard-series-filter'
            className='h-8 w-auto max-w-48 py-0 text-xs'
            value={seriesFilter}
            onChange={(e) => setSeriesFilter(e.target.value)}
          >
            <option value='all'>{k('allSeries')}</option>
            {seriesList.map((x) => (
              <option key={x.id} value={x.id}>
                {x.title}
              </option>
            ))}
          </Select>
        ) : undefined
      }
    >
      <Tabs
        className='mb-3'
        aria-label={k('title')}
        value={tab}
        onChange={(id) => setTab(id as DashboardTab)}
        items={[
          {
            id: 'chapters',
            label: k('tabs.chapters'),
            count: chapterRows.length,
            testId: 'dashboard-tab-chapters',
          },
          {
            id: 'members',
            label: k('tabs.members'),
            count: memberRows.length,
            testId: 'dashboard-tab-members',
          },
          { id: 'sales', label: k('tabs.sales'), testId: 'dashboard-tab-sales' },
        ]}
      />
      {/* Tabs luôn hiện khi đang tải để vẫn chuyển được tab. */}
      <div role='tabpanel' aria-busy={loading}>
        {loading ? (
          <div className='space-y-2'>
            {[0, 1, 2, 3].map((n) => (
              <Skeleton key={n} className='h-5 rounded' />
            ))}
          </div>
        ) : (
          body
        )}
      </div>
    </Panel>
  );
};
