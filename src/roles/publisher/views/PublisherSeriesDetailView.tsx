import { StatusText } from '@/shared/ui/dashboard/StatusText';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { publisherPaths } from '../lib/publisherPaths';
import {
  BookMarked,
  BookOpen,
  ArrowLeft,
  RefreshCw,
  Calendar,
  Layers,
  Send,
  History,
  FileStack,
} from 'lucide-react';
import {
  publisherService,
  PublisherSeriesDetailDto,
  PublisherManagedChapterDto,
} from '@/services/publisher.service';
import { bibleService, SeriesBibleDto } from '@/services/bible.service';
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
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { useTranslation } from '@/lib/i18n';
import {
  Alert,
  Button,
  ButtonLink,
  Modal,
  Pagination,
  Panel,
  Spinner,
  Tabs,
  useClientPagination,
} from '@/shared/ui';

interface PublisherSeriesDetailViewProps {
  onShowToast?: (title: string, desc: string) => void;
  /** `pricing` cho màn "Ấn bản & giá" của series; mặc định ma trận xuất bản (Tổng quan series). */
  initialTab?: SeriesPublishingTab;
}

type ChapterTab = 'all' | 'approved' | 'published';

const RELEASE_PREVIEW_SIZE = 4;
const CHAPTER_PAGE_SIZE = 20;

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
  const formatDate = (iso: string) => new Intl.DateTimeFormat(lang).format(new Date(iso));
  const formatDateTime = (iso: string) =>
    new Intl.DateTimeFormat(lang, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));
  const formatPrice = (chap: PublisherManagedChapterDto) => {
    if (chap.isMonetizationConfigured === false) return t('payments.chapterPricing.notConfigured');
    if (!chap.isLocked) return t('payments.chapterPricing.free');
    return `${new Intl.NumberFormat(lang).format(chap.priceVnd ?? 0)}đ`;
  };

  const [detail, setDetail] = useState<PublisherSeriesDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [workspaceTab, setWorkspaceTab] = useState<SeriesPublishingTab>(initialTab);
  useEffect(() => setWorkspaceTab(initialTab), [initialTab]);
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
  const [bibleError, setBibleError] = useState<string | null>(null);
  const [bibleCategoryFilter, setBibleCategoryFilter] = useState<string>('all');

  // Fetch Series Details + Series Language Configuration + Per-Chapter Editions
  const fetchDetail = useCallback(async () => {
    if (!seriesId) return;
    setLoading(true);
    setLoadError(null);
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
      setLoadError(err?.message || t('detail.loadError'));
    } finally {
      setLoading(false);
    }
  }, [seriesId, t]);

  useEffect(() => {
    fetchDetail();
  }, [fetchDetail]);

  // Load Series Bible
  const loadBible = async () => {
    setBibleLoading(true);
    setBibleError(null);
    try {
      setBibleData(await bibleService.getSeriesBible(seriesId));
    } catch (err: any) {
      setBibleError(err?.message || t('detail.bibleLoadError'));
    } finally {
      setBibleLoading(false);
    }
  };

  const handleOpenBible = () => {
    if (!seriesId) return;
    setIsBibleOpen(true);
    if (!bibleData) void loadBible();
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

  const chapterPage = useClientPagination(filteredChapters, CHAPTER_PAGE_SIZE, activeTab);

  const pendingReleaseChapters = useMemo(
    () =>
      handedOffChapters.filter(
        (chapter) => chapter.status === 'ChapterApproved' || chapter.status === 'Approved',
      ),
    [handedOffChapters],
  );
  const approvedCount = pendingReleaseChapters.length;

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
      <div className='min-h-full bg-studio-canvas p-12 flex flex-col items-center justify-center space-y-3'>
        <Spinner size='xl' tone='brand' />
        <p className='text-xs font-semibold text-studio-ink-muted'>{t('detail.loading')}</p>
      </div>
    );
  }

  if (!detail && loadError) {
    return (
      <div className='min-w-0 space-y-4 px-4 py-4 md:px-7 md:pt-5 md:pb-10 max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10 max-sm:[&_a]:min-h-10 max-sm:[&_input:not([type=checkbox]):not([type=radio])]:min-h-10 max-sm:[&_select]:min-h-10'>
        <Alert
          tone='danger'
          title={t('detail.loadErrorTitle')}
          action={
            <Button size='sm' variant='secondary' onClick={() => void fetchDetail()}>
              {t('common.actions.retry')}
            </Button>
          }
        >
          {loadError}
        </Alert>
      </div>
    );
  }

  if (!detail) {
    return (
      <div className='min-h-full bg-studio-canvas p-12 text-center space-y-4 max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'>
        <BookOpen className='w-10 h-10 text-studio-ink-subtle mx-auto' />
        <p className='text-studio-ink-muted font-sans font-bold text-base'>
          {t('detail.notFound')}
        </p>
        <Button variant='primary' onClick={() => navigate(publisherPaths.overview(workspaceId))}>
          {t('publisher.detail.backToSeries')}
        </Button>
      </div>
    );
  }

  const coverSrc = detail.coverImageUrl || detail.coverUrl;

  return (
    <div className='min-w-0 space-y-4 px-4 py-4 md:px-7 md:pt-5 md:pb-10 max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10 max-sm:[&_a]:min-h-10 max-sm:[&_input:not([type=checkbox]):not([type=radio])]:min-h-10 max-sm:[&_select]:min-h-10'>
      <header className='flex flex-wrap items-center justify-between gap-2'>
        <h1 className='sr-only'>{detail.title}</h1>
        <Link
          to={publisherPaths.overview(workspaceId)}
          className='focus-ring inline-flex items-center gap-1 text-sm font-medium text-studio-ink-muted hover:underline'
        >
          <ArrowLeft className='size-3.5' aria-hidden='true' />
          {t('publisher.detail.backToSeries', 'Danh sách Series')}
        </Link>
        <div className='flex flex-wrap items-center gap-2 max-sm:contents'>
          <Button size='sm' onClick={fetchDetail} leadingIcon={<RefreshCw />}>
            {t('shared.refresh')}
          </Button>
          <Button size='sm' onClick={handleOpenBible} leadingIcon={<BookMarked />}>
            {t('publisher.detail.viewBible', 'Xem Series Bible')}
          </Button>
          <Button
            size='sm'
            onClick={() => navigate(publisherPaths.seriesRevenue(workspaceId, seriesId))}
            leadingIcon={<Layers />}
          >
            {t('detail.performance')}
          </Button>
        </div>
      </header>
      <div
        className={
          approvedCount > 0
            ? 'grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(24rem,0.85fr)] xl:items-start'
            : undefined
        }
      >
        <div className='flex gap-4'>
          {/* Cột Trái: Ảnh Bìa Lớn (3:4) */}
          <div className='w-14 sm:w-20 shrink-0'>
            <div className='relative aspect-[3/4] rounded-none overflow-hidden bg-studio-hover border border-studio-line-soft/90 flex items-center justify-center'>
              {coverSrc ? (
                <AuthenticatedImage
                  src={coverSrc}
                  alt={detail.title}
                  className='w-full h-full object-cover'
                  fallback={
                    <div className='w-full h-full bg-studio-hover flex flex-col items-center justify-center p-3 text-studio-ink-subtle'>
                      <BookOpen className='w-6 h-6 opacity-40 mb-2' />
                    </div>
                  }
                />
              ) : (
                <div className='w-full h-full bg-studio-hover flex flex-col items-center justify-center p-4 text-studio-ink-subtle'>
                  <BookOpen className='size-6' />
                </div>
              )}
            </div>
          </div>

          <div className='min-w-0 space-y-1.5 [overflow-wrap:anywhere]'>
            <p className='text-xs text-studio-ink-muted' data-testid='series-facts'>
              {[
                detail.producerName && t('detail.producerLine', { name: detail.producerName }),
                `${t('detail.sourceLanguage')}: ${formatContentLanguageName(originalLanguage, lang)}`,
                !detail.ageRating || detail.ageRating === 'All'
                  ? t('detail.ageAll', 'Mọi lứa tuổi')
                  : detail.ageRating,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>

            {handedOffChapters.length > 0 && (
              <div>
                <span className='text-sm text-studio-ink-muted' data-testid='overview-kpi-scope'>
                  {t('overviewScope.seriesTotals', {
                    chapters: handedOffChapters.length,
                    languages: releaseLanguages.length,
                  })}
                </span>
              </div>
            )}

            {/* Thể loại */}
            <div className='flex items-center gap-1.5 flex-wrap pt-1 text-xs text-studio-ink-muted'>
              <span className='font-bold text-studio-ink-subtle'>{t('detail.genres')}:</span>
              <span>
                {detail.genres && detail.genres.length > 0
                  ? detail.genres.join(' · ')
                  : detail.genre || '—'}
              </span>
            </div>

            {/* Logline */}
            {detail.logline && <p className='text-sm text-studio-ink'>{detail.logline}</p>}

            {/* Tóm tắt phát hành (Synopsis) */}
            {detail.synopsis && detail.synopsis !== detail.logline && (
              <p className='text-sm text-studio-ink-muted'>{detail.synopsis}</p>
            )}
          </div>
        </div>
        {approvedCount > 0 && (
          <Panel
            flush
            emphasis='frame'
            title={t('detail.releaseQueueTitle')}
            count={approvedCount}
            data-testid='publisher-series-release-queue'
          >
            {approvedCount > RELEASE_PREVIEW_SIZE && (
              <p className='px-5 pt-2 text-xs text-studio-ink-muted'>
                {t('overviewScope.series', { count: RELEASE_PREVIEW_SIZE })}
              </p>
            )}

            <ul className='divide-y divide-studio-line-soft px-5'>
              {pendingReleaseChapters.slice(0, RELEASE_PREVIEW_SIZE).map((chapter) => (
                <li
                  key={chapter.id}
                  className='flex flex-wrap items-center justify-between gap-2 py-2'
                >
                  <span className='min-w-0 flex-1 [overflow-wrap:anywhere] text-sm font-medium text-studio-ink'>
                    {t('detail.releaseQueueChapter', {
                      number: chapter.chapterNumber,
                      title: chapter.title,
                    })}
                  </span>
                  <ButtonLink
                    to={
                      publisherPaths.chapter(workspaceId, seriesId, chapter.id) +
                      '?section=editions'
                    }
                    size='sm'
                    variant='secondary'
                  >
                    {t('catalog.openEditionPricing')}
                  </ButtonLink>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>
      <section className='border border-studio-ink bg-studio-paper-pure'>
        <Tabs
          idPrefix='publishing'
          aria-label={t('detail.workspaceTabs')}
          className='px-3 max-sm:[&_button]:px-1.5 max-sm:[&_button]:text-xs'
          value={workspaceTab}
          onChange={(id) => setWorkspaceTab(id as typeof workspaceTab)}
          items={[
            {
              id: 'matrix' as const,
              label: t('detail.tabMatrix'),
            },
            {
              id: 'editions' as const,
              label: t('detail.tabEditions'),
            },
            {
              id: 'pricing' as const,
              label: t('detail.tabPricing'),
            },
            {
              id: 'chapters' as const,
              label: t('detail.tabChapters'),
            },
          ].map((tabItem) => ({ ...tabItem, testId: `series-pub-tab-${tabItem.id}` }))}
        />
        <div
          role='tabpanel'
          id={`publishing-panel-${workspaceTab}`}
          aria-labelledby={`publishing-tab-${workspaceTab}`}
          className='p-4'
        >
          {workspaceTab === 'chapters' && (
            <Tabs
              idPrefix='chapters'
              aria-label={t('publisher.detail.allChapters', 'Tất cả')}
              value={activeTab}
              onChange={(id) => setActiveTab(id as typeof activeTab)}
              items={[
                {
                  id: 'all',
                  label: t('publisher.detail.allChapters'),
                },
                {
                  id: 'approved',
                  label:
                    t('publisher.detail.waitingApproval') +
                    (approvedCount ? ' (' + approvedCount + ')' : ''),
                },
                {
                  id: 'published',
                  label:
                    t('publisher.detail.publishedAndScheduled') +
                    (publishedCount ? ' (' + publishedCount + ')' : ''),
                },
              ]}
            />
          )}
          <div
            {...(workspaceTab === 'chapters'
              ? {
                  role: 'tabpanel',
                  id: `chapters-panel-${activeTab}`,
                  'aria-labelledby': `chapters-tab-${activeTab}`,
                }
              : {})}
          >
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
                publishModalOpen={!!publishingChapter}
                onOpenPublishModal={(chap) => setPublishingChapter(chap)}
                onSwitchToMatrix={(targetLang) => {
                  setLanguageFilter(targetLang);
                  setWorkspaceTab('matrix');
                }}
              />
            ) : /* Danh Sách Từng Chương */
            filteredChapters.length === 0 ? (
              <div className='py-12 text-center text-studio-ink-subtle space-y-2'>
                <BookOpen className='w-8 h-8 text-studio-ink-subtle mx-auto' />
                <p className='text-xs'>
                  {t(
                    'publisher.detail.emptyChapters',
                    'Chưa có chương nào ở trạng thái chờ duyệt hoặc đã phát hành.',
                  )}
                </p>
              </div>
            ) : (
              <>
                <ul
                  className='divide-y divide-studio-line-soft'
                  data-testid='publisher-series-chapter-list'
                >
                  {chapterPage.pageItems.map((chap) => {
                    const isPending = chap.status === 'ChapterApproved';
                    const isScheduled =
                      chap.status === 'HandedOffAndPublished' &&
                      chap.publishAt &&
                      new Date(chap.publishAt) > new Date();
                    const isOfficialReleased =
                      chap.status === 'HandedOffAndPublished' &&
                      (!chap.publishAt || new Date(chap.publishAt) <= new Date());
                    const facts = [
                      t('detail.pageCount', { count: chap.pageCount }),
                      formatPrice(chap),
                      chap.approvedBy && t('detail.approvedByLine', { name: chap.approvedBy }),
                      chap.approvedAt && formatDateTime(chap.approvedAt),
                    ].filter(Boolean);

                    return (
                      <li
                        key={chap.chapterId}
                        className='flex flex-wrap items-center justify-between gap-3 py-3.5'
                      >
                        <div className='min-w-0 flex-[1_1_18rem] space-y-1 [overflow-wrap:anywhere]'>
                          <div className='flex flex-wrap items-center gap-2'>
                            <h3 className='min-w-0 break-words text-sm font-semibold text-studio-ink'>
                              {chap.title
                                ? t('detail.chapterTitleWithName', {
                                    number: chap.chapterNumber,
                                    title: chap.title,
                                  })
                                : t('detail.chapterTitleDefault', { number: chap.chapterNumber })}
                            </h3>
                            {isPending && (
                              <StatusText tone='todo'>
                                {t('detail.statusPendingPublisher')}
                              </StatusText>
                            )}
                            {isScheduled && (
                              <StatusText tone='waiting'>
                                {t('detail.statusScheduledAt', {
                                  date: formatDateTime(chap.publishAt!),
                                })}
                              </StatusText>
                            )}
                            {isOfficialReleased && (
                              <StatusText tone='done'>
                                {chap.publishAt
                                  ? t('detail.statusPublishedAt', {
                                      date: formatDate(chap.publishAt),
                                    })
                                  : t('detail.statusPublished')}
                              </StatusText>
                            )}
                          </div>
                          <p className='text-xs text-studio-ink-muted tabular-nums'>
                            {facts.join(' · ')}
                          </p>
                        </div>

                        <div className='flex max-w-full flex-wrap items-center gap-2 max-sm:[&_button]:grow'>
                          <Button
                            size='sm'
                            variant='secondary'
                            onClick={() => setReadingChapter(chap)}
                            title={t('detail.readPreviewTooltip')}
                            leadingIcon={<BookOpen />}
                          >
                            {t('publisher.detail.readPreview')}
                          </Button>
                          <Button
                            size='sm'
                            variant='secondary'
                            onClick={() => setSnapshotChapter(chap)}
                            title={t('detail.viewManifestTooltip')}
                            leadingIcon={<FileStack />}
                          >
                            {t('publisher.detail.viewManifest')}
                          </Button>
                          <Button
                            size='sm'
                            variant='secondary'
                            onClick={() => setReviewingChapter(chap)}
                            title={t('detail.reviewHistoryTooltip')}
                            leadingIcon={<History />}
                          >
                            {t('publisher.detail.reviewHistory')}
                          </Button>
                          {isPending && (
                            <Button
                              size='sm'
                              variant={
                                chap ===
                                  chapterPage.pageItems.find(
                                    (c) => c.status === 'ChapterApproved',
                                  ) && !publishingChapter
                                  ? 'primary'
                                  : 'secondary'
                              }
                              onClick={() => setPublishingChapter(chap)}
                              title={t('detail.publishScheduleTooltip')}
                              leadingIcon={<Send />}
                            >
                              {t('publisher.detail.publishSchedule')}
                            </Button>
                          )}
                          {isScheduled && (
                            <Button
                              size='sm'
                              onClick={() => setPublishingChapter(chap)}
                              title={t('detail.rescheduleTooltip')}
                              leadingIcon={<Calendar />}
                            >
                              {t('detail.reschedule')}
                            </Button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
                {chapterPage.totalPages > 1 && (
                  <Pagination
                    page={chapterPage.page}
                    totalPages={chapterPage.totalPages}
                    onPageChange={chapterPage.setPage}
                    shown={chapterPage.pageItems.length}
                    total={chapterPage.total}
                    unit={t('matrix.chapterUnit')}
                    className='px-0'
                  />
                )}
              </>
            )}
          </div>
        </div>
      </section>

      {/* MODAL 2: Series Bible Modal */}
      <Modal
        className='rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
        isOpen={isBibleOpen}
        onClose={() => setIsBibleOpen(false)}
        size='xl'
        title={t('detail.bibleModalTitle')}
        closeLabel={t('common.actions.close')}
      >
        <div className='space-y-4 max-sm:[&_button]:min-h-10'>
          <Tabs
            idPrefix='bible'
            aria-label={t('detail.bibleModalTitle')}
            value={bibleCategoryFilter}
            onChange={setBibleCategoryFilter}
            items={[
              'all',
              'Character',
              'Location',
              'Prop',
              'Terminology',
              'StyleRule',
              'PlotFact',
            ].map((cat) => ({ id: cat, label: t(`detail.bibleCategories.${cat}`) }))}
          />

          <div
            role='tabpanel'
            id={`bible-panel-${bibleCategoryFilter}`}
            aria-labelledby={`bible-tab-${bibleCategoryFilter}`}
          >
            {bibleError && !bibleLoading ? (
              <Alert
                tone='danger'
                title={t('detail.bibleLoadErrorTitle')}
                action={
                  <Button size='sm' variant='secondary' onClick={() => void loadBible()}>
                    {t('common.actions.retry')}
                  </Button>
                }
              >
                {bibleError}
              </Alert>
            ) : bibleLoading ? (
              <div className='py-16 text-center text-studio-ink-subtle flex flex-col items-center justify-center space-y-2'>
                <Spinner size='lg' tone='brand' />
                <p className='text-xs font-semibold'>{t('detail.bibleLoading')}</p>
              </div>
            ) : filteredBibleEntries.length === 0 ? (
              <div className='py-12 text-center text-studio-ink-subtle space-y-2'>
                <BookOpen className='w-8 h-8 text-studio-ink-subtle mx-auto' />
                <p className='text-xs'>{t('detail.bibleEmpty')}</p>
              </div>
            ) : (
              <div className='divide-y divide-studio-line-soft'>
                {filteredBibleEntries.map((entry) => (
                  <div key={entry.id} className='py-3 space-y-1'>
                    <div className='flex items-center justify-between gap-2'>
                      <span className='font-mono font-bold text-xs text-studio-ink'>
                        {entry.code}
                      </span>
                      <span className='text-xs text-studio-ink-muted'>
                        {t(
                          `detail.bibleCategories.${String(entry.category)}`,
                          String(entry.category),
                        )}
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
