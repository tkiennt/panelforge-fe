import React, { useState, useMemo, useEffect } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquare } from 'lucide-react';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { isForbiddenError, retryUnlessForbidden, seriesService } from '@/services/series.service';
import { pipelineService } from '@/services/pipeline.service';
import { assignmentService } from '@/services/assignment.service';
import { pageService } from '@/services/page.service';
import { authService } from '@/services/auth.service';
import { previewLinkService } from '@/services/previewLink.service';
import { PreviewLinksModal } from '@/shared/modals/PreviewLinksModal';
import { useToast } from '@/shared/context/ToastContext';
import { useEditorQueue } from '@/roles/editor/hooks';
import { SegTabs, type SegTabItem } from '@/shared/ui/dashboard/SegTabs';
import { PhasePill } from '@/shared/ui/dashboard/PhasePill';
import { formatDate } from '@/shared/ui/dashboard/format';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import { PageHeader } from '@/shared/ui/Surface';
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog';
import { resolveApprovalGateStages } from '@/roles/editor/views/scroll-review/scrollReviewUtils';
import { buildScriptReviewUrl, buildTaskReviewUrl } from '@/app/routePaths';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { ScriptTab } from './ScriptTab';
import { ChapterReviewTab } from './ChapterReviewTab';
import { TranslationsTab } from './TranslationsTab';
import { ChapterHistoryDrawer } from './ChapterHistoryDrawer';
import { PageNotesSection } from './PageNotesSection';
import { ReadTab } from '@/shared/features/production/ReadTab';
import { GridTab } from '@/shared/features/production/GridTab';
import { PipelineTab } from '@/shared/features/production/PipelineTab';
import { ChapterPicker, type ChapterPickerItem } from '@/shared/features/production/ChapterPicker';
import { ChapterProvenanceModal } from '@/shared/features/provenance/ChapterProvenanceModal';
import { computePhaseProgress, isChapterLocked, resolveChapterPhase } from './chapterPhaseUtils';

export type ProductionTabId = 'script' | 'pipeline' | 'grid' | 'review' | 'read' | 'translations';

const VALID_TABS: readonly ProductionTabId[] = [
  'script',
  'pipeline',
  'grid',
  'review',
  'read',
  'translations',
] as const;

export interface EditorChapterProductionViewProps {
  workspaceRole?: string | null;
}

