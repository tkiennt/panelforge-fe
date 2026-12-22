import {
  memberScriptKey,
  readMemberScript,
} from '@/shared/features/script-review/readMemberScript';
import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { taskGridQueryKey } from '@/shared/lib/chapterQueryKeys';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { BookOpen, MapPin, RefreshCw } from 'lucide-react';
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
import { type ScriptVersionRow } from '@/services/chapter.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { pageCommentService, type PageCommentDto } from '@/services/pageComment.service';
import { PageCommentList } from '@/shared/features/page-comments/PageCommentList';
import { PageCommentPins } from '@/shared/features/page-comments/PageCommentPins';
import { pipelineService, type PipelineStageDto } from '@/services/pipeline.service';
import type { ProducerChapterInfo } from '@/roles/producer/lib/chapterProduction';
import {
  computePageStatus,
  getLastDoneStageForPage,
  isPanelBorderRed,
  filterChangeRequestsForPage,
  findClosestPage,
  hasValidBoundingBox,
  getPanelRectCoords,
} from '@/roles/producer/lib/chapterRead';
import type { TaskStatus } from '@/shared/ui/dashboard/statusTokens';
import type { PanelDto, StageTaskDto, TaskGridStageDto } from '@/types';
import { ChapterReviewBar } from './ChapterReviewBar';
import { renderLetteredPage } from '@/shared/features/chapter-reader/letteredPage';
import { useScriptPanelAlignment } from './scriptPanelAlignment';
import { findPanelAtPoint } from '@/shared/features/series-reader/useChapterPagesLoader';
import { Spinner } from '@/shared/ui';

/** Khoảng cách tối thiểu giữa hai nhóm kịch bản khung liền nhau (px). */
const SCRIPT_GROUP_GAP = 8;

