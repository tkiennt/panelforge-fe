import { useThemeColors } from '@/shared/lib/themeColors';
import React, { useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { TrendingUp, BookOpen, Eye, Users, RotateCw } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { seriesService } from '@/services/series.service';
import { chapterService } from '@/services/chapter.service';
import { chapterEditionService, type ChapterEditionDto } from '@/services/chapter-edition.service';
import { studioRevenueService } from '@/services/studioRevenue.service';
import { formatChapterLabel } from '@/shared/features/pipeline-board/productionBoard.utils';
import { getLanguageToken } from '@/roles/producer/lib/langTokens';
import { fmt, formatDate } from '@/shared/ui/dashboard/format';
import {
  Alert,
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  Pagination,
  SegTabs,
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
  const fullVnd = (n: number) => formatCurrency(n, 'VND', lang);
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
    <div className='w-full min-h-screen bg-studio-canvas font-sans text-studio-ink flex flex-col min-w-0'>
      <div className='flex w-full min-w-0 flex-1 flex-col gap-6 overflow-y-auto px-8 py-8'>
        <PageHeader
          eyebrow={t('producer.seriesRevenue.kpiRevenue')}
          title={series?.title ?? '…'}
          description={t('producer.seriesRevenue.subtitle')}
          actions={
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
                    className='px-2.5 py-1.5 rounded-lg bg-studio-paper-pure border border-studio-line-soft text-studio-ink text-xs font-medium cursor-pointer shadow-2xs'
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
                <div role='group' aria-label={t('producer.seriesRevenue.filterLanguageAria')}>
                  <SegTabs
                    aria-label={t('producer.seriesRevenue.filterLanguageAria')}
                    value={selectedLang}
                    onChange={handleLanguageChange}
                    items={[
                      { id: 'all', label: t('producer.seriesRevenue.allLanguages') },
                      ...languagesList.map((code) => ({
                        id: code,
                        label: getLanguageToken(code).label,
                      })),
                    ]}
                  />
                </div>
              )}
            </div>
          }
        />
        {isSeriesError && (
          <div className='space-y-2'>
            <Alert tone='danger'>
              {t('producer.seriesRevenue.loadError', 'Không thể tải dữ liệu doanh thu')}
            </Alert>
            <button
              type='button'
              onClick={() => refetchSeries()}
              className='inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-studio-line-soft bg-studio-paper-pure hover:bg-studio-hover cursor-pointer'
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
              className='inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-studio-line-soft bg-studio-paper-pure hover:bg-studio-hover cursor-pointer'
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
            icon={<BookOpen className='w-6 h-6 text-studio-ink-subtle' />}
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
                    fullVnd(seriesRevenue.totalRevenueVnd)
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
                      ? fullVnd(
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

            <div className='grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]'>
              {/* Panel 2: Theo chương (Chỉ gồm chương đã phát hành, có lượt xem và trạng thái bản dịch) */}
              <Card>
                <CardHeader title={t('producer.seriesRevenue.byChapterTitle', 'Theo chương')} />
                {isEditionsError && (
                  <div className='p-4 border-b border-studio-line-soft flex items-center justify-between gap-3 bg-studio-danger-soft'>
                    <span className='text-xs text-studio-danger'>
                      {t('producer.seriesRevenue.editionsError', 'Không thể tải thông tin ấn bản')}
                    </span>
                    <button
                      type='button'
                      onClick={() => refetchEditions()}
                      className='inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border border-studio-line-soft bg-studio-paper-pure hover:bg-studio-hover cursor-pointer'
                    >
                      <RotateCw className='w-3 h-3' />
                      <span>{t('common.retry', 'Thử lại')}</span>
                    </button>
                  </div>
                )}
                <div className='overflow-x-auto'>
                  <table className='w-full min-w-[640px] border-collapse text-left text-[13px]'>
                    <thead className='bg-studio-hover border-b border-studio-line-soft text-xs text-studio-ink-muted uppercase tracking-wide font-semibold'>
                      <tr>
                        <th className='py-3 px-4 min-w-[170px]'>
                          {t('producer.seriesRevenue.colChapter', 'Chương')}
                        </th>
                        <th className='py-3 px-4 text-right min-w-[90px]'>
                          {t('producer.seriesRevenue.colViews', 'Lượt xem')}
                        </th>
                        {visibleLanguages.map((code) => {
                          const token = getLanguageToken(code);
                          return (
                            <th key={code} className='py-3 px-4 text-right min-w-[104px]'>
                              <span className='inline-flex items-center gap-1.5 justify-end'>
                                <span
                                  className={cn('w-2 h-2 rounded-full inline-block', token.bgClass)}
                                />
                                {token.label}
                              </span>
                            </th>
                          );
                        })}
                        <th className='py-3 px-4 text-right min-w-[96px]'>
                          {t('producer.seriesRevenue.colTotal', 'Tổng')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className='divide-y divide-studio-line-soft text-studio-ink'>
                      {chapterPage.pageItems.map((chap) => {
                        const st = chapterStatsById.get(chap.id);
                        const revenueItem = seriesRevenue?.chapters?.find(
                          (c) => c.chapterId === chap.id || c.chapterNumber === chap.chapterNumber,
                        );
                        const chapterTotalRev = revenueItem?.totalRevenueVnd ?? 0;
                        const chapEditions = editionsMap?.get(chap.id) || [];

                        return (
                          <tr key={chap.id} className='hover:bg-studio-hover transition-colors'>
                            {/* 1. Tên chương */}
                            <td className='py-3 px-4'>
                              <div className='font-bold text-studio-ink'>
                                {formatChapterLabel(
                                  chap.chapterNumber,
                                  chap.title || t('producer.seriesRevenue.draftTitle', 'Bản thảo'),
                                )}
                              </div>
                              {chap.publishedAt && (
                                <div className='text-studio-ink-subtle text-xs'>
                                  {formatDate(chap.publishedAt)}
                                </div>
                              )}
                            </td>

                            {/* 2. Lượt xem từ ReaderStats */}
                            <td className='py-3 px-4 text-right tabular-nums text-studio-ink'>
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
                                <td key={code} className='py-3 px-4 text-right tabular-nums'>
                                  {revAmount > 0 ? (
                                    <span className='font-medium text-studio-ink'>
                                      {fullVnd(revAmount)}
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
                                              ? t(
                                                  'producer.seriesRevenue.statusApproved',
                                                  'Đã duyệt',
                                                )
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
                                <span className='tabular-nums font-bold text-studio-ink'>
                                  {revenueItem ? fullVnd(chapterTotalRev) : '—'}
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
              {/* Panel 1: Theo ngôn ngữ */}
              <Card>
                <CardHeader title={t('producer.seriesRevenue.byLanguageTitle', 'Theo ngôn ngữ')} />
                <div className='p-5 space-y-4'>
                  {languageBreakdown.filter((item) => item.revenueVnd > 0).length > 1 && (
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
                  )}

                  <ul className='divide-y divide-studio-line-soft'>
                    {languageBreakdown.map((item) => {
                      const token = getLanguageToken(item.code);
                      const isOriginal = item.code === (series?.originalLanguage || 'vi');
                      return (
                        <li
                          key={item.code}
                          className='flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0'
                        >
                          <div className='min-w-0'>
                            <p className='flex items-center gap-2 text-sm font-semibold text-studio-ink'>
                              <span
                                className={cn('size-2.5 shrink-0 rounded-full', token.bgClass)}
                                aria-hidden='true'
                              />
                              {token.label}
                              {isOriginal && (
                                <span className='text-xs font-normal text-studio-ink-muted'>
                                  {t('producer.seriesRevenue.originalBadge')}
                                </span>
                              )}
                            </p>
                            <p className='mt-0.5 text-xs text-studio-ink-muted'>
                              {seriesRevenue
                                ? t('producer.seriesRevenue.readsCount', {
                                    count: fmt(item.reads, locale),
                                  })
                                : '—'}
                            </p>
                          </div>
                          <div className='shrink-0 text-right tabular-nums'>
                            <p className='text-sm font-semibold text-studio-ink'>
                              {seriesRevenue ? fullVnd(item.revenueVnd) : '—'}
                            </p>
                            <p className='mt-0.5 text-xs text-studio-ink-muted'>
                              {seriesRevenue?.totalRevenueVnd ? `${item.percent}%` : '—'}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </Card>
            </div>

            {revenueChapters.length > 1 && revenueChapters.some((c) => c.totalRevenueVnd > 0) && (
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
          </div>
        )}
      </div>
    </div>
  );
};
