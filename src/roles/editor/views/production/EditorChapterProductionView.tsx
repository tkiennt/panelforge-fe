import React, { useMemo, useState, useEffect } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { seriesService } from '@/services/series.service';
import { assignmentService } from '@/services/assignment.service';
import { pipelineService } from '@/services/pipeline.service';
import { useEditorQueue } from '@/roles/editor/hooks/useEditorQueue';
import { resolveApprovalGateStages } from '@/roles/editor/views/scroll-review/scrollReviewUtils';
import { PhasePill } from '@/shared/ui/dashboard/PhasePill';
import { SegTabs, type SegTabItem } from '@/shared/ui/dashboard/SegTabs';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { ChapterCardList } from './ChapterCardList';
import { resolveChapterPhase } from './chapterPhaseUtils';
import { ChapterReviewTab } from './ChapterReviewTab';
import { ChapterHistoryDrawer } from './ChapterHistoryDrawer';
import { buildScriptReviewUrl, buildTaskReviewUrl } from '@/app/routePaths';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';

const THREE_PHASES = [
  { name: 'Tiền sản xuất', subtitle: 'Bạn duyệt kịch bản · Bible' },
  { name: 'Sản xuất', subtitle: 'Bạn duyệt bố cục → trang cuối' },
  { name: 'Hậu kỳ', subtitle: 'Producer chốt · bản dịch' },
];

const VALID_TABS = ['script', 'pipeline', 'review', 'translations'] as const;
type ProductionTabId = (typeof VALID_TABS)[number];

