import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { BookOpen, RefreshCw, Loader2 } from 'lucide-react';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { StatusPill } from '@/shared/ui/dashboard/StatusPill';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import { Button } from '@/shared/ui/Button';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Alert } from '@/shared/ui/Alert';
import { cn } from '@/lib/utils';
import { parseBoundingBox } from '@/shared/utils/panelBoundingBox';
import { pageService, type PageDto } from '@/services/page.service';
import { panelService } from '@/services/panel.service';
import { assignmentService } from '@/services/assignment.service';
import { chapterService, type ScriptVersionRow } from '@/services/chapter.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { pageCommentService } from '@/services/pageComment.service';
import { pipelineService, type PipelineStageDto } from '@/services/pipeline.service';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';
import {
  computePageStatus,
  getLastDoneStageForPage,
  isPanelBorderRed,
  filterChangeRequestsForPage,
  findClosestPage,
  hasValidBoundingBox,
  getPanelRectCoords,
} from '../../lib/chapterRead';
import type { TaskStatus } from '@/shared/ui/dashboard/statusTokens';

export interface ReadTabProps {
  chapterInfo: ProducerChapterInfo;
  seriesId?: string;
  currentPage?: number;
  onSelectPage?: (page: number, options?: { replace?: boolean }) => void;
  onNavigateTab: (tab: string) => void;
  onOpenHistory?: (pageNumber?: number) => void;
  onShowToast?: (title: string, desc: string) => void;
}

interface SendNotePayload {
  pageId: string;
  message: string;
  chapterId: string;
  seriesId: string;
  draftAtSend: string;
}

