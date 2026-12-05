import React, { useState, useMemo, useEffect, useSyncExternalStore } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquare, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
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
import { SegTabPanel, SegTabs, type SegTabItem } from '@/shared/ui/dashboard/SegTabs';
import { PhasePill } from '@/shared/ui/dashboard/PhasePill';
import { formatDate } from '@/shared/ui/dashboard/format';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import { PageHeader } from '@/shared/ui/Surface';
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog';
import { resolveApprovalGateStages } from '@/roles/editor/views/scroll-review/scrollReviewUtils';
import { buildScriptReviewUrl } from '@/app/routePaths';
import { useTranslation } from '@/lib/i18n';
import { ScriptTab } from './ScriptTab';
import { ChapterReviewTab } from './ChapterReviewTab';
import { TranslationsTab } from './TranslationsTab';
import { ChapterHistoryDrawer } from './ChapterHistoryDrawer';
import { PageNotesSection } from './PageNotesSection';
import { ReadTab } from '@/shared/features/production/ReadTab';
import { GridTab } from '@/shared/features/production/GridTab';
import { TaskBoard } from '@/shared/features/task-board/TaskBoard';
import { type ChapterPickerItem } from '@/shared/features/production/ChapterPicker';
import { ChapterRail } from '@/shared/features/production/ChapterRail';
import { ProductionStageStepper } from '@/roles/producer/views/chapter-production/ProductionStageStepper';
import { ChapterProvenanceModal } from '@/shared/features/provenance/ChapterProvenanceModal';
import { computePhaseProgress, isChapterLocked, resolveChapterPhase } from './chapterPhaseUtils';

export type ProductionTabId = 'script' | 'grid' | 'review' | 'read' | 'translations';

const VALID_TABS: readonly ProductionTabId[] = [
  'script',
  'grid',
  'review',
  'read',
  'translations',
] as const;

