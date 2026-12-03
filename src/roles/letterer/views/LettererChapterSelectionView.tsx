// src/roles/letterer/views/LettererChapterSelectionView.tsx
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Type,
  LayoutTemplate,
  ArrowRight,
  Search,
  LayoutGrid,
  List,
  ArrowUpDown,
  RotateCcw,
  BookOpen,
  FileText,
  Layers,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { PageContainer } from '@/shared/components/PageContainer';
import { PageHeader, StatusBadge } from '@/shared/ui';
import { chapterService, ChapterDto } from '@/services/chapter.service';
import { seriesService, SeriesDetailDto } from '@/services/series.service';
import { useTranslation } from '@/lib/i18n';
import { buildLettererDeskUrl } from '@/app/routePaths';

interface LettererChapterSelectionViewProps {
  onShowToast?: (title: string, desc: string) => void;
}

type StatusFilterType = 'all' | 'frozen' | 'in_progress' | 'approved';
type SortByType = 'chapter_asc' | 'chapter_desc' | 'newest' | 'oldest';
type ViewModeType = 'grid' | 'table';

const getOpenBlockReason = (
  chapter: ChapterDto,
  t: (key: string, params?: Record<string, string | number>) => string,
): string | null => {
  if (String(chapter.status) === 'PreProduction') {
    return t('production.lettering.chapterSelection.blockPreProduction');
  }
  if (!chapter.isScriptFrozen) {
    return t('production.lettering.chapterSelection.blockNotFrozen');
  }
  return null;
};

const isCompletedChapter = (chapter: ChapterDto): boolean =>
  ['ChapterApproved', 'HandedOffAndPublished'].includes(String(chapter.status));

