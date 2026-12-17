import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { publisherPaths } from '../lib/publisherPaths';
import {
  Send,
  CheckCircle2,
  BookOpen,
  History,
  RefreshCw,
  FileStack,
  Briefcase,
  BookMarked,
  Languages,
  X,
} from 'lucide-react';
import {
  publisherService,
  PublisherChapterDto,
  PublisherSeriesDto,
  PublisherWorkspaceDto,
} from '@/services/publisher.service';
import { chapterEditionService, type ChapterEditionDto } from '@/services/chapter-edition.service';
import { CONTENT_LANGUAGES } from '@/services/payment.service';
import { formatContentLanguageName, getEditionStatusDisplay } from '@/shared/lib/multilingual';
import { PublishScheduleModal } from '../modals/PublishScheduleModal';
import { ChapterReviewsModal } from '@/shared/modals/ChapterReviewsModal';
import { ChapterProvenanceModal } from '@/shared/features/provenance/ChapterProvenanceModal';
import { ChapterReaderModal } from '@/shared/modals/ChapterReaderModal';
import { useTranslation } from '@/lib/i18n';
import { Badge, Button, PageHeader, Pagination, SearchInput, SegTabs, Spinner } from '@/shared/ui';
import { formatWorkDeadline } from '@/shared/lib/workDisplay';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';

const CHAPTER_PAGE_SIZE = 20;

type DeskTab = 'approved' | 'published' | 'all';
const TAB_STATUS: Record<DeskTab, string> = {
  approved: 'ChapterApproved',
  published: 'HandedOffAndPublished',
  all: 'all',
};

interface PublisherDeskViewProps {
  onShowToast?: (title: string, desc: string) => void;
  /** `published` cho màn Lịch phát hành, mặc định hàng chờ phát hành. */
  initialTab?: 'approved' | 'published' | 'all';
}

