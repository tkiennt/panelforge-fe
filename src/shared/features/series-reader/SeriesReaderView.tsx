import { useThemeColors } from '@/shared/lib/themeColors';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { buildSeriesOverviewUrl } from '@/app/routePaths';
import { ChevronLeft, ChevronRight, ImageOff, MapPin, MessageSquare, Unlock } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { fetchAllChapters } from '@/shared/lib/fetchAllChapters';
import { seriesService, type SeriesDetailDto } from '@/services/series.service';
import { workspaceService } from '@/services/workspace.service';
import {
  pageCommentService,
  type PageCommentDto,
  type PageCommentStatus,
} from '@/services/pageComment.service';
import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  CountChip,
  Drawer,
  EmptyState,
  Pagination,
  StatusBadge,
  Tabs,
  Spinner,
  useClientPagination,
} from '@/shared/ui';
import { parseBoundingBox } from '@/shared/utils/panelBoundingBox';
import { workStageLabel } from '@/shared/lib/workDisplay';
import {
  findPanelAtPoint,
  getReadablePageStages,
  useChapterPagesLoader,
  type LoadedReaderPage,
} from './useChapterPagesLoader';
import {
  CommentPanelContent,
  type CommentScopeFilter,
  type DraftPinTarget,
} from './CommentPanelContent';
import { toReadingDirection } from '@/shared/features/chapter-reader/readingDirection';
import { ReaderTopBar, type ReaderPageLayout } from './ReaderTopBar';
import { chapterCredits, countApprovedPages } from './readerProgress';
import { ReworkFromCommentModal } from './ReworkFromCommentModal';

const CHAPTER_PAGE_SIZE = 20;

export interface SeriesReaderViewProps {
  workspaceRole?: string;
  /** Q6 (plan 17): Artist, Letterer chỉ đọc chương đã duyệt (ChapterApproved, đã phát hành). */
  approvedOnly?: boolean;
  onShowToast: (title: string, desc: string) => void;
}

/** Khớp breakpoint `xl` của Tailwind: từ đây cột góp ý bên phải luôn hiện. */
const WIDE_QUERY = '(min-width: 1280px)';
const LATEST_STAGE_TAB_ID = '__latest__';

const PIN_COLOR_CLASS: Record<PageCommentStatus, string> = {
  Open: 'bg-studio-action text-studio-accent-ink border-studio-paper-pure',
  Resolved: 'bg-studio-ink-faint text-studio-paper-pure border-studio-paper-pure',
  ConvertedToRework: 'bg-studio-danger text-studio-paper-pure border-studio-paper-pure',
};

const APPROVED_CHAPTER_STATUSES = new Set(['ChapterApproved', 'HandedOffAndPublished']);

