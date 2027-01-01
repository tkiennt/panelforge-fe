import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { chapterCastService, type ChapterCastDto } from '@/services/chapterCast.service';
import { buildCastVariantLookup } from '@/shared/lib/castVariant';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import {
  buildChapterProductionUrl,
  buildLettererDeskUrl,
  buildPageReviewUrl,
} from '@/app/routePaths';
import { isPageApprovedError, isPageAwaitingReviewError } from '@/lib/api-error';
import { features } from '@/config/features';
import { translate } from '@/lib/i18n';
import { AlertTriangle, Flag, Lock, Loader2, MessageSquare, RotateCcw } from 'lucide-react';
import { pageService, PageDto, PageHistoryDto, isGuid } from '@/services/page.service';
import { panelService } from '@/services/panel.service';
import { chapterService, ChapterDto } from '@/services/chapter.service';
import { fetchAllChapters } from '@/shared/lib/fetchAllChapters';
import { withDesignSheets } from '@/shared/features/visual-consistency/designSheets';
import { readMemberScriptLines } from '@/shared/features/script-review/readMemberScript';
import { bibleService, BibleEntryDto } from '@/services/bible.service';
import { seriesService } from '@/services/series.service';
import { pipelineService, type PipelineStageDto } from '@/services/pipeline.service';
import { assignmentService, StageTaskDto } from '@/services/assignment.service';
import { frameTemplateService, FrameTemplateDto } from '@/services/frameTemplate.service';
import { artworkService } from '@/services/artwork.service';
import { PanelDto, ChangeRequestDto, AssetReferenceDto } from '@/types/pipeline';
import { parseBoundingBox } from '../utils/panelBoundingBox';
import { useToast } from '@/shared/context/ToastContext';
import { Button } from '@/shared/ui/Button';
import {
  isWaitingForPreviousStage,
  needsStartBeforeSubmit,
  readStageTaskError,
} from '@/shared/features/production/stageTaskSubmit';
import { Drawer } from '@/shared/ui/Drawer';
import { Alert } from '@/shared/ui/Alert';
import { isForbiddenError, useWriteAccess } from '@/shared/features/production/useWriteAccess';
import { ReadOnlyBanner } from '@/shared/features/production/ReadOnlyBanner';
import { Badge } from '@/shared/ui/Badge';
import { EmptyState } from '@/shared/ui/EmptyState';
import { getStatusTone } from '@/shared/lib/statusTone';
import { formatWorkDeadline, workDeadlineBucket, workStageLabel } from '@/shared/lib/workDisplay';
import { useConfirm } from '@/shared/context/ConfirmContext';
import {
  detectPanelsFromSketchImage,
  type DetectedPanelBox,
  type ReadingDirection,
} from '../lib/panelDetection';
import {
  cropNormalizedBoxes,
  cropPanelFromPage,
  type NormalizedCropBox,
} from '../utils/cropPanelArtwork';
import { imageNormalizedBoxToPage, pageNormalizedBoxToImage } from '../utils/splitDraft';
import {
  ASPECT_RATIO_CONFIRM_TOLERANCE,
  canApplyDetectedPanels,
  fetchSketchFile,
  hasPanelCountChanged,
  isAspectRatioMismatched,
  isPanelImageAspectRatioMismatched,
  preflightPanelArtworkBlobs,
  resolveArtistReadingDirection,
  resolveRecutStrategy,
  shouldFallbackToBackendSplit,
  shouldUseBackendSplitResult,
  splitResultToDetectedPanels,
  type PreflightArtworkFailure,
} from './artistDeskSplit';
import {
  carryArtworksByReadingOrder,
  dropUploadedArtworks,
  mergeResplitArtworks,
  revokeArtworkUrls,
} from '../utils/panelArtworkCarry';
import { getRoleDefaultPath } from '@/roles/roles';
import { formatChapterLabel } from '@/shared/features/pipeline-board/productionBoard.utils';
import {
  ALLOWED_ARTWORK_IMAGE_TYPES,
  getArtistStageKind,
  MAX_ARTWORK_IMAGE_BYTES,
  resolveArtistStageFromGrid,
} from '../utils/artistStage';
import { FocusStudioHeaderBar } from '@/app/FocusWorkspaceLayout';
import {
  type FocusHeaderConfig,
  type FocusStageItem,
  useFocusHeaderContext,
} from '@/app/focusHeaderContext';
import {
  ArtistCanvaSidebar,
  CanvaSidebarTab,
  ScriptLineItem,
  BibleEntityItem,
} from '../components/desk/ArtistCanvaSidebar';
import {
  DEFAULT_FRAME_TEMPLATES,
  DEFAULT_SCRIPT_LINES,
} from '../components/desk/artistSidebarDefaults';
import { ArtistCanvasControls } from '../components/desk/ArtistCanvasControls';
import { ArtistPageList } from '../components/desk/ArtistPageList';
import type { PageStage } from '../lib/artistDeskHelpers';
import { ArtistCanvasViewport, type PageSketch } from '../components/desk/ArtistCanvasViewport';
import { PanelFrameOverlay, type PanelArtworkData } from '../components/desk/PanelFrameOverlay';
import { ChangeRequestRegionOverlay } from '../components/desk/ChangeRequestRegionOverlay';
import { SplitPanelStrip } from '../components/desk/SplitPanelStrip';
import { ArtistPageBrief, ArtistPageRequests } from '../components/desk/ArtistPageBrief';
import { ArtistVisualConsistencyPanel } from '../components/desk/ArtistVisualConsistencyPanel';
import { ArtworkVersionStrip } from '../components/desk/ArtworkVersionStrip';
import {
  OPEN_FINDING_STATUSES,
  deviationMatchesPage,
} from '@/shared/features/script-review/reviewModel';
import type { VisualConsistencyReportDto } from '@/types/pipeline';
import { LetteringBalloonOverlay } from '@/shared/features/lettering/LetteringBalloonOverlay';
import { ArtworkPreviewDialog, type ArtworkPreview } from '../components/desk/ArtistDeskDialogs';
import { ArtistAiPageDrawer } from '../components/ArtistAiPageDrawer';
import type { ArtistAiPatchTarget } from '../components/ArtistAiPatchPanelSection';
import {
  canShowArtistAiPageButton,
  canShowArtistAiPatchButton,
  resolveArtistDeskStageKind,
} from '../components/artistAiPageMessages';
import { scriptPanelCounts } from '../lib/scriptPanelCounts';
import { useLetteringBalloons } from '@/shared/features/lettering/useLetteringBalloons';
import {
  buildCharacterLookup,
  buildChapterScriptLines,
  panelPageRefs,
  resolveScriptLines,
  sortPanelsByReadingOrder,
} from '@/shared/features/lettering/deskScript';
import { fetchPageArtworks, type FullPageArtwork } from '@/shared/features/lettering/pageArtworks';
import { useChapterLiveUpdates } from '@/shared/features/production-workspace/useChapterLiveUpdates';
import {
  DEFAULT_ARTIST_STAGES,
  DEFAULT_INITIAL_PAGES,
  buildArtistFocusStages,
  extractBibleVisualDetails,
  getArtistChapterBlockKey,
  getBibleCategoryTag,
  getDeterministicColor,
  isDeviationOnReplacedArtwork,
  localizeArtistStageLabel,
  mapBibleCategory,
  resolveArtworkVersionStripSlot,
  resolveDefaultArtworkUploadMode,
  resolvePanelOverlayDisplay,
  resolveStageKey,
  resolveVersionScope,
} from '../lib/artistDeskHelpers';
import {
  changeRequestMarksForPage,
  isOpenChangeRequest,
  resolveChangeRequestLocation,
} from '../utils/changeRequestLocation';
import { getStoredCurrentUserId } from '@/types/workspace';
import { normalizeWorkspaceRole, resolveReworkReasonDisplay } from '@/types';
import { useTranslation } from '@/lib/i18n';

/** Ảnh cả trang vừa chọn từ máy; ảnh tải từ máy chủ về thì đã lưu rồi. */
const isPendingSketch = (sketch: PageSketch) => sketch.imageUrl.startsWith('blob:');
const DIALOGUE_LAYER_KEY = 'pf.artist.showDialogue';

export type { PanelArtworkData };

export interface ArtistDeskViewProps {
  workspaceRole?: string | null;
  initialScriptLines?: ScriptLineItem[];
  initialBibleEntities?: BibleEntityItem[];
  initialSidebarTab?: CanvaSidebarTab;
}

async function readImageDimensions(file: File): Promise<{ width: number; height: number } | null> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = objectUrl;
    if (typeof image.decode === 'function') {
      await image.decode().catch(() => undefined);
    } else if (!image.complete) {
      return null;
    }
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    return width > 0 && height > 0 ? { width, height } : null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function formatAspectRatio(width: number, height: number): string {
  return (width / height)
    .toFixed(2)
    .replace(/\.00$/, '')
    .replace(/(\.\d)0$/, '$1');
}

function matchRequestedPage(
  pageList: readonly PageDto[],
  pageParam: string | null,
): PageDto | undefined {
  if (!pageParam) return undefined;
  if (isGuid(pageParam)) {
    const lower = pageParam.toLowerCase();
    return pageList.find((p) => p.id.toLowerCase() === lower);
  }
  if (/^\d+$/.test(pageParam)) {
    const num = Number(pageParam);
    return num > 0 ? pageList.find((p) => p.pageNumber === num) : undefined;
  }
  return undefined;
}

/**
 * Artist desk: script and bible reference on the left, a B5 manga sheet in the centre,
 * the page filmstrip along the bottom. Stage submission lives in the focus header.
 */
