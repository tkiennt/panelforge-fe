import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { publisherPaths } from '../lib/publisherPaths';
import {
  BookMarked,
  BookOpen,
  Briefcase,
  ArrowLeft,
  RefreshCw,
  Clock,
  CheckCircle2,
  Calendar,
  Layers,
  FileText,
  User,
  Sparkles,
  Send,
  RotateCcw,
  History,
  FileStack,
  Lock,
  Tag,
  Shield,
  X,
  Filter,
} from 'lucide-react';
import {
  publisherService,
  PublisherSeriesDetailDto,
  PublisherManagedChapterDto,
} from '@/services/publisher.service';
import { bibleService, SeriesBibleDto, BibleEntryDto } from '@/services/bible.service';
import { seriesService } from '@/services/series.service';
import {
  CONTENT_LANGUAGES,
  monetizationService,
  type ChapterManageDto,
  type ContentLanguage,
} from '@/services/payment.service';
import {
  MultilingualPublishingMatrix,
  type SeriesPublishingTab,
} from '../components/MultilingualPublishingMatrix';
import { formatContentLanguageName, orderReleaseLanguages } from '@/shared/lib/multilingual';
import { PublishScheduleModal } from '../modals/PublishScheduleModal';
import { ChapterReviewsModal } from '@/shared/modals/ChapterReviewsModal';
import { ChapterProvenanceModal } from '@/shared/features/provenance/ChapterProvenanceModal';
import { ChapterReaderModal } from '@/shared/modals/ChapterReaderModal';
import { ChapterPriceBadge } from '@/shared/components/ChapterPriceBadge';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { useTranslation } from '@/lib/i18n';
import { Badge, Modal, Spinner } from '@/shared/ui';

interface PublisherSeriesDetailViewProps {
  onShowToast?: (title: string, desc: string) => void;
  /** `pricing` cho màn "Ấn bản & giá" của series; mặc định ma trận xuất bản (Tổng quan series). */
  initialTab?: SeriesPublishingTab;
}

type ChapterTab = 'all' | 'approved' | 'published';