export const EditorChapterProductionView: React.FC<EditorChapterProductionViewProps> = ({
  workspaceRole,
}) => {
  const { t } = useTranslation();
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const [isChapterHistoryOpen, setIsChapterHistoryOpen] = useState(false);
  const [historyPageNumber, setHistoryPageNumber] = useState<number | null>(null);
  const [isProvenanceOpen, setIsProvenanceOpen] = useState(false);
  const [isPreviewFeedbackOpen, setIsPreviewFeedbackOpen] = useState(false);
  const [renderTime] = useState(() => Date.now());
  const queryClient = useQueryClient();
  const toast = useToast();

  const openChapterHistory = (pageNumber: number | null = null) => {
    setHistoryPageNumber(pageNumber);
    setIsChapterHistoryOpen(true);
  };

  // 0. Thông tin người dùng hiện tại
  const {
    data: me,
    isLoading: isMeLoading,
    isError: isMeError,
    refetch: refetchMe,
  } = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: () => authService.getMe(),
    staleTime: 5 * 60 * 1000,
  });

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
  const {
    data: seriesPipeline,
    isLoading: isPipelineLoading,
    isError: isPipelineError,
    error: pipelineError,
    refetch: refetchPipeline,
  } = useQuery({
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
  const {
    data: seriesProgress,
    error: seriesProgressError,
    refetch: refetchSeriesProgress,
  } = useQuery({
    queryKey: ['series-progress', seriesId],
    queryFn: () => seriesService.getSeriesProgress(seriesId),
    enabled: Boolean(seriesId),
    retry: retryUnlessForbidden,
  });
  const seriesProgressFailed =
    Boolean(seriesProgressError) && !isForbiddenError(seriesProgressError);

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

  const { pickerInProgress, pickerPublished } = useMemo(() => {
    const progressById = new Map((seriesProgress?.chapters ?? []).map((p) => [p.chapterId, p]));
    const toItem = (ch: ChapterDto): ChapterPickerItem => {
      const phase = resolveChapterPhase(ch.status);
      return {
        chapter: ch,
        phase,
        prog: computePhaseProgress(phase, progressById.get(ch.id)),
        targetReleaseDate: ch.targetReleaseDate,
      };
    };
    return {
      pickerInProgress: activeChapters.map(toItem),
      pickerPublished: publishedChapters.map(toItem),
    };
  }, [activeChapters, publishedChapters, seriesProgress?.chapters]);

  // Chương mặc định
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
  const isPreviewPhase =
    currentChapterPhase === 'postProduction' || currentChapterPhase === 'published';
  // Chương mở lại sản xuất vẫn có phản hồi cần chuyển thành yêu cầu sửa (BE chỉ cho khi InProduction)
  const canLoadPreviewFeedback = isPreviewPhase || currentChapterPhase === 'production';

  const previewFeedbackQuery = useQuery({
    queryKey: ['chapters', selectedChapter?.id, 'previewFeedback'],
    queryFn: () => previewLinkService.getPreviewFeedback(selectedChapter!.id),
    enabled: Boolean(selectedChapter?.id) && canLoadPreviewFeedback,
    staleTime: 30 * 1000,
  });
  const hasPreviewFeedback =
    isPreviewPhase ||
    (currentChapterPhase === 'production' && (previewFeedbackQuery.data?.length ?? 0) > 0);
  const untriagedFeedbackCount = previewFeedbackQuery.data?.filter(
    (f) => f.status === 'New',
  ).length;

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

  // 7. Dữ liệu Pages thật của chương (không nuốt lỗi, không MOCK_PAGES)
  const {
    data: pagesData,
    isLoading: isPagesLoading,
    isError: isPagesError,
    error: pagesError,
    refetch: refetchPages,
  } = useQuery({
    queryKey: ['chapters', selectedChapter?.id, 'pages', 'strict'],
    queryFn: () => (selectedChapter ? pageService.fetchPagesByChapter(selectedChapter.id) : []),
    enabled: Boolean(selectedChapter?.id),
  });

  // Danh sách trang thật sắp xếp theo pageNumber
  const realPages = useMemo(() => {
    if (pagesData && pagesData.length > 0) {
      return [...pagesData].sort((a, b) => a.pageNumber - b.pageNumber);
    }
    if (taskGrid?.pages && taskGrid.pages.length > 0) {
      return [...taskGrid.pages].sort((a, b) => a.pageNumber - b.pageNumber);
    }
    return [];
  }, [pagesData, taskGrid?.pages]);

  // 8. Dữ liệu ChangeRequests của chương đang chọn (không nuốt lỗi)
  const {
    data: changeRequests = [],
    isLoading: isCrLoading,
    isError: isCrError,
    error: crError,
    refetch: refetchCr,
  } = useQuery({
    queryKey: ['chapters', selectedChapter?.id, 'changeRequests', 'strict'],
    queryFn: () =>
      selectedChapter ? assignmentService.fetchChangeRequests(selectedChapter.id) : [],
    enabled: Boolean(selectedChapter?.id),
  });

  // 9. Dữ liệu Kịch bản của chương đang chọn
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
  const totalPages = realPages.length > 0 ? realPages.length : (selectedChapter?.pagesCount ?? 0);

  // Xác thực page hợp lệ: tìm theo pageNumber, không theo vị trí mảng (có thể là 1, 3, 5)
  const rawPageParam = searchParams.get('page');
  const rawPageIdParam = searchParams.get('pageId');
  const pageNumberFromId = rawPageIdParam
    ? realPages.find((p) => p.id === rawPageIdParam)?.pageNumber
    : undefined;
  const parsedPage = pageNumberFromId ?? (rawPageParam ? parseInt(rawPageParam, 10) : 1);
  const activePage = useMemo(() => {
    if (realPages.length === 0) return 1;
    if (isNaN(parsedPage) || parsedPage < 1) return realPages[0].pageNumber;
    const match = realPages.find((p) => p.pageNumber === parsedPage);
    if (match) return match.pageNumber;

    // Tìm trang hợp lệ gần nhất nếu page ngoài phạm vi
    let closest = realPages[0].pageNumber;
    let minDiff = Math.abs(closest - parsedPage);
    for (let i = 1; i < realPages.length; i++) {
      const diff = Math.abs(realPages[i].pageNumber - parsedPage);
      if (diff < minDiff) {
        minDiff = diff;
        closest = realPages[i].pageNumber;
      }
    }
    return closest;
  }, [parsedPage, realPages]);

  // Đồng bộ URL với replace khi query param thiếu hoặc không hợp lệ
  useEffect(() => {
    if (!selectedChapter) return;

    const currentChapterQuery = searchParams.get('chapter');
    const currentTabQuery = searchParams.get('tab');
    const currentPageQuery = searchParams.get('page');

    const shouldSetChapter = currentChapterQuery !== selectedChapter.id;
    const shouldSetTab =
      !currentTabQuery || !(VALID_TABS as readonly string[]).includes(currentTabQuery);

    // Không đổi page khi danh sách trang đang tải, bị lỗi hoặc rỗng. Chỉ sửa khi đã tải thành công và có ít nhất một trang.
    const isPagesReady = !isPagesLoading && !isPagesError && realPages.length > 0;
    const hasPageIdQuery = searchParams.has('pageId');
    const shouldSetPage =
      isPagesReady &&
      (hasPageIdQuery || !currentPageQuery || parseInt(currentPageQuery, 10) !== activePage);

    if (shouldSetChapter || shouldSetTab || shouldSetPage) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (shouldSetChapter) {
            next.set('chapter', selectedChapter.id);
          }
          if (shouldSetTab) {
            next.set('tab', defaultTab);
          }
          if (shouldSetPage) {
            next.set('page', String(activePage));
            next.delete('pageId');
          }
          return next;
        },
        { replace: true },
      );
    }
  }, [
    selectedChapter,
    defaultTab,
    activePage,
    searchParams,
    setSearchParams,
    isPagesLoading,
    isPagesError,
    realPages.length,
  ]);

  // Xác định Gate 1 stage ID thật từ pipeline
  const gate1StageId = useMemo(() => {
    if (!seriesPipeline?.stages || seriesPipeline.stages.length === 0) return null;
    const gateStages = resolveApprovalGateStages(seriesPipeline.stages, [taskGrid]);
    return gateStages[0]?.id || null;
  }, [seriesPipeline?.stages, taskGrid]);

  // Chuyển chọn chương
  // Nháp yêu cầu sửa chưa gửi ở tab Duyệt trang: hỏi trước khi đổi chương hoặc trang
  const [isReviewDirty, setIsReviewDirty] = useState(false);
  const [pendingNavigation, setPendingNavigation] = useState<(() => void) | null>(null);
  const guardNavigation = (navigate: () => void) => {
    if (isReviewDirty) {
      setPendingNavigation(() => navigate);
    } else {
      navigate();
    }
  };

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

  const isEditorRole = ['EDITOR', '4'].includes(String(workspaceRole ?? '').toUpperCase());

  const handleTabChange = (tabId: string, stageId?: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', tabId);
      if (stageId) next.set('stage', stageId);
      else next.delete('stage');
      return next;
    });
  };

  const handleOpenReviewPage = (pageNumber: number) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', 'review');
      next.set('page', String(pageNumber));
      return next;
    });
  };

  const handlePageChange = (p: number, options?: { replace?: boolean }) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('page', String(p));
        return next;
      },
      { replace: options?.replace },
    );
  };

  const canManagePageNotes = ['EDITOR', '4', 'PRODUCER', '1'].includes(
    String(workspaceRole ?? '').toUpperCase(),
  );

  const tabItems: SegTabItem[] = [
    { id: 'script', label: t('production.tabs.script', 'Kịch bản') },
    { id: 'pipeline', label: t('production.tabs.pipeline', 'Pipeline') },
    { id: 'grid', label: t('production.tabs.grid', 'Lưới công đoạn') },
    { id: 'review', label: t('production.tabs.review', 'Duyệt trang') },
    { id: 'read', label: t('production.tabs.read', 'Đọc chương') },
    { id: 'translations', label: t('production.tabs.translations', 'Bản dịch') },
  ];

  // Tìm mục chờ duyệt đầu tiên của chương trong editor queue
  const firstPendingQueueItem = useMemo(() => {
    if (!selectedChapter) return null;
    return queue.find((q) => q.chapterId === selectedChapter.id) || null;
  }, [queue, selectedChapter]);

  // Bằng chứng thật từ assignment V2 của đúng chương này
  const v2QueueItem = useMemo(() => {
    if (!selectedChapter) return null;
    return (
      queue.find(
        (q) =>
          q.chapterId === selectedChapter.id &&
          q.target?.screen === 'E11' &&
          (q.target?.source === 'assignment' || Boolean(q.target?.assignmentId)),
      ) || null
    );
  }, [queue, selectedChapter]);

  const v2LegacyTaskUrl = useMemo(() => {
    if (!v2QueueItem) return null;
    const targetId = v2QueueItem.target?.assignmentId || v2QueueItem.target?.taskId;
    if (!targetId) return null;
    return buildTaskReviewUrl(workspaceId, seriesId, targetId, selectedChapter?.id);
  }, [v2QueueItem, workspaceId, seriesId, selectedChapter?.id]);

  // Chương V2 (assignment, không có ô lưới): không chuyển ghi chú trang thành yêu cầu sửa
  const isV2Chapter =
    currentChapterPhase === 'production' &&
    Boolean(taskGrid) &&
    !isTaskGridLoading &&
    !isTaskGridError &&
    (taskGrid?.tasks ?? []).every((task) => task.status === 'Cancelled') &&
    Boolean(v2QueueItem || v2LegacyTaskUrl);

  // Tiến độ 3 giai đoạn
  const stepIdx = useMemo(() => {
    if (currentChapterPhase === 'preProduction') return 0;
    if (currentChapterPhase === 'production') return 1;
    if (currentChapterPhase === 'postProduction') return 2;
    return 3;
  }, [currentChapterPhase]);

  const seriesTitle = series?.title || 'Series';

  const threePhases = [
    {
      name: t('production.phases.preProduction.name', 'Tiền SX'),
      subtitle: t('production.phases.preProduction.subtitle', 'Kịch bản & Phác thảo'),
    },
    {
      name: t('production.phases.production.name', 'Sản xuất'),
      subtitle: t('production.phases.production.subtitle', 'Đi nét & Tô màu'),
    },
    {
      name: t('production.phases.postProduction.name', 'Hậu kỳ'),
      subtitle: t('production.phases.postProduction.subtitle', 'Bản dịch & Xuất bản'),
    },
  ];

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
          title={t('production.errorLoadingTitle', 'Không thể tải thông tin sản xuất')}
          action={
            <Button
              size='sm'
              variant='secondary'
              onClick={() => {
                refetchChapters();
                refetchSeries();
              }}
            >
              {t('production.retry', 'Thử lại')}
            </Button>
          }
        >
          {(chaptersError as Error)?.message ||
            (seriesError as Error)?.message ||
            t('production.errorLoadingDesc', 'Đã có lỗi xảy ra khi nạp danh sách chương.')}
        </Alert>
      </div>
    );
  }

  if (chapters.length === 0) {
    return (
      <div className='min-h-0 flex-1 p-6'>
        <EmptyState
          title={t('production.emptySeriesTitle', 'Series chưa có chương nào')}
          description={t(
            'production.emptySeriesDesc',
            'Chưa có chương nào được tạo trong series này.',
          )}
        />
      </div>
    );
  }

  return (
    <div className='min-h-0 flex-1 bg-stone-50/50 dark:bg-stone-950 font-sans text-stone-900 dark:text-stone-100 p-4 sm:p-6 space-y-5 overflow-y-auto'>
      {/* 1. Page Header */}
      <PageHeader
        title={t('production.title', 'Sản xuất chương')}
        description={`${seriesTitle} · ${t('production.subtitle', 'Khung điều phối tiến độ & kiểm duyệt theo trang')}`}
      />

      {seriesProgressFailed && (
        <Alert
          tone='danger'
          title={t('production.progressErrorTitle', 'Không tải được tiến độ chương')}
          action={
            <Button size='sm' variant='secondary' onClick={() => void refetchSeriesProgress()}>
              {t('production.retry', 'Thử lại')}
            </Button>
          }
        />
      )}

      <ChapterPicker
        inProgress={pickerInProgress}
        published={pickerPublished}
        selectedId={selectedChapter?.id}
        now={renderTime}
        pendingCounts={countsByChapter}
        showProgress={Boolean(seriesProgress)}
        pendingLabel={(count) =>
          t('production.chapterCards.waitingCount', { count }, `Chờ bạn ${count}`)
        }
        onSelectInProgress={(id) => {
          const ch = activeChapters.find((c) => c.id === id);
          if (ch) guardNavigation(() => handleSelectChapter(ch));
        }}
        onSelectPublished={(id) => guardNavigation(() => handleSelectPublished(id))}
      />

      {/* 3. Panel chương */}
      {selectedChapter && (
        <div className='bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/90 dark:border-stone-800 p-4 sm:p-5 shadow-xs space-y-4'>
          {/* Hàng thông tin chương + Nút lịch sử + Tabs */}
          <div className='flex flex-wrap items-center justify-between gap-3'>
            <div className='flex flex-wrap items-center gap-2.5'>
              <h2 className='text-base font-bold text-stone-900 dark:text-stone-100'>
                {t('production.chapterShort', 'Ch.')}
                {selectedChapter.chapterNumber} ·{' '}
                {selectedChapter.title ||
                  t(
                    'production.chapterCards.defaultChapterTitle',
                    { number: selectedChapter.chapterNumber },
                    `Chương ${selectedChapter.chapterNumber}`,
                  )}
              </h2>
              <PhasePill chapterStatus={selectedChapter.status} />
              <span className='text-xs text-stone-500 dark:text-stone-400'>
                {t('production.totalPages', { count: totalPages }, `${totalPages} trang`)} ·{' '}
                {isCurrentChapterPublished
                  ? t(
                      'production.publishedDate',
                      { date: formatDate(selectedChapter.publishedAt || '') },
                      `Phát hành ${formatDate(selectedChapter.publishedAt || '')}`,
                    )
                  : t(
                      'production.dueDate',
                      { date: formatDate(selectedChapter.targetReleaseDate || '') },
                      `Hạn ${formatDate(selectedChapter.targetReleaseDate || '')}`,
                    )}
              </span>
            </div>

            <div className='flex flex-wrap items-center gap-3'>
              {hasPreviewFeedback && (
                <Button
                  variant='secondary'
                  size='sm'
                  onClick={() => setIsPreviewFeedbackOpen(true)}
                  data-testid='preview-feedback-button'
                >
                  <MessageSquare className='w-3.5 h-3.5 mr-1' aria-hidden='true' />
                  {untriagedFeedbackCount !== undefined
                    ? t(
                        'production.previewFeedbackButtonCount',
                        { count: untriagedFeedbackCount },
                        `Phản hồi xem trước (${untriagedFeedbackCount})`,
                      )
                    : t('production.previewFeedbackButton', 'Phản hồi xem trước')}
                </Button>
              )}
              <Button variant='secondary' size='sm' onClick={() => openChapterHistory()}>
                {t('production.historyButton', 'Lịch sử')}
              </Button>

              <SegTabs
                items={tabItems}
                value={activeTab}
                onChange={handleTabChange}
                aria-label={t('production.segTabsAria', 'Phân đoạn sản xuất chương')}
              />
            </div>
          </div>

          {previewFeedbackQuery.isError && canLoadPreviewFeedback && (
            <Alert
              tone='danger'
              title={t('production.previewFeedbackError', 'Không tải được phản hồi xem trước')}
              action={
                <Button
                  size='sm'
                  variant='secondary'
                  onClick={() => void previewFeedbackQuery.refetch()}
                >
                  {t('production.retry', 'Thử lại')}
                </Button>
              }
            />
          )}

          {/* Thanh 3 giai đoạn */}
          <div className='grid grid-cols-1 md:grid-cols-3 gap-3 p-3 bg-stone-50/70 dark:bg-stone-800/50 rounded-xl border border-stone-200/80 dark:border-stone-800'>
            {threePhases.map((p, i) => {
              const isDone = stepIdx > i || stepIdx === 3;
              const isCurrent = stepIdx === i && stepIdx < 3;
              return (
                <div
                  key={p.name}
                  className={cn(
                    'flex items-center gap-2.5 p-2 rounded-lg border transition-all',
                    isCurrent
                      ? 'bg-white dark:bg-stone-900 border-orange-500 shadow-xs'
                      : isDone
                        ? 'bg-emerald-50/50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
                        : 'bg-stone-100/40 dark:bg-stone-800/40 border-transparent opacity-60',
                  )}
                >
                  <span
                    className={cn(
                      'size-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0',
                      isDone
                        ? 'bg-emerald-500 text-white'
                        : isCurrent
                          ? 'bg-orange-500 text-white'
                          : 'bg-stone-200 dark:bg-stone-700 text-stone-500 dark:text-stone-400',
                    )}
                  >
                    {isDone ? '✓' : i + 1}
                  </span>
                  <div className='min-w-0'>
                    <div className='text-xs font-bold text-stone-900 dark:text-stone-100'>
                      {p.name}
                    </div>
                    <div className='text-xs text-stone-500 dark:text-stone-400 truncate'>
                      {p.subtitle}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 4. Nội dung tab */}
          <div className='pt-2'>
            {activeTab === 'script' && (
              <ScriptTab
                chapter={selectedChapter}
                workspaceId={workspaceId}
                seriesId={seriesId}
                currentUserId={me?.id}
                isEditor={isEditorRole}
              />
            )}

            {activeTab === 'pipeline' && (
              <PipelineTab
                chapterInfo={{
                  chapter: selectedChapter,
                  phase: currentChapterPhase,
                  locked: isChapterLocked(selectedChapter.status),
                }}
                onNavigateTab={(tab, stageId) =>
                  handleTabChange(tab === 'pre' ? 'script' : tab, stageId)
                }
                readOnly
                taskGridQueryKey={['task-grid', selectedChapter.id]}
                gateStageId={gate1StageId}
                pipelineStages={{
                  stages: seriesPipeline?.stages ?? [],
                  isLoading: isPipelineLoading,
                  isError: isPipelineError,
                  onRetry: () => void refetchPipeline(),
                }}
              />
            )}

            {activeTab === 'grid' && (
              <GridTab
                chapterInfo={{ chapter: selectedChapter, phase: currentChapterPhase }}
                workspaceId={workspaceId}
                seriesId={seriesId}
                readOnly
                taskGridQueryKey={['task-grid', selectedChapter.id]}
                onNavigateTab={(tab) => handleTabChange(tab === 'pre' ? 'script' : tab)}
                onOpenReviewPage={handleOpenReviewPage}
              />
            )}

            {activeTab === 'read' && (
              <ReadTab
                chapterInfo={{ chapter: selectedChapter, phase: currentChapterPhase }}
                seriesId={seriesId}
                currentPage={activePage}
                role='editor'
                onSelectPage={handlePageChange}
                onNavigateTab={handleTabChange}
                onOpenHistory={(pageNumber) => openChapterHistory(pageNumber ?? null)}
                renderPageNotes={(ctx) => (
                  <PageNotesSection
                    {...ctx}
                    canManage={canManagePageNotes}
                    canRework={
                      canManagePageNotes && currentChapterPhase === 'production' && !isV2Chapter
                    }
                  />
                )}
              />
            )}

            {activeTab === 'translations' && (
              <TranslationsTab
                chapter={selectedChapter}
                workspaceId={workspaceId}
                originalLanguage={series?.originalLanguage || 'vi'}
                releaseLanguages={
                  series?.releaseLanguages && series.releaseLanguages.length > 0
                    ? series.releaseLanguages
                    : [series?.originalLanguage || 'vi']
                }
                isEditor={isEditorRole}
                currentUserId={me?.id}
              />
            )}

            {activeTab === 'review' && (
              <div className='space-y-3'>
                {/* Chế độ xem duyệt E10 */}
                <ChapterReviewTab
                  chapter={selectedChapter}
                  workspaceId={workspaceId}
                  seriesId={seriesId}
                  currentUserId={me?.id}
                  isMeLoading={isMeLoading}
                  isMeError={isMeError}
                  onRetryMe={refetchMe}
                  workspaceRole={workspaceRole}
                  hasV2Evidence={Boolean(v2QueueItem)}
                  v2LegacyTaskUrl={v2LegacyTaskUrl}
                  taskGrid={taskGrid}
                  pipelineStages={seriesPipeline?.stages}
                  isTaskGridLoading={isTaskGridLoading}
                  isTaskGridError={isTaskGridError}
                  taskGridError={taskGridError}
                  onRetryTaskGrid={refetchTaskGrid}
                  isPipelineLoading={isPipelineLoading}
                  isPipelineError={isPipelineError}
                  pipelineError={pipelineError}
                  onRetryPipeline={refetchPipeline}
                  pages={realPages}
                  isPagesLoading={isPagesLoading}
                  isPagesError={isPagesError}
                  pagesError={pagesError}
                  onRetryPages={refetchPages}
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
                  onPageChange={(p) => guardNavigation(() => handlePageChange(p))}
                  onDirtyChange={setIsReviewDirty}
                  onOpenPageHistory={openChapterHistory}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {selectedChapter && hasPreviewFeedback && (
        <PreviewLinksModal
          isOpen={isPreviewFeedbackOpen}
          onClose={() => {
            setIsPreviewFeedbackOpen(false);
            void queryClient.invalidateQueries({
              queryKey: ['chapters', selectedChapter.id, 'previewFeedback'],
            });
          }}
          chapterId={selectedChapter.id}
          chapterNumber={selectedChapter.chapterNumber}
          chapterTitle={selectedChapter.title}
          chapterStatus={selectedChapter.status}
          workspaceRole='EDITOR'
          onShowToast={(title, desc) => toast.showToast(title, desc)}
        />
      )}

      {/* Drawer Lịch sử chương */}
      {selectedChapter && (
        <ChapterHistoryDrawer
          isOpen={isChapterHistoryOpen}
          onClose={() => setIsChapterHistoryOpen(false)}
          seriesId={seriesId}
          chapterId={selectedChapter.id}
          chapterNumber={selectedChapter.chapterNumber}
          chapterTitle={selectedChapter.title}
          initialPageNumber={historyPageNumber}
          onOpenFullProvenance={() => setIsProvenanceOpen(true)}
        />
      )}

      <ConfirmDialog
        isOpen={pendingNavigation !== null}
        variant='danger'
        title={t('production.review.unsavedDraft.title', 'Rời trang khi nháp chưa gửi?')}
        description={t(
          'production.review.unsavedDraft.description',
          'Nháp yêu cầu sửa vẫn được lưu trên máy này, chỉ là chưa gửi cho ai. Bạn có thể quay lại gửi sau.',
        )}
        confirmLabel={t('production.review.unsavedDraft.confirm', 'Vẫn rời đi')}
        cancelLabel={t('production.review.unsavedDraft.cancel', 'Ở lại')}
        closeLabel={t('common.close', 'Đóng')}
        onConfirm={() => {
          const navigate = pendingNavigation;
          setPendingNavigation(null);
          navigate?.();
        }}
        onCancel={() => setPendingNavigation(null)}
      />

      {isProvenanceOpen && selectedChapter && (
        <ChapterProvenanceModal
          seriesId={seriesId}
          chapterId={selectedChapter.id}
          chapterNumber={selectedChapter.chapterNumber}
          chapterTitle={selectedChapter.title}
          viewerRole={workspaceRole}
          onClose={() => setIsProvenanceOpen(false)}
        />
      )}
    </div>
  );
};

export default EditorChapterProductionView;
