import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { BookOpen, AlertCircle, RefreshCw, Loader2 } from 'lucide-react';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { StatusPill } from '@/shared/ui/dashboard/StatusPill';
import { taskStatusTokens } from '@/shared/ui/dashboard/statusTokens';
import { Button } from '@/shared/ui/Button';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Alert } from '@/shared/ui/Alert';
import { cn } from '@/lib/utils';
import { pageService, type PageDto } from '@/services/page.service';
import { panelService, type PanelDto } from '@/services/panel.service';
import { assignmentService } from '@/services/assignment.service';
import { chapterService, type ScriptVersionRow } from '@/services/chapter.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { pageCommentService, type PageCommentDto } from '@/services/pageComment.service';
import { pipelineService } from '@/services/pipeline.service';
import type { ChangeRequestDto } from '@/types/pipeline';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';
import {
  computePageStatus,
  getLastDoneStageForPage,
  isPanelBorderRed,
  filterChangeRequestsForPage,
} from '../../lib/chapterRead';

export interface ReadTabProps {
  chapterInfo: ProducerChapterInfo;
  seriesId?: string;
  currentPage?: number;
  onSelectPage?: (page: number) => void;
  onNavigateTab: (tab: string) => void;
  onOpenHistory?: (pageNumber?: number) => void;
  onShowToast?: (title: string, desc: string) => void;
}

interface ParsedBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

