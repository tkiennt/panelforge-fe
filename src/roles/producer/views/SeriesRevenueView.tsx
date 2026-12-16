import { useThemeColors } from '@/shared/lib/themeColors';
import React, { useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { TrendingUp, BookOpen, Eye, Users, RotateCw } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { ProducerSharedHeader } from '@/shared/features/production-workspace/ProducerSharedHeader';
import { seriesService } from '@/services/series.service';
import { chapterService } from '@/services/chapter.service';
import { chapterEditionService, type ChapterEditionDto } from '@/services/chapter-edition.service';
import { studioRevenueService } from '@/services/studioRevenue.service';
import { formatChapterLabel } from '@/shared/features/pipeline-board/productionBoard.utils';
import { getLanguageToken } from '@/roles/producer/lib/langTokens';
import { fmt, money, formatDate } from '@/shared/ui/dashboard/format';
import {
  Alert,
  Badge,
  Card,
  CardHeader,
  EmptyState,
  Pagination,
  ProgressBar,
  Skeleton,
  useClientPagination,
} from '@/shared/ui';
import { cn } from '@/lib/utils';
import { formatCurrency } from '@/lib/format';
import { SummaryBand } from '@/shared/ui/dashboard/SummaryBand';
import { MiniBars } from '@/shared/ui/dashboard/MiniBars';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';
import { RevenueTrendChart, ShareDonut } from '@/roles/producer/components/RevenueCharts';

const CHAPTER_PAGE_SIZE = 20;

export interface SeriesRevenueViewProps {
  onShowToast?: (title: string, desc: string) => void;
}

export const SeriesRevenueView: React.FC<SeriesRevenueViewProps> = () => {
  // Re-render the language charts when the token values read by getLanguageToken change.
  useThemeColors();
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t, lang } = useTranslation('production');
  const locale = lang === 'en' ? 'en' : 'vi';

  const selectedLang = searchParams.get('language') || 'all';
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // 1. Series info
  const {
    data: series,
    isLoading: isSeriesLoading,
    isError: isSeriesError,
    refetch: refetchSeries,
  } = useQuery({
    queryKey: ['series', seriesId],
    queryFn: () => seriesService.getSeriesById(seriesId),
    enabled: Boolean(seriesId),
  });

  // 2. Chapters query
  const {
    data: chaptersData,
    isLoading: isChaptersLoading,
    isError: isChaptersError,
    refetch: refetchChapters,
  } = useQuery({
    queryKey: ['series', seriesId, 'chapters', 'revenue'],
    queryFn: async () => {
      const first = await chapterService.getChaptersBySeries(seriesId, 1, 100);
      const items = [...first.items];
      for (let page = 2; page <= first.totalPages; page++) {
        const next = await chapterService.getChaptersBySeries(seriesId, page, 100);
        items.push(...next.items);
      }
      return items;
    },
    enabled: Boolean(seriesId),
  });

  // 3. Series revenue query (per selected language, without keeping stale data)
  const {
    data: seriesRevenue,
    isLoading: isRevenueLoading,
    isError: isRevenueError,
    refetch: refetchRevenue,
  } = useQuery({
    queryKey: ['workspace', workspaceId, 'series', seriesId, 'revenue', selectedLang],
    queryFn: () =>
      studioRevenueService.getSeriesRevenue(
        workspaceId,
        seriesId,
        selectedLang === 'all' ? undefined : selectedLang,
      ),
    enabled: Boolean(workspaceId && seriesId),
  });

  const chapters = useMemo(() => {
    return [...(chaptersData ?? [])].sort((a, b) => a.chapterNumber - b.chapterNumber);
  }, [chaptersData]);

  // Spec P09: Only published chapters
  const publishedChapters = useMemo(() => {
    return chapters.filter(
      (c) =>
        String(c.status) === 'HandedOffAndPublished' ||
        String(c.status) === 'ChapterApproved' ||
        Boolean(c.publishedAt),
    );
  }, [chapters]);

  // 5. Query chapter editions for published chapters
  const {
    data: editionsMap,
    isError: isEditionsError,
    refetch: refetchEditions,
  } = useQuery<Map<string, ChapterEditionDto[]>>({
    queryKey: ['series', seriesId, 'editions', publishedChapters.map((c) => c.id).join(',')],
    queryFn: async () => {
      const map = new Map<string, ChapterEditionDto[]>();
      await Promise.all(
        publishedChapters.map(async (c) => {
          const eds = await chapterEditionService.getChapterEditions(c.id);
          map.set(c.id, eds || []);
        }),
      );
      return map;
    },
    enabled: publishedChapters.length > 0,
  });

  const chapterStatsById = useMemo(
    () =>
      new Map(
        seriesRevenue?.chapters.map((c) => [
          c.chapterId,
          { views: c.views ?? 0, uniqueReaders: c.uniqueReaders ?? 0 },
        ]),
      ),
    [seriesRevenue],
  );
  const uniqueReaders = seriesRevenue?.uniqueReaders;

  // Filter published chapters by status filter if chosen
  const filteredChapters = useMemo(() => {
    if (statusFilter === 'all') return publishedChapters;
    return publishedChapters.filter((c) => String(c.status) === statusFilter);
  }, [publishedChapters, statusFilter]);
  const chapterPage = useClientPagination(
    filteredChapters,
    CHAPTER_PAGE_SIZE,
    `${statusFilter}|${selectedLang}`,
  );

  const languagesList = useMemo(() => {
    return [
      ...new Set([
        ...(series?.releaseLanguages ?? [series?.originalLanguage ?? 'vi']),
        ...(seriesRevenue?.languages ?? []),
      ]),
    ];
  }, [seriesRevenue, series]);

  const visibleLanguages = selectedLang === 'all' ? languagesList : [selectedLang];
  const hasMultipleLanguages = languagesList.length > 1;

  const handleLanguageChange = (code: string) => {
    const next = new URLSearchParams(searchParams);
    if (code === 'all') {
      next.delete('language');
    } else {
      next.set('language', code);
    }
    setSearchParams(next);
  };

  // Language breakdown calculations
  const languageBreakdown = visibleLanguages.map((code) => {
    const revenueVnd =
      seriesRevenue?.chapters.reduce(
        (sum, chapter) => sum + (chapter.revenueByLanguage[code] ?? 0),
        0,
      ) ?? 0;
    return {
      code,
      revenueVnd,
      reads: seriesRevenue?.readsByLanguage?.[code] ?? 0,
      percent: seriesRevenue?.totalRevenueVnd
        ? Math.round((revenueVnd * 100) / seriesRevenue.totalRevenueVnd)
        : 0,
    };
  });

  // Max revenue across chapters for ratio bar
  const maxChapterRevenue = useMemo(() => {
    if (!seriesRevenue?.chapters || seriesRevenue.chapters.length === 0) return 0;
    return Math.max(...seriesRevenue.chapters.map((c) => c.totalRevenueVnd), 1);
  }, [seriesRevenue]);

  const kpiRevenueTitle =
    selectedLang !== 'all'
      ? t('producer.seriesRevenue.kpiRevenueLang', {
          lang: getLanguageToken(selectedLang).label,
        })
      : t('producer.seriesRevenue.kpiRevenue', 'Doanh thu');

  const kpiReadsTitle =
    selectedLang !== 'all'
      ? t('producer.seriesRevenue.kpiReadsLang', {
          lang: getLanguageToken(selectedLang).label,
        })
      : t('producer.seriesRevenue.kpiReads', 'Lượt đọc');

  const isLoadingInitial = isSeriesLoading || isChaptersLoading;
  // "tr"/money làm tròn khoản nhỏ; số gọn theo Intl giữ được giá trị thật.
  const compactFmt = new Intl.NumberFormat(locale, {
    notation: 'compact',
    maximumFractionDigits: 1,
  });
  const compactVnd = (n: number) => `${compactFmt.format(n)} ₫`;
  const revenueChapters = [...(seriesRevenue?.chapters ?? [])].sort(
    (a, b) => a.chapterNumber - b.chapterNumber,
  );
  const chapterBars = (
    pick: (c: (typeof revenueChapters)[number]) => number,
    tone: 'ok' | 'doing',
    label: string,
    format: (v: number) => string,
  ) =>
    revenueChapters.length > 1 && revenueChapters.some((c) => pick(c) > 0) ? (
      <MiniBars
        tone={tone}
        height={28}
        label={label}
        data={revenueChapters.map((c) => ({
          value: pick(c),
          title: `Ch.${c.chapterNumber}: ${format(pick(c))}`,
        }))}
      />
    ) : undefined;

  return (
    <div className='w-full min-h-screen bg-studio-canvas dark:bg-studio-paper-pure font-sans text-studio-ink dark:text-stone-100 flex flex-col min-w-0'>
      <ProducerSharedHeader
        mode='series'
        hideBackLink
        workspaceId={workspaceId}
        seriesId={seriesId}
        seriesTitle={series?.title}
        seriesFormat={series?.format}
        subtitle={t(
          'producer.seriesRevenue.subtitle',
          'Thống kê doanh thu và lượt đọc theo ngôn ngữ & chương',
        )}
        actionCta={
          <div className='flex flex-wrap items-center gap-3 min-w-0'>
            {publishedChapters.length > 0 && (
              <div className='flex items-center gap-1.5'>
                <label htmlFor='revenue-status-filter' className='sr-only'>
                  {t('producer.seriesRevenue.filterStatusAll', 'Tất cả trạng thái')}
                </label>
                <select
                  id='revenue-status-filter'
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className='px-2.5 py-1.5 rounded-lg bg-studio-paper-pure dark:bg-stone-800 border border-studio-line-soft dark:border-stone-700 text-studio-ink dark:text-stone-200 text-xs font-medium cursor-pointer shadow-2xs'
                >
                  <option value='all'>
                    {t('producer.seriesRevenue.filterStatusAll', 'Tất cả trạng thái')}
                  </option>
                  <option value='HandedOffAndPublished'>
                    {t('producer.seriesRevenue.statusPublished', 'Đã phát hành')}
                  </option>
                  <option value='ChapterApproved'>
                    {t('producer.seriesRevenue.statusApproved', 'Đã duyệt')}
                  </option>
                </select>
              </div>
            )}

            {hasMultipleLanguages && (
              <div
                className='inline-flex max-w-full flex-wrap rounded-lg border border-studio-line-soft dark:border-stone-700 bg-studio-hover dark:bg-stone-800 p-0.5'
                role='group'
                aria-label={t('producer.seriesRevenue.filterLanguageAria', 'Lọc theo ngôn ngữ')}
              >
                <button
                  type='button'
                  aria-pressed={selectedLang === 'all'}
                  onClick={() => handleLanguageChange('all')}
                  className={cn(
                    'px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer',
                    selectedLang === 'all'
                      ? 'bg-studio-paper-pure dark:bg-stone-700 text-studio-ink dark:text-stone-100 shadow-xs'
                      : 'text-studio-ink-muted dark:text-stone-400 hover:text-studio-ink',
                  )}
                >
                  {t('producer.seriesRevenue.allLanguages', 'Tất cả')}
                </button>
                {languagesList.map((code) => {
                  const isSel = selectedLang === code;
                  return (
                    <button
                      key={code}
                      type='button'
                      aria-pressed={isSel}
                      onClick={() => handleLanguageChange(code)}
                      className={cn(
                        'px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer',
                        isSel
                          ? 'bg-studio-paper-pure dark:bg-stone-700 text-studio-ink dark:text-stone-100 shadow-xs'
                          : 'text-studio-ink-muted dark:text-stone-400 hover:text-studio-ink',
                      )}
                    >
                      {getLanguageToken(code).label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        }
      />

      <div className='py-6 flex flex-col flex-1 overflow-y-auto max-w-[1640px] mx-auto w-full px-4 sm:px-6 lg:px-8 space-y-6'>
        {isSeriesError && (
          <div className='space-y-2'>
            <Alert tone='danger'>
              {t('producer.seriesRevenue.loadError', 'Không thể tải dữ liệu doanh thu')}
            </Alert>
            <button
              type='button'
              onClick={() => refetchSeries()}
              className='inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-studio-line-soft bg-studio-paper-pure hover:bg-studio-paper-warm cursor-pointer'
            >
              <RotateCw className='w-3.5 h-3.5' />
              <span>{t('common.retry', 'Thử lại')}</span>
            </button>
          </div>
        )}

        {isChaptersError && (
          <div className='space-y-2'>
            <Alert tone='danger'>
              {t('producer.seriesRevenue.chaptersLoadError', 'Không thể tải danh sách chương')}
            </Alert>
            <button
              type='button'
              onClick={() => refetchChapters()}
              className='inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-studio-line-soft bg-studio-paper-pure hover:bg-studio-paper-warm cursor-pointer'
            >
              <RotateCw className='w-3.5 h-3.5' />
              <span>{t('common.retry', 'Thử lại')}</span>
            </button>
          </div>
        )}

        {isLoadingInitial && (
          <div className='space-y-4'>
            <div className='grid grid-cols-1 sm:grid-cols-3 gap-4'>
              <Skeleton className='h-28 rounded-xl bg-studio-track/70' />
              <Skeleton className='h-28 rounded-xl bg-studio-track/70' />
              <Skeleton className='h-28 rounded-xl bg-studio-track/70' />
            </div>
            <Skeleton className='h-64 rounded-xl bg-studio-track/70' />
          </div>
        )}

        {!isLoadingInitial && !isChaptersError && publishedChapters.length === 0 && (
          <EmptyState
            icon={<BookOpen className='w-6 h-6 text-studio-ink-faint' />}
            title={t('producer.seriesRevenue.emptyPublished', 'Chưa có chương phát hành.')}
            description={t(
              'producer.seriesRevenue.emptyPublishedDesc',
              'Chưa có chương nào trong series này được phát hành để tạo doanh thu.',
            )}
          />
        )}

        {!isLoadingInitial && publishedChapters.length > 0 && (
          <div className='space-y-6' id='view-series-revenue'>
            <SummaryBand
              variant='tinted'
              aria-label={t('producer.seriesRevenue.bandLabel')}
              data-testid='series-revenue-summary'
              items={[
                {
                  id: 'revenue',
                  icon: <TrendingUp aria-hidden='true' />,
                  label: kpiRevenueTitle,
                  value: isRevenueLoading ? (
                    '…'
                  ) : isRevenueError ? (
                    <InlineRetry onRetry={() => void refetchRevenue()} />
                  ) : seriesRevenue?.totalRevenueVnd != null ? (
                    compactVnd(seriesRevenue.totalRevenueVnd)
                  ) : (
                    '—'
                  ),
                  tone: 'default',
                  visual: chapterBars(
                    (c) => c.totalRevenueVnd,
                    'ok',
                    t('producer.seriesRevenue.revenueByChapterAria'),
                    (v) => formatCurrency(v, 'VND', lang),
                  ),
                  testId: 'series-revenue-kpi-revenue',
                },
                {
                  id: 'reads',
                  icon: <Eye aria-hidden='true' />,
                  label: kpiReadsTitle,
                  value: isRevenueLoading
                    ? '…'
                    : seriesRevenue?.totalReads != null
                      ? fmt(seriesRevenue.totalReads, locale)
                      : '—',
                  hint:
                    uniqueReaders != null
                      ? t('producer.seriesRevenue.uniqueReadersCount', {
                          count: fmt(uniqueReaders, locale),
                        })
                      : undefined,
                  tone: 'default',
                  visual: chapterBars(
                    (c) => c.views,
                    'doing',
                    t('producer.seriesRevenue.readsByChapterAria'),
                    (v) => fmt(v, locale),
                  ),
                  testId: 'series-revenue-kpi-reads',
                },
                {
                  id: 'avg',
                  icon: <BookOpen aria-hidden='true' />,
                  label: t('producer.seriesRevenue.kpiAvg', 'TB / chương'),
                  value:
                    publishedChapters.length > 0 && seriesRevenue?.totalRevenueVnd != null
                      ? compactVnd(
                          Math.round(seriesRevenue.totalRevenueVnd / publishedChapters.length),
                        )
                      : '—',
                  hint: t('producer.seriesRevenue.publishedChaptersCount', {
                    count: publishedChapters.length,
                  }),
                  tone: 'default',
                  testId: 'series-revenue-kpi-avg',
                },
              ]}
            />

            {revenueChapters.length > 1 && (
              <Card>
                <CardHeader title={t('producer.seriesRevenue.trendTitle')} />
                <div className='p-5'>
                  <RevenueTrendChart
                    months={revenueChapters.map((c) => `Ch.${c.chapterNumber}`)}
                    lines={visibleLanguages.map((code) => {
                      const token = getLanguageToken(code);
                      return {
                        key: code,
                        label: token.label,
                        color: token.hex,
                        values: revenueChapters.map((c) => c.revenueByLanguage[code] ?? 0),
                      };
                    })}
                    totalLabel={t('producer.seriesRevenue.trendTotal')}
                    formatValue={(n) => formatCurrency(n, 'VND', lang)}
                    formatAxis={(n) => compactFmt.format(n)}
                    ariaLabel={t('producer.seriesRevenue.trendTitle')}
                  />
                </div>
              </Card>
            )}

            {/* Panel 1: Theo ngôn ngữ */}
            <Card>
              <CardHeader title={t('producer.seriesRevenue.byLanguageTitle', 'Theo ngôn ngữ')} />
              <div className='p-5 space-y-4'>
                <ShareDonut
                  testId='series-revenue-language-share'
                  showList={false}
                  slices={languageBreakdown.map((item) => {
                    const token = getLanguageToken(item.code);
                    return {
                      key: item.code,
                      label: token.label,
                      value: item.revenueVnd,
                      color: token.hex,
                    };
                  })}
                  formatValue={(n) => formatCurrency(n, 'VND', lang)}
                  ariaLabel={t('producer.seriesRevenue.languageShareAria')}
                />

                {/* Table */}
                <div className='overflow-x-auto'>
                  <table className='w-full text-left border-collapse text-xs'>
                    <thead className='bg-studio-paper-warm/80 dark:bg-stone-800/60 border-b border-studio-line-soft dark:border-stone-700 text-studio-ink-muted dark:text-stone-300 uppercase tracking-wide font-semibold'>
                      <tr>
                        <th className='py-2.5 px-4'>
                          {t('producer.seriesRevenue.colLanguage', 'Ngôn ngữ')}
                        </th>
                        <th className='py-2.5 px-4 text-right'>
                          {t('producer.seriesRevenue.colRevenue', 'Doanh thu')}
                        </th>
                        <th className='py-2.5 px-4 text-right'>
                          {t('producer.seriesRevenue.colReads', 'Lượt đọc')}
                        </th>
                        <th className='py-2.5 px-4 text-right'>
                          {t('producer.seriesRevenue.colShare', 'Tỷ trọng')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className='divide-y divide-studio-line-soft dark:divide-stone-800 text-studio-ink dark:text-stone-200'>
                      {languageBreakdown.map((item) => {
                        const token = getLanguageToken(item.code);
                        const isOriginal = item.code === (series?.originalLanguage || 'vi');
                        return (
                          <tr
                            key={item.code}
                            className='hover:bg-studio-paper-warm/60 dark:hover:bg-stone-800/40 transition-colors'
                          >
                            <td className='py-3 px-4'>
                              <div className='flex items-center gap-2'>
                                <span
                                  className={cn(
                                    'w-2.5 h-2.5 rounded-full inline-block',
                                    token.bgClass,
                                  )}
                                />
                                <span className='font-semibold text-studio-ink dark:text-stone-100'>
                                  {token.label}
                                </span>
                                <span className='text-studio-ink-subtle font-mono'>
                                  ({token.code})
                                </span>
                                {isOriginal && (
                                  <span className='text-xs text-studio-ink-subtle'>
                                    {t('producer.seriesRevenue.originalBadge', 'gốc')}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className='py-3 px-4 text-right font-mono font-medium'>
                              {seriesRevenue ? money(item.revenueVnd, locale) : '—'}
                            </td>
                            <td className='py-3 px-4 text-right font-mono text-studio-ink-muted dark:text-stone-400'>
                              {seriesRevenue ? fmt(item.reads, locale) : '—'}
                            </td>
                            <td className='py-3 px-4 text-right font-mono font-bold text-studio-ink dark:text-stone-200'>
                              {seriesRevenue?.totalRevenueVnd ? item.percent + '%' : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </Card>

            {/* Panel 2: Theo chương (Chỉ gồm chương đã phát hành, có lượt xem và trạng thái bản dịch) */}
            <Card>
              <CardHeader title={t('producer.seriesRevenue.byChapterTitle', 'Theo chương')} />
              {isEditionsError && (
                <div className='p-4 border-b border-studio-line-soft dark:border-stone-700 flex items-center justify-between gap-3 bg-rose-50/50 dark:bg-rose-950/20'>
                  <span className='text-xs text-rose-600 dark:text-rose-400'>
                    {t('producer.seriesRevenue.editionsError', 'Không thể tải thông tin ấn bản')}
                  </span>
                  <button
                    type='button'
                    onClick={() => refetchEditions()}
                    className='inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border border-studio-line-soft dark:border-stone-700 bg-studio-paper-pure dark:bg-stone-800 hover:bg-studio-paper-warm cursor-pointer'
                  >
                    <RotateCw className='w-3 h-3' />
                    <span>{t('common.retry', 'Thử lại')}</span>
                  </button>
                </div>
              )}
              <div className='overflow-x-auto'>
                <table className='w-full text-left border-collapse text-xs min-w-[700px]'>
                  <thead className='bg-studio-paper-warm/80 dark:bg-stone-800/60 border-b border-studio-line-soft dark:border-stone-700 text-studio-ink-muted dark:text-stone-300 uppercase tracking-wide font-semibold'>
                    <tr>
                      <th className='py-3 px-4 min-w-[200px]'>
                        {t('producer.seriesRevenue.colChapter', 'Chương')}
                      </th>
                      <th className='py-3 px-4 text-right min-w-[140px]'>
                        {t('producer.seriesRevenue.colViews', 'Lượt xem')}
                      </th>
                      {visibleLanguages.map((code) => {
                        const token = getLanguageToken(code);
                        return (
                          <th key={code} className='py-3 px-4 text-right min-w-[120px]'>
                            <span className='inline-flex items-center gap-1.5 justify-end'>
                              <span
                                className={cn('w-2 h-2 rounded-full inline-block', token.bgClass)}
                              />
                              {token.label}
                            </span>
                          </th>
                        );
                      })}
                      <th className='py-3 px-4 text-right min-w-[160px]'>
                        {t('producer.seriesRevenue.colTotal', 'Tổng')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className='divide-y divide-studio-line-soft dark:divide-stone-800 text-studio-ink dark:text-stone-200'>
                    {chapterPage.pageItems.map((chap) => {
                      const st = chapterStatsById.get(chap.id);
                      const revenueItem = seriesRevenue?.chapters?.find(
                        (c) => c.chapterId === chap.id || c.chapterNumber === chap.chapterNumber,
                      );
                      const chapterTotalRev = revenueItem?.totalRevenueVnd ?? 0;
                      const ratio =
                        maxChapterRevenue > 0
                          ? Math.round((chapterTotalRev / maxChapterRevenue) * 100)
                          : 0;
                      const chapEditions = editionsMap?.get(chap.id) || [];

                      return (
                        <tr
                          key={chap.id}
                          className='hover:bg-studio-paper-warm/60 dark:hover:bg-stone-800/40 transition-colors'
                        >
                          {/* 1. Tên chương */}
                          <td className='py-3 px-4'>
                            <div className='font-bold text-studio-ink dark:text-stone-100'>
                              {formatChapterLabel(
                                chap.chapterNumber,
                                chap.title || t('producer.seriesRevenue.draftTitle', 'Bản thảo'),
                              )}
                            </div>
                            {chap.publishedAt && (
                              <div className='text-studio-ink-faint text-xs'>
                                {formatDate(chap.publishedAt)}
                              </div>
                            )}
                          </td>

                          {/* 2. Lượt xem từ ReaderStats */}
                          <td className='py-3 px-4 text-right font-mono tabular-nums text-studio-ink dark:text-stone-200'>
                            {st ? (
                              <span>
                                {fmt(st.views, locale)}{' '}
                                <span className='text-studio-ink-subtle'>
                                  ({fmt(st.uniqueReaders, locale)})
                                </span>
                              </span>
                            ) : (
                              <span className='text-studio-ink-subtle'>—</span>
                            )}
                          </td>

                          {/* 3. Các cột ngôn ngữ: doanh thu hoặc chip trạng thái bản dịch */}
                          {visibleLanguages.map((code) => {
                            const revAmount = revenueItem?.revenueByLanguage?.[code] || 0;
                            const edition = chapEditions.find(
                              (ed) => ed.languageCode.toLowerCase() === code.toLowerCase(),
                            );
                            const isOriginal =
                              code.toLowerCase() ===
                              (series?.originalLanguage || 'vi').toLowerCase();

                            return (
                              <td key={code} className='py-3 px-4 text-right font-mono'>
                                {revAmount > 0 ? (
                                  <span className='font-medium text-studio-ink dark:text-stone-100'>
                                    {money(revAmount, locale)}
                                  </span>
                                ) : edition ? (
                                  <Badge
                                    tone={
                                      edition.status === 'Published'
                                        ? 'success'
                                        : edition.status === 'Approved' ||
                                            edition.status === 'EditorApproved'
                                          ? 'info'
                                          : edition.status === 'InReview'
                                            ? 'warning'
                                            : 'neutral'
                                    }
                                  >
                                    {edition.status === 'Draft'
                                      ? t('producer.seriesRevenue.statusDraft', 'Bản nháp')
                                      : edition.status === 'InReview'
                                        ? t('producer.seriesRevenue.statusInReview', 'Chờ duyệt')
                                        : edition.status === 'EditorApproved'
                                          ? t(
                                              'producer.seriesRevenue.statusEditorApproved',
                                              'Editor duyệt',
                                            )
                                          : edition.status === 'Approved'
                                            ? t('producer.seriesRevenue.statusApproved', 'Đã duyệt')
                                            : edition.status === 'Published'
                                              ? t(
                                                  'producer.seriesRevenue.statusPublished',
                                                  'Đã phát hành',
                                                )
                                              : t(
                                                  `producer.seriesRevenue.status_${edition.status}`,
                                                  edition.status,
                                                )}
                                  </Badge>
                                ) : !isOriginal ? (
                                  <span className='text-xs text-studio-ink-subtle'>
                                    {t('producer.seriesRevenue.noEdition', 'Chưa có bản')}
                                  </span>
                                ) : (
                                  <span className='text-studio-ink-subtle'>—</span>
                                )}
                              </td>
                            );
                          })}

                          {/* 4. Tổng doanh thu chương */}
                          <td className='py-3 px-4 text-right'>
                            <div className='flex items-center justify-end gap-2'>
                              <ProgressBar
                                value={ratio}
                                max={100}
                                tone='brand'
                                label={t('producer.seriesRevenue.colTotal', 'Tổng')}
                                className='w-16 h-1.5'
                              />
                              <span className='font-mono font-bold text-studio-ink dark:text-stone-100'>
                                {revenueItem ? money(chapterTotalRev, locale) : '—'}
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {chapterPage.totalPages > 1 && (
                <Pagination
                  page={chapterPage.page}
                  totalPages={chapterPage.totalPages}
                  onPageChange={chapterPage.setPage}
                  shown={chapterPage.pageItems.length}
                  total={chapterPage.total}
                  unit={t('producer.seriesRevenue.chapterUnit')}
                />
              )}
            </Card>
          </div>
        )}
      </div>
    </div>
  );
};
