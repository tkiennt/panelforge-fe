import React, { useMemo, useState, useEffect } from 'react';
import type { ChapterDto } from '@/services/chapter.service';
import type { TaskGridDto, StageTaskDto } from '@/types';
import type { ChangeRequestDto } from '@/types/pipeline';
import type { ScriptWorkingCopyDto } from '@/services/chapter.service';
import { useChapterPagesLoader } from '@/shared/features/series-reader/useChapterPagesLoader';
import { PageHistoryPanel } from '@/shared/features/provenance/PageHistoryPanel';
import { Drawer } from '@/shared/ui/Drawer';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { taskStatusTokens } from '@/shared/ui/dashboard/statusTokens';
import { resolvePageReviewStatus, type PageReviewStatusResult } from './pageReviewStatus';
import { resolveChapterPhase } from './chapterPhaseUtils';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';

export interface ChapterReviewTabProps {
  chapter: ChapterDto;
  taskGrid: TaskGridDto | null;
  isTaskGridLoading: boolean;
  isTaskGridError: boolean;
  taskGridError?: unknown;
  onRetryTaskGrid: () => void;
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
  isTaskGridLoading,
  isTaskGridError,
  taskGridError,
  onRetryTaskGrid,
  gate1StageId,
  changeRequests,
  isCrLoading,
  isCrError,
  crError,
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

  // Nạp artwork thật của chương và các trang
  const { chapterDataMap, loadChapter } = useChapterPagesLoader();

  useEffect(() => {
    if (chapter.id) {
      void loadChapter(chapter.id);
    }
  }, [chapter.id, loadChapter]);

  const loadedPages = useMemo(() => {
    return chapterDataMap[chapter.id]?.pages ?? [];
  }, [chapterDataMap, chapter.id]);

  // Danh sách trang thật
  const realPages = useMemo(() => {
    if (taskGrid?.pages && taskGrid.pages.length > 0) {
      return [...taskGrid.pages].sort((a, b) => a.pageNumber - b.pageNumber);
    }
    return [];
  }, [taskGrid?.pages]);

  const totalPages = realPages.length;
  const currentPage = totalPages > 0 ? Math.min(Math.max(1, activePage), totalPages) : 1;
  const currentPageObj = realPages[currentPage - 1] || null;

  // Ảnh trang thật
  const currentArtworkPage = useMemo(() => {
    if (!currentPageObj) return null;
    return (
      loadedPages.find(
        (p) => p.page.id === currentPageObj.id || p.page.pageNumber === currentPage,
      ) || null
    );
  }, [loadedPages, currentPageObj, currentPage]);

  const currentImageUrl = currentArtworkPage?.imageUrl || null;

  // Lập bản đồ taskGrid.tasks theo pageId
  const tasksByPageId = useMemo(() => {
    const map = new Map<string, StageTaskDto[]>();
    if (!taskGrid?.tasks) return map;
    for (const t of taskGrid.tasks) {
      if (!t.pageId) continue;
      const list = map.get(t.pageId) || [];
      list.push(t);
      map.set(t.pageId, list);
    }
    return map;
  }, [taskGrid]);

  // Ghép ChangeRequest theo trang (kể cả CR gắn theo panelId)
  const changeRequestsByPageId = useMemo(() => {
    const map = new Map<string, ChangeRequestDto[]>();
    for (const p of realPages) {
      map.set(p.id, []);
    }
    if (!changeRequests || changeRequests.length === 0) return map;

    // Tìm quan hệ panelId -> pageId nếu taskGrid có
    const panelToPageMap = new Map<string, string>();
    if (taskGrid?.tasks) {
      for (const t of taskGrid.tasks) {
        if (t.pageId) {
          const rawPanelId = (t as { panelId?: string }).panelId;
          if (rawPanelId) {
            panelToPageMap.set(rawPanelId, t.pageId);
          }
          if (t.flaggedPanelIds) {
            for (const pid of t.flaggedPanelIds) {
              panelToPageMap.set(pid, t.pageId);
            }
          }
        }
      }
    }

    for (const cr of changeRequests) {
      let targetPageId: string | undefined;
      // 1. Khớp qua stageTaskId trên taskGrid
      if (cr.stageTaskId && taskGrid?.tasks) {
        const matchedTask = taskGrid.tasks.find((t) => t.id === cr.stageTaskId);
        if (matchedTask?.pageId) targetPageId = matchedTask.pageId;
      }
      // 2. Khớp qua panelId
      if (!targetPageId && cr.panelId && panelToPageMap.has(cr.panelId)) {
        targetPageId = panelToPageMap.get(cr.panelId);
      }
      // 3. Khớp qua assignmentId nếu là stageTaskId
      if (!targetPageId && cr.assignmentId && taskGrid?.tasks) {
        const matchedTask = taskGrid.tasks.find((t) => t.id === cr.assignmentId);
        if (matchedTask?.pageId) targetPageId = matchedTask.pageId;
      }

      if (targetPageId && map.has(targetPageId)) {
        map.get(targetPageId)!.push(cr);
      }
    }
    return map;
  }, [realPages, changeRequests, taskGrid?.tasks]);