export const ReadTab: React.FC<ReadTabProps> = ({
  chapterInfo,
  seriesId,
  currentPage = 1,
  onSelectPage,
  onOpenHistory,
  onShowToast,
}) => {
  const { t } = useTranslation('production');
  const queryClient = useQueryClient();
  const { chapter, phase } = chapterInfo;
  const effectiveSeriesId = chapter.seriesId || seriesId || '';

  // Quản lý bản nháp ghi chú và lỗi gửi theo từng trang
  const [draftsByPage, setDraftsByPage] = useState<Record<string, string>>({});
  const [sendErrorsByPage, setSendErrorsByPage] = useState<Record<string, string>>({});

  // Đổi chương thì xoá lỗi gửi của chương cũ
  useEffect(() => {
    setSendErrorsByPage({});
  }, [chapter.id]);

  // Strip ref to auto-scroll selected page button into view without scrolling the whole window
  const pageBtnRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const stripContainerRef = useRef<HTMLDivElement | null>(null);

  // 1. Pages Query (không nuốt lỗi, dùng fetchPagesByChapter)
  const {
    data: pages = [],
    isLoading: isLoadingPages,
    isError: isErrorPages,
    refetch: refetchPages,
  } = useQuery({
    queryKey: ['chapters', chapter.id, 'pages', 'strict'],
    queryFn: () => pageService.fetchPagesByChapter(chapter.id),
    enabled: Boolean(chapter.id),
  });

  const sortedPages = useMemo(() => {
    return [...pages].sort((a, b) => a.pageNumber - b.pageNumber);
  }, [pages]);

  const totalPages = sortedPages.length;

  // Tìm trang hiện tại: theo pageNumber thật, nếu không có thì chọn trang hợp lệ gần nhất
  const currentPageObj = useMemo<PageDto | null>(() => {
    if (sortedPages.length === 0) return null;
    const found = sortedPages.find((p) => p.pageNumber === currentPage);
    if (found) return found;
    return findClosestPage(sortedPages, currentPage);
  }, [sortedPages, currentPage]);

  const activePageNumber = currentPageObj ? currentPageObj.pageNumber : 1;

  // Giới hạn trang ở duy nhất một nơi: sau khi danh sách trang thật đã tải xong, cập nhật URL bằng replace
  useEffect(() => {
    if (!isLoadingPages && sortedPages.length > 0 && currentPageObj) {
      if (currentPage !== currentPageObj.pageNumber) {
        onSelectPage?.(currentPageObj.pageNumber, { replace: true });
      }
    }
  }, [isLoadingPages, sortedPages.length, currentPage, currentPageObj, onSelectPage]);

  // Cuộn dải trang bằng container.scrollLeft, không dùng scrollIntoView
  useEffect(() => {
    if (!currentPageObj) return;
    const container = stripContainerRef.current;
    const btn = pageBtnRefs.current[currentPageObj.pageNumber];
    if (container && btn) {
      const containerRect = container.getBoundingClientRect();
      const btnRect = btn.getBoundingClientRect();
      if (btnRect.left < containerRect.left) {
        container.scrollLeft -= containerRect.left - btnRect.left + 16;
      } else if (btnRect.right > containerRect.right) {
        container.scrollLeft += btnRect.right - containerRect.right + 16;
      }
    }
  }, [currentPageObj]);

  // 2. TaskGrid Query
  const {
    data: taskGrid,
    isLoading: isLoadingTaskGrid,
    isError: isErrorTaskGrid,
    refetch: refetchTaskGrid,
  } = useQuery({
    queryKey: ['chapters', chapter.id, 'taskGrid'],
    queryFn: () => assignmentService.getTaskGrid(chapter.id),
    enabled: Boolean(chapter.id),
  });

  // 3. Pipeline stages (dùng fetchPipelineStages)
  const {
    data: stages = [],
    isLoading: isLoadingStages,
    isError: isErrorStages,
    refetch: refetchStages,
  } = useQuery({
    queryKey: ['series', effectiveSeriesId, 'pipelineStages', 'strict'],
    queryFn: () => pipelineService.fetchPipelineStages(effectiveSeriesId),
    enabled: Boolean(effectiveSeriesId),
  });

  // 4. Script working copy query
  const {
    data: scriptCopy,
    isLoading: isLoadingScript,
    isError: isErrorScript,
    refetch: refetchScript,
  } = useQuery({
    queryKey: ['chapters', chapter.id, 'scriptWorkingCopy'],
    queryFn: () => chapterService.getScriptWorkingCopy(chapter.id),
    enabled: Boolean(chapter.id),
  });

  // 5. Change Requests query (dùng fetchChangeRequests không nuốt lỗi)
  const {
    data: changeRequests = [],
    isLoading: isLoadingCr,
    isError: isErrorCr,
    refetch: refetchCr,
  } = useQuery({
    queryKey: ['chapters', chapter.id, 'changeRequests', 'strict'],
    queryFn: () => assignmentService.fetchChangeRequests(chapter.id),
    enabled: Boolean(chapter.id),
  });

  // 6. Page comments query
  const {
    data: pageComments = [],
    isLoading: isLoadingComments,
    isError: isErrorComments,
    refetch: refetchComments,
  } = useQuery({
    queryKey: ['series', effectiveSeriesId, 'pageComments', chapter.id],
    queryFn: () => pageCommentService.listBySeries(effectiveSeriesId, { chapterId: chapter.id }),
    enabled: Boolean(effectiveSeriesId && chapter.id),
  });

  // 7. Panels for current page
  const {
    data: panels = [],
    isLoading: isLoadingPanels,
    isError: isErrorPanels,
    refetch: refetchPanels,
  } = useQuery({
    queryKey: ['pages', currentPageObj?.id, 'panels'],
    queryFn: () => (currentPageObj ? panelService.getPanelsByPage(currentPageObj.id) : []),
    enabled: Boolean(currentPageObj?.id),
  });

  // 8. Page art (dùng fetchPageArtBlob để cache Blob trong query, tạo và thu hồi URL trong effect)
  const {
    data: artData,
    isLoading: isLoadingArt,
    isError: isErrorArt,
    refetch: refetchArt,
  } = useQuery({
    queryKey: ['chapters', chapter.id, 'pageArt', currentPageObj?.id, 'strict'],
    queryFn: async () => {
      if (!currentPageObj) return null;
      if (chapterEditionService.fetchPageArtBlob) {
        const res = await chapterEditionService.fetchPageArtBlob(chapter.id, currentPageObj.id);
        if (res !== undefined) return res;
      }
      return chapterEditionService.fetchPageArtUrl(chapter.id, currentPageObj.id);
    },
    enabled: Boolean(chapter.id && currentPageObj?.id),
  });

  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!artData) {
      setObjectUrl(null);
      return;
    }
    if (typeof artData === 'string') {
      setObjectUrl(artData);
      return;
    }
    const url = URL.createObjectURL(artData);
    setObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [artData]);

  // Trạng thái từng trang trong dải trang (nếu lỗi taskGrid thì không tô 'todo')
  const pageStatuses = useMemo(() => {
    const isPre = phase === 'preProduction';
    const map = new Map<number, TaskStatus>();
    for (const pg of sortedPages) {
      if (isErrorTaskGrid) {
        map.set(pg.pageNumber, 'todo');
      } else {
        const pageTasks = taskGrid?.tasks.filter((t) => t.pageId === pg.id) || [];
        map.set(pg.pageNumber, computePageStatus({ isPreProduction: isPre, tasks: pageTasks }));
      }
    }
    return map;
  }, [sortedPages, taskGrid, phase, isErrorTaskGrid]);

  const currentPageStatus = useMemo<TaskStatus>(() => {
    if (!currentPageObj) return 'todo';
    return pageStatuses.get(currentPageObj.pageNumber) || 'todo';
  }, [currentPageObj, pageStatuses]);

  // Script lines cho trang hiện tại
  const pageScriptRows: ScriptVersionRow[] = useMemo(() => {
    if (!scriptCopy?.rows || !currentPageObj) return [];
    return scriptCopy.rows
      .filter((r) => Number(r.page) === currentPageObj.pageNumber)
      .sort((a, b) => (Number(a.panel) || 0) - (Number(b.panel) || 0));
  }, [scriptCopy, currentPageObj]);

  const isScriptLocked = useMemo(() => {
    return (
      phase !== 'preProduction' ||
      Boolean(chapter.isScriptFrozen) ||
      chapter.status === 'InProduction' ||
      chapter.status === 'ChapterApproved' ||
      chapter.status === 'HandedOffAndPublished'
    );
  }, [phase, chapter]);

  // Công đoạn cuối cùng đã hoàn thành cho trang
  const lastDoneStage = useMemo<PipelineStageDto | null>(() => {
    if (!currentPageObj || stages.length === 0 || isErrorTaskGrid || isErrorStages) return null;
    const pageTasks = taskGrid?.tasks.filter((t) => t.pageId === currentPageObj.id) || [];
    return getLastDoneStageForPage(stages, pageTasks) as PipelineStageDto | null;
  }, [currentPageObj, stages, taskGrid, isErrorTaskGrid, isErrorStages]);

  // Kiểm tra kích thước trang thật: chỉ vẽ SVG/khung khi biết kích thước trang thật
  const hasValidDimensions = Boolean(
    currentPageObj?.widthPx &&
    currentPageObj?.heightPx &&
    currentPageObj.widthPx > 0 &&
    currentPageObj.heightPx > 0,
  );
  const pageW = hasValidDimensions ? currentPageObj!.widthPx! : 300;
  const pageH = hasValidDimensions ? currentPageObj!.heightPx! : 420;

  // Lọc phiếu sửa và ghi chú cho trang hiện tại
  const pagePanelIds = useMemo(() => new Set(panels.map((p) => p.id)), [panels]);

  const validPanels = useMemo(() => {
    return panels.filter((p) => hasValidBoundingBox(p.boundingBox));
  }, [panels]);

  const pageChangeRequests = useMemo(() => {
    if (!currentPageObj) return [];
    if (isErrorPanels) {
      // Khi không có danh sách khung (lỗi tải khung), chỉ lấy phiếu có cr.pageId === trang hiện tại
      return changeRequests.filter((cr) => cr.pageId === currentPageObj.id);
    }
    return filterChangeRequestsForPage(changeRequests, currentPageObj.id, pagePanelIds);
  }, [changeRequests, currentPageObj, pagePanelIds, isErrorPanels]);

  const filteredPageComments = useMemo(() => {
    if (!currentPageObj) return [];
    return pageComments.filter((c) => c.pageId === currentPageObj.id);
  }, [pageComments, currentPageObj]);

  const totalFeedbackCount = pageChangeRequests.length + filteredPageComments.length;

  // Quản lý bản nháp ghi chú
  const currentDraft = (currentPageObj ? draftsByPage[currentPageObj.id] : '') || '';

  const addCommentMutation = useMutation({
    mutationFn: async ({ pageId, message, chapterId }: SendNotePayload) => {
      return pageCommentService.create(chapterId, {
        pageId,
        message,
      });
    },
    onSuccess: (_data, variables) => {
      const { pageId, draftAtSend, chapterId: sentChapterId, seriesId: sentSeriesId } = variables;
      // Chỉ xoá nháp trang đó nếu người dùng chưa sửa tiếp nội dung mới
      setDraftsByPage((prev) => {
        if (prev[pageId] === draftAtSend) {
          const next = { ...prev };
          delete next[pageId];
          return next;
        }
        return prev;
      });
      // Xoá lỗi gửi của trang đó nếu có
      setSendErrorsByPage((prev) => {
        if (!prev[pageId]) return prev;
        const next = { ...prev };
        delete next[pageId];
        return next;
      });
      void queryClient.invalidateQueries({
        queryKey: ['series', sentSeriesId, 'pageComments', sentChapterId],
      });
      onShowToast?.(t('production.readTab.noteSentToast', 'Đã gửi ghi chú'), '');
    },
    onError: (err: Error, variables) => {
      const { pageId } = variables;
      const msg = err.message || t('production.readTab.sendNoteError', 'Không thể gửi ghi chú');
      setSendErrorsByPage((prev) => ({ ...prev, [pageId]: msg }));
    },
  });

  const handleSendNote = () => {
    if (!currentPageObj) return;
    const pageId = currentPageObj.id;
    const draft = draftsByPage[pageId] || '';
    const trimmed = draft.trim();
    if (!trimmed || addCommentMutation.isPending) return;
    addCommentMutation.mutate({
      pageId,
      message: trimmed,
      chapterId: chapter.id,
      seriesId: effectiveSeriesId,
      draftAtSend: draft,
    });
  };

  const handleSelectPage = useCallback(
    (pageNumber: number) => {
      onSelectPage?.(pageNumber);
    },
    [onSelectPage],
  );

  // Vị trí index thực tế trong mảng sortedPages (hỗ trợ trang không liên tục ví dụ 1, 3, 5)
  const currentRealIndex = useMemo(() => {
    if (!currentPageObj) return -1;
    return sortedPages.findIndex((p) => p.id === currentPageObj.id);
  }, [sortedPages, currentPageObj]);

  const handleKeyDownTab = (e: React.KeyboardEvent, pageNum: number) => {
    if (e.nativeEvent.isComposing) return;
    const idx = sortedPages.findIndex((p) => p.pageNumber === pageNum);
    if (idx === -1) return;
    if (e.key === 'ArrowLeft' && idx > 0) {
      e.preventDefault();
      const targetPage = sortedPages[idx - 1].pageNumber;
      handleSelectPage(targetPage);
      pageBtnRefs.current[targetPage]?.focus();
    } else if (e.key === 'ArrowRight' && idx < sortedPages.length - 1) {
      e.preventDefault();
      const targetPage = sortedPages[idx + 1].pageNumber;
      handleSelectPage(targetPage);
      pageBtnRefs.current[targetPage]?.focus();
    }
  };

  // Loading state cho danh sách trang
  if (isLoadingPages) {
    return (
      <div className='space-y-4'>
        <Skeleton className='h-12 w-full rounded-xl' />
        <div className='grid grid-cols-1 min-[901px]:grid-cols-2 min-[1101px]:grid-cols-[1fr_minmax(240px,360px)_280px] gap-3'>
          <Skeleton className='h-80 w-full rounded-xl' />
          <Skeleton className='h-80 w-full rounded-xl' />
          <Skeleton className='h-80 w-full rounded-xl' />
        </div>
      </div>
    );
  }

  // Lỗi tải danh sách trang
  if (isErrorPages) {
    return (
      <Alert tone='danger' className='my-4'>
        <div className='flex items-center justify-between'>
          <span>{t('production.readTab.loadError', 'Không thể tải dữ liệu')}</span>
          <Button size='sm' variant='secondary' onClick={() => void refetchPages()}>
            <RefreshCw className='w-3.5 h-3.5 mr-1' />
            {t('production.readTab.retryBtn', 'Thử lại')}
          </Button>
        </div>
      </Alert>
    );
  }

  // Trạng thái trống: không có trang ở bất kỳ giai đoạn nào (không hiện điều hướng "Trang 1")
  if (totalPages === 0) {
    return (
      <div className='p-8 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-center'>
        <BookOpen className='w-10 h-10 mx-auto mb-3 text-stone-300 dark:text-stone-600' />
        <h3 className='text-sm font-semibold text-stone-800 dark:text-stone-200 mb-1'>
          {t(
            'production.readTab.noPagesTitle',
            { number: chapter.chapterNumber },
            `Chương ${chapter.chapterNumber} chưa có trang vẽ.`,
          )}
        </h3>
        <p className='text-xs text-stone-500 dark:text-stone-400 max-w-md mx-auto'>
          {t('production.readTab.noPagesDesc', 'Chương chưa có bản vẽ để đọc.')}
        </p>
      </div>
    );
  }

  return (
    <div className='space-y-3.5 min-w-0'>
      {/* 1. Dải trang (Page Strip) */}
      {totalPages > 0 && (
        <div
          ref={stripContainerRef}
          role='tablist'
          aria-label={t('production.readTab.pagesTablistAria', 'Trang')}
          className='flex items-center gap-1.5 overflow-x-auto py-1 px-0.5 no-scrollbar'
        >
          {sortedPages.map((pg) => {
            const isSelected = pg.pageNumber === activePageNumber;
            const dotClass = isErrorTaskGrid
              ? 'bg-stone-300 dark:bg-stone-700'
              : isLoadingTaskGrid
                ? 'bg-stone-200 dark:bg-stone-800'
                : pageStatuses.get(pg.pageNumber) === 'done'
                  ? toneTokens.ok.dot
                  : pageStatuses.get(pg.pageNumber) === 'fix'
                    ? toneTokens.bad.dot
                    : pageStatuses.get(pg.pageNumber) === 'review'
                      ? toneTokens.warn.dot
                      : pageStatuses.get(pg.pageNumber) === 'doing'
                        ? toneTokens.doing.dot
                        : toneTokens.todo.dot;

            return (
              <button
                key={pg.id}
                ref={(el) => {
                  pageBtnRefs.current[pg.pageNumber] = el;
                }}
                type='button'
                role='tab'
                aria-selected={isSelected}
                aria-label={t(
                  'production.readTab.pageAria',
                  { page: pg.pageNumber },
                  `Trang ${pg.pageNumber}`,
                )}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => handleSelectPage(pg.pageNumber)}
                onKeyDown={(e) => handleKeyDownTab(e, pg.pageNumber)}
                className={cn(
                  'min-w-[38px] px-2 py-1.5 rounded-lg border text-xs font-semibold flex flex-col items-center justify-center transition-all cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-orange-500 focus-visible:outline-offset-1',
                  isSelected
                    ? 'border-orange-500 bg-orange-50/80 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 shadow-2xs'
                    : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 hover:border-stone-400 dark:hover:border-stone-600',
                )}
              >
                <span>{pg.pageNumber}</span>
                <span className={cn('w-4 h-[3px] rounded-full mt-1', dotClass)} />
              </button>
            );
          })}
        </div>
      )}

      {/* 2. Hàng điều hướng (Nav row) */}
      <div className='flex items-center gap-3 py-1'>
        <Button
          size='sm'
          variant='secondary'
          disabled={currentRealIndex <= 0}
          onClick={() => {
            if (currentRealIndex > 0) {
              handleSelectPage(sortedPages[currentRealIndex - 1].pageNumber);
            }
          }}
        >
          {t('production.readTab.prevPage', '‹ Trang trước')}
        </Button>

        <span className='text-sm font-bold text-stone-900 dark:text-stone-100'>
          {t(
            'production.readTab.pageTitle',
            { page: activePageNumber },
            `Trang ${activePageNumber}`,
          )}
        </span>

        {isErrorTaskGrid ? (
          <div className='flex items-center gap-1.5 text-xs text-rose-600 dark:text-rose-400'>
            <span>{t('production.readTab.stageLoadError', 'Lỗi tải tiến độ')}</span>
            <button
              type='button'
              onClick={() => void refetchTaskGrid()}
              className='p-0.5 rounded hover:bg-rose-100 dark:hover:bg-rose-950/50 cursor-pointer'
              title={t('production.readTab.retryBtn', 'Thử lại')}
            >
              <RefreshCw className='w-3 h-3' />
            </button>
          </div>
        ) : isLoadingTaskGrid ? (
          <Skeleton className='h-5 w-20 rounded-full' />
        ) : (
          <StatusPill status={currentPageStatus} />
        )}

        <div className='flex-1' />

        <Button
          size='sm'
          variant='secondary'
          disabled={currentRealIndex === -1 || currentRealIndex >= sortedPages.length - 1}
          onClick={() => {
            if (currentRealIndex >= 0 && currentRealIndex < sortedPages.length - 1) {
              handleSelectPage(sortedPages[currentRealIndex + 1].pageNumber);
            }
          }}
        >
          {t('production.readTab.nextPage', 'Trang sau ›')}
        </Button>
      </div>

      {/* 3. Lưới 3 cột: Kịch bản · Ảnh vẽ · Nhận xét (Responsive §1.4: <=900px 1 cột, 901-1100px 2 cột với Nhận xét ở hàng riêng, >=1101px 3 cột) */}
      <div className='grid grid-cols-1 min-[901px]:grid-cols-2 min-[1101px]:grid-cols-[1fr_minmax(240px,360px)_280px] gap-3 items-start [&>*:nth-child(3)]:min-[901px]:col-span-2 [&>*:nth-child(3)]:min-[1101px]:col-span-1 min-w-0'>
        {/* CỘT 1: KỊCH BẢN */}
        <Panel
          title={t('production.readTab.scriptTitle', 'Kịch bản')}
          note={
            isScriptLocked
              ? t('production.readTab.scriptLocked', 'đã khóa')
              : t('production.readTab.scriptDraft', 'bản nháp')
          }
          className='min-w-0'
        >
          {isLoadingScript ? (
            <div className='space-y-2.5 p-2'>
              <Skeleton className='h-5 w-full' />
              <Skeleton className='h-5 w-4/5' />
              <Skeleton className='h-5 w-3/4' />
            </div>
          ) : isErrorScript ? (
            <div className='p-3'>
              <Alert tone='danger' className='mb-2'>
                {t('production.readTab.loadError', 'Không thể tải dữ liệu')}
              </Alert>
              <Button size='sm' variant='secondary' onClick={() => void refetchScript()}>
                <RefreshCw className='w-3.5 h-3.5 mr-1' />
                {t('production.readTab.retryBtn', 'Thử lại')}
              </Button>
            </div>
          ) : pageScriptRows.length === 0 ? (
            <p className='text-xs text-stone-500 dark:text-stone-400 italic p-3 m-0'>
              {t('production.readTab.noScriptForPage', 'Chưa có kịch bản cho trang này.')}
            </p>
          ) : (
            <div className='divide-y divide-stone-100 dark:divide-stone-800/80 px-1'>
              {pageScriptRows.map((row, idx) => {
                const isDesc =
                  !row.label ||
                  row.label === 'Mô tả' ||
                  row.type.toLowerCase() === 'action' ||
                  row.type.toLowerCase() === 'description';

                return (
                  <div
                    key={row.key || idx}
                    className='grid grid-cols-[34px_1fr] gap-2 py-2 text-xs items-start'
                  >
                    <span className='text-xs font-mono text-stone-400 dark:text-stone-500 pt-0.5'>
                      {row.panel ? `K${row.panel}` : ''}
                    </span>
                    <div className='min-w-0 text-stone-800 dark:text-stone-200'>
                      {isDesc ? (
                        <i className='text-xs text-stone-500 dark:text-stone-400 italic'>
                          {row.text}
                        </i>
                      ) : (
                        <div>
                          <b className='font-semibold'>{row.label}: </b>
                          <span>{row.text}</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>

        {/* CỘT 2: ẢNH VẼ */}
        <Panel
          title={t('production.readTab.artTitle', 'Ảnh vẽ')}
          note={
            isErrorTaskGrid || isErrorStages ? (
              t('production.readTab.stageLoadError', 'Lỗi tải tiến độ')
            ) : isLoadingTaskGrid || isLoadingStages ? (
              <Skeleton className='h-3.5 w-14 rounded' />
            ) : lastDoneStage ? (
              lastDoneStage.name
            ) : (
              t('production.readTab.notDrawn', 'chưa vẽ')
            )
          }
          className='min-w-0'
        >
          {/* Lỗi tải lưới hoặc pipeline: hiện lỗi kèm nút thử lại đúng chỗ */}
          {(isErrorTaskGrid || isErrorStages) && (
            <Alert tone='danger' className='mb-2'>
              <div className='flex items-center justify-between'>
                <span>
                  {t('production.readTab.gridPipelineError', 'Không thể tải tiến độ công đoạn')}
                </span>
                <Button
                  size='sm'
                  variant='secondary'
                  onClick={() => {
                    if (isErrorTaskGrid) void refetchTaskGrid();
                    if (isErrorStages) void refetchStages();
                  }}
                >
                  <RefreshCw className='w-3.5 h-3.5 mr-1' />
                  {t('production.readTab.retryBtn', 'Thử lại')}
                </Button>
              </div>
            </Alert>
          )}

          {/* Lỗi tải khung */}
          {isErrorPanels && (
            <Alert tone='danger' className='mb-2'>
              <div className='flex items-center justify-between'>
                <span>
                  {t('production.readTab.panelsLoadError', 'Không thể tải danh sách khung')}
                </span>
                <Button size='sm' variant='secondary' onClick={() => void refetchPanels()}>
                  <RefreshCw className='w-3.5 h-3.5 mr-1' />
                  {t('production.readTab.retryBtn', 'Thử lại')}
                </Button>
              </div>
            </Alert>
          )}

          {isLoadingArt ? (
            <div className='flex items-center justify-center aspect-[300/420] w-full bg-stone-50 dark:bg-stone-900 rounded-lg'>
              <Loader2 className='w-6 h-6 animate-spin text-stone-400' />
            </div>
          ) : isErrorArt ? (
            <div className='p-3'>
              <Alert tone='danger' className='mb-2'>
                {t('production.readTab.loadError', 'Không thể tải dữ liệu')}
              </Alert>
              <Button size='sm' variant='secondary' onClick={() => void refetchArt()}>
                <RefreshCw className='w-3.5 h-3.5 mr-1' />
                {t('production.readTab.retryBtn', 'Thử lại')}
              </Button>
            </div>
          ) : !objectUrl ? (
            <div className='flex flex-col items-center justify-center bg-stone-50 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-800 rounded-lg aspect-[300/420] w-full text-center p-4'>
              <BookOpen className='w-8 h-8 text-stone-300 dark:text-stone-600 mb-2' />
              <span className='text-xs text-stone-500 dark:text-stone-400 font-medium'>
                {t('production.readTab.noArtDrawn', 'Chưa có ảnh vẽ')}
              </span>
            </div>
          ) : (
            <div
              style={hasValidDimensions ? { aspectRatio: `${pageW} / ${pageH}` } : undefined}
              className={cn(
                'relative w-full rounded-lg overflow-hidden border border-stone-200 dark:border-stone-800 flex items-center justify-center bg-stone-100 dark:bg-stone-900',
                !hasValidDimensions && 'aspect-[300/420]',
              )}
            >
              <img
                src={objectUrl}
                alt={t(
                  'production.readTab.pageAria',
                  { page: activePageNumber },
                  `Trang ${activePageNumber}`,
                )}
                className={cn(
                  'w-full h-full',
                  hasValidDimensions ? 'object-fill' : 'object-contain',
                )}
                loading='eager'
              />
              {/* Chỉ vẽ khung khi biết kích thước trang thật và không có lỗi tải khung */}
              {hasValidDimensions && !isErrorPanels && validPanels.length > 0 && (
                <svg
                  className='absolute inset-0 w-full h-full pointer-events-none'
                  viewBox={`0 0 ${pageW} ${pageH}`}
                >
                  {validPanels.map((panel) => {
                    const box = parseBoundingBox(panel.boundingBox, pageW, pageH);
                    const rect = getPanelRectCoords(box, panel.boundingBox, pageW, pageH);
                    const isBad = isPanelBorderRed(panel.id, changeRequests);
                    return (
                      <g key={panel.id}>
                        <rect
                          x={rect.x}
                          y={rect.y}
                          width={rect.width}
                          height={rect.height}
                          fill='transparent'
                          strokeWidth='2'
                          className={
                            isBad ? 'stroke-rose-500' : 'stroke-stone-900 dark:stroke-stone-100'
                          }
                        />
                        <circle
                          cx={rect.x + 14}
                          cy={rect.y + 14}
                          r='9'
                          className={isBad ? 'fill-rose-500' : 'fill-stone-900 dark:fill-stone-100'}
                        />
                        <text
                          x={rect.x + 14}
                          y={rect.y + 18}
                          textAnchor='middle'
                          fontSize='12'
                          fontWeight='700'
                          className='fill-white'
                        >
                          {panel.panelNumber}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              )}
            </div>
          )}
        </Panel>

        {/* CỘT 3: NHẬN XÉT */}
        <Panel
          title={t('production.readTab.feedbackTitle', 'Nhận xét')}
          note={String(totalFeedbackCount)}
          className='min-w-0'
        >
          {/* Lỗi tải phiếu sửa */}
          {isErrorCr && (
            <Alert tone='danger' className='mb-2'>
              <div className='flex items-center justify-between'>
                <span>{t('production.readTab.crLoadError', 'Không thể tải phiếu sửa')}</span>
                <Button size='sm' variant='secondary' onClick={() => void refetchCr()}>
                  <RefreshCw className='w-3.5 h-3.5 mr-1' />
                  {t('production.readTab.retryBtn', 'Thử lại')}
                </Button>
              </div>
            </Alert>
          )}

          {/* Lỗi tải ghi chú */}
          {isErrorComments && (
            <Alert tone='danger' className='mb-2'>
              <div className='flex items-center justify-between'>
                <span>{t('production.readTab.commentsLoadError', 'Không thể tải ghi chú')}</span>
                <Button size='sm' variant='secondary' onClick={() => void refetchComments()}>
                  <RefreshCw className='w-3.5 h-3.5 mr-1' />
                  {t('production.readTab.retryBtn', 'Thử lại')}
                </Button>
              </div>
            </Alert>
          )}

          {/* Lỗi tải khung */}
          {isErrorPanels && (
            <Alert tone='danger' className='mb-2'>
              <div className='flex items-center justify-between'>
                <span>
                  {t('production.readTab.panelsLoadError', 'Không thể tải danh sách khung')}
                </span>
                <Button size='sm' variant='secondary' onClick={() => void refetchPanels()}>
                  <RefreshCw className='w-3.5 h-3.5 mr-1' />
                  {t('production.readTab.retryBtn', 'Thử lại')}
                </Button>
              </div>
            </Alert>
          )}

          {isLoadingCr || isLoadingComments || isLoadingPanels ? (
            <div className='space-y-2 p-2'>
              <Skeleton className='h-16 w-full rounded-lg' />
              <Skeleton className='h-16 w-full rounded-lg' />
            </div>
          ) : (
            <div className='space-y-3'>
              {/* Danh sách phiếu sửa + ghi chú */}
              {totalFeedbackCount === 0 && !isErrorCr && !isErrorComments && !isErrorPanels ? (
                <p className='text-xs text-stone-500 dark:text-stone-400 italic m-0 py-2'>
                  {t('production.readTab.noComments', 'Chưa có nhận xét cho trang này.')}
                </p>
              ) : (
                <div className='space-y-2 max-h-[380px] overflow-y-auto pr-1'>
                  {/* Phiếu sửa Change Requests */}
                  {pageChangeRequests.map((cr) => {
                    const panelObj = panels.find((p) => p.id === cr.panelId);
                    const panelCode = cr.panelId
                      ? panelObj
                        ? `K${panelObj.panelNumber}`
                        : t('production.readTab.panelUnknown', 'Khung')
                      : t('production.readTab.pageCommentHeader', 'Trang');

                    let layerLabel: string | null = null;
                    if (cr.layer === 'Lettering') {
                      layerLabel = t('production.readTab.letteringLayer', 'Chữ');
                    } else if (cr.layer === 'Artwork') {
                      layerLabel = t('production.readTab.artworkLayer', 'Tranh');
                    }

                    const headerText = layerLabel ? `${panelCode} · ${layerLabel}` : panelCode;

                    let chipText = t('production.readTab.commentLabel', 'Ghi chú');
                    let chipClass = toneTokens.todo.chip;

                    if (cr.status === 'Open' && cr.objectionReason) {
                      chipText = t('production.readTab.disputeSimple', 'Phản đối');
                      chipClass = toneTokens.bad.chip;
                    } else if (cr.status === 'Open') {
                      chipText = t('production.readTab.reworkDoing', 'Đang sửa');
                      chipClass = toneTokens.doing.chip;
                    } else if (cr.status === 'Resolved') {
                      chipText = t('production.readTab.reworkResolved', 'Đã nộp lại');
                      chipClass = toneTokens.warn.chip;
                    } else if (cr.status === 'Verified') {
                      chipText = t('production.readTab.reworkVerified', 'Đã xác nhận');
                      chipClass = toneTokens.ok.chip;
                    } else if (cr.status === 'Rejected') {
                      chipText = t('production.readTab.reworkRejected', 'Đã bác');
                      chipClass = toneTokens.todo.chip;
                    }

                    return (
                      <div
                        key={cr.id}
                        className='p-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 shadow-2xs text-xs'
                      >
                        <div className='flex items-center justify-between gap-2 mb-1'>
                          <span className='font-bold text-stone-900 dark:text-stone-100'>
                            {headerText}
                          </span>
                          <span
                            className={cn(
                              'font-medium text-xs rounded-full px-2 py-0.5 border whitespace-nowrap',
                              chipClass,
                            )}
                          >
                            {chipText}
                          </span>
                        </div>
                        <div className='text-xs text-stone-800 dark:text-stone-200 my-1 leading-relaxed'>
                          {cr.description}
                        </div>
                        {cr.objectionReason && (
                          <div className='text-xs text-stone-600 dark:text-stone-300 mt-1.5 pl-2 border-l-2 border-rose-500 bg-rose-50/40 dark:bg-rose-950/20 py-0.5 rounded-r'>
                            {cr.objectionReason}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Ghi chú trang (Page Comments) */}
                  {filteredPageComments.map((comment) => (
                    <div
                      key={comment.id}
                      className='p-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 shadow-2xs text-xs'
                    >
                      <div className='flex items-center justify-between gap-2 mb-1'>
                        <span className='font-bold text-stone-900 dark:text-stone-100'>
                          {comment.panelNumber
                            ? `K${comment.panelNumber} · ${t('production.readTab.commentLabel', 'Ghi chú')}`
                            : t('production.readTab.pageCommentHeader', 'Ghi chú trang')}
                        </span>
                        <span
                          className={cn(
                            'font-medium text-xs rounded-full px-2 py-0.5 border whitespace-nowrap',
                            toneTokens.todo.chip,
                          )}
                        >
                          {t('production.readTab.commentLabel', 'Ghi chú')}
                        </span>
                      </div>
                      <div className='text-xs text-stone-800 dark:text-stone-200 my-1 leading-relaxed'>
                        {comment.message}
                      </div>
                      {comment.authorName && (
                        <div className='text-xs text-stone-400'>{comment.authorName}</div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Ô nhập ghi chú và các nút hành động: luôn dùng được dù API tải có lỗi */}
          <div className='pt-2 mt-3 border-t border-stone-100 dark:border-stone-800 space-y-2'>
            <textarea
              rows={2}
              aria-label={t('production.readTab.notePlaceholder', 'Ghi chú cho Editor (tuỳ chọn)')}
              value={currentDraft}
              onChange={(e) => {
                const val = e.target.value;
                if (currentPageObj) {
                  setDraftsByPage((prev) => ({ ...prev, [currentPageObj.id]: val }));
                }
              }}
              placeholder={t('production.readTab.notePlaceholder', 'Ghi chú cho Editor (tuỳ chọn)')}
              className='w-full p-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-orange-500 resize-none'
            />

            {currentPageObj && sendErrorsByPage[currentPageObj.id] && (
              <p role='alert' className='text-xs text-rose-600 dark:text-rose-400 m-0'>
                {sendErrorsByPage[currentPageObj.id]}
              </p>
            )}

            <Button
              variant='primary'
              className='w-full'
              disabled={!currentDraft.trim() || addCommentMutation.isPending}
              onClick={handleSendNote}
            >
              {addCommentMutation.isPending ? (
                <>
                  <Loader2 className='w-3.5 h-3.5 animate-spin mr-1.5' />
                  <span>{t('production.readTab.sendingNote', 'Đang gửi…')}</span>
                </>
              ) : (
                t('production.readTab.sendNoteBtn', 'Gửi ghi chú')
              )}
            </Button>

            <Button
              variant='secondary'
              className='w-full'
              onClick={() => onOpenHistory?.(activePageNumber)}
            >
              {t(
                'production.readTab.pageHistoryBtn',
                { page: activePageNumber },
                `Lịch sử trang ${activePageNumber}`,
              )}
            </Button>
          </div>
        </Panel>
      </div>
    </div>
  );
};