export const LettererChapterSelectionView: React.FC<LettererChapterSelectionViewProps> = ({
  onShowToast,
}) => {
  const { t } = useTranslation();
  const { workspaceId, seriesId } = useParams<{ workspaceId: string; seriesId: string }>();
  const navigate = useNavigate();

  const [seriesDetail, setSeriesDetail] = useState<SeriesDetailDto | null>(null);
  const [chapters, setChapters] = useState<ChapterDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Search, Filter, Sort, View Mode
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilterType>('all');
  const [sortBy, setSortBy] = useState<SortByType>('chapter_asc');
  const [viewMode, setViewMode] = useState<ViewModeType>('grid');

  const loadData = useCallback(async () => {
    if (!seriesId) return;
    setLoading(true);
    setError(null);
    try {
      const [seriesRes, chaptersRes] = await Promise.all([
        seriesService.getSeriesById(seriesId).catch(() => null),
        chapterService.getChaptersBySeries(seriesId, 1, 100).catch(() => ({ items: [], total: 0 })),
      ]);

      if (seriesRes) setSeriesDetail(seriesRes);
      setChapters(chaptersRes.items || []);
    } catch (err: any) {
      const msg = err.message || t('production.lettering.chapterSelection.loadError');
      setError(msg);
      onShowToast?.(t('production.lettering.chapterSelection.loadErrorTitle'), msg);
    } finally {
      setLoading(false);
    }
  }, [seriesId, onShowToast, t]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Quick stats
  const stats = useMemo(() => {
    const total = chapters.length;
    const frozen = chapters.filter((c) => !!c.isScriptFrozen).length;
    const approved = chapters.filter(isCompletedChapter).length;
    const inProgress = chapters.filter((c) => !c.isScriptFrozen && !isCompletedChapter(c)).length;
    return { total, frozen, approved, inProgress };
  }, [chapters]);

  // Filter & Sort
  const filteredChapters = useMemo(() => {
    let list = [...chapters];

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const chapterWord = t('production.lettering.chapterSelection.chapterWord').toLowerCase();
      list = list.filter((chap) => {
        const matchNum =
          String(chap.chapterNumber).includes(q) ||
          `${chapterWord} ${chap.chapterNumber}`.includes(q);
        const matchTitle = (chap.title || '').toLowerCase().includes(q);
        const matchOutline = (chap.outline || '').toLowerCase().includes(q);
        return matchNum || matchTitle || matchOutline;
      });
    }

    if (statusFilter === 'frozen') {
      list = list.filter((c) => !!c.isScriptFrozen);
    } else if (statusFilter === 'in_progress') {
      list = list.filter((c) => !c.isScriptFrozen && !isCompletedChapter(c));
    } else if (statusFilter === 'approved') {
      list = list.filter(isCompletedChapter);
    }

    list.sort((a, b) => {
      if (sortBy === 'chapter_asc') return a.chapterNumber - b.chapterNumber;
      if (sortBy === 'chapter_desc') return b.chapterNumber - a.chapterNumber;
      const dateA = new Date(a.createdAt || 0).getTime();
      const dateB = new Date(b.createdAt || 0).getTime();
      return sortBy === 'newest' ? dateB - dateA : dateA - dateB;
    });

    return list;
  }, [chapters, searchQuery, statusFilter, sortBy, t]);

  const seriesTitle =
    seriesDetail?.title || t('production.lettering.chapterSelection.defaultSeriesTitle');

  const handleSelectChapter = (chapter: ChapterDto) => {
    if (!workspaceId || !seriesId) return;
    const blockReason = getOpenBlockReason(chapter, t);
    if (blockReason) {
      onShowToast?.(t('production.lettering.chapterSelection.cannotOpenTitle'), blockReason);
      return;
    }
    navigate(buildLettererDeskUrl(workspaceId, seriesId, { chapterId: chapter.id }));
  };

  const getStatusBadge = (chapter: ChapterDto) => {
    const status = String(chapter.status);
    if (status === 'ChapterApproved' || status === 'HandedOffAndPublished') {
      return (
        <StatusBadge
          kind='chapter'
          status={status}
          label={
            status === 'ChapterApproved'
              ? t('production.lettering.chapterSelection.statusApproved')
              : t('production.lettering.chapterSelection.statusPublishedFull')
          }
        />
      );
    }
    if (chapter.isScriptFrozen) {
      return (
        <StatusBadge
          kind='script'
          status='Frozen'
          label={t('production.lettering.chapterSelection.statusFrozen')}
        />
      );
    }
    const label =
      status === 'PreProduction'
        ? t('production.lettering.chapterSelection.statusPreProduction')
        : t('production.lettering.chapterSelection.statusInProduction');
    return <StatusBadge kind='chapter' status={status || 'InProduction'} label={label} />;
  };

  return (
    <PageContainer
      data-testid='letterer-chapter-selection-view'
      className='space-y-6 py-6 text-studio-ink font-sans'
    >
      {/* 1. TOP-BAR: TIÊU ĐỀ & THỐNG KÊ NHANH */}
      <PageHeader
        icon={<Type className='w-5 h-5' />}
        eyebrow={t('production.lettering.chapterSelection.eyebrow')}
        title={t('production.lettering.chapterSelection.heading', { series: seriesTitle })}
        description={
          <span>
            <strong className='text-studio-ink font-semibold'>
              {t('production.lettering.chapterSelection.subHeadingStrong')}
            </strong>{' '}
            {t('production.lettering.chapterSelection.subHeadingDesc')}
          </span>
        }
        actions={
          <div className='flex items-center gap-3 flex-wrap shrink-0'>
            <div
              data-testid='letterer-stats-total'
              className='bg-studio-paper-pure border border-head-line rounded-xl px-4 py-2.5 shadow-2xs min-w-[100px]'
            >
              <div className='text-xs uppercase font-bold tracking-wider text-studio-ink-subtle'>
                {t('production.lettering.chapterSelection.statsTotal')}
              </div>
              <div className='text-xl font-black text-studio-ink mt-0.5'>{stats.total}</div>
            </div>

            <div
              data-testid='letterer-stats-progress'
              className='bg-amber-50/70 border border-amber-200/80 rounded-xl px-4 py-2.5 shadow-2xs min-w-[100px]'
            >
              <div className='text-xs uppercase font-bold tracking-wider text-amber-800'>
                {t('production.lettering.chapterSelection.statsInProgress')}
              </div>
              <div className='text-xl font-black text-amber-900 mt-0.5'>{stats.inProgress}</div>
            </div>

            <div
              data-testid='letterer-stats-frozen'
              className='bg-indigo-50/70 border border-indigo-200/80 rounded-xl px-4 py-2.5 shadow-2xs min-w-[100px]'
            >
              <div className='text-xs uppercase font-bold tracking-wider text-indigo-800'>
                {t('production.lettering.chapterSelection.statsFrozen')}
              </div>
              <div className='text-xl font-black text-indigo-900 mt-0.5'>{stats.frozen}</div>
            </div>
          </div>
        }
      />

      {/* 2. THANH CÔNG CỤ TÌM KIẾM, BỘ LỌC VÀ CHUYỂN DẠNG HIỂN THỊ */}
      <div className='flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-studio-paper-pure p-3.5 rounded-2xl border border-studio-line-soft/80 shadow-2xs'>
        <div className='flex-1 flex items-center gap-2.5 bg-studio-paper-pure border border-head-line rounded-xl px-3.5 py-2 focus-within:border-studio-accent-dark focus-within:ring-2 focus-within:ring-[#C2410C]/15 transition-all shadow-inner'>
          <Search className='w-4 h-4 text-studio-ink-subtle shrink-0' />
          <input
            type='text'
            data-testid='letterer-chapter-search-input'
            placeholder={t('production.lettering.chapterSelection.searchPlaceholder')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className='w-full bg-transparent text-xs text-studio-ink placeholder:text-studio-ink-faint outline-none'
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className='text-studio-ink-subtle hover:text-studio-ink text-xs font-bold px-1 cursor-pointer'
            >
              ✕
            </button>
          )}
        </div>

        <div className='flex items-center gap-2 flex-wrap'>
          <div className='flex items-center bg-studio-paper p-1 rounded-xl border border-head-line text-xs'>
            {(
              [
                { id: 'all', label: t('production.lettering.chapterSelection.filterAll') },
                { id: 'frozen', label: t('production.lettering.chapterSelection.filterFrozen') },
                {
                  id: 'in_progress',
                  label: t('production.lettering.chapterSelection.filterInProgress'),
                },
                {
                  id: 'approved',
                  label: t('production.lettering.chapterSelection.filterApproved'),
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-studio-paper-pure text-studio-accent-text font-bold shadow-2xs'
                    : 'text-studio-ink-muted hover:text-studio-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className='flex items-center gap-1.5 bg-studio-paper-pure px-3 py-1.5 rounded-xl border border-head-line text-xs'>
            <ArrowUpDown className='w-3.5 h-3.5 text-studio-ink-subtle' />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortByType)}
              className='bg-transparent text-xs font-medium text-studio-ink outline-none cursor-pointer'
            >
              <option value='chapter_asc'>
                {t('production.lettering.chapterSelection.sortChapterAsc')}
              </option>
              <option value='chapter_desc'>
                {t('production.lettering.chapterSelection.sortChapterDesc')}
              </option>
              <option value='newest'>
                {t('production.lettering.chapterSelection.sortNewest')}
              </option>
              <option value='oldest'>
                {t('production.lettering.chapterSelection.sortOldest')}
              </option>
            </select>
          </div>

          <div className='flex items-center bg-studio-paper p-1 rounded-xl border border-head-line'>
            <button
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-studio-paper-pure text-studio-accent-text shadow-2xs'
                  : 'text-studio-ink-subtle hover:text-studio-ink'
              }`}
              title={t('production.lettering.chapterSelection.viewGridTitle')}
            >
              <LayoutGrid className='w-4 h-4' />
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-studio-paper-pure text-studio-accent-text shadow-2xs'
                  : 'text-studio-ink-subtle hover:text-studio-ink'
              }`}
              title={t('production.lettering.chapterSelection.viewTableTitle')}
            >
              <List className='w-4 h-4' />
            </button>
          </div>

          <button
            onClick={loadData}
            disabled={loading}
            className='p-2 rounded-xl bg-studio-paper-pure hover:bg-studio-paper-warm border border-head-line text-studio-ink-muted hover:text-studio-ink transition-colors shadow-2xs cursor-pointer'
            title={t('production.lettering.chapterSelection.reloadTitle')}
          >
            <RotateCcw
              className={`w-4 h-4 ${loading ? 'animate-spin text-studio-accent-text' : ''}`}
            />
          </button>
        </div>
      </div>

      {/* 3. NỘI DUNG CHÍNH: DANH SÁCH CHƯƠNG */}
      {loading ? (
        <div className='bg-studio-paper-pure rounded-2xl border border-head-line p-16 flex flex-col items-center justify-center gap-3 shadow-xs'>
          <Loader2 className='w-8 h-8 text-studio-accent-text animate-spin' />
          <span className='text-xs font-semibold text-studio-ink-subtle'>
            {t('production.lettering.chapterSelection.loading')}
          </span>
        </div>
      ) : error ? (
        <div className='bg-red-50 border border-red-200 rounded-2xl p-8 flex flex-col items-center text-center gap-3'>
          <AlertCircle className='w-8 h-8 text-red-600' />
          <p className='text-sm font-bold text-red-900'>{error}</p>
          <button
            onClick={loadData}
            className='px-4 py-2 bg-studio-paper-pure border border-red-300 rounded-xl text-xs font-bold text-red-700 hover:bg-red-50 shadow-xs cursor-pointer'
          >
            {t('production.lettering.chapterSelection.retry')}
          </button>
        </div>
      ) : filteredChapters.length === 0 ? (
        <div className='bg-head-wash rounded-2xl border border-dashed border-head-line p-12 text-center flex flex-col items-center gap-3'>
          <div className='w-12 h-12 rounded-2xl bg-studio-accent-soft border border-studio-accent/30 flex items-center justify-center text-studio-accent-text'>
            <Type className='w-6 h-6' />
          </div>
          <h3 className='text-sm font-bold font-serif text-studio-ink'>
            {searchQuery || statusFilter !== 'all'
              ? t('production.lettering.chapterSelection.emptyFilteredTitle')
              : t('production.lettering.chapterSelection.emptySeriesTitle')}
          </h3>
          <p className='text-xs text-studio-ink-subtle max-w-sm'>
            {searchQuery || statusFilter !== 'all'
              ? t('production.lettering.chapterSelection.emptyFilteredDesc')
              : t('production.lettering.chapterSelection.emptySeriesDesc')}
          </p>
        </div>
      ) : viewMode === 'grid' ? (
        <div className='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4'>
          {filteredChapters.map((chap) => {
            const blockReason = getOpenBlockReason(chap, t);
            return (
              <div
                key={chap.id}
                data-testid={`letterer-chapter-card-${chap.chapterNumber}`}
                onClick={() => !blockReason && handleSelectChapter(chap)}
                aria-disabled={blockReason ? 'true' : undefined}
                title={blockReason || undefined}
                className={`group bg-studio-paper-pure border border-studio-line-soft/80 rounded-2xl p-5 shadow-2xs transition-all duration-200 flex flex-col justify-between gap-4 ${
                  blockReason
                    ? 'cursor-not-allowed opacity-70'
                    : 'hover:border-studio-accent/60 hover:shadow-md cursor-pointer'
                }`}
              >
                <div className='space-y-3'>
                  <div className='flex items-center justify-between gap-2 flex-wrap'>
                    <span className='font-mono text-xs font-black px-2.5 py-1 rounded-lg bg-studio-paper-warm border border-studio-line-soft text-studio-ink group-hover:border-studio-accent/50 transition-colors'>
                      {t('production.lettering.chapterSelection.chapterBadge', {
                        number: chap.chapterNumber,
                      })}
                    </span>
                    {getStatusBadge(chap)}
                  </div>

                  <div>
                    <h3 className='text-sm font-bold font-serif text-studio-ink group-hover:text-studio-accent-text transition-colors line-clamp-2 leading-snug'>
                      {chap.title ||
                        t('production.lettering.chapterSelection.chapterNumber', {
                          number: chap.chapterNumber,
                        })}
                    </h3>
                    {chap.outline && (
                      <p className='text-xs text-studio-ink-muted line-clamp-3 mt-1.5 leading-relaxed bg-studio-paper-warm p-2.5 rounded-xl border border-[#EBE7DF]'>
                        {chap.outline}
                      </p>
                    )}
                  </div>
                </div>

                <div className='pt-3 border-t border-[#EBE7DF] flex items-center justify-between text-xs text-studio-ink-subtle'>
                  <span className='flex items-center gap-1 font-mono text-xs'>
                    <Type className='w-3 h-3 text-studio-accent-text' />
                    <span>{t('production.lettering.chapterSelection.cardTag')}</span>
                  </span>
                  <span className='flex items-center gap-1 text-studio-accent-text font-bold group-hover:translate-x-0.5 transition-transform'>
                    <span>{t('production.lettering.chapterSelection.enterDesk')}</span>
                    <ArrowRight className='w-3.5 h-3.5' />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className='bg-studio-paper-pure rounded-2xl border border-head-line shadow-2xs overflow-hidden'>
          <table className='w-full text-left text-xs'>
            <thead className='bg-head-wash border-b border-head-line text-kraft-ink font-bold uppercase tracking-wider text-xs'>
              <tr>
                <th className='py-3 px-4'>
                  {t('production.lettering.chapterSelection.colChapter')}
                </th>
                <th className='py-3 px-4'>{t('production.lettering.chapterSelection.colTitle')}</th>
                <th className='py-3 px-4'>
                  {t('production.lettering.chapterSelection.colStatus')}
                </th>
                <th className='py-3 px-4 text-right'>
                  {t('production.lettering.chapterSelection.colAction')}
                </th>
              </tr>
            </thead>
            <tbody className='divide-y divide-head-line text-studio-ink'>
              {filteredChapters.map((chap) => {
                const blockReason = getOpenBlockReason(chap, t);
                return (
                  <tr
                    key={chap.id}
                    onClick={() => !blockReason && handleSelectChapter(chap)}
                    aria-disabled={blockReason ? 'true' : undefined}
                    title={blockReason || undefined}
                    className={`transition-colors group ${
                      blockReason
                        ? 'cursor-not-allowed opacity-70'
                        : 'hover:bg-[#FFF8F2] cursor-pointer'
                    }`}
                  >
                    <td className='py-3 px-4 font-mono font-bold text-studio-accent-text'>
                      {t('production.lettering.chapterSelection.chapterNumber', {
                        number: chap.chapterNumber,
                      })}
                    </td>
                    <td className='py-3 px-4 font-bold font-serif max-w-md truncate group-hover:text-studio-accent-text'>
                      {chap.title ||
                        t('production.lettering.chapterSelection.chapterNumber', {
                          number: chap.chapterNumber,
                        })}
                    </td>
                    <td className='py-3 px-4'>{getStatusBadge(chap)}</td>
                    <td className='py-3 px-4 text-right'>
                      <button
                        type='button'
                        disabled={Boolean(blockReason)}
                        title={blockReason || undefined}
                        className='inline-flex items-center gap-1 text-xs font-bold text-studio-accent-text group-hover:underline disabled:cursor-not-allowed disabled:text-studio-ink-faint disabled:no-underline'
                      >
                        <span>{t('production.lettering.chapterSelection.openDesk')}</span>
                        <ArrowRight className='w-3.5 h-3.5' />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </PageContainer>
  );
};