export const EditorChapterProductionView: React.FC = () => {
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();

  const { t, lang } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [isChapterHistoryOpen, setIsChapterHistoryOpen] = useState(false);

  // 1. Dữ liệu Series
  const {
    data: series,
    isLoading: isSeriesLoading,
    isError: isSeriesError,
    error: seriesError,
    refetch: refetchSeries,
  } = useQuery({
    queryKey: ['series', seriesId],
    queryFn: () => seriesService.getSeriesById(seriesId),
    enabled: Boolean(seriesId),
  });

  // 2. Dữ liệu Pipeline để xác định Gate 1 thật
  const { data: seriesPipeline } = useQuery({
    queryKey: ['series-pipeline', seriesId],
    queryFn: () => pipelineService.getSeriesPipeline(seriesId),
    enabled: Boolean(seriesId),
  });

  // 3. Dữ liệu Chapters của series
  const {
    data: chaptersData,
    isLoading: isChaptersLoading,
    isError: isChaptersError,
    error: chaptersError,
    refetch: refetchChapters,
  } = useQuery({
    queryKey: ['chapters', seriesId],
    queryFn: () => chapterService.getChaptersBySeries(seriesId, 1, 100),
    enabled: Boolean(seriesId),
  });

  const chapters: ChapterDto[] = useMemo(() => {
    if (!chaptersData) return [];
    if (Array.isArray(chaptersData)) return chaptersData;
    return (chaptersData as { items?: ChapterDto[] }).items || [];
  }, [chaptersData]);

  // 4. Tiến độ series
  const { data: seriesProgress } = useQuery({
    queryKey: ['series-progress', seriesId],
    queryFn: () => seriesService.getSeriesProgress(seriesId),
    enabled: Boolean(seriesId),
  });

  // 5. Hàng đợi editor
  const { countsByChapter, queue } = useEditorQueue(workspaceId);

  // Phân chia chương chưa phát hành và đã phát hành
  const { activeChapters, publishedChapters } = useMemo(() => {
    const sorted = [...chapters].sort((a, b) => a.chapterNumber - b.chapterNumber);
    const act: ChapterDto[] = [];
    const rel: ChapterDto[] = [];
    for (const ch of sorted) {
      if (resolveChapterPhase(ch.status) === 'published') {
        rel.push(ch);
      } else {
        act.push(ch);
      }
    }
    return { activeChapters: act, publishedChapters: rel };
  }, [chapters]);

  // Tính chương mặc định theo đúng brief gốc:
  // 1. Chương đang Sản xuất đầu tiên -> 2. Chương đang làm đầu tiên -> 3. Chương đã phát hành mới nhất
  const defaultChapter = useMemo(() => {
    const inProd = activeChapters.find((c) => resolveChapterPhase(c.status) === 'production');
    if (inProd) return inProd;
    if (activeChapters.length > 0) return activeChapters[0];
    if (publishedChapters.length > 0) return publishedChapters[publishedChapters.length - 1];
    return chapters[0] || null;
  }, [activeChapters, publishedChapters, chapters]);

  // Phân giải chương đang chọn từ searchParams hoặc mặc định
  const chapterQueryParam = searchParams.get('chapter');
  const selectedChapter = useMemo(() => {
    if (chapterQueryParam) {
      const match = chapters.find(
        (c) => c.id === chapterQueryParam || String(c.chapterNumber) === chapterQueryParam,
      );
      if (match) return match;
    }
    return defaultChapter;
  }, [chapters, chapterQueryParam, defaultChapter]);

  // Giai đoạn chương đang chọn
  const currentChapterPhase = useMemo(() => {
    if (!selectedChapter) return 'preProduction';
    return resolveChapterPhase(selectedChapter.status);
  }, [selectedChapter]);

  const isCurrentChapterPublished = currentChapterPhase === 'published';

  // Tab mặc định theo giai đoạn: Tiền SX -> script, còn lại -> review
  const defaultTab: ProductionTabId = useMemo(() => {
    return currentChapterPhase === 'preProduction' ? 'script' : 'review';
  }, [currentChapterPhase]);

  // Xác thực tab hợp lệ
  const rawTabParam = searchParams.get('tab');
  const activeTab: ProductionTabId = useMemo(() => {
    if (rawTabParam && (VALID_TABS as readonly string[]).includes(rawTabParam)) {
      return rawTabParam as ProductionTabId;
    }
    return defaultTab;
  }, [rawTabParam, defaultTab]);

  // 6. Dữ liệu TaskGrid của chương đang chọn
  const {
    data: taskGrid = null,
    isLoading: isTaskGridLoading,
    isError: isTaskGridError,
    error: taskGridError,
    refetch: refetchTaskGrid,
  } = useQuery({
    queryKey: ['task-grid', selectedChapter?.id],
    queryFn: () => (selectedChapter ? assignmentService.getTaskGrid(selectedChapter.id) : null),
    enabled: Boolean(selectedChapter?.id),
  });

  // 7. Dữ liệu ChangeRequests của chương đang chọn
  const {
    data: changeRequests = [],
    isLoading: isCrLoading,
    isError: isCrError,
    error: crError,
    refetch: refetchCr,
  } = useQuery({
    queryKey: ['change-requests', selectedChapter?.id],
    queryFn: () => (selectedChapter ? assignmentService.getChangeRequests(selectedChapter.id) : []),
    enabled: Boolean(selectedChapter?.id),
  });

  // 8. Dữ liệu Kịch bản của chương đang chọn
  const {
    data: scriptWorkingCopy = null,
    isLoading: isScriptLoading,
    isError: isScriptError,
    error: scriptError,
    refetch: refetchScript,
  } = useQuery({
    queryKey: ['script-working-copy', selectedChapter?.id],
    queryFn: () =>
      selectedChapter ? chapterService.getScriptWorkingCopy(selectedChapter.id) : null,
    enabled: Boolean(selectedChapter?.id && activeTab === 'review'),
  });

  // Số trang thật
  const totalPages = taskGrid?.pages?.length ?? selectedChapter?.pagesCount ?? 0;

  // Xác thực page hợp lệ
  const rawPageParam = searchParams.get('page');
  const parsedPage = parseInt(rawPageParam || '1', 10);
  const activePage = useMemo(() => {
    if (totalPages === 0) return 1;
    if (isNaN(parsedPage) || parsedPage < 1) return 1;
    if (parsedPage > totalPages) return totalPages;
    return parsedPage;
  }, [parsedPage, totalPages]);

  // Đồng bộ URL với replace khi query param thiếu hoặc không hợp lệ
  useEffect(() => {
    if (!selectedChapter) return;
    const currentChapterQuery = searchParams.get('chapter');
    const currentTabQuery = searchParams.get('tab');
    const currentPageQuery = searchParams.get('page');

    const shouldSetChapter = currentChapterQuery !== selectedChapter.id;
    const shouldSetTab =
      !currentTabQuery || !(VALID_TABS as readonly string[]).includes(currentTabQuery);
    const shouldSetPage = !currentPageQuery || parseInt(currentPageQuery, 10) !== activePage;

    if (shouldSetChapter || shouldSetTab || shouldSetPage) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('chapter', selectedChapter.id);
          next.set('tab', shouldSetTab ? defaultTab : (currentTabQuery as string));
          next.set('page', String(activePage));
          return next;
        },
        { replace: true },
      );
    }
  }, [selectedChapter, defaultTab, activePage, searchParams, setSearchParams]);

  // Xác định Gate 1 stage ID thật từ pipeline
  const gate1StageId = useMemo(() => {
    if (!seriesPipeline?.stages || seriesPipeline.stages.length === 0) return null;
    const gateStages = resolveApprovalGateStages(seriesPipeline.stages, [taskGrid]);
    return gateStages[0]?.id || null;
  }, [seriesPipeline?.stages, taskGrid]);

  // Chuyển chọn chương
  const handleSelectChapter = (ch: ChapterDto) => {
    const ph = resolveChapterPhase(ch.status);
    const isRel = ph === 'published';
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('chapter', ch.id);
        next.set('page', '1');
        const curTab = next.get('tab') || (ph === 'preProduction' ? 'script' : 'review');
        if (isRel && curTab === 'script') {
          next.set('tab', 'review');
        } else {
          next.set('tab', curTab);
        }
        return next;
      },
      { replace: false },
    );
  };

  // Chọn chương đã phát hành từ dropdown
  const handleSelectPublished = (chapterId: string) => {
    const ch = publishedChapters.find(
      (c) => c.id === chapterId || String(c.chapterNumber) === chapterId,
    );
    if (!ch) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('chapter', ch.id);
        next.set('page', '1');
        const curTab = next.get('tab') || 'review';
        if (curTab === 'script') {
          next.set('tab', 'review');
        }
        return next;
      },
      { replace: false },
    );
  };

  const handleTabChange = (tabId: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', tabId);
      return next;
    });
  };

  const handlePageChange = (p: number) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('page', String(p));
      return next;
    });
  };

  const tabItems: SegTabItem[] = [
    { id: 'script', label: t('production.tabs.script', 'Kịch bản') },
    { id: 'pipeline', label: t('production.tabs.pipeline', 'Pipeline') },
    { id: 'review', label: t('production.tabs.review', 'Duyệt trang') },
    { id: 'translations', label: t('production.tabs.translations', 'Bản dịch') },
  ];

  // Tìm mục chờ duyệt đầu tiên của chương trong editor queue
  const firstPendingQueueItem = useMemo(() => {
    if (!selectedChapter) return null;
    return queue.find((q) => q.chapterId === selectedChapter.id) || null;
  }, [queue, selectedChapter]);

  // Tiến độ 3 giai đoạn
  const stepIdx = useMemo(() => {
    if (currentChapterPhase === 'preProduction') return 0;
    if (currentChapterPhase === 'production') return 1;
    if (currentChapterPhase === 'postProduction') return 2;
    return 3;
  }, [currentChapterPhase]);

  const seriesTitle = series?.title || 'Series';

  const formatDueDate = (isoString?: string | null): string => {
    if (!isoString) return '—';
    try {
      const d = new Date(isoString);
      if (isNaN(d.getTime())) return isoString;
      return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'vi-VN', {
        day: '2-digit',
        month: '2-digit',
      }).format(d);
    } catch {
      return isoString;
    }
  };

  if (isChaptersLoading || isSeriesLoading) {
    return (
      <div className='min-h-0 flex-1 p-6 space-y-4' data-testid='production-view-loading'>
        <Skeleton className='h-8 w-48 rounded-lg' />
        <Skeleton className='h-4 w-72 rounded-lg' />
        <div className='grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 pt-2'>
          <Skeleton className='h-28 rounded-xl' />
          <Skeleton className='h-28 rounded-xl' />
          <Skeleton className='h-28 rounded-xl' />
          <Skeleton className='h-28 rounded-xl' />
        </div>
      </div>
    );
  }

  if (isChaptersError || isSeriesError) {
    return (
      <div className='min-h-0 flex-1 p-6' data-testid='production-view-error'>
        <Alert
          tone='danger'
          title='Không thể tải thông tin sản xuất'
          action={
            <button
              type='button'
              onClick={() => {
                refetchChapters();
                refetchSeries();
              }}
              className='text-xs font-bold underline hover:no-underline'
            >
              Thử lại
            </button>
          }
        >
          {(chaptersError as Error)?.message ||
            (seriesError as Error)?.message ||
            'Đã có lỗi xảy ra khi nạp danh sách chương.'}
        </Alert>
      </div>
    );
  }

  if (chapters.length === 0) {
    return (
      <div className='min-h-0 flex-1 p-6'>
        <EmptyState
          title='Series chưa có chương nào'
          description='Chưa có chương nào được tạo trong series này.'
        />
      </div>
    );
  }

  return (
    <div className='min-h-0 flex-1 bg-stone-50/50 font-sans text-stone-900 p-4 sm:p-6 space-y-5 overflow-y-auto'>
      {/* 1. Page Header */}
      <header className='space-y-0.5'>
        <h1 className='text-xl font-bold font-serif tracking-tight text-stone-900'>
          {t('production.title', 'Sản xuất chương')}
        </h1>
        <p className='text-xs text-stone-500'>
          {seriesTitle} ·{' '}
          {t('production.subtitle', 'chọn chương để duyệt kịch bản, trang hoặc bản dịch')}
        </p>
      </header>

      {/* 2. Hàng thẻ chương (role="radiogroup") */}
      <ChapterCardList
        activeChapters={activeChapters}
        publishedChapters={publishedChapters}
        selectedChapter={selectedChapter}
        seriesProgressChapters={seriesProgress?.chapters}
        countsByChapter={countsByChapter}
        onSelectChapter={handleSelectChapter}
        onSelectPublishedChapter={handleSelectPublished}
      />

      {/* 3. Panel chương */}
      {selectedChapter && (
        <div className='bg-white rounded-2xl border border-stone-200/90 p-4 sm:p-5 shadow-xs space-y-4'>
          {/* Hàng thông tin chương + Nút lịch sử + Tabs */}
          <div className='flex flex-wrap items-center justify-between gap-3'>
            <div className='flex flex-wrap items-center gap-2.5'>
              <h2 className='text-base font-bold text-stone-900'>
                Ch.{selectedChapter.chapterNumber} ·{' '}
                {selectedChapter.title || `Chương ${selectedChapter.chapterNumber}`}
              </h2>
              <PhasePill chapterStatus={selectedChapter.status} />
              <span className='text-xs text-stone-500'>
                {totalPages} trang ·{' '}
                {isCurrentChapterPublished
                  ? `Phát hành ${formatDueDate(selectedChapter.publishedAt)}`
                  : `Hạn ${formatDueDate(selectedChapter.targetReleaseDate)}`}
              </span>
            </div>

            <div className='flex items-center gap-3'>
              <button
                type='button'
                onClick={() => setIsChapterHistoryOpen(true)}
                className='px-3 py-1.5 text-xs font-semibold rounded-lg border border-stone-300 hover:bg-stone-50 text-stone-700 transition-colors'
              >
                Lịch sử
              </button>

              <SegTabs
                items={tabItems}
                value={activeTab}
                onChange={handleTabChange}
                aria-label='Phân đoạn sản xuất chương'
              />
            </div>
          </div>

          {/* Thanh 3 giai đoạn */}
          <div className='grid grid-cols-1 md:grid-cols-3 gap-3 p-3 bg-stone-50/70 rounded-xl border border-stone-200/80'>
            {THREE_PHASES.map((p, i) => {
              const isDone = stepIdx > i || stepIdx === 3;
              const isCurrent = stepIdx === i && stepIdx < 3;
              return (
                <div
                  key={p.name}
                  className={cn(
                    'flex items-center gap-2.5 p-2 rounded-lg border transition-all',
                    isCurrent
                      ? 'bg-white border-orange-500 shadow-xs'
                      : isDone
                        ? 'bg-emerald-50/50 border-emerald-200'
                        : 'bg-stone-100/40 border-transparent opacity-60',
                  )}
                >
                  <span
                    className={cn(
                      'size-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0',
                      isDone
                        ? 'bg-emerald-500 text-white'
                        : isCurrent
                          ? 'bg-orange-500 text-white'
                          : 'bg-stone-200 text-stone-500',
                    )}
                  >
                    {isDone ? '✓' : i + 1}
                  </span>
                  <div className='min-w-0'>
                    <div className='text-xs font-bold text-stone-900'>{p.name}</div>
                    <div className='text-xs text-stone-500 truncate'>{p.subtitle}</div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 4. Nội dung tab */}
          <div className='pt-2'>
            {activeTab === 'script' && (
              <EmptyState
                title='Kịch bản chương'
                description='Duyệt kịch bản và Series Bible của chương này.'
                action={
                  <Link
                    to={buildScriptReviewUrl(workspaceId, seriesId, selectedChapter.id)}
                    className='btn-cta-primary px-4 py-2 text-xs font-semibold rounded-lg'
                  >
                    Mở kịch bản
                  </Link>
                }
              />
            )}

            {activeTab === 'pipeline' && (
              <EmptyState
                title='Pipeline sản xuất'
                description='Theo dõi tiến độ các công đoạn phác thảo, đi nét, tô màu và chữ của chương.'
              />
            )}

            {activeTab === 'translations' && (
              <EmptyState
                title='Bản dịch chương'
                description='Duyệt bản dịch đa ngôn ngữ cho các bóng thoại trong chương.'
              />
            )}

            {activeTab === 'review' && (
              <div className='space-y-3'>
                {/* Nếu chương đang sản xuất còn mục duyệt được thì có nút mở đúng mục chờ */}
                {firstPendingQueueItem?.target?.taskId && currentChapterPhase === 'production' && (
                  <div className='flex items-center justify-between p-3 rounded-xl bg-orange-50 border border-orange-200 text-xs text-orange-900'>
                    <span>
                      Chương có mục chờ bạn duyệt: <strong>{firstPendingQueueItem.title}</strong>
                    </span>
                    <Link
                      to={buildTaskReviewUrl(
                        workspaceId,
                        seriesId,
                        firstPendingQueueItem.target.taskId,
                        selectedChapter.id,
                      )}
                      className='px-3 py-1.5 font-bold rounded-lg bg-orange-600 text-white hover:bg-orange-700 transition-colors shrink-0'
                    >
                      Mở duyệt bài chờ
                    </Link>
                  </div>
                )}

                {/* Chế độ xem duyệt E10 */}
                <ChapterReviewTab
                  chapter={selectedChapter}
                  taskGrid={taskGrid}
                  isTaskGridLoading={isTaskGridLoading}
                  isTaskGridError={isTaskGridError}
                  taskGridError={taskGridError}
                  onRetryTaskGrid={refetchTaskGrid}
                  gate1StageId={gate1StageId}
                  changeRequests={changeRequests}
                  isCrLoading={isCrLoading}
                  isCrError={isCrError}
                  crError={crError}
                  onRetryCr={refetchCr}
                  scriptWorkingCopy={scriptWorkingCopy}
                  isScriptLoading={isScriptLoading}
                  isScriptError={isScriptError}
                  scriptError={scriptError}
                  onRetryScript={refetchScript}
                  activePage={activePage}
                  onPageChange={handlePageChange}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Drawer Lịch sử chương */}
      {selectedChapter && (
        <ChapterHistoryDrawer
          isOpen={isChapterHistoryOpen}
          onClose={() => setIsChapterHistoryOpen(false)}
          seriesId={seriesId}
          chapter={selectedChapter}
        />
      )}
    </div>
  );
};

export default EditorChapterProductionView;