  // Danh sách trạng thái cho từng trang trong dải số trang
  const pagesStatusList: PageReviewStatusResult[] = useMemo(() => {
    return realPages.map((p) => {
      const pTasks = tasksByPageId.get(p.id) || [];
      const pCrs = changeRequestsByPageId.get(p.id) || [];
      const openCrs = pCrs.filter((cr) => cr.status === 'Open' || cr.status === 'Resolved');

      // V3 grid rework tasks (không đếm trùng nếu đã có CR cho task đó)
      const v3ReworkTasks = pTasks.filter(
        (t) =>
          t.status === 'ReworkRequired' &&
          !pCrs.some((cr) => cr.stageTaskId === t.id || cr.assignmentId === t.id),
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

  const currentPageStatus = pagesStatusList[currentPage - 1] || {
    status: 'todo',
    isGate1Review: false,
    openCrCount: 0,
    pageNumber: currentPage,
  };

  // Trang chờ duyệt tiếp theo
  const nextReviewPage = useMemo(() => {
    return realPages.find((p) => {
      if (p.pageNumber === currentPage) return false;
      const st = pagesStatusList[p.pageNumber - 1];
      return st?.status === 'review';
    })?.pageNumber;
  }, [realPages, currentPage, pagesStatusList]);

  // Lấy kịch bản của trang hiện tại
  const currentPageScriptRows = useMemo(() => {
    if (!scriptWorkingCopy?.rows) return [];
    return scriptWorkingCopy.rows.filter((r) => r.page === currentPage);
  }, [scriptWorkingCopy?.rows, currentPage]);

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
        !currentPageCrs.some((cr) => cr.stageTaskId === t.id || cr.assignmentId === t.id),
    );
  }, [currentPageTasks, currentPageCrs]);

  const totalPageOpenCount = currentPageStatus.openCrCount;

  const currentPhase = resolveChapterPhase(chapter.status);
  const isPublished = currentPhase === 'published';

  const getStatusToken = (status: PageReviewStatusResult['status'], isGate1: boolean) => {
    if (status === 'done') return taskStatusTokens.done;
    if (status === 'rework') return taskStatusTokens.fix;
    if (status === 'review') {
      if (isGate1) {
        return {
          ...taskStatusTokens.review,
          defaultLabel: 'Chờ duyệt bố cục',
          dot: 'bg-orange-500 dark:bg-orange-400',
          chip: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/60',
        };
      }
      return taskStatusTokens.review;
    }
    if (status === 'inProgress') return taskStatusTokens.doing;
    return taskStatusTokens.todo;
  };

  if (isTaskGridLoading) {
    return (
      <div className='p-6 space-y-4' data-testid='review-tab-loading'>
        <Skeleton className='h-10 w-full rounded-lg' />
        <Skeleton className='h-96 w-full rounded-xl' />
      </div>
    );
  }

  if (isTaskGridError) {
    return (
      <div className='p-6' data-testid='review-tab-error'>
        <Alert
          tone='danger'
          title='Không thể tải dữ liệu duyệt trang'
          action={
            <button
              type='button'
              onClick={onRetryTaskGrid}
              className='text-xs font-bold underline hover:no-underline'
            >
              Thử lại
            </button>
          }
        >
          {(taskGridError as Error)?.message || 'Đã có lỗi xảy ra.'}
        </Alert>
      </div>
    );
  }

  if (totalPages === 0) {
    return (
      <div className='p-6'>
        <EmptyState
          title='Chương chưa có trang nào'
          description='Chương này chưa được tạo trang hoặc chưa nạp danh sách trang từ hệ thống.'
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
        aria-label='Dải số trang'
      >
        {pagesStatusList.map((stInfo) => {
          const pNum = stInfo.pageNumber;
          const isSelected = pNum === currentPage;
          const token = getStatusToken(stInfo.status, stInfo.isGate1Review);
          const crText = stInfo.openCrCount > 0 ? ` · ${stInfo.openCrCount} yêu cầu sửa` : '';
          const tooltipText = `Trang ${pNum} · ${token.defaultLabel}${crText}`;

          return (
            <button
              key={pNum}
              type='button'
              onClick={() => onPageChange(pNum)}
              aria-label={`Trang ${pNum} ${token.defaultLabel}`}
              title={tooltipText}
              className={cn(
                'flex flex-col items-center justify-between size-9 rounded-lg border text-xs font-bold shrink-0 transition-all cursor-pointer p-1',
                isSelected
                  ? 'border-orange-500 bg-white ring-2 ring-orange-200/60 text-stone-900 shadow-xs'
                  : 'border-stone-200 bg-stone-50/60 hover:bg-white text-stone-600',
              )}
            >
              <span>{pNum}</span>
              <span className={cn('h-1 w-full rounded-full', token.dot)} aria-hidden='true' />
            </button>
          );
        })}
      </div>

      {/* Hàng điều hướng */}
      <div className='flex flex-wrap items-center justify-between gap-2.5 pt-1'>
        <div className='flex items-center gap-2'>
          <button
            type='button'
            disabled={currentPage <= 1}
            onClick={() => onPageChange(currentPage - 1)}
            className='px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-stone-300 hover:bg-stone-50 text-stone-700 disabled:opacity-40 disabled:cursor-not-allowed'
          >
            ‹ Trang trước
          </button>
          <span className='text-xs font-bold text-stone-900'>Trang {currentPage}</span>
          <span
            className={cn('px-2 py-0.5 rounded-full text-xs font-medium border', currentToken.chip)}
          >
            {currentToken.defaultLabel}
          </span>
          <button
            type='button'
            disabled={currentPage >= totalPages}
            onClick={() => onPageChange(currentPage + 1)}
            className='px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-stone-300 hover:bg-stone-50 text-stone-700 disabled:opacity-40 disabled:cursor-not-allowed'
          >
            Trang sau ›
          </button>
        </div>

        {nextReviewPage && (
          <button
            type='button'
            onClick={() => onPageChange(nextReviewPage)}
            className='px-3 py-1.5 text-xs font-semibold rounded-lg bg-orange-50 text-orange-700 border border-orange-200 hover:bg-orange-100 transition-colors'
          >
            Trang chờ duyệt tiếp: Tr.{nextReviewPage} ›
          </button>
        )}
      </div>

      {/* Lưới 2 cột E10: Trái (Ảnh trang thật + Kịch bản thật) | Phải (Yêu cầu sửa thật + V3) */}
      <div className='grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-4 items-start'>
        {/* Cột trái: Ảnh trang thật + Kịch bản thật */}
        <div className='bg-[#FAF9F5] border border-stone-200/90 rounded-xl p-4 space-y-4'>
          {/* Vùng hiển thị ảnh trang thật */}
          <div
            className='flex justify-center p-2 min-h-[300px] items-center'
            data-testid='page-artwork-container'
          >
            {currentImageUrl ? (
              <img
                src={currentImageUrl}
                alt={`Trang ${currentPage}`}
                className='w-full h-auto max-w-[440px] border border-stone-200 rounded-lg bg-white shadow-xs'
              />
            ) : (
              <div className='w-full max-w-[440px] py-12 px-4 border border-dashed border-stone-300 rounded-lg bg-white text-center flex flex-col items-center justify-center'>
                <EmptyState
                  title='Chưa có ảnh cho trang này'
                  description='Trang chưa có bản vẽ hoàn thiện hoặc chưa được nộp từ họa sĩ.'
                />
              </div>
            )}
          </div>

          {/* Kịch bản trang thật */}
          <details
            className='mt-3 pt-3 border-t border-stone-200 text-xs'
            data-testid='page-script-details'
          >
            <summary className='font-semibold text-stone-700 cursor-pointer hover:text-stone-900'>
              Kịch bản trang {currentPage}
            </summary>

            <div className='mt-2 space-y-2 pl-2'>
              {isScriptLoading && (
                <div className='py-2 space-y-1.5'>
                  <Skeleton className='h-4 w-3/4' />
                  <Skeleton className='h-4 w-1/2' />
                </div>
              )}

              {isScriptError && (
                <div className='py-1 text-rose-600 text-xs flex items-center justify-between'>
                  <span>Không thể tải kịch bản.</span>
                  <button
                    type='button'
                    onClick={onRetryScript}
                    className='underline font-bold hover:no-underline'
                  >
                    Thử lại
                  </button>
                </div>
              )}

              {!isScriptLoading && !isScriptError && (
                <>
                  {currentPageScriptRows.length === 0 ? (
                    <p className='text-stone-400 italic py-1'>Chưa có kịch bản cho trang này.</p>
                  ) : (
                    <div className='space-y-1.5 text-stone-600'>
                      {currentPageScriptRows.map((r, i) => (
                        <div key={r.key || i} className='flex gap-2 items-baseline'>
                          <span className='text-stone-400 font-mono text-xs shrink-0'>
                            K{r.panel || 1}
                          </span>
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
              <span>Yêu cầu sửa</span>
              <small className='text-xs font-normal text-stone-500'>
                · {totalPageOpenCount} đang mở
              </small>
            </h3>
          </div>

          {currentPageStatus.isGate1Review && currentPhase === 'production' && (
            <div className='p-2.5 rounded-lg border-l-4 border-l-orange-500 bg-orange-50/50 border border-orange-200 text-xs'>
              <b className='text-orange-900'>Duyệt bố cục (phác thảo)</b>
              <p className='text-orange-800 text-xs mt-1'>
                Phác thảo quyết định bố cục khung. Đi nét, Tô màu, Chữ của trang này chỉ bắt đầu sau
                khi bạn duyệt.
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
              <p>Lỗi nạp yêu cầu sửa.</p>
              <button
                type='button'
                onClick={onRetryCr}
                className='mt-1 text-xs font-bold underline hover:no-underline'
              >
                Thử lại
              </button>
            </div>
          )}

          {!isCrLoading && !isCrError && (
            <div className='space-y-2 max-h-[40vh] overflow-y-auto' data-testid='cr-list'>
              {currentPageCrs.length === 0 && currentPageV3ReworkTasks.length === 0 ? (
                <div className='text-xs text-stone-500 py-1'>
                  Không có yêu cầu sửa cho trang này.
                </div>
              ) : (
                <>
                  {currentPageCrs.map((cr) => (
                    <div
                      key={cr.id}
                      className='p-2.5 rounded-lg border border-stone-200 bg-stone-50/60 text-xs space-y-1'
                    >
                      <div className='flex items-center justify-between gap-1'>
                        <span className='font-semibold text-stone-800 truncate'>
                          {cr.panelId ? `Khung · ${cr.panelId}` : 'Cả trang'}
                        </span>
                        <span
                          className={cn(
                            'px-1.5 py-0.5 rounded text-[10px] font-bold uppercase',
                            cr.status === 'Open' && 'bg-rose-100 text-rose-700',
                            cr.status === 'Resolved' && 'bg-amber-100 text-amber-700',
                            (cr.status === 'Verified' || (cr.status as unknown) === 'Closed') &&
                              'bg-stone-100 text-stone-600',
                          )}
                        >
                          {cr.status}
                        </span>
                      </div>
                      <p className='text-stone-600 line-clamp-2'>{cr.description}</p>
                      {cr.resolutionNote && (
                        <p className='text-emerald-700 text-[11px] italic bg-emerald-50 p-1 rounded'>
                          Đã xử lý: {cr.resolutionNote}
                        </p>
                      )}
                    </div>
                  ))}

                  {currentPageV3ReworkTasks.map((task) => (
                    <div
                      key={task.id}
                      className='p-2.5 rounded-lg border border-rose-200 bg-rose-50/40 text-xs space-y-1'
                    >
                      <div className='flex items-center justify-between'>
                        <span className='font-semibold text-rose-900'>Cần làm lại (Lưới V3)</span>
                        <span className='px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-rose-100 text-rose-700'>
                          Cần sửa
                        </span>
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
              <p>Chương đã qua duyệt — chờ Producer chốt.</p>
            ) : isPublished ? (
              <p>Chương đã phát hành — chỉ xem.</p>
            ) : (
              <p>Chế độ xem lại — chỉ xem.</p>
            )}
          </div>

          {/* Nút Lịch sử trang N */}
          <button
            type='button'
            onClick={() => setIsPageHistoryOpen(true)}
            className='w-full px-3 py-2 text-xs font-semibold rounded-lg border border-stone-300 hover:bg-stone-50 text-stone-700 transition-colors'
          >
            Lịch sử trang {currentPage}
          </button>
        </div>
      </div>

      {/* Drawer Lịch sử trang N */}
      {currentPageObj && (
        <Drawer
          isOpen={isPageHistoryOpen}
          onClose={() => setIsPageHistoryOpen(false)}
          title={`Lịch sử trang ${currentPage}`}
          closeLabel='Đóng'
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
