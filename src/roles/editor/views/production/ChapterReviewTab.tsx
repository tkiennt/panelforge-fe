import React, { useMemo, useState, useEffect, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ChapterDto } from '@/services/chapter.service';
import type { TaskGridDto, StageTaskDto, TaskGridPageDto } from '@/types';
import type { ChangeRequestDto, ChangeRequestStatus } from '@/types/pipeline';
import type { ScriptWorkingCopyDto } from '@/services/chapter.service';
import type { PageDto } from '@/services/page.service';
import { artworkService } from '@/services/artwork.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { panelService } from '@/services/panel.service';
import { PageHistoryPanel } from '@/shared/features/provenance/PageHistoryPanel';
import { Drawer } from '@/shared/ui/Drawer';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import { StatusPill } from '@/shared/ui/dashboard/StatusPill';
import { taskStatusTokens } from '@/shared/ui/dashboard/statusTokens';
import { resolvePageReviewStatus, type PageReviewStatusResult } from './pageReviewStatus';
import { resolveChapterPhase } from './chapterPhaseUtils';
import type { StageOrderInfo } from '@/services/selectPageArtwork';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';

export interface ChapterReviewTabProps {
  chapter: ChapterDto;
  taskGrid: TaskGridDto | null;
  pipelineStages?: StageOrderInfo[];
  isTaskGridLoading: boolean;
  isTaskGridError: boolean;
  taskGridError?: unknown;
  onRetryTaskGrid: () => void;
  isPipelineLoading?: boolean;
  isPipelineError?: boolean;
  pipelineError?: unknown;
  onRetryPipeline?: () => void;
  pages?: (PageDto | TaskGridPageDto)[];
  isPagesLoading?: boolean;
  isPagesError?: boolean;
  pagesError?: unknown;
  onRetryPages?: () => void;
  gate1StageId?: string | null;
  changeRequests: ChangeRequestDto[];
  isCrLoading: boolean;
  isCrError: boolean;
  crError?: unknown;
  onRetryCr: () => void;
  scriptWorkingCopy: ScriptWorkingCopyDto | null;
  isScriptLoading: boolean;
  isScriptError: boolean;
  scriptError?: unknown;
  onRetryScript: () => void;
  activePage: number;
  onPageChange: (page: number) => void;
}