// Cùng khoá với màn Producer: một lựa chọn ẩn/hiện danh sách chương cho mọi vai trò.
const RAIL_OPEN_KEY = 'pf.chapterProduction.railOpen';
/** Dưới 1600px, mở danh sách chương ở tab Duyệt trang/Bản dịch/Phân công thì nội dung bị hẹp. */
const MID_SCREEN_QUERY = '(min-width: 64rem) and (max-width: 99.999rem)';
const subscribeMidScreen = (onChange: () => void) => {
  const query = window.matchMedia(MID_SCREEN_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};
const isMidScreen = () => window.matchMedia(MID_SCREEN_QUERY).matches;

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
  const [railPref, setRailPref] = useState(() => localStorage.getItem(RAIL_OPEN_KEY) !== 'false');
  const [canvasRailOpen, setCanvasRailOpen] = useState(false);
  const midScreen = useSyncExternalStore(subscribeMidScreen, isMidScreen);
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
  // Tab Pipeline đã gộp vào Lưới công đoạn; link cũ vẫn mở đúng chỗ.
  const tabParam = searchParams.get('tab');
  const rawTabParam = tabParam === 'pipeline' ? 'grid' : tabParam;
  const activeTab: ProductionTabId = useMemo(() => {
    if (rawTabParam && (VALID_TABS as readonly string[]).includes(rawTabParam)) {
      return rawTabParam as ProductionTabId;
    }
    return defaultTab;
  }, [rawTabParam, defaultTab]);

  // Tab có tranh và bảng việc nhiều cột công đoạn cần chỗ rộng: màn vừa tự đóng danh sách chương;
  // mở lại chỉ trong phiên.
  const canvasAutoCollapse =
    midScreen && (activeTab === 'review' || activeTab === 'translations' || activeTab === 'grid');
  const railOpen = canvasAutoCollapse ? canvasRailOpen : railPref;
  const toggleRail = () => {
    if (canvasAutoCollapse) {
      setCanvasRailOpen((open) => !open);
      return;
    }
    setRailPref((open) => {
      localStorage.setItem(RAIL_OPEN_KEY, String(!open));
      return !open;
    });
  };
  const totalPending = Object.values(countsByChapter).reduce((sum, n) => sum + n, 0);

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
    { id: 'grid', label: t('production.productionTabs.grid', 'Phân công') },
    { id: 'review', label: t('production.tabs.review', 'Duyệt trang') },
    { id: 'read', label: t('production.tabs.read', 'Đọc chương') },
    { id: 'translations', label: t('production.tabs.translations', 'Bản dịch') },
  ];

  // Tìm mục chờ duyệt đầu tiên của chương trong editor queue
  const firstPendingQueueItem = useMemo(() => {
    if (!selectedChapter) return null;
    return queue.find((q) => q.chapterId === selectedChapter.id) || null;
  }, [queue, selectedChapter]);

  const seriesTitle = series?.title || 'Series';

  const productionStagesText = useMemo(() => {
    const stages = (seriesPipeline?.stages ?? []).filter((st) => st.isEnabled !== false);
    if (stages.length === 0) return t('production.chapterProduction.stagesFallback');
    return [...stages]
      .sort((a, b) => a.stageOrder - b.stageOrder)
      .map((st) => st.name)
      .join(' → ');
  }, [seriesPipeline?.stages, t]);

  // Số trang · hạn/ngày phát hành; bỏ phần ngày khi chương chưa đặt hạn.
  const chapterMeta = (() => {
    if (!selectedChapter) return '';
    const parts: string[] = [];
    if (totalPages > 0) {
      parts.push(t('production.totalPages', { count: totalPages }, `${totalPages} trang`));
    }
    if (isCurrentChapterPublished && selectedChapter.publishedAt) {
      parts.push(
        t(
          'production.publishedDate',
          { date: formatDate(selectedChapter.publishedAt) },
          `Phát hành ${formatDate(selectedChapter.publishedAt)}`,
        ),
      );
    } else if (!isCurrentChapterPublished && selectedChapter.targetReleaseDate) {
      parts.push(
        t(
          'production.dueDate',
          { date: formatDate(selectedChapter.targetReleaseDate) },
          `Hạn ${formatDate(selectedChapter.targetReleaseDate)}`,
        ),
      );
    }
    return parts.join(' · ');
  })();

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
    <div className='min-h-0 flex-1 bg-studio-paper-warm/50 dark:bg-stone-950 font-sans text-studio-ink dark:text-stone-100 p-4 sm:p-6 space-y-5 overflow-y-auto'>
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

      {/* Lucian #040: cột chương trượt mở/đóng như màn Producer (lucian-040-chapter-rail.css). */}
      <div className='u040c-layout grid gap-4 lg:items-start' data-open={railOpen}>
        <aside
          id='editor-chapter-rail'
          inert={!railOpen}
          aria-hidden={!railOpen || undefined}
          className='u040c-aside min-w-0 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto'
        >
          <ChapterRail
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
            open={railOpen}
            className='max-lg:max-h-64 max-lg:overflow-y-auto'
          />
        </aside>

        {/* 3. Panel chương */}
        {selectedChapter && (
          <div className='min-w-0 bg-studio-paper-pure dark:bg-stone-900 rounded-2xl border border-studio-line-soft/90 dark:border-stone-800 p-4 shadow-xs space-y-3'>
            {/* Hàng thông tin chương + Nút lịch sử + Tabs */}
            <div className='flex flex-wrap items-center justify-between gap-3'>
              <div className='flex min-w-0 flex-wrap items-center gap-2.5'>
                <button
                  type='button'
                  onClick={toggleRail}
                  aria-expanded={railOpen}
                  aria-controls='editor-chapter-rail'
                  aria-label={t(
                    railOpen
                      ? 'production.chapterProduction.hideChapters'
                      : 'production.chapterProduction.showChapters',
                  )}
                  title={t(
                    railOpen
                      ? 'production.chapterProduction.hideChapters'
                      : 'production.chapterProduction.showChapters',
                  )}
                  data-testid='chapter-rail-toggle'
                  className='focus-ring relative inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-studio-line-soft text-studio-ink-muted hover:bg-studio-paper-warm dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800'
                >
                  {railOpen ? (
                    <PanelLeftClose className='size-4' aria-hidden='true' />
                  ) : (
                    <PanelLeftOpen className='size-4' aria-hidden='true' />
                  )}
                  {!railOpen && totalPending > 0 && (
                    <span
                      className='absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 rounded-full bg-orange-600 text-white text-xs leading-4 font-bold'
                      data-testid='chapter-rail-pending'
                      aria-hidden='true'
                    >
                      {totalPending}
                    </span>
                  )}
                </button>
                <h2 className='text-base font-bold text-studio-ink dark:text-stone-100 truncate'>
                  {t('production.chapterShort', 'Ch.')}
                  {selectedChapter.chapterNumber} ·{' '}
                  {selectedChapter.title ||
                    t('production.chapterProduction.untitled', 'Chưa đặt tên')}
                </h2>
                <PhasePill chapterStatus={selectedChapter.status} />
                {chapterMeta && (
                  <span className='text-xs text-studio-ink-subtle dark:text-stone-400'>
                    {chapterMeta}
                  </span>
                )}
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
                  sliding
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

            <ProductionStageStepper
              phase={currentChapterPhase}
              productionStagesText={productionStagesText}
            />

            {/* 4. Nội dung tab */}
            <SegTabPanel value={activeTab} order={tabItems.map((item) => item.id)} className='pt-2'>
              {activeTab === 'script' && (
                <ScriptTab
                  chapter={selectedChapter}
                  workspaceId={workspaceId}
                  seriesId={seriesId}
                  currentUserId={me?.id}
                  isEditor={isEditorRole}
                />
              )}

              {/* Phân công như Producer nhưng chỉ xem: TaskBoard tắt chọn thẻ và thanh giao việc với EDITOR. */}
              {activeTab === 'grid' &&
                (currentChapterPhase === 'preProduction' ? (
                  <GridTab
                    chapterInfo={{ chapter: selectedChapter, phase: currentChapterPhase }}
                    workspaceId={workspaceId}
                    seriesId={seriesId}
                    taskGridQueryKey={['task-grid', selectedChapter.id]}
                    onNavigateTab={(tab) => handleTabChange(tab === 'pre' ? 'script' : tab)}
                    onOpenReviewPage={handleOpenReviewPage}
                  />
                ) : (
                  <TaskBoard
                    scope='series'
                    viewerRole='EDITOR'
                    lockedChapter={selectedChapter}
                    currentUserId={me?.id}
                  />
                ))}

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
                      canRework={canManagePageNotes && currentChapterPhase === 'production'}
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
            </SegTabPanel>
          </div>
        )}
      </div>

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