export const PublisherDeskView: React.FC<PublisherDeskViewProps> = ({
  onShowToast,
  initialTab = 'approved',
}) => {
  const routeParams = useParams<{ seriesId?: string; workspaceId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { t, lang } = useTranslation('publisher');

  // URL Query or Route params
  const paramWorkspaceId = routeParams.workspaceId || searchParams.get('workspaceId') || '';
  const paramSeriesId = routeParams.seriesId || searchParams.get('seriesId') || '';

  const [workspaces, setWorkspaces] = useState<PublisherWorkspaceDto[]>([]);
  const [seriesList, setSeriesList] = useState<PublisherSeriesDto[]>([]);
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string>(paramWorkspaceId);
  const [selectedSeriesId, setSelectedSeriesId] = useState<string>(paramSeriesId);
  const [selectedLanguage, setSelectedLanguage] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [chapters, setChapters] = useState<PublisherChapterDto[]>([]);
  const [editionsByChapterId, setEditionsByChapterId] = useState<
    Record<string, ChapterEditionDto[]>
  >({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const chapterRequest = useRef(0);
  const [activeTab, setActiveTab] = useState<DeskTab>(initialTab);
  const [page, setPage] = useState(1);
  const [pageInfo, setPageInfo] = useState({ totalCount: 0, totalPages: 1 });
  const [tabTotals, setTabTotals] = useState({ approved: 0, published: 0 });
  // Spec Q44: trong khung Studio, phạm vi cố định theo Studio trên đường dẫn.
  const scopedWorkspaceId = routeParams.workspaceId;
  const effectiveWorkspaceId = scopedWorkspaceId || selectedWorkspaceId;
  const isSchedulePage = initialTab === 'published';

  // Modals state
  const [publishingChapter, setPublishingChapter] = useState<PublisherChapterDto | null>(null);
  const [reviewingChapter, setReviewingChapter] = useState<PublisherChapterDto | null>(null);
  const [readingChapter, setReadingChapter] = useState<PublisherChapterDto | null>(null);
  const [snapshotChapter, setSnapshotChapter] = useState<PublisherChapterDto | null>(null);

  // Load Workspaces for filter dropdown
  useEffect(() => {
    publisherService
      .getWorkspaces()
      .then((data) => setWorkspaces(data || []))
      .catch((err) => console.warn('Không thể tải danh sách Studio:', err));
  }, []);

  // Load Series for filter dropdown when selectedWorkspaceId changes
  useEffect(() => {
    publisherService
      .getSeries({ workspaceId: effectiveWorkspaceId || undefined })
      .then((data) => setSeriesList(data || []))
      .catch((err) => console.warn('Không thể tải danh sách Series:', err));
  }, [effectiveWorkspaceId]);

  // Fetch chapters
  const fetchChapters = useCallback(async () => {
    const request = ++chapterRequest.current;
    setLoading(true);
    setLoadError(false);
    try {
      const scope = {
        workspaceId: effectiveWorkspaceId || undefined,
        seriesId: selectedSeriesId || undefined,
        search: searchQuery || undefined,
      };
      // Số trên tab lấy từ totalCount của BE (pageSize 1), trang đang xem lấy đủ CHAPTER_PAGE_SIZE.
      const [res, approvedTotal, publishedTotal] = await Promise.all([
        publisherService.getChapters({
          ...scope,
          status: TAB_STATUS[activeTab],
          pageIndex: page,
          pageSize: CHAPTER_PAGE_SIZE,
        }),
        publisherService
          .getChapters({ ...scope, status: TAB_STATUS.approved, pageIndex: 1, pageSize: 1 })
          .then((r) => r.totalCount),
        publisherService
          .getChapters({ ...scope, status: TAB_STATUS.published, pageIndex: 1, pageSize: 1 })
          .then((r) => r.totalCount),
      ]);
      const items = res.items || [];
      if (request !== chapterRequest.current) return;
      setChapters(items);
      setPageInfo({ totalCount: res.totalCount, totalPages: Math.max(1, res.totalPages) });
      setTabTotals({ approved: approvedTotal, published: publishedTotal });

      // Load real per-language ChapterEditions for handed-off chapters (best-effort, non-blocking)
      const relevant = items.filter(
        (c) =>
          c.status === 'ChapterApproved' ||
          (c.status as any) === 'Approved' ||
          c.status === 'HandedOffAndPublished' ||
          (c.status as any) === 'Published',
      );
      if (relevant.length > 0) {
        const results = await Promise.all(
          relevant.map((c) =>
            chapterEditionService
              .getChapterEditions(c.id)
              .then((eds) => [c.id, eds] as const)
              .catch(() => null),
          ),
        );
        const map: Record<string, ChapterEditionDto[]> = {};
        results.forEach((r) => {
          if (r) map[r[0]] = r[1];
        });
        if (request === chapterRequest.current) setEditionsByChapterId(map);
      } else {
        setEditionsByChapterId({});
      }
    } catch (err: any) {
      if (request !== chapterRequest.current) return;
      setLoadError(true);
      onShowToast?.(t('desk.loadErrorTitle'), err.message || t('shared.serverConnectionError'));
    } finally {
      if (request === chapterRequest.current) setLoading(false);
    }
  }, [effectiveWorkspaceId, selectedSeriesId, searchQuery, activeTab, page, onShowToast, t]);

  useEffect(() => {
    setPage(1);
  }, [effectiveWorkspaceId, selectedSeriesId, searchQuery, activeTab]);

  useEffect(() => {
    void fetchChapters();
    return () => {
      chapterRequest.current += 1;
    };
  }, [fetchChapters]);

  // Lọc ngôn ngữ chạy trên trang đang xem vì BE chưa có tham số ngôn ngữ.
  const filteredChapters =
    selectedLanguage === 'all'
      ? chapters
      : chapters.filter((chapter) => {
          const editions = editionsByChapterId[chapter.id];
          if (!editions?.length) return selectedLanguage === 'vi';
          return editions.some(
            (edition) => edition.languageCode.toLowerCase() === selectedLanguage,
          );
        });
  const countLabel = (count: number) => (loading || loadError ? '—' : count);

  const formatDate = (isoString?: string | null) => {
    if (!isoString) return t('desk.dateUnknown');
    return new Intl.DateTimeFormat(lang, { dateStyle: 'short', timeStyle: 'short' }).format(
      new Date(isoString),
    );
  };

  const hasFilters = Boolean(
    (!scopedWorkspaceId && selectedWorkspaceId) ||
    selectedSeriesId ||
    selectedLanguage !== 'all' ||
    searchQuery,
  );

  const clearFilters = () => {
    setSelectedWorkspaceId('');
    setSelectedSeriesId('');
    setSelectedLanguage('all');
    setSearchQuery('');
    setSearchParams({});
  };

  return (
    <div className='min-h-full bg-studio-paper p-4 sm:p-6 space-y-4 sm:space-y-6'>
      {/* Header Banner */}
      <PageHeader
        variant='card'
        icon={<Send className='w-6 h-6' />}
        title={t(isSchedulePage ? 'desk.scheduleTitle' : 'desk.title')}
        description={t(isSchedulePage ? 'desk.scheduleSubtitle' : 'desk.subtitle', {
          studio:
            workspaces.find((ws) => ws.id === effectiveWorkspaceId)?.name ?? t('desk.thisStudio'),
        })}
        actions={
          <div className='flex items-center gap-2.5 flex-wrap'>
            <Button
              variant='secondary'
              size='sm'
              onClick={fetchChapters}
              loading={loading}
              leadingIcon={<RefreshCw className='w-3.5 h-3.5' />}
            >
              {t('shared.refresh')}
            </Button>
            <Button
              variant='primary'
              size='sm'
              onClick={() =>
                navigate(
                  scopedWorkspaceId ? publisherPaths.overview(scopedWorkspaceId) : '/workspaces',
                )
              }
              leadingIcon={<BookMarked className='w-3.5 h-3.5' />}
            >
              {t('desk.manageSeries')}
            </Button>
          </div>
        }
      />

      {/* Chapters Table */}
      <section
        aria-label={t('desk.tableTitleAll')}
        data-testid='publisher-desk-release-queue'
        className='bg-studio-paper-card border border-studio-line rounded-2xl overflow-hidden shadow-2xs'
      >
        <div className='p-4 bg-studio-paper-warm border-b border-studio-line flex items-center justify-between flex-wrap gap-2'>
          <h2 className='text-sm font-serif font-bold text-studio-ink'>
            {activeTab === 'approved'
              ? t('desk.tableTitleApproved')
              : activeTab === 'published'
                ? t('desk.tableTitlePublished')
                : t('desk.tableTitleAll')}
          </h2>

          <SegTabs
            aria-label={t('desk.tableTitleAll')}
            value={activeTab}
            onChange={(id) => setActiveTab(id as typeof activeTab)}
            items={[
              {
                id: 'approved',
                label: t('desk.tabPending', { count: countLabel(tabTotals.approved) }),
              },
              {
                id: 'published',
                label: t('desk.tabPublished', { count: countLabel(tabTotals.published) }),
              },
              {
                id: 'all',
                label: t('desk.tabAll', {
                  count: countLabel(tabTotals.approved + tabTotals.published),
                }),
              },
            ]}
          />
        </div>

        <details className='border-b border-studio-line-soft px-4 py-2'>
          <summary className='focus-ring w-fit cursor-pointer rounded text-sm font-medium text-studio-ink'>
            {t(hasFilters ? 'desk.activeFilters' : 'desk.filters')}
          </summary>
          <div className='flex flex-wrap items-center gap-3 pt-3'>
            {/* Studio Filter */}
            {!scopedWorkspaceId && (
              <div className='flex items-center gap-1.5'>
                <Briefcase className='w-4 h-4 text-studio-accent-text shrink-0' />
                <select
                  value={selectedWorkspaceId}
                  onChange={(e) => {
                    setSelectedWorkspaceId(e.target.value);
                    setSelectedSeriesId('');
                  }}
                  className='text-xs font-medium bg-studio-paper-warm border border-studio-line rounded-xl px-3 py-2 text-studio-ink focus:outline-none focus:ring-2 focus:ring-studio-accent/30 cursor-pointer min-w-[160px]'
                >
                  <option value=''>{t('desk.studioFilter')}</option>
                  {workspaces.map((ws) => (
                    <option key={ws.id} value={ws.id}>
                      {ws.name}{' '}
                      {ws.approvedChaptersCount > 0
                        ? t('desk.studioPendingCount', { count: ws.approvedChaptersCount })
                        : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Series Filter */}
            <div className='flex items-center gap-1.5'>
              <BookOpen className='w-4 h-4 text-studio-accent-text shrink-0' />
              <select
                value={selectedSeriesId}
                onChange={(e) => setSelectedSeriesId(e.target.value)}
                className='text-xs font-medium bg-studio-paper-warm border border-studio-line rounded-xl px-3 py-2 text-studio-ink focus:outline-none focus:ring-2 focus:ring-studio-accent/30 cursor-pointer min-w-[180px]'
              >
                <option value=''>{t('desk.seriesFilter')}</option>
                {seriesList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.workspaceName})
                  </option>
                ))}
              </select>
            </div>

            {/* Content Language Filter */}
            <div className='flex items-center gap-1.5'>
              <Languages className='w-4 h-4 text-studio-accent-text shrink-0' />
              <select
                aria-label={t('matrix.filterByLanguage')}
                value={selectedLanguage}
                onChange={(e) => setSelectedLanguage(e.target.value)}
                className='text-xs font-medium bg-studio-paper-warm border border-studio-line rounded-xl px-3 py-2 text-studio-ink focus:outline-none focus:ring-2 focus:ring-studio-accent/30 cursor-pointer min-w-[160px]'
              >
                <option value='all'>{t('matrix.allLanguages')}</option>
                {CONTENT_LANGUAGES.map((code) => (
                  <option key={code} value={code}>
                    {formatContentLanguageName(code, lang)}
                  </option>
                ))}
              </select>
            </div>

            {/* Keyword Search */}
            <SearchInput
              type='text'
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('desk.searchPlaceholder')}
              clearLabel={t('common.clear')}
              className='flex-1 min-w-[200px]'
            />

            {hasFilters && (
              <Button
                size='sm'
                onClick={clearFilters}
                title={t('desk.clearFilterTooltip')}
                leadingIcon={<X />}
              >
                {t('shared.clearFilter')}
              </Button>
            )}
          </div>
        </details>

        {loading ? (
          <div className='flex justify-center p-6' aria-busy='true'>
            <Spinner />
          </div>
        ) : loadError ? (
          <InlineRetry
            block
            message={t('desk.loadErrorTitle')}
            onRetry={() => void fetchChapters()}
          />
        ) : filteredChapters.length === 0 ? (
          <div className='p-12 text-center text-studio-ink-muted space-y-2'>
            <CheckCircle2 className='w-8 h-8 text-studio-ink-faint mx-auto' />
            <div className='font-serif font-bold text-sm text-studio-ink'>
              {activeTab === 'approved' ? t('desk.emptyApprovedTitle') : t('desk.emptyOtherTitle')}
            </div>
            <p className='text-xs text-studio-ink-muted max-w-sm mx-auto'>
              {activeTab === 'approved' ? t('desk.emptyApprovedDesc') : t('desk.emptyOtherDesc')}
            </p>
          </div>
        ) : (
          <>
            <ul className='divide-y divide-studio-line-soft'>
              {filteredChapters.map((chap) => {
                const isPending = chap.status === 'ChapterApproved';
                const isScheduled = chap.publishedAt && new Date(chap.publishedAt) > new Date();
                const editions = editionsByChapterId[chap.id] || [];
                const facts = [
                  chap.seriesTitle,
                  !scopedWorkspaceId && chap.workspaceName,
                  t('desk.pagesLine', { count: chap.pagesCount || 0 }),
                  chap.isMonetizationConfigured === false
                    ? t('payments.chapterPricing.notConfigured')
                    : chap.isLocked
                      ? `${new Intl.NumberFormat(lang).format(chap.priceVnd ?? 0)}đ`
                      : t('payments.chapterPricing.free'),
                  chap.targetReleaseDate &&
                    t('desk.targetReleaseDate', {
                      date: formatWorkDeadline(chap.targetReleaseDate, lang),
                    }),
                  chap.publishedAt &&
                    (isScheduled
                      ? t('desk.scheduledLine', { date: formatDate(chap.publishedAt) })
                      : t('desk.publishedAt', { date: formatDate(chap.publishedAt) })),
                ].filter(Boolean);

                return (
                  <li
                    key={chap.id}
                    className='flex flex-col justify-between gap-3 px-4 py-3.5 md:flex-row md:items-center md:gap-4'
                  >
                    <div className='min-w-0 space-y-1'>
                      <div className='flex flex-wrap items-center gap-2'>
                        <h3 className='min-w-0 break-words text-sm font-semibold text-studio-ink'>
                          {t('desk.chapterNumber', { number: chap.chapterNumber })}
                          {' · '}
                          {chap.title || t('desk.untitled')}
                        </h3>
                        {isPending && (
                          <Badge tone='brand' size='sm'>
                            {t('desk.badgePending')}
                          </Badge>
                        )}
                      </div>
                      <p className='text-xs text-studio-ink-muted tabular-nums'>
                        {facts.join(' · ')}
                      </p>
                      {editions.length > 0 && (
                        <p className='flex flex-wrap items-center gap-x-3 gap-y-1 text-xs'>
                          {editions.map((ed) => {
                            const st = getEditionStatusDisplay(ed, lang);
                            return (
                              <Link
                                key={ed.id}
                                to={`${publisherPaths.chapter(chap.workspaceId, chap.seriesId, chap.id)}?section=editions&lang=${ed.languageCode.toLowerCase()}`}
                                className='focus-ring inline-flex items-center gap-1.5 rounded text-studio-ink-muted hover:text-studio-accent-text'
                              >
                                <span
                                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${st.dotClass}`}
                                  aria-hidden='true'
                                />
                                {formatContentLanguageName(ed.languageCode, lang)}: {st.label}
                              </Link>
                            );
                          })}
                        </p>
                      )}
                      {chap.outline && (
                        <p className='line-clamp-1 text-xs italic text-studio-ink-muted'>
                          {t('desk.outline', { outline: chap.outline })}
                        </p>
                      )}
                    </div>

                    <div className='flex shrink-0 flex-wrap items-center gap-1.5'>
                      <Button
                        size='sm'
                        variant='ghost'
                        onClick={() => setReviewingChapter(chap)}
                        title={t('desk.historyTooltip')}
                        leadingIcon={<History />}
                      >
                        {t('detail.reviewHistory')}
                      </Button>
                      <Button
                        size='sm'
                        variant='ghost'
                        onClick={() => setSnapshotChapter(chap)}
                        title={t('desk.manifestTooltip')}
                        leadingIcon={<FileStack />}
                      >
                        {t('detail.viewManifest')}
                      </Button>
                      {chap.status === 'HandedOffAndPublished' && (
                        <Button
                          size='sm'
                          variant='ghost'
                          onClick={() => setReadingChapter(chap)}
                          title={t('desk.readPreviewTooltip')}
                          leadingIcon={<BookOpen />}
                        >
                          {t('desk.readPreview')}
                        </Button>
                      )}
                      {isPending && (
                        <Button
                          size='sm'
                          variant='primary'
                          onClick={() => setPublishingChapter(chap)}
                          title={t('desk.publishScheduleTooltip')}
                          leadingIcon={<Send />}
                        >
                          {t('desk.publishSchedule')}
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            {pageInfo.totalPages > 1 && (
              <Pagination
                page={page}
                totalPages={pageInfo.totalPages}
                onPageChange={setPage}
                shown={chapters.length}
                total={pageInfo.totalCount}
                unit={t('matrix.chapterUnit')}
                disabled={loading}
              />
            )}
          </>
        )}
      </section>

      {/* Modals */}
      {publishingChapter && (
        <PublishScheduleModal
          isOpen={!!publishingChapter}
          chapterId={publishingChapter.id}
          chapterNumber={publishingChapter.chapterNumber}
          chapterTitle={publishingChapter.title}
          onClose={() => setPublishingChapter(null)}
          onSuccess={fetchChapters}
          onShowToast={onShowToast}
        />
      )}

      {reviewingChapter && (
        <ChapterReviewsModal
          isOpen={!!reviewingChapter}
          chapterId={reviewingChapter.id}
          chapterNumber={reviewingChapter.chapterNumber}
          chapterTitle={reviewingChapter.title}
          onClose={() => setReviewingChapter(null)}
        />
      )}

      {snapshotChapter && (
        <ChapterProvenanceModal
          seriesId={snapshotChapter.seriesId}
          chapterId={snapshotChapter.id}
          chapterNumber={snapshotChapter.chapterNumber}
          chapterTitle={snapshotChapter.title}
          viewerRole='Publisher'
          onClose={() => setSnapshotChapter(null)}
        />
      )}

      {readingChapter && (
        <ChapterReaderModal
          isOpen={!!readingChapter}
          chapterId={readingChapter.id}
          chapterNumber={readingChapter.chapterNumber}
          chapterTitle={readingChapter.title}
          onClose={() => setReadingChapter(null)}
        />
      )}
    </div>
  );
};