export const ChapterReviewTab: React.FC<ChapterReviewTabProps> = ({
  chapter,
  taskGrid,
  pipelineStages,
  isTaskGridLoading,
  isTaskGridError,
  taskGridError,
  onRetryTaskGrid,
  isPipelineLoading = false,
  isPipelineError = false,
  pipelineError,
  onRetryPipeline,
  pages: externalPages,
  isPagesLoading = false,
  isPagesError = false,
  pagesError,
  onRetryPages,
  gate1StageId,
  changeRequests,
  isCrLoading,
  isCrError,
  onRetryCr,
  scriptWorkingCopy,
  isScriptLoading,
  isScriptError,
  scriptError,
  onRetryScript,
  activePage,
  onPageChange,
}) => {
  const { t } = useTranslation();
  const [isPageHistoryOpen, setIsPageHistoryOpen] = useState(false);

  // Danh sách trang thật sắp xếp theo pageNumber (không dùng MOCK_PAGES)
  const realPages = useMemo(() => {
    if (externalPages && externalPages.length > 0) {
      return [...externalPages].sort((a, b) => a.pageNumber - b.pageNumber);
    }
    if (taskGrid?.pages && taskGrid.pages.length > 0) {
      return [...taskGrid.pages].sort((a, b) => a.pageNumber - b.pageNumber);
    }
    return [];
  }, [externalPages, taskGrid?.pages]);

  const totalPages = realPages.length;

  // Tìm trang hiện tại theo pageNumber
  const currentPageObj = useMemo(() => {
    if (realPages.length === 0) return null;
    const match = realPages.find((p) => p.pageNumber === activePage);
    return match || realPages[0];
  }, [realPages, activePage]);

  const currentIndex = useMemo(() => {
    if (!currentPageObj) return -1;
    return realPages.findIndex((p) => p.id === currentPageObj.id);
  }, [realPages, currentPageObj]);

  const prevPage = currentIndex > 0 ? realPages[currentIndex - 1] : null;
  const nextPage =
    currentIndex >= 0 && currentIndex < realPages.length - 1 ? realPages[currentIndex + 1] : null;

  const currentPhase = resolveChapterPhase(chapter.status);
  const isPostProdOrPublished = currentPhase === 'postProduction' || currentPhase === 'published';

  // Lỗi lưới và lỗi phiếu dùng chung biến trạng thái
  const isReviewDataLoading = isTaskGridLoading || isCrLoading;
  const isReviewDataError = isTaskGridError || isCrError;
  const isReviewDataPending = isReviewDataLoading || isReviewDataError;

  const effectiveStages = useMemo<StageOrderInfo[]>(() => {
    if (taskGrid?.stages && taskGrid.stages.length > 0) return taskGrid.stages;
    return pipelineStages || [];
  }, [taskGrid?.stages, pipelineStages]);

  const stagesKey = useMemo(
    () => effectiveStages.map((s) => `${s.id}:${s.stageOrder}`).join(','),
    [effectiveStages],
  );

  const hasStages = effectiveStages.length > 0;
  const isStagesLoading = !hasStages && (isTaskGridLoading || isPipelineLoading);
  const isStagesError = !hasStages && !isStagesLoading && (isTaskGridError || isPipelineError);

  const stagesError = useMemo(() => {
    if (!isStagesError) return null;
    if (isTaskGridError && isPipelineError) return taskGridError || pipelineError;
    if (isTaskGridError) return taskGridError;
    return pipelineError;
  }, [isStagesError, isTaskGridError, isPipelineError, taskGridError, pipelineError]);

  const handleRetryStages = useCallback(() => {
    if (isTaskGridError && isPipelineError) {
      onRetryTaskGrid();
      onRetryPipeline?.();
    } else if (isTaskGridError) {
      onRetryTaskGrid();
    } else if (isPipelineError) {
      onRetryPipeline?.();
    }
  }, [isTaskGridError, isPipelineError, onRetryTaskGrid, onRetryPipeline]);

  // 1. Nếu là chương Hậu kỳ hoặc đã phát hành: dùng GET /chapters/{chapterId}/pages/{pageId}/edition-art (fetchPageArtBlob)
  const {
    data: editionArtBlob,
    isLoading: isEditionArtLoading,
    isError: isEditionArtError,
    error: editionArtError,
    refetch: refetchEditionArt,
  } = useQuery({
    queryKey: ['chapters', chapter.id, 'pages', currentPageObj?.id, 'edition-art-blob'],
    queryFn: () =>
      chapter.id && currentPageObj?.id
        ? chapterEditionService.fetchPageArtBlob(chapter.id, currentPageObj.id)
        : null,
    enabled: Boolean(isPostProdOrPublished && chapter.id && currentPageObj?.id),
    staleTime: 60 * 1000,
  });

  const [editionArtObjectUrl, setEditionArtObjectUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!editionArtBlob) {
      setEditionArtObjectUrl(null);
      return;
    }
    const url = URL.createObjectURL(editionArtBlob);
    setEditionArtObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [editionArtBlob]);

  // 2. Nếu là chương đang sản xuất: chọn ảnh cả trang ở công đoạn cao nhất qua artworkService.fetchPageArtUrl
  const {
    data: prodArtUrl,
    isLoading: isProdArtLoading,
    isError: isProdArtError,
    error: prodArtError,
    refetch: refetchProdArt,
  } = useQuery({
    queryKey: ['chapters', chapter.id, 'pages', currentPageObj?.id, 'prod-artwork', stagesKey],
    queryFn: () =>
      chapter.id && currentPageObj?.id && effectiveStages.length > 0
        ? artworkService.fetchPageArtUrl(chapter.id, currentPageObj.id, effectiveStages)
        : null,
    enabled: Boolean(
      !isPostProdOrPublished && chapter.id && currentPageObj?.id && effectiveStages.length > 0,
    ),
    staleTime: 60 * 1000,
  });

  const artUrl = isPostProdOrPublished ? editionArtObjectUrl : prodArtUrl;
  const isArtBlobWaitingUrl = Boolean(
    isPostProdOrPublished && editionArtBlob && !editionArtObjectUrl,
  );
  const isArtLoading = isPostProdOrPublished
    ? isEditionArtLoading || isArtBlobWaitingUrl
    : hasStages
      ? isProdArtLoading
      : isStagesLoading;
  const isArtError = isPostProdOrPublished
    ? isEditionArtError
    : hasStages
      ? isProdArtError
      : isStagesError;
  const artError = isPostProdOrPublished ? editionArtError : hasStages ? prodArtError : stagesError;
  const refetchArt = isPostProdOrPublished
    ? refetchEditionArt
    : hasStages
      ? refetchProdArt
      : handleRetryStages;

  // Lấy danh sách khung cho trang đang xem
  const { data: pagePanels } = useQuery({
    queryKey: ['pages', currentPageObj?.id, 'panels'],
    queryFn: () => (currentPageObj?.id ? panelService.getPanelsByPage(currentPageObj.id) : []),
    enabled: Boolean(currentPageObj?.id),
    staleTime: 60 * 1000,
  });

  const panelNumberMap = useMemo(() => {
    const map = new Map<string, number>();
    if (pagePanels && Array.isArray(pagePanels)) {
      for (const p of pagePanels) {
        if (p.id && typeof p.panelNumber === 'number') {
          map.set(p.id, p.panelNumber);
        }
      }
    }
    return map;
  }, [pagePanels]);

  // Lập bản đồ taskGrid.tasks theo pageId
  const tasksByPageId = useMemo(() => {
    const map = new Map<string, StageTaskDto[]>();
    if (!taskGrid?.tasks) return map;
    for (const task of taskGrid.tasks) {
      if (!task.pageId) continue;
      const list = map.get(task.pageId) || [];
      list.push(task);
      map.set(task.pageId, list);
    }
    return map;
  }, [taskGrid]);

  // Ghép ChangeRequest theo trang: ưu tiên cr.pageId trước, rồi stageTaskId, rồi panelId
  const changeRequestsByPageId = useMemo(() => {
    const map = new Map<string, ChangeRequestDto[]>();
    for (const p of realPages) {
      map.set(p.id, []);
    }
    if (!changeRequests || changeRequests.length === 0) return map;

    // Quan hệ flaggedPanelIds -> pageId
    const panelToPageMap = new Map<string, string>();
    if (taskGrid?.tasks) {
      for (const task of taskGrid.tasks) {
        if (task.pageId && task.flaggedPanelIds) {
          for (const pid of task.flaggedPanelIds) {
            panelToPageMap.set(pid, task.pageId);
          }
        }
      }
    }

    for (const cr of changeRequests) {
      let targetPageId: string | undefined;

      // 1. Ưu tiên cr.pageId trước: nếu có giá trị nhưng không thuộc danh sách trang thì KHÔNG thử ghép bằng cách khác
      if (cr.pageId) {
        if (map.has(cr.pageId)) {
          targetPageId = cr.pageId;
        }
      } else {
        // 2. Không có cr.pageId thì mới dùng stageTaskId
        if (cr.stageTaskId && taskGrid?.tasks) {
          const matchedTask = taskGrid.tasks.find((task) => task.id === cr.stageTaskId);
          if (matchedTask?.pageId && map.has(matchedTask.pageId)) {
            targetPageId = matchedTask.pageId;
          }
        }

        // 3. Khớp qua panelId (khung của trang)
        if (!targetPageId && cr.panelId && panelToPageMap.has(cr.panelId)) {
          targetPageId = panelToPageMap.get(cr.panelId);
        }
      }

      // Phiếu không xác định được trang thì không gán cho trang nào
      if (targetPageId && map.has(targetPageId)) {
        map.get(targetPageId)!.push(cr);
      }
    }
    return map;
  }, [realPages, changeRequests, taskGrid?.tasks]);

  // Trạng thái cho từng trang trong dải số trang
  const pagesStatusList: PageReviewStatusResult[] = useMemo(() => {
    return realPages.map((p) => {
      const pTasks = tasksByPageId.get(p.id) || [];
      const pCrs = changeRequestsByPageId.get(p.id) || [];
      // "N đang mở" chỉ đếm Open, không đếm Resolved
      const openCrs = pCrs.filter((cr) => cr.status === 'Open');

      // V3 grid rework tasks chưa có phiếu Open
      const v3ReworkTasks = pTasks.filter(
        (t) =>
          t.status === 'ReworkRequired' &&
          !pCrs.some(
            (cr) => cr.status === 'Open' && (cr.stageTaskId === t.id || cr.assignmentId === t.id),
          ),
      );

      const totalOpenCount = openCrs.length + v3ReworkTasks.length;

      return resolvePageReviewStatus({
        pageNumber: p.pageNumber,
        tasks: pTasks,
        openCrCount: totalOpenCount,
        gate1StageId,
      });
    });
  }, [realPages, tasksByPageId, changeRequestsByPageId, gate1StageId]);

  const currentPageStatus = useMemo(() => {
    if (!currentPageObj) {
      return {
        status: 'todo' as const,
        isGate1Review: false,
        openCrCount: 0,
        pageNumber: activePage,
      };
    }
    const idx = realPages.findIndex((p) => p.id === currentPageObj.id);
    return (
      pagesStatusList[idx] || {
        status: 'todo' as const,
        isGate1Review: false,
        openCrCount: 0,
        pageNumber: currentPageObj.pageNumber,
      }
    );
  }, [currentPageObj, realPages, pagesStatusList, activePage]);

  // Trang chờ duyệt tiếp theo (khi lưới hoặc phiếu đang tải/lỗi: không hiện nút "Trang chờ duyệt tiếp")
  const nextReviewPage = useMemo(() => {
    if (isReviewDataPending || !currentPageObj) return undefined;
    const match = realPages.find((p) => {
      if (p.id === currentPageObj.id || p.pageNumber === currentPageObj.pageNumber) return false;
      const idx = realPages.findIndex((rp) => rp.id === p.id);
      const st = pagesStatusList[idx];
      return st?.status === 'review';
    });
    return match?.pageNumber;
  }, [realPages, currentPageObj, pagesStatusList, isReviewDataPending]);

  // Lấy kịch bản của đúng trang hiện tại
  const currentPageScriptRows = useMemo(() => {
    if (!scriptWorkingCopy?.rows || !currentPageObj) return [];
    return scriptWorkingCopy.rows.filter((r) => r.page === currentPageObj.pageNumber);
  }, [scriptWorkingCopy?.rows, currentPageObj]);

  // Các yêu cầu sửa của trang hiện tại
  const currentPageCrs = useMemo(() => {
    if (!currentPageObj) return [];
    return changeRequestsByPageId.get(currentPageObj.id) || [];
  }, [currentPageObj, changeRequestsByPageId]);

  const currentPageTasks = useMemo(() => {
    if (!currentPageObj) return [];
    return tasksByPageId.get(currentPageObj.id) || [];
  }, [currentPageObj, tasksByPageId]);

  const currentPageV3ReworkTasks = useMemo(() => {
    return currentPageTasks.filter(
      (t) =>
        t.status === 'ReworkRequired' &&
        !currentPageCrs.some(
          (cr) => cr.status === 'Open' && (cr.stageTaskId === t.id || cr.assignmentId === t.id),
        ),
    );
  }, [currentPageTasks, currentPageCrs]);

  const totalPageOpenCount = currentPageStatus.openCrCount;
  const isPublished = currentPhase === 'published';

  const getStatusToken = (status: PageReviewStatusResult['status'], isGate1: boolean) => {
    if (status === 'done') return taskStatusTokens.done;
    if (status === 'rework') return taskStatusTokens.fix;
    if (status === 'review') {
      if (isGate1) {
        return {
          ...taskStatusTokens.review,
          defaultLabel: t('production.review.gate1ReviewLabel', 'Chờ duyệt bố cục'),
          dot: 'bg-orange-500 dark:bg-orange-400',
          chip: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/60',
        };
      }
      return taskStatusTokens.review;
    }
    if (status === 'inProgress') return taskStatusTokens.doing;
    return taskStatusTokens.todo;
  };

  const resolveCrStatus = (status: ChangeRequestStatus) => {
    const s = String(status);
    if (s === 'Open') {
      return { status: 'fix' as const, label: t('production.crStatus.open', 'Đang mở') };
    }
    if (s === 'Resolved') {
      return { status: 'review' as const, label: t('production.crStatus.resolved', 'Đã xử lý') };
    }
    if (s === 'Verified') {
      return { status: 'done' as const, label: t('production.crStatus.verified', 'Đã xác nhận') };
    }
    if (s === 'Rejected') {
      return { status: 'todo' as const, label: t('production.crStatus.rejected', 'Đã từ chối') };
    }
    return { status: 'todo' as const, label: s };
  };

  const resolveFrameLabel = (cr: ChangeRequestDto) => {
    if (!cr.panelId) {
      return t('production.review.fullPage', 'Cả trang');
    }
    const panelNum = panelNumberMap.get(cr.panelId);
    if (panelNum != null) {
      return `K${panelNum}`;
    }
    return t('production.review.frame', 'Khung');
  };

  if (isPagesLoading) {
    return (
      <div className='p-6 space-y-4' data-testid='review-tab-loading'>
        <Skeleton className='h-10 w-full rounded-lg' />
        <Skeleton className='h-96 w-full rounded-xl' />
      </div>
    );
  }

  if (isPagesError) {
    return (
      <div className='p-6' data-testid='pages-error'>
        <Alert
          tone='danger'
          title={t('production.review.errorPagesTitle', 'Không thể tải danh sách trang')}
          action={
            onRetryPages && (
              <button
                type='button'
                onClick={onRetryPages}
                className='text-xs font-bold underline hover:no-underline'
              >
                {t('production.retry', 'Thử lại')}
              </button>
            )
          }
        >
          {pagesError instanceof Error
            ? pagesError.message
            : typeof pagesError === 'string'
              ? pagesError
              : t('common.errorOccurred', 'Đã có lỗi xảy ra.')}
        </Alert>
      </div>
    );
  }

  if (totalPages === 0) {
    return (
      <div className='p-6' data-testid='empty-pages'>
        <EmptyState
          title={t('production.review.emptyPagesTitle', 'Chương chưa có trang nào')}
          description={t(
            'production.review.emptyPagesDesc',
            'Chương này chưa được tạo trang hoặc chưa nạp danh sách trang từ hệ thống.',
          )}
        />
      </div>
    );
  }

  const currentToken = getStatusToken(currentPageStatus.status, currentPageStatus.isGate1Review);

  return (
    <div className='space-y-4'>
      {/* Dải số trang (pstrip) */}
      <div
        className='flex items-center gap-1.5 overflow-x-auto pb-2 pstrip'
        role='region'
        aria-label={t('production.review.pageStripAria', 'Dải số trang')}
      >
        {pagesStatusList.map((stInfo) => {
          const pNum = stInfo.pageNumber;
          const isSelected = pNum === currentPageObj?.pageNumber;
          const token = getStatusToken(stInfo.status, stInfo.isGate1Review);

          const isDataPending = isReviewDataPending;
          const crText =
            !isDataPending && stInfo.openCrCount > 0
              ? t(
                  'production.review.pageStripCr',
                  { count: stInfo.openCrCount },
                  ` · ${stInfo.openCrCount} yêu cầu sửa`,
                )
              : '';

          const statusText = isReviewDataLoading
            ? t('production.loading', 'Đang tải...')
            : isReviewDataError
              ? t('production.review.unknownStatus', 'Chưa rõ')
              : stInfo.isGate1Review
                ? t('production.review.gate1ReviewLabel', 'Chờ duyệt bố cục')
                : t(token.labelKey, token.defaultLabel);

          const tooltipText = t(
            'production.review.pageTooltip',
            { page: pNum, status: statusText, crText },
            `Trang ${pNum} · ${statusText}${crText}`,
          );

          return (
            <button
              key={pNum}
              type='button'
              onClick={() => onPageChange(pNum)}
              aria-label={t(
                'production.review.pageAria',
                { page: pNum, status: statusText },
                `Trang ${pNum} ${statusText}`,
              )}
              title={tooltipText}
              className={cn(
                'flex flex-col items-center justify-between size-9 rounded-lg border text-xs font-bold shrink-0 transition-all cursor-pointer p-1',
                isSelected
                  ? 'border-orange-500 bg-white ring-2 ring-orange-200/60 text-stone-900 shadow-xs'
                  : 'border-stone-200 bg-stone-50/60 hover:bg-white text-stone-600',
              )}
            >
              <span>{pNum}</span>
              <span
                className={cn('h-1 w-full rounded-full', isDataPending ? 'bg-stone-300' : token.dot)}
                aria-hidden='true'
              />
            </button>
          );
        })}
      </div>

      {/* Hàng điều hướng */}
      <div className='flex flex-wrap items-center justify-between gap-2.5 pt-1'>
        <div className='flex items-center gap-2'>
          <Button
            variant='secondary'
            size='sm'
            disabled={!prevPage}
            onClick={() => prevPage && onPageChange(prevPage.pageNumber)}
          >
            ‹ {t('production.review.prevPage', 'Trang trước')}
          </Button>

          <span className='text-xs font-bold text-stone-900'>
            {t(
              'production.review.pageIndicator',
              { page: currentPageObj?.pageNumber },
              `Trang ${currentPageObj?.pageNumber}`,
            )}
          </span>

          {isReviewDataLoading ? (
            <Skeleton className='h-5 w-16 rounded-full' />
          ) : isReviewDataError ? (
            <span className='px-2 py-0.5 rounded-full text-xs font-medium border bg-stone-100 text-stone-600 border-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:border-stone-700'>
              {t('production.review.unknownStatus', 'Chưa rõ')}
            </span>
          ) : (
            <span
              className={cn(
                'px-2 py-0.5 rounded-full text-xs font-medium border',
                currentToken.chip,
              )}
            >
              {currentPageStatus.isGate1Review
                ? t('production.review.gate1ReviewLabel', 'Chờ duyệt bố cục')
                : t(currentToken.labelKey, currentToken.defaultLabel)}
            </span>
          )}

          <Button
            variant='secondary'
            size='sm'
            disabled={!nextPage}
            onClick={() => nextPage && onPageChange(nextPage.pageNumber)}
          >
            {t('production.review.nextPage', 'Trang sau')} ›
          </Button>
        </div>

        {nextReviewPage && (
          <Button
            variant='secondary'
            size='sm'
            onClick={() => onPageChange(nextReviewPage)}
            className='bg-orange-50 text-orange-700 border-orange-200 hover:bg-orange-100 transition-colors'
          >
            {t(
              'production.review.nextReviewPage',
              { page: nextReviewPage },
              `Trang chờ duyệt tiếp: Tr.${nextReviewPage} ›`,
            )}
          </Button>
        )}
      </div>

      {/* Cảnh báo lỗi lưới sản xuất kèm nút thử lại */}
      {isTaskGridError && (
        <div data-testid='taskgrid-error'>
          <Alert
            tone='danger'
            title={t('production.review.taskGridErrorTitle', 'Không thể tải lưới sản xuất')}
            action={
              <button
                type='button'
                onClick={onRetryTaskGrid}
                className='text-xs font-bold underline hover:no-underline'
              >
                {t('production.retry', 'Thử lại')}
              </button>
            }
          >
            {taskGridError instanceof Error
              ? taskGridError.message
              : typeof taskGridError === 'string'
                ? taskGridError
                : t(
                    'production.review.taskGridErrorDesc',
                    'Lỗi tải dữ liệu lưới công việc. Vui lòng thử lại.',
                  )}
          </Alert>
        </div>
      )}

      {/* Lưới 2 cột E10 */}
      <div className='grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-4 items-start'>
        {/* Cột trái: Ảnh trang thật + Kịch bản thật */}
        <div className='bg-[#FAF9F5] border border-stone-200/90 rounded-xl p-4 space-y-4'>
          {/* Vùng hiển thị ảnh trang thật */}
          <div
            className='flex justify-center p-2 min-h-[300px] items-center'
            data-testid='page-artwork-container'
          >
            {isArtLoading && (
              <div
                className='flex flex-col items-center justify-center p-12 min-h-[300px] w-full'
                data-testid='page-artwork-loading'
              >
                <Skeleton className='h-72 w-full max-w-[360px] rounded-xl' />
                <p className='text-xs text-stone-400 mt-3'>
                  {t('production.review.loadingArtwork', 'Đang tải ảnh trang...')}
                </p>
              </div>
            )}

            {isArtError && (
              <div className='p-6 w-full' data-testid='page-artwork-error'>
                <Alert
                  tone='danger'
                  title={t('production.review.artworkErrorTitle', 'Không thể tải ảnh trang')}
                  action={
                    <button
                      type='button'
                      onClick={() => refetchArt()}
                      className='text-xs font-bold underline hover:no-underline'
                    >
                      {t('production.retry', 'Thử lại')}
                    </button>
                  }
                >
                  {artError instanceof Error
                    ? artError.message
                    : typeof artError === 'string'
                      ? artError
                      : t('common.errorOccurred', 'Đã có lỗi xảy ra.')}
                </Alert>
              </div>
            )}

            {!isArtLoading && !isArtError && !artUrl && (
              <div
                className='w-full max-w-[440px] py-12 px-4 border border-dashed border-stone-300 rounded-lg bg-white text-center flex flex-col items-center justify-center'
                data-testid='page-artwork-empty'
              >
                <EmptyState
                  title={t('production.review.noArtworkTitle', 'Chưa có ảnh')}
                  description={t(
                    'production.review.noArtworkDesc',
                    'Trang này chưa được tải lên bản vẽ nào.',
                  )}
                />
              </div>
            )}

            {!isArtLoading && !isArtError && artUrl && (
              <img
                src={artUrl}
                alt={t(
                  'production.review.pageArtAlt',
                  { page: currentPageObj?.pageNumber },
                  `Trang ${currentPageObj?.pageNumber}`,
                )}
                className='w-full h-auto max-w-[440px] border border-stone-200 rounded-lg bg-white shadow-xs'
              />
            )}
          </div>

          {/* Kịch bản trang thật */}
          <details
            className='mt-3 pt-3 border-t border-stone-200 text-xs'
            data-testid='page-script-details'
          >
            <summary className='font-semibold text-stone-700 cursor-pointer hover:text-stone-900'>
              {t(
                'production.review.scriptPageTitle',
                { page: currentPageObj?.pageNumber },
                `Kịch bản trang ${currentPageObj?.pageNumber}`,
              )}
            </summary>

            <div className='mt-2 space-y-2 pl-2'>
              {isScriptLoading && (
                <div className='py-2 space-y-1.5' data-testid='script-loading'>
                  <Skeleton className='h-4 w-3/4' />
                  <Skeleton className='h-4 w-1/2' />
                </div>
              )}

              {isScriptError && (
                <div
                  className='py-2 text-rose-600 text-xs flex items-center justify-between'
                  data-testid='script-error'
                >
                  <span>
                    {(scriptError as Error)?.message ||
                      t('production.review.scriptError', 'Không thể tải kịch bản.')}
                  </span>
                  <button
                    type='button'
                    onClick={onRetryScript}
                    className='underline font-bold hover:no-underline'
                  >
                    {t('production.retry', 'Thử lại')}
                  </button>
                </div>
              )}

              {!isScriptLoading && !isScriptError && (
                <>
                  {currentPageScriptRows.length === 0 ? (
                    <p className='text-stone-400 italic py-1' data-testid='no-script-rows'>
                      {t('production.review.noScript', 'Chưa có kịch bản cho trang này.')}
                    </p>
                  ) : (
                    <div className='space-y-1.5 text-stone-600' data-testid='script-rows-list'>
                      {currentPageScriptRows.map((r, i) => (
                        <div key={r.key || i} className='flex gap-2 items-baseline'>
                          {r.panel != null && r.panel > 0 && (
                            <span className='text-stone-400 font-mono text-xs shrink-0'>
                              K{r.panel}
                            </span>
                          )}
                          <div className='min-w-0'>
                            {r.label && (
                              <strong className='text-stone-900 mr-1.5'>{r.label}:</strong>
                            )}
                            <span className={cn(r.type === 'Action' && 'italic text-stone-500')}>
                              {r.text}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </details>
        </div>

        {/* Cột phải: Panel yêu cầu sửa (chỉ xem E10) */}
        <div className='bg-white border border-stone-200/90 rounded-xl p-4 sticky top-4 space-y-3.5 shadow-xs'>
          <div className='flex items-center justify-between pb-2.5 border-b border-stone-200'>
            <h3 className='text-sm font-bold text-stone-900 flex items-center gap-1.5'>
              <span>{t('production.review.changeRequestsTitle', 'Yêu cầu sửa')}</span>
              {isReviewDataLoading ? (
                <small className='text-xs font-normal text-stone-500'>
                  · {t('production.loading', 'Đang tải...')}
                </small>
              ) : isReviewDataError ? (
                <small className='text-xs font-normal text-rose-500'>
                  · {t('production.error', 'Lỗi')}
                </small>
              ) : (
                <small className='text-xs font-normal text-stone-500'>
                  ·{' '}
                  {t(
                    'production.review.openCount',
                    { count: totalPageOpenCount },
                    `${totalPageOpenCount} đang mở`,
                  )}
                </small>
              )}
            </h3>
          </div>

          {!isReviewDataPending &&
            currentPageStatus.isGate1Review &&
            currentPhase === 'production' && (
              <div className='p-2.5 rounded-lg border-l-4 border-l-orange-500 bg-orange-50/50 border border-orange-200 text-xs'>
                <b className='text-orange-900'>
                  {t('production.review.gate1ReviewHeading', 'Duyệt bố cục (phác thảo)')}
                </b>
                <p className='text-orange-800 text-xs mt-1'>
                  {t(
                    'production.review.gate1ReviewDesc',
                    'Phác thảo quyết định bố cục khung. Đi nét, Tô màu, Chữ của trang này chỉ bắt đầu sau khi bạn duyệt.',
                  )}
                </p>
              </div>
            )}

          {/* Trạng thái tải / lỗi / danh sách phiếu sửa thật */}
          {isCrLoading && (
            <div className='py-2 space-y-2' data-testid='cr-loading'>
              <Skeleton className='h-12 w-full rounded-lg' />
              <Skeleton className='h-12 w-full rounded-lg' />
            </div>
          )}

          {isCrError && (
            <div
              className='p-2 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700'
              data-testid='cr-error'
            >
              <p>{t('production.review.crError', 'Lỗi nạp yêu cầu sửa.')}</p>
              <button
                type='button'
                onClick={onRetryCr}
                className='mt-1 text-xs font-bold underline hover:no-underline'
              >
                {t('production.retry', 'Thử lại')}
              </button>
            </div>
          )}

          {!isCrLoading && !isCrError && (
            <div className='space-y-2 max-h-[40vh] overflow-y-auto' data-testid='cr-list'>
              {isTaskGridError && (
                <div
                  className='p-2 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800'
                  data-testid='grid-error-cr-notice'
                >
                  {t(
                    'production.review.crIncompleteDueToGrid',
                    'Danh sách yêu cầu sửa chưa đầy đủ do thiếu dữ liệu lưới công việc.',
                  )}
                </div>
              )}

              {isTaskGridError && currentPageCrs.length === 0 ? (
                <div
                  className='text-xs text-stone-500 py-1 italic'
                  data-testid='cr-grid-error-placeholder'
                >
                  {t(
                    'production.review.crGridErrorPlaceholder',
                    'Chưa thể xác định đầy đủ yêu cầu sửa.',
                  )}
                </div>
              ) : !isTaskGridError &&
                currentPageCrs.length === 0 &&
                currentPageV3ReworkTasks.length === 0 ? (
                <div className='text-xs text-stone-500 py-1' data-testid='no-crs'>
                  {t('production.review.noCrForPage', 'Không có yêu cầu sửa cho trang này.')}
                </div>
              ) : (
                <>
                  {currentPageCrs.map((cr) => {
                    const st = resolveCrStatus(cr.status);
                    return (
                      <div
                        key={cr.id}
                        className='p-2.5 rounded-lg border border-stone-200 bg-stone-50/60 text-xs space-y-1'
                      >
                        <div className='flex items-center justify-between gap-1'>
                          <span className='font-semibold text-stone-800 truncate'>
                            {resolveFrameLabel(cr)}
                          </span>
                          <StatusPill status={st.status} label={st.label} />
                        </div>
                        <p className='text-stone-600 line-clamp-2'>{cr.description}</p>
                        {cr.resolutionNote && (
                          <p className='text-emerald-700 text-xs italic bg-emerald-50 p-1.5 rounded-lg border border-emerald-200/60'>
                            {t(
                              'production.review.resolvedNote',
                              { note: cr.resolutionNote },
                              `Đã xử lý: ${cr.resolutionNote}`,
                            )}
                          </p>
                        )}
                      </div>
                    );
                  })}

                  {currentPageV3ReworkTasks.map((task) => (
                    <div
                      key={task.id}
                      className='p-2.5 rounded-lg border border-rose-200 bg-rose-50/40 text-xs space-y-1'
                    >
                      <div className='flex items-center justify-between'>
                        <span className='font-semibold text-rose-900'>
                          {t('production.review.v3ReworkTitle', 'Cần làm lại (Lưới V3)')}
                        </span>
                        <StatusPill
                          status='fix'
                          label={t('production.crStatus.rework', 'Cần sửa')}
                        />
                      </div>
                      {task.lastDecisionComment && (
                        <p className='text-stone-700'>{task.lastDecisionComment}</p>
                      )}
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          {/* Dòng trạng thái E10 */}
          <div className='pt-2 border-t border-stone-200 text-xs text-stone-500'>
            {currentPhase === 'postProduction' ? (
              <p>
                {t('production.review.postProdNotice', 'Chương đã qua duyệt — chờ Producer chốt.')}
              </p>
            ) : isPublished ? (
              <p>{t('production.review.publishedNotice', 'Chương đã phát hành — chỉ xem.')}</p>
            ) : (
              <p>{t('production.review.readOnlyNotice', 'Chế độ xem lại — chỉ xem.')}</p>
            )}
          </div>

          {/* Nút Lịch sử trang N */}
          <Button
            variant='secondary'
            size='sm'
            onClick={() => setIsPageHistoryOpen(true)}
            className='w-full'
          >
            {t(
              'production.review.pageHistoryBtn',
              { page: currentPageObj?.pageNumber },
              `Lịch sử trang ${currentPageObj?.pageNumber}`,
            )}
          </Button>
        </div>
      </div>

      {/* Drawer Lịch sử trang N */}
      {currentPageObj && (
        <Drawer
          isOpen={isPageHistoryOpen}
          onClose={() => setIsPageHistoryOpen(false)}
          title={t(
            'production.review.pageHistoryTitle',
            { page: currentPageObj.pageNumber },
            `Lịch sử trang ${currentPageObj.pageNumber}`,
          )}
          closeLabel={t('common.close', 'Đóng')}
          size='lg'
        >
          <PageHistoryPanel
            chapterId={chapter.id}
            initialPageId={currentPageObj.id}
            viewerRole='EDITOR'
          />
        </Drawer>
      )}
    </div>
  );
};