export const ArtistDeskView: React.FC<ArtistDeskViewProps> = ({
  workspaceRole,
  initialScriptLines,
  initialBibleEntities,
  initialSidebarTab,
}) => {
  const {
    workspaceId,
    seriesId,
    chapterId: chapterIdFromParam,
  } = useParams<{
    workspaceId?: string;
    seriesId?: string;
    chapterId?: string;
  }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { readOnly: writeForbidden, markForbidden } = useWriteAccess({
    scopeKey: chapterIdFromParam,
  });
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const confirm = useConfirm();
  const focusHeader = useFocusHeaderContext();
  const { t, lang } = useTranslation('pipeline');
  // Gán sau khi có hook bóng thoại (khai báo phía dưới); trả thông báo lỗi hoặc null nếu đủ chữ

  const normalizedDeskRole =
    normalizeWorkspaceRole(workspaceRole) ||
    (typeof window !== 'undefined'
      ? normalizeWorkspaceRole(localStorage.getItem('workspaceRole'))
      : null);
  const isLettererRole = normalizedDeskRole === 'LETTERER';
  const includeLettering =
    isLettererRole || normalizedDeskRole === 'EDITOR' || normalizedDeskRole === 'PRODUCER';

  const chapterIdFromUrl = chapterIdFromParam || searchParams.get('chapterId');
  const assignmentIdFromUrl = searchParams.get('assignmentId');
  const stageIdFromUrl = searchParams.get('stage') || searchParams.get('stageId');
  const pageParamFromUrl = searchParams.get('page')?.trim() || null;
  const pageParamRef = useRef<string | null>(pageParamFromUrl);
  pageParamRef.current = pageParamFromUrl;
  const appliedUrlPageKeyRef = useRef<string | null>(null);

  const [currentChapterId, setCurrentChapterId] = useState<string | null>(chapterIdFromUrl);
  const [chapters, setChapters] = useState<ChapterDto[]>([]);
  const [seriesTitle, setSeriesTitle] = useState<string | undefined>(undefined);
  const [isLoadingSeries, setIsLoadingSeries] = useState<boolean>(false);
  const [seriesLoadError, setSeriesLoadError] = useState<boolean>(false);
  const [pipelineStagesMeta, setPipelineStagesMeta] = useState<PipelineStageDto[]>([]);
  const [pages, setPages] = useState<PageDto[]>(DEFAULT_INITIAL_PAGES);
  const [loadedPagesChapterId, setLoadedPagesChapterId] = useState<string | null>(null);
  const [selectedPageId, setSelectedPageId] = useState<string | null>(DEFAULT_INITIAL_PAGES[0].id);

  // BC-03: trang đã duyệt thì không sửa thẳng. Editor/Producer có lối mở lại ngay ở màn duyệt trang; vai khác chỉ đọc lời nhắn.
  const canReopenPage = normalizedDeskRole === 'EDITOR' || normalizedDeskRole === 'PRODUCER';
  const notifyPageApproved = useCallback(
    (err: unknown, pageId?: string | null) => {
      const message =
        (err as { message?: string } | null)?.message || translate('errors.PAGE_APPROVED');
      const reviewChapterId = currentChapterId;
      toast.error(translate('errors.pageApproved.title'), message, {
        action:
          canReopenPage && workspaceId && seriesId && reviewChapterId
            ? {
                label: translate('errors.pageApproved.reopenAction'),
                onClick: () =>
                  navigate(
                    buildPageReviewUrl(workspaceId, seriesId, reviewChapterId, {
                      pageId: pageId ?? selectedPageId,
                    }),
                  ),
              }
            : undefined,
      });
    },
    [canReopenPage, currentChapterId, navigate, selectedPageId, seriesId, toast, workspaceId],
  );

  const refreshAwaitingReviewPage = useCallback(
    (_err?: unknown, targetPageId?: string | null) => {
      if (currentChapterId) {
        void assignmentService
          .getTaskGrid(currentChapterId)
          .then((refreshedGrid) => {
            if (refreshedGrid?.tasks) {
              setGridTasks(refreshedGrid.tasks.filter((t) => t.status !== 'Cancelled'));
            }
          })
          .catch(() => undefined);
      }
      const pid = targetPageId ?? selectedPageId;
      if (pid && isGuid(pid)) {
        void panelService
          .getPanelsByPage(pid)
          .then((freshPanels) => {
            setPanelsByPageId((prev) => ({ ...prev, [pid]: freshPanels }));
          })
          .catch(() => undefined);
      }
    },
    [currentChapterId, selectedPageId],
  );

  // UHC-C1: trang đang chờ duyệt thì chỉ báo và nạp lại trạng thái, không thử ghi lại.
  const notifyPageAwaitingReview = useCallback(
    (err: unknown, targetPageId?: string | null) => {
      toast.error(
        translate('errors.pageAwaitingReview.title'),
        translate('errors.PAGE_AWAITING_REVIEW'),
      );
      refreshAwaitingReviewPage(err, targetPageId);
    },
    [refreshAwaitingReviewPage, toast],
  );

  // Tiến độ công đoạn (Stage progression trên Header)
  const [artistStages, setArtistStages] = useState<FocusStageItem[]>(() =>
    includeLettering ? buildArtistFocusStages([], true) : DEFAULT_ARTIST_STAGES,
  );
  const [currentStageIndex, setCurrentStageIndex] = useState<number>(0);
  const [viewStageIndex, setViewStageIndex] = useState<number | null>(null);
  const [isStageFlowCompleted, setIsStageFlowCompleted] = useState<boolean>(false);
  const [isSubmittingStage, setIsSubmittingStage] = useState<boolean>(false);
  const [isBatchSubmitDrawerOpen, setIsBatchSubmitDrawerOpen] = useState<boolean>(false);
  const [isAiPageDrawerOpen, setIsAiPageDrawerOpen] = useState<boolean>(false);
  const [aiPatchTarget, setAiPatchTarget] = useState<ArtistAiPatchTarget | null>(null);
  const manualAiUploadInputRef = useRef<HTMLInputElement | null>(null);
  const [batchCandidateTasks, setBatchCandidateTasks] = useState<StageTaskDto[]>([]);
  const [selectedBatchTaskIds, setSelectedBatchTaskIds] = useState<string[]>([]);
  const [isWithdrawingStage, setIsWithdrawingStage] = useState<boolean>(false);
  const [gridTasks, setGridTasks] = useState<StageTaskDto[]>([]);
  // Lưới việc tải lỗi khác "chưa được giao việc" (TASK-98.12, N7)
  const [gridLoadFailed, setGridLoadFailed] = useState(false);
  const [gridReloadKey, setGridReloadKey] = useState(0);
  const [gridLotDeadlines, setGridLotDeadlines] = useState<Record<string, string | null>>({});
  const [gridStages, setGridStages] = useState<
    Array<{ id: string; name: string; allowedRole?: string | null; isEnabled?: boolean }>
  >([]);

  // Dữ liệu thực tế từ Backend cho Kịch bản & Hồ sơ truyện
  const [rawScriptLines, setRawScriptLines] = useState<ScriptLineItem[] | undefined>(
    initialScriptLines,
  );
  const [expectedPanelCounts, setExpectedPanelCounts] = useState<Record<number, number>>({});
  const [hasLoadedRealScript, setHasLoadedRealScript] = useState(false);
  const [panelsByPageId, setPanelsByPageId] = useState<Record<string, PanelDto[]>>({});
  const [persistedPanelsByPageId, setPersistedPanelsByPageId] = useState<
    Record<string, PanelDto[]>
  >({});
  const [panelPageMap, setPanelPageMap] = useState<
    Record<string, { pageId?: string; pageNumber: number; panelNumber: number }>
  >({});
  const [rawBibleEntries, setRawBibleEntries] = useState<BibleEntryDto[]>([]);
  const [hasLoadedRealBible, setHasLoadedRealBible] = useState(false);
  const [isLoadingScript, setIsLoadingScript] = useState(false);
  const [isLoadingBible, setIsLoadingBible] = useState(false);

  // Dữ liệu & trạng thái Mẫu Khung theo từng trang
  const [frameTemplates, setFrameTemplates] = useState<FrameTemplateDto[]>(DEFAULT_FRAME_TEMPLATES);
  const [activeTemplateByPageId, setActiveTemplateByPageId] = useState<Record<string, string>>({});
  const [isLoadingTemplates, setIsLoadingTemplates] = useState(false);
  const [isApplyingTemplate, setIsApplyingTemplate] = useState(false);
  const [templateError, setTemplateError] = useState<string | null>(null);

  // A saved layout may receive artwork; any layout edit makes the page dirty again.
  const [savedLayoutByPageId, setSavedLayoutByPageId] = useState<Record<string, boolean>>({});
  const savedLayoutsRef = useRef(savedLayoutByPageId);
  savedLayoutsRef.current = savedLayoutByPageId;
  const storedLayoutsRef = useRef(persistedPanelsByPageId);
  storedLayoutsRef.current = persistedPanelsByPageId;
  const [panelArtworksByPageId, setPanelArtworksByPageId] = useState<
    Record<string, Record<string, PanelArtworkData>>
  >({});
  const [stageArtworksByPageId, setStageArtworksByPageId] = useState<
    Record<string, AssetReferenceDto[]>
  >({});
  // Tranh công đoạn trước đang hiện làm nền khi công đoạn này chưa có tranh.
  const [inheritedArtworksByPageId, setInheritedArtworksByPageId] = useState<
    Record<string, AssetReferenceDto[]>
  >({});
  const [fullPageSketchesByPageId, setFullPageSketchesByPageId] = useState<
    Record<string, PageSketch>
  >({});
  const [isDetectingPanels, setIsDetectingPanels] = useState(false);
  /** Ảnh cả trang mà lần tách khung gần nhất thất bại; đổi ảnh thì hết hiệu lực. */
  const [splitErrorImageUrl, setSplitErrorImageUrl] = useState<string | null>(null);
  const [orphanedArtworksByPageId, setOrphanedArtworksByPageId] = useState<
    Record<string, PanelArtworkData[]>
  >({});
  const [previewArtwork, setPreviewArtwork] = useState<ArtworkPreview | null>(null);
  const [originalLang, setOriginalLang] = useState<string>('vi');
  const [artistReadingDirection, setArtistReadingDirection] = useState<ReadingDirection>('rtl');
  const isRTL = artistReadingDirection === 'rtl';
  const [manuallyEditedByPageId, setManuallyEditedByPageId] = useState<Record<string, boolean>>({});
  const manuallyEditedPagesRef = useRef<Record<string, boolean>>({});
  const setPageManuallyEdited = useCallback((pageId: string, edited: boolean) => {
    manuallyEditedPagesRef.current = { ...manuallyEditedPagesRef.current, [pageId]: edited };
    setManuallyEditedByPageId((prev) =>
      prev[pageId] === edited ? prev : { ...prev, [pageId]: edited },
    );
  }, []);

  const [selectedPanelId, setSelectedPanelId] = useState<string | null>(null);
  const [artworkUploadModeByPageId, setArtworkUploadModeByPageId] = useState<
    Record<string, 'page' | 'panel'>
  >({});
  const [uploadingPanelId, setUploadingPanelId] = useState<string | null>(null);
  const [pendingAutoSplit, setPendingAutoSplit] = useState<{
    pageId: string;
    imageUrl: string;
    replaceConfirmed: boolean;
  } | null>(null);
  const handleSelectPanelById = useCallback((panelId: string | null) => {
    setSelectedPanelId(panelId);
  }, []);
  // Mỗi lần chỉ mở một panel phụ: chọn khung trên canvas thì nhường chỗ cho inspector khung.
  const handleCanvasSelectPanel = useCallback((panelId: string | null) => {
    setSelectedPanelId(panelId);
    if (panelId) {
      setActiveSidebarTab('pages');
      setIsSidebarDrawerOpen(true);
    }
  }, []);

  // TASK-429: Phím Esc bỏ chọn khung hiện tại (bỏ qua khi đang gõ input/textarea/IME hoặc khi có dialog đang mở)
  useEffect(() => {
    if (!selectedPanelId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      handleSelectPanelById(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedPanelId, handleSelectPanelById]);

  const tabFromUrl = searchParams.get('tab') as CanvaSidebarTab | null;
  const requestedTab = initialSidebarTab || tabFromUrl;
  const defaultTab = requestedTab === 'lettering' ? 'script' : requestedTab || 'pages';

  const [activeSidebarTab, setActiveSidebarTab] = useState<CanvaSidebarTab | undefined>(defaultTab);
  const [isSidebarDrawerOpen, setIsSidebarDrawerOpen] = useState<boolean | undefined>(true);

  // Yêu cầu chỉnh sửa công đoạn (Sidetab Change Requests)
  const [changeRequests, setChangeRequests] = useState<ChangeRequestDto[]>([]);
  const [focusedChangeRequestId, setFocusedChangeRequestId] = useState<string | null>(null);
  const [isLoadingChangeRequests, setIsLoadingChangeRequests] = useState(false);
  const [isResolvingChangeRequest, setIsResolvingChangeRequest] = useState(false);

  // Lịch sử phiên bản trang (Page History Drawer)
  const [pageHistory, setPageHistory] = useState<PageHistoryDto | null>(null);
  const [isLoadingPageHistory, setIsLoadingPageHistory] = useState(false);
  const [isLoadingMorePageHistory, setIsLoadingMorePageHistory] = useState(false);
  const [isRestoringVersion, setIsRestoringVersion] = useState(false);

  // Điều khiển thanh trang & khung vẽ
  // Lớp bóng thoại (việc của Letterer) mặc định mờ để không che nét vẽ; lựa chọn được nhớ lại.
  const [showDialogue, setShowDialogue] = useState(() => {
    try {
      return localStorage.getItem(DIALOGUE_LAYER_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const toggleDialogue = useCallback(() => {
    setShowDialogue((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(DIALOGUE_LAYER_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  // 100% = trang vừa khung canvas; đổi trang thì về lại vừa khung.
  const [zoomScale, setZoomScale] = useState(1.0);
  useEffect(() => {
    setZoomScale(1.0);
  }, [selectedPageId]);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Phím tắt phóng to thu nhỏ (+, -, 0) và Ctrl+Wheel
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Bỏ qua khi đang gõ vào ô nhập liệu
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        setZoomScale((prev) => Math.min(4.0, Math.round((prev + 0.1) * 10) / 10));
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        setZoomScale((prev) => Math.max(0.3, Math.round((prev - 0.1) * 10) / 10));
      } else if (e.key === '0') {
        e.preventDefault();
        setZoomScale(1.0);
      }
    };

    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.1 : -0.1;
        setZoomScale((prev) => {
          const next = Math.round((prev + delta) * 10) / 10;
          return Math.min(4.0, Math.max(0.3, next));
        });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    const container = containerRef.current;
    if (container) {
      container.addEventListener('wheel', handleWheel, { passive: false });
    }

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (container) {
        container.removeEventListener('wheel', handleWheel);
      }
    };
  }, []);

  // Đồng bộ chapterId khi URL thay đổi từ bên ngoài
  useEffect(() => {
    if (chapterIdFromUrl && chapterIdFromUrl !== currentChapterId) {
      setCurrentChapterId(chapterIdFromUrl);
      setIsStageFlowCompleted(false);
      setCurrentStageIndex(0);
    }
  }, [chapterIdFromUrl, currentChapterId]);

  useEffect(() => {
    if (!pageParamFromUrl) {
      appliedUrlPageKeyRef.current = null;
      return;
    }
    if (currentChapterId && loadedPagesChapterId !== currentChapterId) return;
    const urlPageKey = `${currentChapterId ?? ''}|${pageParamFromUrl}`;
    if (appliedUrlPageKeyRef.current === urlPageKey) return;
    appliedUrlPageKeyRef.current = urlPageKey;
    const matched = matchRequestedPage(pages, pageParamFromUrl);
    if (matched) {
      setSelectedPageId(matched.id);
      handleSelectPanelById(null);
    }
  }, [pageParamFromUrl, currentChapterId, loadedPagesChapterId, pages, handleSelectPanelById]);

  // Nạp các công đoạn sản xuất dành cho Họa sĩ từ quy trình bộ truyện
  useEffect(() => {
    let alive = true;
    if (!seriesId || !pipelineService?.getSeriesPipeline) return;

    pipelineService
      .getSeriesPipeline(seriesId)
      .then((pipeline) => {
        if (!alive || !Array.isArray(pipeline?.stages)) return;
        setPipelineStagesMeta(pipeline.stages);
        setArtistStages(buildArtistFocusStages(pipeline.stages, includeLettering));
      })
      .catch(() => {
        // Giữ bộ công đoạn mặc định nếu chưa kết nối quy trình
      });

    return () => {
      alive = false;
    };
  }, [seriesId, includeLettering]);

  const [liveRevision, setLiveRevision] = useState(0);
  // Nạp công việc phân công của chương để đồng bộ công đoạn đang thực hiện (Lưới V3)
  useEffect(() => {
    let alive = true;
    if (stageIdFromUrl) {
      const explicitIdx = artistStages.findIndex((s) => s.id === stageIdFromUrl);
      if (explicitIdx >= 0) {
        setCurrentStageIndex(explicitIdx);
        setIsStageFlowCompleted(false);
      }
    }

    if (!currentChapterId) {
      setGridTasks([]);
      return;
    }

    (async () => {
      try {
        if (typeof assignmentService?.getTaskGrid === 'function') {
          const grid = await assignmentService.getTaskGrid(currentChapterId).catch(() => undefined);
          if (alive) setGridLoadFailed(grid === undefined);
          if (grid === undefined) return;
          const fetchedGridTasks = (grid?.tasks ?? []).filter((t) => t.status !== 'Cancelled');
          if (alive) {
            setGridStages(grid?.stages ?? []);
            setGridLotDeadlines(
              Object.fromEntries((grid?.lots ?? []).map((lot) => [lot.id, lot.dueDate ?? null])),
            );
          }
          if (alive && fetchedGridTasks.length > 0) {
            setGridTasks(fetchedGridTasks);
            if (stageIdFromUrl && artistStages.some((s) => s.id === stageIdFromUrl)) return;

            if (assignmentIdFromUrl) {
              const targetCell = fetchedGridTasks.find((t) => t.id === assignmentIdFromUrl);
              if (targetCell) {
                const idx = artistStages.findIndex((s) => s.id === targetCell.pipelineStageId);
                if (idx >= 0) {
                  setCurrentStageIndex(idx);
                  setIsStageFlowCompleted(false);
                  return;
                }
              }
            }

            const stageIds = new Set(artistStages.map((s) => s.id));
            const me = getStoredCurrentUserId();
            const resolved = resolveArtistStageFromGrid(fetchedGridTasks, artistStages, me);
            if (resolved) {
              setCurrentStageIndex(resolved.index);
              setIsStageFlowCompleted(resolved.completed);
            }
            return;
          }
          if (alive) {
            setGridTasks([]);
          }
        }
      } catch {
        // Bỏ qua nếu API phân công chưa sẵn sàng
      }
    })();

    return () => {
      alive = false;
    };
  }, [
    currentChapterId,
    assignmentIdFromUrl,
    stageIdFromUrl,
    artistStages,
    liveRevision,
    gridReloadKey,
  ]);

  const isFallbackStageId = (id?: string | null): boolean =>
    !id ||
    id === 'stage-pencil' ||
    id === 'stage-ink' ||
    id === 'stage-color' ||
    id === 'stage-letter';

  // Tải danh sách tranh đã lưu trên R2 cho từng trang: nhóm theo panelId, lấy version mới nhất và xin link xem ảnh
  const loadPageArtworks = useCallback(
    async (
      chapId: string,
      pageList: PageDto[],
      stageId?: string,
      currentPanelsByPage?: Record<string, PanelDto[]>,
    ) => {
      if (
        !chapId ||
        !pageList.length ||
        !artworkService?.getArtworks ||
        !artworkService?.getArtworkAccessLink
      ) {
        return;
      }

      try {
        const pageArtworkResults = await Promise.all(
          pageList.map((pg) =>
            fetchPageArtworks(chapId, pg, stageId, currentPanelsByPage?.[pg.id] || []),
          ),
        );

        const nextArtworksByPageId: Record<string, Record<string, PanelArtworkData>> = {};
        const nextFullPageSketches: Record<string, FullPageArtwork> = {};
        pageArtworkResults.forEach(({ pageId, fullPage, panelArtworks }) => {
          if (fullPage) nextFullPageSketches[pageId] = fullPage;
          if (Object.keys(panelArtworks).length > 0) nextArtworksByPageId[pageId] = panelArtworks;
        });

        setInheritedArtworksByPageId((prev) => ({
          ...prev,
          ...Object.fromEntries(pageArtworkResults.map((r) => [r.pageId, r.inheritedArtworks])),
        }));
        setStageArtworksByPageId((prev) => {
          const next = { ...prev };
          pageArtworkResults.forEach(({ pageId, stageArtworks }) => {
            next[pageId] = stageArtworks;
          });
          return next;
        });

        setPanelArtworksByPageId((prev) => {
          const next = { ...prev };
          pageList.forEach((pg) => {
            const pendingUploads = Object.fromEntries(
              Object.entries(prev[pg.id] ?? {}).filter(([, artwork]) => artwork.pendingUpload),
            );
            next[pg.id] = { ...nextArtworksByPageId[pg.id], ...pendingUploads };
          });
          return next;
        });

        setFullPageSketchesByPageId((prev) => {
          const next = { ...prev };
          pageList.forEach((pg) => {
            if (nextFullPageSketches[pg.id]) {
              next[pg.id] = nextFullPageSketches[pg.id];
            } else if (!next[pg.id]?.imageUrl?.startsWith('blob:')) {
              delete next[pg.id];
            }
          });
          return next;
        });
      } catch {
        // Giữ trạng thái hiện tại nếu có lỗi
      }
    },
    [],
  );

  // Tải danh sách trang từ API backend nếu có chapterId + ánh xạ panel -> trang để đồng bộ kịch bản
  const loadPages = useCallback(
    async (chapId: string, targetStageId?: string, background = false) => {
      try {
        const fetched = await pageService.getPagesByChapter(chapId);
        if (background && currentChapterIdRef.current !== chapId) return;
        if (Array.isArray(fetched) && (fetched.length > 0 || background)) {
          const sortedPages = [...fetched].sort((a, b) => a.pageNumber - b.pageNumber);
          setPages(sortedPages);
          setLoadedPagesChapterId(chapId);
          const requestedPageParam = pageParamRef.current;
          const urlPageKey = requestedPageParam ? `${chapId}|${requestedPageParam}` : null;
          const shouldApplyUrlPage = Boolean(
            urlPageKey && appliedUrlPageKeyRef.current !== urlPageKey,
          );
          const matchedFromUrl = shouldApplyUrlPage
            ? matchRequestedPage(sortedPages, requestedPageParam)
            : undefined;
          if (urlPageKey && shouldApplyUrlPage) {
            appliedUrlPageKeyRef.current = urlPageKey;
          }
          setSelectedPageId((prev) => {
            if (matchedFromUrl) return matchedFromUrl.id;
            return sortedPages.some((p) => p.id === prev) ? prev : (sortedPages[0]?.id ?? null);
          });

          // Tải danh sách khung của từng trang để đồng bộ chính xác dòng kịch bản thuộc về trang & khung nào
          let resolvedPanelsByPage: Record<string, PanelDto[]> = {};
          if (panelService?.getPanelsByPage) {
            const panelResults = await Promise.all(
              sortedPages.map((pg) =>
                panelService
                  .getPanelsByPage(pg.id)
                  .then((panels) => ({
                    pageId: pg.id,
                    pageNumber: pg.pageNumber,
                    panels: sortPanelsByReadingOrder(panels || []),
                  }))
                  .catch(() => ({ pageId: pg.id, pageNumber: pg.pageNumber, panels: null })),
              ),
            );
            if (background && currentChapterIdRef.current !== chapId) return;
            const nextMap: Record<
              string,
              { pageId: string; pageNumber: number; panelNumber: number }
            > = {};
            const nextPanelsByPage: Record<string, PanelDto[]> = {};
            const backendSavedMap: Record<string, boolean> = {};
            panelResults.forEach(({ pageId, pageNumber, panels }) => {
              if (panels && (panels.length > 0 || background)) {
                nextPanelsByPage[pageId] = panels;
                backendSavedMap[pageId] = panels.length > 0;
                Object.assign(nextMap, panelPageRefs(pageId, pageNumber, panels));
              }
            });
            resolvedPanelsByPage = nextPanelsByPage;
            const livePanels = background
              ? Object.fromEntries(
                  Object.entries(nextPanelsByPage).filter(
                    ([pageId]) =>
                      savedLayoutsRef.current[pageId] !== false ||
                      storedLayoutsRef.current[pageId] === panelsByPageIdRef.current[pageId],
                  ),
                )
              : nextPanelsByPage;
            setPanelsByPageId((prev) => ({ ...prev, ...livePanels }));
            setPersistedPanelsByPageId((prev) => ({ ...prev, ...nextPanelsByPage }));
            setPanelPageMap((prev) => {
              if (!background) return { ...prev, ...nextMap };
              const kept = Object.fromEntries(
                Object.entries(prev).filter(([, reference]) => !(reference.pageId in livePanels)),
              );
              const refreshed = Object.fromEntries(
                Object.entries(nextMap).filter(([, reference]) => reference.pageId in livePanels),
              );
              return { ...kept, ...refreshed };
            });
            setSavedLayoutByPageId((prev) => {
              if (!background) return { ...prev, ...backendSavedMap };
              return {
                ...prev,
                ...Object.fromEntries(
                  Object.entries(backendSavedMap).filter(([pageId]) => pageId in livePanels),
                ),
              };
            });
          }

          // Tải danh sách tranh đã lưu trên R2 cho các trang
          const currentStage = artistStages[currentStageIndex];
          const effectiveStageId =
            targetStageId !== undefined
              ? targetStageId
              : currentStage?.id && !isFallbackStageId(currentStage.id)
                ? currentStage.id
                : undefined;
          await loadPageArtworks(chapId, sortedPages, effectiveStageId, resolvedPanelsByPage);
        }
      } catch {
        // Giữ trang mặc định nếu chưa kết nối hoặc có lỗi
      }
    },
    [artistStages, currentStageIndex, loadPageArtworks],
  );

  const loadScriptLines = useCallback(
    async (chapId: string) => {
      const chapter = chapters.find((item) => item.id === chapId);
      if (!chapter) return;
      setIsLoadingScript(true);
      try {
        const lines = await readMemberScriptLines(chapter);
        if (Array.isArray(lines)) {
          setRawScriptLines(buildChapterScriptLines(lines));
          setHasLoadedRealScript(true);
        }
      } catch {
        // Giữ fallback mặc định trong ArtistCanvaSidebar nếu offline/chưa kết nối backend
      } finally {
        setIsLoadingScript(false);
      }
    },
    [chapters],
  );

  // Tải dữ liệu Hồ sơ truyện thực tế của bộ truyện
  const loadBibleEntities = useCallback(async (sId: string) => {
    if (!bibleService?.getSeriesBible) return;
    setIsLoadingBible(true);
    try {
      const bibleData = await bibleService.getSeriesBible(sId);
      if (bibleData?.name) {
        setSeriesTitle((prev) => prev || bibleData.name);
      }
      if (Array.isArray(bibleData?.entries)) {
        setRawBibleEntries(bibleData.entries);
        setHasLoadedRealBible(true);
      }
    } catch {
      // Giữ fallback mặc định trong ArtistCanvaSidebar nếu offline/chưa kết nối backend
    } finally {
      setIsLoadingBible(false);
    }
  }, []);

  // Tải danh sách Yêu cầu chỉnh sửa của chương
  const loadChangeRequests = useCallback(async (chapId: string) => {
    if (!assignmentService?.getChangeRequests) return;
    setIsLoadingChangeRequests(true);
    try {
      const list = await assignmentService.getChangeRequests(chapId);
      setChangeRequests(list || []);
    } catch {
      setChangeRequests([]);
    } finally {
      setIsLoadingChangeRequests(false);
    }
  }, []);

  // Tải lịch sử phiên bản của trang được chọn
  const loadPageHistory = useCallback(async (pgId: string) => {
    if (!pageService?.getPageHistory || !isGuid(pgId)) {
      setPageHistory(null);
      return;
    }
    setIsLoadingPageHistory(true);
    try {
      const history = await pageService.getPageHistory(pgId);
      setPageHistory(history || null);
    } catch {
      setPageHistory(null);
    } finally {
      setIsLoadingPageHistory(false);
    }
  }, []);

  const loadMorePageHistory = useCallback(async () => {
    if (!pageHistory || pageHistory.items.length >= pageHistory.totalCount) return;
    setIsLoadingMorePageHistory(true);
    try {
      const next = await pageService.getPageHistory(
        pageHistory.pageId,
        pageHistory.page + 1,
        pageHistory.pageSize,
      );
      setPageHistory((prev) => {
        if (!prev || prev.pageId !== next.pageId) return prev;
        // Sự kiện mới ghi giữa hai lần tải đẩy các dòng cũ sang trang sau, nên bỏ version đã có.
        const seen = new Set(prev.items.map((item) => item.version));
        return {
          ...next,
          items: [...prev.items, ...next.items.filter((i) => !seen.has(i.version))],
        };
      });
    } catch (err: any) {
      toast.error(t('artist.canvaSidebar.historyLoadMoreError'), err?.message);
    } finally {
      setIsLoadingMorePageHistory(false);
    }
  }, [pageHistory, toast, t]);

  // Xử lý Họa sĩ báo đã sửa Change Request
  const handleResolveChangeRequest = useCallback(
    async (changeRequestId: string, note?: string) => {
      if (!currentChapterId || !assignmentService?.resolveChangeRequest) return;
      setIsResolvingChangeRequest(true);
      try {
        await assignmentService.resolveChangeRequest(currentChapterId, changeRequestId, note);
        toast.success(
          t('artist.deskView.resolveCrSuccessTitle'),
          t('artist.deskView.resolveCrSuccessDesc'),
        );
        loadChangeRequests(currentChapterId);
      } catch (err: any) {
        toast.error(
          t('artist.deskView.resolveCrErrorTitle'),
          err?.message || t('artist.deskView.retryLater'),
        );
      } finally {
        setIsResolvingChangeRequest(false);
      }
    },
    [currentChapterId, toast, loadChangeRequests, t],
  );

  // Điều hướng xem vị trí yêu cầu chỉnh sửa (nhảy đến trang và khung tương ứng)
  const handleNavigateToChangeRequestTarget = useCallback(
    (cr: ChangeRequestDto) => {
      if (!cr) return;
      const loc = resolveChangeRequestLocation(cr, panelsByPageId);
      if (loc && loc.pageId) {
        setSelectedPageId(loc.pageId);
        setFocusedChangeRequestId(cr.id);
        const pNum = loc.panelId ? panelPageMap[loc.panelId]?.panelNumber : undefined;
        toast.info(
          t('artist.deskView.navCrSuccessTitle'),
          pNum
            ? t('artist.deskView.navCrPanelDesc', { panel: pNum })
            : cr.description?.slice(0, 80) || '',
        );
        return;
      }

      toast.info(
        t('artist.deskView.navCrInfoTitle'),
        cr.description?.slice(0, 80) || t('artist.deskView.navCrInfoFallback'),
      );
    },
    [panelsByPageId, panelPageMap, toast, t],
  );

  // Khôi phục trang về một phiên bản cũ trong lịch sử
  const handleRestoreVersion = useCallback(
    async (version: number) => {
      const targetPage = pages.find((p) => p.id === selectedPageId) || pages[0] || null;
      if (!targetPage || !pageService?.restorePageVersion || !pageHistory) return;
      setIsRestoringVersion(true);
      try {
        await pageService.restorePageVersion(targetPage.id, version, pageHistory.currentVersion);
        toast.success(
          t('artist.deskView.restoreSuccessTitle'),
          t('artist.deskView.restoreSuccessDesc', { page: targetPage.pageNumber, version }),
        );
        if (currentChapterId) {
          await loadPages(currentChapterId);
        }
        await loadPageHistory(targetPage.id);
      } catch (err: any) {
        toast.error(
          t('artist.deskView.restoreErrorTitle'),
          err?.message || t('artist.deskView.retryLater'),
        );
      } finally {
        setIsRestoringVersion(false);
      }
    },
    [pages, selectedPageId, pageHistory, currentChapterId, loadPages, loadPageHistory, toast, t],
  );

  const currentChapterIdRef = useRef<string | null>(currentChapterId);
  useEffect(() => {
    currentChapterIdRef.current = currentChapterId;
  }, [currentChapterId]);

  // Tải thông tin Bộ truyện & danh sách Chương (tự động chọn chương đầu tiên nếu URL chưa có chapterId)
  useEffect(() => {
    let alive = true;
    if (!seriesId) return;

    if (seriesService?.getSeriesById) {
      setIsLoadingSeries(true);
      setSeriesLoadError(false);
      seriesService
        .getSeriesById(seriesId)
        .then((ser) => {
          if (alive && ser) {
            if (ser.title) setSeriesTitle(ser.title);
            if (ser.originalLanguage) {
              setOriginalLang(ser.originalLanguage);
            }
            setArtistReadingDirection(resolveArtistReadingDirection(ser.readingDirection));
          }
        })
        .catch(() => {
          if (alive) setSeriesLoadError(true);
        })
        .finally(() => {
          if (alive) setIsLoadingSeries(false);
        });
    }

    if (chapterService?.getChaptersBySeries) {
      fetchAllChapters(seriesId)
        .then((items) => {
          if (!alive) return;
          const sortedChapters = [...items].sort((a, b) => a.chapterNumber - b.chapterNumber);
          setChapters(sortedChapters);
          if (!currentChapterIdRef.current && sortedChapters.length > 0) {
            const firstId = sortedChapters[0].id;
            setCurrentChapterId(firstId);
            setSearchParams(
              (prev) => {
                const next = new URLSearchParams(prev);
                next.set('chapterId', firstId);
                return next;
              },
              { replace: true },
            );
          }
        })
        .catch(() => {});
    }

    return () => {
      alive = false;
    };
  }, [seriesId, setSearchParams]);

  useEffect(() => {
    const chapter = chapters.find((c) => c.id === currentChapterId);
    const frozenVersionId = chapter?.frozenScriptVersionId;
    if (!currentChapterId || !frozenVersionId) {
      setExpectedPanelCounts({});
      return;
    }
    let alive = true;
    chapterService
      .getScriptVersion(currentChapterId, frozenVersionId)
      .then((ver) => {
        if (!alive) return;
        setExpectedPanelCounts(scriptPanelCounts(ver));
      })
      .catch(() => {
        if (alive) setExpectedPanelCounts({});
      });
    return () => {
      alive = false;
    };
  }, [currentChapterId, chapters]);

  const panelCountsByPageId = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const [pageId, panels] of Object.entries(panelsByPageId)) {
      counts[pageId] = panels.length;
    }
    return counts;
  }, [panelsByPageId]);

  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const panelsByPageIdRef = useRef(panelsByPageId);
  panelsByPageIdRef.current = panelsByPageId;

  useEffect(() => {
    if (currentChapterId) {
      loadPages(currentChapterId);
      loadScriptLines(currentChapterId);
      loadChangeRequests(currentChapterId);
    }
  }, [currentChapterId, loadPages, loadScriptLines, loadChangeRequests]);

  useChapterLiveUpdates(currentChapterId, () => {
    if (!currentChapterId) return;
    setLiveRevision((revision) => revision + 1);
    void loadPages(currentChapterId, undefined, true);
    void loadScriptLines(currentChapterId);
    void loadChangeRequests(currentChapterId);
  });

  const activeStageIndex = viewStageIndex !== null ? viewStageIndex : currentStageIndex;
  const isViewingPreviousStage = viewStageIndex !== null && viewStageIndex !== currentStageIndex;
  // Mở bàn vẽ thẳng vào Ink/Color từ link công việc: công đoạn trước chỉ hiện "xong" khi ô của trang đang chọn đã được Editor duyệt.
  const headerStages = useMemo(
    () =>
      artistStages.map((stage, idx) => {
        if (idx >= currentStageIndex) return stage;
        const cells = gridTasks.filter(
          (t) =>
            t.pipelineStageId === stage.id &&
            t.status !== 'Cancelled' &&
            (!t.pageId || t.pageId === selectedPageId),
        );
        if (cells.length === 0) return stage;
        return { ...stage, completed: cells.every((t) => t.status === 'Approved') };
      }),
    [artistStages, currentStageIndex, gridTasks, selectedPageId],
  );
  const currentStage = artistStages[activeStageIndex];
  const currentStageId =
    currentStage?.id && !isFallbackStageId(currentStage.id) ? currentStage.id : undefined;

  const isInkOrColorStage = useMemo(() => {
    if (isStageFlowCompleted) return false;
    if (currentStage?.key === 'ink' || currentStage?.key === 'color') return true;
    const stageId = stageIdFromUrl || currentStage?.id;
    if (!stageId) return false;
    if (/ink|color|colour|mực|màu/i.test(stageId)) return true;
    const matchedGridStage = gridStages.find((s) => s.id === stageId);
    if (matchedGridStage) {
      const kind = getArtistStageKind({
        name: matchedGridStage.name,
        slug: matchedGridStage.name.toLowerCase(),
        allowedRole: matchedGridStage.allowedRole,
      });
      if (kind === 'ink' || kind === 'color') return true;
    }
    return false;
  }, [isStageFlowCompleted, currentStage, stageIdFromUrl, gridStages]);

  useEffect(() => {
    if (isInkOrColorStage && activeSidebarTab === 'templates') {
      setActiveSidebarTab('script');
    }
  }, [isInkOrColorStage, activeSidebarTab]);

  // Tìm trang hiện tại đang được chọn
  const selectedPage = pages.find((p) => p.id === selectedPageId) || pages[0] || null;
  const selectedPageIdRef = useRef<string | null>(null);
  selectedPageIdRef.current = selectedPage?.id ?? null;
  const currentStageIdRef = useRef<string | undefined>(currentStageId);
  currentStageIdRef.current = currentStageId;

  const lastStageKeyRef = useRef<string | undefined>(`${activeStageIndex}:${currentStageId}`);
  useEffect(() => {
    const key = `${activeStageIndex}:${currentStageId}`;
    if (currentChapterId && pagesRef.current.length > 0) {
      if (lastStageKeyRef.current !== key) {
        lastStageKeyRef.current = key;
        loadPageArtworks(
          currentChapterId,
          pagesRef.current,
          currentStageId,
          panelsByPageIdRef.current,
        );
      }
    } else {
      lastStageKeyRef.current = key;
    }
  }, [currentChapterId, activeStageIndex, currentStageId, loadPageArtworks]);

  useEffect(() => {
    if (selectedPageId) {
      loadPageHistory(selectedPageId);
    }
  }, [selectedPageId, loadPageHistory]);

  useEffect(() => {
    if (seriesId) {
      loadBibleEntities(seriesId);
    }
  }, [seriesId, loadBibleEntities]);

  // Tải danh sách Mẫu Khung (Frame Templates) từ Workspace (fallback sang mẫu dựng sẵn khi offline)
  useEffect(() => {
    let alive = true;
    if (!workspaceId || !frameTemplateService?.getFrameTemplates) return;
    setIsLoadingTemplates(true);
    frameTemplateService
      .getFrameTemplates(workspaceId)
      .then((data) => {
        if (!alive) return;
        if (Array.isArray(data) && data.length > 0) {
          setFrameTemplates(data);
        }
      })
      .catch(() => {
        // Giữ DEFAULT_FRAME_TEMPLATES khi chưa kết nối backend
      })
      .finally(() => {
        if (alive) setIsLoadingTemplates(false);
      });
    return () => {
      alive = false;
    };
  }, [workspaceId]);

  // Chuyển đổi ChapterDto đang chọn -> tiêu đề chương hiển thị trên Header & Sidebar Kịch bản
  const activeChapter = useMemo(
    () => chapters.find((c) => c.id === currentChapterId) || null,
    [chapters, currentChapterId],
  );
  const activeChapterTitle = useMemo(() => {
    if (!activeChapter) return undefined;
    return formatChapterLabel(activeChapter.chapterNumber, activeChapter.title);
  }, [activeChapter]);

  const handleSelectChapter = useCallback(
    (chapId: string) => {
      setCurrentChapterId(chapId);
      setCurrentStageIndex(0);
      setIsStageFlowCompleted(false);

      if (chapterIdFromParam && workspaceId && seriesId) {
        const nextSearch = new URLSearchParams(searchParams);
        nextSearch.delete('chapterId');
        nextSearch.delete('page');
        const qs = nextSearch.toString();
        navigate(
          `/workspaces/${workspaceId}/series/${seriesId}/chapters/${chapId}/artist${qs ? `?${qs}` : ''}`,
        );
      } else {
        setSearchParams((prev) => {
          const next = new URLSearchParams(prev);
          next.set('chapterId', chapId);
          next.delete('page');
          return next;
        });
      }
    },
    [chapterIdFromParam, workspaceId, seriesId, searchParams, navigate, setSearchParams],
  );

  // Xử lý bấm Nộp (Submit) trên Header để hoàn tất và chuyển sang công đoạn tiếp theo
  const handleSubmitStage = useCallback(async () => {
    if (isSubmittingStage || isStageFlowCompleted || artistStages.length === 0) return;

    const currentStage = artistStages[currentStageIndex];
    if (!currentStage || currentStage.key === 'lettering') return;

    if (!currentChapterId) {
      toast.warning(
        t('artist.deskView.cannotSubmitStageTitle'),
        t('artist.deskView.noAssignmentForStageDesc', {
          stage: workStageLabel(currentStage.label),
        }),
      );
      return;
    }

    setIsSubmittingStage(true);
    try {
      let handledViaGrid = false;
      let submittedPageViaGrid = false;
      if (typeof assignmentService?.getTaskGrid === 'function') {
        const grid = await assignmentService.getTaskGrid(currentChapterId).catch(() => null);
        const latestGridTasks = (grid?.tasks ?? []).filter((t) => t.status !== 'Cancelled');
        if (latestGridTasks.length > 0) {
          handledViaGrid = true;
          setGridTasks(latestGridTasks);
          const me = getStoredCurrentUserId();

          // Kiểm tra xem người dùng có từ 2 trang trở lên đủ điều kiện nộp trong cùng công đoạn không.
          // Ô còn chờ công đoạn trước được duyệt thì không nộp được, nên không đưa vào danh sách.
          const userSubmittableCells = latestGridTasks.filter(
            (t) =>
              t.pipelineStageId === currentStage.id &&
              Boolean(t.pageId) &&
              (!me || !t.assigneeUserId || t.assigneeUserId === me) &&
              (t.status === 'Assigned' ||
                t.status === 'InProgress' ||
                t.status === 'ReworkRequired') &&
              !isWaitingForPreviousStage(t),
          );

          if (userSubmittableCells.length >= 2) {
            setBatchCandidateTasks(userSubmittableCells);
            setSelectedBatchTaskIds(userSubmittableCells.map((c) => c.id));
            setIsBatchSubmitDrawerOpen(true);
            return;
          }

          const targetCell =
            latestGridTasks.find(
              (t) =>
                t.pipelineStageId === currentStage.id &&
                (!me || !t.assigneeUserId || t.assigneeUserId === me) &&
                ((selectedPageId && t.pageId === selectedPageId) || !t.pageId) &&
                (t.status === 'Assigned' ||
                  t.status === 'InProgress' ||
                  t.status === 'ReworkRequired'),
            ) ||
            (assignmentIdFromUrl
              ? latestGridTasks.find(
                  (t) => t.id === assignmentIdFromUrl && t.pipelineStageId === currentStage.id,
                )
              : undefined);

          if (!targetCell) {
            toast.warning(
              t('artist.deskView.cannotSubmitStageTitle'),
              t('artist.deskView.noAssignmentForStageDesc', {
                stage: workStageLabel(currentStage.label),
              }),
            );
            return;
          }
          if (isWaitingForPreviousStage(targetCell)) {
            toast.warning(
              t('artist.deskView.cannotSubmitStageTitle'),
              t('artist.deskView.waitingPreviousStageDesc', {
                stage: workStageLabel(currentStage.label),
              }),
            );
            return;
          }
          submittedPageViaGrid = Boolean(targetCell.pageId);

          try {
            if (
              needsStartBeforeSubmit(targetCell) &&
              typeof assignmentService.startStageTask === 'function'
            ) {
              const started = await assignmentService.startStageTask(
                currentChapterId,
                targetCell.id,
              );
              if (started) {
                setGridTasks((prev) =>
                  prev.map((t) => (t.id === targetCell.id ? { ...t, ...started, id: t.id } : t)),
                );
              }
            }
            if (typeof assignmentService.submitStageTasks === 'function') {
              // A lot may contain multiple pages; only submit the page currently being edited.
              const taskIdsToSubmit = [targetCell.id];
              const submittedCells = await assignmentService.submitStageTasks(
                currentChapterId,
                taskIdsToSubmit,
              );
              if (
                Array.isArray(submittedCells) &&
                submittedCells.length > 0 &&
                !submittedCells.some((c) => c.status === 'Approved')
              ) {
                const byId = new Map(
                  submittedCells.map((c, idx) => [
                    c.id || taskIdsToSubmit[idx] || targetCell.id,
                    c,
                  ]),
                );
                setGridTasks((prev) =>
                  prev.map((t) => {
                    const patch = byId.get(t.id);
                    return patch
                      ? {
                          ...t,
                          ...patch,
                          id: t.id,
                          status: patch.status ?? 'Submitted',
                          reopenReason: patch.reopenReason ?? null,
                        }
                      : t;
                  }),
                );
              } else {
                const refreshedGrid = await assignmentService
                  .getTaskGrid(currentChapterId)
                  .catch(() => null);
                if (refreshedGrid?.tasks) {
                  setGridTasks(refreshedGrid.tasks.filter((t) => t.status !== 'Cancelled'));
                }
              }
            }
          } catch (err: any) {
            if (isForbiddenError(err)) markForbidden();
            const {
              status,
              message: backendMsg,
              isRuleViolation: isDirectBackendErr,
            } = readStageTaskError(err);
            if (isDirectBackendErr && backendMsg) {
              toast.error(backendMsg);
            } else {
              toast.error(
                t('artist.deskView.submitStageErrorTitle'),
                backendMsg || t('artist.deskView.retryLater'),
              );
            }
            if (status === 409 && typeof assignmentService.getTaskGrid === 'function') {
              const refreshedGrid = await assignmentService
                .getTaskGrid(currentChapterId)
                .catch(() => null);
              if (refreshedGrid?.tasks) {
                setGridTasks(refreshedGrid.tasks.filter((t) => t.status !== 'Cancelled'));
              }
            }
            return;
          }
        }
      }

      if (!handledViaGrid) {
        toast.warning(
          t('artist.deskView.cannotSubmitStageTitle'),
          t('artist.deskView.noAssignmentForStageDesc', {
            stage: workStageLabel(currentStage.label),
          }),
        );
        return;
      }

      if (submittedPageViaGrid) {
        toast.success(
          t('artist.deskView.submitPageSuccessTitle', {
            page: selectedPage?.pageNumber ?? 1,
          }),
          t('artist.deskView.submitPageSuccessDesc'),
        );

        if (typeof assignmentService?.getTaskGrid === 'function') {
          const refreshedGrid = await assignmentService
            .getTaskGrid(currentChapterId)
            .catch(() => null);
          if (refreshedGrid?.tasks) {
            const filteredTasks = refreshedGrid.tasks.filter((t) => t.status !== 'Cancelled');
            setGridTasks(filteredTasks);
            const me = getStoredCurrentUserId();
            const resolved = resolveArtistStageFromGrid(filteredTasks, artistStages, me);
            if (resolved) {
              setCurrentStageIndex(resolved.index);
              setIsStageFlowCompleted(resolved.completed);
            }
          }
        }
        return;
      }

      if (currentStageIndex < artistStages.length - 1) {
        const nextIdx = currentStageIndex + 1;
        setCurrentStageIndex(nextIdx);
        toast.success(
          t('artist.deskView.handoffSuccessTitle'),
          t('artist.deskView.handoffSuccessDesc', {
            from: workStageLabel(currentStage.label),
            to: workStageLabel(artistStages[nextIdx].label),
          }),
        );
      } else {
        setIsStageFlowCompleted(true);
        toast.success(
          t('artist.deskView.stageCompleteTitle'),
          t('artist.deskView.stageCompleteDesc', { stage: workStageLabel(currentStage.label) }),
        );
      }
    } finally {
      setIsSubmittingStage(false);
    }
  }, [
    isSubmittingStage,
    isStageFlowCompleted,
    artistStages,
    currentStageIndex,
    currentChapterId,
    selectedPageId,
    assignmentIdFromUrl,
    selectedPage,
    toast,
    t,
  ]);

  const handleExecuteBatchSubmit = useCallback(async () => {
    if (!currentChapterId || selectedBatchTaskIds.length === 0 || isSubmittingStage) return;

    const tasksToSubmit = batchCandidateTasks.filter((t) => selectedBatchTaskIds.includes(t.id));

    setIsSubmittingStage(true);
    try {
      for (const task of tasksToSubmit) {
        if (
          (task.status === 'Assigned' || task.status === 'ReworkRequired') &&
          task.isStartable &&
          typeof assignmentService.startStageTask === 'function'
        ) {
          await assignmentService.startStageTask(currentChapterId, task.id).catch(() => null);
        }
      }

      if (typeof assignmentService.submitStageTasks === 'function') {
        await assignmentService.submitStageTasks(currentChapterId, selectedBatchTaskIds);
      }

      toast.success(
        t('artist.deskView.batchSubmitSuccessTitle', { count: selectedBatchTaskIds.length }),
        t('artist.deskView.batchSubmitSuccessDesc'),
      );
      setIsBatchSubmitDrawerOpen(false);

      if (typeof assignmentService.getTaskGrid === 'function') {
        const refreshedGrid = await assignmentService
          .getTaskGrid(currentChapterId)
          .catch(() => null);
        if (refreshedGrid?.tasks) {
          const filteredTasks = refreshedGrid.tasks.filter((t) => t.status !== 'Cancelled');
          setGridTasks(filteredTasks);
          const me = getStoredCurrentUserId();
          const resolved = resolveArtistStageFromGrid(filteredTasks, artistStages, me);
          if (resolved) {
            setCurrentStageIndex(resolved.index);
            setIsStageFlowCompleted(resolved.completed);
          }
        }
      }
    } catch (err: any) {
      if (isForbiddenError(err)) markForbidden();
      const backendMsg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.data?.message ||
        err?.data?.error ||
        err?.message;
      toast.error(
        t('artist.deskView.submitStageErrorTitle'),
        backendMsg || t('artist.deskView.retryLater'),
      );
    } finally {
      setIsSubmittingStage(false);
    }
  }, [
    currentChapterId,
    selectedBatchTaskIds,
    isSubmittingStage,
    batchCandidateTasks,
    artistStages,
    toast,
    t,
  ]);

  const fromGrid = searchParams.get('from') === 'grid';
  const seriesPath = useMemo(() => {
    if (workspaceId && seriesId) {
      return normalizedDeskRole === 'ARTIST'
        ? buildChapterProductionUrl(workspaceId, seriesId, {
            chapterId: currentChapterId ?? undefined,
            tab: fromGrid ? 'grid' : 'work',
            page: fromGrid ? selectedPage?.pageNumber : undefined,
          })
        : `/workspaces/${workspaceId}/series/${seriesId}/artist`;
    }
    return workspaceId ? `/workspaces/${workspaceId}/series` : '/workspaces';
  }, [
    workspaceId,
    seriesId,
    normalizedDeskRole,
    currentChapterId,
    fromGrid,
    selectedPage?.pageNumber,
  ]);

  const chapterPath = useMemo(() => {
    if (workspaceId && seriesId && currentChapterId) {
      return buildChapterProductionUrl(workspaceId, seriesId, {
        chapterId: currentChapterId,
        page: fromGrid ? selectedPage?.pageNumber : undefined,
        tab: fromGrid
          ? 'grid'
          : normalizedDeskRole === 'ARTIST'
            ? 'work'
            : normalizedDeskRole === 'LETTERER'
              ? 'letter'
              : undefined,
      });
    }
    return seriesPath;
  }, [
    workspaceId,
    seriesId,
    currentChapterId,
    seriesPath,
    normalizedDeskRole,
    fromGrid,
    selectedPage?.pageNumber,
  ]);

  // Yêu cầu sửa của người đang làm: mình chịu trách nhiệm, hoặc gắn ô lưới mình đang giữ
  const myChangeRequests = useMemo(() => {
    const me = getStoredCurrentUserId();
    if (!me) return changeRequests;
    const myCellIds = new Set(gridTasks.filter((t) => t.assigneeUserId === me).map((t) => t.id));
    return changeRequests.filter(
      (cr) =>
        cr.responsibleUserId === me || Boolean(cr.stageTaskId && myCellIds.has(cr.stageTaskId)),
    );
  }, [changeRequests, gridTasks]);
  const withdrawableCell = useMemo(() => {
    if (!currentChapterId || gridTasks.length === 0) return null;
    const me = getStoredCurrentUserId();
    const mySubmittedOnPage = gridTasks.filter(
      (t) =>
        t.status === 'Submitted' &&
        (me ? t.assigneeUserId === me : Boolean(t.assigneeUserId)) &&
        (!t.pageId || !selectedPage || t.pageId === selectedPage.id),
    );
    if (mySubmittedOnPage.length === 0) return null;
    return (
      (currentStage
        ? mySubmittedOnPage.find((t) => t.pipelineStageId === currentStage.id)
        : undefined) || mySubmittedOnPage[mySubmittedOnPage.length - 1]
    );
  }, [currentChapterId, gridTasks, selectedPage, currentStage]);

  const handleWithdrawStage = useCallback(async () => {
    if (
      isWithdrawingStage ||
      !currentChapterId ||
      !withdrawableCell ||
      typeof assignmentService?.withdrawStageTask !== 'function'
    ) {
      return;
    }
    setIsWithdrawingStage(true);
    try {
      const withdrawn = await assignmentService.withdrawStageTask(
        currentChapterId,
        withdrawableCell.id,
      );
      setGridTasks((prev) =>
        prev.map((t) =>
          t.id === withdrawableCell.id
            ? { ...t, ...withdrawn, id: t.id, status: withdrawn?.status ?? 'InProgress' }
            : t,
        ),
      );
      const withdrawnStageIdx = artistStages.findIndex(
        (s) => s.id === withdrawableCell.pipelineStageId,
      );
      if (withdrawnStageIdx >= 0) {
        setCurrentStageIndex(withdrawnStageIdx);
      }
      setIsStageFlowCompleted(false);
      toast.success(
        t('artist.deskView.withdrawSuccessTitle'),
        t('artist.deskView.withdrawSuccessDesc'),
      );
    } catch (err: any) {
      const { status, message: backendMsg } = readStageTaskError(err);
      toast.error(backendMsg || t('artist.deskView.withdrawErrorFallback'));
      if (status === 409 && typeof assignmentService.getTaskGrid === 'function') {
        const refreshed = await assignmentService.getTaskGrid(currentChapterId).catch(() => null);
        if (refreshed?.tasks) {
          setGridTasks(refreshed.tasks.filter((t) => t.status !== 'Cancelled'));
        }
      }
    } finally {
      setIsWithdrawingStage(false);
    }
  }, [isWithdrawingStage, currentChapterId, withdrawableCell, artistStages, toast, t]);

  // BR-27 (chốt 2026-12-03): ô của mình ở trang này Editor đã mở duyệt → không nộp bản mới, hiện lý do
  const underReviewCell = useMemo(() => {
    if (!currentChapterId || !selectedPage || withdrawableCell) return null;
    const me = getStoredCurrentUserId();
    const mine = gridTasks.filter(
      (t) =>
        t.status === 'UnderReview' &&
        (me ? t.assigneeUserId === me : Boolean(t.assigneeUserId)) &&
        (!t.pageId || t.pageId === selectedPage.id),
    );
    return (
      (currentStage && mine.find((t) => t.pipelineStageId === currentStage.id)) || mine[0] || null
    );
  }, [currentChapterId, selectedPage, withdrawableCell, gridTasks, currentStage]);

  // BR-27: ô còn chờ duyệt (Submitted) → nộp bản mới thay bản đang chờ, không cần rút bài
  const [isResubmittingStage, setIsResubmittingStage] = useState(false);
  const handleResubmitStage = useCallback(async () => {
    if (isResubmittingStage || !currentChapterId || !withdrawableCell) return;
    setIsResubmittingStage(true);
    try {
      await assignmentService.submitStageTasks(currentChapterId, [withdrawableCell.id]);
      toast.success(
        t('artist.deskView.resubmitSuccessTitle'),
        t('artist.deskView.resubmitSuccessDesc'),
      );
    } catch (err: any) {
      if (isForbiddenError(err)) markForbidden();
      const { message: backendMsg } = readStageTaskError(err);
      toast.error(backendMsg || t('artist.deskView.resubmitErrorFallback'));
    } finally {
      const refreshed = await assignmentService.getTaskGrid(currentChapterId).catch(() => null);
      if (refreshed?.tasks) setGridTasks(refreshed.tasks.filter((t) => t.status !== 'Cancelled'));
      setIsResubmittingStage(false);
    }
  }, [isResubmittingStage, currentChapterId, withdrawableCell, toast, t]);
  const resubmitLockedReason = underReviewCell
    ? t('artist.deskView.resubmitLockedReason')
    : undefined;

  const chapterBlockKey =
    activeChapter && (activeChapter.status != null || activeChapter.isScriptFrozen != null)
      ? getArtistChapterBlockKey(activeChapter)
      : null;
  const viewedTask = gridTasks.find(
    (task) =>
      task.pipelineStageId === currentStageId && task.pageId === selectedPage?.id && task.lotId,
  );
  const viewedTaskDeadline = viewedTask?.lotId ? gridLotDeadlines[viewedTask.lotId] : undefined;
  const viewedTaskDueDate = formatWorkDeadline(viewedTaskDeadline, lang);
  const chapterMeta = viewedTaskDueDate
    ? t('production.dueDate', { date: viewedTaskDueDate })
    : undefined;
  // Chỉ báo quá hạn khi ô còn trong tay Artist (chưa nộp, chưa duyệt).
  const isChapterMetaOverdue =
    Boolean(viewedTask) &&
    ['Assigned', 'InProgress', 'ReworkRequired'].includes(viewedTask!.status) &&
    workDeadlineBucket(viewedTaskDeadline ?? null) === 'overdue';

  const submitDisabledReason = useMemo(() => {
    if (isStageFlowCompleted || artistStages.length === 0) return null;
    const stage = artistStages[currentStageIndex];
    if (!stage || stage.key === 'lettering') return null;
    if (!currentChapterId) {
      return t('artist.deskView.noAssignmentForStageDesc', {
        stage: workStageLabel(stage.label),
      });
    }
    if (gridTasks.length > 0) {
      const me = getStoredCurrentUserId();
      const myStageCell = gridTasks.find(
        (cell) =>
          cell.pipelineStageId === stage.id &&
          (!me || !cell.assigneeUserId || cell.assigneeUserId === me) &&
          ((selectedPageId && cell.pageId === selectedPageId) || !cell.pageId),
      );
      if (!myStageCell) {
        return t('artist.deskView.noAssignmentForStageDesc', {
          stage: workStageLabel(stage.label),
        });
      }
      if (isWaitingForPreviousStage(myStageCell)) {
        return t('artist.deskView.waitingPreviousStageDesc', {
          stage: workStageLabel(stage.label),
        });
      }
      if (
        (myStageCell.status === 'Assigned' ||
          myStageCell.status === 'InProgress' ||
          myStageCell.status === 'ReworkRequired') &&
        selectedPageId
      ) {
        const pagePanels = panelsByPageId[selectedPageId] || [];
        const pageArtworks = panelArtworksByPageId[selectedPageId] || {};
        if (
          pagePanels.length > 0 &&
          !fullPageSketchesByPageId[selectedPageId] &&
          pagePanels.some((p) => !pageArtworks[p.id])
        ) {
          return t('artist.deskView.missingPanelArtworkReason');
        }
      }
    }
    return null;
  }, [
    isStageFlowCompleted,
    artistStages,
    currentStageIndex,
    currentChapterId,
    gridTasks,
    selectedPageId,
    panelsByPageId,
    fullPageSketchesByPageId,
    panelArtworksByPageId,
    t,
  ]);

  useEffect(() => {
    return () => {
      if (focusHeader?.isInsideFocusLayout) {
        focusHeader.setHeaderConfig(null);
      }
    };
  }, [focusHeader]);

  // UIQ-11n: biến thể tạo hình của nhân vật trong chương, để dòng kịch bản và panel Hồ sơ dùng đúng thời kỳ gắn cho chương
  const [chapterCast, setChapterCast] = useState<ChapterCastDto | null>(null);
  useEffect(() => {
    setChapterCast(null);
    if (!currentChapterId) return;
    let active = true;
    chapterCastService
      .getChapterCast(currentChapterId)
      .then((cast) => active && setChapterCast(cast))
      .catch(() => active && setChapterCast(null));
    return () => {
      active = false;
    };
  }, [currentChapterId]);
  const castVariantOf = useMemo(() => buildCastVariantLookup(chapterCast), [chapterCast]);

  // Chuyển đổi danh sách Hồ sơ truyện thực tế + bản đồ tra cứu tên nhân vật cho Kịch bản
  const { bibleEntities, characterById } = useMemo(() => {
    const charMap = new Map<string, { name: string; color: string; avatarUrl?: string }>();

    // Luôn nạp trước các thực thể từ props initialBibleEntities nếu có
    if (initialBibleEntities) {
      initialBibleEntities.forEach((e) => {
        const color = e.color || getDeterministicColor(e.name);
        charMap.set(e.id, { name: e.name, color });
      });
    }

    if (!hasLoadedRealBible) {
      return { bibleEntities: initialBibleEntities, characterById: charMap };
    }

    for (const [key, ref] of buildCharacterLookup(rawBibleEntries)) {
      charMap.set(key, ref);
    }

    const castByEntryId = new Map(
      (chapterCast?.entities ?? []).map((item) => [item.bibleEntryId, item]),
    );

    const adapted: BibleEntityItem[] = rawBibleEntries
      .filter((e) => e.isActive !== false)
      .map((e) => {
        const category = mapBibleCategory(e.category);
        const color = getDeterministicColor(e.id || e.name);
        const castEntry = castByEntryId.get(e.id);
        const bound = castEntry?.boundRevision ?? null;
        const fallbackImage =
          e.referenceImageUrl ||
          e.effectiveRevision?.referenceImageUrl ||
          e.effectiveRevision?.conceptImageUrl ||
          undefined;
        const resolvedImage = bound
          ? bound.referenceImageUrl ||
            ((bound.variantLabel ?? '') === (e.effectiveRevision?.stageName ?? '')
              ? fallbackImage
              : undefined)
          : fallbackImage;
        const { visualNotes, gallery } = extractBibleVisualDetails(e);
        const variantLabel = bound
          ? bound.variantLabel?.trim() || undefined
          : e.effectiveRevision?.stageName || undefined;
        const defaultStage = e.defaultStageName?.trim().toLowerCase();

        return {
          id: e.id,
          code: e.code || `BE-${e.id.slice(0, 4)}`,
          name: e.name,
          subtitle: e.subtitle || undefined,
          variantLabel,
          isDefaultVariant:
            !!variantLabel && !!defaultStage && variantLabel.trim().toLowerCase() === defaultStage,
          versionNumber: bound
            ? bound.versionNumber
            : (e.effectiveRevision?.versionNumber ?? undefined),
          category,
          tag: getBibleCategoryTag(e.category, e.subtitle),
          description: e.description || '',
          visualNotes,
          color,
          imageUrl: resolvedImage,
          gallery,
          status: bound
            ? bound.status
            : e.effectiveRevision?.reviewStatus
              ? String(e.effectiveRevision.reviewStatus)
              : undefined,
        };
      });

    return { bibleEntities: adapted, characterById: charMap };
  }, [hasLoadedRealBible, rawBibleEntries, initialBibleEntities, chapterCast]);

  const resolvedScriptLines = useMemo(() => {
    if (!hasLoadedRealScript && !initialScriptLines) return undefined;
    const source: ScriptLineItem[] | undefined = rawScriptLines || initialScriptLines;
    if (!source) return undefined;

    return resolveScriptLines(source, {
      pages,
      panelPageMap,
      characterById,
      bibleEntries: rawBibleEntries,
      castVariantOf,
      characterFallback: t('artist.deskView.characterFallback'),
      narratorFallback: t('artist.deskView.narratorFallback'),
    });
  }, [
    rawBibleEntries,
    t,
    hasLoadedRealScript,
    rawScriptLines,
    initialScriptLines,
    pages,
    panelPageMap,
    characterById,
    castVariantOf,
  ]);

  const activeStageKey: PageStage = useMemo(() => {
    if (isStageFlowCompleted) return 'completed';
    const current = artistStages[currentStageIndex];
    if (current?.key === 'color') return 'ink';
    if (current?.key === 'ink' || current?.key === 'lettering' || current?.key === 'completed') {
      return current.key;
    }
    return 'pencil';
  }, [isStageFlowCompleted, artistStages, currentStageIndex]);

  const isLetterStage = activeStageKey === 'lettering';

  // Tổng hợp khung toàn bộ chương từ db.Panels (Left-join SSOT cho ArtistScriptReader và LetteringScriptPanel)
  const allChapterPanels = useMemo(() => {
    const result: Array<{
      id: string;
      pageNumber?: number;
      panelNumber?: number;
      direction?: string | null;
      pageId?: string;
    }> = [];
    pages.forEach((pg) => {
      const pList = panelsByPageId[pg.id] || [];
      pList.forEach((p) => {
        result.push({
          id: p.id,
          pageNumber: pg.pageNumber,
          panelNumber: p.panelNumber || p.readingOrder || 1,
          direction: (p as any).direction ?? null,
          pageId: pg.id,
        });
      });
    });
    return result;
  }, [pages, panelsByPageId]);

  // Các panel của trang hiện tại & template đang chọn cho trang hiện tại
  const currentPagePanels = useMemo(
    () => (selectedPage ? panelsByPageId[selectedPage.id] || [] : []),
    [selectedPage, panelsByPageId],
  );
  const currentPageArtworks = useMemo(
    () => (selectedPage ? panelArtworksByPageId[selectedPage.id] || {} : {}),
    [selectedPage, panelArtworksByPageId],
  );
  const hasCurrentPageArtwork = Object.keys(currentPageArtworks).length > 0;
  const hasPendingCurrentPageArtwork = Object.values(currentPageArtworks).some(
    (artwork) => artwork.pendingUpload,
  );
  // Tranh đang thật sự hiện trên canvas: của công đoạn này, chưa có thì của công đoạn trước.
  const shownArtworksByPageId = useMemo(
    () => ({
      ...inheritedArtworksByPageId,
      ...Object.fromEntries(
        Object.entries(stageArtworksByPageId).filter(([, artworks]) => artworks.length > 0),
      ),
    }),
    [inheritedArtworksByPageId, stageArtworksByPageId],
  );
  const artworkUploadMode: 'page' | 'panel' = selectedPage
    ? (artworkUploadModeByPageId[selectedPage.id] ??
      // Mặc định thả ảnh cả trang để tự tách; trang đã có tranh lưu thì chọn theo tranh mới nhất (cả trang hay từng khung).
      ((persistedPanelsByPageId[selectedPage.id] || []).length > 0 &&
      hasCurrentPageArtwork &&
      !hasPendingCurrentPageArtwork
        ? resolveDefaultArtworkUploadMode({
            stageArtworks: shownArtworksByPageId[selectedPage.id] || [],
            hasPersistedPanels: true,
            hasPendingPanelUpload: false,
          })
        : 'page'))
    : 'page';
  const handleArtworkUploadModeChange = useCallback(
    (mode: 'page' | 'panel') => {
      if (!selectedPage) return;
      setArtworkUploadModeByPageId((prev) => ({ ...prev, [selectedPage.id]: mode }));
      setSelectedPanelId(null);
    },
    [selectedPage],
  );

  const selectedPanelNumber = useMemo(() => {
    if (!selectedPanelId) return null;
    const found = currentPagePanels.find((p) => p.id === selectedPanelId);
    if (found) return found.panelNumber || found.readingOrder || 1;
    const fromMap = panelPageMap[selectedPanelId];
    if (fromMap) return fromMap.panelNumber;
    const match = selectedPanelId.match(/(\d+)$/);
    return match ? Number(match[1]) : null;
  }, [selectedPanelId, currentPagePanels, panelPageMap]);
  const currentTemplateId = selectedPage ? activeTemplateByPageId[selectedPage.id] || null : null;
  const currentSketch = useMemo(
    () => (selectedPage ? fullPageSketchesByPageId[selectedPage.id] || null : null),
    [selectedPage, fullPageSketchesByPageId],
  );

  // Ảnh cả trang đã tách: canvas hiện các khung vừa cắt thay cho ảnh gốc.
  const showSplitResult = Boolean(currentSketch?.isSplit) && currentPagePanels.length > 0;

  const isCurrentPageLayoutSaved = Boolean(selectedPage && savedLayoutByPageId[selectedPage.id]);

  // TASK-419: báo cáo lệch Vision của chương. Nút "Tự kiểm thiết kế" (TASK-420) đang ẩn theo Kiên 2026-12-11.
  const [visualReport, setVisualReport] = useState<VisualConsistencyReportDto | null>(null);

  const loadVisualConsistencyReport = useCallback(async (chapId: string | null) => {
    if (!chapId || typeof assignmentService.getVisualConsistencyReport !== 'function') {
      setVisualReport(null);
      return;
    }
    try {
      const report = await assignmentService.getVisualConsistencyReport(chapId);
      setVisualReport(report ?? null);
    } catch {
      setVisualReport(null);
    }
  }, []);

  useEffect(() => {
    void loadVisualConsistencyReport(currentChapterId);
  }, [currentChapterId, loadVisualConsistencyReport]);

  const visionDeviationPageIds = useMemo(() => {
    const ids = new Set<string>();
    const deviations = visualReport?.deviations ?? [];
    if (deviations.length === 0) return ids;
    const openSet = new Set(OPEN_FINDING_STATUSES);
    const pageByNumber = new Map(pages.map((p) => [p.pageNumber, p.id]));
    const pageIdByPanelId = new Map<string, string>();
    for (const [pgId, list] of Object.entries(panelsByPageId)) {
      for (const panel of list) pageIdByPanelId.set(panel.id, pgId);
    }
    for (const d of deviations) {
      if (!d.isDeviation || !openSet.has(String(d.status))) continue;
      const pageId =
        d.pageId ||
        (d.panelId && pageIdByPanelId.get(d.panelId)) ||
        (d.pageNumber != null && pageByNumber.get(d.pageNumber));
      if (pageId && !isDeviationOnReplacedArtwork(d, shownArtworksByPageId[pageId] || [])) {
        ids.add(pageId);
      }
    }
    return ids;
  }, [visualReport, pages, panelsByPageId, shownArtworksByPageId]);

  const currentPageVisualDeviations = useMemo(() => {
    const deviations = visualReport?.deviations ?? [];
    if (!selectedPage || deviations.length === 0) return [];
    const panelIds = new Set(currentPagePanels.map((p) => p.id));
    return deviations.filter((d) => {
      if (!d.isDeviation) return false;
      const st = String(d.status);
      if (st === 'Ignored' || st === 'Rejected' || st === 'Resolved') return false;
      if (d.pageId || (d.panelId && panelIds.size > 0)) {
        return deviationMatchesPage(d, selectedPage.id, panelIds);
      }
      if (d.pageNumber != null) return d.pageNumber === selectedPage.pageNumber;
      return false;
    });
  }, [visualReport, selectedPage, currentPagePanels]);

  const hasUnsavedCurrentPageManualArtwork =
    hasPendingCurrentPageArtwork || Boolean(currentSketch?.imageUrl?.startsWith('blob:'));

  const handleAiDraftUsed = useCallback(
    async (usedPageId: string) => {
      setArtworkUploadModeByPageId((prev) => ({ ...prev, [usedPageId]: 'page' }));

      setPanelArtworksByPageId((prev) => {
        const pageMap = prev[usedPageId];
        if (!pageMap) return prev;
        const pending = Object.values(pageMap).filter((art) => art.pendingUpload);
        if (pending.length === 0) return prev;
        revokeArtworkUrls(pending);
        return {
          ...prev,
          [usedPageId]: Object.fromEntries(
            Object.entries(pageMap).filter(([, art]) => !art.pendingUpload),
          ),
        };
      });

      setFullPageSketchesByPageId((prev) => {
        const existing = prev[usedPageId];
        if (!existing?.imageUrl?.startsWith('blob:')) return prev;
        if (typeof URL.revokeObjectURL === 'function') {
          URL.revokeObjectURL(existing.imageUrl);
        }
        const next = { ...prev };
        delete next[usedPageId];
        return next;
      });

      if (selectedPageIdRef.current === usedPageId) {
        setSelectedPanelId(null);
      }

      const chapId = currentChapterIdRef.current;
      const targetPage = pagesRef.current.find((p) => p.id === usedPageId);
      if (!chapId || !targetPage) return;
      try {
        await loadPageArtworks(chapId, [targetPage], currentStageIdRef.current, {
          [usedPageId]: panelsByPageIdRef.current[usedPageId] || [],
        });
      } catch {
        // Lỗi tải lại trang không biến thao tác Dùng thành thất bại
      }
    },
    [loadPageArtworks],
  );
  const hasUnsavedArtworkWork = useMemo(
    () =>
      Object.values(fullPageSketchesByPageId).some(isPendingSketch) ||
      Object.entries(panelsByPageId).some(
        ([pageId, panels]) => panels.length > 0 && !savedLayoutByPageId[pageId],
      ) ||
      Object.values(panelArtworksByPageId).some((artworks) =>
        Object.values(artworks).some((artwork) => artwork.pendingUpload),
      ),
    [fullPageSketchesByPageId, panelArtworksByPageId, panelsByPageId, savedLayoutByPageId],
  );
  const dirtyArtworkPageIds = useMemo(() => {
    const ids = new Set<string>(
      Object.keys(fullPageSketchesByPageId).filter((id) =>
        isPendingSketch(fullPageSketchesByPageId[id]),
      ),
    );
    Object.entries(panelsByPageId).forEach(([pageId, panels]) => {
      if (panels.length > 0 && !savedLayoutByPageId[pageId]) ids.add(pageId);
    });
    Object.entries(panelArtworksByPageId).forEach(([pageId, artworks]) => {
      if (Object.values(artworks).some((artwork) => artwork.pendingUpload)) ids.add(pageId);
    });
    return ids;
  }, [fullPageSketchesByPageId, panelArtworksByPageId, panelsByPageId, savedLayoutByPageId]);

  useEffect(() => {
    if (!hasUnsavedArtworkWork) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warnBeforeUnload);
    return () => window.removeEventListener('beforeunload', warnBeforeUnload);
  }, [hasUnsavedArtworkWork]);
  const currentPageChangeMarks = useMemo(() => {
    if (!selectedPage) return [];
    const stageIds = [...artistStages.map((st) => st.id), ...gridStages.map((st) => st.id)];
    const shownArtworkIds = Object.values(currentPageArtworks).map((a) => a.id);
    return changeRequestMarksForPage(
      myChangeRequests,
      selectedPage.id,
      panelsByPageId,
      stageIds,
      shownArtworkIds,
    );
  }, [
    selectedPage,
    artistStages,
    gridStages,
    currentPageArtworks,
    myChangeRequests,
    panelsByPageId,
  ]);
  const markNumberById = useMemo<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    currentPageChangeMarks.forEach((mark, index) => {
      map[mark.id] = index + 1;
    });
    return map;
  }, [currentPageChangeMarks]);
  const currentPageOpenRequests = useMemo(
    () =>
      selectedPage
        ? myChangeRequests.filter(
            (cr) =>
              isOpenChangeRequest(cr) &&
              resolveChangeRequestLocation(cr, panelsByPageId)?.pageId === selectedPage.id,
          )
        : [],
    [myChangeRequests, panelsByPageId, selectedPage],
  );
  const isPageTabOpen = activeSidebarTab === 'pages' && Boolean(isSidebarDrawerOpen);
  const pageListItems = useMemo(
    () =>
      pages.map((page) => {
        const expected = expectedPanelCounts[page.pageNumber];
        const actual = panelCountsByPageId[page.id] ?? 0;
        return {
          id: page.id,
          pageNumber: page.pageNumber,
          status: gridTasks.find(
            (cell) => cell.pageId === page.id && cell.pipelineStageId === currentStageId,
          )?.status,
          isDirty: dirtyArtworkPageIds.has(page.id),
          panelMismatch:
            expected !== undefined && actual !== expected ? { actual, expected } : undefined,
          hasVisionDeviation: visionDeviationPageIds.has(page.id),
          thumb: {
            panels: panelsByPageId[page.id] ?? [],
            pageWidth: page.widthPx,
            pageHeight: page.heightPx,
            imageUrl: fullPageSketchesByPageId[page.id]?.imageUrl,
          },
        };
      }),
    [
      pages,
      gridTasks,
      currentStageId,
      expectedPanelCounts,
      panelCountsByPageId,
      dirtyArtworkPageIds,
      visionDeviationPageIds,
      panelsByPageId,
      fullPageSketchesByPageId,
    ],
  );
  const currentTemplate = useMemo(
    () =>
      frameTemplates.find((t) => t.id === currentTemplateId) ||
      DEFAULT_FRAME_TEMPLATES.find((t) => t.id === currentTemplateId) ||
      null,
    [frameTemplates, currentTemplateId],
  );

  // Kiểm tra quyền chỉnh sửa trang và tải artwork trên chương dùng Lưới V3 (mục B & C)
  const { isPageReadOnly, canUploadCurrentPageArtwork, pageReviewStatus } = useMemo(() => {
    // Nếu đang chủ động xem công đoạn cũ -> luôn ở chế độ chỉ đọc
    if (isViewingPreviousStage || writeForbidden) {
      return { isPageReadOnly: true, canUploadCurrentPageArtwork: false };
    }

    // 0. Khóa quyền tạo/sửa layout ở giai đoạn PreProduction để Writer giữ quyền SSOT tuyệt đối
    const currentChapter = chapters.find((c) => c.id === currentChapterId);
    const isPreProduction =
      currentChapter &&
      (currentChapter.status === 'PreProduction' ||
        (currentChapter as any).status === 1 ||
        (!currentChapter.isScriptFrozen && currentChapter.status !== 'InProduction'));
    if (isPreProduction) {
      return { isPageReadOnly: true, canUploadCurrentPageArtwork: false };
    }

    if (gridTasks.length === 0 || !selectedPage) {
      return { isPageReadOnly: false, canUploadCurrentPageArtwork: true };
    }
    const me = getStoredCurrentUserId();
    const isProducerRole = String(workspaceRole || '').toUpperCase() === 'PRODUCER';
    const pageCells = gridTasks.filter((t) => !t.pageId || t.pageId === selectedPage.id);
    const hasStageMatchInGrid = Boolean(
      currentStage?.id && pageCells.some((t) => t.pipelineStageId === currentStage.id),
    );
    const stagePageCells = hasStageMatchInGrid
      ? pageCells.filter((t) => t.pipelineStageId === currentStage?.id)
      : pageCells;

    const holdsOpenEditableStageCell = stagePageCells.some(
      (t) =>
        (t.status === 'InProgress' || t.status === 'ReworkRequired') &&
        (me ? t.assigneeUserId === me : Boolean(t.assigneeUserId)),
    );
    // Submitted: người giữ ô được tải ảnh để nộp bản mới khi còn chờ duyệt (TASK-38, BR-27).
    const holdsOpenStageCell = stagePageCells.some(
      (t) =>
        (t.status === 'InProgress' || t.status === 'ReworkRequired' || t.status === 'Submitted') &&
        (me ? t.assigneeUserId === me : Boolean(t.assigneeUserId)),
    );
    const isProducerOnUnassignedStage =
      isProducerRole && stagePageCells.some((t) => t.status === 'Unassigned');

    return {
      isPageReadOnly: !holdsOpenEditableStageCell && !isProducerOnUnassignedStage,
      canUploadCurrentPageArtwork: holdsOpenStageCell || isProducerOnUnassignedStage,
      pageReviewStatus: stagePageCells.find(
        (cell) =>
          (me ? cell.assigneeUserId === me : Boolean(cell.assigneeUserId)) &&
          (cell.status === 'Submitted' || cell.status === 'UnderReview'),
      )?.status,
    };
  }, [
    isViewingPreviousStage,
    writeForbidden,
    chapters,
    currentChapterId,
    gridTasks,
    selectedPage,
    workspaceRole,
    currentStage?.id,
  ]);
  // Ô đang Chờ duyệt (TASK-38, BR-27): được tải/tách ảnh để nộp bản mới nhưng bố cục khung giữ nguyên
  // (Backend từ chối đổi khung khi ô Submitted). Ảnh mới thành phiên bản mới, bản cũ vẫn dùng lại được.
  const isResubmitArtworkOnly = isPageReadOnly && canUploadCurrentPageArtwork;
  const isLayoutLockedForArtwork = isInkOrColorStage || isResubmitArtworkOnly;

  const aiPagePermissionBase = useMemo(() => {
    const currentChapter = chapters.find((c) => c.id === currentChapterId);
    const isPreProduction = Boolean(
      currentChapter &&
      (currentChapter.status === 'PreProduction' ||
        (currentChapter as any).status === 1 ||
        (!currentChapter.isScriptFrozen && currentChapter.status !== 'InProduction')),
    );
    const stageKind = resolveArtistDeskStageKind({
      isStageFlowCompleted,
      currentStageId,
      currentStageKey: currentStage?.key,
      pipelineStages: pipelineStagesMeta,
      gridStages,
    });
    return {
      seriesId,
      chapterId: currentChapterId,
      stageId: currentStageId,
      stageKind,
      workspaceRole: normalizedDeskRole,
      isViewingPreviousStage,
      isPreProduction,
      currentUserId: getStoredCurrentUserId(),
      gridTasks,
    };
  }, [
    chapters,
    currentChapterId,
    isStageFlowCompleted,
    currentStageId,
    currentStage?.key,
    pipelineStagesMeta,
    gridStages,
    seriesId,
    normalizedDeskRole,
    isViewingPreviousStage,
    gridTasks,
  ]);

  const canShowAiPageButton = useMemo(
    () =>
      canShowArtistAiPageButton({
        ...aiPagePermissionBase,
        pageId: selectedPage?.id,
      }),
    [aiPagePermissionBase, selectedPage?.id],
  );

  const aiPatchableChangeRequestIds = useMemo(() => {
    const ids = new Set<string>();
    for (const cr of myChangeRequests) {
      if (canShowArtistAiPatchButton({ ...aiPagePermissionBase, changeRequest: cr })) {
        ids.add(cr.id);
      }
    }
    return ids;
  }, [aiPagePermissionBase, myChangeRequests]);

  const handleStartAiPatchChangeRequest = useCallback(
    (cr: ChangeRequestDto) => {
      if (!cr.pageId || !cr.panelId) return;
      const crWithNum = cr as ChangeRequestDto & { panelNumber?: number };
      const editorFeedback = cr.reviewerComment?.trim() || cr.description?.trim() || '';
      const secondaryDescription =
        cr.description && cr.reviewerComment && cr.description.trim() !== cr.reviewerComment.trim()
          ? cr.description.trim()
          : null;
      setSelectedPageId(cr.pageId);
      setSelectedPanelId(cr.panelId);
      setFocusedChangeRequestId(cr.id);
      setAiPatchTarget({
        changeRequestId: cr.id,
        pageId: cr.pageId,
        panelId: cr.panelId,
        panelNumber: panelPageMap[cr.panelId]?.panelNumber ?? crWithNum.panelNumber ?? null,
        editorFeedback,
        secondaryDescription,
      });
      setIsAiPageDrawerOpen(true);
    },
    [panelPageMap],
  );

  useEffect(() => {
    if (!canShowAiPageButton && isAiPageDrawerOpen) {
      setIsAiPageDrawerOpen(false);
      setAiPatchTarget(null);
    }
  }, [canShowAiPageButton, isAiPageDrawerOpen]);

  useEffect(() => {
    if (aiPatchTarget && selectedPage?.id && aiPatchTarget.pageId !== selectedPage.id) {
      setAiPatchTarget(null);
    }
  }, [aiPatchTarget, selectedPage?.id]);

  // Ô của công đoạn hiện tại trên trang này đã giao cho mình và đến lượt làm nhưng chưa bấm Bắt đầu
  const startableCurrentCell = useMemo(() => {
    if (!isPageReadOnly || !selectedPage || !currentStage?.id) return null;
    const me = getStoredCurrentUserId();
    return (
      gridTasks.find(
        (t) =>
          t.pipelineStageId === currentStage.id &&
          (t.pageId === selectedPage.id || !t.pageId) &&
          t.status === 'Assigned' &&
          t.isStartable &&
          (!me || t.assigneeUserId === me),
      ) ?? null
    );
  }, [isPageReadOnly, selectedPage, currentStage?.id, gridTasks]);

  const waitingPreviousStageLabel = useMemo(() => {
    if (!isPageReadOnly || !selectedPage || !currentStage?.id || startableCurrentCell) return null;
    const me = getStoredCurrentUserId();
    const blockedCell = gridTasks.find(
      (t) =>
        t.pipelineStageId === currentStage.id &&
        (t.pageId === selectedPage.id || !t.pageId) &&
        t.status === 'Assigned' &&
        !t.isStartable &&
        (!me || t.assigneeUserId === me),
    );
    if (!blockedCell) return null;
    for (let idx = activeStageIndex - 1; idx >= 0; idx--) {
      const prevStage = artistStages[idx];
      if (!prevStage) continue;
      const prevCells = gridTasks.filter(
        (t) =>
          t.pipelineStageId === prevStage.id &&
          t.status !== 'Cancelled' &&
          (!t.pageId || t.pageId === selectedPage.id),
      );
      if (prevCells.length > 0 && prevCells.some((t) => t.status !== 'Approved')) {
        return prevStage.label;
      }
    }
    return artistStages[activeStageIndex - 1]?.label ?? null;
  }, [
    isPageReadOnly,
    selectedPage,
    currentStage?.id,
    startableCurrentCell,
    gridTasks,
    activeStageIndex,
    artistStages,
  ]);
  const [isStartingCell, setIsStartingCell] = useState(false);

  const handleStartCurrentCell = async () => {
    if (!startableCurrentCell || !currentChapterId || isStartingCell) return;
    setIsStartingCell(true);
    try {
      const started = await assignmentService.startStageTask(
        currentChapterId,
        startableCurrentCell.id,
      );
      setGridTasks((prev) =>
        prev.map((t) =>
          t.id === startableCurrentCell.id
            ? { ...t, ...started, id: t.id, status: started?.status ?? 'InProgress' }
            : t,
        ),
      );
    } catch (err: any) {
      toast.error(t('artist.deskView.startCellErrorTitle'), err?.message || '');
    } finally {
      setIsStartingCell(false);
    }
  };

  const activeReworkDisplay = useMemo(() => {
    if (gridTasks.length === 0) return null;
    const me = getStoredCurrentUserId();
    const pageCells = gridTasks.filter(
      (cell) => !cell.pageId || !selectedPage || cell.pageId === selectedPage.id,
    );
    const hasStageMatchInGrid = Boolean(
      currentStage?.id && pageCells.some((cell) => cell.pipelineStageId === currentStage.id),
    );
    const stagePageCells = hasStageMatchInGrid
      ? pageCells.filter((cell) => cell.pipelineStageId === currentStage?.id)
      : pageCells;
    const reworkCell = stagePageCells.find(
      (cell) =>
        cell.status === 'ReworkRequired' &&
        (me ? cell.assigneeUserId === me : Boolean(cell.assigneeUserId)),
    );
    return reworkCell ? resolveReworkReasonDisplay(reworkCell) : null;
  }, [gridTasks, selectedPage, currentStage?.id]);

  // Q27/REV-09: Panel cần xem/sửa lại theo StageTaskDto.flaggedPanelIds (rỗng = cả trang)
  const { flaggedPanelIdSet, flaggedPanelNumbers, activeFlaggedCell, isCurrentStageCellApproved } =
    useMemo(() => {
      if (!selectedPage || gridTasks.length === 0) {
        return {
          flaggedPanelIdSet: new Set<string>(),
          flaggedPanelNumbers: [] as number[],
          activeFlaggedCell: null as StageTaskDto | null,
          isCurrentStageCellApproved: false,
        };
      }
      const me = getStoredCurrentUserId();
      const pageCells = gridTasks.filter(
        (cell) => cell.status !== 'Cancelled' && (!cell.pageId || cell.pageId === selectedPage.id),
      );
      const lettererStageId = isLettererRole
        ? gridStages.find((s) => String(s.allowedRole || '').toUpperCase() === 'LETTERER')?.id
        : undefined;
      const targetStageId = lettererStageId ?? currentStage?.id;
      const hasStageMatch = Boolean(
        targetStageId && pageCells.some((cell) => cell.pipelineStageId === targetStageId),
      );
      const stagePageCells = hasStageMatch
        ? pageCells.filter((cell) => cell.pipelineStageId === targetStageId)
        : pageCells;

      const approved = stagePageCells.some((cell) => cell.status === 'Approved');
      const flaggedCells = stagePageCells.filter(
        (cell) =>
          (cell.status === 'ReworkRequired' || cell.isInputOutdated) &&
          (!me || !cell.assigneeUserId || cell.assigneeUserId === me),
      );
      const idSet = new Set<string>();
      for (const cell of flaggedCells) {
        for (const pid of cell.flaggedPanelIds ?? []) {
          if (pid) idSet.add(pid);
        }
      }
      const nums = Array.from(
        new Set(
          currentPagePanels
            .filter((p) => idSet.has(p.id))
            .map((p, idx) => p.panelNumber || idx + 1),
        ),
      ).sort((a, b) => a - b);
      return {
        flaggedPanelIdSet: idSet,
        flaggedPanelNumbers: nums,
        activeFlaggedCell: flaggedCells[0] ?? null,
        isCurrentStageCellApproved: approved,
      };
    }, [selectedPage, gridTasks, gridStages, isLettererRole, currentStage?.id, currentPagePanels]);

  const currentPageStageArtworks = useMemo(
    () => (selectedPage ? stageArtworksByPageId[selectedPage.id] || [] : []),
    [selectedPage, stageArtworksByPageId],
  );
  const currentPageShownArtworks = useMemo(
    () => (selectedPage ? shownArtworksByPageId[selectedPage.id] || [] : []),
    [selectedPage, shownArtworksByPageId],
  );
  // Ink/Color chưa có tranh: ảnh đang hiện là bản công đoạn trước để vẽ tiếp, chưa phải bài của công đoạn này.
  const referenceArtwork =
    isInkOrColorStage &&
    currentPageStageArtworks.length === 0 &&
    !currentSketch?.imageUrl.startsWith('blob:')
      ? (currentPageShownArtworks.find((art) => art.id === currentSketch?.id) ??
        currentPageShownArtworks[0])
      : undefined;
  const referenceStageLabel = workStageLabel(
    artistStages.find((s) => s.id === referenceArtwork?.pipelineStageId)?.label ?? '',
  );
  const replacedFindingIds = useMemo(
    () =>
      new Set(
        currentPageVisualDeviations
          .filter((d) => isDeviationOnReplacedArtwork(d, currentPageShownArtworks))
          .map((d) => d.findingId),
      ),
    [currentPageVisualDeviations, currentPageShownArtworks],
  );
  // Cột Khung theo đúng ảnh đang hiện trên canvas: tab Cả trang và ảnh cả trang mới hơn ảnh khung.
  const isPageArtworkCurrent =
    artworkUploadMode === 'page' &&
    Boolean(currentSketch) &&
    resolveDefaultArtworkUploadMode({
      stageArtworks: currentPageShownArtworks,
      hasPersistedPanels: currentPagePanels.length > 0,
      hasPendingPanelUpload: hasPendingCurrentPageArtwork,
    }) === 'page' &&
    currentPageShownArtworks.length > 0;
  const panelOverlayDisplay = resolvePanelOverlayDisplay({
    panelCount: currentPagePanels.length,
    uploadMode: artworkUploadMode,
    // Ảnh cả trang vừa tách xong thì canvas hiện các khung thay cho ảnh gốc.
    hasFullPageArtwork: Boolean(currentSketch) && !showSplitResult,
    isPageReadOnly,
    isLetterStage,
    isLettererRole,
  });
  const versionStripSlot = resolveArtworkVersionStripSlot({
    hasChapterAndPage: Boolean(currentChapterId && selectedPage),
    isLettererRole,
    stageArtworks: currentPageStageArtworks,
    panelCount: currentPagePanels.length,
    selectedPanelId,
    isSidebarDrawerOpen: Boolean(isSidebarDrawerOpen),
  });
  // Cảnh báo của ảnh cũ nằm trong đúng phiên bản bị chấm; chỉ cảnh báo không tìm thấy bản mới ở lại mục Vision.
  const versionScope = resolveVersionScope({
    versions: currentPageStageArtworks,
    selectedPanelId,
    panels: currentPagePanels,
    pageIsCurrent: isPageArtworkCurrent,
  });
  const listedVersionIds = new Set(
    versionStripSlot === 'none'
      ? []
      : [...versionScope.scoped, ...versionScope.replaced].map((v) => v.id),
  );
  const isListedWithVersion = (d: (typeof currentPageVisualDeviations)[number]) =>
    replacedFindingIds.has(d.findingId) &&
    Boolean(d.assetReferenceId && listedVersionIds.has(d.assetReferenceId));
  // Báo cáo không kèm ảnh thiết kế: chỉ lấy từ Bible khi đúng phiên bản đã dùng để chấm.
  const findingsWithSheet = withDesignSheets(currentPageVisualDeviations, bibleEntities ?? []);
  const versionFindings = findingsWithSheet.filter(isListedWithVersion);
  const visionFindings = findingsWithSheet.filter((d) => !isListedWithVersion(d));
  const currentStageTaskId = gridTasks.find(
    (task) =>
      task.pipelineStageId === currentStageId && (!task.pageId || task.pageId === selectedPage?.id),
  )?.id;

  const validateArtworkFile = useCallback(
    (file: File) => {
      if (
        !ALLOWED_ARTWORK_IMAGE_TYPES.includes(
          file.type as (typeof ALLOWED_ARTWORK_IMAGE_TYPES)[number],
        )
      ) {
        toast.error(t('artist.deskView.invalidImageTitle'), t('artist.deskView.invalidImageType'));
        return false;
      }
      if (file.size > MAX_ARTWORK_IMAGE_BYTES) {
        toast.error(
          t('artist.deskView.invalidImageTitle'),
          t('artist.deskView.imageTooLarge', {
            max: Math.round(MAX_ARTWORK_IMAGE_BYTES / 1024 / 1024),
          }),
        );
        return false;
      }
      return true;
    },
    [t, toast],
  );

  const reportPreflightFailures = useCallback(
    (failures: PreflightArtworkFailure[]) => {
      const panelNums = failures.map((f) => `#${f.panelNumber}`).join(', ');
      const hasOversized = failures.some((f) => f.reason === 'oversized');
      toast.error(
        t('artist.deskView.preflightArtworkErrorTitle'),
        hasOversized
          ? t('artist.deskView.preflightArtworkOversizedDesc', {
              panels: panelNums,
              max: Math.round(MAX_ARTWORK_IMAGE_BYTES / 1024 / 1024),
            })
          : t('artist.deskView.preflightArtworkCorruptDesc', { panels: panelNums }),
      );
    },
    [t, toast],
  );

  // Persist the current dirty layout. Saving never prevents later layout changes.
  const handleSaveLayout = useCallback(async () => {
    if (isPageReadOnly && !isResubmitArtworkOnly) {
      toast.error(t('artist.deskView.noOpenSlotOnPage'));
      return;
    }
    if (!selectedPage || currentPagePanels.length === 0) return;
    const targetPage = selectedPage;
    if (isLayoutLockedForArtwork) {
      const pending = [...currentPagePanels]
        .sort((a, b) => (a.readingOrder || a.panelNumber) - (b.readingOrder || b.panelNumber))
        .map((panel, idx) => ({ panel, idx, artwork: currentPageArtworks[panel.id] }))
        .filter((entry): entry is { panel: PanelDto; idx: number; artwork: PanelArtworkData } =>
          Boolean(entry.artwork?.pendingUpload),
        );
      if (!currentChapterId || pending.length === 0) return;
      setIsApplyingTemplate(true);
      try {
        const preflight = await preflightPanelArtworkBlobs(
          pending.map(({ panel, idx, artwork }) => ({
            panelId: panel.id,
            panelNumber: panel.panelNumber || panel.readingOrder || idx + 1,
            imageUrl: artwork.imageUrl,
            fileName: artwork.fileName,
          })),
          MAX_ARTWORK_IMAGE_BYTES,
        );
        if (!preflight.ok) {
          reportPreflightFailures(preflight.failures);
          return;
        }
        const currentStg = artistStages[currentStageIndex];
        const stageId = currentStg?.id && isGuid(currentStg.id) ? currentStg.id : undefined;
        for (const { panel } of pending) {
          const file = preflight.filesByPanelId.get(panel.id)!;
          await artworkService.uploadArtwork(
            currentChapterId,
            targetPage.id,
            file,
            stageId,
            undefined,
            undefined,
            panel.id,
          );
        }
        // Gỡ ảnh tạm của các khung vừa tải trước khi nạp lại; nếu không, ảnh tạm (sắp bị revoke)
        // đè ảnh đã lưu trên server và khung hiện ảnh vỡ.
        setPanelArtworksByPageId((prev) =>
          dropUploadedArtworks(
            prev,
            targetPage.id,
            pending.map(({ panel }) => panel.id),
          ),
        );
        await loadPageArtworks(currentChapterId, [targetPage], currentStageId, {
          [targetPage.id]: currentPagePanels,
        });
        pending.forEach(({ artwork }) => {
          if (artwork.imageUrl.startsWith('blob:')) URL.revokeObjectURL(artwork.imageUrl);
        });
        const sketch = fullPageSketchesByPageId[targetPage.id];
        if (sketch?.imageUrl.startsWith('blob:')) URL.revokeObjectURL(sketch.imageUrl);
        setFullPageSketchesByPageId((prev) => {
          const next = { ...prev };
          delete next[targetPage.id];
          return next;
        });
        setArtworkUploadModeByPageId((prev) => ({ ...prev, [targetPage.id]: 'panel' }));
        toast.success(t('artist.deskView.saveImagesSuccessTitle'), '');
      } catch (err: any) {
        if (isForbiddenError(err)) markForbidden();
        if (isPageApprovedError(err)) {
          notifyPageApproved(err, targetPage.id);
        } else if (isPageAwaitingReviewError(err)) {
          notifyPageAwaitingReview(err, targetPage.id);
        } else {
          toast.error(
            t('artist.deskView.uploadErrorTitle'),
            err?.response?.data?.error ||
              err?.response?.data?.message ||
              err?.message ||
              t('artist.deskView.uploadR2Error'),
          );
        }
      } finally {
        setIsApplyingTemplate(false);
      }
      return;
    }
    if (isCurrentPageLayoutSaved) return;
    const templateId = activeTemplateByPageId[targetPage.id];
    const template =
      frameTemplates.find((t) => t.id === templateId) ||
      DEFAULT_FRAME_TEMPLATES.find((t) => t.id === templateId);

    if (isGuid(targetPage.id)) {
      setIsApplyingTemplate(true);
      try {
        const preflightItems = currentChapterId
          ? [...currentPagePanels]
              .sort((a, b) => (a.readingOrder || a.panelNumber) - (b.readingOrder || b.panelNumber))
              .map((panel, idx) => ({ panel, idx, artwork: currentPageArtworks[panel.id] }))
              .filter(
                (entry): entry is { panel: PanelDto; idx: number; artwork: PanelArtworkData } =>
                  Boolean(
                    entry.artwork &&
                    (entry.artwork.pendingUpload || entry.artwork.imageUrl.startsWith('blob:')),
                  ),
              )
              .map(({ panel, idx, artwork }) => ({
                panelId: panel.id,
                panelNumber: panel.panelNumber || panel.readingOrder || idx + 1,
                imageUrl: artwork.imageUrl,
                fileName: artwork.fileName,
              }))
          : [];

        let preflightFiles = new Map<string, File>();
        if (preflightItems.length > 0) {
          const preflight = await preflightPanelArtworkBlobs(
            preflightItems,
            MAX_ARTWORK_IMAGE_BYTES,
          );
          if (!preflight.ok) {
            reportPreflightFailures(preflight.failures);
            return;
          }
          preflightFiles = preflight.filesByPanelId;
        }

        const requestPanels = currentPagePanels.map((panel) => ({
          panelNumber: panel.panelNumber,
          boundingBox: panel.boundingBox,
          direction: panel.direction,
        }));
        const result =
          templateId && !templateId.startsWith('builtin-')
            ? await frameTemplateService.applyFrameTemplate(targetPage.id, templateId)
            : await panelService.replacePageLayout(targetPage.id, requestPanels);
        const reloadedPanels = await panelService.getPanelsByPage(targetPage.id);
        const savedPanels = [...reloadedPanels].sort(
          (a, b) => (a.readingOrder || a.panelNumber) - (b.readingOrder || b.panelNumber),
        );

        setPanelsByPageId((prev) => ({ ...prev, [targetPage.id]: savedPanels }));
        setPersistedPanelsByPageId((prev) => ({ ...prev, [targetPage.id]: savedPanels }));
        setPanelPageMap((prev) => {
          const next = { ...prev };
          currentPagePanels.forEach((panel) => {
            delete next[panel.id];
          });
          savedPanels.forEach((panel) => {
            next[panel.id] = {
              pageId: targetPage.id,
              pageNumber: targetPage.pageNumber,
              panelNumber: panel.panelNumber || panel.readingOrder || 1,
            };
          });
          return next;
        });
        setPages((prev) =>
          prev.map((page) =>
            page.id === targetPage.id ? { ...page, elementsCount: savedPanels.length } : page,
          ),
        );
        // Ảnh trên các khung (tách từ phác thảo, nạp khi chưa lưu, hoặc chuyển từ bố cục cũ) được
        // tải lên khung mới cùng vị trí trong thứ tự đọc; trước đây chúng mất khi nạp lại từ server.
        const failedUploads: Record<string, PanelArtworkData> = {};
        if (currentChapterId) {
          const byOrder = (panels: PanelDto[]) =>
            [...panels].sort(
              (a, b) => (a.readingOrder || a.panelNumber) - (b.readingOrder || b.panelNumber),
            );
          const oldOrdered = byOrder(currentPagePanels);
          const currentStg = artistStages[currentStageIndex];
          const stageId = currentStg?.id && isGuid(currentStg.id) ? currentStg.id : undefined;
          const uploadedUrls: string[] = [];
          // Tải lần lượt: mỗi lần tải tạo phiên bản mới của trang, server từ chối (409) các lần
          // tải đồng thời lên cùng trang.
          for (const [idx, oldPanel] of oldOrdered.entries()) {
            const artwork = currentPageArtworks[oldPanel.id];
            const target = savedPanels[idx];
            // Lưu bố cục tạo khung mới (mã mới) trên server: ảnh đang hiện trên khung (mới cắt,
            // mới nạp, hoặc ảnh cũ được chuyển theo thứ tự đọc) phải gán lại vào khung mới.
            if (!artwork || !target || artwork.panelId === target.id) continue;
            try {
              const preflightedFile = preflightFiles.get(oldPanel.id);
              const file =
                preflightedFile ??
                (await (async () => {
                  const blob = await (await fetch(artwork.imageUrl)).blob();
                  return new File([blob], artwork.fileName, { type: blob.type || 'image/png' });
                })());
              await artworkService.uploadArtwork(
                currentChapterId,
                targetPage.id,
                file,
                stageId,
                undefined,
                undefined,
                target.id,
              );
              uploadedUrls.push(artwork.imageUrl);
            } catch (uploadErr) {
              console.warn(`Không tải lên được ảnh khung #${target.panelNumber}:`, uploadErr);
              failedUploads[target.id] = {
                ...artwork,
                panelId: target.id,
                panelNumber: target.panelNumber || idx + 1,
              };
            }
          }
          await loadPageArtworks(currentChapterId, [targetPage], currentStageId, {
            [targetPage.id]: savedPanels,
          });
          uploadedUrls.forEach((url) => {
            if (url.startsWith('blob:')) URL.revokeObjectURL(url);
          });
          const failedCount = Object.keys(failedUploads).length;
          if (failedCount > 0) {
            setPanelArtworksByPageId((prev) => ({
              ...prev,
              [targetPage.id]: { ...(prev[targetPage.id] || {}), ...failedUploads },
            }));
            toast.warning(
              t('artist.deskView.pendingUploadFailedTitle', { count: failedCount }),
              t('artist.deskView.pendingUploadFailedDesc'),
            );
          }
        }
        if (result.unassignedArtworkCount > 0) {
          toast.warning(
            t('artist.deskView.unassignedArtworksWarning', {
              count: result.unassignedArtworkCount,
            }),
            '',
          );
        }
      } catch (err: any) {
        if (isForbiddenError(err)) markForbidden();
        const backendMsg =
          err?.response?.data?.message ||
          err?.response?.data?.error ||
          err?.data?.message ||
          err?.data?.error ||
          err?.message;
        setTemplateError(backendMsg || t('artist.deskView.saveLayoutServerError'));
        const status = err?.status || err?.response?.status;
        if (isPageApprovedError(err)) {
          notifyPageApproved(err, targetPage.id);
        } else if (isPageAwaitingReviewError(err)) {
          notifyPageAwaitingReview(err, targetPage.id);
        } else if (
          (status === 403 ||
            status === 409 ||
            status === 400 ||
            err?.code === 'FORBIDDEN' ||
            err?.code === 'CONFLICT') &&
          backendMsg
        ) {
          toast.error(backendMsg);
        } else {
          toast.error(
            t('artist.deskView.saveLayoutErrorTitle'),
            backendMsg || t('artist.deskView.saveLayoutErrorDesc'),
          );
        }
        return;
      } finally {
        setIsApplyingTemplate(false);
      }
    }

    setSavedLayoutByPageId((prev) => ({ ...prev, [targetPage.id]: true }));
    const sketch = fullPageSketchesByPageId[targetPage.id];
    if (sketch?.imageUrl.startsWith('blob:')) URL.revokeObjectURL(sketch.imageUrl);
    setFullPageSketchesByPageId((prev) => {
      const next = { ...prev };
      delete next[targetPage.id];
      return next;
    });
    setArtworkUploadModeByPageId((prev) => ({ ...prev, [targetPage.id]: 'panel' }));
    toast.success(
      t('artist.deskView.saveLayoutSuccessTitle'),
      t('artist.deskView.saveLayoutSuccessDesc', {
        page: targetPage.pageNumber,
        template: template?.name || t('artist.deskView.templateFallback'),
      }),
    );
  }, [
    t,
    activeTemplateByPageId,
    artistStages,
    currentPageArtworks,
    currentPagePanels,
    currentChapterId,
    currentStageId,
    currentStageIndex,
    frameTemplates,
    fullPageSketchesByPageId,
    isCurrentPageLayoutSaved,
    isInkOrColorStage,
    isLayoutLockedForArtwork,
    isPageReadOnly,
    isResubmitArtworkOnly,
    loadPageArtworks,
    reportPreflightFailures,
    selectedPage,
    toast,
  ]);

  // Nạp tranh vào ô khung
  const handleUploadPanelArtwork = useCallback(
    async (panelId: string, panelNum: number, file: File) => {
      if (!selectedPage) return;
      if (artworkUploadMode !== 'panel' || uploadingPanelId || !validateArtworkFile(file)) return;
      if (!canUploadCurrentPageArtwork) {
        toast.error(t('artist.deskView.noUploadPermission'));
        return;
      }

      const targetPanel = currentPagePanels.find(
        (panel) => panel.id === panelId || panel.panelNumber === panelNum,
      );
      if (targetPanel) {
        const pageWidth = selectedPage.widthPx || 1200;
        const pageHeight = selectedPage.heightPx || 1800;
        const frame = parseBoundingBox(targetPanel.boundingBox, pageWidth, pageHeight);
        const image = await readImageDimensions(file);
        if (
          image &&
          isPanelImageAspectRatioMismatched(image.width, image.height, frame.pixelW, frame.pixelH)
        ) {
          const accepted = await confirm({
            title: t('artist.deskView.panelAspectRatioMismatchTitle'),
            description: t('artist.deskView.panelAspectRatioMismatchDesc', {
              panel: targetPanel.panelNumber || panelNum,
              expected: formatAspectRatio(frame.pixelW, frame.pixelH),
              actual: formatAspectRatio(image.width, image.height),
            }),
            confirmLabel: t('artist.deskView.panelAspectRatioKeep'),
            cancelLabel: t('artist.canvaSidebar.cancelBtn'),
            variant: 'warning',
          });
          if (!accepted) return;
        }
      }

      setUploadingPanelId(panelId);
      // Bố cục chưa lưu thì khung chưa có mã trên server: giữ ảnh ở máy, tải lên khi lưu bố cục.
      const isLayoutSaved = Boolean(savedLayoutByPageId[selectedPage.id]);
      const shouldPersistToServer = Boolean(
        isLayoutSaved &&
        currentChapterId &&
        isGuid(selectedPage.id) &&
        isGuid(panelId) &&
        artworkService?.uploadArtwork,
      );

      if (shouldPersistToServer) {
        try {
          const currentStg = artistStages[currentStageIndex];
          const stageId = currentStg?.id && isGuid(currentStg.id) ? currentStg.id : undefined;
          const uploadedRef = await artworkService.uploadArtwork(
            currentChapterId!,
            selectedPage.id,
            file,
            stageId,
            undefined,
            undefined,
            panelId,
          );
          if (uploadedRef?.id) {
            setStageArtworksByPageId((prev) => {
              const existing = prev[selectedPage.id] || [];
              if (existing.some((item) => item.id === uploadedRef.id)) return prev;
              return { ...prev, [selectedPage.id]: [...existing, uploadedRef] };
            });
          }
        } catch (err: any) {
          if (isForbiddenError(err)) markForbidden();
          const errorMsg =
            err?.response?.data?.error ||
            err?.response?.data?.message ||
            err?.data?.error ||
            err?.data?.message ||
            err?.message ||
            t('artist.deskView.uploadR2Error');
          const status = err?.status || err?.response?.status;
          const isDirectBackendErr =
            status === 403 ||
            status === 409 ||
            status === 400 ||
            err?.code === 'FORBIDDEN' ||
            err?.code === 'CONFLICT';
          if (isPageApprovedError(err)) {
            notifyPageApproved(err);
          } else if (isPageAwaitingReviewError(err)) {
            notifyPageAwaitingReview(err, selectedPage?.id);
          } else if (isDirectBackendErr) {
            toast.error(errorMsg);
          } else {
            toast.error(
              t('artist.deskView.uploadErrorTitle'),
              t('artist.deskView.uploadErrorDesc', { panel: panelNum, error: errorMsg }),
            );
          }
          setUploadingPanelId(null);
          return;
        }
      }

      const objectUrl = URL.createObjectURL(file);
      const newArtwork: PanelArtworkData = {
        id: `art-${panelId}-${Date.now()}`,
        panelId,
        panelNumber: panelNum,
        imageUrl: objectUrl,
        fileName: file.name,
        uploadedAt: new Date().toISOString(),
        source: 'upload',
        pendingUpload: !isLayoutSaved,
      };

      setPanelArtworksByPageId((prev) => ({
        ...prev,
        [selectedPage.id]: {
          ...(prev[selectedPage.id] || {}),
          [panelId]: newArtwork,
        },
      }));

      toast.success(
        t('artist.deskView.uploadSuccessTitle'),
        isLayoutSaved
          ? t('artist.deskView.uploadSuccessDesc', { file: file.name, panel: panelNum })
          : t('artist.deskView.uploadPendingDesc', { file: file.name, panel: panelNum }),
      );
      setUploadingPanelId(null);
    },
    [
      selectedPage,
      artworkUploadMode,
      uploadingPanelId,
      validateArtworkFile,
      canUploadCurrentPageArtwork,
      currentPagePanels,
      currentChapterId,
      confirm,
      artistStages,
      currentStageIndex,
      savedLayoutByPageId,
      toast,
      t,
    ],
  );

  // Xóa tranh khỏi ô khung
  const handleRemovePanelArtwork = useCallback(
    (panelId: string, panelNum: number) => {
      if (!selectedPage) return;
      if (!canUploadCurrentPageArtwork) {
        toast.error(t('artist.deskView.noUploadPermission'));
        return;
      }
      const removed = panelArtworksByPageId[selectedPage.id]?.[panelId];
      setPanelArtworksByPageId((prev) => {
        const pageArts = { ...(prev[selectedPage.id] || {}) };
        delete pageArts[panelId];
        return { ...prev, [selectedPage.id]: pageArts };
      });
      // Ảnh chỉ ở máy (chưa tải lên): gỡ khỏi khung là bỏ hẳn, giải phóng bộ nhớ.
      if (removed?.pendingUpload) revokeArtworkUrls([removed]);
      toast.info(
        t('artist.deskView.removeArtTitle'),
        t('artist.deskView.removeArtDesc', { panel: panelNum }),
      );
    },
    [selectedPage, canUploadCurrentPageArtwork, panelArtworksByPageId, toast, t],
  );

  // Áp dụng mẫu khung tranh tham khảo vào TRANG HIỆN TẠI (chế độ nháp, chuyển đổi mượt mà)
  const handleSelectTemplate = async (template: FrameTemplateDto) => {
    if (!selectedPage) return;
    if (isInkOrColorStage) {
      toast.error(t('artist.deskView.onlyPencilCanEditLayout'));
      return;
    }
    if (isPageReadOnly) {
      toast.error(t('artist.deskView.noOpenSlotOnPage'));
      return;
    }
    const targetPage = selectedPage;

    if (hasCurrentPageArtwork) {
      const accepted = await confirm({
        title: t('artist.deskView.switchTemplateTitle'),
        description: t('artist.deskView.switchTemplateDesc'),
        confirmLabel: t('artist.deskView.switchTemplateConfirm'),
        cancelLabel: t('artist.deskView.keepCurrentLayout'),
        variant: 'warning',
      });
      if (!accepted) return;
    }

    setTemplateError(null);

    const nowIso = new Date().toISOString();
    const localPanels: PanelDto[] = template.slots.map((slot, idx) => ({
      id: `tpl-panel-${targetPage.id}-${idx + 1}`,
      pageId: targetPage.id,
      panelNumber: idx + 1,
      readingOrder: idx + 1,
      boundingBox: JSON.stringify({
        normalized: { x: slot.x, y: slot.y, w: slot.w, h: slot.h },
        corners: slot.corners || undefined,
        borderless: Boolean(slot.borderless),
        pageWidthPx: targetPage.widthPx || 1200,
        pageHeightPx: targetPage.heightPx || 1800,
      }),
      createdAt: nowIso,
    }));

    const carried = carryArtworksByReadingOrder(
      currentPagePanels,
      localPanels,
      currentPageArtworks,
      orphanedArtworksByPageId[targetPage.id] || [],
    );
    setPanelsByPageId((prev) => ({ ...prev, [targetPage.id]: localPanels }));
    setPageManuallyEdited(targetPage.id, true);
    setPanelArtworksByPageId((prev) => ({ ...prev, [targetPage.id]: carried.mapped }));
    setOrphanedArtworksByPageId((prev) => ({ ...prev, [targetPage.id]: carried.orphans }));
    setSavedLayoutByPageId((prev) => ({ ...prev, [targetPage.id]: false }));
    setActiveTemplateByPageId((prev) => ({ ...prev, [targetPage.id]: template.id }));
    setArtworkUploadModeByPageId((prev) => ({ ...prev, [targetPage.id]: 'panel' }));
    setPages((prev) =>
      prev.map((pg) =>
        pg.id === targetPage.id ? { ...pg, elementsCount: localPanels.length } : pg,
      ),
    );
    if (carried.orphans.length > 0) {
      toast.warning(
        t('artist.deskView.unassignedArtworksWarning', { count: carried.orphans.length }),
        t('artist.deskView.artworksInHistoryDesc'),
      );
    }
  };

  // Xoá khung tham khảo của trang hiện tại (trở về giấy trắng)
  const handleClearTemplate = async () => {
    if (!selectedPage) return;
    if (isInkOrColorStage) {
      toast.error(t('artist.deskView.onlyPencilCanEditLayout'));
      return;
    }
    if (isPageReadOnly) {
      toast.error(t('artist.deskView.noOpenSlotOnPage'));
      return;
    }
    const targetPage = selectedPage;

    if (hasCurrentPageArtwork) {
      const accepted = await confirm({
        title: t('artist.deskView.clearTemplateTitle'),
        description: t('artist.deskView.clearTemplateDesc'),
        confirmLabel: t('artist.deskView.clearTemplateConfirm'),
        cancelLabel: t('artist.deskView.keepCurrentLayout'),
        variant: 'warning',
      });
      if (!accepted) return;
    }

    setTemplateError(null);
    const orphaned = [
      ...(orphanedArtworksByPageId[targetPage.id] || []),
      ...Object.values(currentPageArtworks),
    ];
    setSavedLayoutByPageId((prev) => ({ ...prev, [targetPage.id]: false }));
    setPanelArtworksByPageId((prev) => ({ ...prev, [targetPage.id]: {} }));
    setOrphanedArtworksByPageId((prev) => ({ ...prev, [targetPage.id]: orphaned }));

    setPanelsByPageId((prev) => {
      const next = { ...prev };
      delete next[targetPage.id];
      return next;
    });
    setPageManuallyEdited(targetPage.id, false);
    setActiveTemplateByPageId((prev) => {
      const next = { ...prev };
      delete next[targetPage.id];
      return next;
    });
    setPages((prev) =>
      prev.map((pg) => (pg.id === targetPage.id ? { ...pg, elementsCount: 0 } : pg)),
    );

    if (orphaned.length > 0) {
      toast.warning(
        t('artist.deskView.unassignedArtworksWarning', { count: orphaned.length }),
        t('artist.deskView.artworksInHistoryDesc'),
      );
    }
  };

  // Nạp ảnh cả trang để tách khung: CHỈ giữ trên máy (blob URL), không tải lên máy chủ.
  // Tầng 1 nhận diện trực tiếp trên trình duyệt (XY-cut); khi <= 1 khung hoặc Artist bấm "Cắt lại"
  // (chưa chỉnh tay ở Pencil) sẽ gọi Tầng 2 sang Backend OpenCV (/split-artwork, không lưu gì).
  // Khi lưu bố cục chỉ các khung đã cắt được tải lên, tránh ảnh cả trang đè thứ tự ưu tiên ghép trang.
  const handleUploadFullPageSketch = async (file: File, forcePageMode = false) => {
    if (!selectedPage) return;
    if ((!forcePageMode && artworkUploadMode !== 'page') || !validateArtworkFile(file)) return;
    if (forcePageMode && artworkUploadMode !== 'page') {
      setArtworkUploadModeByPageId((prev) => ({ ...prev, [selectedPage.id]: 'page' }));
    }
    if (isPageReadOnly && !isResubmitArtworkOnly) {
      toast.error(t('artist.deskView.noOpenSlotOnPage'));
      return;
    }
    const targetPage = selectedPage;
    // Trang đã có tranh lưu mà chưa nạp ảnh cả trang: thanh công cụ đã hỏi trước khi mở hộp chọn file.
    const replaceConfirmed = hasPendingCurrentPageArtwork || !currentSketch;
    if (hasPendingCurrentPageArtwork) {
      const accepted = await confirm({
        title: t('artist.deskView.resplitTitle'),
        description: t('artist.deskView.switchTemplateDesc'),
        confirmLabel: t('artist.deskView.resplitConfirm'),
        cancelLabel: t('artist.deskView.keepCurrentLayout'),
        variant: 'warning',
      });
      if (!accepted) return;

      const pending = Object.values(currentPageArtworks).filter((artwork) => artwork.pendingUpload);
      revokeArtworkUrls(pending);
      setPanelArtworksByPageId((prev) => ({
        ...prev,
        [targetPage.id]: Object.fromEntries(
          Object.entries(prev[targetPage.id] || {}).filter(([, artwork]) => !artwork.pendingUpload),
        ),
      }));
      if (!isLayoutLockedForArtwork) {
        const persistedPanels = persistedPanelsByPageId[targetPage.id] || [];
        setPanelsByPageId((prev) => ({ ...prev, [targetPage.id]: persistedPanels }));
        setSavedLayoutByPageId((prev) => ({
          ...prev,
          [targetPage.id]: persistedPanels.length > 0,
        }));
      }
    }
    const previous = fullPageSketchesByPageId[targetPage.id];
    if (previous && previous.imageUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previous.imageUrl);
    }

    const imageUrl = URL.createObjectURL(file);
    setFullPageSketchesByPageId((prev) => ({
      ...prev,
      [targetPage.id]: { imageUrl, fileName: file.name, isVisible: true },
    }));
    setPageManuallyEdited(targetPage.id, false);
    setPendingAutoSplit({ pageId: targetPage.id, imageUrl, replaceConfirmed });
  };

  const markSketchSplit = (pageId: string, imageUrl: string) => {
    setFullPageSketchesByPageId((prev) =>
      prev[pageId]?.imageUrl === imageUrl
        ? { ...prev, [pageId]: { ...prev[pageId], isSplit: true } }
        : prev,
    );
  };

  // Bật/tắt hiển thị ảnh phác thảo phía dưới
  const handleToggleSketchVisibility = () => {
    if (!selectedPage || !currentSketch) return;
    const targetPage = selectedPage;
    setFullPageSketchesByPageId((prev) => ({
      ...prev,
      [targetPage.id]: {
        ...prev[targetPage.id],
        isVisible: !prev[targetPage.id].isVisible,
      },
    }));
  };

  // Gỡ ảnh phác thảo
  const handleRemoveSketch = () => {
    if (!selectedPage) return;
    if (isInkOrColorStage) {
      toast.error(t('artist.deskView.onlyPencilCanEditLayout'));
      return;
    }
    if (isPageReadOnly) {
      toast.error(t('artist.deskView.noOpenSlotOnPage'));
      return;
    }
    const targetPage = selectedPage;
    setFullPageSketchesByPageId((prev) => {
      const next = { ...prev };
      delete next[targetPage.id];
      return next;
    });
    toast.info(t('artist.deskView.sketchRemovedTitle'), '');
  };

  // Cắt lại ảnh từng khung từ ảnh cả trang theo đúng bố cục khung hiện tại (hỗ trợ corners và inset lồng nhau).
  // Ô khung đang lấy từ ảnh cả trang: tải riêng phần của khung, không tạo phiên bản ảnh khung mới.
  const handleDownloadPanelCrop = async (panelId: string) => {
    const panel = currentPagePanels.find((p) => p.id === panelId);
    if (!panel || !currentSketch || !selectedPage) return;
    try {
      const { url, file } = await cropPanelFromPage(
        currentSketch.imageUrl,
        panel,
        selectedPage.widthPx || 1200,
        selectedPage.heightPx || 1800,
        `page-${selectedPage.pageNumber}-panel-${panel.panelNumber || panel.readingOrder || 1}`,
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast.error(t('artist.crop.loadSourceError'), '');
    }
  };

  const cropPanelsFromSketch = async (
    targetPage: PageDto,
    sketch: PageSketch,
    successToastKey: string,
  ) => {
    if (currentPagePanels.length === 0) {
      toast.warning(
        t(
          isInkOrColorStage
            ? 'artist.deskView.noPencilPanelsTitle'
            : 'artist.deskView.noPanelsFoundTitle',
        ),
        '',
      );
      return;
    }
    setIsDetectingPanels(true);
    setSplitErrorImageUrl(null);
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error(t('artist.crop.loadSourceError')));
        img.src = sketch.imageUrl;
      });
      const naturalW = img.naturalWidth || img.width;
      const naturalH = img.naturalHeight || img.height;
      if (!naturalW || !naturalH) {
        throw new Error(t('artist.crop.loadSourceError'));
      }

      const pageW = targetPage.widthPx || 1200;
      const pageH = targetPage.heightPx || 1800;

      if (
        isAspectRatioMismatched(naturalW, naturalH, pageW, pageH, ASPECT_RATIO_CONFIRM_TOLERANCE)
      ) {
        const accepted = await confirm({
          title: t('artist.deskView.aspectRatioMismatchTitle'),
          description: t('artist.deskView.aspectRatioMismatchConfirmDesc', {
            imageSize: `${naturalW}×${naturalH}`,
            pageSize: `${pageW}×${pageH}`,
          }),
          confirmLabel: t('artist.deskView.aspectRatioMismatchConfirm'),
          cancelLabel: t('artist.canvaSidebar.cancelBtn'),
          variant: 'warning',
        });
        if (!accepted) return;
      } else if (isAspectRatioMismatched(naturalW, naturalH, pageW, pageH)) {
        toast.warning(t('artist.deskView.aspectRatioMismatchTitle'), '');
      }

      const boxes: NormalizedCropBox[] = currentPagePanels.map((panel, index) => {
        const box = parseBoundingBox(panel.boundingBox, pageW, pageH);
        const mappedBox = pageNormalizedBoxToImage(
          {
            x: box.percentX / 100,
            y: box.percentY / 100,
            w: box.percentW / 100,
            h: box.percentH / 100,
          },
          naturalW,
          naturalH,
          pageW,
          pageH,
        );
        return {
          ...mappedBox,
          corners: box.corners || undefined,
          fileNameBase: `panel-${panel.panelNumber || index + 1}`,
        };
      });
      const croppedResults = await cropNormalizedBoxes(img, boxes, {
        maxBytes: MAX_ARTWORK_IMAGE_BYTES,
      });
      const nowIso = new Date().toISOString();
      const nextArtworks: Record<string, PanelArtworkData> = {};
      const oversizedPanels: number[] = [];
      currentPagePanels.forEach((panel, index) => {
        const result = croppedResults[index];
        if (!result) return;
        const panelNum = panel.panelNumber || index + 1;
        if (result.oversized) oversizedPanels.push(panelNum);
        nextArtworks[panel.id] = {
          id: `art-${panel.id}-${Date.now()}-${index}`,
          panelId: panel.id,
          panelNumber: panelNum,
          imageUrl: result.url,
          fileName: result.file.name,
          uploadedAt: nowIso,
          source: 'auto-split',
          pendingUpload: true,
        };
      });
      const emptyCount = currentPagePanels.length - Object.keys(nextArtworks).length;
      if (emptyCount > 0) {
        toast.warning(
          t('artist.deskView.panelCropFailedTitle', { count: emptyCount }),
          t('artist.deskView.panelCropFailedDesc'),
        );
      }
      if (oversizedPanels.length > 0) {
        toast.warning(
          t('artist.deskView.cropOversizedWarningTitle'),
          t('artist.deskView.cropOversizedWarningDesc', {
            panels: oversizedPanels.map((n) => `#${n}`).join(', '),
            max: Math.round(MAX_ARTWORK_IMAGE_BYTES / 1024 / 1024),
          }),
        );
      }
      revokeArtworkUrls(
        Object.values(currentPageArtworks).filter((artwork) => artwork.pendingUpload),
      );
      setPanelArtworksByPageId((prev) => {
        const retained = Object.fromEntries(
          Object.entries(prev[targetPage.id] || {}).filter(([, artwork]) => !artwork.pendingUpload),
        );
        return {
          ...prev,
          [targetPage.id]: { ...retained, ...nextArtworks },
        };
      });
      markSketchSplit(targetPage.id, sketch.imageUrl);
      toast.success(t(successToastKey), '');
    } catch (err) {
      console.error('Lỗi cắt ảnh theo bố cục hiện tại:', err);
      setSplitErrorImageUrl(sketch.imageUrl);
      toast.error(
        t('artist.deskView.panelsSplitErrorTitle'),
        t('artist.deskView.panelsSplitErrorDesc'),
      );
    } finally {
      setIsDetectingPanels(false);
    }
  };

  // Quy đổi danh sách DetectedPanelBox (0..1 theo ảnh) sang toạ độ trang và cắt ảnh từng khung.
  const applyDetectedPanelsToPage = async (
    targetPage: PageDto,
    detectedBoxes: DetectedPanelBox[],
    imageW: number,
    imageH: number,
    sketchImageUrl: string,
    successToastKey: string,
  ) => {
    const pageW = targetPage.widthPx || 1200;
    const pageH = targetPage.heightPx || 1800;

    const nowIso = new Date().toISOString();
    const detectedPanels: PanelDto[] = detectedBoxes.map((p) => {
      const pageBox = imageNormalizedBoxToPage(
        { x: p.x, y: p.y, w: p.w, h: p.h },
        imageW,
        imageH,
        pageW,
        pageH,
      );
      return {
        id: `detected-panel-${targetPage.id}-${p.panelNumber}-${Date.now()}`,
        pageId: targetPage.id,
        panelNumber: p.panelNumber,
        readingOrder: p.readingOrder,
        boundingBox: JSON.stringify({
          normalized: { x: pageBox.x, y: pageBox.y, w: pageBox.w, h: pageBox.h },
          corners: p.corners,
          borderless: Boolean(p.borderless),
          pageWidthPx: pageW,
          pageHeightPx: pageH,
        }),
        createdAt: nowIso,
      };
    });

    // Tự động cắt các ô tranh tương ứng từ ảnh phác thảo toàn trang (theo toạ độ gốc trên ảnh)
    const newArtworks: Record<string, PanelArtworkData> = {};
    let croppedResults: Array<Awaited<ReturnType<typeof cropNormalizedBoxes>>[number]> = [];
    try {
      const cropBoxes: NormalizedCropBox[] = detectedBoxes.map((p) => ({
        x: p.x,
        y: p.y,
        w: p.w,
        h: p.h,
        corners: p.corners,
        fileNameBase: `panel-${p.panelNumber}`,
      }));
      croppedResults = await cropNormalizedBoxes(sketchImageUrl, cropBoxes, {
        maxBytes: MAX_ARTWORK_IMAGE_BYTES,
      });
    } catch (cropErr) {
      console.warn('Lỗi tải ảnh phác thảo để cắt khung:', cropErr);
      // Khung đã chia vẫn lưu, chỉ thiếu ảnh cắt: nói rõ thay vì im lặng (TASK-98.12, N7)
      toast.error(t('artist.deskView.cropFailedTitle'), t('artist.deskView.cropFailedDesc'));
    }
    const oversizedPanels: number[] = [];
    detectedBoxes.forEach((p, idx) => {
      const panel = detectedPanels[idx];
      const result = croppedResults[idx];
      if (!result) return;
      if (result.oversized) oversizedPanels.push(p.panelNumber);
      newArtworks[panel.id] = {
        id: `art-${panel.id}-${Date.now()}`,
        panelId: panel.id,
        panelNumber: p.panelNumber,
        imageUrl: result.url,
        fileName: result.file.name,
        uploadedAt: nowIso,
        source: 'auto-split',
        pendingUpload: true,
      };
    });
    const emptyCount = detectedPanels.length - Object.keys(newArtworks).length;
    if (emptyCount > 0) {
      toast.warning(
        t('artist.deskView.panelCropFailedTitle', { count: emptyCount }),
        t('artist.deskView.panelCropFailedDesc'),
      );
    }
    if (oversizedPanels.length > 0) {
      toast.warning(
        t('artist.deskView.cropOversizedWarningTitle'),
        t('artist.deskView.cropOversizedWarningDesc', {
          panels: oversizedPanels.map((n) => `#${n}`).join(', '),
          max: Math.round(MAX_ARTWORK_IMAGE_BYTES / 1024 / 1024),
        }),
      );
    }

    // Khi tách từ bản phác thảo mới: khung mới nhận ảnh vừa cắt; tranh upload cũ được bảo toàn vào orphans.
    const carried = mergeResplitArtworks(
      currentPagePanels,
      detectedPanels,
      currentPageArtworks,
      newArtworks,
      orphanedArtworksByPageId[targetPage.id] || [],
      { mode: 'replace-all' },
    );
    revokeArtworkUrls(carried.discarded);
    setPanelsByPageId((prev) => ({ ...prev, [targetPage.id]: detectedPanels }));
    setPageManuallyEdited(targetPage.id, false);
    setPanelArtworksByPageId((prev) => ({ ...prev, [targetPage.id]: carried.mapped }));
    setOrphanedArtworksByPageId((prev) => ({ ...prev, [targetPage.id]: carried.orphans }));
    setSavedLayoutByPageId((prev) => ({ ...prev, [targetPage.id]: false }));
    setActiveTemplateByPageId((prev) => {
      const next = { ...prev };
      delete next[targetPage.id];
      return next;
    });

    setPages((prev) =>
      prev.map((pg) =>
        pg.id === targetPage.id ? { ...pg, elementsCount: detectedPanels.length } : pg,
      ),
    );

    markSketchSplit(targetPage.id, sketchImageUrl);
    toast.success(t(successToastKey), '');
    if (hasPanelCountChanged(currentPagePanels.length, detectedPanels.length)) {
      toast.warning(
        t('artist.deskView.panelCountChangedTitle', {
          old: currentPagePanels.length,
          new: detectedPanels.length,
        }),
        '',
      );
    }
    if (carried.orphans.length > 0) {
      toast.warning(
        t('artist.deskView.unassignedArtworksWarning', { count: carried.orphans.length }),
        t('artist.deskView.artworksInHistoryDesc'),
      );
    }
  };

  // Tự động tách panel 2 tầng (Tầng 1 trình duyệt XY-cut -> Tầng 2 Backend OpenCV khi <= 1 khung)
  const handleAutoDetectPanels = async (replaceConfirmed = false) => {
    if (!selectedPage || !currentSketch) return;
    if (isPageReadOnly && !isResubmitArtworkOnly) {
      toast.error(t('artist.deskView.noOpenSlotOnPage'));
      return;
    }
    const targetPage = selectedPage;

    if (isLayoutLockedForArtwork) {
      await cropPanelsFromSketch(targetPage, currentSketch, 'artist.deskView.panelsSplitSuccess');
      return;
    }

    // Bản deploy tắt XY-cut trình duyệt (cắt sai): tách thẳng bằng OpenCV ở Backend.
    if (!features.browserPanelSplit) {
      await handleRecutPanels(replaceConfirmed);
      return;
    }

    if (hasCurrentPageArtwork && !replaceConfirmed) {
      const accepted = await confirm({
        title: t('artist.deskView.resplitTitle'),
        description: t('artist.deskView.switchTemplateDesc'),
        confirmLabel: t('artist.deskView.resplitConfirm'),
        cancelLabel: t('artist.deskView.keepCurrentLayout'),
        variant: 'warning',
      });
      if (!accepted) return;
    }

    setIsDetectingPanels(true);
    setSplitErrorImageUrl(null);
    setTemplateError(null);

    try {
      const detection = await detectPanelsFromSketchImage(currentSketch.imageUrl, {
        readingDirection: artistReadingDirection,
      });
      const pageW = targetPage.widthPx || 1200;
      const pageH = targetPage.heightPx || 1800;
      let finalPanels = detection.panels;
      let imageW = detection.imageWidth || pageW;
      let imageH = detection.imageHeight || pageH;

      // Fallback sang OpenCV Backend khi Tầng 1 chỉ tách được <= 1 khung (vd: bố cục chữ T/pinwheel)
      if (shouldFallbackToBackendSplit(detection.panels.length, isGuid(targetPage.id))) {
        try {
          const sketchFile = await fetchSketchFile(currentSketch.imageUrl, currentSketch.fileName);
          const beResult = await panelService.splitArtwork(targetPage.id, sketchFile);
          const converted = splitResultToDetectedPanels(beResult);
          if (shouldUseBackendSplitResult(detection.panels.length, converted.panels.length)) {
            finalPanels = converted.panels;
            if (converted.imageWidth > 0 && converted.imageHeight > 0) {
              imageW = converted.imageWidth;
              imageH = converted.imageHeight;
            }
          }
        } catch (fallbackErr) {
          console.warn('Lỗi tách khung dự phòng qua máy chủ:', fallbackErr);
        }
      }

      if (!canApplyDetectedPanels(finalPanels)) {
        setSplitErrorImageUrl(currentSketch.imageUrl);
        toast.error(t('artist.deskView.noPanelsFoundTitle'), '');
        return;
      }

      await applyDetectedPanelsToPage(
        targetPage,
        finalPanels,
        imageW,
        imageH,
        currentSketch.imageUrl,
        'artist.deskView.panelsSplitSuccess',
      );
    } catch (err) {
      console.error('Lỗi nhận diện panel:', err);
      setSplitErrorImageUrl(currentSketch.imageUrl);
      toast.error(
        t('artist.deskView.panelsSplitErrorTitle'),
        t('artist.deskView.panelsSplitErrorDesc'),
      );
    } finally {
      setIsDetectingPanels(false);
    }
  };

  // Nút "Cắt lại": bảo toàn bố cục khi ở Ink/Color hoặc khi đã chỉnh tay ở Pencil; ngược lại gọi OpenCV Backend.
  const handleRecutPanels = async (replaceConfirmed = false) => {
    if (!selectedPage || !currentSketch) return;
    if (isPageReadOnly && !isResubmitArtworkOnly) {
      toast.error(t('artist.deskView.noOpenSlotOnPage'));
      return;
    }
    const targetPage = selectedPage;
    const manuallyEdited = Boolean(
      manuallyEditedPagesRef.current[targetPage.id] ?? manuallyEditedByPageId[targetPage.id],
    );
    const strategy = resolveRecutStrategy({
      isInkOrColorStage: isLayoutLockedForArtwork,
      manuallyEdited,
    });

    if (strategy === 'crop-existing-panels') {
      await cropPanelsFromSketch(
        targetPage,
        currentSketch,
        'artist.deskView.recutFromLayoutSuccess',
      );
      return;
    }

    if (!isGuid(targetPage.id)) {
      toast.warning(
        t('artist.deskView.recutBackendErrorTitle'),
        t('artist.deskView.recutLocalPageUnsupportedDesc'),
      );
      return;
    }

    const hasUploadedArtwork = Object.values(currentPageArtworks).some(
      (artwork) => artwork.source !== 'auto-split',
    );
    if (hasUploadedArtwork && !replaceConfirmed) {
      const accepted = await confirm({
        title: t('artist.deskView.resplitTitle'),
        description: t('artist.deskView.switchTemplateDesc'),
        confirmLabel: t('artist.deskView.resplitConfirm'),
        cancelLabel: t('artist.deskView.keepCurrentLayout'),
        variant: 'warning',
      });
      if (!accepted) return;
    }

    setIsDetectingPanels(true);
    setSplitErrorImageUrl(null);
    setTemplateError(null);
    try {
      const sketchFile = await fetchSketchFile(currentSketch.imageUrl, currentSketch.fileName);
      const beResult = await panelService.splitArtwork(targetPage.id, sketchFile);
      const converted = splitResultToDetectedPanels(beResult);
      if (!canApplyDetectedPanels(converted.panels)) {
        setSplitErrorImageUrl(currentSketch.imageUrl);
        toast.warning(
          t('artist.deskView.recutBackendErrorTitle'),
          t('artist.deskView.recutBackendEmptyError'),
        );
        return;
      }

      const pageW = targetPage.widthPx || 1200;
      const pageH = targetPage.heightPx || 1800;
      await applyDetectedPanelsToPage(
        targetPage,
        converted.panels,
        converted.imageWidth || pageW,
        converted.imageHeight || pageH,
        currentSketch.imageUrl,
        'artist.deskView.recutBackendSuccess',
      );
    } catch (err: any) {
      console.error('Lỗi cắt lại khung qua máy chủ:', err);
      setSplitErrorImageUrl(currentSketch.imageUrl);
      toast.error(
        t('artist.deskView.recutBackendErrorTitle'),
        err?.message || t('artist.deskView.panelsSplitErrorDesc'),
      );
    } finally {
      setIsDetectingPanels(false);
    }
  };

  // Nạp xong ảnh cả trang thì tách ngay. Chạy sau khi state đã cập nhật để không dùng lại tranh chờ vừa bỏ.
  useEffect(() => {
    if (!pendingAutoSplit) return;
    setPendingAutoSplit(null);
    if (
      selectedPage?.id !== pendingAutoSplit.pageId ||
      currentSketch?.imageUrl !== pendingAutoSplit.imageUrl
    ) {
      return;
    }
    // OpenCV ở Backend tách đúng hơn XY-cut của trình duyệt; trang chưa lưu thì chưa gọi được Backend.
    const split = isGuid(pendingAutoSplit.pageId) ? handleRecutPanels : handleAutoDetectPanels;
    void split(pendingAutoSplit.replaceConfirmed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingAutoSplit]);

  const balloons = useLetteringBalloons(
    selectedPage,
    currentPagePanels,
    zoomScale,
    toast,
    true,
    originalLang,
    originalLang,
    {
      keyboardNudge: false,
      onPageApproved: notifyPageApproved,
      onPageAwaitingReview: refreshAwaitingReviewPage,
    },
  );
  const currentVisualImpactCell = useMemo(() => {
    if (gridTasks.length === 0 || isLettererRole) return null;
    const me = getStoredCurrentUserId();
    const pageCells = gridTasks.filter(
      (cell) => !cell.pageId || !selectedPage || cell.pageId === selectedPage.id,
    );
    const stagePageCells = currentStage?.id
      ? pageCells.filter((cell) => cell.pipelineStageId === currentStage.id)
      : pageCells;
    return (
      stagePageCells.find(
        (cell) =>
          cell.isInputOutdated && (me ? cell.assigneeUserId === me : Boolean(cell.assigneeUserId)),
      ) ?? null
    );
  }, [gridTasks, isLettererRole, selectedPage, currentStage?.id]);

  // UIQ-11e: bỏ nút "Bắt đầu làm" — mở trang đến lượt mình thì tự chuyển nhiệm vụ sang InProgress
  // (BE vẫn yêu cầu InProgress trước khi nộp). Mỗi ô chỉ tự thử một lần để không lặp khi lỗi.
  const autoStartedCellRef = useRef<string | null>(null);
  useEffect(() => {
    if (!startableCurrentCell || isLetterStage || requestedTab === 'lettering') return;
    if (autoStartedCellRef.current === startableCurrentCell.id) return;
    autoStartedCellRef.current = startableCurrentCell.id;
    void handleStartCurrentCell();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startableCurrentCell?.id, isLetterStage, requestedTab]);

  // Bật/tắt toàn màn hình
  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen?.();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.();
      setIsFullscreen(false);
    }
  };
  // Trang còn thay đổi chưa lưu thì nút chính trên header là Lưu, lưu xong mới tới Nộp.
  const canSaveCurrentPage =
    currentPagePanels.length > 0 &&
    canUploadCurrentPageArtwork &&
    !isLetterStage &&
    (!isCurrentPageLayoutSaved || hasPendingCurrentPageArtwork);
  // Nộp theo lô gồm nhiều trang, nên trang đang xem bị khoá vẫn giữ nút Nộp khi còn trang khác nộp được.
  const hasSubmittableCell = useMemo(() => {
    const me = getStoredCurrentUserId();
    return gridTasks.some(
      (cell) =>
        cell.pipelineStageId === artistStages[currentStageIndex]?.id &&
        (!me || !cell.assigneeUserId || cell.assigneeUserId === me) &&
        (cell.status === 'Assigned' ||
          cell.status === 'InProgress' ||
          cell.status === 'ReworkRequired'),
    );
  }, [gridTasks, artistStages, currentStageIndex]);
  const hideSubmit =
    gridTasks.length > 0 && isPageReadOnly && !hasSubmittableCell && !submitDisabledReason;
  const showSaveState = Boolean(selectedPage) && canUploadCurrentPageArtwork && !isLetterStage;
  const isCurrentPageUnsaved =
    canSaveCurrentPage || Boolean(selectedPage && dirtyArtworkPageIds.has(selectedPage.id));
  // Trang chưa có khung thì việc chính là tải ảnh / tách khung ngay trên trang.
  const demoteSubmit = showSaveState && currentPagePanels.length === 0;
  const headerSaveConfig = useMemo<
    Pick<FocusHeaderConfig, 'primaryAction' | 'hideSubmit' | 'demoteSubmit' | 'saveState'>
  >(
    () => ({
      primaryAction: canSaveCurrentPage
        ? {
            label: t(
              isLayoutLockedForArtwork
                ? 'artist.layoutToolbar.saveImages'
                : 'artist.layoutToolbar.saveLayout',
            ),
            onClick: () => void handleSaveLayout(),
            isLoading: isApplyingTemplate,
            testId: 'canvas-btn-save-layout',
          }
        : undefined,
      hideSubmit,
      demoteSubmit,
      saveState: showSaveState ? (isCurrentPageUnsaved ? 'unsaved' : 'saved') : undefined,
    }),
    [
      t,
      canSaveCurrentPage,
      handleSaveLayout,
      isLayoutLockedForArtwork,
      isApplyingTemplate,
      hideSubmit,
      demoteSubmit,
      isCurrentPageUnsaved,
      showSaveState,
    ],
  );

  // Đồng bộ thông tin Header lên FocusWorkspaceLayout (đường dẫn Series/Chương + công đoạn + nút Nộp / Rút bài)
  useEffect(() => {
    if (!focusHeader?.isInsideFocusLayout) return;
    if (chapterBlockKey) {
      focusHeader.setHeaderConfig(null);
      return;
    }
    focusHeader.setHeaderConfig({
      seriesTitle,
      seriesPath,
      chapters,
      currentChapterId,
      chapterMeta,
      isChapterMetaOverdue,
      chapterPath,
      onSelectChapter: handleSelectChapter,
      stages: headerStages,
      currentStageIndex,
      isStageFlowCompleted,
      isSubmittingStage,
      onSubmitStage: handleSubmitStage,
      isSubmitDisabled: Boolean(submitDisabledReason),
      submitDisabledReason: submitDisabledReason ?? undefined,
      ...headerSaveConfig,
      submitButtonLabel: t(
        (isCurrentStageCellApproved || pageReviewStatus === 'UnderReview') && hasSubmittableCell
          ? 'navigation.focus.submitOtherPages'
          : 'artist.deskView.submitButtonLabel',
      ),
      showWithdrawButton: true,
      withdrawInMenu: true,
      onWithdrawStage: withdrawableCell ? handleWithdrawStage : undefined,
      isWithdrawDisabled: !withdrawableCell,
      withdrawDisabledReason: t('artist.deskView.withdrawDisabledTooltip'),
      isWithdrawingStage,
      withdrawButtonLabel: t('artist.deskView.withdrawButtonLabel'),
      onResubmitStage: withdrawableCell ? handleResubmitStage : undefined,
      isResubmittingStage,
      resubmitLockedReason,
      readerUrl:
        workspaceId && seriesId && currentChapterId
          ? `/workspaces/${workspaceId}/series/${seriesId}/chapters/${currentChapterId}/reader`
          : undefined,
    });
  }, [
    t,
    focusHeader,
    seriesTitle,
    seriesPath,
    chapters,
    currentChapterId,
    chapterBlockKey,
    chapterMeta,
    isChapterMetaOverdue,
    chapterPath,
    handleSelectChapter,
    headerStages,
    currentStageIndex,
    isStageFlowCompleted,
    isSubmittingStage,
    submitDisabledReason,
    headerSaveConfig,
    handleSubmitStage,
    isCurrentStageCellApproved,
    pageReviewStatus,
    hasSubmittableCell,
    withdrawableCell,
    handleWithdrawStage,
    isWithdrawingStage,
    handleResubmitStage,
    isResubmittingStage,
    resubmitLockedReason,
    workspaceId,
    seriesId,
  ]);

  if (chapterBlockKey) {
    return (
      <EmptyState
        className='w-full h-full justify-center self-center text-center'
        illustration={<Lock className='size-8 text-studio-ink-muted' aria-hidden='true' />}
        action={
          <Link
            className='focus-ring inline-flex min-h-10 items-center border border-studio-ink px-4 text-sm font-semibold hover:bg-studio-hover'
            to={chapterPath}
          >
            {t('navigation.focus.backToDeskChapter')}
          </Link>
        }
        title={t(`artist.${chapterBlockKey}`)}
        data-testid='artist-desk-chapter-blocked'
      />
    );
  }
  if (
    workspaceId &&
    seriesId &&
    currentChapterId &&
    (isLetterStage || requestedTab === 'lettering')
  ) {
    return (
      <Navigate
        replace
        to={buildLettererDeskUrl(workspaceId, seriesId, {
          chapterId: currentChapterId,
          page: selectedPage?.pageNumber,
          pageId: isGuid(searchParams.get('page') ?? '') ? searchParams.get('page') : undefined,
        })}
      />
    );
  }

  // Lý do trả lại đã nằm nguyên văn trong thẻ yêu cầu sửa ở cột phải thì không nhắc lại ở dải trên.
  const splitFailed = Boolean(currentSketch) && splitErrorImageUrl === currentSketch?.imageUrl;

  const showSubmitReason =
    focusHeader?.isInsideFocusLayout && !canSaveCurrentPage && !hideSubmit && submitDisabledReason;
  const submitReason = showSubmitReason ? (
    <span id='artist-submit-disabled-reason' data-testid='focus-submit-disabled-reason'>
      {submitDisabledReason}
    </span>
  ) : null;
  const isReworkShownInColumn =
    isPageTabOpen &&
    currentPageOpenRequests.some(
      (request) => request.description.trim() === activeReworkDisplay?.text?.trim(),
    );

  return (
    <div
      ref={containerRef}
      className='flex-1 basis-0 min-h-0 w-full h-full flex flex-col bg-studio-hover text-studio-ink overflow-hidden select-none relative animate-in fade-in duration-300'
      data-testid='artist-desk'
    >
      {/* Fallback Header khi màn hình ArtistDeskView được render độc lập bên ngoài FocusWorkspaceLayout */}
      {!focusHeader?.isInsideFocusLayout && (
        <FocusStudioHeaderBar
          workspaceId={workspaceId}
          seriesId={seriesId}
          chapterId={currentChapterId}
          pathname={location.pathname}
          userRole={workspaceRole || 'ARTIST'}
          activeSeriesTitle={seriesTitle}
          headerConfig={{
            seriesTitle,
            seriesPath,
            chapters,
            currentChapterId,
            chapterMeta,
            chapterPath,
            onSelectChapter: handleSelectChapter,
            stages: headerStages,
            currentStageIndex,
            viewStageIndex,
            onSelectStage: (idx: number) => {
              if (idx === currentStageIndex) {
                setViewStageIndex(null);
              } else {
                setViewStageIndex(idx);
              }
            },
            isStageFlowCompleted,
            isSubmittingStage,
            onSubmitStage: handleSubmitStage,
            ...headerSaveConfig,
            submitButtonLabel: t(
              (isCurrentStageCellApproved || pageReviewStatus === 'UnderReview') &&
                hasSubmittableCell
                ? 'navigation.focus.submitOtherPages'
                : 'artist.deskView.submitButtonLabel',
            ),
            showWithdrawButton: true,
            withdrawInMenu: true,
            onWithdrawStage: withdrawableCell ? handleWithdrawStage : undefined,
            isWithdrawDisabled: !withdrawableCell,
            withdrawDisabledReason: t('artist.deskView.withdrawDisabledTooltip'),
            isWithdrawingStage,
            withdrawButtonLabel: t('artist.deskView.withdrawButtonLabel'),
            onResubmitStage: withdrawableCell ? handleResubmitStage : undefined,
            isResubmittingStage,
            resubmitLockedReason,
            readerUrl:
              workspaceId && seriesId && currentChapterId
                ? `/workspaces/${workspaceId}/series/${seriesId}/chapters/${currentChapterId}/reader`
                : undefined,
          }}
          showFocusControls={false}
        />
      )}

      {writeForbidden && <ReadOnlyBanner />}

      {isViewingPreviousStage && (
        <Alert
          tone='warning'
          announce
          data-testid='artist-viewing-previous-stage-banner'
          className='shrink-0 rounded-none border-x-0 border-t-0'
          action={
            <Button
              size='sm'
              variant='secondary'
              onClick={() => setViewStageIndex(null)}
              className='h-7 text-xs'
            >
              {t('artist.deskView.backToCurrentStage', {
                current: workStageLabel(artistStages[currentStageIndex]?.label ?? ''),
              })}
            </Button>
          }
        >
          <span className='font-semibold'>
            {t('artist.deskView.viewingPreviousStageNotice', {
              stage: workStageLabel(currentStage?.label ?? ''),
            })}
          </span>{' '}
          {submitReason}
        </Alert>
      )}

      {(isPageReadOnly || showSubmitReason) && !isViewingPreviousStage && (
        <div
          role='status'
          data-testid={isPageReadOnly ? 'artist-page-readonly-banner' : undefined}
          className='flex shrink-0 items-center gap-2 border-b border-studio-line-soft bg-studio-paper-pure px-4 py-2 text-xs text-studio-ink-muted'
        >
          <span
            aria-hidden='true'
            className={
              startableCurrentCell
                ? 'size-2 shrink-0 bg-studio-accent'
                : isCurrentStageCellApproved
                  ? 'size-2 shrink-0 bg-studio-ink'
                  : 'size-2 shrink-0 bg-studio-ink-subtle'
            }
          />
          {isPageReadOnly &&
            (!showSubmitReason ||
              startableCurrentCell ||
              pageReviewStatus ||
              isCurrentStageCellApproved) && (
              <span className='font-semibold'>
                {startableCurrentCell
                  ? t('artist.deskView.readyToStartBanner', {
                      stage: workStageLabel(currentStage?.label ?? ''),
                    })
                  : waitingPreviousStageLabel
                    ? t('artist.deskView.waitingStageBanner', {
                        stage: workStageLabel(waitingPreviousStageLabel),
                      })
                    : pageReviewStatus === 'Submitted'
                      ? t('artist.deskView.submittedPage')
                      : pageReviewStatus === 'UnderReview'
                        ? t('artist.deskView.reviewPage')
                        : isCurrentStageCellApproved
                          ? t('artist.deskView.approvedPage')
                          : t('artist.deskView.readOnlyBanner')}
              </span>
            )}{' '}
          {submitReason}
          {startableCurrentCell ? (
            <Button
              size='sm'
              variant='secondary'
              onClick={() => void handleStartCurrentCell()}
              disabled={isStartingCell}
              data-testid='artist-start-cell-button'
              className='h-7 text-xs'
            >
              {isStartingCell
                ? t('artist.deskView.startingCell')
                : t('artist.deskView.startCellBtn')}
            </Button>
          ) : null}
        </div>
      )}
      {gridLoadFailed && (
        <Alert
          tone='danger'
          data-testid='artist-grid-load-error'
          className='shrink-0 rounded-none border-x-0 border-t-0'
          title={t('artist.deskView.gridLoadError')}
          action={
            <Button size='sm' variant='secondary' onClick={() => setGridReloadKey((k) => k + 1)}>
              {t('common.retry')}
            </Button>
          }
        />
      )}
      {activeReworkDisplay && !isReworkShownInColumn && (
        <Alert
          tone='danger'
          announce
          data-testid='artist-rework-banner'
          className='shrink-0 rounded-none border-x-0 border-t-0 whitespace-pre-line break-words'
        >
          <div className='flex flex-wrap items-center gap-2'>
            <span>
              {activeReworkDisplay.kind === 'reopen' ? (
                <>
                  <RotateCcw className='w-3.5 h-3.5 inline shrink-0 mr-1' aria-hidden='true' />
                  <span className='font-semibold'>
                    {t('taskGridV3.reopenReasonPrefix', 'Producer mở lại:')}
                  </span>{' '}
                  <span>{activeReworkDisplay.text}</span>
                </>
              ) : (
                <>
                  <MessageSquare className='w-3.5 h-3.5 inline shrink-0 mr-1' aria-hidden='true' />
                  <span className='font-semibold'>
                    {t('taskGridV3.lastDecisionLabel', 'Nhận xét lần duyệt gần nhất')}:
                  </span>{' '}
                  <span>{activeReworkDisplay.text}</span>
                </>
              )}
            </span>
            {flaggedPanelNumbers.length > 0 && (
              <Badge
                tone='danger'
                size='sm'
                appearance='solid'
                data-testid='artist-flagged-panels-summary'
              >
                {t('artist.artworkVersions.flaggedPanelsSummary', {
                  panels: flaggedPanelNumbers.join(', '),
                })}
              </Badge>
            )}
          </div>
        </Alert>
      )}

      {!activeReworkDisplay &&
        flaggedPanelNumbers.length > 0 &&
        (activeFlaggedCell?.status === 'ReworkRequired' || activeFlaggedCell?.isInputOutdated) && (
          <Alert
            tone='danger'
            announce
            data-testid='artist-flagged-panels-banner'
            icon={<AlertTriangle className='size-4' aria-hidden='true' />}
            className='shrink-0 rounded-none border-x-0 border-t-0'
          >
            <div className='flex flex-wrap items-center gap-2'>
              <Badge
                tone='danger'
                size='sm'
                appearance='solid'
                data-testid='artist-flagged-panels-summary'
              >
                {t('artist.artworkVersions.flaggedPanelsSummary', {
                  panels: flaggedPanelNumbers.join(', '),
                })}
              </Badge>
              {activeFlaggedCell.outdatedReason && <span>{activeFlaggedCell.outdatedReason}</span>}
            </div>
          </Alert>
        )}

      <div className='flex-1 min-h-0 w-full flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden relative max-lg:[&_button]:min-h-10'>
        <ArtistPageList
          pages={pageListItems}
          selectedPageId={selectedPageId || ''}
          onSelectPage={(id) => {
            setSelectedPageId(id);
            handleSelectPanelById(null);
          }}
        />

        <div className='shrink-0 h-[72dvh] min-h-[460px] lg:flex-1 lg:min-h-0 min-w-0 lg:h-full flex flex-col overflow-hidden relative'>
          <div className='flex-1 min-h-0 min-w-0 flex'>
            <ArtistCanvasViewport
              pageKey={selectedPageId || 'default'}
              pageWidth={selectedPage?.widthPx}
              pageHeight={selectedPage?.heightPx}
              zoomScale={zoomScale}
              sketch={currentSketch}
              referenceLabel={
                referenceArtwork
                  ? referenceStageLabel
                    ? t('artist.canvasViewport.referenceFromStage', { stage: referenceStageLabel })
                    : t('artist.canvasViewport.referenceFromPrevious')
                  : undefined
              }
              hasPanels={currentPagePanels.length > 0}
              hasPanelArtworks={Object.keys(currentPageArtworks).length > 0}
              isLayoutSaved={isCurrentPageLayoutSaved}
              hasPendingArtwork={hasPendingCurrentPageArtwork}
              isDetectingPanels={isDetectingPanels}
              isSavingLayout={isApplyingTemplate}
              readOnly={isPageReadOnly && !isResubmitArtworkOnly}
              isInkOrColorStage={isLayoutLockedForArtwork}
              hideArtTools={isLetterStage}
              uploadMode={artworkUploadMode}
              onUploadModeChange={handleArtworkUploadModeChange}
              onCanvasClick={() => handleSelectPanelById(null)}
              onUploadSketch={handleUploadFullPageSketch}
              onSplitPanels={() => void handleAutoDetectPanels()}
              onRecutPanels={() => void handleRecutPanels()}
              showSplitResult={showSplitResult}
              onOpenTemplates={() => {
                setActiveSidebarTab('templates');
                setIsSidebarDrawerOpen(true);
              }}
              panelCount={currentPagePanels.length}
              splitFailed={splitFailed}
              controls={
                <ArtistCanvasControls
                  activePageNumber={selectedPage?.pageNumber ?? 1}
                  totalPages={pages.length}
                  zoomScale={zoomScale}
                  onZoomChange={setZoomScale}
                  isFullscreen={isFullscreen}
                  onToggleFullscreen={handleToggleFullscreen}
                  dialogueVisible={showDialogue}
                  onToggleDialogue={
                    selectedPage && balloons.pageElements.length > 0 ? toggleDialogue : undefined
                  }
                />
              }
              onOpenAiPageDrawer={
                canShowAiPageButton
                  ? () => {
                      setAiPatchTarget(null);
                      setIsAiPageDrawerOpen(true);
                    }
                  : undefined
              }
            >
              {panelOverlayDisplay.visible && (
                <PanelFrameOverlay
                  panels={currentPagePanels}
                  pageWidth={selectedPage?.widthPx || 1200}
                  pageHeight={selectedPage?.heightPx || 1800}
                  templateCode={currentTemplate?.code}
                  artworks={currentPageArtworks}
                  isLayoutSaved={isCurrentPageLayoutSaved}
                  mode={artworkUploadMode}
                  showArtworksInPageMode={panelOverlayDisplay.showArtworksInPageMode}
                  uploadingPanelId={uploadingPanelId}
                  canUploadArtwork={
                    !isLetterStage && canUploadCurrentPageArtwork && artworkUploadMode === 'panel'
                  }
                  canSelectPanel={panelOverlayDisplay.canSelectPanel}
                  selectedPanelId={selectedPanelId}
                  flaggedPanelIds={flaggedPanelIdSet}
                  onSelectPanel={handleCanvasSelectPanel}
                  onUploadArtwork={handleUploadPanelArtwork}
                  onRemoveArtwork={handleRemovePanelArtwork}
                  onPreviewArtwork={setPreviewArtwork}
                />
              )}
              {selectedPage && (
                <ChangeRequestRegionOverlay
                  marks={currentPageChangeMarks}
                  panels={currentPagePanels}
                  pageWidth={selectedPage.widthPx || 1200}
                  pageHeight={selectedPage.heightPx || 1800}
                  focusedId={focusedChangeRequestId}
                />
              )}
              {selectedPage && balloons.pageElements.length > 0 && (
                <div
                  inert
                  data-testid='artist-dialogue-layer'
                  data-visible={showDialogue ? 'true' : 'false'}
                  className={`absolute inset-0 pointer-events-none transition-opacity duration-150 motion-reduce:transition-none ${
                    showDialogue ? 'opacity-100' : 'opacity-20'
                  }`}
                >
                  <LetteringBalloonOverlay
                    elements={balloons.pageElements}
                    pageWidth={selectedPage.widthPx || 1200}
                    pageHeight={selectedPage.heightPx || 1800}
                    activeLang={originalLang}
                    selectedId={null}
                    activeGestureId={null}
                    readOnly
                    onSelect={balloons.setSelectedElementId}
                    onScale={balloons.scaleElement}
                    onCopy={balloons.copyElement}
                    onDelete={balloons.deleteElement}
                    onDragStart={balloons.onDragStart}
                    onDragMove={balloons.onDragMove}
                    onDragEnd={balloons.onDragEnd}
                    onResizeStart={balloons.onResizeStart}
                    onResizeMove={balloons.onResizeMove}
                    onResizeEnd={balloons.onResizeEnd}
                  />
                </div>
              )}
            </ArtistCanvasViewport>
          </div>
        </div>

        <ArtistCanvaSidebar
          isLoadingSeries={isLoadingSeries}
          seriesLoadError={seriesLoadError}
          activePageNumber={selectedPage?.pageNumber}
          pageSlot={
            selectedPage && (
              <SplitPanelStrip
                lead={
                  <ArtistPageRequests
                    requests={currentPageOpenRequests}
                    onLocate={handleNavigateToChangeRequestTarget}
                    onOpenAll={() => {
                      setActiveSidebarTab('changes');
                      setIsSidebarDrawerOpen(true);
                    }}
                    markNumberById={markNumberById}
                    onResolve={handleResolveChangeRequest}
                    isResolving={isResolvingChangeRequest}
                  />
                }
                footer={
                  isLettererRole ? undefined : (
                    <>
                      {versionStripSlot !== 'none' && currentChapterId && selectedPage && (
                        <div className='border-b border-studio-line-soft px-4 py-3'>
                          <ArtworkVersionStrip
                            chapterId={currentChapterId}
                            versions={currentPageStageArtworks}
                            selectedPanelId={selectedPanelId}
                            panels={currentPagePanels}
                            pageIsCurrent={isPageArtworkCurrent}
                            canRestore={canUploadCurrentPageArtwork}
                            isApprovedCell={isCurrentStageCellApproved}
                            workspaceId={workspaceId}
                            taskId={currentStageTaskId}
                            replacedFindings={versionFindings}
                            onRestored={async () => {
                              await loadPageArtworks(
                                currentChapterId,
                                [selectedPage],
                                currentStageId,
                                {
                                  [selectedPage.id]: currentPagePanels,
                                },
                              );
                            }}
                            onPreviewArtwork={setPreviewArtwork}
                            onToast={(kind, title, desc) =>
                              kind === 'success'
                                ? toast.success(title, desc)
                                : toast.error(title, desc)
                            }
                          />
                        </div>
                      )}
                      <ArtistPageBrief
                        pageId={selectedPage.id}
                        pageNumber={selectedPage.pageNumber}
                        scriptLines={resolvedScriptLines ?? []}
                        panels={allChapterPanels}
                        bibleEntities={bibleEntities ?? []}
                        isScriptLocked={Boolean(activeChapter?.isScriptFrozen)}
                        isLoading={isLoadingScript}
                        selectedPanelId={selectedPanelId}
                        onSelectPanel={handleSelectPanelById}
                        onOpenBible={() => {
                          setActiveSidebarTab('bible');
                          setIsSidebarDrawerOpen(true);
                        }}
                      />
                    </>
                  )
                }
                panels={currentPagePanels}
                artworks={currentPageArtworks}
                pageArtwork={
                  isPageArtworkCurrent && currentSketch
                    ? {
                        id: currentSketch.id,
                        imageUrl: currentSketch.imageUrl,
                        fileName: currentSketch.fileName,
                        widthPx: selectedPage.widthPx || 1200,
                        heightPx: selectedPage.heightPx || 1800,
                      }
                    : null
                }
                isReference={Boolean(referenceArtwork)}
                canEdit={canUploadCurrentPageArtwork}
                expectedCount={expectedPanelCounts[selectedPage.pageNumber]}
                selectedPanelId={selectedPanelId}
                flaggedPanelIds={flaggedPanelIdSet}
                onSelectPanel={handleSelectPanelById}
                onPreviewArtwork={setPreviewArtwork}
                onDownloadPanelCrop={(panelId) => void handleDownloadPanelCrop(panelId)}
                onRemoveArtwork={handleRemovePanelArtwork}
              >
                {!isLetterStage &&
                  activeSidebarTab !== 'lettering' &&
                  visionFindings.length > 0 && (
                    <ArtistVisualConsistencyPanel
                      deviations={visionFindings}
                      replacedFindingIds={replacedFindingIds}
                      panels={currentPagePanels}
                      onPreviewArtwork={setPreviewArtwork}
                    />
                  )}
              </SplitPanelStrip>
            )
          }
          selectedPageId={selectedPageId || ''}
          suggestedPanelCount={
            selectedPage ? expectedPanelCounts[selectedPage.pageNumber] : undefined
          }
          hideScriptTab={isLettererRole}
          // Đã mở một chương thật thì không bao giờ rơi về dữ liệu mẫu của ngăn công cụ.
          scriptLines={resolvedScriptLines ?? (currentChapterId ? [] : undefined)}
          chapterPanels={allChapterPanels}
          chapterTitle={activeChapterTitle}
          isLoadingScript={isLoadingScript}
          selectedPanelId={selectedPanelId}
          selectedPanelNumber={selectedPanelNumber}
          onSelectPanelId={handleSelectPanelById}
          bibleEntities={bibleEntities ?? (currentChapterId ? [] : undefined)}
          isLoadingBible={isLoadingBible}
          templates={frameTemplates}
          activeTemplateId={currentTemplateId}
          onSelectTemplate={handleSelectTemplate}
          onClearTemplate={handleClearTemplate}
          hasPagePanels={currentPagePanels.length > 0}
          isLoadingTemplates={isLoadingTemplates}
          isApplyingTemplate={isApplyingTemplate}
          templateError={templateError}
          layoutLocked={isInkOrColorStage || isLetterStage}
          activeTab={activeSidebarTab}
          onTabChange={setActiveSidebarTab}
          showLetteringTab={false}
          isDrawerOpen={isSidebarDrawerOpen}
          onToggleDrawer={(open) => setIsSidebarDrawerOpen(open)}
          changeRequests={myChangeRequests}
          isLoadingChangeRequests={isLoadingChangeRequests}
          onResolveChangeRequest={handleResolveChangeRequest}
          isResolvingChangeRequest={isResolvingChangeRequest}
          onNavigateToChangeRequestTarget={handleNavigateToChangeRequestTarget}
          aiPatchChangeRequestIds={aiPatchableChangeRequestIds}
          onStartAiPatchChangeRequest={handleStartAiPatchChangeRequest}
          markNumberById={markNumberById}
          pageHistory={pageHistory}
          isLoadingPageHistory={isLoadingPageHistory}
          onLoadMoreHistory={loadMorePageHistory}
          isLoadingMoreHistory={isLoadingMorePageHistory}
          onRestoreVersion={handleRestoreVersion}
          isRestoringVersion={isRestoringVersion}
          onRefreshHistory={() => {
            if (selectedPageId) {
              loadPageHistory(selectedPageId);
            }
          }}
          theme='paper'
        />
      </div>

      <Drawer
        isOpen={isBatchSubmitDrawerOpen}
        onClose={() => setIsBatchSubmitDrawerOpen(false)}
        placement='right'
        size='md'
        closeLabel={t('common.actions.close', 'Đóng')}
        title={t('artist.deskView.batchSubmitModalTitle', 'Nộp các trang hoàn tất')}
        data-testid='batch-submit-drawer'
        footer={
          <div className='flex items-center justify-end gap-2'>
            <Button variant='secondary' size='sm' onClick={() => setIsBatchSubmitDrawerOpen(false)}>
              {t('common.actions.cancel', 'Hủy')}
            </Button>
            <Button
              variant='primary'
              size='sm'
              disabled={selectedBatchTaskIds.length === 0 || isSubmittingStage}
              loading={isSubmittingStage}
              onClick={() => void handleExecuteBatchSubmit()}
              data-testid='batch-submit-confirm-btn'
            >
              {t('artist.deskView.batchSubmitActionBtn', { count: selectedBatchTaskIds.length })}
            </Button>
          </div>
        }
      >
        <div className='space-y-3 p-4'>
          <p className='text-xs text-studio-ink-muted'>
            {t('artist.deskView.batchSubmitModalDesc', {
              stage: workStageLabel(currentStage?.label ?? ''),
            })}
          </p>
          <div className='divide-y divide-studio-line-soft border-y border-studio-line-soft'>
            {batchCandidateTasks.map((task) => {
              const matchedPage = pages.find((p) => p.id === task.pageId);
              const pageNum = matchedPage?.pageNumber ?? 1;
              const isChecked = selectedBatchTaskIds.includes(task.id);
              return (
                <label
                  key={task.id}
                  className='flex items-center justify-between gap-3 px-3 py-2.5 text-xs hover:bg-studio-hover cursor-pointer select-none'
                >
                  <div className='flex items-center gap-2.5 min-w-0'>
                    <input
                      type='checkbox'
                      checked={isChecked}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedBatchTaskIds((prev) => [...prev, task.id]);
                        } else {
                          setSelectedBatchTaskIds((prev) => prev.filter((id) => id !== task.id));
                        }
                      }}
                      className='rounded-none border-studio-line text-studio-ink focus:ring-studio-accent-hover'
                    />
                    <span className='font-medium text-studio-ink'>
                      {t('artist.deskView.pageItemLabel', { page: pageNum })}
                    </span>
                  </div>
                  <span className='flex items-center gap-2'>
                    <span
                      aria-hidden='true'
                      className={
                        task.status === 'ReworkRequired'
                          ? 'size-2 bg-studio-danger'
                          : 'size-2 bg-studio-accent'
                      }
                    />
                    {t(`common.${getStatusTone('assignment', task.status).labelKey}`)}
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      </Drawer>

      {previewArtwork && (
        <ArtworkPreviewDialog
          preview={previewArtwork}
          pageWidth={selectedPage?.widthPx || 1200}
          pageHeight={selectedPage?.heightPx || 1800}
          onCropFailed={() => {
            setPreviewArtwork(null);
            toast.error(t('artist.crop.loadSourceError'), '');
          }}
          chapterId={currentChapterId}
          pageNumber={selectedPage?.pageNumber}
          stageLabel={workStageLabel(currentStage?.label ?? '')}
          versions={currentPageStageArtworks}
          panels={currentPagePanels}
          onClose={() => setPreviewArtwork(null)}
        />
      )}

      <input
        ref={manualAiUploadInputRef}
        type='file'
        accept='image/png,image/jpeg,image/webp'
        className='hidden'
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void handleUploadFullPageSketch(file, true);
          event.target.value = '';
        }}
      />

      {seriesId && currentChapterId && selectedPage && currentStageId && (
        <ArtistAiPageDrawer
          isOpen={isAiPageDrawerOpen && canShowAiPageButton}
          onClose={() => {
            setIsAiPageDrawerOpen(false);
            setAiPatchTarget(null);
          }}
          seriesId={seriesId}
          chapterId={currentChapterId}
          pageId={selectedPage.id}
          pageNumber={selectedPage.pageNumber}
          pageWidthPx={selectedPage.widthPx}
          pageHeightPx={selectedPage.heightPx}
          stageId={currentStageId}
          stageLabel={workStageLabel(currentStage?.label ?? '') || currentStage?.label || ''}
          panels={currentPagePanels}
          hasUnsavedManualArtwork={hasUnsavedCurrentPageManualArtwork}
          patchTarget={aiPatchTarget}
          onSwitchToPageMode={() => setAiPatchTarget(null)}
          onReloadChangeRequests={() => {
            if (currentChapterId) void loadChangeRequests(currentChapterId);
          }}
          onSelectPanel={(panelId) => handleCanvasSelectPanel(panelId)}
          onUploadManualPage={() => {
            setIsAiPageDrawerOpen(false);
            setAiPatchTarget(null);
            manualAiUploadInputRef.current?.click();
          }}
          onOpenLayoutEditor={
            !isLayoutLockedForArtwork
              ? () => {
                  setIsAiPageDrawerOpen(false);
                  setAiPatchTarget(null);
                  setActiveSidebarTab('templates');
                  setIsSidebarDrawerOpen(true);
                }
              : undefined
          }
          onPreviewImage={setPreviewArtwork}
          onDraftUsed={(usedPageId) => handleAiDraftUsed(usedPageId)}
        />
      )}
    </div>
  );
};

export default ArtistDeskView;
