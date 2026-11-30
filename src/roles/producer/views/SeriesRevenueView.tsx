import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { TrendingUp, BookOpen, Eye, Users } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { ProducerSharedHeader } from '@/shared/features/production-workspace/ProducerSharedHeader';
import { seriesService, SeriesDetailDto } from '@/services/series.service';
import { chapterService, ChapterDto } from '@/services/chapter.service';
import { monetizationService, type WorkspaceReaderStatsDto } from '@/services/payment.service';
import {
  revenuePendingAdapter,
  type SeriesRevenueDetailDto,
} from '@/services/pending/revenuePending.adapter';
import { formatChapterLabel } from '@/shared/features/pipeline-board/productionBoard.utils';
import { getLanguageToken } from '@/roles/producer/lib/langTokens';
import { Alert, Badge, Card, CardHeader, EmptyState } from '@/shared/ui';
import { cn } from '@/lib/utils';

export interface SeriesRevenueViewProps {
  onShowToast?: (title: string, desc: string) => void;
}

export const SeriesRevenueView: React.FC<SeriesRevenueViewProps> = () => {
  const { workspaceId, seriesId } = useParams<{ workspaceId: string; seriesId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t, lang } = useTranslation('production');

  const selectedLang = searchParams.get('language') || 'all';

  const [series, setSeries] = useState<SeriesDetailDto | null>(null);
  const [chapters, setChapters] = useState<ChapterDto[]>([]);
  const [readerStats, setReaderStats] = useState<WorkspaceReaderStatsDto | null>(null);
  const [seriesRevenue, setSeriesRevenue] = useState<SeriesRevenueDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fmt = (n: number) => new Intl.NumberFormat(lang === 'vi' ? 'vi-VN' : 'en-US').format(n);
  const formatVnd = (n: number) =>
    new Intl.NumberFormat(lang === 'vi' ? 'vi-VN' : 'en-US', {
      style: 'currency',
      currency: 'VND',
      maximumFractionDigits: 0,
    }).format(n);

  useEffect(() => {
    if (!seriesId || !workspaceId) return;
    let mounted = true;
    setLoading(true);
    setError(null);

    Promise.all([
      seriesService.getSeriesById(seriesId).catch(() => null),
      chapterService
        .getChaptersBySeries(seriesId, 1, 100)
        .catch(() => ({ items: [] as ChapterDto[] })),
      monetizationService.getReaderStats(workspaceId).catch(() => null),
      revenuePendingAdapter
        .getSeriesRevenue(seriesId, selectedLang === 'all' ? undefined : selectedLang)
        .catch(() => null),
    ])
      .then(([seriesRes, chaptersRes, statsRes, revRes]) => {
        if (!mounted) return;
        if (seriesRes) setSeries(seriesRes);
        if (chaptersRes?.items) {
          setChapters([...chaptersRes.items].sort((a, b) => a.chapterNumber - b.chapterNumber));
        }
        if (statsRes) setReaderStats(statsRes);
        if (revRes) setSeriesRevenue(revRes);
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        const msg = err instanceof Error ? err.message : 'Error loading revenue';
        setError(msg);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [workspaceId, seriesId, selectedLang]);

  const currentSeriesStats = useMemo(
    () => (readerStats?.series ?? []).find((s) => s.seriesId === seriesId),
    [readerStats, seriesId],
  );

  const totalViews = currentSeriesStats ? currentSeriesStats.views : null;
  const uniqueReaders = currentSeriesStats ? currentSeriesStats.uniqueReaders : null;

  const publishedChapters = useMemo(() => {
    return chapters.filter(
      (c) =>
        String(c.status) === 'HandedOffAndPublished' ||
        String(c.status) === 'ChapterApproved' ||
        Boolean(c.publishedAt),
    );
  }, [chapters]);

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

  // Language stats calculations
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

  return (
    <div className='w-full min-h-screen bg-[#FAF9F5] font-sans text-stone-900 flex flex-col min-w-0'>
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
          hasMultipleLanguages ? (
            <div
              className='inline-flex rounded-lg border border-stone-200 bg-stone-100 p-0.5'
              role='tablist'
              aria-label={t('producer.seriesRevenue.filterLanguageAria', 'Filter by language')}
            >
              <button
                type='button'
                role='tab'
                aria-selected={selectedLang === 'all'}
                onClick={() => handleLanguageChange('all')}
                className={cn(
                  'px-3 py-1.5 rounded-md text-xs font-medium transition-colors',
                  selectedLang === 'all'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900',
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
                    role='tab'
                    aria-selected={isSel}
                    onClick={() => handleLanguageChange(code)}
                    className={cn(
                      'px-3 py-1.5 rounded-md text-xs font-medium transition-colors',
                      isSel
                        ? 'bg-white text-stone-900 shadow-xs'
                        : 'text-stone-600 hover:text-stone-900',
                    )}
                  >
                    {getLanguageToken(code).label}
                  </button>
                );
              })}
            </div>
          ) : undefined
        }
      />

      <div className='py-6 flex flex-col flex-1 overflow-y-auto max-w-[1640px] mx-auto w-full px-4 sm:px-6 lg:px-8 space-y-6'>
        {loading && (
          <div className='space-y-4 animate-pulse'>
            <div className='grid grid-cols-1 sm:grid-cols-3 gap-4'>
              <div className='h-28 rounded-xl bg-stone-200/70' />
              <div className='h-28 rounded-xl bg-stone-200/70' />
              <div className='h-28 rounded-xl bg-stone-200/70' />
            </div>
            <div className='h-64 rounded-xl bg-stone-200/70' />
          </div>
        )}

        {error && <Alert tone='danger'>{error}</Alert>}

        {!loading && !error && publishedChapters.length === 0 && chapters.length > 0 && (
          <EmptyState
            icon={<BookOpen className='w-6 h-6 text-stone-400' />}
            title={t('producer.seriesRevenue.emptyPublished', 'Chưa có chương phát hành.')}
            description={t(
              'producer.seriesRevenue.emptyPublishedDesc',
              'Chưa có chương nào trong series này được phát hành để tạo doanh thu.',
            )}
          />
        )}

        {!loading && !error && (publishedChapters.length > 0 || chapters.length === 0) && (
          <div className='space-y-6' id='view-series-revenue'>
            {/* 3 KPI Cards */}
            <div className='grid grid-cols-1 sm:grid-cols-3 gap-4 items-stretch'>
              {/* Card 1: Doanh thu */}
              <div className='p-4 rounded-xl bg-white border border-stone-200/90 shadow-xs flex flex-col justify-between gap-2'>
                <div className='flex items-center justify-between text-stone-500 text-xs font-semibold'>
                  <span>{kpiRevenueTitle}</span>
                  <TrendingUp className='w-4 h-4 text-orange-600' aria-hidden='true' />
                </div>
                <div className='text-2xl font-bold text-stone-900 font-mono'>
                  {seriesRevenue?.totalRevenueVnd != null
                    ? formatVnd(seriesRevenue.totalRevenueVnd)
                    : '—'}
                </div>
                <div className='text-xs pt-2 border-t border-stone-100 text-stone-500'>
                  {seriesRevenue?.totalRevenueVnd == null
                    ? t('producer.seriesRevenue.notConnected', 'Chưa kết nối cổng thanh toán')
                    : t('producer.seriesRevenue.subtitle', 'Doanh thu series')}
                </div>
              </div>

              {/* Card 2: Lượt đọc */}
              <div className='p-4 rounded-xl bg-white border border-stone-200/90 shadow-xs flex flex-col justify-between gap-2'>
                <div className='flex items-center justify-between text-stone-500 text-xs font-semibold'>
                  <span>{kpiReadsTitle}</span>
                  <Eye className='w-4 h-4 text-emerald-600' aria-hidden='true' />
                </div>
                <div className='flex items-baseline gap-2'>
                  <span className='text-2xl font-bold text-stone-900 font-mono tabular-nums'>
                    {seriesRevenue?.totalReads != null
                      ? fmt(seriesRevenue.totalReads)
                      : totalViews != null
                        ? fmt(totalViews)
                        : '—'}
                  </span>
                </div>
                <div className='text-xs pt-2 border-t border-stone-100 text-stone-500 flex items-center gap-1.5'>
                  <Users className='w-3.5 h-3.5 text-stone-400' aria-hidden='true' />
                  <span>
                    {uniqueReaders != null
                      ? t(
                          'producer.seriesRevenue.uniqueReadersCount',
                          { count: fmt(uniqueReaders) },
                          '{count} độc giả riêng biệt',
                        )
                      : t('producer.seriesRevenue.onlineReads', 'Lượt đọc trực tuyến')}
                  </span>
                </div>
              </div>

              {/* Card 3: TB / chương */}
              <div className='p-4 rounded-xl bg-white border border-stone-200/90 shadow-xs flex flex-col justify-between gap-2'>
                <div className='flex items-center justify-between text-stone-500 text-xs font-semibold'>
                  <span>{t('producer.seriesRevenue.kpiAvg', 'TB / chương')}</span>
                  <BookOpen className='w-4 h-4 text-blue-600' aria-hidden='true' />
                </div>
                <div className='text-2xl font-bold text-stone-900 font-mono'>
                  {publishedChapters.length > 0 && seriesRevenue?.totalRevenueVnd != null
                    ? formatVnd(
                        Math.round(seriesRevenue.totalRevenueVnd / publishedChapters.length),
                      )
                    : '—'}
                </div>
                <div className='text-xs pt-2 border-t border-stone-100 text-stone-500'>
                  {t(
                    'producer.seriesRevenue.publishedChaptersCount',
                    { count: publishedChapters.length },
                    '{count} chương phát hành',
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
                      '{count} ngôn ngữ',
                    )}
                  </Badge>
                }
              />
              <div className='p-5 space-y-4'>
                {/* Horizontal progress ratio bar */}
                <div className='w-full h-3 bg-stone-100 rounded-full overflow-hidden flex'>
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
                    <thead className='bg-stone-50/80 border-b border-stone-200 text-stone-600 uppercase tracking-wide font-semibold'>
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
                    <tbody className='divide-y divide-stone-100 text-stone-800'>
                      {languageBreakdown.map((item) => {
                        const token = getLanguageToken(item.code);
                        const isOriginal = item.code === (series?.originalLanguage || 'vi');
                        return (
                          <tr key={item.code} className='hover:bg-stone-50/60 transition-colors'>
                            <td className='py-3 px-4'>
                              <div className='flex items-center gap-2'>
                                <span
                                  className={cn(
                                    'w-2.5 h-2.5 rounded-full inline-block',
                                    token.bgClass,
                                  )}
                                />
                                <span className='font-semibold text-stone-900'>{token.label}</span>
                                <span className='text-stone-400 font-mono'>({token.code})</span>
                                {isOriginal && (
                                  <Badge tone='info'>
                                    {t('producer.seriesRevenue.originalBadge', 'gốc')}
                                  </Badge>
                                )}
                              </div>
                            </td>
                            <td className='py-3 px-4 text-right font-mono font-medium'>
                              {item.revenueVnd > 0 ? formatVnd(item.revenueVnd) : '—'}
                            </td>
                            <td className='py-3 px-4 text-right font-mono text-stone-600'>
                              {item.reads > 0 ? fmt(item.reads) : '—'}
                            </td>
                            <td className='py-3 px-4 text-right font-mono font-bold text-stone-800'>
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

            {/* Panel 2: Theo chương */}
            <Card>
              <CardHeader
                title={t('producer.seriesRevenue.byChapterTitle', 'Theo chương')}
                actions={
                  <Badge tone='neutral'>
                    {t(
                      'producer.seriesRevenue.chapterCount',
                      { count: seriesRevenue?.chapters?.length || chapters.length },
                      '{count} chương',
                    )}
                  </Badge>
                }
              />
              <div className='overflow-x-auto'>
                <table className='w-full text-left border-collapse text-xs min-w-[700px]'>
                  <thead className='bg-stone-50/80 border-b border-stone-200 text-stone-600 uppercase tracking-wide font-semibold'>
                    <tr>
                      <th className='py-3 px-4 min-w-[200px]'>
                        {t('producer.seriesRevenue.colChapter', 'Chương')}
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
                  <tbody className='divide-y divide-stone-100 text-stone-800'>
                    {!seriesRevenue?.chapters || seriesRevenue.chapters.length === 0
                      ? chapters.map((ch) => (
                          <tr key={ch.id} className='hover:bg-stone-50/60 transition-colors'>
                            <td className='py-3 px-4'>
                              <div className='font-bold text-stone-900'>
                                {formatChapterLabel(
                                  ch.chapterNumber,
                                  ch.title || t('producer.seriesRevenue.draftTitle', 'Bản thảo'),
                                )}
                              </div>
                            </td>
                            {languagesList.map((code) => (
                              <td key={code} className='py-3 px-4 text-right'>
                                <Badge tone='neutral'>{String(ch.status)}</Badge>
                              </td>
                            ))}
                            <td className='py-3 px-4 text-right font-mono text-stone-400'>—</td>
                          </tr>
                        ))
                      : seriesRevenue.chapters.map((ch) => {
                          const ratio =
                            maxChapterRevenue > 0
                              ? Math.round((ch.totalRevenueVnd / maxChapterRevenue) * 100)
                              : 0;

                          return (
                            <tr
                              key={ch.chapterId}
                              className='hover:bg-stone-50/60 transition-colors'
                            >
                              <td className='py-3 px-4'>
                                <div className='font-bold text-stone-900'>
                                  {formatChapterLabel(ch.chapterNumber, ch.title)}
                                </div>
                                {ch.releaseDate && (
                                  <div className='text-stone-400 text-xs'>{ch.releaseDate}</div>
                                )}
                              </td>
                              {languagesList.map((code) => {
                                const amount = ch.revenueByLanguage?.[code] || 0;
                                const editionStatus = ch.editionStatusByLanguage?.[code];

                                return (
                                  <td key={code} className='py-3 px-4 text-right font-mono'>
                                    {amount > 0 ? (
                                      <span className='font-medium text-stone-900'>
                                        {formatVnd(amount)}
                                      </span>
                                    ) : editionStatus && editionStatus !== 'None' ? (
                                      <Badge
                                        tone={
                                          editionStatus === 'Published'
                                            ? 'success'
                                            : editionStatus === 'Approved'
                                              ? 'success'
                                              : editionStatus === 'InTranslation'
                                                ? 'info'
                                                : 'neutral'
                                        }
                                      >
                                        {editionStatus === 'InTranslation'
                                          ? t(
                                              'producer.seriesRevenue.statusInTranslation',
                                              'Đang dịch',
                                            )
                                          : editionStatus === 'Approved'
                                            ? t('producer.seriesRevenue.statusApproved', 'Đã duyệt')
                                            : editionStatus === 'Published'
                                              ? t(
                                                  'producer.seriesRevenue.statusPublished',
                                                  'Đã phát hành',
                                                )
                                              : editionStatus}
                                      </Badge>
                                    ) : (
                                      <span className='text-stone-400'>—</span>
                                    )}
                                  </td>
                                );
                              })}
                              <td className='py-3 px-4 text-right'>
                                <div className='flex items-center justify-end gap-2'>
                                  <div className='w-16 h-1.5 bg-stone-100 rounded-full overflow-hidden'>
                                    <div
                                      className='h-full bg-orange-500 rounded-full'
                                      style={{ width: `${ratio}%` }}
                                    />
                                  </div>
                                  <span className='font-mono font-bold text-stone-900'>
                                    {formatVnd(ch.totalRevenueVnd)}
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
