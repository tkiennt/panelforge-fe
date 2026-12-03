import React, { useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { TrendingUp, BookOpen, Eye, Users, RotateCw } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { ProducerSharedHeader } from '@/shared/features/production-workspace/ProducerSharedHeader';
import { seriesService } from '@/services/series.service';
import { chapterService } from '@/services/chapter.service';
import { chapterEditionService, type ChapterEditionDto } from '@/services/chapter-edition.service';
import { monetizationService } from '@/services/payment.service';
import { revenuePendingAdapter } from '@/services/pending/revenuePending.adapter';
import { formatChapterLabel } from '@/shared/features/pipeline-board/productionBoard.utils';
import { getLanguageToken } from '@/roles/producer/lib/langTokens';
import { fmt, money, formatDate } from '@/shared/ui/dashboard/format';
import { Alert, Badge, Card, CardHeader, EmptyState } from '@/shared/ui';
import { cn } from '@/lib/utils';

export interface SeriesRevenueViewProps {
  onShowToast?: (title: string, desc: string) => void;
}

export const SeriesRevenueView: React.FC<SeriesRevenueViewProps> = () => {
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
    queryKey: ['series', seriesId, 'chapters'],
    queryFn: () => chapterService.getChaptersBySeries(seriesId, 1, 100),
    enabled: Boolean(seriesId),
  });

  // 3. Reader stats query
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

  // 4. Series revenue query (per selected language, without keeping stale data)
  const {
    data: seriesRevenue,
    isLoading: isRevenueLoading,
    isError: isRevenueError,
    refetch: refetchRevenue,
  } = useQuery({
    queryKey: ['series', seriesId, 'revenue', selectedLang],
    queryFn: () =>
      revenuePendingAdapter.getSeriesRevenue(
        seriesId,
        selectedLang === 'all' ? undefined : selectedLang,
      ),
    enabled: Boolean(seriesId),
  });

  const chapters = useMemo(() => {
    return [...(chaptersData?.items || [])].sort((a, b) => a.chapterNumber - b.chapterNumber);
  }, [chaptersData?.items]);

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

  // Reader stats for this series
  const currentSeriesStats = useMemo(
    () => (readerStats?.series ?? []).find((s) => s.seriesId === seriesId),
    [readerStats, seriesId],
  );

  const chapterStatsById = useMemo(() => {
    const map = new Map<string, { views: number; uniqueReaders: number; isPublished: boolean }>();
    for (const c of currentSeriesStats?.chapters ?? []) {
      map.set(c.chapterId, {
        views: c.views,
        uniqueReaders: c.uniqueReaders,
        isPublished: c.isPublished,
      });
    }
    return map;
  }, [currentSeriesStats]);

  const totalViews = currentSeriesStats ? currentSeriesStats.views : null;
  const uniqueReaders = currentSeriesStats ? currentSeriesStats.uniqueReaders : null;

  // Filter published chapters by status filter if chosen
  const filteredChapters = useMemo(() => {
    if (statusFilter === 'all') return publishedChapters;
    return publishedChapters.filter((c) => String(c.status) === statusFilter);
  }, [publishedChapters, statusFilter]);

  const languagesList = useMemo(() => {
    if (seriesRevenue?.languages && seriesRevenue.languages.length > 0) {
      return seriesRevenue.languages;
    }
    if (series?.releaseLanguages && series.releaseLanguages.length > 0) {
      return series.releaseLanguages;
    }
    return [series?.originalLanguage || 'vi'];
  }, [seriesRevenue, series]);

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
  const languageBreakdown = useMemo(() => {
    if (!seriesRevenue?.chapters || seriesRevenue.chapters.length === 0) {
      return languagesList.map((code) => ({
        code,
        revenueVnd: 0,
        reads: 0,
        percent: 0,
      }));
    }

    const map = new Map<string, { revenueVnd: number; reads: number }>();
    languagesList.forEach((code) => map.set(code, { revenueVnd: 0, reads: 0 }));

    seriesRevenue.chapters.forEach((ch) => {
      Object.entries(ch.revenueByLanguage || {}).forEach(([langCode, amount]) => {
        const cur = map.get(langCode) || { revenueVnd: 0, reads: 0 };
        cur.revenueVnd += amount;
        map.set(langCode, cur);
      });
    });

    const totalRev = Array.from(map.values()).reduce((sum, v) => sum + v.revenueVnd, 0);

    return languagesList.map((code) => {
      const item = map.get(code) || { revenueVnd: 0, reads: 0 };
      const pct = totalRev > 0 ? Math.round((item.revenueVnd / totalRev) * 100) : 0;
      return {
        code,
        revenueVnd: item.revenueVnd,
        reads: item.reads,
        percent: pct,
      };
    });
  }, [seriesRevenue, languagesList]);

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

  return (
    <div className='w-full min-h-screen bg-studio-paper-warm dark:bg-stone-900 font-sans text-studio-ink dark:text-stone-100 flex flex-col min-w-0'>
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
          <div className='flex items-center gap-3'>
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
                className='inline-flex rounded-lg border border-studio-line-soft dark:border-stone-700 bg-studio-hover dark:bg-stone-800 p-0.5'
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
          <div className='space-y-4 animate-pulse'>
            <div className='grid grid-cols-1 sm:grid-cols-3 gap-4'>
              <div className='h-28 rounded-xl bg-studio-track/70' />
              <div className='h-28 rounded-xl bg-studio-track/70' />
              <div className='h-28 rounded-xl bg-studio-track/70' />
            </div>
            <div className='h-64 rounded-xl bg-studio-track/70' />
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
            {/* 3 KPI Cards */}
            <div className='grid grid-cols-1 sm:grid-cols-3 gap-4 items-stretch'>
              {/* Card 1: Doanh thu */}
              <div className='p-4 rounded-xl bg-studio-paper-pure dark:bg-stone-800 border border-studio-line-soft/90 dark:border-stone-700 shadow-xs flex flex-col justify-between gap-2'>
                <div className='flex items-center justify-between text-studio-ink-subtle text-xs font-semibold'>
                  <span>{kpiRevenueTitle}</span>
                  <TrendingUp className='w-4 h-4 text-orange-600' aria-hidden='true' />
                </div>
                {isRevenueLoading ? (
                  <div className='h-8 w-24 bg-studio-track dark:bg-stone-700 rounded animate-pulse' />
                ) : isRevenueError ? (
                  <div className='flex items-center gap-2 text-rose-600 text-xs'>
                    <span>{t('producer.seriesRevenue.loadError', 'Lỗi')}</span>
                    <button
                      type='button'
                      onClick={() => refetchRevenue()}
                      className='underline font-medium cursor-pointer'
                    >
                      {t('common.retry', 'Thử lại')}
                    </button>
                  </div>
                ) : (
                  <div className='text-2xl font-bold text-studio-ink dark:text-stone-100 font-mono'>
                    {seriesRevenue?.totalRevenueVnd != null
                      ? money(seriesRevenue.totalRevenueVnd, locale)
                      : '—'}
                  </div>
                )}
                <div className='text-xs pt-2 border-t border-studio-line-soft dark:border-stone-700 text-studio-ink-subtle'>
                  {seriesRevenue?.totalRevenueVnd == null
                    ? t('producer.seriesRevenue.notConnected', 'Chưa kết nối cổng thanh toán')
                    : t('producer.seriesRevenue.subtitle', 'Doanh thu series')}
                </div>
              </div>

              {/* Card 2: Lượt đọc */}
              <div className='p-4 rounded-xl bg-studio-paper-pure dark:bg-stone-800 border border-studio-line-soft/90 dark:border-stone-700 shadow-xs flex flex-col justify-between gap-2'>
                <div className='flex items-center justify-between text-studio-ink-subtle text-xs font-semibold'>
                  <span>{kpiReadsTitle}</span>
                  <Eye className='w-4 h-4 text-emerald-600' aria-hidden='true' />
                </div>
                {isReaderLoading ? (
                  <div className='h-8 w-24 bg-studio-track dark:bg-stone-700 rounded animate-pulse' />
                ) : isReaderError ? (
                  <div className='flex items-center gap-2 text-rose-600 text-xs'>
                    <span>{t('producer.seriesRevenue.loadError', 'Lỗi')}</span>
                    <button
                      type='button'
                      onClick={() => refetchReader()}
                      className='underline font-medium cursor-pointer'
                    >
                      {t('common.retry', 'Thử lại')}
                    </button>
                  </div>
                ) : (
                  <div className='flex items-baseline gap-2'>
                    <span className='text-2xl font-bold text-studio-ink dark:text-stone-100 font-mono tabular-nums'>
                      {seriesRevenue?.totalReads != null
                        ? fmt(seriesRevenue.totalReads, locale)
                        : totalViews != null
                          ? fmt(totalViews, locale)
                          : '—'}
                    </span>
                  </div>
                )}
                <div className='text-xs pt-2 border-t border-studio-line-soft dark:border-stone-700 text-studio-ink-subtle flex items-center gap-1.5'>
                  <Users className='w-3.5 h-3.5 text-studio-ink-faint' aria-hidden='true' />
                  <span>
                    {uniqueReaders != null
                      ? t(
                          'producer.seriesRevenue.uniqueReadersCount',
                          { count: fmt(uniqueReaders, locale) },
                          `${fmt(uniqueReaders, locale)} độc giả riêng biệt`,
                        )
                      : t('producer.seriesRevenue.onlineReads', 'Lượt đọc trực tuyến')}
                  </span>
                </div>
              </div>

              {/* Card 3: TB / chương */}
              <div className='p-4 rounded-xl bg-studio-paper-pure dark:bg-stone-800 border border-studio-line-soft/90 dark:border-stone-700 shadow-xs flex flex-col justify-between gap-2'>
                <div className='flex items-center justify-between text-studio-ink-subtle text-xs font-semibold'>
                  <span>{t('producer.seriesRevenue.kpiAvg', 'TB / chương')}</span>
                  <BookOpen className='w-4 h-4 text-blue-600' aria-hidden='true' />
                </div>
                <div className='text-2xl font-bold text-studio-ink dark:text-stone-100 font-mono'>
                  {publishedChapters.length > 0 && seriesRevenue?.totalRevenueVnd != null
                    ? money(
                        Math.round(seriesRevenue.totalRevenueVnd / publishedChapters.length),
                        locale,
                      )
                    : '—'}
                </div>
                <div className='text-xs pt-2 border-t border-studio-line-soft dark:border-stone-700 text-studio-ink-subtle'>
                  {t(
                    'producer.seriesRevenue.publishedChaptersCount',
                    { count: publishedChapters.length },
                    `${publishedChapters.length} chương phát hành`,
                  )}
                </div>
              </div>
            </div>

            {/* Panel 1: Theo ngôn ngữ */}
            <Card>
              <CardHeader
                title={t('producer.seriesRevenue.byLanguageTitle', 'Theo ngôn ngữ')}
                actions={
                  <Badge tone='neutral'>
                    {t(
                      'producer.seriesRevenue.languageCount',
                      { count: languageBreakdown.length },
                      `${languageBreakdown.length} ngôn ngữ`,
                    )}
                  </Badge>
                }
              />
              <div className='p-5 space-y-4'>
                {/* Horizontal progress ratio bar */}
                <div className='w-full h-3 bg-studio-hover dark:bg-stone-800 rounded-full overflow-hidden flex'>
                  {languageBreakdown.map((item) => {
                    const token = getLanguageToken(item.code);
                    if (item.percent <= 0) return null;
                    return (
                      <div
                        key={item.code}
                        style={{
                          width: `${item.percent}%`,
                        }}
                        className={cn('h-full transition-all', token.bgClass)}
                        title={`${token.label}: ${item.percent}%`}
                      />
                    );
                  })}
                </div>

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
                                <span className='text-studio-ink-faint font-mono'>
                                  ({token.code})
                                </span>
                                {isOriginal && (
                                  <Badge tone='info'>
                                    {t('producer.seriesRevenue.originalBadge', 'gốc')}
                                  </Badge>
                                )}
                              </div>
                            </td>
                            <td className='py-3 px-4 text-right font-mono font-medium'>
                              {item.revenueVnd > 0 ? money(item.revenueVnd, locale) : '—'}
                            </td>
                            <td className='py-3 px-4 text-right font-mono text-studio-ink-muted dark:text-stone-400'>
                              {item.reads > 0 ? fmt(item.reads, locale) : '—'}
                            </td>
                            <td className='py-3 px-4 text-right font-mono font-bold text-studio-ink dark:text-stone-200'>
                              {item.percent}%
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
              <CardHeader
                title={t('producer.seriesRevenue.byChapterTitle', 'Theo chương')}
                actions={
                  <Badge tone='neutral'>
                    {t(
                      'producer.seriesRevenue.chapterCount',
                      { count: filteredChapters.length },
                      `${filteredChapters.length} chương`,
                    )}
                  </Badge>
                }
              />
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
                      {languagesList.map((code) => {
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
                    {filteredChapters.map((chap) => {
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
                              <span className='text-studio-ink-faint'>—</span>
                            )}
                          </td>

                          {/* 3. Các cột ngôn ngữ: doanh thu hoặc chip trạng thái bản dịch */}
                          {languagesList.map((code) => {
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
                                  <Badge tone='neutral'>
                                    {t('producer.seriesRevenue.noEdition', 'Chưa có bản')}
                                  </Badge>
                                ) : (
                                  <span className='text-studio-ink-faint'>—</span>
                                )}
                              </td>
                            );
                          })}

                          {/* 4. Tổng doanh thu chương */}
                          <td className='py-3 px-4 text-right'>
                            <div className='flex items-center justify-end gap-2'>
                              <div className='w-16 h-1.5 bg-studio-hover dark:bg-stone-800 rounded-full overflow-hidden'>
                                <div
                                  className='h-full bg-orange-500 rounded-full'
                                  style={{ width: `${ratio}%` }}
                                />
                              </div>
                              <span className='font-mono font-bold text-studio-ink dark:text-stone-100'>
                                {chapterTotalRev > 0 ? money(chapterTotalRev, locale) : '—'}
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
};
