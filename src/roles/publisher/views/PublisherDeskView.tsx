import { StatusText } from '@/shared/ui/dashboard/StatusText';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { publisherPaths } from '../lib/publisherPaths';
import { Send, BookOpen, History, RefreshCw, FileStack, BookMarked, X } from 'lucide-react';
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
import { Button, Pagination, SearchInput, Tabs, Spinner } from '@/shared/ui';
import { workDeadlineBucket, formatWorkDeadline } from '@/shared/lib/workDisplay';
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
  useEffect(() => setActiveTab(initialTab), [initialTab]);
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
    } catch {
      if (request !== chapterRequest.current) return;
      setLoadError(true);
    } finally {
      if (request === chapterRequest.current) setLoading(false);
    }
  }, [effectiveWorkspaceId, selectedSeriesId, searchQuery, activeTab, page]);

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
  const countLabel = (count: number) => (loading || loadError || !count ? '' : ' (' + count + ')');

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
    <div className='min-w-0 space-y-4 px-4 py-4 md:px-7 md:pt-5 md:pb-10 max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10 max-sm:[&_a]:min-h-10 max-sm:[&_input:not([type=checkbox]):not([type=radio])]:min-h-10 max-sm:[&_select]:min-h-10'>
      <header className='flex flex-wrap items-center justify-between gap-2'>
        <h1 className='text-xl font-bold'>
          {t(isSchedulePage ? 'desk.scheduleTitle' : 'desk.title')}
        </h1>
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
            variant='secondary'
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
      </header>
      <section
        aria-label={t('desk.tableTitleAll')}
        data-testid='publisher-desk-release-queue'
        className='border border-studio-ink bg-studio-paper-pure'
      >
        <Tabs
          idPrefix='desk'
          className='px-3 max-sm:[&_button]:px-1.5 max-sm:[&_button]:text-xs'
          aria-label={t('desk.tableTitleAll')}
          value={activeTab}
          onChange={(id) => setActiveTab(id as typeof activeTab)}
          items={[
            {
              id: 'approved',
              label: t('desk.tabPending') + countLabel(tabTotals.approved),
            },
            {
              id: 'published',
              label: t('desk.tabPublished') + countLabel(tabTotals.published),
            },
            {
              id: 'all',
              label: t('desk.tabAll') + countLabel(tabTotals.approved + tabTotals.published),
            },
          ]}
        />
        <div
          role='tabpanel'
          id={`desk-panel-${activeTab}`}
          aria-labelledby={`desk-tab-${activeTab}`}
        >
          <details className='border-b border-studio-line-soft px-4 py-2'>
            <summary className='focus-ring w-fit cursor-pointer text-sm font-medium text-studio-ink max-sm:min-h-10 max-sm:py-2.5'>
              {t(hasFilters ? 'desk.activeFilters' : 'desk.filters')}
            </summary>
            <div className='flex flex-wrap items-center gap-3 pt-3'>
              {/* Studio Filter */}
              {!scopedWorkspaceId && (
                <div className='max-w-full'>
                  <select
                    aria-label={t('desk.studioFilter')}
                    value={selectedWorkspaceId}
                    onChange={(e) => {
                      setSelectedWorkspaceId(e.target.value);
                      setSelectedSeriesId('');
                    }}
                    className='text-xs font-medium max-w-full bg-studio-paper-pure border border-studio-line-control px-3 py-2 text-studio-ink focus:outline-none focus:ring-2 focus:ring-studio-accent/30 cursor-pointer min-w-[160px]'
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
              <div className='max-w-full'>
                <select
                  aria-label={t('desk.seriesFilter')}
                  value={selectedSeriesId}
                  onChange={(e) => setSelectedSeriesId(e.target.value)}
                  className='text-xs font-medium max-w-full bg-studio-paper-pure border border-studio-line-control px-3 py-2 text-studio-ink focus:outline-none focus:ring-2 focus:ring-studio-accent/30 cursor-pointer min-w-[180px]'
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
              <div className='max-w-full'>
                <select
                  aria-label={t('matrix.filterByLanguage')}
                  value={selectedLanguage}
                  onChange={(e) => setSelectedLanguage(e.target.value)}
                  className='text-xs font-medium max-w-full bg-studio-paper-pure border border-studio-line-control px-3 py-2 text-studio-ink focus:outline-none focus:ring-2 focus:ring-studio-accent/30 cursor-pointer min-w-[160px]'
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
                aria-label={t('desk.searchPlaceholder')}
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
              className='px-4 py-2'
              block
              message={t('desk.loadErrorTitle')}
              onRetry={() => void fetchChapters()}
            />
          ) : filteredChapters.length === 0 ? (
            <div className='p-12 text-center text-studio-ink-muted space-y-2'>
              <div className='text-sm'>
                {activeTab === 'approved'
                  ? t('desk.emptyApprovedTitle')
                  : t('desk.emptyOtherTitle')}
              </div>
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
                  ].filter(Boolean);

                  return (
                    <li
                      key={chap.id}
                      className='flex flex-wrap items-center justify-between gap-3 px-4 py-3.5'
                    >
                      <div className='min-w-0 flex-[1_1_19rem] space-y-1 [overflow-wrap:anywhere]'>
                        <div className='flex flex-wrap items-center gap-2'>
                          <h3 className='min-w-0 break-words text-sm font-semibold text-studio-ink'>
                            {t('desk.chapterNumber', { number: chap.chapterNumber })}
                            {' · '}
                            {chap.title || t('desk.untitled')}
                          </h3>
                          {isPending && (
                            <StatusText
                              tone={
                                workDeadlineBucket(chap.targetReleaseDate) === 'overdue'
                                  ? 'rework'
                                  : 'todo'
                              }
                            >
                              {t('desk.badgePending')}
                            </StatusText>
                          )}
                          {chap.publishedAt && (
                            <StatusText tone={isScheduled ? 'waiting' : 'done'}>
                              {isScheduled
                                ? t('desk.scheduledLine', { date: formatDate(chap.publishedAt) })
                                : t('desk.publishedAt', { date: formatDate(chap.publishedAt) })}
                            </StatusText>
                          )}
                        </div>
                        <p className='text-xs text-studio-ink-muted tabular-nums'>
                          {facts.join(' · ')}
                          {chap.targetReleaseDate && (
                            <span
                              className={
                                isPending &&
                                workDeadlineBucket(chap.targetReleaseDate) === 'overdue'
                                  ? 'text-studio-danger'
                                  : undefined
                              }
                            >
                              {' '}
                              ·{' '}
                              {t('desk.targetReleaseDate', {
                                date: formatWorkDeadline(chap.targetReleaseDate, lang),
                              })}
                            </span>
                          )}
                        </p>
                        {editions.length > 0 && (
                          <p className='flex flex-wrap items-center gap-x-3 gap-y-1 text-xs'>
                            {editions.map((ed) => {
                              const st = getEditionStatusDisplay(ed, lang);
                              const returned = !ed.isHandedOver && ed.sendBackReason;
                              const label = returned
                                ? t('payments.edition.sendBack.sentNote', { reason: returned })
                                : st.label;
                              return (
                                <Link
                                  key={ed.id}
                                  to={`${publisherPaths.chapter(chap.workspaceId, chap.seriesId, chap.id)}?section=editions&lang=${ed.languageCode.toLowerCase()}`}
                                  title={`${formatContentLanguageName(ed.languageCode, lang)}: ${label}`}
                                  aria-label={`${formatContentLanguageName(ed.languageCode, lang)}: ${label}`}
                                  className='focus-ring inline-flex items-center gap-1.5 rounded-none text-studio-ink-muted hover:text-studio-accent-text'
                                >
                                  <StatusText
                                    tone={
                                      returned
                                        ? 'rework'
                                        : st.key === 'published'
                                          ? 'done'
                                          : st.key === 'approved'
                                            ? 'todo'
                                            : 'waiting'
                                    }
                                  >
                                    {ed.languageCode.toUpperCase()} · {label}
                                  </StatusText>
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

                      <div className='flex max-w-full flex-wrap items-center gap-2 max-sm:[&_button]:grow'>
                        <Button
                          size='sm'
                          variant='secondary'
                          onClick={() => setReviewingChapter(chap)}
                          title={t('desk.historyTooltip')}
                          leadingIcon={<History />}
                        >
                          {t('detail.reviewHistory')}
                        </Button>
                        <Button
                          size='sm'
                          variant='secondary'
                          onClick={() => setSnapshotChapter(chap)}
                          title={t('desk.manifestTooltip')}
                          leadingIcon={<FileStack />}
                        >
                          {t('detail.viewManifest')}
                        </Button>
                        {chap.status === 'HandedOffAndPublished' && (
                          <Button
                            size='sm'
                            variant='secondary'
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
                            variant={
                              chap ===
                                filteredChapters.find((c) => c.status === 'ChapterApproved') &&
                              !publishingChapter
                                ? 'primary'
                                : 'secondary'
                            }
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
        </div>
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
