import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookMarked,
  BookOpen,
  Briefcase,
  RefreshCw,
  Clock,
  CheckCircle2,
  AlertCircle,
  ChevronRight,
  Flame,
  Calendar,
  Layers,
  ArrowUpDown,
  X,
  Send,
} from 'lucide-react';
import {
  publisherService,
  PublisherSeriesListItemDto,
  PublisherWorkspaceDto,
} from '@/services/publisher.service';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { useTranslation } from '@/lib/i18n';
import { SearchInput, Spinner } from '@/shared/ui';

interface PublisherSeriesCatalogViewProps {
  onShowToast?: (title: string, desc: string) => void;
}

type FilterTab = 'all' | 'needs_review' | 'scheduled';
type SortOption = 'latest' | 'az';

export const PublisherSeriesCatalogView: React.FC<PublisherSeriesCatalogViewProps> = ({
  onShowToast,
}) => {
  const navigate = useNavigate();
  const { t, lang } = useTranslation('publisher');

  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string>('');
  const [sortBy, setSortBy] = useState<SortOption>('latest');
  const [seriesList, setSeriesList] = useState<PublisherSeriesListItemDto[]>([]);
  const [workspaces, setWorkspaces] = useState<PublisherWorkspaceDto[]>([]);
  const [loading, setLoading] = useState(true);

  // Load Workspaces for studio filter
  useEffect(() => {
    publisherService
      .getWorkspaces()
      .then((data) => setWorkspaces(data || []))
      .catch((err) => console.warn('Không thể tải danh sách Studio:', err));
  }, []);

  // Fetch Series
  const fetchSeries = useCallback(async () => {
    setLoading(true);
    try {
      const data = await publisherService.getSeries({
        filter: activeTab === 'all' ? undefined : activeTab,
        workspaceId: selectedWorkspaceId || undefined,
        search: searchQuery.trim() || undefined,
        sortBy: sortBy,
      });
      setSeriesList(data || []);
    } catch (err: any) {
      onShowToast?.(t('catalog.loadErrorTitle'), err.message || t('shared.serverConnectionError'));
    } finally {
      setLoading(false);
    }
  }, [activeTab, selectedWorkspaceId, searchQuery, sortBy, onShowToast, t]);

  useEffect(() => {
    fetchSeries();
  }, [fetchSeries]);

  // Total review counts for badges
  const pendingReviewCount = useMemo(() => {
    return seriesList.filter((s) => s.approvedChaptersCount > 0).length;
  }, [seriesList]);

  const totalApprovedChapters = useMemo(() => {
    return seriesList.reduce((acc, s) => acc + (s.approvedChaptersCount || 0), 0);
  }, [seriesList]);

  return (
    <div className='min-h-full bg-studio-paper p-4 sm:p-6 lg:p-8 space-y-6'>
      {/* Top Banner */}
      <div className='bg-studio-paper-card border border-studio-line rounded-2xl p-6 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4'>
        <div className='flex items-center gap-3.5'>
          <div className='w-12 h-12 rounded-2xl bg-studio-accent-soft border border-studio-accent-border text-studio-accent-text flex items-center justify-center shadow-xs shrink-0'>
            <BookMarked className='w-6 h-6' />
          </div>
          <div>
            <div className='flex items-center gap-2 flex-wrap'>
              <h1 className='text-xl sm:text-2xl font-serif font-bold text-studio-ink'>
                {t('catalog.title')}
              </h1>
              <span className='px-2.5 py-0.5 rounded-full bg-studio-accent-soft text-studio-accent-text border border-studio-accent-border text-xs font-mono font-bold'>
                PUBLISHER PORTAL
              </span>
            </div>
            <p className='text-xs text-studio-ink-muted mt-1'>{t('catalog.subtitle')}</p>
          </div>
        </div>

        <div className='flex items-center gap-2.5 flex-wrap'>
          <button
            type='button'
            onClick={fetchSeries}
            disabled={loading}
            className='px-3.5 py-2 bg-studio-paper-card border border-studio-line hover:bg-studio-paper text-xs font-semibold text-studio-ink-muted hover:text-studio-ink rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs'
          >
            {loading ? <Spinner size='sm' tone='current' /> : <RefreshCw className='w-3.5 h-3.5' />}
            <span>{t('shared.refresh')}</span>
          </button>
          <button
            type='button'
            onClick={() => navigate('/catalog')}
            className='px-3.5 py-2 bg-studio-paper-card border border-studio-line hover:bg-studio-paper text-xs font-semibold text-studio-ink-muted hover:text-studio-ink rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs'
          >
            <BookOpen className='w-3.5 h-3.5 text-studio-ink-subtle' />
            <span>{t('catalog.publicCatalog')}</span>
          </button>
        </div>
      </div>

      {/* Filter Tabs and Search Bar */}
      <div className='bg-studio-paper-card border border-studio-line rounded-2xl p-4 shadow-2xs space-y-4'>
        {/* Tabs */}
        <div className='flex items-center gap-2 border-b border-[#E7E2D7] pb-3 overflow-x-auto custom-scrollbar'>
          <button
            type='button'
            onClick={() => setActiveTab('all')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shrink-0 ${
              activeTab === 'all'
                ? 'bg-[#1C1917] text-white shadow-xs'
                : 'text-studio-ink-muted hover:bg-studio-paper hover:text-studio-ink'
            }`}
          >
            <Layers className='w-3.5 h-3.5' />
            <span>{t('catalog.tabAll')}</span>
          </button>

          <button
            type='button'
            onClick={() => setActiveTab('needs_review')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer shrink-0 ${
              activeTab === 'needs_review'
                ? 'bg-studio-accent-hover text-studio-accent-ink shadow-xs'
                : 'text-studio-accent-text bg-studio-accent-soft hover:bg-[#FED7AA] border border-studio-accent-border'
            }`}
          >
            <Flame className='w-3.5 h-3.5 text-amber-300' />
            <span>{t('catalog.tabNeedsReview')}</span>
            {totalApprovedChapters > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-xs font-mono font-bold ${
                  activeTab === 'needs_review'
                    ? 'bg-studio-paper-pure text-studio-accent-hover'
                    : 'bg-studio-accent-hover text-studio-accent-ink'
                }`}
              >
                {totalApprovedChapters}
              </span>
            )}
          </button>

          <button
            type='button'
            onClick={() => setActiveTab('scheduled')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shrink-0 ${
              activeTab === 'scheduled'
                ? 'bg-[#1C1917] text-white shadow-xs'
                : 'text-studio-ink-muted hover:bg-studio-paper hover:text-studio-ink'
            }`}
          >
            <Calendar className='w-3.5 h-3.5' />
            <span>{t('catalog.tabScheduled')}</span>
          </button>
        </div>

        {/* Search, Studio dropdown, Sort dropdown */}
        <div className='flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3'>
          <div className='flex flex-wrap items-center gap-3 flex-1'>
            {/* Search */}
            <SearchInput
              type='text'
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('catalog.searchPlaceholder')}
              clearLabel={t('common.clear')}
              onClear={() => setSearchQuery('')}
              className='flex-1 min-w-[220px]'
            />

            {/* Studio Filter */}
            <div className='flex items-center gap-1.5'>
              <Briefcase className='w-4 h-4 text-studio-accent-text shrink-0' />
              <select
                value={selectedWorkspaceId}
                onChange={(e) => setSelectedWorkspaceId(e.target.value)}
                className='text-xs font-medium bg-studio-paper-warm border border-studio-line rounded-xl px-3 py-2 text-studio-ink focus:outline-none focus:ring-2 focus:ring-studio-accent/30 cursor-pointer min-w-[170px]'
              >
                <option value=''>{t('desk.studioFilter')}</option>
                {workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {t('catalog.studioOption', { name: ws.name, count: ws.seriesCount })}
                  </option>
                ))}
              </select>
            </div>

            {/* Sort Dropdown */}
            <div className='flex items-center gap-1.5'>
              <ArrowUpDown className='w-4 h-4 text-studio-ink-subtle shrink-0' />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className='text-xs font-medium bg-studio-paper-warm border border-studio-line rounded-xl px-3 py-2 text-studio-ink focus:outline-none focus:ring-2 focus:ring-studio-accent/30 cursor-pointer min-w-[140px]'
              >
                <option value='latest'>{t('catalog.sortLatest')}</option>
                <option value='az'>{t('catalog.sortAZ')}</option>
              </select>
            </div>

            {(selectedWorkspaceId || searchQuery) && (
              <button
                type='button'
                onClick={() => {
                  setSelectedWorkspaceId('');
                  setSearchQuery('');
                }}
                className='px-2.5 py-1.5 rounded-xl border border-studio-line hover:bg-studio-track text-xs font-semibold text-studio-ink-muted flex items-center gap-1 transition-colors cursor-pointer'
              >
                <X className='w-3.5 h-3.5' />
                <span>{t('shared.clearFilter')}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Series Grid (2-column layout like Manga catalog) */}
      {loading ? (
        <div className='bg-studio-paper-card border border-studio-line rounded-2xl p-16 text-center text-studio-ink-muted space-y-3 shadow-2xs'>
          <Spinner size='xl' tone='brand' className='mx-auto' />
          <p className='text-xs font-semibold'>{t('catalog.loading')}</p>
        </div>
      ) : seriesList.length === 0 ? (
        <div className='bg-studio-paper-card border border-studio-line rounded-2xl p-16 text-center text-studio-ink-muted space-y-3 shadow-2xs'>
          <BookOpen className='w-10 h-10 text-studio-ink-faint mx-auto' />
          <div className='font-serif font-bold text-base text-studio-ink'>
            {t('catalog.emptyTitle')}
          </div>
          <p className='text-xs text-studio-ink-muted max-w-md mx-auto'>
            {activeTab === 'needs_review'
              ? t('catalog.emptyNeedsReview')
              : activeTab === 'scheduled'
                ? t('catalog.emptyScheduled')
                : t('catalog.emptyAll')}
          </p>
        </div>
      ) : (
        <div className='grid grid-cols-1 xl:grid-cols-2 gap-5'>
          {seriesList.map((s) => {
            const seriesTargetId = s.seriesId || s.id;
            const coverSrc = s.coverImageUrl || s.coverUrl;

            return (
              <div
                key={seriesTargetId}
                className='bg-studio-paper-card border border-studio-line rounded-2xl p-4 sm:p-5 shadow-2xs hover:shadow-soft-sm hover:border-studio-accent/50 transition-all flex flex-col sm:flex-row gap-4 sm:gap-5'
              >
                {/* Left: Vertical Cover Image (Aspect 3:4) */}
                <div
                  onClick={() => navigate(`/publisher/series/${seriesTargetId}`)}
                  className='w-full sm:w-[130px] md:w-[145px] shrink-0 cursor-pointer group'
                >
                  <div className='relative aspect-[3/4] rounded-xl overflow-hidden bg-studio-hover border border-studio-line-soft/80 shadow-2xs flex items-center justify-center'>
                    {coverSrc ? (
                      <AuthenticatedImage
                        src={coverSrc}
                        alt={s.title}
                        className='w-full h-full object-cover group-hover:scale-105 transition-transform duration-300'
                        fallback={
                          <div className='w-full h-full bg-gradient-to-br from-stone-200 to-stone-300 flex flex-col items-center justify-center p-2 text-studio-ink-subtle'>
                            <BookOpen className='w-8 h-8 opacity-40 mb-1' />
                            <span className='text-xs text-center font-bold font-serif line-clamp-2'>
                              {s.title}
                            </span>
                          </div>
                        }
                      />
                    ) : (
                      <div className='w-full h-full bg-gradient-to-br from-orange-50 via-stone-100 to-stone-200 flex flex-col items-center justify-center p-2 text-studio-ink-subtle group-hover:bg-orange-100/50 transition-colors'>
                        <BookOpen className='w-8 h-8 text-studio-accent-text/40 mb-1' />
                        <span className='text-xs text-center font-bold font-serif text-studio-ink-muted line-clamp-2'>
                          {s.title}
                        </span>
                      </div>
                    )}

                    {/* Floating Orange Badge if Chapters need review */}
                    {s.approvedChaptersCount > 0 && (
                      <div className='absolute top-2 left-2 z-10 px-2 py-0.5 rounded-md bg-studio-accent-hover text-studio-accent-ink font-bold text-xs tracking-wide shadow-md flex items-center gap-1 backdrop-blur-xs'>
                        <Clock className='w-3 h-3' />
                        <span>{t('catalog.pendingBadge', { count: s.approvedChaptersCount })}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right: Series Details */}
                <div className='flex-1 flex flex-col justify-between min-w-0 py-0.5 space-y-3'>
                  {/* Studio & Metadata */}
                  <div className='space-y-2'>
                    {/* Studio Pill */}
                    <div className='flex items-center justify-between gap-2 flex-wrap'>
                      <span className='px-2.5 py-1 rounded-md bg-studio-hover hover:bg-studio-track text-studio-ink font-sans font-semibold text-xs flex items-center gap-1.5 border border-studio-line-soft/80 transition-colors'>
                        <Briefcase className='w-3.5 h-3.5 text-studio-accent-text' />
                        <span>{s.workspaceName}</span>
                      </span>

                      <span className='px-2 py-0.5 rounded-full text-[10.5px] font-bold font-mono bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center gap-1'>
                        <span className='w-1.5 h-1.5 rounded-full bg-emerald-500' />
                        <span>{s.status === 'Ongoing' ? t('detail.ongoing') : s.status}</span>
                      </span>
                    </div>

                    {/* Title */}
                    <h2
                      onClick={() => navigate(`/publisher/series/${seriesTargetId}`)}
                      className='text-base sm:text-lg font-serif font-bold text-studio-ink hover:text-studio-accent-text cursor-pointer transition-colors line-clamp-1 leading-snug'
                      title={s.title}
                    >
                      {s.title}
                    </h2>

                    {/* Tags: Genres & Age Rating */}
                    <div className='flex items-center gap-1.5 flex-wrap'>
                      {s.genres && s.genres.length > 0 ? (
                        s.genres.map((g, idx) => (
                          <span
                            key={idx}
                            className='px-2 py-0.5 rounded bg-studio-hover text-studio-ink-muted text-[10.5px] font-medium border border-studio-line-soft/60'
                          >
                            {g}
                          </span>
                        ))
                      ) : (
                        <span className='px-2 py-0.5 rounded bg-studio-hover text-studio-ink-muted text-[10.5px] font-medium border border-studio-line-soft/60'>
                          {s.genre || 'Manga'}
                        </span>
                      )}

                      <span className='px-2 py-0.5 rounded bg-amber-50 text-amber-800 text-[10.5px] font-mono font-bold border border-amber-200'>
                        {s.ageRating || 'All'}
                      </span>
                    </div>

                    {/* Synopsis */}
                    {s.synopsis && (
                      <p className='text-xs text-studio-ink-muted line-clamp-2 leading-relaxed'>
                        {s.synopsis}
                      </p>
                    )}
                  </div>

                  {/* Chapter Stats and Latest Chapter Card */}
                  <div className='space-y-2 pt-1 border-t border-[#E7E2D7]'>
                    {/* Stats */}
                    <div className='flex items-center justify-between text-xs text-studio-ink-muted'>
                      <div className='flex items-center gap-1.5'>
                        <CheckCircle2 className='w-3.5 h-3.5 text-emerald-600' />
                        <span>{t('catalog.publishedLabel')}</span>
                        <strong className='text-studio-ink font-bold'>
                          {t('catalog.chapterCount', { count: s.publishedChaptersCount })}
                        </strong>
                      </div>

                      <div className='flex items-center gap-1.5'>
                        <Clock className='w-3.5 h-3.5 text-studio-accent-text' />
                        <span>{t('catalog.pendingLabel')}</span>
                        <strong
                          className={
                            s.approvedChaptersCount > 0
                              ? 'text-studio-accent-hover font-bold'
                              : 'text-studio-ink-muted font-semibold'
                          }
                        >
                          {t('catalog.chapterCount', { count: s.approvedChaptersCount })}
                        </strong>
                      </div>
                    </div>

                    {/* Latest Chapter Box */}
                    {s.latestChapter ? (
                      <div className='bg-studio-paper-warm border border-[#E7E2D7] rounded-xl px-3 py-2 flex items-center justify-between text-xs gap-2'>
                        <div className='flex items-center gap-2 min-w-0'>
                          <span className='font-mono font-bold text-studio-ink bg-studio-paper-pure border border-studio-line px-1.5 py-0.5 rounded text-xs shrink-0'>
                            #{s.latestChapter.chapterNumber}
                          </span>
                          <span className='font-medium text-studio-ink-muted truncate text-[11.5px]'>
                            {s.latestChapter.title || t('catalog.finalVersion')}
                          </span>
                          <span
                            className={`px-1.5 py-px rounded text-xs font-bold shrink-0 ${
                              s.latestChapter.status === 'ChapterApproved'
                                ? 'bg-orange-100 text-orange-800 border border-orange-200'
                                : s.latestChapter.status === 'HandedOffAndPublished'
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                  : 'bg-studio-track text-studio-ink-muted'
                            }`}
                          >
                            {s.latestChapter.status === 'ChapterApproved'
                              ? t('catalog.statusPending')
                              : s.latestChapter.status === 'HandedOffAndPublished'
                                ? t('catalog.statusPublished')
                                : s.latestChapter.status}
                          </span>
                        </div>
                        {s.latestChapter.updatedAt && (
                          <span className='text-[10.5px] text-studio-ink-faint shrink-0 font-mono'>
                            {new Date(s.latestChapter.updatedAt).toLocaleDateString(
                              lang === 'en' ? 'en-US' : 'vi-VN',
                            )}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className='text-xs text-studio-ink-faint italic py-1'>
                        {t('catalog.noChaptersYet')}
                      </div>
                    )}

                    {/* Navigate Button */}
                    <div className='flex justify-end pt-1'>
                      <button
                        type='button'
                        onClick={() => navigate(`/publisher/series/${seriesTargetId}`)}
                        className='px-3.5 py-1.5 bg-studio-hover hover:bg-studio-accent-soft hover:text-studio-accent-text border border-studio-line-soft hover:border-studio-accent-border text-xs font-semibold text-studio-ink-muted rounded-xl flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs group'
                      >
                        <span>{t('catalog.manageAndReview')}</span>
                        <ChevronRight className='w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform' />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
