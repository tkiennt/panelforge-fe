import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';
import { DataTable } from '@/shared/ui/DataTable';
import { ProgressBar } from '@/shared/ui/ProgressBar';
import { Pagination, Skeleton, useClientPagination } from '@/shared/ui';
import { Select } from '@/shared/ui/Field';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';
import type { SeriesProgressDto, SeriesDto } from '@/services/series.service';
import { workspaceService, type WorkspaceMemberDto } from '@/services/workspace.service';
import { buildChapterProductionUrl } from '@/app/routePaths';
import { aggregateWorkload, buildChapterRows } from '../lib/studioDashboard';
import { StudioMemberWorkload } from './StudioMemberWorkload';

type DashboardTab = 'chapters' | 'members' | 'sales';

export interface StudioDashboardTablesProps {
  workspaceId: string;
  seriesList: SeriesDto[];
  tab: DashboardTab;
  progress: (SeriesProgressDto | undefined)[];
  members: WorkspaceMemberDto[];
  pending: boolean;
  error: boolean;
  onRetry: () => void;
}

/** 10 dòng giữ cả bảng trong một màn hình 900 px, kể cả tab và thanh phân trang. */
const CHAPTER_PAGE_SIZE = 10;
const SALES_SERIES_PAGE_SIZE = 5;

const toneForPercent = (p: number) => (p >= 100 ? 'success' : p >= 50 ? 'brand' : 'warning');

/** Bảng điều khiển chi tiết của Producer: tiến độ chương, tiến độ thành viên, lượt mua & doanh thu. */
export const StudioDashboardTables: React.FC<StudioDashboardTablesProps> = ({
  workspaceId,
  seriesList,
  tab,
  progress,
  members,
  pending,
  error,
  onRetry,
}) => {
  const { t } = useTranslation('workspace');
  const k = (key: string, params?: Record<string, string | number>) =>
    t(`producerStudioOverview.dashboard.${key}`, params);
  const [selectedSeries, setSeriesFilter] = useState('all');
  const seriesFilter = seriesList.some((s) => s.id === selectedSeries) ? selectedSeries : 'all';
  const sales = useQuery({
    queryKey: ['workspace', workspaceId, 'readershipDashboard'],
    queryFn: () => workspaceService.getReadershipDashboard(workspaceId),
    enabled: tab === 'sales' && Boolean(workspaceId),
  });

  const chapterRows = useMemo(
    () =>
      tab !== 'chapters'
        ? []
        : buildChapterRows(seriesList, progress).filter(
            (r) => seriesFilter === 'all' || r.seriesId === seriesFilter,
          ),
    [tab, seriesList, progress, seriesFilter],
  );
  const chapterPage = useClientPagination(chapterRows, CHAPTER_PAGE_SIZE, seriesFilter);
  const memberRows = useMemo(
    () =>
      tab !== 'members'
        ? []
        : aggregateWorkload(
            seriesFilter === 'all'
              ? progress
              : progress.filter((_, i) => seriesList[i]?.id === seriesFilter),
            members,
          ),
    [tab, progress, members, seriesFilter, seriesList],
  );

  const statusLabel = (status: string) =>
    t(`features.productionWorkspace.chapterStatus.${status}`, status);

  const empty = (text: string) => <p className='py-3 text-xs text-studio-ink-subtle'>{text}</p>;

  const chaptersTable =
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
                    className={`text-right tabular-nums ${r.overdueAssignments > 0 ? 'font-bold text-studio-danger' : 'text-studio-ink-subtle'}`}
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
            className='mt-1 px-4'
            page={chapterPage.page}
            totalPages={chapterPage.totalPages}
            onPageChange={chapterPage.setPage}
            shown={chapterPage.pageItems.length}
            total={chapterPage.total}
            unit={k('chapters.unit')}
          />
        )}
      </>
    );

  const membersTable = <StudioMemberWorkload rows={memberRows} />;

  const salesData = sales.data;
  const salesSeries = useMemo(
    () =>
      (salesData?.series ?? []).filter(
        (x) => seriesFilter === 'all' || seriesFilter === x.seriesId,
      ),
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
          <div key={s.label} className='border-l border-studio-line py-1 pl-3'>
            <dt className='text-xs text-studio-ink-subtle'>{s.label}</dt>
            <dd className='font-mono [overflow-wrap:anywhere] text-base font-bold tabular-nums text-studio-ink'>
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
              <tr key={s.seriesId} className='bg-studio-hover font-semibold'>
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
          className='px-4'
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
  const loading = tab === 'sales' ? sales.isPending : pending && !error;

  return (
    <div className='space-y-3 min-w-0' aria-busy={loading}>
      {seriesList.length > 1 && (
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
      )}
      {loading ? (
        <div className='space-y-2'>
          {[0, 1, 2, 3].map((n) => (
            <Skeleton key={n} className='h-5 rounded' />
          ))}
        </div>
      ) : tab !== 'sales' && error ? (
        <InlineRetry
          message={k('loadError')}
          retryLabel={t('producerStudioOverview.kpi.retry')}
          onRetry={onRetry}
          block
        />
      ) : (
        body
      )}
    </div>
  );
};