export interface ReadTabPageNotesContext {
  chapterId: string;
  seriesId: string;
  comments: PageCommentDto[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  pageTasks: StageTaskDto[];
  stages: TaskGridStageDto[];
}

export interface ReadTabProps {
  chapterInfo: Pick<ProducerChapterInfo, 'chapter' | 'phase'>;
  /**
   * 'editor': không có ô gửi ghi chú cho Editor, ghi chú trang hiện qua renderPageNotes, ←/→ đổi trang.
   * 'producer' và 'editor' ghim góp ý theo vị trí khi đọc liền cả chương (Q31); 'viewer' chỉ đọc.
   */
  role?: 'producer' | 'editor' | 'viewer';
  renderPageNotes?: (ctx: ReadTabPageNotesContext) => React.ReactNode;
  seriesId?: string;
  currentPage?: number;
  defaultViewMode?: 'page' | 'chapter';
  onSelectPage?: (page: number, options?: { replace?: boolean }) => void;
  onNavigateTab: (tab: string) => void;
  onOpenHistory?: (pageNumber?: number) => void;
  onShowToast?: (title: string, desc: string) => void;
}

interface PinDraft {
  pageId: string;
  pageNumber: number;
  pageWidthPx?: number;
  pageHeightPx?: number;
  pinX: number;
  pinY: number;
  message: string;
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
  defaultViewMode = 'page',
  role = 'producer',
  renderPageNotes,
  onSelectPage,
  onNavigateTab,
  onOpenHistory,
  onShowToast,
}) => {
  const isEditor = role === 'editor';
  // 'viewer' (vai sáng tác, CTR-05): chỉ đọc, không gửi ghi chú, không xác nhận duyệt.
  const canSendNote = role === 'producer';
  // Q31: Producer và Editor ghim góp ý theo vị trí trên ảnh trang khi đọc liền cả chương.
  const canPin = role === 'producer' || role === 'editor';
  const { t } = useTranslation('production');
  const queryClient = useQueryClient();
  const { chapter, phase } = chapterInfo;
  const effectiveSeriesId = chapter.seriesId || seriesId || '';

  // Đọc từng trang (kèm kịch bản, nhận xét) hoặc đọc liền cả chương trước khi xác nhận duyệt cấp chương
  const [viewMode, setViewMode] = useState<'page' | 'chapter'>(defaultViewMode);
  const chapterFigureRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const [pinMode, setPinMode] = useState(false);
  const [pinDraft, setPinDraft] = useState<PinDraft | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);

  // Quản lý bản nháp ghi chú và lỗi gửi theo từng trang
  const [draftsByPage, setDraftsByPage] = useState<Record<string, string>>({});
  const [sendErrorsByPage, setSendErrorsByPage] = useState<Record<string, string>>({});

  // Đổi chương thì xoá lỗi gửi và ghim nháp của chương cũ
  useEffect(() => {
    setSendErrorsByPage({});
    setPinDraft(null);
    setPinError(null);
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
    queryKey: taskGridQueryKey(chapter.id),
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
    queryKey: memberScriptKey(chapter),
    queryFn: () => readMemberScript(chapter),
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
    data: artBlob,
    isLoading: isLoadingArt,
    isError: isErrorArt,
    refetch: refetchArt,
  } = useQuery<Blob | null>({
    queryKey: ['chapters', chapter.id, 'pageArt', currentPageObj?.id, 'strict'],
    queryFn: async () => {
      if (!currentPageObj) return null;
      return chapterEditionService.fetchPageArtBlob(chapter.id, currentPageObj.id);
    },
    enabled: Boolean(chapter.id && currentPageObj?.id),
  });

  // Tranh ghép cùng thoại và SFX của Letterer; trang chưa có gì để ghép thì dùng ảnh ấn bản ở trên
  const { data: letteredUrl, isLoading: isLoadingLettered } = useQuery({
    queryKey: ['chapters', chapter.id, 'letteredPage', currentPageObj?.id],
    queryFn: () => renderLetteredPage(chapter.id, effectiveSeriesId, currentPageObj!.id),
    enabled: Boolean(chapter.id && effectiveSeriesId && currentPageObj?.id && viewMode === 'page'),
  });

  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!artBlob) {
      setObjectUrl(null);
      return;
    }
    const url = URL.createObjectURL(artBlob);
    setObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [artBlob]);
  const displayUrl = letteredUrl || objectUrl;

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
      .filter(
        (r) =>
          Number(r.page) === currentPageObj.pageNumber &&
          Boolean(r.text?.trim()) &&
          !['page', 'panel'].includes(r.type.toLowerCase()),
      )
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

  // Kịch bản gom theo khung; đỉnh mỗi khung (tỉ lệ chiều cao trang) để đặt nhóm ngang khung trên ảnh.
  const scriptGroups = useMemo(() => {
    const groups: { panel: number; rows: ScriptVersionRow[] }[] = [];
    for (const row of pageScriptRows) {
      const panel = Number(row.panel) || 0;
      const last = groups[groups.length - 1];
      if (last && last.panel === panel) last.rows.push(row);
      else groups.push({ panel, rows: [row] });
    }
    return groups;
  }, [pageScriptRows]);
  const panelTopRatio = useMemo(() => {
    const tops = new Map<number, number>();
    if (!hasValidDimensions || isErrorPanels) return tops;
    for (const panel of validPanels) {
      const box = parseBoundingBox(panel.boundingBox, pageW, pageH);
      const rect = getPanelRectCoords(box, panel.boundingBox, pageW, pageH);
      tops.set(panel.panelNumber, rect.y / pageH);
    }
    return tops;
  }, [validPanels, hasValidDimensions, isErrorPanels, pageW, pageH]);
  const scriptListRef = useRef<HTMLDivElement>(null);
  const pageArtRef = useRef<HTMLDivElement>(null);
  const scriptSpacers = useScriptPanelAlignment(
    scriptListRef,
    pageArtRef,
    `${currentPageObj?.id}|${displayUrl}|${isLoadingArt || isLoadingLettered}|${scriptGroups.length}|${panelTopRatio.size}`,
    SCRIPT_GROUP_GAP,
  );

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

  const commentsByPageId = useMemo(() => {
    const map: Record<string, PageCommentDto[]> = {};
    for (const c of pageComments) {
      if (!c.pageId) continue;
      (map[c.pageId] ??= []).push(c);
    }
    return map;
  }, [pageComments]);

  const totalFeedbackCount = pageChangeRequests.length + filteredPageComments.length;
  // Editor (chính) và Producer (dự phòng) xử lý góp ý qua renderPageNotes (Q27); 'viewer' không có.
  const showNotesSlot = (isEditor || role === 'producer') && Boolean(renderPageNotes);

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

  const addPinMutation = useMutation({
    mutationFn: async (draft: PinDraft) => {
      let targetPanels: PanelDto[] = [];
      try {
        const fetched = await queryClient.fetchQuery({
          queryKey: ['pages', draft.pageId, 'panels'],
          queryFn: () => panelService.getPanelsByPage(draft.pageId),
          staleTime: 30_000,
          retry: false,
        });
        targetPanels = Array.isArray(fetched) ? fetched : [];
      } catch {
        // Không để lỗi tải khung chặn việc ghim góp ý; rơi về ghim cấp trang.
        targetPanels = [];
      }
      const pageW = draft.pageWidthPx && draft.pageWidthPx > 0 ? draft.pageWidthPx : 1200;
      const pageH = draft.pageHeightPx && draft.pageHeightPx > 0 ? draft.pageHeightPx : 1800;
      const validTargetPanels = targetPanels.filter((p) => hasValidBoundingBox(p.boundingBox));
      const hitPanel = findPanelAtPoint(validTargetPanels, draft.pinX, draft.pinY, pageW, pageH);
      return pageCommentService.create(chapter.id, {
        pageId: draft.pageId,
        ...(hitPanel ? { panelId: hitPanel.id } : {}),
        pinX: draft.pinX,
        pinY: draft.pinY,
        message: draft.message.trim(),
      });
    },
    onSuccess: () => {
      setPinDraft(null);
      setPinError(null);
      void queryClient.invalidateQueries({
        queryKey: ['series', effectiveSeriesId, 'pageComments', chapter.id],
      });
      onShowToast?.(t('production.readTab.pin.sentToast'), '');
    },
    onError: (err: Error) => {
      setPinError(err.message || t('production.readTab.pin.sendError'));
    },
  });

  const handlePlacePin = (page: PageDto, pinX: number, pinY: number) => {
    setPinError(null);
    void queryClient.prefetchQuery({
      queryKey: ['pages', page.id, 'panels'],
      queryFn: () => panelService.getPanelsByPage(page.id),
      staleTime: 30_000,
    });
    setPinDraft((prev) => ({
      pageId: page.id,
      pageNumber: page.pageNumber,
      pageWidthPx: page.widthPx,
      pageHeightPx: page.heightPx,
      pinX,
      pinY,
      // Dời ghim trên cùng trang thì giữ nội dung đang gõ
      message: prev?.pageId === page.id ? prev.message : '',
    }));
  };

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
      if (viewMode === 'chapter') {
        chapterFigureRefs.current[pageNumber]?.scrollIntoView?.({
          behavior: 'smooth',
          block: 'start',
        });
      }
    },
    [onSelectPage, viewMode],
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

  const prevPageNumber = currentRealIndex > 0 ? sortedPages[currentRealIndex - 1].pageNumber : null;
  const nextPageNumber =
    currentRealIndex >= 0 && currentRealIndex < sortedPages.length - 1
      ? sortedPages[currentRealIndex + 1].pageNumber
      : null;

  // Editor: ←/→ đổi trang ở mọi nơi trong tab, trừ khi đang gõ hoặc có hộp thoại mở
  const arrowHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  arrowHandlerRef.current = (e: KeyboardEvent) => {
    if (e.isComposing || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target instanceof HTMLElement ? e.target : null;
    if (
      target &&
      (target.isContentEditable ||
        target.closest(
          'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="tab"]',
        ))
    ) {
      return;
    }
    if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
    if (e.key === 'ArrowLeft' && prevPageNumber !== null) {
      e.preventDefault();
      handleSelectPage(prevPageNumber);
    } else if (e.key === 'ArrowRight' && nextPageNumber !== null) {
      e.preventDefault();
      handleSelectPage(nextPageNumber);
    }
  };
  useEffect(() => {
    if (!isEditor) return;
    const handleKeyDown = (e: KeyboardEvent) => arrowHandlerRef.current(e);
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isEditor]);

  // Loading state cho danh sách trang
  if (isLoadingPages) {
    return (
      <div className='space-y-4'>
        <Skeleton className='h-12 w-full rounded-xl' />
        <div className='grid grid-cols-1 min-[901px]:grid-cols-2 min-[1101px]:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_260px] gap-3'>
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
      <div className='p-8 rounded-xl border border-studio-line-soft dark:border-stone-800 bg-studio-paper-pure dark:bg-stone-900 text-center'>
        <BookOpen className='w-10 h-10 mx-auto mb-3 text-studio-ink-faint dark:text-stone-600' />
        <h3 className='text-sm font-semibold text-studio-ink dark:text-stone-200 mb-1'>
          {t(
            'production.readTab.noPagesTitle',
            { number: chapter.chapterNumber },
            `Chương ${chapter.chapterNumber} chưa có trang vẽ.`,
          )}
        </h3>
        <p className='text-xs text-studio-ink-subtle dark:text-stone-400 max-w-md mx-auto'>
          {t('production.readTab.noPagesDesc', 'Chương chưa có bản vẽ để đọc.')}
        </p>
        {onNavigateTab && (
          <div className='mt-4'>
            <Button
              variant='secondary'
              size='sm'
              onClick={() => onNavigateTab(phase === 'preProduction' ? 'pre' : 'grid')}
            >
              {phase === 'preProduction'
                ? t('production.readTab.viewPreBtn', 'Xem tiền sản xuất')
                : t('production.readTab.viewBoardBtn', 'Xem bảng phân công')}
            </Button>
          </div>
        )}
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
                ? 'bg-studio-track dark:bg-stone-800'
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
                    ? 'border-orange-500 bg-studio-accent-soft/80 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 shadow-2xs'
                    : 'border-studio-line-soft dark:border-stone-800 bg-studio-paper-pure dark:bg-stone-900 text-studio-ink-muted dark:text-stone-300 hover:border-stone-400 dark:hover:border-stone-600',
                )}
              >
                <span>{pg.pageNumber}</span>
                <span className={cn('w-4 h-[3px] rounded-full mt-1', dotClass)} />
              </button>
            );
          })}
        </div>
      )}

      <div className='flex flex-wrap items-center gap-3'>
        <div
          role='group'
          aria-label={t('production.readTab.viewMode.aria')}
          className='flex rounded-lg border border-studio-line-soft dark:border-stone-800 p-0.5 bg-studio-paper-warm dark:bg-stone-800/50'
        >
          {(['page', 'chapter'] as const).map((mode) => (
            <button
              key={mode}
              type='button'
              aria-pressed={viewMode === mode}
              onClick={() => setViewMode(mode)}
              data-testid={`read-mode-${mode}`}
              className={cn(
                'px-3 py-1 text-xs font-semibold rounded-md cursor-pointer',
                viewMode === mode
                  ? 'bg-studio-paper-pure dark:bg-stone-900 text-studio-ink dark:text-stone-100 shadow-xs'
                  : 'text-studio-ink-subtle dark:text-stone-400 hover:text-studio-ink-muted',
              )}
            >
              {t(`production.readTab.viewMode.${mode}`)}
            </button>
          ))}
        </div>
        {canPin && viewMode === 'chapter' && (
          <>
            <Button
              size='sm'
              variant={pinMode ? 'primary' : 'secondary'}
              leadingIcon={<MapPin aria-hidden='true' />}
              aria-pressed={pinMode}
              data-testid='read-pin-mode'
              onClick={() => {
                setPinMode((prev) => !prev);
                setPinDraft(null);
                setPinError(null);
              }}
            >
              {pinMode
                ? t('production.readTab.pin.modeActive')
                : t('production.readTab.pin.modeBtn')}
            </Button>
            {pinMode && (
              <span className='text-xs text-studio-ink-subtle dark:text-stone-400'>
                {t('production.readTab.pin.hint')}
              </span>
            )}
          </>
        )}
      </div>

      <ChapterReviewBar
        chapterId={chapter.id}
        taskGrid={taskGrid}
        pageIds={sortedPages.map((p) => p.id)}
        canConfirm={isEditor || role === 'producer'}
      />

      {viewMode === 'chapter' ? (
        <div className='space-y-4' data-testid='read-whole-chapter'>
          {sortedPages.map((pg) => (
            <div
              key={pg.id}
              ref={(el) => {
                chapterFigureRefs.current[pg.pageNumber] = el;
              }}
              className='scroll-mt-36'
            >
              <LetteredPageFigure
                chapterId={chapter.id}
                seriesId={effectiveSeriesId}
                page={pg}
                comments={commentsByPageId[pg.id] ?? []}
                pinMode={canPin && pinMode}
                draft={pinDraft?.pageId === pg.id ? pinDraft : null}
                onPlacePin={(x, y) => handlePlacePin(pg, x, y)}
                onOpen={() => {
                  handleSelectPage(pg.pageNumber);
                  setViewMode('page');
                }}
              />
              {pinDraft?.pageId === pg.id && (
                <div
                  className='mx-auto mt-2 w-full max-w-3xl space-y-2 rounded-lg border border-orange-300 bg-studio-paper-pure p-2.5 dark:border-orange-800 dark:bg-stone-900'
                  data-testid='read-pin-draft'
                >
                  <textarea
                    rows={2}
                    autoFocus
                    aria-label={t('production.readTab.pin.draftLabel', { page: pg.pageNumber })}
                    placeholder={t('production.readTab.pin.placeholder')}
                    value={pinDraft.message}
                    onChange={(e) => {
                      const message = e.target.value;
                      setPinDraft((prev) => (prev ? { ...prev, message } : prev));
                    }}
                    className='w-full resize-none rounded-lg border border-studio-line-soft bg-studio-paper-pure p-2 text-xs text-studio-ink focus:outline-none focus:ring-1 focus:ring-orange-500 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100'
                  />
                  {pinError && (
                    <p role='alert' className='m-0 text-xs text-rose-600 dark:text-rose-400'>
                      {pinError}
                    </p>
                  )}
                  <div className='flex justify-end gap-2'>
                    <Button
                      size='sm'
                      variant='secondary'
                      disabled={addPinMutation.isPending}
                      onClick={() => {
                        setPinDraft(null);
                        setPinError(null);
                      }}
                    >
                      {t('production.readTab.pin.cancel')}
                    </Button>
                    <Button
                      size='sm'
                      variant='primary'
                      data-testid='read-pin-send'
                      disabled={!pinDraft.message.trim() || addPinMutation.isPending}
                      onClick={() => addPinMutation.mutate(pinDraft)}
                    >
                      {addPinMutation.isPending ? (
                        <Spinner size='sm' tone='current' />
                      ) : (
                        t('production.readTab.pin.send')
                      )}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <>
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

            <span className='text-sm font-bold text-studio-ink dark:text-stone-100'>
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
          <div className='grid grid-cols-1 min-[901px]:grid-cols-2 min-[1101px]:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_260px] gap-3 items-start [&>*:nth-child(3)]:min-[901px]:col-span-2 [&>*:nth-child(3)]:min-[1101px]:col-span-1 min-w-0'>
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
                <p className='text-xs text-studio-ink-subtle dark:text-stone-400 italic p-3 m-0'>
                  {t('production.readTab.noScriptForPage', 'Chưa có kịch bản cho trang này.')}
                </p>
              ) : (
                <div ref={scriptListRef} className='flex flex-col px-1'>
                  {scriptGroups.map((group, groupIdx) => {
                    const topRatio = group.panel ? panelTopRatio.get(group.panel) : undefined;
                    return (
                      <div
                        key={`${group.panel}-${groupIdx}`}
                        data-panel-top={topRatio}
                        style={{
                          marginTop:
                            scriptSpacers?.[groupIdx] ?? (groupIdx > 0 ? SCRIPT_GROUP_GAP : 0),
                        }}
                      >
                        {group.panel > 0 && (
                          <div
                            className={cn(
                              'flex items-center gap-2 pb-1 text-xs font-semibold text-studio-ink-muted dark:text-stone-300',
                              groupIdx > 0 &&
                                'border-t border-studio-line-soft pt-2.5 dark:border-stone-800',
                            )}
                          >
                            <span className='inline-flex size-5 items-center justify-center rounded-full bg-stone-900 text-xs font-bold text-white dark:bg-stone-100 dark:text-stone-900'>
                              {group.panel}
                            </span>
                            {t('production.readTab.panelHeading', { number: group.panel })}
                          </div>
                        )}
                        {group.rows.map((row, idx) => {
                          const isDesc =
                            !row.label ||
                            row.label === 'Mô tả' ||
                            row.type.toLowerCase() === 'action' ||
                            row.type.toLowerCase() === 'description';
                          return (
                            <div key={row.key || idx} className='py-1 pl-7 text-xs'>
                              <div className='min-w-0 text-studio-ink dark:text-stone-200'>
                                {isDesc ? (
                                  <i className='text-xs text-studio-ink-subtle dark:text-stone-400 italic'>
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
                ) : (
                  `${t('production.readTab.pageShort', { page: activePageNumber })} · ${
                    lastDoneStage ? lastDoneStage.name : t('production.readTab.notDrawn', 'chưa vẽ')
                  }`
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

              {isLoadingArt || isLoadingLettered ? (
                <div className='flex items-center justify-center aspect-[300/420] w-full bg-studio-paper-warm dark:bg-stone-900 rounded-lg'>
                  <Spinner size='lg' tone='current' className='text-studio-ink-faint' />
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
              ) : !displayUrl ? (
                <div className='flex flex-col items-center justify-center bg-studio-paper-warm dark:bg-stone-900/60 border border-studio-line-soft dark:border-stone-800 rounded-lg aspect-[300/420] w-full text-center p-4'>
                  <BookOpen className='w-8 h-8 text-studio-ink-faint dark:text-stone-600 mb-2' />
                  <span className='text-xs text-studio-ink-subtle dark:text-stone-400 font-medium'>
                    {t('production.readTab.noArtDrawn', 'Chưa có ảnh vẽ')}
                  </span>
                </div>
              ) : (
                <div
                  ref={pageArtRef}
                  style={hasValidDimensions ? { aspectRatio: `${pageW} / ${pageH}` } : undefined}
                  className={cn(
                    'relative w-full rounded-lg overflow-hidden border border-studio-line-soft dark:border-stone-800 flex items-center justify-center bg-studio-hover dark:bg-stone-900',
                    !hasValidDimensions && 'aspect-[300/420]',
                  )}
                >
                  <img
                    src={displayUrl}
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
                  <PageCommentPins comments={filteredPageComments} />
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
                        // Bán kính theo bề ngang trang để số khung đọc được ở mọi độ phân giải ảnh.
                        const badge = Math.max(10, pageW * 0.045);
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
                              cx={rect.x + badge * 1.4}
                              cy={rect.y + badge * 1.4}
                              r={badge}
                              className={
                                isBad ? 'fill-rose-500' : 'fill-stone-900 dark:fill-stone-100'
                              }
                            />
                            <text
                              x={rect.x + badge * 1.4}
                              y={rect.y + badge * 1.4}
                              dominantBaseline='central'
                              textAnchor='middle'
                              fontSize={badge * 1.25}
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
              note={String(showNotesSlot ? pageChangeRequests.length : totalFeedbackCount)}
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
              {isErrorComments && !showNotesSlot && (
                <Alert tone='danger' className='mb-2'>
                  <div className='flex items-center justify-between'>
                    <span>
                      {t('production.readTab.commentsLoadError', 'Không thể tải ghi chú')}
                    </span>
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

              {isLoadingCr || (isLoadingComments && !showNotesSlot) || isLoadingPanels ? (
                <div className='space-y-2 p-2'>
                  <Skeleton className='h-16 w-full rounded-lg' />
                  <Skeleton className='h-16 w-full rounded-lg' />
                </div>
              ) : (
                <div className='space-y-3'>
                  <PageCommentList
                    changeRequests={pageChangeRequests}
                    comments={showNotesSlot ? [] : filteredPageComments}
                    panels={panels}
                    showEmpty={!isErrorCr && !isErrorPanels && (showNotesSlot || !isErrorComments)}
                  />
                </div>
              )}

              {showNotesSlot &&
                currentPageObj &&
                renderPageNotes?.({
                  chapterId: chapter.id,
                  seriesId: effectiveSeriesId,
                  comments: filteredPageComments,
                  isLoading: isLoadingComments,
                  isError: isErrorComments,
                  onRetry: () => void refetchComments(),
                  pageTasks:
                    taskGrid?.tasks.filter((task) => task.pageId === currentPageObj.id) ?? [],
                  stages: taskGrid?.stages ?? [],
                })}

              {/* Ô nhập ghi chú và các nút hành động: luôn dùng được dù API tải có lỗi */}
              <div className='pt-2 mt-3 border-t border-studio-line-soft dark:border-stone-800 space-y-2'>
                {canSendNote && (
                  <>
                    <textarea
                      rows={2}
                      aria-label={t(
                        'production.readTab.notePlaceholder',
                        'Ghi chú cho Editor (tuỳ chọn)',
                      )}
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
                      className='w-full p-2 text-xs rounded-lg border border-studio-line-soft dark:border-stone-700 bg-studio-paper-pure dark:bg-stone-800 text-studio-ink dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-orange-500 resize-none'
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
                          <Spinner size='sm' tone='current' className='mr-1.5' />
                          <span>{t('production.readTab.sendingNote', 'Đang gửi…')}</span>
                        </>
                      ) : (
                        t('production.readTab.sendNoteBtn', 'Gửi ghi chú')
                      )}
                    </Button>
                  </>
                )}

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
        </>
      )}
    </div>
  );
};

interface LetteredPageFigureProps {
  chapterId: string;
  seriesId: string;
  page: PageDto;
  comments: PageCommentDto[];
  pinMode: boolean;
  draft: { pinX: number; pinY: number } | null;
  onPlacePin: (pinX: number, pinY: number) => void;
  onOpen: () => void;
}

/** Một trang trong chế độ đọc cả chương: tranh đã ghép thoại và SFX, bấm để mở trang đó ở chế độ từng trang. */
const LetteredPageFigure: React.FC<LetteredPageFigureProps> = ({
  chapterId,
  seriesId,
  page,
  comments,
  pinMode,
  draft,
  onPlacePin,
  onOpen,
}) => {
  const { t } = useTranslation('production');
  const { data: src, isLoading } = useQuery({
    queryKey: ['chapters', chapterId, 'letteredPage', page.id],
    queryFn: () => renderLetteredPage(chapterId, seriesId, page.id),
    enabled: Boolean(chapterId && seriesId),
  });
  const label = t('production.readTab.chapterReview.pageLabel', { page: page.pageNumber });
  return (
    <figure className='mx-auto w-full max-w-3xl'>
      <figcaption className='mb-1 text-xs font-semibold text-studio-ink-subtle dark:text-stone-400'>
        {label}
      </figcaption>
      <div className='pf-paper-light relative w-full rounded-lg border border-studio-line-soft bg-studio-paper-pure overflow-hidden'>
        {isLoading ? (
          <div className='flex aspect-[2/3] items-center justify-center'>
            <Spinner size='md' tone='current' className='text-studio-ink-faint' />
          </div>
        ) : src ? (
          <img src={src} alt={label} className='block w-full' loading='lazy' />
        ) : (
          <div className='flex aspect-[2/3] items-center justify-center text-sm text-studio-ink-subtle dark:text-stone-400'>
            {t('production.readTab.chapterReview.emptyPage', { page: page.pageNumber })}
          </div>
        )}
        {/* Ở chế độ ghim, bấm lên trang để đặt ghim theo toạ độ tỉ lệ; ngoài chế độ ghim, bấm để mở trang. */}
        <button
          type='button'
          aria-label={
            pinMode
              ? t('production.readTab.pin.placeAria', { page: page.pageNumber })
              : t('production.readTab.pin.openPageAria', { page: page.pageNumber })
          }
          data-testid={`read-page-figure-${page.pageNumber}`}
          onClick={(e) => {
            if (!pinMode) {
              onOpen();
              return;
            }
            const rect = e.currentTarget.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) return;
            const nx = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            const ny = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
            onPlacePin(Number(nx.toFixed(4)), Number(ny.toFixed(4)));
          }}
          className={cn(
            'absolute inset-0 focus-visible:outline-2 focus-visible:outline-orange-500',
            pinMode ? 'cursor-crosshair' : 'cursor-pointer',
          )}
        />
        {src && <PageCommentPins comments={comments} draft={draft} />}
      </div>
    </figure>
  );
};