export const PublisherSeriesDetailView: React.FC<PublisherSeriesDetailViewProps> = ({
  onShowToast,
  initialTab = 'matrix',
}) => {
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();
  const navigate = useNavigate();
  const { t, lang } = useTranslation('publisher');

  const [detail, setDetail] = useState<PublisherSeriesDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [workspaceTab, setWorkspaceTab] = useState<SeriesPublishingTab>(initialTab);
  const [activeTab, setActiveTab] = useState<ChapterTab>('all');
  const [originalLanguage, setOriginalLanguage] = useState<ContentLanguage>('vi');
  const [releaseLanguages, setReleaseLanguages] = useState<ContentLanguage[]>([
    ...CONTENT_LANGUAGES,
  ]);
  const [languageFilter, setLanguageFilter] = useState<string>('all');
  const [manageByChapterId, setManageByChapterId] = useState<Record<string, ChapterManageDto>>({});
  const [loadingEditions, setLoadingEditions] = useState(false);

  // Modals state for chapters
  const [publishingChapter, setPublishingChapter] = useState<PublisherManagedChapterDto | null>(
    null,
  );
  const [reviewingChapter, setReviewingChapter] = useState<PublisherManagedChapterDto | null>(null);
  const [readingChapter, setReadingChapter] = useState<PublisherManagedChapterDto | null>(null);
  const [snapshotChapter, setSnapshotChapter] = useState<PublisherManagedChapterDto | null>(null);

  // Series Bible Modal state
  const [isBibleOpen, setIsBibleOpen] = useState(false);
  const [bibleData, setBibleData] = useState<SeriesBibleDto | null>(null);
  const [bibleLoading, setBibleLoading] = useState(false);
  const [bibleCategoryFilter, setBibleCategoryFilter] = useState<string>('all');

  // Fetch Series Details + Series Language Configuration + Per-Chapter Editions
  const fetchDetail = useCallback(async () => {
    if (!seriesId) return;
    setLoading(true);
    try {
      const [data, seriesMeta] = await Promise.all([
        publisherService.getSeriesDetail(seriesId),
        seriesService.getSeriesById(seriesId).catch(() => null),
      ]);
      setDetail(data);
      const orig = (seriesMeta?.originalLanguage || 'vi').toLowerCase() as ContentLanguage;
      setOriginalLanguage(orig);
      const rel = orderReleaseLanguages(
        seriesMeta?.releaseLanguages?.length ? seriesMeta.releaseLanguages : [...CONTENT_LANGUAGES],
        orig,
      );
      setReleaseLanguages(rel.length > 0 ? rel : [...CONTENT_LANGUAGES]);

      // Load real per-edition status & pricing for handed-off chapters
      const relevant = (data?.chapters || []).filter(
        (c) =>
          c.status === 'ChapterApproved' ||
          (c.status as any) === 'Approved' ||
          c.status === 'HandedOffAndPublished' ||
          (c.status as any) === 'Published',
      );
      if (relevant.length > 0) {
        setLoadingEditions(true);
        const results = await Promise.all(
          relevant.map((c) =>
            monetizationService
              .getChapterManage(c.chapterId)
              .then((m) => [c.chapterId, m] as const)
              .catch(() => null),
          ),
        );
        const map: Record<string, ChapterManageDto> = {};
        results.forEach((entry) => {
          if (entry) map[entry[0]] = entry[1];
        });
        setManageByChapterId(map);
        setLoadingEditions(false);
      } else {
        setManageByChapterId({});
      }
    } catch (err: any) {
      onShowToast?.(t('shared.errorTitle'), err.message || t('detail.loadError'));
    } finally {
      setLoading(false);
    }
  }, [seriesId, onShowToast, t]);

  useEffect(() => {
    fetchDetail();
  }, [fetchDetail]);

  // Load Series Bible
  const handleOpenBible = async () => {
    if (!seriesId) return;
    setIsBibleOpen(true);
    if (bibleData) return;
    setBibleLoading(true);
    try {
      const data = await bibleService.getSeriesBible(seriesId);
      setBibleData(data);
    } catch (err: any) {
      onShowToast?.('Series Bible', err.message || t('detail.bibleLoadError'));
    } finally {
      setBibleLoading(false);
    }
  };

  // Filtered chapters list
  const handedOffChapters = useMemo(() => {
    if (!detail?.chapters) return [];
    return detail.chapters.filter(
      (c) =>
        c.status === 'ChapterApproved' ||
        (c.status as any) === 'Approved' ||
        c.status === 'HandedOffAndPublished' ||
        (c.status as any) === 'Published',
    );
  }, [detail]);

  const filteredChapters = useMemo(() => {
    if (activeTab === 'approved') {
      return handedOffChapters.filter(
        (c) => c.status === 'ChapterApproved' || (c.status as any) === 'Approved',
      );
    }
    if (activeTab === 'published') {
      return handedOffChapters.filter(
        (c) => c.status === 'HandedOffAndPublished' || (c.status as any) === 'Published',
      );
    }
    return handedOffChapters;
  }, [handedOffChapters, activeTab]);

  const approvedCount = useMemo(() => {
    return (
      handedOffChapters.filter(
        (c) => c.status === 'ChapterApproved' || (c.status as any) === 'Approved',
      ).length || 0
    );
  }, [handedOffChapters]);

  const publishedCount = useMemo(() => {
    return (
      handedOffChapters.filter(
        (c) => c.status === 'HandedOffAndPublished' || (c.status as any) === 'Published',
      ).length || 0
    );
  }, [handedOffChapters]);

  // Filtered Bible entries
  const filteredBibleEntries = useMemo(() => {
    if (!bibleData?.entries) return [];
    if (bibleCategoryFilter === 'all') return bibleData.entries;
    return bibleData.entries.filter((e) => String(e.category) === bibleCategoryFilter);
  }, [bibleData, bibleCategoryFilter]);

  if (loading) {
    return (
      <div className='min-h-full bg-studio-paper p-12 flex flex-col items-center justify-center space-y-3'>
        <Spinner size='xl' tone='brand' />
        <p className='text-xs font-semibold text-studio-ink-muted'>{t('detail.loading')}</p>
      </div>
    );
  }

  if (!detail) {
    return (
      <div className='min-h-full bg-studio-paper p-12 text-center space-y-4'>
        <BookOpen className='w-10 h-10 text-studio-ink-faint mx-auto' />
        <p className='text-studio-ink-muted font-serif font-bold text-base'>
          {t('detail.notFound')}
        </p>
        <button
          onClick={() => navigate(publisherPaths.overview(workspaceId))}
          className='px-4 py-2 bg-stone-900 text-white text-xs font-semibold rounded-xl hover:bg-stone-800 transition-colors'
        >
          {t('publisher.detail.backToSeries')}
        </button>
      </div>
    );
  }

  const coverSrc = detail.coverImageUrl || detail.coverUrl;

  return (
    <div className='min-h-full bg-studio-paper p-4 sm:p-6 lg:p-8 space-y-6'>
      {/* Top Navigation Bar */}
      <div className='flex items-center justify-between gap-4'>
        <button
          type='button'
          onClick={() => navigate(publisherPaths.overview(workspaceId))}
          className='px-3.5 py-1.5 bg-studio-paper-card border border-studio-line hover:bg-studio-paper text-xs font-semibold text-studio-ink-muted rounded-xl flex items-center gap-2 transition-colors cursor-pointer shadow-2xs'
        >
          <ArrowLeft className='w-4 h-4' />
          <span>{t('publisher.detail.backToSeries', 'Danh sách bộ truyện')}</span>
        </button>

        <div className='flex items-center gap-2.5'>
          <button
            type='button'
            onClick={fetchDetail}
            className='px-3.5 py-1.5 bg-studio-paper-card border border-studio-line hover:bg-studio-paper text-xs font-semibold text-studio-ink-muted rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs'
          >
            <RefreshCw className='w-3.5 h-3.5' />
            <span>{t('shared.refresh')}</span>
          </button>
        </div>
      </div>

      {/* 1. Phần Trên: Hồ Sơ Bộ Truyện & Công Cụ Publisher (2-column layout) */}
      <div className='bg-studio-paper-card border border-studio-line rounded-2xl p-5 sm:p-7 shadow-2xs flex flex-col lg:flex-row gap-6 lg:gap-8'>
        {/* Cột Trái: Ảnh Bìa Lớn (3:4) */}
        <div className='w-full sm:w-[200px] md:w-[220px] lg:w-[240px] shrink-0 mx-auto sm:mx-0'>
          <div className='relative aspect-[3/4] rounded-2xl overflow-hidden bg-studio-hover border border-studio-line-soft/90 shadow-md flex items-center justify-center'>
            {coverSrc ? (
              <AuthenticatedImage
                src={coverSrc}
                alt={detail.title}
                className='w-full h-full object-cover'
                fallback={
                  <div className='w-full h-full bg-gradient-to-br from-stone-200 to-stone-300 flex flex-col items-center justify-center p-3 text-studio-ink-subtle'>
                    <BookOpen className='w-12 h-12 opacity-40 mb-2' />
                    <span className='text-xs text-center font-bold font-serif'>{detail.title}</span>
                  </div>
                }
              />
            ) : (
              <div className='w-full h-full bg-gradient-to-br from-orange-50 via-stone-100 to-stone-200 flex flex-col items-center justify-center p-4 text-studio-ink-subtle'>
                <BookOpen className='w-12 h-12 text-studio-accent-text/40 mb-2' />
                <span className='text-xs text-center font-bold font-serif text-studio-ink-muted'>
                  {detail.title}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Cột Phải: Thông Tin & Công Cụ Publisher */}
        <div className='flex-1 flex flex-col justify-between space-y-4'>
          <div className='space-y-3.5'>
            {/* Studio, Producer, Badges */}
            <div className='flex items-center justify-between gap-2 flex-wrap'>
              <div className='flex items-center gap-2 flex-wrap'>
                <span className='px-3 py-1 rounded-lg bg-studio-hover text-studio-ink text-xs font-semibold flex items-center gap-1.5 border border-studio-line-soft/80'>
                  <Briefcase className='w-3.5 h-3.5 text-studio-accent-text' />
                  <span>{detail.workspaceName}</span>
                </span>

                {detail.producerName && (
                  <span className='px-3 py-1 rounded-lg bg-studio-hover text-studio-ink text-xs font-semibold flex items-center gap-1.5 border border-studio-line-soft/80'>
                    <User className='w-3.5 h-3.5 text-studio-ink-subtle' />
                    <span>
                      Producer: <strong>{detail.producerName}</strong>
                    </span>
                  </span>
                )}
              </div>

              <div className='flex items-center gap-1.5'>
                <span className='px-2.5 py-0.5 rounded-full text-xs font-bold font-mono bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center gap-1'>
                  <span className='w-1.5 h-1.5 rounded-full bg-emerald-500' />
                  <span>
                    {detail.status === 'Ongoing'
                      ? t('publisher.detail.ongoing', 'Đang sản xuất')
                      : detail.status}
                  </span>
                </span>

                <span className='px-2.5 py-0.5 rounded-full text-xs font-bold font-mono bg-amber-50 text-amber-800 border border-amber-200'>
                  {detail.ageRating || 'All'}
                </span>
              </div>
            </div>

            {/* Tiêu đề Bộ truyện Lớn */}
            <h1 className='text-2xl sm:text-3xl font-serif font-bold text-studio-ink tracking-tight leading-snug'>
              {detail.title}
            </h1>

            {/* Hàng nút công cụ dành cho Publisher + Thông tin đa ngôn ngữ */}
            <div className='flex items-center gap-2.5 flex-wrap pt-1'>
              <span className='px-3 py-1.5 rounded-xl bg-studio-accent-soft text-studio-accent-text border border-studio-accent-border text-xs font-semibold'>
                {lang === 'en' ? 'Source language' : 'Ngôn ngữ gốc'}:{' '}
                <strong>{formatContentLanguageName(originalLanguage, lang)}</strong>
              </span>
              <span className='px-3 py-1.5 rounded-xl bg-studio-hover text-studio-ink-muted border border-studio-line-soft text-xs font-semibold'>
                {handedOffChapters.length} {lang === 'en' ? 'source chapters' : 'chương gốc'} ·{' '}
                {releaseLanguages.length} {lang === 'en' ? 'language editions' : 'ấn bản ngôn ngữ'}
              </span>
              <button
                type='button'
                onClick={handleOpenBible}
                className='px-4 py-1.5 rounded-xl bg-studio-paper-card hover:bg-studio-accent-soft text-studio-ink hover:text-studio-accent-text border border-studio-line hover:border-studio-accent-border text-xs font-bold flex items-center gap-2 shadow-2xs cursor-pointer transition-all'
              >
                <BookMarked className='w-4 h-4 text-studio-accent-text' />
                <span>{t('publisher.detail.viewBible', 'Xem Series Bible')}</span>
              </button>
              <button
                type='button'
                onClick={() => navigate(publisherPaths.seriesRevenue(workspaceId, seriesId))}
                className='px-4 py-1.5 rounded-xl bg-studio-paper-card hover:bg-studio-hover text-studio-ink border border-studio-line text-xs font-bold flex items-center gap-2 shadow-2xs cursor-pointer transition-all'
              >
                <Layers className='w-4 h-4 text-studio-ink-muted' />
                <span>{lang === 'en' ? 'Performance & Analytics' : 'Hiệu quả phát hành'}</span>
              </button>
            </div>

            {/* Thể loại */}
            <div className='flex items-center gap-1.5 flex-wrap pt-1'>
              <span className='text-xs font-bold text-studio-ink-subtle'>
                {t('detail.genres')}:
              </span>
              {detail.genres && detail.genres.length > 0 ? (
                detail.genres.map((g, idx) => (
                  <span
                    key={idx}
                    className='px-2.5 py-0.5 rounded-md bg-studio-hover text-studio-ink text-xs font-medium border border-studio-line-soft/70'
                  >
                    {g}
                  </span>
                ))
              ) : (
                <span className='px-2.5 py-0.5 rounded-md bg-studio-hover text-studio-ink text-xs font-medium border border-studio-line-soft/70'>
                  {detail.genre || 'Manga'}
                </span>
              )}
            </div>

            {/* Logline */}
            {detail.logline && (
              <div className='p-3.5 rounded-xl bg-studio-accent-soft border border-studio-accent-border text-xs text-[#9A3412] dark:text-studio-accent-text leading-relaxed space-y-1'>
                <div className='font-bold flex items-center gap-1.5'>
                  <Sparkles className='w-3.5 h-3.5 text-studio-accent-text' />
                  <span>{t('detail.loglineTitle')}</span>
                </div>
                <p className='text-studio-ink'>{detail.logline}</p>
              </div>
            )}

            {/* Tóm tắt phát hành (Synopsis) */}
            {detail.synopsis && (
              <div className='text-xs text-studio-ink-muted leading-relaxed space-y-1 bg-studio-paper-warm p-3 rounded-xl border border-[#E7E2D7]'>
                <span className='font-bold text-studio-ink block'>
                  {t('publisher.detail.synopsis', 'Tóm tắt phát hành')}:
                </span>
                <p>{detail.synopsis}</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 2. Phần Dưới: Multilingual Publishing Workspace (Matrix / Language Editions / Pricing / Chapter Queue) */}
      <div className='bg-studio-paper-card border border-studio-line rounded-2xl p-5 sm:p-6 shadow-2xs space-y-4'>
        {/* Primary Series Publishing Workspace Tabs */}
        <div className='flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E2D7] pb-3.5'>
          <div className='flex flex-wrap items-center gap-1.5 bg-studio-paper p-1 rounded-xl'>
            {[
              {
                id: 'matrix' as const,
                label: lang === 'en' ? 'Publishing Matrix' : 'Ma trận xuất bản',
              },
              {
                id: 'editions' as const,
                label: lang === 'en' ? 'Language Editions' : 'Ấn bản ngôn ngữ',
              },
              {
                id: 'pricing' as const,
                label: lang === 'en' ? 'Pricing Matrix' : 'Ma trận giá bán',
              },
              {
                id: 'chapters' as const,
                label: `${lang === 'en' ? 'Chapter List' : 'Danh sách chương'} (${handedOffChapters.length})`,
              },
            ].map((tabItem) => (
              <button
                key={tabItem.id}
                type='button'
                data-testid={`series-pub-tab-${tabItem.id}`}
                onClick={() => setWorkspaceTab(tabItem.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  workspaceTab === tabItem.id
                    ? 'bg-studio-paper-pure text-studio-accent-text shadow-2xs'
                    : 'text-studio-ink-muted hover:text-studio-ink'
                }`}
              >
                {tabItem.label}
              </button>
            ))}
          </div>

          {workspaceTab === 'chapters' && (
            <div className='flex items-center gap-1.5 bg-studio-paper p-1 rounded-xl'>
              <button
                type='button'
                onClick={() => setActiveTab('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'all'
                    ? 'bg-studio-paper-pure text-studio-ink shadow-2xs'
                    : 'text-studio-ink-muted hover:text-studio-ink'
                }`}
              >
                {t('publisher.detail.allChapters', 'Tất cả')} ({handedOffChapters.length})
              </button>
              <button
                type='button'
                onClick={() => setActiveTab('approved')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'approved'
                    ? 'bg-studio-accent-hover text-studio-accent-ink shadow-2xs'
                    : 'text-studio-accent-text hover:bg-orange-100'
                }`}
              >
                <Clock className='w-3 h-3' />
                <span>{t('publisher.detail.waitingApproval', 'Chờ duyệt')}</span>
                {approvedCount > 0 && (
                  <span
                    className={`px-1.5 py-px rounded-full text-xs font-mono ${
                      activeTab === 'approved'
                        ? 'bg-studio-paper-pure text-studio-accent-hover'
                        : 'bg-studio-accent-hover text-studio-accent-ink'
                    }`}
                  >
                    {approvedCount}
                  </span>
                )}
              </button>
              <button
                type='button'
                onClick={() => setActiveTab('published')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'published'
                    ? 'bg-emerald-700 text-white shadow-2xs'
                    : 'text-emerald-800 hover:bg-emerald-100'
                }`}
              >
                <CheckCircle2 className='w-3 h-3' />
                <span>{t('publisher.detail.publishedAndScheduled', 'Đã phát hành')}</span>
                {publishedCount > 0 && (
                  <span
                    className={`px-1.5 py-px rounded-full text-xs font-mono ${
                      activeTab === 'published'
                        ? 'bg-studio-paper-pure text-emerald-800'
                        : 'bg-emerald-700 text-white'
                    }`}
                  >
                    {publishedCount}
                  </span>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Multilingual Matrix / Language Editions / Pricing Matrix */}
        {workspaceTab !== 'chapters' ? (
          <MultilingualPublishingMatrix
            seriesId={seriesId || ''}
            chapters={handedOffChapters}
            originalLanguage={originalLanguage}
            releaseLanguages={releaseLanguages}
            manageByChapterId={manageByChapterId}
            loadingEditions={loadingEditions}
            uiLang={lang}
            mode={workspaceTab}
            selectedLanguageFilter={languageFilter}
            onSelectLanguageFilter={setLanguageFilter}
            onOpenEditionDetail={(chapId, targetLang) =>
              navigate(
                `${publisherPaths.chapter(workspaceId, seriesId, chapId)}?section=editions&lang=${targetLang}`,
              )
            }
            onOpenSeriesInsights={(targetLang) =>
              navigate(
                targetLang
                  ? `${publisherPaths.seriesRevenue(workspaceId, seriesId)}?lang=${targetLang}`
                  : publisherPaths.seriesRevenue(workspaceId, seriesId),
              )
            }
            onOpenPublishModal={(chap) => setPublishingChapter(chap)}
            onSwitchToMatrix={(targetLang) => {
              setLanguageFilter(targetLang);
              setWorkspaceTab('matrix');
            }}
          />
        ) : /* Danh Sách Từng Chương */
        filteredChapters.length === 0 ? (
          <div className='py-12 text-center text-studio-ink-subtle space-y-2'>
            <BookOpen className='w-8 h-8 text-studio-ink-faint mx-auto' />
            <p className='text-xs'>
              {t(
                'publisher.detail.emptyChapters',
                'Chưa có chương nào ở trạng thái chờ duyệt hoặc đã phát hành.',
              )}
            </p>
          </div>
        ) : (
          <div className='space-y-3.5'>
            {filteredChapters.map((chap) => {
              const isScheduled =
                chap.status === 'HandedOffAndPublished' &&
                chap.publishAt &&
                new Date(chap.publishAt) > new Date();
              const isOfficialReleased =
                chap.status === 'HandedOffAndPublished' &&
                (!chap.publishAt || new Date(chap.publishAt) <= new Date());

              return (
                <div
                  key={chap.chapterId}
                  className='bg-studio-paper-pure border border-[#E7E2D7] hover:border-studio-accent-border rounded-2xl p-4 sm:p-5 shadow-2xs hover:shadow-soft-sm transition-all flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4'
                >
                  {/* Left: Info */}
                  <div className='flex items-start sm:items-center gap-3.5 min-w-0 flex-1'>
                    {/* Chapter Number Badge */}
                    <div className='w-14 h-12 rounded-xl bg-studio-paper-warm border border-studio-line font-mono font-bold text-sm text-studio-ink flex flex-col items-center justify-center shrink-0 shadow-2xs'>
                      <span className='text-xs text-studio-ink-faint font-sans font-normal'>
                        {t('detail.chapterShort')}
                      </span>
                      <span>#{chap.chapterNumber}</span>
                    </div>

                    <div className='min-w-0 space-y-1.5'>
                      <div className='flex items-center gap-2.5 flex-wrap'>
                        <h3 className='font-bold text-sm sm:text-base text-studio-ink truncate'>
                          {chap.title
                            ? t('detail.chapterTitleWithName', {
                                number: chap.chapterNumber,
                                title: chap.title,
                              })
                            : t('detail.chapterTitleDefault', { number: chap.chapterNumber })}
                        </h3>

                        <ChapterPriceBadge
                          isLocked={chap.isLocked}
                          priceVnd={chap.priceVnd}
                          isMonetizationConfigured={chap.isMonetizationConfigured}
                        />

                        {/* Status Badge */}
                        {chap.status === 'ChapterApproved' && (
                          <Badge tone='brand' className='font-bold shadow-2xs'>
                            <Clock className='w-3 h-3 text-studio-accent-hover' />
                            <span>{t('detail.statusPendingPublisher')}</span>
                          </Badge>
                        )}

                        {isScheduled && (
                          <Badge
                            tone='info'
                            className='font-bold bg-indigo-50 text-indigo-800 border-indigo-200 shadow-2xs'
                          >
                            <Calendar className='w-3 h-3 text-indigo-600' />
                            <span>
                              {t('detail.statusScheduledAt', {
                                date: new Date(chap.publishAt!).toLocaleString(
                                  lang === 'en' ? 'en-US' : 'vi-VN',
                                ),
                              })}
                            </span>
                          </Badge>
                        )}

                        {isOfficialReleased && (
                          <Badge tone='success' className='font-bold shadow-2xs'>
                            <CheckCircle2 className='w-3 h-3 text-emerald-600' />
                            <span>
                              {chap.publishAt
                                ? t('detail.statusPublishedAt', {
                                    date: new Date(chap.publishAt).toLocaleDateString(
                                      lang === 'en' ? 'en-US' : 'vi-VN',
                                    ),
                                  })
                                : t('detail.statusPublished')}
                            </span>
                          </Badge>
                        )}
                      </div>

                      {/* Sub-info: Trang, Duyệt bởi Producer */}
                      <div className='text-xs text-studio-ink-subtle flex items-center gap-3.5 flex-wrap'>
                        <span className='flex items-center gap-1 font-medium'>
                          <FileText className='w-3.5 h-3.5 text-studio-ink-faint' />
                          <span>{t('detail.pageCount', { count: chap.pageCount })}</span>
                        </span>

                        {chap.approvedBy && (
                          <span className='flex items-center gap-1'>
                            <User className='w-3.5 h-3.5 text-studio-ink-faint' />
                            <span>
                              {t('detail.approvedByProducer')}: <strong>{chap.approvedBy}</strong>
                            </span>
                          </span>
                        )}

                        {chap.approvedAt && (
                          <span className='flex items-center gap-1 font-mono text-xs'>
                            <Calendar className='w-3.5 h-3.5 text-studio-ink-faint' />
                            <span>
                              {new Date(chap.approvedAt).toLocaleString(
                                lang === 'en' ? 'en-US' : 'vi-VN',
                              )}
                            </span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Actions */}
                  <div className='flex items-center gap-2 flex-wrap shrink-0 self-end lg:self-center'>
                    {/* Nhóm nút kiểm tra */}
                    <div className='flex items-center gap-1.5 bg-studio-paper-warm p-1 rounded-xl border border-[#E7E2D7]'>
                      {/* Đọc thử */}
                      <button
                        type='button'
                        onClick={() => setReadingChapter(chap)}
                        className='px-2.5 py-1.5 rounded-lg hover:bg-studio-paper-pure text-xs font-semibold text-studio-ink-muted hover:text-studio-ink flex items-center gap-1.5 transition-colors cursor-pointer'
                        title={t('detail.readPreviewTooltip')}
                      >
                        <BookOpen className='w-3.5 h-3.5 text-studio-accent-text' />
                        <span>{t('publisher.detail.readPreview')}</span>
                      </button>

                      {/* Bản duyệt (Manifest) */}
                      <button
                        type='button'
                        onClick={() => setSnapshotChapter(chap)}
                        className='px-2.5 py-1.5 rounded-lg hover:bg-studio-paper-pure text-xs font-semibold text-studio-ink-muted hover:text-studio-ink flex items-center gap-1.5 transition-colors cursor-pointer'
                        title={t('detail.viewManifestTooltip')}
                      >
                        <FileStack className='w-3.5 h-3.5 text-studio-ink-subtle' />
                        <span>{t('publisher.detail.viewManifest')}</span>
                      </button>

                      {/* Lịch sử review */}
                      <button
                        type='button'
                        onClick={() => setReviewingChapter(chap)}
                        className='px-2.5 py-1.5 rounded-lg hover:bg-studio-paper-pure text-xs font-semibold text-studio-ink-muted hover:text-studio-ink flex items-center gap-1.5 transition-colors cursor-pointer'
                        title={t('detail.reviewHistoryTooltip')}
                      >
                        <History className='w-3.5 h-3.5 text-studio-ink-subtle' />
                        <span>{t('publisher.detail.reviewHistory')}</span>
                      </button>
                    </div>

                    {/* Nhóm nút quyết định */}
                    {chap.status === 'ChapterApproved' && (
                      <div className='flex items-center gap-2'>
                        <button
                          type='button'
                          onClick={() => setPublishingChapter(chap)}
                          className='px-4 py-1.5 rounded-xl bg-studio-accent hover:bg-studio-accent-hover text-studio-accent-ink text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-soft-sm active:scale-95'
                          title={t('detail.publishScheduleTooltip')}
                        >
                          <Send className='w-3.5 h-3.5' />
                          <span>{t('publisher.detail.publishSchedule')}</span>
                        </button>
                      </div>
                    )}

                    {isScheduled && (
                      <button
                        type='button'
                        onClick={() => setPublishingChapter(chap)}
                        className='px-3.5 py-1.5 rounded-xl border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-xs font-bold text-indigo-700 flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs'
                        title={t('detail.rescheduleTooltip')}
                      >
                        <Calendar className='w-3.5 h-3.5 text-indigo-600' />
                        <span>{t('detail.reschedule')}</span>
                      </button>
                    )}

                    {isOfficialReleased && (
                      <span className='px-3.5 py-1.5 rounded-xl bg-studio-hover text-studio-ink-muted border border-studio-line-soft text-xs font-semibold flex items-center gap-1.5 select-none'>
                        <Lock className='w-3.5 h-3.5 text-studio-ink-subtle' />
                        <span>{t('publisher.detail.lockedOfficial')}</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* MODAL 2: Series Bible Modal */}
      <Modal
        isOpen={isBibleOpen}
        onClose={() => setIsBibleOpen(false)}
        size='xl'
        title={t('detail.bibleModalTitle')}
        description={t('detail.bibleModalDesc', { title: detail.title })}
        closeLabel={t('common.actions.close')}
      >
        <div className='space-y-4'>
          {/* Filter by Category */}
          <div className='flex items-center gap-1.5 overflow-x-auto pb-2 custom-scrollbar'>
            {['all', 'Character', 'Location', 'Prop', 'Terminology', 'StyleRule', 'PlotFact'].map(
              (cat) => (
                <button
                  key={cat}
                  type='button'
                  onClick={() => setBibleCategoryFilter(cat)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer shrink-0 ${
                    bibleCategoryFilter === cat
                      ? 'bg-stone-900 text-white shadow-2xs'
                      : 'bg-studio-hover text-studio-ink-muted hover:bg-studio-track'
                  }`}
                >
                  {t(`detail.bibleCategories.${cat}`)}
                </button>
              ),
            )}
          </div>

          {/* Content List */}
          {bibleLoading ? (
            <div className='py-16 text-center text-studio-ink-subtle flex flex-col items-center justify-center space-y-2'>
              <Spinner size='lg' tone='brand' />
              <p className='text-xs font-semibold'>{t('detail.bibleLoading')}</p>
            </div>
          ) : filteredBibleEntries.length === 0 ? (
            <div className='py-12 text-center text-studio-ink-subtle space-y-2'>
              <BookOpen className='w-8 h-8 text-studio-ink-faint mx-auto' />
              <p className='text-xs'>{t('detail.bibleEmpty')}</p>
            </div>
          ) : (
            <div className='grid grid-cols-1 md:grid-cols-2 gap-3.5'>
              {filteredBibleEntries.map((entry) => (
                <div
                  key={entry.id}
                  className='bg-studio-paper-pure border border-[#E7E2D7] rounded-xl p-3.5 shadow-2xs space-y-2'
                >
                  <div className='flex items-center justify-between gap-2'>
                    <span className='font-mono font-bold text-xs text-orange-700 bg-studio-accent-soft border border-orange-200 px-2 py-0.5 rounded'>
                      {entry.code}
                    </span>
                    <span className='text-[10.5px] font-medium text-studio-ink-subtle bg-studio-hover px-2 py-0.5 rounded'>
                      {String(entry.category)}
                    </span>
                  </div>
                  <div className='font-bold text-sm text-studio-ink'>{entry.name}</div>
                  {entry.subtitle && (
                    <div className='text-xs text-studio-ink-subtle italic'>{entry.subtitle}</div>
                  )}
                  <p className='text-xs text-studio-ink-muted line-clamp-3 leading-relaxed'>
                    {entry.description}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>

      {/* MODAL 3: Publish & Schedule Modal */}
      {publishingChapter && (
        <PublishScheduleModal
          isOpen={!!publishingChapter}
          chapterId={publishingChapter.chapterId}
          chapterNumber={Number(publishingChapter.chapterNumber)}
          chapterTitle={publishingChapter.title}
          onClose={() => setPublishingChapter(null)}
          onSuccess={fetchDetail}
          onShowToast={onShowToast}
        />
      )}

      {/* MODAL 5: Chapter Reviews Modal */}
      {reviewingChapter && (
        <ChapterReviewsModal
          isOpen={!!reviewingChapter}
          chapterId={reviewingChapter.chapterId}
          chapterNumber={Number(reviewingChapter.chapterNumber)}
          chapterTitle={reviewingChapter.title}
          onClose={() => setReviewingChapter(null)}
        />
      )}

      {/* MODAL 6: Chapter Snapshot Manifest (Provenance) Modal */}
      {snapshotChapter && (
        <ChapterProvenanceModal
          seriesId={seriesId!}
          chapterId={snapshotChapter.chapterId}
          chapterNumber={Number(snapshotChapter.chapterNumber)}
          chapterTitle={snapshotChapter.title}
          viewerRole='Publisher'
          onClose={() => setSnapshotChapter(null)}
        />
      )}

      {/* MODAL 7: Chapter Reader Preview Modal */}
      {readingChapter && (
        <ChapterReaderModal
          isOpen={!!readingChapter}
          chapterId={readingChapter.chapterId}
          chapterNumber={Number(readingChapter.chapterNumber)}
          chapterTitle={readingChapter.title}
          onClose={() => setReadingChapter(null)}
        />
      )}
    </div>
  );
};
