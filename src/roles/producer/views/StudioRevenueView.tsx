import React, { useMemo, useState } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, RotateCw, AlertCircle, Loader2 } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { PageHeader } from '@/shared/ui/Surface';
import { KpiRow, KpiCard } from '@/shared/ui/dashboard';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { fmt, money, mil } from '@/shared/ui/dashboard/format';
import { seriesService } from '@/services/series.service';
import { monetizationService } from '@/services/payment.service';
import { revenuePendingAdapter } from '@/services/pending/revenuePending.adapter';
import { StackedBarChart } from '../components/StackedBarChart';
import { getSeriesToken } from '../lib/seriesTokens';
import { getLanguageToken } from '../lib/langTokens';
import {
  calculateMonthOverMonthGrowth,
  getLeadingSeries,
  calculateSeriesShares,
  summarizeSeriesRevenue,
} from '../lib/revenue';

export const StudioRevenueView: React.FC = () => {
  const { workspaceId = '' } = useParams<{ workspaceId: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useTranslation('workspace');

  const currentYear = new Date().getFullYear();
  const monthsParam = searchParams.get('months') || '6';
  const monthsCount = monthsParam === '12' ? 12 : 6;

  const handlePeriodChange = (val: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('months', val);
    setSearchParams(next);
  };

  // 1. Tải danh sách series
  const {
    data: seriesList = [],
    isLoading: isSeriesLoading,
    isError: isSeriesError,
    refetch: refetchSeries,
  } = useQuery({
    queryKey: ['workspace', workspaceId, 'series'],
    queryFn: () => seriesService.getSeriesList(workspaceId),
    enabled: Boolean(workspaceId),
  });

  // 2. Tải số liệu doanh thu theo tháng từ pending adapter
  const {
    data: monthlyData,
    isLoading: isMonthlyLoading,
    isError: isMonthlyError,
    refetch: refetchMonthly,
  } = useQuery({
    queryKey: ['workspace', workspaceId, 'revenue', 'monthly', monthsCount],
    queryFn: () => revenuePendingAdapter.getStudioRevenueMonthly(workspaceId, monthsCount),
    enabled: Boolean(workspaceId),
  });

  // 3. Tải số liệu doanh thu theo ngôn ngữ từ pending adapter
  const {
    data: languageData,
    isLoading: isLangLoading,
    isError: isLangError,
    refetch: refetchLang,
  } = useQuery({
    queryKey: ['workspace', workspaceId, 'revenue', 'languages'],
    queryFn: () => revenuePendingAdapter.getStudioRevenueLanguages(workspaceId),
    enabled: Boolean(workspaceId),
  });

  // 4. Tải lượt đọc từ monetization service
  const {
    data: readerStats,
    isLoading: isReaderLoading,
    isError: isReaderError,
    refetch: refetchReader,
  } = useQuery({
    queryKey: ['workspace', workspaceId, 'reader-stats'],
    queryFn: () => monetizationService.getReaderStats(workspaceId),
    enabled: Boolean(workspaceId),
  });

  const isLoading = isSeriesLoading || isMonthlyLoading || isLangLoading || isReaderLoading;
  const isError = isSeriesError || isMonthlyError || isLangError || isReaderError;

  const handleRetryAll = () => {
    refetchSeries();
    refetchMonthly();
    refetchLang();
    refetchReader();
  };

  // Tính toán dữ liệu biểu đồ và KPI
  const currentMonthIdx = (monthlyData?.months.length ?? 0) - 1;
  const currentMonthLabel = monthlyData?.months[currentMonthIdx] || 'T11';
  const prevMonthLabel = monthlyData?.months[currentMonthIdx - 1] || 'T10';

  const monthlyColumns = useMemo(() => {
    if (!monthlyData) return [];
    return monthlyData.months.map((month, i) => {
      const seriesAmounts: Record<string, number> = {};
      let totalAmount = 0;
      monthlyData.seriesBreakdown.forEach((s) => {
        const amt = s.monthlyAmounts[i] || 0;
        seriesAmounts[s.seriesId] = amt;
        totalAmount += amt;
      });
      return {
        label: month,
        seriesAmounts,
        totalAmount,
      };
    });
  }, [monthlyData]);

  // Tổng doanh thu tháng hiện tại & tháng trước
  const currentMonthTotal = useMemo(() => {
    if (!monthlyData || currentMonthIdx < 0) return 0;
    return monthlyData.seriesBreakdown.reduce(
      (sum, s) => sum + (s.monthlyAmounts[currentMonthIdx] || 0),
      0,
    );
  }, [monthlyData, currentMonthIdx]);

  const prevMonthTotal = useMemo(() => {
    if (!monthlyData || currentMonthIdx <= 0) return 0;
    return monthlyData.seriesBreakdown.reduce(
      (sum, s) => sum + (s.monthlyAmounts[currentMonthIdx - 1] || 0),
      0,
    );
  }, [monthlyData, currentMonthIdx]);

  // % tăng trưởng so với tháng trước
  const momGrowth = useMemo(() => {
    return calculateMonthOverMonthGrowth(currentMonthTotal, prevMonthTotal);
  }, [currentMonthTotal, prevMonthTotal]);

  // Tổng toàn kỳ
  const totalPeriodVnd = useMemo(() => {
    if (!monthlyData) return 0;
    return monthlyData.seriesBreakdown.reduce((sum, s) => {
      return sum + s.monthlyAmounts.reduce((a, b) => a + b, 0);
    }, 0);
  }, [monthlyData]);

  // Lượt đọc toàn bộ
  const totalReads = useMemo(() => {
    if (readerStats?.totalViews) return readerStats.totalViews;
    return 0;
  }, [readerStats]);

  // Series dẫn đầu tháng hiện tại
  const leadingSeries = useMemo(() => {
    if (!monthlyData || currentMonthIdx < 0) return null;
    const seriesItems = monthlyData.seriesBreakdown.map((s) => ({
      title: s.seriesTitle,
      amountVnd: s.monthlyAmounts[currentMonthIdx] || 0,
    }));
    return getLeadingSeries(seriesItems, currentMonthTotal);
  }, [monthlyData, currentMonthIdx, currentMonthTotal]);

  // Tỷ trọng theo series tháng hiện tại
  const seriesShares = useMemo(() => {
    if (!monthlyData || currentMonthIdx < 0) return [];
    const items = monthlyData.seriesBreakdown.map((s) => ({
      seriesId: s.seriesId,
      seriesTitle: s.seriesTitle,
      amountVnd: s.monthlyAmounts[currentMonthIdx] || 0,
    }));
    return calculateSeriesShares(items).sort((a, b) => b.amountVnd - a.amountVnd);
  }, [monthlyData, currentMonthIdx]);

  // Ngôn ngữ
  const langRevenues = useMemo(() => {
    if (!languageData?.languages) return [];
    const totalMonth = languageData.languages.reduce((sum, l) => sum + l.monthAmountVnd, 0);
    return languageData.languages.map((l) => {
      const pct = totalMonth > 0 ? Math.round((l.monthAmountVnd / totalMonth) * 100) : 0;
      return {
        ...l,
        percent: pct,
      };
    });
  }, [languageData]);

  // Bảng theo series
  const seriesSummary = useMemo(() => {
    if (seriesList.length === 0) return [];
    const revMap: Record<string, number> = {};
    monthlyData?.seriesBreakdown.forEach((s) => {
      revMap[s.seriesId] = s.monthlyAmounts.reduce((a, b) => a + b, 0);
    });

    const pubMap: Record<string, number> = {};
    const readsMap: Record<string, number> = {};

    readerStats?.series.forEach((s) => {
      pubMap[s.seriesId] = s.chapters.filter((c) => c.isPublished).length;
      readsMap[s.seriesId] = s.views;
    });

    return summarizeSeriesRevenue(
      seriesList.map((s) => ({ seriesId: s.id, seriesTitle: s.title })),
      revMap,
      pubMap,
      readsMap,
    );
  }, [seriesList, monthlyData, readerStats]);

  const orderedSeriesIds = useMemo(() => seriesList.map((s) => s.id), [seriesList]);

  return (
    <div
      className='flex flex-col gap-3.5 px-7 pt-5 pb-10 min-w-0 max-md:p-4'
      data-testid='studio-revenue-view'
    >
      {/* Header */}
      <PageHeader
        title={t('producer.revenue.title', 'Doanh thu studio')}
        description={t('producer.revenue.subtitle', 'Tổng hợp từ các chương đã phát hành')}
        actions={
          <div className='flex items-center gap-2'>
            <select
              aria-label={t('producer.revenue.selectPeriodAria', 'Chọn kỳ doanh thu')}
              value={monthsParam}
              onChange={(e) => handlePeriodChange(e.target.value)}
              className='text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-800 dark:text-stone-200 focus-ring cursor-pointer'
            >
              <option value='6'>{t('producer.revenue.period6m', '6 tháng gần nhất')}</option>
              <option value='12'>{t('producer.revenue.periodYear', { year: currentYear })}</option>
            </select>
          </div>
        }
        accentRule
      />

      {/* Loading state */}
      {isLoading ? (
        <div className='py-12 flex flex-col items-center justify-center text-sm text-stone-400 gap-2'>
          <Loader2 className='w-5 h-5 animate-spin text-stone-400' />
          <span>{t('producer.revenue.loading', 'Đang tải dữ liệu...')}</span>
        </div>
      ) : isError ? (
        <div className='p-6 text-center text-rose-600 bg-rose-50 dark:bg-rose-950/20 rounded-xl border border-rose-200 dark:border-rose-800'>
          <AlertCircle className='w-5 h-5 mx-auto mb-2 text-rose-500' />
          <p className='text-sm font-semibold'>
            {t('producer.revenue.loadError', 'Không thể tải số liệu doanh thu')}
          </p>
          <button
            type='button'
            onClick={handleRetryAll}
            className='inline-flex items-center gap-1.5 mt-3 px-3 py-1.5 text-xs font-semibold text-stone-700 bg-white rounded-lg border border-stone-300 hover:bg-stone-50 cursor-pointer shadow-2xs'
          >
            <RotateCw className='w-3.5 h-3.5' />
            <span>{t('producer.revenue.retry', 'Thử lại')}</span>
          </button>
        </div>
      ) : (
        <>
          {/* KPI Row (4 thẻ) */}
          <KpiRow className='mb-1'>
            {/* 1. Tháng hiện tại */}
            <KpiCard
              label={t('producer.revenue.kpiCurrentMonth', {
                month: currentMonthLabel.replace('T', ''),
              })}
              value={monthlyData ? mil(currentMonthTotal) : '—'}
              subLine={
                momGrowth ? (
                  <span
                    className={
                      momGrowth.isPositive
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }
                  >
                    {momGrowth.formatted}{' '}
                    <span className='text-stone-400 font-normal'>
                      {t('producer.revenue.growthSuffix', { month: prevMonthLabel })}
                    </span>
                  </span>
                ) : undefined
              }
            />

            {/* 2. Toàn kỳ */}
            <KpiCard
              label={
                monthsCount === 12
                  ? t('producer.revenue.periodYear', { year: currentYear })
                  : t('producer.revenue.kpiPeriod', { period: '6 tháng' })
              }
              value={monthlyData ? mil(totalPeriodVnd) : '—'}
            />

            {/* 3. Lượt đọc toàn bộ */}
            <KpiCard
              label={t('producer.revenue.kpiTotalReads', 'Lượt đọc (toàn bộ)')}
              value={fmt(totalReads)}
            />

            {/* 4. Series dẫn đầu */}
            <KpiCard
              label={t('producer.revenue.kpiLeadingSeries', 'Series dẫn đầu')}
              value={
                leadingSeries ? (
                  <span className='text-lg font-bold truncate block pt-1 text-stone-900 dark:text-stone-100'>
                    {leadingSeries.title}
                  </span>
                ) : (
                  '—'
                )
              }
              subLine={
                leadingSeries && leadingSeries.percent > 0 ? (
                  <span className='text-xs text-stone-400'>
                    {leadingSeries.percent}%{' '}
                    {t('producer.revenue.shareOfMonth', { month: currentMonthLabel })}
                  </span>
                ) : undefined
              }
            />
          </KpiRow>

          {/* Lưới 2 cột: Theo tháng (1.6fr) · Tỷ trọng theo series (1fr) */}
          {monthlyData && (
            <div className='grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-3.5 mt-1'>
              {/* Panel Theo tháng */}
              <Panel
                title={t('producer.revenue.monthlyTitle', 'Theo tháng')}
                note={t('producer.revenue.monthlyNote', 'triệu đồng')}
                className='p-4'
              >
                <StackedBarChart
                  columns={monthlyColumns}
                  seriesList={monthlyData.seriesBreakdown.map((s) => ({
                    id: s.seriesId,
                    title: s.seriesTitle,
                  }))}
                  height={190}
                />
              </Panel>

              {/* Panel Tỷ trọng theo series */}
              <Panel
                title={t('producer.revenue.seriesShareTitle', 'Tỷ trọng theo series')}
                note={t('producer.revenue.seriesShareNote', {
                  month: currentMonthLabel.replace('T', ''),
                })}
                className='p-4'
              >
                <div className='space-y-3 pt-1'>
                  {seriesShares.map((item) => {
                    const token = getSeriesToken(item.seriesId, orderedSeriesIds);
                    return (
                      <div key={item.seriesId} className='space-y-1.5'>
                        <div className='flex items-center justify-between text-xs'>
                          <span className='font-semibold text-stone-800 dark:text-stone-200 truncate'>
                            {item.seriesTitle}
                          </span>
                          <div className='flex items-center gap-2 tabular-nums'>
                            <span className='font-bold text-stone-900 dark:text-stone-100 font-mono'>
                              {mil(item.amountVnd)}
                            </span>
                            <span className='text-stone-400 font-mono w-[38px] text-right'>
                              {item.percent}%
                            </span>
                          </div>
                        </div>
                        {/* Thanh 8px */}
                        <div className='w-full h-2 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden'>
                          <div
                            className={`h-full rounded-full transition-all ${token.bgClass}`}
                            style={{ width: `${item.percent}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Panel>
            </div>
          )}

          {/* Panel Theo ngôn ngữ */}
          {langRevenues.length > 0 && (
            <Panel
              title={t('producer.revenue.languageTitle', 'Theo ngôn ngữ')}
              note={t('producer.revenue.languageNote', 'bản gốc và bản dịch đã phát hành')}
              className='p-4 mt-1'
            >
              {/* Thanh chồng 16px */}
              <div className='w-full h-4 rounded-md overflow-hidden flex bg-stone-100 dark:bg-stone-800 mb-3.5'>
                {langRevenues.map((l) => {
                  const token = getLanguageToken(l.code);
                  if (l.monthAmountVnd <= 0) return null;
                  return (
                    <div
                      key={l.code}
                      className={`h-full transition-all ${token.bgClass}`}
                      style={{ flex: l.monthAmountVnd }}
                      title={`${token.label}: ${mil(l.monthAmountVnd)} (${l.percent}%)`}
                    />
                  );
                })}
              </div>

              {/* Bảng 5 cột */}
              <div className='overflow-x-auto'>
                <table className='w-full text-sm text-left border-collapse min-w-[500px]'>
                  <thead className='text-xs font-medium text-stone-500 border-b border-stone-200 dark:border-stone-800'>
                    <tr>
                      <th scope='col' className='py-2 px-3'>
                        {t('producer.revenue.colLanguage', 'Ngôn ngữ')}
                      </th>
                      <th scope='col' className='py-2 px-3 text-right font-medium'>
                        {t(
                          'producer.revenue.kpiCurrentMonth',
                          `Tháng ${currentMonthLabel.replace('T', '')}`,
                        )}
                      </th>
                      <th scope='col' className='py-2 px-3 text-right font-medium'>
                        {t('producer.revenue.colShare', 'Tỷ trọng')}
                      </th>
                      <th scope='col' className='py-2 px-3 text-right font-medium'>
                        {t('producer.revenue.kpiPeriod', `${monthsCount} tháng`)}
                      </th>
                      <th scope='col' className='py-2 px-3'>
                        {t('producer.revenue.colPublishedSeries', 'Series phát hành')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className='divide-y divide-stone-100 dark:divide-stone-800 text-xs'>
                    {langRevenues.map((l) => {
                      const token = getLanguageToken(l.code);
                      return (
                        <tr
                          key={l.code}
                          className='hover:bg-stone-50/50 dark:hover:bg-stone-800/40'
                        >
                          <td className='py-2.5 px-3 font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-1.5'>
                            <span className={`w-2.5 h-2.5 rounded-full ${token.bgClass}`} />
                            <span>{token.label}</span>
                          </td>
                          <td className='py-2.5 px-3 text-right font-bold text-stone-900 dark:text-stone-100 tabular-nums font-mono'>
                            {mil(l.monthAmountVnd)}
                          </td>
                          <td className='py-2.5 px-3 text-right text-stone-500 tabular-nums font-mono'>
                            {l.percent}%
                          </td>
                          <td className='py-2.5 px-3 text-right text-stone-700 dark:text-stone-300 tabular-nums font-mono'>
                            {mil(l.totalAmountVnd)}
                          </td>
                          <td className='py-2.5 px-3 text-stone-600 dark:text-stone-400'>
                            {l.seriesTitles.join(', ')}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}

          {/* Panel Theo series */}
          <Panel
            title={t('producer.revenue.seriesTitle', 'Theo series')}
            note={t('producer.revenue.seriesNote', 'bấm để xem từng chương')}
            className='p-4 mt-1'
          >
            {seriesSummary.length === 0 ? (
              <p className='text-xs text-stone-400 py-4 text-center'>
                {t('producer.revenue.emptyRevenue', 'Chưa có dữ liệu doanh thu')}
              </p>
            ) : (
              <div className='overflow-x-auto'>
                <table className='w-full text-sm text-left border-collapse min-w-[620px]'>
                  <thead className='text-xs font-medium text-stone-500 border-b border-stone-200 dark:border-stone-800'>
                    <tr>
                      <th scope='col' className='py-2.5 px-3'>
                        {t('producer.revenue.colSeriesName', 'Series')}
                      </th>
                      <th scope='col' className='py-2.5 px-3 text-right font-medium'>
                        {t('producer.revenue.colPublishedChapters', 'Chương phát hành')}
                      </th>
                      <th scope='col' className='py-2.5 px-3 text-right font-medium'>
                        {t('producer.revenue.colReads', 'Lượt đọc')}
                      </th>
                      <th scope='col' className='py-2.5 px-3 text-right font-medium'>
                        {t('producer.revenue.colRevenue', 'Doanh thu')}
                      </th>
                      <th scope='col' className='py-2.5 px-3 text-right font-medium'>
                        {t('producer.revenue.colAvgPerChapter', 'TB / chương')}
                      </th>
                      <th scope='col' className='py-2.5 px-2 w-8' />
                    </tr>
                  </thead>
                  <tbody className='divide-y divide-stone-100 dark:divide-stone-800 text-xs'>
                    {seriesSummary.map((s) => {
                      const token = getSeriesToken(s.seriesId, orderedSeriesIds);
                      return (
                        <tr
                          key={s.seriesId}
                          onClick={() =>
                            navigate(`/workspaces/${workspaceId}/series/${s.seriesId}/revenue`)
                          }
                          className='hover:bg-stone-50/70 dark:hover:bg-stone-800/40 cursor-pointer transition-colors group'
                          role='button'
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              navigate(`/workspaces/${workspaceId}/series/${s.seriesId}/revenue`);
                            }
                          }}
                        >
                          <td className='py-3 px-3'>
                            <div className='flex items-center gap-2'>
                              <span className={`w-2 h-2 rounded-full ${token.bgClass}`} />
                              <span className='font-bold text-stone-900 dark:text-stone-100 group-hover:text-[var(--studio-accent)] transition-colors'>
                                {s.seriesTitle}
                              </span>
                            </div>
                          </td>
                          <td className='py-3 px-3 text-right text-stone-700 dark:text-stone-300 tabular-nums font-mono'>
                            {s.publishedChapters}
                          </td>
                          <td className='py-3 px-3 text-right text-stone-700 dark:text-stone-300 tabular-nums font-mono'>
                            {fmt(s.reads)}
                          </td>
                          <td className='py-3 px-3 text-right font-bold text-stone-900 dark:text-stone-100 tabular-nums font-mono'>
                            {s.revenueVnd > 0 ? money(s.revenueVnd) : '—'}
                          </td>
                          <td className='py-3 px-3 text-right text-stone-600 dark:text-stone-400 tabular-nums font-mono'>
                            {s.averagePerChapterVnd !== null && s.averagePerChapterVnd > 0
                              ? money(s.averagePerChapterVnd)
                              : '—'}
                          </td>
                          <td className='py-3 px-2 text-right text-stone-400 group-hover:text-stone-600 transition-colors'>
                            <ChevronRight className='w-4 h-4 ml-auto' />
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
    </div>
  );
};