export const SeriesReaderView: React.FC<SeriesReaderViewProps> = ({
  workspaceRole,
  approvedOnly = false,
  onShowToast,
}) => {
  const colors = useThemeColors();
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t, lang } = useTranslation('review');

  // Admin không có quyền Studio (AUD-BE-01 trả 403), không được coi như Producer.
  const isProducer = ['producer', 'owner'].includes((workspaceRole ?? '').toLowerCase());
  // Khớp PageCommentsController: Producer/Editor/Writer xem và tạo góp ý;
  // đóng / mở lại / chuyển rework chỉ Producer/Editor. Vai trò khác gọi sẽ nhận 403.
  const canViewComments = ['producer', 'owner', 'editor', 'writer'].includes(
    (workspaceRole ?? '').toLowerCase(),
  );
  const canModerateComments = ['producer', 'owner', 'editor'].includes(
    (workspaceRole ?? '').toLowerCase(),
  );

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [series, setSeries] = useState<SeriesDetailDto | null>(null);
  const [chapters, setChapters] = useState<ChapterDto[]>([]);
  const [comments, setComments] = useState<PageCommentDto[]>([]);
  const [memberNamesById, setMemberNamesById] = useState<Record<string, string>>({});

  // Layout & filters
  const [tocCollapsed, setTocCollapsed] = useState(true);
  const [pageLayout, setPageLayout] = useState<ReaderPageLayout>('scroll');
  const [chapterStatusFilter, setChapterStatusFilter] = useState<string>('ALL');
  const [showEmptyChapters, setShowEmptyChapters] = useState(false);
  const [pinMode, setPinMode] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  // >= xl đã có cột góp ý bên phải; Drawer (dialog modal, class xl:hidden) chỉ dùng cho màn hẹp.
  // Mở Drawer ở màn rộng sẽ chỉ còn lớp nền xám vì panel của nó bị ẩn.
  const [isWide, setIsWide] = useState(
    () => typeof window !== 'undefined' && !!window.matchMedia?.(WIDE_QUERY).matches,
  );
  useEffect(() => {
    const mq = typeof window !== 'undefined' ? window.matchMedia?.(WIDE_QUERY) : undefined;
    if (!mq) return;
    const onChange = () => setIsWide(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const openCommentPanel = () => {
    if (canViewComments && !isWide) setDrawerOpen(true);
  };
  const [commentStatusFilter, setCommentStatusFilter] = useState<PageCommentStatus>('Open');
  const [commentScopeFilter, setCommentScopeFilter] = useState<CommentScopeFilter>('series');

  // Active viewport / selection
  const initialChapterParam = searchParams.get('chapterId');
  const initialPageParam = searchParams.get('pageId');
  const rawStageParam = searchParams.get('stage');
  const selectedStageId = rawStageParam && rawStageParam.trim() ? rawStageParam.trim() : null;
  const [activeChapterId, setActiveChapterId] = useState<string | null>(initialChapterParam);
  const [activePageId, setActivePageId] = useState<string | null>(initialPageParam);
  const [selectedCommentId, setSelectedCommentId] = useState<string | null>(null);
  const [flashingCommentId, setFlashingCommentId] = useState<string | null>(null);

  // Comment composer
  const [draftTarget, setDraftTarget] = useState<DraftPinTarget | null>(null);
  const [draftMessage, setDraftMessage] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);
  const [actionCommentId, setActionCommentId] = useState<string | null>(null);

  // Rework modal
  const [reworkComment, setReworkComment] = useState<PageCommentDto | null>(null);
  const [reworkSubmitting, setReworkSubmitting] = useState(false);
  const [reworkError, setReworkError] = useState<string | null>(null);

  // Reopen chapter ConfirmDialog
  const [reopenChapterTarget, setReopenChapterTarget] = useState<ChapterDto | null>(null);
  const [reopenChapterReason, setReopenChapterReason] = useState('');
  const [reopenChapterBusy, setReopenChapterBusy] = useState(false);

  // Selected panel (in-place highlight + comment target) & hover preview
  const [selectedPanel, setSelectedPanel] = useState<{
    pageId: string;
    panelId: string;
  } | null>(null);
  const [hoveredPanel, setHoveredPanel] = useState<{ pageId: string; panelId: string } | null>(
    null,
  );

  const { chapterDataMap, loadChapter, refreshTaskGrid } = useChapterPagesLoader(selectedStageId);

  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const pageRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const readerMainRef = useRef<HTMLElement | null>(null);
  // Trang cần cuộn tới sau khi chương khác được nạp (bấm góp ý ở chương khác).
  const pendingPageScrollRef = useRef<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const didInitialScrollRef = useRef(false);
  const onShowToastRef = useRef(onShowToast);
  onShowToastRef.current = onShowToast;
  const tRef = useRef(t);
  tRef.current = t;
  const initialChapterParamRef = useRef(initialChapterParam);
  const initialPageParamRef = useRef(initialPageParam);
  const lastRenderedSearchRef = useRef(searchParams.toString());
  const searchParamsRef = useRef(new URLSearchParams(searchParams));
  const currentSearchStr = searchParams.toString();
  if (currentSearchStr !== lastRenderedSearchRef.current) {
    lastRenderedSearchRef.current = currentSearchStr;
    searchParamsRef.current = new URLSearchParams(searchParams);
  }
  const setSearchParamsRef = useRef(setSearchParams);
  setSearchParamsRef.current = setSearchParams;

  // Initial load: series, chapters, comments, workspace members
  const loadInitialData = useCallback(async () => {
    if (!seriesId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [seriesRes, chaptersRes, commentsRes, membersRes] = await Promise.all([
        seriesService.getSeriesById(seriesId).catch(() => null),
        fetchAllChapters(seriesId),
        canViewComments
          ? pageCommentService.listBySeries(seriesId).catch(() => [] as PageCommentDto[])
          : Promise.resolve([] as PageCommentDto[]),
        workspaceId
          ? workspaceService.getMembers(workspaceId).catch(() => [])
          : Promise.resolve([]),
      ]);

      setSeries(seriesRes);
      const sortedChapters = chaptersRes
        .filter((c) => !approvedOnly || APPROVED_CHAPTER_STATUSES.has(c.status ?? ''))
        .sort((a, b) => a.chapterNumber - b.chapterNumber);
      setChapters(sortedChapters);
      setComments(commentsRes);

      const memberMap: Record<string, string> = {};
      for (const m of membersRes) {
        const key = m.userId || m.id;
        if (key) memberMap[key] = m.fullName || m.email || key;
      }
      setMemberNamesById(memberMap);

      const defaultChap =
        sortedChapters.find((c) => c.id === initialChapterParamRef.current) ??
        sortedChapters.find((c) => c.pagesCount > 0) ??
        sortedChapters[0] ??
        null;

      if (defaultChap) {
        setActiveChapterId((prev) => prev || defaultChap.id);
        setDraftTarget(
          (prev) =>
            prev ?? {
              chapterId: defaultChap.id,
              chapterNumber: defaultChap.chapterNumber,
              pageId: initialPageParamRef.current || null,
              pageNumber: null,
              assetReferenceId: null,
              pinX: null,
              pinY: null,
            },
        );
        void loadChapter(defaultChap.id);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : tRef.current('seriesReader.loadError');
      setLoadError(msg);
      onShowToastRef.current(tRef.current('seriesReader.loadErrorTitle'), msg);
    } finally {
      setLoading(false);
    }
  }, [seriesId, workspaceId, loadChapter, canViewComments, approvedOnly]);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  const clearSelectedPanel = useCallback(() => {
    setSelectedPanel(null);
    setDraftTarget((prev) =>
      prev?.panelId != null ? { ...prev, panelId: null, panelNumber: null } : prev,
    );
  }, []);

  // Keyboard shortcut: C toggles pin mode when not typing; Esc exits pin mode or clears selected panel
  const hasOpenModal = Boolean(reworkComment || reopenChapterTarget);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (hasOpenModal) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') {
        if (pinMode) {
          setPinMode(false);
        } else if (selectedPanel) {
          clearSelectedPanel();
        }
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (canViewComments && (e.key === 'c' || e.key === 'C')) {
        e.preventDefault();
        setPinMode((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pinMode, selectedPanel, hasOpenModal, clearSelectedPanel, canViewComments]);

  const chaptersById = useMemo(
    () => Object.fromEntries(chapters.map((c) => [c.id, c])),
    [chapters],
  );

  const openCountByChapter = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of comments) {
      if (c.status === 'Open') {
        map[c.chapterId] = (map[c.chapterId] ?? 0) + 1;
      }
    }
    return map;
  }, [comments]);

  const visibleChapters = useMemo(() => {
    return chapters.filter((chap) => {
      if (!showEmptyChapters && chap.pagesCount === 0) return false;
      if (chapterStatusFilter !== 'ALL' && chap.status !== chapterStatusFilter) return false;
      return true;
    });
  }, [chapters, showEmptyChapters, chapterStatusFilter]);

  // Mục lục chia trang 20 chương. API trả hết (tối đa 200) vì link sâu ?chapterId= và bộ lọc
  // trạng thái cần cả danh sách, nên chương đang mở quyết định trang mục lục hiện tại.
  const {
    page: chapterPage,
    totalPages: chapterPageCount,
    pageItems: pagedChapters,
    setPage: setChapterPage,
  } = useClientPagination(
    visibleChapters,
    CHAPTER_PAGE_SIZE,
    `${chapterStatusFilter}|${showEmptyChapters}`,
  );
  const chapterPagingRef = useRef({ visibleChapters, chapterPage, setChapterPage });
  chapterPagingRef.current = { visibleChapters, chapterPage, setChapterPage };

  // Mỗi lần chỉ đọc một chương. Chương đang mở bị bộ lọc ẩn thì đọc chương đầu tiên còn hiện.
  const readingChapter = useMemo(
    () => visibleChapters.find((c) => c.id === activeChapterId) ?? visibleChapters[0] ?? null,
    [visibleChapters, activeChapterId],
  );
  const readingIndex = readingChapter ? visibleChapters.indexOf(readingChapter) : -1;
  const prevChapter = readingIndex > 0 ? visibleChapters[readingIndex - 1] : null;
  const nextChapter = readingIndex >= 0 ? (visibleChapters[readingIndex + 1] ?? null) : null;
  // Đổi chương thì ghi ngay, để callback observer còn treo của chương cũ không kéo trang về.
  const readingChapterIdRef = useRef<string | null>(null);
  readingChapterIdRef.current = readingChapter?.id ?? null;

  useEffect(() => {
    if (!loading && readingChapter && readingChapter.id !== activeChapterId) {
      setActiveChapterId(readingChapter.id);
    }
  }, [loading, readingChapter, activeChapterId]);

  // Link sâu, bấm góp ý hay đổi bộ lọc mà chương đang mở nằm ở trang khác: chuyển sang trang chứa nó.
  // Không chạy khi chỉ đổi trang mục lục, nên lật trang mục lục không bị kéo ngược về.
  useEffect(() => {
    if (loading || !activeChapterId) return;
    const {
      visibleChapters: list,
      chapterPage: current,
      setChapterPage: go,
    } = chapterPagingRef.current;
    const index = list.findIndex((c) => c.id === activeChapterId);
    if (index < 0) return;
    const target = Math.floor(index / CHAPTER_PAGE_SIZE) + 1;
    if (target !== current) go(target);
  }, [activeChapterId, loading, chapterStatusFilter, showEmptyChapters]);

  const readingData = readingChapter ? chapterDataMap[readingChapter.id] : undefined;
  const approvedPages = useMemo(
    () =>
      countApprovedPages(
        readingChapter?.status,
        (readingData?.pages ?? []).map((p) => p.page.id),
        readingData?.taskGrid,
      ),
    [readingChapter?.status, readingData],
  );
  const creditLine = useMemo(() => {
    const { artists, letterers } = chapterCredits(readingData?.taskGrid, memberNamesById);
    return [
      artists.length > 0 && t('seriesReader.credits.art', { names: artists.join(', ') }),
      letterers.length > 0 && t('seriesReader.credits.lettering', { names: letterers.join(', ') }),
    ]
      .filter(Boolean)
      .join(' · ');
  }, [readingData, memberNamesById, t]);
  const isRtl = toReadingDirection(series?.readingDirection) === 'RightToLeft';

  const availableStages = useMemo(() => {
    const preferredGrid = activeChapterId ? chapterDataMap[activeChapterId]?.taskGrid : null;
    const grid =
      (preferredGrid?.stages?.length ? preferredGrid : null) ??
      Object.values(chapterDataMap).find((d) => (d.taskGrid?.stages?.length ?? 0) > 0)?.taskGrid ??
      null;
    return getReadablePageStages(grid?.stages);
  }, [activeChapterId, chapterDataMap]);

  const selectedStage = useMemo(
    () =>
      selectedStageId ? (availableStages.find((s) => s.id === selectedStageId) ?? null) : null,
    [availableStages, selectedStageId],
  );

  const stageTabItems = useMemo(
    () => [
      { id: LATEST_STAGE_TAB_ID, label: t('seriesReader.stageSelector.latest') },
      ...availableStages.map((stage) => ({
        id: stage.id,
        label: workStageLabel(stage.name, lang),
      })),
    ],
    [availableStages, lang, t],
  );

  const handleSelectStage = useCallback(
    (nextStageId: string | null) => {
      if (nextStageId === selectedStageId) return;
      const next = new URLSearchParams(searchParamsRef.current);
      if (nextStageId) next.set('stage', nextStageId);
      else next.delete('stage');
      searchParamsRef.current = next;
      setSearchParamsRef.current(next, { replace: true });
    },
    [selectedStageId],
  );

  // Nếu query ?stage= trỏ tới công đoạn không tồn tại hoặc đã tắt, quay về 'Mới nhất'
  useEffect(() => {
    if (selectedStageId && availableStages.length > 0 && !selectedStage) {
      const next = new URLSearchParams(searchParamsRef.current);
      next.delete('stage');
      searchParamsRef.current = next;
      setSearchParamsRef.current(next, { replace: true });
    }
  }, [selectedStageId, availableStages, selectedStage]);

  // Nạp chương đang xem khi đổi công đoạn (đảm bảo hoạt động cả khi không có IntersectionObserver)
  useEffect(() => {
    if (activeChapterId) {
      void loadChapter(activeChapterId, false, selectedStageId);
    }
  }, [activeChapterId, selectedStageId, loadChapter]);

  // Track visible page in viewport & sync URL params (chapterId, pageId)
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (!visible) return;
        const el = visible.target as HTMLElement;
        const nextChapId = el.dataset.chapterId;
        const nextPageId = el.dataset.pageId;
        if (nextChapId && nextPageId && nextChapId === readingChapterIdRef.current) {
          setActivePageId(nextPageId);
          if (
            searchParamsRef.current.get('chapterId') !== nextChapId ||
            searchParamsRef.current.get('pageId') !== nextPageId
          ) {
            const next = new URLSearchParams(searchParamsRef.current);
            next.set('chapterId', nextChapId);
            next.set('pageId', nextPageId);
            searchParamsRef.current = next;
            setSearchParamsRef.current(next, { replace: true });
          }
        }
      },
      { threshold: 0.35 },
    );

    for (const el of Object.values(pageRefs.current)) {
      if (el) observer.observe(el);
    }

    return () => observer.disconnect();
  }, [chapterDataMap, readingChapter?.id]);

  useEffect(() => {
    const pending = pendingPageScrollRef.current;
    if (!pending || !pageRefs.current[pending]) return;
    pendingPageScrollRef.current = null;
    pageRefs.current[pending]?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  }, [chapterDataMap, activeChapterId]);

  // Initial scroll to URL chapterId / pageId once available
  useEffect(() => {
    if (loading || didInitialScrollRef.current) return;
    // Chỉ theo link lúc mở màn: observer ghi pageId lên URL khi đọc không được kéo người xem qua tên chương.
    const linkedPageId = initialPageParamRef.current;
    const linkedChapterId = initialChapterParamRef.current;
    if (linkedPageId && pageRefs.current[linkedPageId]) {
      didInitialScrollRef.current = true;
      pageRefs.current[linkedPageId]?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    } else if (linkedChapterId && sectionRefs.current[linkedChapterId]) {
      didInitialScrollRef.current = true;
      sectionRefs.current[linkedChapterId]?.scrollIntoView?.({
        behavior: 'smooth',
        block: 'start',
      });
    }
  }, [loading, chapterDataMap]);

  const handleJumpToChapter = (chap: ChapterDto) => {
    readingChapterIdRef.current = chap.id;
    setActiveChapterId(chap.id);
    setSelectedPanel(null);
    setDraftTarget({
      chapterId: chap.id,
      chapterNumber: chap.chapterNumber,
      pageId: null,
      pageNumber: null,
      panelId: null,
      panelNumber: null,
      assetReferenceId: null,
      pinX: null,
      pinY: null,
    });
    void loadChapter(chap.id);
    readerMainRef.current?.scrollTo?.({ top: 0 });
    const next = new URLSearchParams(searchParamsRef.current);
    next.set('chapterId', chap.id);
    next.delete('pageId');
    searchParamsRef.current = next;
    setSearchParamsRef.current(next, { replace: true });
  };

  const handlePageImageClick = (
    e: React.MouseEvent<HTMLDivElement>,
    chap: ChapterDto,
    loadedPage: LoadedReaderPage,
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const ny = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));

    // Chế độ Thêm góp ý (phím C) luôn ưu tiên ghim góp ý; không chọn panel
    if (pinMode) {
      setSelectedPanel(null);
      setActiveChapterId(chap.id);
      setActivePageId(loadedPage.page.id);
      setDraftTarget({
        chapterId: chap.id,
        chapterNumber: chap.chapterNumber,
        pageId: loadedPage.page.id,
        pageNumber: loadedPage.page.pageNumber,
        panelId: null,
        panelNumber: null,
        assetReferenceId: loadedPage.assetReferenceId,
        pinX: Number(nx.toFixed(4)),
        pinY: Number(ny.toFixed(4)),
      });
      openCommentPanel();
      setTimeout(() => textareaRef.current?.focus(), 60);
      return;
    }

    const hasVisual = Boolean(
      loadedPage.imageUrl || Object.keys(loadedPage.panelImageUrls).length > 0,
    );
    if (!hasVisual || loadedPage.panels.length === 0) return;
    const pageW = loadedPage.page.widthPx > 0 ? loadedPage.page.widthPx : 1200;
    const pageH = loadedPage.page.heightPx > 0 ? loadedPage.page.heightPx : 1800;
    const hitPanel = findPanelAtPoint(loadedPage.panels, nx, ny, pageW, pageH);
    if (!hitPanel) return;

    // Bấm lại panel đang chọn -> bỏ chọn
    if (selectedPanel?.pageId === loadedPage.page.id && selectedPanel.panelId === hitPanel.id) {
      clearSelectedPanel();
      return;
    }

    setSelectedPanel({ pageId: loadedPage.page.id, panelId: hitPanel.id });
    setActiveChapterId(chap.id);
    setActivePageId(loadedPage.page.id);
    setDraftTarget({
      chapterId: chap.id,
      chapterNumber: chap.chapterNumber,
      pageId: loadedPage.page.id,
      pageNumber: loadedPage.page.pageNumber,
      panelId: hitPanel.id,
      panelNumber: hitPanel.panelNumber,
      assetReferenceId: loadedPage.panelArtworks[hitPanel.id]?.id ?? loadedPage.assetReferenceId,
      pinX: null,
      pinY: null,
    });
  };

  const handlePageImageMouseMove = (
    e: React.MouseEvent<HTMLDivElement>,
    loadedPage: LoadedReaderPage,
  ) => {
    const hasVisual = Boolean(
      loadedPage.imageUrl || Object.keys(loadedPage.panelImageUrls).length > 0,
    );
    if (pinMode || !hasVisual || loadedPage.panels.length === 0) {
      setHoveredPanel((prev) => (prev?.pageId === loadedPage.page.id ? null : prev));
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const ny = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    const pageW = loadedPage.page.widthPx > 0 ? loadedPage.page.widthPx : 1200;
    const pageH = loadedPage.page.heightPx > 0 ? loadedPage.page.heightPx : 1800;
    const hit = findPanelAtPoint(loadedPage.panels, nx, ny, pageW, pageH);
    setHoveredPanel((prev) => {
      if (!hit) return prev?.pageId === loadedPage.page.id ? null : prev;
      if (prev?.pageId === loadedPage.page.id && prev.panelId === hit.id) return prev;
      return { pageId: loadedPage.page.id, panelId: hit.id };
    });
  };

  const handleSelectComment = (comment: PageCommentDto) => {
    setSelectedCommentId(comment.id);
    readingChapterIdRef.current = comment.chapterId;
    setActiveChapterId(comment.chapterId);
    if (comment.pageId) {
      setActivePageId(comment.pageId);
      void loadChapter(comment.chapterId);
      const pageEl = pageRefs.current[comment.pageId];
      if (pageEl) pageEl.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      else pendingPageScrollRef.current = comment.pageId;
    } else {
      sectionRefs.current[comment.chapterId]?.scrollIntoView?.({
        behavior: 'smooth',
        block: 'start',
      });
    }
    setFlashingCommentId(comment.id);
    setTimeout(() => {
      setFlashingCommentId((prev) => (prev === comment.id ? null : prev));
    }, 1800);
  };

  const handleSubmitComment = async () => {
    if (!draftTarget || !draftMessage.trim()) return;
    setSubmittingComment(true);
    try {
      const created = await pageCommentService.create(draftTarget.chapterId, {
        pageId: draftTarget.pageId,
        panelId: draftTarget.panelId ?? null,
        assetReferenceId: draftTarget.assetReferenceId,
        pinX: draftTarget.pinX,
        pinY: draftTarget.pinY,
        message: draftMessage.trim(),
      });
      setComments((prev) => [created, ...prev]);
      setDraftMessage('');
      setDraftTarget((prev) => (prev ? { ...prev, pinX: null, pinY: null } : null));
      setSelectedCommentId(created.id);
      setCommentStatusFilter('Open');
      onShowToast(
        t('seriesReader.toast.commentCreatedTitle'),
        t('seriesReader.toast.commentCreatedDesc'),
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('seriesReader.toast.actionFailed');
      onShowToast(t('seriesReader.toast.actionFailedTitle'), msg);
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleResolveComment = async (comment: PageCommentDto, note?: string) => {
    setActionCommentId(comment.id);
    try {
      const updated = await pageCommentService.resolve(comment.chapterId, comment.id, { note });
      setComments((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      onShowToast(t('seriesReader.toast.resolvedTitle'), t('seriesReader.toast.resolvedDesc'));
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('seriesReader.toast.actionFailed');
      onShowToast(t('seriesReader.toast.actionFailedTitle'), msg);
    } finally {
      setActionCommentId(null);
    }
  };

  const handleReopenComment = async (comment: PageCommentDto) => {
    setActionCommentId(comment.id);
    try {
      const updated = await pageCommentService.reopen(comment.chapterId, comment.id);
      setComments((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      onShowToast(t('seriesReader.toast.reopenedTitle'), t('seriesReader.toast.reopenedDesc'));
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('seriesReader.toast.actionFailed');
      onShowToast(t('seriesReader.toast.actionFailedTitle'), msg);
    } finally {
      setActionCommentId(null);
    }
  };

  const handleOpenReworkModal = (comment: PageCommentDto) => {
    setReworkError(null);
    setReworkComment(comment);
    if (!chapterDataMap[comment.chapterId]?.taskGrid) {
      void loadChapter(comment.chapterId);
    }
  };

  const handleSubmitRework = async (stageTaskId: string, reason: string) => {
    if (!reworkComment) return;
    setReworkSubmitting(true);
    setReworkError(null);
    try {
      const updated = await pageCommentService.convertToRework(
        reworkComment.chapterId,
        reworkComment.id,
        { stageTaskId, reason },
      );
      setComments((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      await refreshTaskGrid(reworkComment.chapterId);
      setReworkComment(null);
      onShowToast(
        t('seriesReader.toast.reworkSuccessTitle'),
        t('seriesReader.toast.reworkSuccessDesc'),
      );
    } catch (err) {
      const status = (err as { status?: number })?.status;
      const rawMsg = err instanceof Error ? err.message : t('seriesReader.toast.actionFailed');
      const msg =
        status === 409 && !/producer/i.test(rawMsg)
          ? `${rawMsg} — ${t('reopenForm.gate3Conflict')}`
          : rawMsg;
      setReworkError(msg);
      onShowToast(t('seriesReader.toast.actionFailedTitle'), msg);
    } finally {
      setReworkSubmitting(false);
    }
  };

  const handleConfirmReopenChapter = async () => {
    if (!reopenChapterTarget || !reopenChapterReason.trim()) return;
    setReopenChapterBusy(true);
    try {
      await chapterService.reopenChapter(reopenChapterTarget.id, reopenChapterReason.trim());
      setChapters((prev) =>
        prev.map((c) => (c.id === reopenChapterTarget.id ? { ...c, status: 'InProduction' } : c)),
      );
      await refreshTaskGrid(reopenChapterTarget.id);
      onShowToast(
        t('seriesReader.toast.chapterReopenedTitle'),
        t('seriesReader.toast.chapterReopenedDesc', { number: reopenChapterTarget.chapterNumber }),
      );
      setReopenChapterTarget(null);
      setReopenChapterReason('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('seriesReader.toast.actionFailed');
      onShowToast(t('seriesReader.toast.actionFailedTitle'), msg);
    } finally {
      setReopenChapterBusy(false);
    }
  };

  const commentsByPageId = useMemo(() => {
    const map: Record<string, PageCommentDto[]> = {};
    for (const c of comments) {
      if (c.pageId && c.pinX != null && c.pinY != null) {
        if (!map[c.pageId]) map[c.pageId] = [];
        map[c.pageId].push(c);
      }
    }
    return map;
  }, [comments]);

  const totalOpenComments = useMemo(
    () => comments.filter((c) => c.status === 'Open').length,
    [comments],
  );

  const commentPanelProps = {
    comments,
    chaptersById,
    activeChapterId,
    activePageId,
    selectedCommentId,
    statusFilter: commentStatusFilter,
    scopeFilter: commentScopeFilter,
    isProducer,
    canModerate: canModerateComments,
    draftTarget,
    draftMessage,
    submittingComment,
    actionCommentId,
    textareaRef,
    onStatusFilterChange: setCommentStatusFilter,
    onScopeFilterChange: setCommentScopeFilter,
    onSelectComment: handleSelectComment,
    onDraftMessageChange: setDraftMessage,
    onClearPin: () => {
      setSelectedPanel(null);
      setDraftTarget((prev) =>
        prev ? { ...prev, pinX: null, pinY: null, panelId: null, panelNumber: null } : null,
      );
    },
    onSubmitComment: handleSubmitComment,
    onResolveComment: handleResolveComment,
    onReopenComment: handleReopenComment,
    onRequestRework: handleOpenReworkModal,
    onRequestReopenChapter: (chap: ChapterDto) => {
      setReopenChapterTarget(chap);
      setReopenChapterReason('');
    },
  };

  const hasNoChaptersAtAll = !loading && !loadError && chapters.length === 0;

  return (
    <div
      className='flex h-dvh w-full flex-col overflow-hidden bg-studio-canvas font-sans text-studio-ink'
      data-testid='series-reader-view'
    >
      {!hasNoChaptersAtAll && (
        <ReaderTopBar
          chapters={visibleChapters}
          chapterId={readingChapter?.id ?? null}
          onSelectChapter={handleJumpToChapter}
          tocOpen={!tocCollapsed}
          onToggleToc={() => setTocCollapsed((prev) => !prev)}
          approvedPages={approvedPages}
          layout={pageLayout}
          onLayoutChange={setPageLayout}
          actions={
            // Artist, Letterer (Q6) chỉ đọc: PageCommentsController trả 403 nên không mở góp ý.
            canViewComments && (
              <div className='flex items-center gap-2'>
                <Button
                  variant={pinMode ? 'primary' : 'secondary'}
                  size='sm'
                  leadingIcon={<MapPin aria-hidden='true' />}
                  onClick={() => setPinMode((prev) => !prev)}
                  data-testid='series-reader-pin-mode-btn'
                >
                  {pinMode
                    ? t('seriesReader.toolbar.pinModeActive')
                    : t('seriesReader.toolbar.addCommentMode')}
                </Button>
                <Button
                  variant='secondary'
                  size='sm'
                  leadingIcon={<MessageSquare aria-hidden='true' />}
                  className='xl:hidden'
                  onClick={() => setDrawerOpen(true)}
                  data-testid='series-reader-open-drawer-btn'
                >
                  {t('seriesReader.toolbar.commentsBtn', { count: totalOpenComments })}
                </Button>
              </div>
            )
          }
        />
      )}

      {!loading && !loadError && availableStages.length > 0 && (
        <div
          data-testid='series-reader-stage-bar'
          className='w-full bg-studio-paper-pure border-b border-studio-line-soft px-4 sm:px-6 lg:px-8 shrink-0'
        >
          <div className='flex items-center gap-4'>
            <span className='inline-flex items-center gap-1.5 shrink-0 text-xs text-studio-ink-muted'>
              <span>{t('seriesReader.stageSelector.label')}</span>
            </span>
            <Tabs
              aria-label={t('seriesReader.stageSelector.ariaLabel')}
              className='border-b-0'
              value={selectedStage ? selectedStage.id : LATEST_STAGE_TAB_ID}
              onChange={(id) => handleSelectStage(id === LATEST_STAGE_TAB_ID ? null : id)}
              items={stageTabItems}
            />
          </div>
        </div>
      )}

      {loading ? (
        <div className='flex flex-1 items-center justify-center py-24 text-studio-ink-subtle'>
          <Spinner size='lg' tone='current' />
        </div>
      ) : loadError ? (
        <div className='max-w-xl mx-auto p-6 w-full'>
          <Alert tone='danger'>{loadError}</Alert>
        </div>
      ) : (
        <div className='flex flex-1 min-h-0 overflow-hidden'>
          {/* Mục lục có bộ lọc: mở từ thanh trên */}
          {!tocCollapsed && (
            <aside
              data-testid='series-reader-toc'
              className='flex w-[256px] shrink-0 flex-col border-r border-studio-line-soft bg-studio-paper-pure'
            >
              <p className='px-4 pt-4 pb-2 text-sm font-bold text-studio-ink'>
                {t('seriesReader.toc.title')}
              </p>
              <div className='px-4 pb-3 border-b border-studio-line-soft space-y-2'>
                <select
                  aria-label={t('seriesReader.toc.statusFilterLabel')}
                  value={chapterStatusFilter}
                  onChange={(e) => setChapterStatusFilter(e.target.value)}
                  className='w-full border border-studio-line bg-studio-paper-pure px-2 py-1.5 text-xs text-studio-ink focus:border-studio-accent focus:outline-none'
                >
                  <option value='ALL'>{t('seriesReader.toc.allStatuses')}</option>
                  <option value='PreProduction'>{t('seriesReader.toc.statusPreProduction')}</option>
                  <option value='InProduction'>{t('seriesReader.toc.statusInProduction')}</option>
                  <option value='ChapterApproved'>{t('seriesReader.toc.statusApproved')}</option>
                  <option value='HandedOffAndPublished'>
                    {t('seriesReader.toc.statusPublished')}
                  </option>
                </select>

                <label className='flex items-center gap-2 text-xs text-studio-ink-muted cursor-pointer select-none'>
                  <input
                    type='checkbox'
                    checked={showEmptyChapters}
                    onChange={(e) => setShowEmptyChapters(e.target.checked)}
                    className='accent-studio-accent'
                  />
                  <span>{t('seriesReader.toc.showEmptyChapters')}</span>
                </label>
              </div>

              <nav
                aria-label={t('seriesReader.toc.title')}
                className='flex-1 overflow-y-auto p-2 space-y-1'
              >
                {visibleChapters.length === 0 ? (
                  <p className='p-3 text-xs text-studio-ink-subtle text-center'>
                    {t('seriesReader.toc.empty')}
                  </p>
                ) : (
                  pagedChapters.map((chap) => {
                    const isActive = activeChapterId === chap.id;
                    const openCount = openCountByChapter[chap.id] ?? 0;
                    return (
                      <button
                        key={chap.id}
                        type='button'
                        data-testid={`toc-chapter-${chap.id}`}
                        onClick={() => handleJumpToChapter(chap)}
                        className={`w-full text-left px-2.5 py-2 border-l-4 transition-colors cursor-pointer space-y-1 ${
                          isActive
                            ? 'bg-studio-accent-soft border-l-studio-accent text-studio-ink'
                            : 'border-l-transparent hover:bg-studio-hover text-studio-ink'
                        }`}
                      >
                        <div className='flex items-center justify-between gap-1.5'>
                          <span className='text-xs font-bold truncate'>
                            {t('seriesReader.toc.chapterLabel', { number: chap.chapterNumber })}
                          </span>
                          {openCount > 0 && <CountChip>{openCount}</CountChip>}
                        </div>
                        {chap.title && (
                          <div className='text-xs text-studio-ink-muted truncate'>{chap.title}</div>
                        )}
                        <div className='flex items-center justify-between gap-1'>
                          <StatusBadge kind='chapter' status={chap.status || 'PreProduction'} />
                          <span className='text-xs tabular-nums text-studio-ink-subtle'>
                            {t('seriesReader.toc.pagesCount', { count: chap.pagesCount })}
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </nav>
              {chapterPageCount > 1 && (
                <Pagination
                  compact
                  page={chapterPage}
                  totalPages={chapterPageCount}
                  onPageChange={setChapterPage}
                  className='px-2 py-2'
                />
              )}
            </aside>
          )}

          {/* Center: one chapter at a time, pages scroll vertically */}
          <main
            ref={readerMainRef}
            data-testid='series-reader-canvas'
            className='min-w-0 flex-1 space-y-8 overflow-y-auto bg-studio-canvas px-4 py-6 sm:px-8 sm:py-8'
          >
            {visibleChapters.length === 0 ? (
              <div className='mx-auto max-w-md py-16'>
                <div className='space-y-3 border border-studio-ink bg-studio-paper-pure px-6 py-10 text-center'>
                  <h2 className='text-base font-bold text-studio-ink'>
                    {t('seriesReader.emptyChaptersTitle')}
                  </h2>
                  <p className='text-sm text-studio-ink-muted'>
                    {hasNoChaptersAtAll
                      ? t(
                          approvedOnly
                            ? 'seriesReader.emptyApprovedDesc'
                            : 'seriesReader.emptyNoChaptersDesc',
                        )
                      : t('seriesReader.emptyChaptersDesc')}
                  </p>
                  <div className='pt-2'>
                    {hasNoChaptersAtAll ? (
                      <Button
                        variant='secondary'
                        size='sm'
                        className='min-h-10 rounded-none'
                        data-testid='series-reader-back-btn'
                        onClick={() => navigate(buildSeriesOverviewUrl(workspaceId, seriesId))}
                      >
                        {t('seriesReader.backToSeries')}
                      </Button>
                    ) : (
                      <Button
                        variant='secondary'
                        size='sm'
                        className='min-h-10 rounded-none'
                        data-testid='series-reader-clear-filters-btn'
                        onClick={() => {
                          setChapterStatusFilter('ALL');
                          setShowEmptyChapters(true);
                        }}
                      >
                        {t('seriesReader.clearFilters')}
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              visibleChapters
                .filter((chap) => chap.id === readingChapter?.id)
                .map((chap) => {
                  const loaded = chapterDataMap[chap.id];
                  return (
                    <section
                      key={chap.id}
                      ref={(el) => {
                        sectionRefs.current[chap.id] = el;
                      }}
                      data-chapter-id={chap.id}
                      data-testid={`reader-chapter-section-${chap.id}`}
                      className={`mx-auto space-y-6 border border-studio-ink bg-studio-paper-pure p-6 ${
                        pageLayout === 'double' ? 'max-w-[1240px]' : 'max-w-[660px]'
                      }`}
                    >
                      {/* Chapter Section Header */}
                      <header className='flex flex-col items-center gap-1 border-b border-studio-line-soft pt-2 pb-6 text-center'>
                        <p className='text-xs font-semibold text-studio-ink-muted'>
                          {t('seriesReader.toc.chapterLabel', { number: chap.chapterNumber })}
                        </p>
                        <h2 className='font-serif text-3xl font-bold text-studio-ink'>
                          {chap.title || t('seriesReader.untitledChapter')}
                        </h2>
                        {creditLine && (
                          <p className='text-sm text-studio-ink-muted'>{creditLine}</p>
                        )}

                        {isProducer && chap.status !== 'InProduction' && (
                          <Button
                            variant='secondary'
                            size='sm'
                            leadingIcon={<Unlock aria-hidden='true' />}
                            onClick={() => {
                              setReopenChapterTarget(chap);
                              setReopenChapterReason('');
                            }}
                          >
                            {t('seriesReader.comments.reopenChapterBtn')}
                          </Button>
                        )}
                      </header>

                      {/* Chapter Pages */}
                      {!loaded || loaded.status === 'idle' || loaded.status === 'loading' ? (
                        <div className='py-6 flex items-center justify-center gap-2 text-xs text-studio-ink-subtle'>
                          <Spinner size='sm' tone='current' />
                          <span>{t('seriesReader.loadingChapter')}</span>
                        </div>
                      ) : loaded.pages.length === 0 ? (
                        <div className='bg-studio-paper-pure border border-dashed border-studio-line p-8 text-center text-xs text-studio-ink-subtle'>
                          {t('seriesReader.noPagesInChapter')}
                        </div>
                      ) : (
                        <div
                          dir={pageLayout === 'double' && isRtl ? 'rtl' : undefined}
                          data-testid='reader-pages'
                          data-layout={pageLayout}
                          className={
                            pageLayout === 'double'
                              ? 'grid grid-cols-2 items-start gap-x-1 gap-y-6'
                              : 'space-y-6'
                          }
                        >
                          {loaded.pages.map((loadedPage) => {
                            const { page, panels, imageUrl, panelImageUrls, currentStageName } =
                              loadedPage;
                            const pagePins = commentsByPageId[page.id] ?? [];
                            const pageW = page.widthPx > 0 ? page.widthPx : 1200;
                            const pageH = page.heightPx > 0 ? page.heightPx : 1800;
                            const ratio = `${pageW} / ${pageH}`;
                            const hasPanelOnlyComposite =
                              !imageUrl &&
                              panels.length > 0 &&
                              Object.keys(panelImageUrls).length > 0;
                            const hasPageVisual = Boolean(imageUrl || hasPanelOnlyComposite);
                            const activeSelectedPanel =
                              hasPageVisual && selectedPanel?.pageId === page.id
                                ? (panels.find((p) => p.id === selectedPanel.panelId) ?? null)
                                : null;
                            const selectedBox = activeSelectedPanel
                              ? parseBoundingBox(activeSelectedPanel.boundingBox, pageW, pageH)
                              : null;
                            const selectedCorners =
                              selectedBox?.corners && selectedBox.corners.length >= 3
                                ? selectedBox.corners
                                : null;
                            const activeHoveredPanel =
                              !pinMode && hoveredPanel?.pageId === page.id
                                ? (panels.find((p) => p.id === hoveredPanel.panelId) ?? null)
                                : null;
                            const visibleHoveredPanel =
                              activeHoveredPanel &&
                              activeHoveredPanel.id !== activeSelectedPanel?.id
                                ? activeHoveredPanel
                                : null;
                            const hoveredBox = visibleHoveredPanel
                              ? parseBoundingBox(visibleHoveredPanel.boundingBox, pageW, pageH)
                              : null;
                            const hoveredCorners =
                              hoveredBox?.corners && hoveredBox.corners.length >= 3
                                ? hoveredBox.corners
                                : null;

                            return (
                              <div
                                key={page.id}
                                ref={(el) => {
                                  pageRefs.current[page.id] = el;
                                }}
                                data-chapter-id={chap.id}
                                data-page-id={page.id}
                                data-testid={`reader-page-${page.id}`}
                                dir='ltr'
                                className='min-w-0'
                              >
                                {/* Page strip */}
                                <div className='flex min-h-8 items-center justify-between gap-2 pb-1.5 text-xs text-studio-ink-muted'>
                                  <span className='whitespace-nowrap font-semibold text-studio-ink'>
                                    {t('seriesReader.pageHeader', { number: page.pageNumber })}
                                  </span>
                                  <div className='flex items-center gap-4'>
                                    {currentStageName && (
                                      <span data-testid={`reader-page-stage-${page.id}`}>
                                        {workStageLabel(currentStageName, lang)}
                                      </span>
                                    )}
                                    {canViewComments && (
                                      <button
                                        type='button'
                                        onClick={() => {
                                          setSelectedPanel(null);
                                          setDraftTarget({
                                            chapterId: chap.id,
                                            chapterNumber: chap.chapterNumber,
                                            pageId: page.id,
                                            pageNumber: page.pageNumber,
                                            panelId: null,
                                            panelNumber: null,
                                            assetReferenceId: loadedPage.assetReferenceId,
                                            pinX: null,
                                            pinY: null,
                                          });
                                          openCommentPanel();
                                          setTimeout(() => textareaRef.current?.focus(), 60);
                                        }}
                                        aria-label={t('seriesReader.commentOnPageBtn')}
                                        title={t('seriesReader.commentOnPageBtn')}
                                        className='cursor-pointer text-xs font-semibold text-studio-ink hover:underline'
                                      >
                                        {pageLayout === 'double' ? (
                                          <MessageSquare className='h-4 w-4' aria-hidden='true' />
                                        ) : (
                                          t('seriesReader.commentOnPageBtn')
                                        )}
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {/* Page image, panel composite, or placeholder */}
                                <div
                                  data-testid={`reader-page-surface-${page.id}`}
                                  onClick={(e) => handlePageImageClick(e, chap, loadedPage)}
                                  onMouseMove={(e) => handlePageImageMouseMove(e, loadedPage)}
                                  onMouseLeave={() =>
                                    setHoveredPanel((prev) =>
                                      prev?.pageId === page.id ? null : prev,
                                    )
                                  }
                                  className={`relative w-full overflow-hidden border border-studio-line bg-studio-hover ${
                                    pinMode
                                      ? 'cursor-crosshair'
                                      : activeHoveredPanel
                                        ? 'cursor-pointer'
                                        : ''
                                  }`}
                                >
                                  {imageUrl ? (
                                    <img
                                      src={imageUrl}
                                      alt={t('seriesReader.pageAlt', {
                                        chapter: chap.chapterNumber,
                                        page: page.pageNumber,
                                      })}
                                      loading='lazy'
                                      width={pageW}
                                      height={pageH}
                                      style={{ aspectRatio: ratio }}
                                      className='w-full h-auto block select-none'
                                    />
                                  ) : hasPanelOnlyComposite ? (
                                    <div
                                      data-testid={`reader-page-composite-${page.id}`}
                                      style={{ aspectRatio: ratio }}
                                      className='relative w-full bg-studio-paper-pure select-none overflow-hidden'
                                    >
                                      {panels.map((pnl) => {
                                        const box = parseBoundingBox(pnl.boundingBox, pageW, pageH);
                                        const panelUrl = panelImageUrls[pnl.id];
                                        const corners =
                                          box.corners && box.corners.length >= 3
                                            ? box.corners
                                            : null;
                                        return (
                                          <div
                                            key={pnl.id}
                                            data-testid={`reader-composite-panel-${pnl.id}`}
                                            style={{
                                              left: `${box.percentX}%`,
                                              top: `${box.percentY}%`,
                                              width: `${box.percentW}%`,
                                              height: `${box.percentH}%`,
                                              clipPath: corners
                                                ? `polygon(${corners.map((c) => `${c.x * 100}% ${c.y * 100}%`).join(', ')})`
                                                : undefined,
                                            }}
                                            className={`absolute overflow-hidden ${
                                              panelUrl ? 'bg-studio-paper-pure' : 'bg-studio-hover'
                                            } ${
                                              corners || box.borderless
                                                ? ''
                                                : 'border border-studio-ink'
                                            }`}
                                          >
                                            {panelUrl ? (
                                              <img
                                                src={panelUrl}
                                                alt={t('seriesReader.panelAlt', {
                                                  chapter: chap.chapterNumber,
                                                  page: page.pageNumber,
                                                  panel: pnl.panelNumber,
                                                })}
                                                loading='lazy'
                                                className='w-full h-full object-contain block select-none'
                                              />
                                            ) : (
                                              <div className='w-full h-full flex items-center justify-center text-xs font-mono text-studio-ink-subtle'>
                                                #{pnl.panelNumber}
                                              </div>
                                            )}
                                            {corners && !box.borderless && (
                                              <svg
                                                aria-hidden='true'
                                                viewBox='0 0 100 100'
                                                preserveAspectRatio='none'
                                                className='absolute inset-0 w-full h-full pointer-events-none'
                                              >
                                                <polygon
                                                  points={corners
                                                    .map((c) => `${c.x * 100},${c.y * 100}`)
                                                    .join(' ')}
                                                  fill='none'
                                                  stroke={colors.decorativeInkBlack}
                                                  strokeWidth='2'
                                                  vectorEffect='non-scaling-stroke'
                                                />
                                              </svg>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  ) : (
                                    <div
                                      style={{ aspectRatio: '16 / 9' }}
                                      className='w-full flex flex-col items-center justify-center gap-2 p-8 text-center text-studio-ink-subtle bg-studio-hover'
                                    >
                                      <ImageOff
                                        className='w-6 h-6 text-studio-ink-subtle'
                                        aria-hidden='true'
                                      />
                                      <p className='text-xs font-semibold text-studio-ink-muted'>
                                        {selectedStage
                                          ? t('seriesReader.noStageArtworkPlaceholder', {
                                              stage: selectedStage.name,
                                            })
                                          : t('seriesReader.noArtworkPlaceholder')}
                                      </p>
                                      {loadedPage.progressStageName && (
                                        <p className='text-xs text-studio-ink-subtle'>
                                          {t('seriesReader.currentStageLabel', {
                                            stage: workStageLabel(
                                              loadedPage.progressStageName,
                                              lang,
                                            ),
                                          })}
                                        </p>
                                      )}
                                    </div>
                                  )}

                                  {/* Selected panel persistent in-place highlight */}
                                  {activeSelectedPanel && selectedBox && (
                                    <div
                                      aria-hidden='true'
                                      data-testid={`reader-panel-selected-${activeSelectedPanel.id}`}
                                      data-panel-selected='true'
                                      style={{
                                        left: `${selectedBox.percentX}%`,
                                        top: `${selectedBox.percentY}%`,
                                        width: `${selectedBox.percentW}%`,
                                        height: `${selectedBox.percentH}%`,
                                      }}
                                      className={`pointer-events-none absolute z-10 ${
                                        selectedCorners
                                          ? ''
                                          : 'ring-[3px] ring-inset ring-studio-accent bg-studio-accent'
                                      }`}
                                    >
                                      {selectedCorners && (
                                        <svg
                                          viewBox='0 0 100 100'
                                          preserveAspectRatio='none'
                                          className='absolute inset-0 w-full h-full overflow-visible'
                                        >
                                          <polygon
                                            points={selectedCorners
                                              .map((c) => `${c.x * 100},${c.y * 100}`)
                                              .join(' ')}
                                            fill='rgba(234, 88, 12, 0.14)'
                                            stroke={colors.overlaySelection}
                                            strokeWidth='3'
                                            vectorEffect='non-scaling-stroke'
                                          />
                                        </svg>
                                      )}
                                      <span className='absolute left-1.5 top-1.5 rounded bg-studio-action px-1.5 py-0.5 text-xs font-semibold text-studio-paper-pure shadow-xs'>
                                        {t('seriesReader.comments.panelShort', {
                                          number: activeSelectedPanel.panelNumber,
                                        })}
                                      </span>
                                    </div>
                                  )}

                                  {/* Subtle panel hover highlight when not in pin mode */}
                                  {visibleHoveredPanel && hoveredBox && (
                                    <div
                                      aria-hidden='true'
                                      data-testid={`reader-panel-hover-${visibleHoveredPanel.id}`}
                                      style={{
                                        left: `${hoveredBox.percentX}%`,
                                        top: `${hoveredBox.percentY}%`,
                                        width: `${hoveredBox.percentW}%`,
                                        height: `${hoveredBox.percentH}%`,
                                      }}
                                      className={`pointer-events-none absolute z-10 ${
                                        hoveredCorners
                                          ? ''
                                          : 'ring-2 ring-inset ring-studio-accent bg-studio-accent'
                                      }`}
                                    >
                                      {hoveredCorners && (
                                        <svg
                                          viewBox='0 0 100 100'
                                          preserveAspectRatio='none'
                                          className='absolute inset-0 w-full h-full overflow-visible'
                                        >
                                          <polygon
                                            points={hoveredCorners
                                              .map((c) => `${c.x * 100},${c.y * 100}`)
                                              .join(' ')}
                                            fill='rgba(249, 115, 22, 0.08)'
                                            stroke={colors.overlaySelection}
                                            strokeWidth='2'
                                            strokeDasharray='6 4'
                                            vectorEffect='non-scaling-stroke'
                                          />
                                        </svg>
                                      )}
                                      <span className='absolute left-1.5 top-1.5 rounded bg-black/80 px-1.5 py-0.5 text-xs font-semibold text-white shadow-xs'>
                                        {t('seriesReader.comments.panelShort', {
                                          number: visibleHoveredPanel.panelNumber,
                                        })}
                                      </span>
                                    </div>
                                  )}

                                  {/* Draft Pin Preview */}
                                  {draftTarget?.pageId === page.id &&
                                    draftTarget.pinX != null &&
                                    draftTarget.pinY != null && (
                                      <div
                                        style={{
                                          left: `${draftTarget.pinX * 100}%`,
                                          top: `${draftTarget.pinY * 100}%`,
                                        }}
                                        className='absolute z-20 -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-studio-action text-studio-accent-ink hover:bg-studio-action-hover border-2 border-studio-paper-pure shadow-md flex items-center justify-center text-xs font-bold pointer-events-none ring-4 ring-studio-accent'
                                      >
                                        +
                                      </div>
                                    )}

                                  {/* Saved Comment Pins */}
                                  {pagePins.map((pin, idx) => {
                                    const isSelected = selectedCommentId === pin.id;
                                    const isFlashing = flashingCommentId === pin.id;
                                    return (
                                      <button
                                        key={pin.id}
                                        type='button'
                                        aria-label={t('seriesReader.pinAriaLabel', {
                                          index: idx + 1,
                                          author: pin.authorName,
                                        })}
                                        style={{
                                          left: `${(pin.pinX ?? 0) * 100}%`,
                                          top: `${(pin.pinY ?? 0) * 100}%`,
                                        }}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSelectedCommentId(pin.id);
                                          setCommentStatusFilter(pin.status);
                                          openCommentPanel();
                                        }}
                                        className={`absolute z-20 -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full border-2 shadow-md flex items-center justify-center text-xs font-bold cursor-pointer transition-transform ${
                                          PIN_COLOR_CLASS[pin.status]
                                        } ${isSelected ? 'scale-125 ring-4 ring-studio-accent-border' : 'hover:scale-110'} ${
                                          isFlashing ? 'animate-ping' : ''
                                        }`}
                                      >
                                        {idx + 1}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  );
                })
            )}
            {readingChapter && (prevChapter || nextChapter) && (
              <nav
                aria-label={t('seriesReader.chapterNav.label')}
                data-testid='reader-chapter-nav'
                className='max-w-[660px] mx-auto flex flex-wrap items-center justify-between gap-3'
              >
                {prevChapter ? (
                  <Button
                    variant='secondary'
                    leadingIcon={<ChevronLeft aria-hidden='true' />}
                    onClick={() => handleJumpToChapter(prevChapter)}
                    data-testid='reader-chapter-prev'
                  >
                    {t('seriesReader.chapterNav.prev', { number: prevChapter.chapterNumber })}
                  </Button>
                ) : (
                  <span />
                )}
                <span className='hidden sm:inline text-xs text-studio-ink-muted tabular-nums'>
                  {t('seriesReader.chapterNav.position', {
                    current: readingIndex + 1,
                    total: visibleChapters.length,
                  })}
                </span>
                {nextChapter ? (
                  <Button
                    variant='primary'
                    trailingIcon={<ChevronRight aria-hidden='true' />}
                    onClick={() => handleJumpToChapter(nextChapter)}
                    data-testid='reader-chapter-next'
                  >
                    {t('seriesReader.chapterNav.next', { number: nextChapter.chapterNumber })}
                  </Button>
                ) : (
                  <span />
                )}
              </nav>
            )}
          </main>

          {/* Right Column: Comments Panel (~360px on >= 1280px) */}
          {canViewComments && (
            <aside
              data-testid='series-reader-comments-panel'
              className='hidden xl:flex w-[360px] shrink-0 border-l border-studio-line-soft bg-studio-paper-pure flex-col min-h-0'
            >
              <CommentPanelContent {...commentPanelProps} />
            </aside>
          )}
        </div>
      )}

      {/* Responsive Drawer (< 1280px) */}
      <Drawer
        isOpen={drawerOpen && !isWide}
        onClose={() => setDrawerOpen(false)}
        title={t('seriesReader.comments.drawerTitle')}
        closeLabel={t('seriesReader.close')}
        placement='right'
        size='sm'
        className='xl:hidden'
      >
        <div className='-m-6 h-[calc(100%+3rem)] flex flex-col'>
          <CommentPanelContent {...commentPanelProps} />
        </div>
      </Drawer>

      {/* Convert to Rework Modal (Producer only) */}
      <ReworkFromCommentModal
        isOpen={Boolean(reworkComment)}
        comment={reworkComment}
        taskGrid={
          reworkComment ? (chapterDataMap[reworkComment.chapterId]?.taskGrid ?? null) : null
        }
        memberNamesById={memberNamesById}
        submitting={reworkSubmitting}
        errorMessage={reworkError}
        onClose={() => {
          setReworkComment(null);
          setReworkError(null);
        }}
        onSubmit={handleSubmitRework}
      />

      {/* Reopen Chapter ConfirmDialog */}
      <ConfirmDialog
        isOpen={Boolean(reopenChapterTarget)}
        variant='default'
        title={t('seriesReader.reopenChapterDialog.title')}
        description={
          reopenChapterTarget
            ? t('seriesReader.reopenChapterDialog.description', {
                number: reopenChapterTarget.chapterNumber,
              })
            : undefined
        }
        confirmLabel={t('seriesReader.reopenChapterDialog.confirmBtn')}
        cancelLabel={t('seriesReader.cancel')}
        closeLabel={t('seriesReader.close')}
        confirmDisabled={reopenChapterBusy || !reopenChapterReason.trim()}
        onConfirm={() => void handleConfirmReopenChapter()}
        onCancel={() => {
          setReopenChapterTarget(null);
          setReopenChapterReason('');
        }}
      >
        <div className='space-y-1.5 mt-2'>
          <label
            htmlFor='reopen-chapter-reason'
            className='block text-xs font-semibold text-studio-ink-muted'
          >
            {t('seriesReader.reopenChapterDialog.reasonLabel')}
          </label>
          <textarea
            id='reopen-chapter-reason'
            rows={3}
            value={reopenChapterReason}
            onChange={(e) => setReopenChapterReason(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && reopenChapterReason.trim()) {
                e.preventDefault();
                void handleConfirmReopenChapter();
              }
            }}
            placeholder={t('seriesReader.reopenChapterDialog.reasonPlaceholder')}
            className='w-full rounded-none border border-studio-line bg-studio-paper-pure px-3 py-2 text-xs text-studio-ink focus:border-studio-accent focus:outline-none'
          />
        </div>
      </ConfirmDialog>
    </div>
  );
};
