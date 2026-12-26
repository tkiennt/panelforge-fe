import { useThemeColors } from '@/shared/lib/themeColors';
import React, { useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BookOpen } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { seriesService } from '@/services/series.service';
import { allChaptersQueryKey, fetchAllChapters } from '@/shared/lib/fetchAllChapters';
import { chapterEditionService, type ChapterEditionDto } from '@/services/chapter-edition.service';
import { studioRevenueService } from '@/services/studioRevenue.service';
import { formatChapterLabel } from '@/shared/features/pipeline-board/productionBoard.utils';
import { getLanguageToken } from '@/roles/producer/lib/langTokens';
import { fmt, formatDate } from '@/shared/ui/dashboard/format';
import {
  Alert,
  Button,
  EmptyState,
  Pagination,
  SegTabs,
  Select,
  Skeleton,
  useClientPagination,
} from '@/shared/ui';
import { cn } from '@/lib/utils';
import { formatCurrency } from '@/lib/format';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';
import { RevenueTrendChart } from '@/roles/producer/components/RevenueCharts';

const CHAPTER_PAGE_SIZE = 20;
const SECTION_HEAD =
  'flex min-h-12 items-center border-b border-studio-line-soft px-5 text-sm font-bold';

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
    queryKey: allChaptersQueryKey(seriesId),
    queryFn: () => fetchAllChapters(seriesId),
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

  const hasBothStatuses =
    publishedChapters.some((c) => String(c.status) === 'ChapterApproved') &&
    publishedChapters.some((c) => String(c.status) === 'HandedOffAndPublished');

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

  // Đang xem một ngôn ngữ thì cột ngôn ngữ và bảng tỉ trọng chỉ lặp lại cột Tổng.
  const compareLanguages = selectedLang === 'all' && languagesList.length > 1;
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
  const kpis = [
    {
      id: 'revenue',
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
      hint: t('producer.seriesRevenue.publishedChaptersCount', { count: publishedChapters.length }),
    },
    {
      id: 'reads',
      label: kpiReadsTitle,
      value: isRevenueLoading
        ? '…'
        : seriesRevenue?.totalReads != null
          ? fmt(seriesRevenue.totalReads, locale)
          : '—',
      hint:
        uniqueReaders != null
          ? t('producer.seriesRevenue.uniqueReadersCount', { count: fmt(uniqueReaders, locale) })
          : null,
    },
    {
      id: 'avg',
      label: t('producer.seriesRevenue.kpiAvg'),
      value:
        publishedChapters.length > 0 && seriesRevenue?.totalRevenueVnd != null
          ? fullVnd(Math.round(seriesRevenue.totalRevenueVnd / publishedChapters.length))
          : '—',
      hint: null,
    },
  ];

  const editionStatusLabel = (status: ChapterEditionDto['status']) =>
    status === 'Draft'
      ? t('producer.seriesRevenue.statusDraft')
      : status === 'InReview'
        ? t('producer.seriesRevenue.statusInReview')
        : status === 'EditorApproved'
          ? t('producer.seriesRevenue.statusEditorApproved')
          : status === 'Approved'
            ? t('producer.seriesRevenue.statusApproved')
            : t(`producer.seriesRevenue.status_${status}`, status);

  /** Có tiền hoặc đã phát hành thì ghi số tiền; chưa phát hành thì ghi bản dịch đang ở bước nào. */
  const languageCell = (chapterId: string, code: string, amount: number) => {
    const edition = editionsMap
      ?.get(chapterId)
      ?.find((ed) => ed.languageCode.toLowerCase() === code.toLowerCase());
    if (amount > 0 || edition?.status === 'Published') return fullVnd(amount);
    if (edition)
      return (
        <span
          className={
            edition.status === 'InReview'
              ? 'font-semibold text-studio-accent-text'
              : 'text-studio-ink-muted'
          }
        >
          {editionStatusLabel(edition.status)}
        </span>
      );
    const isOriginal = code.toLowerCase() === (series?.originalLanguage || 'vi').toLowerCase();
    return (
      <span className='text-studio-ink-muted'>
        {isOriginal ? '—' : t('producer.seriesRevenue.noEdition')}
      </span>
    );
  };

  const retryButton = (onRetry: () => void) => (
    <Button size='sm' variant='secondary' onClick={onRetry}>
      {t('common.retry')}
    </Button>
  );
  const hasPublished = !isLoadingInitial && publishedChapters.length > 0;
  const showTrend =
    revenueChapters.length > 1 && revenueChapters.some((c) => c.totalRevenueVnd > 0);

  return (
    <div className='flex min-h-screen w-full min-w-0 flex-col gap-5 bg-studio-canvas px-4 pt-5 pb-10 font-sans text-studio-ink sm:px-8'>
      {/* Thanh trên cùng đã ghi tên Series và "Doanh thu". */}
      <h1 className='text-lg font-bold lg:sr-only'>{t('producer.seriesRevenue.kpiRevenue')}</h1>

      {isSeriesError && (
        <Alert tone='danger' action={retryButton(() => void refetchSeries())}>
          {t('producer.seriesRevenue.loadError')}
        </Alert>
      )}
      {isChaptersError && (
        <Alert tone='danger' action={retryButton(() => void refetchChapters())}>
          {t('producer.seriesRevenue.chaptersLoadError')}
        </Alert>
      )}

      {isLoadingInitial && (
        <div className='space-y-5'>
          <Skeleton className='h-28 rounded-none' />
          <Skeleton className='h-64 rounded-none' />
        </div>
      )}

      {!isLoadingInitial && !isChaptersError && publishedChapters.length === 0 && (
        <div className='border border-studio-ink bg-studio-paper-pure py-8'>
          <EmptyState
            icon={<BookOpen className='size-6' />}
            title={t('producer.seriesRevenue.emptyPublished')}
            description={t('producer.seriesRevenue.emptyPublishedDesc')}
          />
        </div>
      )}

      {hasPublished && (
        <div className='space-y-5' id='view-series-revenue'>
          {(hasMultipleLanguages || hasBothStatuses) && (
            <div className='flex flex-wrap items-center gap-3'>
              {hasMultipleLanguages && (
                <div
                  role='group'
                  aria-label={t('producer.seriesRevenue.filterLanguageAria')}
                  className='min-w-0 flex-1'
                >
                  <SegTabs
                    appearance='underline'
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
              {hasBothStatuses && (
                <Select
                  className='w-full sm:w-48'
                  aria-label={t('producer.seriesRevenue.filterStatusAll')}
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value='all'>{t('producer.seriesRevenue.filterStatusAll')}</option>
                  <option value='HandedOffAndPublished'>
                    {t('producer.seriesRevenue.statusPublished')}
                  </option>
                  <option value='ChapterApproved'>
                    {t('producer.seriesRevenue.statusApproved')}
                  </option>
                </Select>
              )}
            </div>
          )}

          <dl
            aria-label={t('producer.seriesRevenue.bandLabel')}
            data-testid='series-revenue-summary'
            className='grid border border-studio-ink bg-studio-paper-pure max-sm:divide-y sm:grid-cols-3 sm:divide-x divide-studio-line-soft'
          >
            {kpis.map((kpi) => (
              <div
                key={kpi.id}
                className='min-w-0 px-5 py-4'
                data-testid={`series-revenue-kpi-${kpi.id}`}
              >
                <dt className='text-control text-studio-ink-muted'>{kpi.label}</dt>
                <dd className='mt-1 text-2xl font-bold break-words tabular-nums'>{kpi.value}</dd>
                {kpi.hint && <dd className='mt-1 text-xs text-studio-ink-muted'>{kpi.hint}</dd>}
              </div>
            ))}
          </dl>

          {showTrend && (
            <section className='border border-studio-ink bg-studio-paper-pure'>
              <h2 className={SECTION_HEAD}>{t('producer.seriesRevenue.trendTitle')}</h2>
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
                  formatValue={fullVnd}
                  formatAxis={(n) => compactFmt.format(n)}
                  ariaLabel={t('producer.seriesRevenue.trendTitle')}
                />
              </div>
            </section>
          )}

          <div
            className={cn(
              'grid border border-studio-ink bg-studio-paper-pure',
              compareLanguages && 'xl:grid-cols-[minmax(0,1fr)_20rem]',
            )}
          >
            <section className='min-w-0'>
              <h2 className={SECTION_HEAD}>{t('producer.seriesRevenue.byChapterTitle')}</h2>
              {isEditionsError && (
                <Alert tone='danger' action={retryButton(() => void refetchEditions())}>
                  {t('producer.seriesRevenue.editionsError')}
                </Alert>
              )}
              <div className='overflow-x-auto'>
                <table
                  className={cn(
                    'w-full border-collapse text-left text-sm',
                    compareLanguages && 'min-w-[640px]',
                  )}
                >
                  <thead className='border-b border-studio-line-soft text-xs text-studio-ink-muted'>
                    <tr>
                      <th scope='col' className='px-5 py-2.5 font-medium'>
                        {t('producer.seriesRevenue.colChapter')}
                      </th>
                      <th scope='col' className='px-4 py-2.5 text-right font-medium'>
                        {t('producer.seriesRevenue.kpiReads')}
                      </th>
                      {compareLanguages &&
                        visibleLanguages.map((code) => (
                          <th key={code} scope='col' className='px-4 py-2.5 text-right font-medium'>
                            {getLanguageToken(code).label}
                          </th>
                        ))}
                      <th scope='col' className='px-5 py-2.5 text-right font-medium'>
                        {compareLanguages
                          ? t('producer.seriesRevenue.colTotal')
                          : t('producer.seriesRevenue.kpiRevenue')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className='divide-y divide-studio-line-soft'>
                    {chapterPage.pageItems.map((chap) => {
                      const st = chapterStatsById.get(chap.id);
                      const revenueItem = seriesRevenue?.chapters?.find(
                        (c) => c.chapterId === chap.id || c.chapterNumber === chap.chapterNumber,
                      );
                      return (
                        <tr key={chap.id} className='transition-colors hover:bg-studio-hover'>
                          <th scope='row' className='px-5 py-3 text-left font-semibold'>
                            {formatChapterLabel(
                              chap.chapterNumber,
                              chap.title || t('producer.seriesRevenue.draftTitle'),
                            )}
                            {chap.publishedAt && (
                              <span className='block text-xs font-normal text-studio-ink-muted'>
                                {formatDate(chap.publishedAt)}
                              </span>
                            )}
                          </th>
                          <td
                            className='px-4 py-3 text-right tabular-nums'
                            title={
                              st
                                ? t('producer.seriesRevenue.uniqueReadersCount', {
                                    count: fmt(st.uniqueReaders, locale),
                                  })
                                : undefined
                            }
                          >
                            {st ? fmt(st.views, locale) : '—'}
                          </td>
                          {compareLanguages &&
                            visibleLanguages.map((code) => (
                              <td key={code} className='px-4 py-3 text-right tabular-nums'>
                                {languageCell(
                                  chap.id,
                                  code,
                                  revenueItem?.revenueByLanguage?.[code] ?? 0,
                                )}
                              </td>
                            ))}
                          <td className='px-5 py-3 text-right font-bold tabular-nums'>
                            {compareLanguages
                              ? revenueItem
                                ? fullVnd(revenueItem.totalRevenueVnd)
                                : '—'
                              : languageCell(
                                  chap.id,
                                  visibleLanguages[0],
                                  revenueItem?.totalRevenueVnd ?? 0,
                                )}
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
            </section>

            {compareLanguages && (
              <section
                className='min-w-0 border-studio-line-soft max-xl:border-t xl:border-l'
                data-testid='series-revenue-language-share'
              >
                <h2 className={SECTION_HEAD}>{t('producer.seriesRevenue.byLanguageTitle')}</h2>
                <ul className='divide-y divide-studio-line-soft px-5'>
                  {languageBreakdown.map((item) => {
                    const token = getLanguageToken(item.code);
                    const isOriginal = item.code === (series?.originalLanguage || 'vi');
                    return (
                      <li key={item.code} className='py-3.5 text-sm'>
                        <div className='flex items-baseline justify-between gap-3'>
                          <span className='min-w-0 font-semibold'>
                            {token.label}
                            {isOriginal && (
                              <span className='text-xs font-normal text-studio-ink-muted'>
                                {` · ${t('producer.seriesRevenue.originalBadge')}`}
                              </span>
                            )}
                          </span>
                          <span className='shrink-0 font-semibold tabular-nums'>
                            {seriesRevenue ? fullVnd(item.revenueVnd) : '—'}
                          </span>
                        </div>
                        <div className='mt-2 h-1.5 bg-studio-hover' aria-hidden='true'>
                          <div
                            className={cn('h-full', token.bgClass)}
                            style={{ width: `${item.percent}%` }}
                          />
                        </div>
                        <div className='mt-1.5 flex justify-between gap-3 text-xs text-studio-ink-muted tabular-nums'>
                          <span>
                            {seriesRevenue
                              ? t('producer.seriesRevenue.readsCount', {
                                  count: fmt(item.reads, locale),
                                })
                              : '—'}
                          </span>
                          {Boolean(seriesRevenue?.totalRevenueVnd) && (
                            <span>{`${item.percent}%`}</span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