function parseBox(boxStr?: string | null): ParsedBox | null {
  if (!boxStr) return null;
  try {
    const parsed = typeof boxStr === 'string' ? JSON.parse(boxStr) : boxStr;
    const x = Number(parsed.x ?? parsed.left);
    const y = Number(parsed.y ?? parsed.top);
    const width = Number(parsed.width ?? parsed.w);
    const height = Number(parsed.height ?? parsed.h);
    if (!Number.isNaN(x) && !Number.isNaN(y) && width > 0 && height > 0) {
      return { x, y, width, height };
    }
  } catch {
    return null;
  }
  return null;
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

  // Quản lý bản nháp ghi chú theo từng trang để đổi trang không bị nhầm lẫn
  const [draftsByPage, setDraftsByPage] = useState<Record<string, string>>({});
  const [sendError, setSendError] = useState<string | null>(null);

  // Strip ref to auto-scroll selected page button into view
  const activePageBtnRef = useRef<HTMLButtonElement | null>(null);

  // 1. Pages Query
  const {
    data: pages = [],
    isLoading: isLoadingPages,
    isError: isErrorPages,
    refetch: refetchPages,
  } = useQuery({
    queryKey: ['chapters', chapter.id, 'pages'],
    queryFn: () => pageService.getPagesByChapter(chapter.id),
    enabled: Boolean(chapter.id),
  });

  const sortedPages = useMemo(() => {
    return [...pages].sort((a, b) => a.pageNumber - b.pageNumber);
  }, [pages]);

  const totalPages = sortedPages.length;

  // Clamp current page number
  const clampedPageNumber = useMemo(() => {
    if (totalPages === 0) return 1;
    if (currentPage < 1) return 1;
    if (currentPage > totalPages) return totalPages;
    return currentPage;
  }, [currentPage, totalPages]);

  // Sync back if currentPage prop was out of range
  useEffect(() => {
    if (totalPages > 0 && currentPage !== clampedPageNumber) {
      onSelectPage?.(clampedPageNumber);
    }
  }, [currentPage, clampedPageNumber, totalPages, onSelectPage]);

  // Scroll active page tab into view
  useEffect(() => {
    if (activePageBtnRef.current && typeof activePageBtnRef.current.scrollIntoView === 'function') {
      activePageBtnRef.current.scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
        behavior: 'smooth',
      });
    }
  }, [clampedPageNumber]);

  const currentPageObj = useMemo(() => {
    return sortedPages[clampedPageNumber - 1] || null;
  }, [sortedPages, clampedPageNumber]);

  // 2. TaskGrid Query
  const { data: taskGrid, refetch: refetchTaskGrid } = useQuery({
    queryKey: ['chapters', chapter.id, 'taskGrid'],
    queryFn: () => assignmentService.getTaskGrid(chapter.id),
    enabled: Boolean(chapter.id),
  });

  // 3. Pipeline stages
  const { data: stages = [] } = useQuery({
    queryKey: ['series', effectiveSeriesId, 'pipelineStages'],
    queryFn: () => pipelineService.getPipelineStages(effectiveSeriesId),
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

  // 5. Change Requests query
  const {
    data: changeRequests = [],
    isLoading: isLoadingCr,
    isError: isErrorCr,
    refetch: refetchCr,
  } = useQuery({
    queryKey: ['chapters', chapter.id, 'changeRequests'],
    queryFn: () => assignmentService.getChangeRequests(chapter.id),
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
  const { data: panels = [] } = useQuery({
    queryKey: ['pages', currentPageObj?.id, 'panels'],
    queryFn: () => (currentPageObj ? panelService.getPanelsByPage(currentPageObj.id) : []),
    enabled: Boolean(currentPageObj?.id),
  });

  // 8. Page art url
  const {
    data: artUrl,
    isLoading: isLoadingArt,
    isError: isErrorArt,
    refetch: refetchArt,
  } = useQuery({
    queryKey: ['chapters', chapter.id, 'pageArt', currentPageObj?.id],
    queryFn: () =>
      currentPageObj ? chapterEditionService.getPageArtUrl(chapter.id, currentPageObj.id) : null,
    enabled: Boolean(chapter.id && currentPageObj?.id),
  });

  // Status for each page in the strip
  const pageStatuses = useMemo(() => {
    const isPre = phase === 'preProduction';
    const map = new Map<number, string>();
    for (const pg of sortedPages) {
      const pageTasks = taskGrid?.tasks.filter((t) => t.pageId === pg.id) || [];
      map.set(pg.pageNumber, computePageStatus({ isPreProduction: isPre, tasks: pageTasks }));
    }
    return map;
  }, [sortedPages, taskGrid, phase]);

  // Current page status
  const currentPageStatus = useMemo(() => {
    if (!currentPageObj) return 'todo';
    return pageStatuses.get(currentPageObj.pageNumber) || 'todo';
  }, [currentPageObj, pageStatuses]);

  // Script lines for current page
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
      chapter.status === 'Completed' ||
      chapter.status === 'Published'
    );
  }, [phase, chapter]);

  // Last done stage for page note in Art column
  const lastDoneStage = useMemo(() => {
    if (!currentPageObj || stages.length === 0) return null;
    const pageTasks = taskGrid?.tasks.filter((t) => t.pageId === currentPageObj.id) || [];
    return getLastDoneStageForPage(stages, pageTasks);
  }, [currentPageObj, stages, taskGrid]);

  // Panels with valid bounding box coordinates
  const validPanelsWithBoxes = useMemo(() => {
    return panels
      .map((panel) => {
        const box = parseBox(panel.boundingBox);
        return box ? { panel, box } : null;
      })
      .filter(Boolean) as { panel: PanelDto; box: ParsedBox }[];
  }, [panels]);

  const svgDimensions = useMemo(() => {
    const w = currentPageObj?.widthPx && currentPageObj.widthPx > 0 ? currentPageObj.widthPx : 300;
    const h = currentPageObj?.heightPx && currentPageObj.heightPx > 0 ? currentPageObj.heightPx : 420;
    return { w, h };
  }, [currentPageObj]);

  // Filter change requests and comments for current page
  const pagePanelIds = useMemo(() => new Set(panels.map((p) => p.id)), [panels]);

  const pageChangeRequests = useMemo(() => {
    if (!currentPageObj) return [];
    return filterChangeRequestsForPage(changeRequests, currentPageObj.id, pagePanelIds);
  }, [changeRequests, currentPageObj, pagePanelIds]);

  const filteredPageComments = useMemo(() => {
    if (!currentPageObj) return [];
    return pageComments.filter((c) => c.pageId === currentPageObj.id);
  }, [pageComments, currentPageObj]);

  const totalFeedbackCount = pageChangeRequests.length + filteredPageComments.length;

  // Add Comment mutation
  const currentDraft = (currentPageObj ? draftsByPage[currentPageObj.id] : '') || '';

  const addCommentMutation = useMutation({
    mutationFn: async (message: string) => {
      if (!currentPageObj) return;
      return pageCommentService.create(chapter.id, {
        pageId: currentPageObj.id,
        message,
      });
    },
    onSuccess: () => {
      if (currentPageObj) {
        setDraftsByPage((prev) => ({ ...prev, [currentPageObj.id]: '' }));
      }
      setSendError(null);
      void queryClient.invalidateQueries({
        queryKey: ['series', effectiveSeriesId, 'pageComments', chapter.id],
      });
      onShowToast?.(t('production.readTab.noteSentToast', 'Đã gửi ghi chú'), '');
    },
    onError: (err: any) => {
      setSendError(err.message || t('production.readTab.sendNoteError', 'Không thể gửi ghi chú'));
    },
  });

  const handleSendNote = () => {
    const trimmed = currentDraft.trim();
    if (!trimmed || addCommentMutation.isPending) return;
    addCommentMutation.mutate(trimmed);
  };

  const handleSelectPage = useCallback(
    (pageNumber: number) => {
      onSelectPage?.(pageNumber);
    },
    [onSelectPage],
  );

  const handleKeyDownTab = (e: React.KeyboardEvent, pageNum: number) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowLeft' && pageNum > 1) {
      e.preventDefault();
      handleSelectPage(pageNum - 1);
    } else if (e.key === 'ArrowRight' && pageNum < totalPages) {
      e.preventDefault();
      handleSelectPage(pageNum + 1);
    }
  };

  // State: Pre-production without any pages
  if (phase === 'preProduction' && totalPages === 0) {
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
          {t(
            'production.readTab.noPagesDesc',
            'Chương đang ở giai đoạn tiền sản xuất, chưa có bản vẽ để đọc.',
          )}
        </p>
      </div>
    );
  }

  // Loading state for pages
  if (isLoadingPages) {
    return (
      <div className='space-y-4'>
        <Skeleton className='h-12 w-full rounded-xl' />
        <div className='grid grid-cols-1 lg:grid-cols-3 gap-3'>
          <Skeleton className='h-80 w-full rounded-xl' />
          <Skeleton className='h-80 w-full rounded-xl' />
          <Skeleton className='h-80 w-full rounded-xl' />
        </div>
      </div>
    );
  }

  // Error loading pages
  if (isErrorPages) {
    return (
      <Alert variant='error' className='my-4'>
        <div className='flex items-center justify-between'>
          <span>{t('production.readTab.loadError', 'Không thể tải dữ liệu')}</span>
          <Button size='sm' variant='secondary' onClick={() => refetchPages()}>
            <RefreshCw className='w-3.5 h-3.5 mr-1' />
            {t('production.readTab.retryBtn', 'Thử lại')}
          </Button>
        </div>
      </Alert>
    );
  }

  return (
    <div className='space-y-3.5 min-w-0'>
      {/* 1. Dải trang (Page Strip) */}
      {totalPages > 0 && (
        <div
          role='tablist'
          aria-label={t('production.readTab.pagesTablistAria', 'Trang')}
          className='flex items-center gap-1.5 overflow-x-auto py-1 px-0.5 no-scrollbar'
        >
          {sortedPages.map((pg) => {
            const isSelected = pg.pageNumber === clampedPageNumber;
            const st = (pageStatuses.get(pg.pageNumber) || 'todo') as keyof typeof taskStatusTokens;
            const dotClass = taskStatusTokens[st]?.dot || 'bg-stone-300';

            return (
              <button
                key={pg.id}
                ref={isSelected ? activePageBtnRef : null}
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
          disabled={clampedPageNumber <= 1}
          onClick={() => handleSelectPage(clampedPageNumber - 1)}
        >
          {t('production.readTab.prevPage', '‹ Trang trước')}
        </Button>

        <span className='text-sm font-bold text-stone-900 dark:text-stone-100'>
          {t(
            'production.readTab.pageTitle',
            { page: clampedPageNumber },
            `Trang ${clampedPageNumber}`,
          )}
        </span>

        <StatusPill status={currentPageStatus as any} />

        <div className='flex-1' />

        <Button
          size='sm'
          variant='secondary'
          disabled={clampedPageNumber >= totalPages}
          onClick={() => handleSelectPage(clampedPageNumber + 1)}
        >
          {t('production.readTab.nextPage', 'Trang sau ›')}
        </Button>
      </div>

      {/* 3. Lưới 3 cột: Kịch bản · Ảnh vẽ · Nhận xét (Responsive: <=1100px: Nhận xét xuống dưới; <=900px: 1 cột) */}
      <div className='grid grid-cols-1 lg:grid-cols-2 min-[1101px]:grid-cols-[1fr_minmax(240px,360px)_280px] gap-3 items-start [&>*:nth-child(3)]:lg:col-span-2 [&>*:nth-child(3)]:min-[1101px]:col-span-1 min-w-0'>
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
              <Alert variant='error' className='mb-2'>
                {t('production.readTab.loadError', 'Không thể tải dữ liệu')}
              </Alert>
              <Button size='sm' variant='secondary' onClick={() => refetchScript()}>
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
                    className='grid grid-cols-[34px_1fr] gap-2 py-2 text-[13px] items-start'
                  >
                    <span className='text-xs font-mono text-stone-400 dark:text-stone-500 pt-0.5'>
                      K{row.panel || 1}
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
            lastDoneStage ? lastDoneStage.name : t('production.readTab.notDrawn', 'chưa vẽ')
          }
          className='min-w-0'
        >
          {isLoadingArt ? (
            <div className='flex items-center justify-center aspect-[300/420] w-full bg-stone-50 dark:bg-stone-900 rounded-lg'>
              <Loader2 className='w-6 h-6 animate-spin text-stone-400' />
            </div>
          ) : isErrorArt ? (
            <div className='p-3'>
              <Alert variant='error' className='mb-2'>
                {t('production.readTab.loadError', 'Không thể tải dữ liệu')}
              </Alert>
              <Button size='sm' variant='secondary' onClick={() => refetchArt()}>
                <RefreshCw className='w-3.5 h-3.5 mr-1' />
                {t('production.readTab.retryBtn', 'Thử lại')}
              </Button>
            </div>
          ) : !artUrl ? (
            <div className='flex flex-col items-center justify-center bg-stone-50 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-800 rounded-lg aspect-[300/420] w-full text-center p-4'>
              <BookOpen className='w-8 h-8 text-stone-300 dark:text-stone-600 mb-2' />
              <span className='text-[13px] text-stone-500 dark:text-stone-400 font-medium'>
                {t('production.readTab.noArtDrawn', 'Chưa có ảnh vẽ')}
              </span>
            </div>
          ) : (
            <div className='relative w-full aspect-[300/420] bg-stone-100 dark:bg-stone-900 rounded-lg overflow-hidden border border-stone-200 dark:border-stone-800 flex items-center justify-center'>
              <img
                src={artUrl}
                alt={t(
                  'production.readTab.pageAria',
                  { page: clampedPageNumber },
                  `Trang ${clampedPageNumber}`,
                )}
                className='w-full h-full object-contain'
                loading='eager'
              />
              {validPanelsWithBoxes.length > 0 && (
                <svg
                  className='absolute inset-0 w-full h-full pointer-events-none'
                  viewBox={`0 0 ${svgDimensions.w} ${svgDimensions.h}`}
                  preserveAspectRatio='none'
                >
                  {validPanelsWithBoxes.map(({ panel, box }) => {
                    const isBad = isPanelBorderRed(panel.id, changeRequests);
                    return (
                      <g key={panel.id}>
                        <rect
                          x={box.x}
                          y={box.y}
                          width={box.width}
                          height={box.height}
                          fill='transparent'
                          stroke={
                            isBad
                              ? 'var(--color-rose-500, #f43f5e)'
                              : 'var(--studio-ink, #1c1917)'
                          }
                          strokeWidth='2'
                        />
                        <circle
                          cx={box.x + 14}
                          cy={box.y + 14}
                          r='9'
                          fill={
                            isBad
                              ? 'var(--color-rose-500, #f43f5e)'
                              : 'var(--studio-ink, #1c1917)'
                          }
                        />
                        <text
                          x={box.x + 14}
                          y={box.y + 18}
                          textAnchor='middle'
                          fontSize='11'
                          fontWeight='700'
                          fill='#ffffff'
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
          {isLoadingCr || isLoadingComments ? (
            <div className='space-y-2 p-2'>
              <Skeleton className='h-16 w-full rounded-lg' />
              <Skeleton className='h-16 w-full rounded-lg' />
            </div>
          ) : isErrorCr || isErrorComments ? (
            <div className='p-3'>
              <Alert variant='error' className='mb-2'>
                {t('production.readTab.loadError', 'Không thể tải dữ liệu')}
              </Alert>
              <Button
                size='sm'
                variant='secondary'
                onClick={() => {
                  void refetchCr();
                  void refetchComments();
                }}
              >
                <RefreshCw className='w-3.5 h-3.5 mr-1' />
                {t('production.readTab.retryBtn', 'Thử lại')}
              </Button>
            </div>
          ) : (
            <div className='space-y-3'>
              {/* Danh sách phiếu sửa + ghi chú */}
              {totalFeedbackCount === 0 ? (
                <p className='text-xs text-stone-500 dark:text-stone-400 italic m-0 py-2'>
                  {t('production.readTab.noComments', 'Chưa có nhận xét cho trang này.')}
                </p>
              ) : (
                <div className='space-y-2 max-h-[380px] overflow-y-auto pr-1'>
                  {/* Phiếu sửa Change Requests */}
                  {pageChangeRequests.map((cr) => {
                    const panelCode = cr.panelId
                      ? `K${panels.find((p) => p.id === cr.panelId)?.panelNumber || 1}`
                      : t('production.readTab.pageCommentHeader', 'Trang');
                    const layerLabel =
                      cr.layer === 'Lettering'
                        ? t('production.readTab.letteringLayer', 'Chữ')
                        : t('production.readTab.artworkLayer', 'Tranh');

                    let chipText = t('production.readTab.commentLabel', 'Ghi chú');
                    let chipClass =
                      'bg-stone-100 text-stone-600 border-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:border-stone-700';

                    if (cr.objectionReason) {
                      chipText =
                        typeof cr.reworkRound === 'number' && cr.reworkRound > 0
                          ? t(
                              'production.readTab.disputeRound',
                              { round: cr.reworkRound },
                              `Phản đối · vòng ${cr.reworkRound}`,
                            )
                          : t('production.readTab.disputeSimple', 'Phản đối');
                      chipClass =
                        'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60';
                    } else if (cr.status === 'Open' || cr.status === 0) {
                      chipText = t('production.readTab.reworkDoing', 'Đang sửa');
                      chipClass =
                        'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60';
                    } else if (cr.status === 'Resolved' || cr.status === 1) {
                      chipText = t('production.readTab.reworkResolved', 'Đã nộp lại');
                      chipClass =
                        'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60';
                    } else if (cr.status === 'Verified' || cr.status === 2) {
                      chipText = t('production.readTab.reworkVerified', 'Đã duyệt');
                      chipClass =
                        'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60';
                    }

                    return (
                      <div
                        key={cr.id}
                        className='p-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 shadow-2xs text-xs'
                      >
                        <div className='flex items-center justify-between gap-2 mb-1'>
                          <span className='font-bold text-stone-900 dark:text-stone-100'>
                            {panelCode} · {layerLabel}
                          </span>
                          <span
                            className={cn(
                              'font-medium text-[11px] rounded-full px-2 py-0.5 border whitespace-nowrap',
                              chipClass,
                            )}
                          >
                            {chipText}
                          </span>
                        </div>
                        <div className='text-[13px] text-stone-800 dark:text-stone-200 my-1 leading-relaxed'>
                          {cr.description}
                        </div>
                        <div className='text-xs text-stone-400'>
                          {t('production.readTab.editorRole', 'Editor')}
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
                        <span className='font-medium text-[11px] rounded-full px-2 py-0.5 border border-stone-200 dark:border-stone-700 bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 whitespace-nowrap'>
                          {t('production.readTab.commentLabel', 'Ghi chú')}
                        </span>
                      </div>
                      <div className='text-[13px] text-stone-800 dark:text-stone-200 my-1 leading-relaxed'>
                        {comment.message}
                      </div>
                      <div className='text-xs text-stone-400'>{comment.authorName}</div>
                    </div>
                  ))}
                </div>
              )}

              {/* Ô nhập ghi chú và các nút hành động */}
              <div className='pt-2 border-t border-stone-100 dark:border-stone-800 space-y-2'>
                <textarea
                  rows={2}
                  value={currentDraft}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (currentPageObj) {
                      setDraftsByPage((prev) => ({ ...prev, [currentPageObj.id]: val }));
                    }
                  }}
                  placeholder={t(
                    'production.readTab.notePlaceholder',
                    'Ghi chú cho Editor (tuỳ chọn)',
                  )}
                  className='w-full p-2 text-[13px] rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-orange-500 resize-none'
                />

                {sendError && (
                  <p className='text-xs text-rose-600 dark:text-rose-400 m-0'>{sendError}</p>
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
                  onClick={() => onOpenHistory?.(clampedPageNumber)}
                >
                  {t(
                    'production.readTab.pageHistoryBtn',
                    { page: clampedPageNumber },
                    `Lịch sử trang ${clampedPageNumber}`,
                  )}
                </Button>
              </div>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
};
