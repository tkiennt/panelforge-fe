import React, { useState, useMemo, useEffect, useCallback, useId, useRef } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  Search,
  Plus,
  Layers,
  Eye,
  Edit3,
  History,
  GitCommit,
  Clock,
  CheckCircle2,
  Check,
  AlertCircle,
  AlertTriangle,
  Lock,
  Upload,
  Loader2,
  LayoutGrid,
  List,
  RotateCcw,
  Palette,
  ShieldCheck,
  MessageSquare,
  Users,
  User,
  MapPin,
  Wrench,
  ChevronRight,
  Download,
  ZoomIn,
  FileText,
  PenTool,
  Maximize2,
  Box,
  PanelRightOpen,
  Lightbulb,
  MoreHorizontal,
  Languages,
} from 'lucide-react';
import { BibleEntity, MangaProject, normalizeWorkspaceRole } from '@/types';
import {
  bibleService,
  BibleEntryRevisionDto,
  BibleEntryDto,
  BibleDesignQueueItemDto,
  BibleReviewStatus,
} from '@/services/bible.service';
import { seriesService } from '@/services/series.service';
import { AddEntityModal } from './AddEntityModal';
import { BibleEntityDetailModal, DefineStubModal } from './BibleEntityDetailModal';
import {
  getRevisionVariantLabel,
  groupRevisionsIntoVariants,
  type CharacterVariant,
} from './revisionVariants';
import { PageContainer } from '@/shared/components/PageContainer';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { ImageViewerLightbox } from '@/shared/components/image-viewer/ImageViewerLightbox';
import { useConfirm } from '@/shared/context/ConfirmContext';
import { useTranslation } from '@/lib/i18n';
import { useUploadLimit } from '@/hooks/useUploadLimit';
import { CollapsibleSidebar, Modal, PageHeader, SidebarSection } from '@/shared/ui';
import { Button } from '@/shared/ui/Button';
import {
  CATEGORIES,
  mapCategoryToTab,
  getCategoryLabel,
  getCategoryIcon,
  isVisualDesignCategory,
} from './bibleCategory';
import { sanitizeArtistNotes } from './bibleSpec';
import { AddRevisionModal } from './AddRevisionModal';
import { ReworkModal } from './ReworkModal';
import { useQueryClient, useQuery } from '@tanstack/react-query';
import { chapterService } from '@/services/chapter.service';
import { ArtistBibleOverview } from './ArtistBibleOverview';
import { BibleGlossaryPanel } from './BibleGlossaryPanel';
import { ProducerBibleLayout } from './ProducerBibleLayout';

/** Phần riêng của Writer/Artist gắn vào màn tổng quan Bible dạng danh sách + chi tiết (như Letterer). */
export interface ContributorBibleOverviewProps {
  description?: React.ReactNode;
  headerActions?: React.ReactNode;
  isEntryActionable: (entry: BibleEntryDto) => boolean;
  entryBadge: (entry: BibleEntryDto) => React.ReactNode;
  renderEntryActions: (entry: BibleEntryDto, revisionId?: string) => React.ReactNode;
}

interface SeriesBibleViewProps {
  activeProject?: MangaProject;
  /**
   * Writer/Artist: dựng màn tổng quan dạng danh sách + chi tiết với các thao tác của vai.
   * Bỏ trống thì dùng màn tổng quan thẻ cũ.
   */
  renderContributorOverview?: (props: ContributorBibleOverviewProps) => React.ReactNode;
  workspaceId?: string;
  workspaceRole?: string | null;
  currentUserId?: string;
  onCloseWorkbench?: () => void;
  entities?: BibleEntity[];
  onAddEntity?: (entity: BibleEntity) => void;
  onEditEntity?: (entity: BibleEntity) => void;
  onSelectSeries?: (project: MangaProject) => void;
  onShowToast: (title: string, desc: string) => void;
}

const mapEntryToBibleEntity = (entry: BibleEntryDto): BibleEntity => {
  let gallery: Array<{ url: string; label?: string; sha256?: string }> = [];
  let attributes: Record<string, any> = {};
  try {
    const details = JSON.parse(entry.detailsJson || '{}');
    if (Array.isArray(details.turnaroundGallery)) {
      gallery = details.turnaroundGallery;
    }
    if (details.attributes && typeof details.attributes === 'object') {
      attributes = details.attributes;
    }
  } catch {
    // ignore
  }

  return {
    id: entry.id,
    code: entry.code || `ENT-${entry.id.substring(0, 4)}`,
    name: entry.name,
    subtitle: '',
    category: mapCategoryToTab(entry.category),
    description: entry.description || '',
    tags: [entry.code || 'BIBLE'],
    imageUrl:
      entry.effectiveRevision?.conceptImageUrl ||
      entry.effectiveRevision?.referenceImageUrl ||
      entry.referenceImageUrl ||
      '',
    status: entry.isActive ? 'Active' : 'Draft',
    isVisualDesign: isVisualDesignCategory(entry.category),
    isLocked: entry.effectiveRevision?.reviewStatus === 'CanonLocked',
    lockedAt: entry.effectiveRevision?.lockedAt ?? null,
    latestDraftVersionNumber: entry.latestDraftVersionNumber ?? null,
    isCrowd: entry.isCrowd ?? false,
    isStub: entry.isStub ?? false,
    aliases: [],
    age: entry.age,
    artistNotes: entry.artistNotes,
    gallery,
    attributes,
  };
};

const hasNativeInvoker = () =>
  typeof HTMLButtonElement !== 'undefined' && 'commandForElement' in HTMLButtonElement.prototype;

const supportsAnchorPos = () =>
  typeof CSS !== 'undefined' &&
  typeof CSS.supports === 'function' &&
  CSS.supports('position-area', 'block-end');

const invokerAttrs = (targetId: string) =>
  ({ commandfor: targetId, command: 'toggle-popover' }) as Record<string, string>;

const positionPopoverFallback = (trigger: HTMLElement | null, menu: HTMLElement | null) => {
  if (!trigger || !menu || supportsAnchorPos()) return;
  const r = trigger.getBoundingClientRect();
  const margin = 8;
  const width = menu.offsetWidth || 240;
  const height = menu.offsetHeight || 220;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  const left = Math.max(margin, Math.min(r.right - width, vw - width - margin));
  const top = Math.max(margin, Math.min(r.bottom + 6, vh - height - margin));
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
};

const safeShowPopover = (menu: HTMLElement | null, source?: HTMLElement | null) => {
  if (!menu) return;
  try {
    const fn = (menu as HTMLElement & { showPopover?: (opts?: { source?: HTMLElement }) => void })
      .showPopover;
    if (typeof fn === 'function') {
      fn.call(menu, source ? { source } : undefined);
    }
  } catch {
    // ignore if unsupported in JSDOM
  }
};

const safeHidePopover = (menu: HTMLElement | null) => {
  if (!menu) return;
  try {
    if (typeof menu.hidePopover === 'function') {
      menu.hidePopover();
    }
  } catch {
    // ignore if unsupported in JSDOM
  }
};

const readSnapshot = (
  json?: string,
): {
  Name?: string;
  Subtitle?: string | null;
  Description?: string;
  ReferenceImageUrl?: string | null;
} => {
  try {
    return JSON.parse(json || '{}') ?? {};
  } catch {
    return {};
  }
};

export const SeriesBibleView: React.FC<SeriesBibleViewProps> = ({
  activeProject,
  workspaceId,
  workspaceRole,
  currentUserId,
  onCloseWorkbench,
  entities = [],
  onAddEntity,
  onEditEntity,
  onSelectSeries,
  onShowToast,
  renderContributorOverview,
}) => {
  const confirm = useConfirm();
  const { t, lang } = useTranslation();
  const { seriesId: routeSeriesId } = useParams<{ seriesId?: string }>();
  const referenceLimit = useUploadLimit('referenceImage');
  const [searchParams, setSearchParams] = useSearchParams();
  const [localEntities, setLocalEntities] = useState<BibleEntity[]>(entities);
  const [rawEntries, setRawEntries] = useState<Record<string, BibleEntryDto>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filter & Search states
  const [activeTab, setActiveTab] = useState<string>(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'review') return 'review';
    if (
      tabParam &&
      ['characters', 'locations', 'terminology', 'style', 'glossary', 'all'].includes(tabParam)
    ) {
      return tabParam;
    }
    return 'all';
  });
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('search') ?? '');
  const [statusFilter, setStatusFilter] = useState<'ALL' | BibleReviewStatus>('ALL');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>(() => {
    return (localStorage.getItem('panelforge_bible_view_mode') as 'grid' | 'list') || 'grid';
  });

  const handleToggleViewMode = (mode: 'grid' | 'list') => {
    setViewMode(mode);
    localStorage.setItem('panelforge_bible_view_mode', mode);
  };

  // Modals & Details
  const [selectedEntity, setSelectedEntity] = useState<BibleEntity | null>(null);
  const [selectedImageZoom, setSelectedImageZoom] = useState<{ url: string; title: string } | null>(
    null,
  );
  const [addEntityOpen, setAddEntityOpen] = useState(false);
  const [defineTarget, setDefineTarget] = useState<BibleEntity | null>(null);
  // Bàn làm việc chi tiết (phiên bản concept, góp ý, đặc tả, vẽ lại) cho mục đang chọn
  const [workbenchOpen, setWorkbenchOpen] = useState(false);
  const [workbenchRevisionId, setWorkbenchRevisionId] = useState<string | undefined>();

  // Popover API menu cho các thao tác phụ trên header chi tiết thực thể
  const entityActionsMenuId = useId();
  const entityMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const entityMenuRef = useRef<HTMLDivElement>(null);
  const [entityMenuOpen, setEntityMenuOpen] = useState(false);

  useEffect(() => {
    setEntityMenuOpen(false);
    const menu = entityMenuRef.current;
    if (!menu) return;
    const onToggle = (e: Event) => {
      const open = (e as ToggleEvent).newState === 'open';
      setEntityMenuOpen(open);
      if (open) {
        positionPopoverFallback(entityMenuTriggerRef.current, menu);
      }
    };
    menu.addEventListener('toggle', onToggle);
    return () => menu.removeEventListener('toggle', onToggle);
  }, [selectedEntity?.id]);

  const handleToggleEntityMenuClick = () => {
    if (hasNativeInvoker()) return;
    const menu = entityMenuRef.current;
    const nextOpen = !entityMenuOpen;
    if (nextOpen) {
      positionPopoverFallback(entityMenuTriggerRef.current, menu);
      safeShowPopover(menu, entityMenuTriggerRef.current);
      setEntityMenuOpen(true);
    } else {
      safeHidePopover(menu);
      setEntityMenuOpen(false);
    }
  };

  const runEntityMenuAction = (action: () => void) => {
    safeHidePopover(entityMenuRef.current);
    setEntityMenuOpen(false);
    action();
  };

  // Dynamic Series resolution
  const [availableSeries, setAvailableSeries] = useState<MangaProject[]>([]);
  const [seriesLangMap, setSeriesLangMap] = useState<
    Record<string, { originalLanguage?: string; releaseLanguages?: string[] }>
  >({});
  const [selectedSeriesId, setSelectedSeriesId] = useState<string>(
    routeSeriesId || activeProject?.id || '',
  );

  useEffect(() => {
    const loadSeries = async () => {
      try {
        const rawWs = localStorage.getItem('activeWorkspace');
        const ws = rawWs ? JSON.parse(rawWs) : null;
        const targetWsId = workspaceId || ws?.id;
        if (targetWsId) {
          const list = await seriesService.getSeriesList(targetWsId);
          setSeriesLangMap(
            Object.fromEntries(
              list.map((s) => [
                s.id,
                {
                  originalLanguage: s.originalLanguage,
                  releaseLanguages: s.releaseLanguages,
                },
              ]),
            ),
          );
          const mapped: MangaProject[] = list.map((s) => ({
            id: s.id,
            title: s.title,
            subtitle: s.synopsis || 'Studio Production Serial',
            arc: 'Arc 01',
            chapter: s.chaptersCount || 1,
            format: s.format || 'B5 Tankōbon',
            status: 'In Production',
            progressPercent: 0,
            completedPages: 0,
            totalPages: 32,
            dueDate: 'Dec 2026',
            daysLeft: 12,
            genres: s.genre ? s.genre.split(',').map((g) => g.trim()) : ['Manga'],
            coverStyle: 'halftone-cyber',
            coverText: s.title.toUpperCase(),
            tagline: s.synopsis || '',
            lastUpdated: s.updatedAt || s.createdAt || t('bible.view.timeJustNow', 'Vừa xong'),
          }));
          setAvailableSeries(mapped);
          if (!routeSeriesId && !activeProject?.id && mapped.length > 0) {
            setSelectedSeriesId(mapped[0].id);
            if (onSelectSeries) onSelectSeries(mapped[0]);
          }
        }
      } catch (err) {
        console.warn('Lỗi tải danh sách Series cho Bible:', err);
      }
    };
    loadSeries();
  }, [workspaceId, routeSeriesId, activeProject?.id, onSelectSeries, t]);

  useEffect(() => {
    const nextSeriesId = routeSeriesId || activeProject?.id;
    if (nextSeriesId) {
      setSelectedSeriesId(nextSeriesId);
    }
  }, [routeSeriesId, activeProject?.id]);

  // Sync search query from URL parameter
  const urlSearchParam = searchParams.get('search');
  useEffect(() => {
    if (urlSearchParam !== null) {
      setSearchQuery(urlSearchParam);
    }
  }, [urlSearchParam]);

  const clearUrlSearchParam = () => {
    if (searchParams.has('search')) {
      const next = new URLSearchParams(searchParams);
      next.delete('search');
      setSearchParams(next, { replace: true });
    }
  };

  // Sync tab & entityId from query parameters
  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'review') {
      setActiveTab('review');
    } else if (
      tabParam &&
      ['all', 'characters', 'locations', 'terminology', 'style', 'glossary'].includes(tabParam)
    ) {
      setActiveTab(tabParam);
    }
    const entityId =
      searchParams.get('workbench') ||
      searchParams.get('entityId') ||
      searchParams.get('bibleEntryId') ||
      searchParams.get('entry');
    if (entityId && localEntities.length > 0) {
      const found = localEntities.find((e) => e.id === entityId);
      if (found) {
        setSelectedEntity(found);
        setWorkbenchRevisionId(searchParams.get('revisionId') ?? undefined);
        setWorkbenchOpen(true);
      }
    }
  }, [searchParams, localEntities]);

  const effectiveSeries = useMemo(() => {
    if (routeSeriesId) {
      return activeProject?.id === routeSeriesId
        ? activeProject
        : availableSeries.find((series) => series.id === routeSeriesId);
    }
    if (activeProject && (!selectedSeriesId || activeProject.id === selectedSeriesId)) {
      return activeProject;
    }
    return availableSeries.find((s) => s.id === selectedSeriesId) || activeProject;
  }, [activeProject, selectedSeriesId, availableSeries, routeSeriesId]);

  const queryClient = useQueryClient();

  // User & Role checks
  const currentUserRole = useMemo(() => {
    if (workspaceRole !== undefined) return normalizeWorkspaceRole(workspaceRole);
    try {
      const rawWs = localStorage.getItem('activeWorkspace');
      const ws = rawWs ? JSON.parse(rawWs) : null;
      return (
        normalizeWorkspaceRole(ws?.currentUserRole || ws?.role || ws?.userRole) ||
        normalizeWorkspaceRole(localStorage.getItem('workspaceRole'))
      );
    } catch {
      return null;
    }
  }, [workspaceRole]);

  const isProducer = useMemo(() => {
    if (workspaceRole !== undefined) return currentUserRole === 'PRODUCER';
    try {
      const rawWs = localStorage.getItem('activeWorkspace');
      const ws = rawWs ? JSON.parse(rawWs) : null;
      return Boolean(ws?.isOwner) || currentUserRole === 'PRODUCER';
    } catch {
      return false;
    }
  }, [currentUserRole, workspaceRole]);

  const { data: chaptersResult } = useQuery({
    queryKey: ['series', effectiveSeries?.id, 'chapters'],
    queryFn: () =>
      effectiveSeries?.id
        ? chapterService.getChaptersBySeries(effectiveSeries.id, 1, 100)
        : Promise.resolve({ items: [], totalCount: 0, pageIndex: 1, pageSize: 100, totalPages: 1 }),
    enabled: Boolean(effectiveSeries?.id) && isProducer,
  });
  const chaptersList = chaptersResult?.items || [];

  // Revision History Modal State
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [historyRevisions, setHistoryRevisions] = useState<BibleEntryRevisionDto[]>([]);
  const [historyEntity, setHistoryEntity] = useState<BibleEntity | null>(null);
  const [historyEntityName, setHistoryEntityName] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [lockingRevisionId, setLockingRevisionId] = useState<string | null>(null);

  const isArtist = currentUserRole === 'ARTIST';
  const isEditor = currentUserRole === 'EDITOR';
  const isWriter = currentUserRole === 'WRITER';
  const canCreateDraft = isWriter;
  const canEndorse = isEditor;
  const canRequestRework = isWriter || isEditor || isProducer;

  const handleConfirmCanon = async (rev: BibleEntryRevisionDto, entity?: BibleEntity) => {
    const targetEntity = entity || historyEntity || selectedEntity || null;
    if (!effectiveSeries?.id || !targetEntity) return;

    if (!targetEntity.isVisualDesign) {
      onShowToast(
        t('bible.view.lockCanonVisualDesignOnly', 'Chỉ áp dụng cho mục có thiết kế hình'),
        t(
          'bible.view.lockCanonVisualDesignOnlyDesc',
          'Chỉ khoá Canon được Nhân vật, Bối cảnh và Đạo cụ; Thuật ngữ/Quy tắc có hiệu lực ngay.',
        ),
      );
      return;
    }

    if (rev.reviewStatus !== 'ConceptSubmitted') {
      onShowToast(
        t('bible.view.lockCanonConceptSubmittedOnly', 'Chưa thể khoá Canon'),
        t(
          'bible.view.lockCanonConceptSubmittedOnlyDesc',
          'Chỉ có thể xác nhận & khoá Canon phiên bản đang nộp concept (ConceptSubmitted).',
        ),
      );
      return;
    }

    const confirmed = await confirm({
      title: t(
        'bible.view.confirmLockCanonTitle',
        'Xác nhận & Khóa Canon phiên bản v{version}?',
      ).replace('{version}', String(rev.versionNumber)),
      description: t(
        'bible.view.confirmLockCanonDesc',
        'Editor xác nhận bản vẽ và cố định phiên bản này của "{name}" làm tham chiếu chuẩn (Canon).',
      ).replace('{name}', targetEntity.name),
      confirmText: t('bible.view.confirmLockCanonSubmit', 'Xác nhận & Khóa Canon'),
      cancelText: t('bible.view.confirmLockCanonCancel', 'Hủy'),
      variant: 'warning',
    });
    if (!confirmed) return;

    setLockingRevisionId(rev.id);
    try {
      const updatedRev = await bibleService.confirmRevision(
        effectiveSeries.id,
        targetEntity.id,
        rev.id,
        { conceptEventId: rev.currentConceptEventId || undefined },
      );
      onShowToast(
        t('bible.view.lockCanonSuccessTitle', 'Đã xác nhận & khoá Canon'),
        t(
          'bible.view.lockCanonSuccessDesc',
          { version: rev.versionNumber, name: targetEntity.name },
          'Phiên bản v{version} của "{name}" đã được khoá làm tham chiếu chuẩn thành công.',
        ),
      );
      setHistoryRevisions((prev) =>
        prev.map((r) =>
          r.id === rev.id ? { ...r, ...updatedRev, reviewStatus: 'CanonLocked' } : r,
        ),
      );
      setRefreshTrigger((prev) => prev + 1);
    } catch (err: any) {
      onShowToast(
        t('bible.view.lockCanonErrorTitle', 'Lỗi khoá phiên bản'),
        err.message || t('bible.view.lockCanonErrorDesc', 'Không thể khoá phiên bản này.'),
      );
    } finally {
      setLockingRevisionId(null);
    }
  };

  // Crowd toggle
  const [togglingCrowdId, setTogglingCrowdId] = useState<string | null>(null);
  const handleToggleCrowd = async (entity: BibleEntity) => {
    const seriesId = effectiveSeries?.id;
    if (!seriesId) return;
    setTogglingCrowdId(entity.id);
    const nextCrowd = !entity.isCrowd;
    try {
      await bibleService.setBibleEntryCrowd(seriesId, entity.id, nextCrowd);
      setLocalEntities((prev) =>
        prev.map((e) => (e.id === entity.id ? { ...e, isCrowd: nextCrowd } : e)),
      );
      if (selectedEntity?.id === entity.id) {
        setSelectedEntity((prev) => (prev ? { ...prev, isCrowd: nextCrowd } : null));
      }
      onShowToast(
        nextCrowd
          ? t('production.cast.crowdSetSuccess', 'Đã gắn cờ Quần chúng')
          : t('production.cast.crowdRemovedSuccess', 'Đã bỏ cờ Quần chúng'),
        nextCrowd
          ? t(
              'production.cast.crowdUnblockNotice',
              'Thực thể này không còn chặn Gửi duyệt hay Bắt đầu sản xuất.',
            )
          : t('bible.crowd.removedDesc', { name: entity.name }),
      );
    } catch (err: any) {
      onShowToast(
        t('production.cast.crowdUpdateFailed', 'Cập nhật cờ Quần chúng thất bại'),
        err?.message || t('bible.crowd.updateFailedDesc'),
      );
    } finally {
      setTogglingCrowdId(null);
    }
  };

  // Bible Design Queue
  const [designQueue, setDesignQueue] = useState<BibleDesignQueueItemDto[]>([]);
  // Việc vẽ của Artist theo mục: ưu tiên mục bị trả vẽ lại; mục đã nộp thì đang chờ Editor.
  const artistTodoByEntry = useMemo(() => {
    const map = new Map<string, BibleDesignQueueItemDto>();
    for (const item of designQueue) {
      if (item.reviewStatus === 'ConceptSubmitted') continue;
      const current = map.get(item.entryId);
      if (!current || item.reviewStatus === 'ReworkRequired') map.set(item.entryId, item);
    }
    return map;
  }, [designQueue]);
  const [loadingQueue, setLoadingQueue] = useState(false);

  // Rework Modal State
  const [reworkModalOpen, setReworkModalOpen] = useState(false);
  const [reworkTargetRev, setReworkTargetRev] = useState<BibleEntryRevisionDto | null>(null);
  const [reworkReason, setReworkReason] = useState('');
  const [submittingRework, setSubmittingRework] = useState(false);

  const handleOpenReworkModal = (rev: BibleEntryRevisionDto, entity?: BibleEntity) => {
    if (entity) {
      setHistoryEntity(entity);
      setHistoryEntityName(entity.name);
    }
    setReworkTargetRev(rev);
    setReworkReason('');
    setReworkModalOpen(true);
  };

  const handleSubmitRework = async (reason: string) => {
    const targetEntity = historyEntity || selectedEntity || null;
    if (!effectiveSeries?.id || !targetEntity || !reworkTargetRev || !reason.trim()) return;

    setSubmittingRework(true);
    try {
      const updatedRev = await bibleService.requestReworkRevision(
        effectiveSeries.id,
        targetEntity.id,
        reworkTargetRev.id,
        { reworkReason: reason.trim() },
      );
      onShowToast(
        t('bible.view.reworkSuccessTitle', 'Đã gửi yêu cầu vẽ lại'),
        t(
          'bible.view.reworkSuccessDesc',
          { version: reworkTargetRev.versionNumber, name: targetEntity.name },
          'Đã tạo nhận xét yêu cầu vẽ lại cho phiên bản v{version} của "{name}".',
        ),
      );
      setHistoryRevisions((prev) =>
        prev.map((r) =>
          r.id === reworkTargetRev.id
            ? {
                ...r,
                ...updatedRev,
                reviewStatus: 'ReworkRequired',
                reworkFeedback: reason.trim(),
              }
            : r,
        ),
      );
      setReworkModalOpen(false);
      if (selectedEntity && selectedEntity.id === targetEntity.id) {
        setSelectedEntity({
          ...selectedEntity,
          status: 'ReworkRequired',
        });
      }
      setRefreshTrigger((prev) => prev + 1);
    } catch (err: any) {
      onShowToast(
        t('bible.view.reworkErrorTitle', 'Lỗi gửi yêu cầu vẽ lại'),
        err.message || t('bible.view.reworkErrorDesc', 'Không thể gửi yêu cầu vẽ lại.'),
      );
    } finally {
      setSubmittingRework(false);
    }
  };

  // Add Revision Modal State
  const [addRevModalOpen, setAddRevModalOpen] = useState(false);
  const [isNewVariantRequested, setIsNewVariantRequested] = useState(false);
  const [targetEntityVariants, setTargetEntityVariants] = useState<CharacterVariant[]>([]);
  const [isArtistConceptSubmit, setIsArtistConceptSubmit] = useState(false);
  const [revisionTarget, setRevisionTarget] = useState<BibleEntity | null>(null);
  const [supersedeTarget, setSupersedeTarget] = useState<BibleEntryRevisionDto | null>(null);
  const [revisionSummary, setRevisionSummary] = useState('');
  const [revisionName, setRevisionName] = useState('');
  const [revisionSubtitle, setRevisionSubtitle] = useState('');
  const [revisionDescription, setRevisionDescription] = useState('');
  const [revisionVariantLabel, setRevisionVariantLabel] = useState('');
  const [expectedVersionNumber, setExpectedVersionNumber] = useState<number | null>(null);
  const [fetchingBaseVersion, setFetchingBaseVersion] = useState(false);
  const [savingRevision, setSavingRevision] = useState(false);
  const [revisionReferenceImageUrl, setRevisionReferenceImageUrl] = useState('');
  const [revisionAssetSha256, setRevisionAssetSha256] = useState('');
  const [revisionReworkFeedback, setRevisionReworkFeedback] = useState<string | null>(null);
  const [isArtistResubmit, setIsArtistResubmit] = useState(false);
  const [uploadingRevImage, setUploadingRevImage] = useState(false);

  const [refreshTrigger, setRefreshTrigger] = useState(0);
  // Màn tổng quan Writer/Artist đọc Bible qua React Query: làm mới khi nội dung đổi hoặc đóng hồ sơ.
  useEffect(() => {
    if (!effectiveSeries?.id || workbenchOpen) return;
    void queryClient.invalidateQueries({ queryKey: ['bible', effectiveSeries.id] });
    void queryClient.invalidateQueries({ queryKey: ['bible-design-queue', effectiveSeries.id] });
    void queryClient.invalidateQueries({ queryKey: ['bible-entry-history', effectiveSeries.id] });
  }, [refreshTrigger, workbenchOpen, effectiveSeries?.id, queryClient]);
  const [targetQueueRevisionId, setTargetQueueRevisionId] = useState<string | null>(null);

  const handleOpenAddRevision = async (
    entity: BibleEntity,
    supersede: BibleEntryRevisionDto | null = null,
    fromQueue: boolean = false,
    reworkFeedback?: string,
    isResubmit: boolean = false,
    isNewVariant: boolean = false,
    queueRevisionId?: string,
  ) => {
    if (entity.isStub) {
      if (canCreateDraft) {
        setDefineTarget(entity);
      }
      return;
    }
    setTargetQueueRevisionId(queueRevisionId || null);
    const snapshot = supersede ? readSnapshot(supersede.snapshotJson) : {};
    setRevisionTarget(entity);
    setSupersedeTarget(supersede);
    setRevisionReworkFeedback(reworkFeedback || null);
    setIsArtistResubmit(isResubmit);
    setIsNewVariantRequested(isNewVariant);
    setTargetEntityVariants([]);
    setRevisionSummary(
      isResubmit
        ? t(
            'bible.view.revisionSummaryResubmit',
            'Artist cập nhật lại Concept Art (nộp lại bản vẽ)',
          )
        : reworkFeedback
          ? t('bible.view.revisionSummaryRework', 'Artist nộp bản vẽ sửa đổi theo nhận xét')
          : fromQueue
            ? t('bible.view.revisionSummarySubmit', 'Nộp bản vẽ Concept Art')
            : isNewVariant
              ? t('bible.view.revisionSummaryVariant', 'Tạo biến thể thiết kế mới')
              : '',
    );
    setRevisionName(entity.name);
    setRevisionSubtitle(snapshot.Subtitle ?? entity.subtitle ?? '');
    setRevisionDescription(snapshot.Description ?? entity.description ?? '');
    setRevisionReferenceImageUrl(snapshot.ReferenceImageUrl ?? entity.imageUrl ?? '');
    setRevisionAssetSha256('');
    setRevisionVariantLabel(
      isNewVariant
        ? ''
        : supersede
          ? getRevisionVariantLabel(supersede)
          : rawEntries[entity.id]?.effectiveRevision
            ? getRevisionVariantLabel(rawEntries[entity.id]?.effectiveRevision)
            : '',
    );
    setExpectedVersionNumber(1);
    setIsArtistConceptSubmit(fromQueue);

    if (effectiveSeries?.id) {
      setFetchingBaseVersion(true);
      try {
        const history = await bibleService.getEntryHistory(effectiveSeries.id, entity.id);
        if (history && history.length > 0) {
          const variants = groupRevisionsIntoVariants(history);
          setTargetEntityVariants(variants);
          const maxVer = Math.max(...history.map((h) => h.versionNumber));
          setExpectedVersionNumber(maxVer);
          if (isNewVariant) {
            setRevisionVariantLabel('');
          }

          setSelectedEntity((current) =>
            current && current.id === entity.id ? { ...current, ...entity } : current,
          );
        }
      } catch (err) {
        console.warn('Cannot fetch history for version tracking:', err);
      } finally {
        setFetchingBaseVersion(false);
      }
    }
    setAddRevModalOpen(true);
  };

  const executeSaveRevision = async (submittedContent?: {
    expectedVersionNumber?: number;
    name: string;
    subtitle?: string;
    description: string;
    referenceImageUrl?: string;
    variantLabel: string;
    stageName?: string;
    summary: string;
    detailsJson?: string;
    age?: string;
    attributes?: Record<string, any>;
    isNewVariant?: boolean;
  }) => {
    if (!revisionTarget) return;
    setSavingRevision(true);
    try {
      if (effectiveSeries?.id) {
        const content = submittedContent || {
          expectedVersionNumber: expectedVersionNumber ?? undefined,
          name: revisionTarget.name,
          subtitle: revisionSubtitle.trim() || revisionTarget.subtitle,
          description: revisionDescription.trim() || revisionTarget.description,
          referenceImageUrl: revisionReferenceImageUrl || undefined,
          variantLabel: revisionVariantLabel.trim(),
          detailsJson: submittedContent?.detailsJson,
          isNewVariant: isNewVariantRequested,
        };
        const summaryText = submittedContent ? submittedContent.summary : revisionSummary.trim();

        if (supersedeTarget) {
          await bibleService.supersedeRevision(
            effectiveSeries.id,
            revisionTarget.id,
            supersedeTarget.id,
            {
              expectedVersionNumber: content.expectedVersionNumber,
              name: content.name,
              subtitle: content.subtitle,
              description: content.description,
              referenceImageUrl: content.referenceImageUrl,
              detailsJson: submittedContent?.detailsJson,
              reason: summaryText,
            },
          );
        } else if (isArtistConceptSubmit && isArtist) {
          await bibleService.submitConceptArt(effectiveSeries.id, revisionTarget.id, {
            ...content,
            assetSha256: revisionAssetSha256 || undefined,
            summary: summaryText,
            detailsJson: submittedContent?.detailsJson,
            revisionId: targetQueueRevisionId || undefined,
          });
        } else if (content.isNewVariant || isNewVariantRequested) {
          await bibleService.createVariant(effectiveSeries.id, revisionTarget.id, {
            ...content,
            summary: summaryText,
            detailsJson: submittedContent?.detailsJson,
          });
        } else {
          await bibleService.addRevision(effectiveSeries.id, revisionTarget.id, {
            ...content,
            summary: summaryText,
            detailsJson: submittedContent?.detailsJson,
          });
        }
      }
      const displayName = revisionTarget.name;
      onShowToast(
        supersedeTarget
          ? t('bible.view.saveRevisionSuccessSupersede', 'Đã thay thế bản khoá')
          : isArtistConceptSubmit && isArtist
            ? isArtistResubmit
              ? t(
                  'bible.view.saveRevisionSuccessResubmit',
                  'Đã nộp lại bản vẽ Concept Art thành công',
                )
              : t('bible.view.saveRevisionSuccessConcept', 'Đã nộp bản vẽ Concept Art')
            : isProducer
              ? t('bible.view.saveRevisionSuccessProducer', 'Tạo phiên bản mới thành công')
              : t('bible.view.saveRevisionSuccessDraft', 'Đã tạo bản nháp mới'),
        supersedeTarget
          ? t(
              'bible.view.saveRevisionDescSupersede',
              { name: displayName },
              'Đã tạo biến thể thiết kế mới cho {name}.',
            )
          : isArtistConceptSubmit && isArtist
            ? t(
                'bible.view.saveRevisionDescConcept',
                { name: displayName },
                'Đã gửi bản vẽ Concept Art cho {name} – chờ Writer/Editor duyệt.',
              )
            : isProducer
              ? t(
                  'bible.view.saveRevisionDescProducer',
                  { name: displayName },
                  'Đã ghi nhận phiên bản mới cho {name}.',
                )
              : t(
                  'bible.view.saveRevisionDescDraft',
                  { name: displayName },
                  'Đã gửi bản nháp mới cho {name} – chờ Writer/Editor xác nhận.',
                ),
      );
      setRefreshTrigger((prev) => prev + 1);
      setAddRevModalOpen(false);
      if (revisionTarget) {
        setSelectedEntity({
          ...revisionTarget,
          name: revisionTarget.name,
          subtitle:
            submittedContent?.subtitle || revisionSubtitle.trim() || revisionTarget.subtitle,
          description:
            submittedContent?.description ||
            revisionDescription.trim() ||
            revisionTarget.description,
          imageUrl:
            submittedContent?.referenceImageUrl ||
            revisionReferenceImageUrl ||
            revisionTarget.imageUrl,
          attributes: submittedContent?.attributes || revisionTarget.attributes,
        });
      }
    } catch (err: any) {
      if (err.code === 'CONFLICT' || err.status === 409) {
        const isLockedConflict =
          typeof err.message === 'string' &&
          (err.message.toLowerCase().includes('khoá') ||
            err.message.toLowerCase().includes('khoa') ||
            err.message.toLowerCase().includes('locked') ||
            err.message.toLowerCase().includes('canon') ||
            err.message.toLowerCase().includes('supersede') ||
            err.message.toLowerCase().includes('thay thế'));

        onShowToast(
          isLockedConflict
            ? t('bible.view.conflictTitleLocked', 'Phiên bản đã khoá Canon (409)')
            : t('bible.view.conflictTitleGeneric', 'Xung đột phiên bản (409 CONFLICT)'),
          isLockedConflict
            ? err.message ||
                t(
                  'bible.view.conflictDescLocked',
                  'Phiên bản hiện tại đã khoá Canon. Cần sử dụng thao tác Thay thế bản khóa (Supersede) để kích hoạt phiên bản sửa đổi v(N+1).',
                )
            : err.message ||
                t(
                  'bible.view.conflictDescGeneric',
                  'Nhãn biến thể đã tồn tại hoặc mục này vừa được người khác cập nhật. Hãy chọn nhãn khác rồi thử lại.',
                ),
        );
        if (isLockedConflict) {
          setAddRevModalOpen(false);
          setHistoryEntity(revisionTarget);
          setHistoryEntityName(revisionTarget.name);
          setHistoryModalOpen(true);
          setLoadingHistory(true);
          try {
            if (effectiveSeries?.id) {
              const history = await bibleService.getEntryHistory(
                effectiveSeries.id,
                revisionTarget.id,
              );
              setHistoryRevisions(history);
            }
          } catch (hErr) {
            console.error('Failed to load history on conflict:', hErr);
          } finally {
            setLoadingHistory(false);
            setRefreshTrigger((prev) => prev + 1);
          }
        }
      } else {
        onShowToast(t('bible.view.saveRevisionErrorTitle', 'Lỗi tạo phiên bản'), err.message);
      }
    } finally {
      setSavingRevision(false);
    }
  };

  const fetchBible = async () => {
    if (!effectiveSeries?.id) {
      setLocalEntities([]);
      setRawEntries({});
      return;
    }
    setIsLoading(true);
    setLoadError(null);
    try {
      const bibleData = await bibleService.getSeriesBible(effectiveSeries.id);
      if (effectiveSeries?.id) {
        void queryClient.invalidateQueries({ queryKey: ['series', effectiveSeries.id, 'bible'] });
      }

      if (bibleData?.entries) {
        const rawMap: Record<string, BibleEntryDto> = {};
        bibleData.entries.forEach((e) => {
          rawMap[e.id] = e;
        });
        setRawEntries(rawMap);
        const mappedEntities = bibleData.entries.map(mapEntryToBibleEntity);
        setLocalEntities(mappedEntities);

        setSelectedEntity((current) => {
          if (!current) return null;
          const updated = mappedEntities.find((e) => e.id === current.id);
          return updated ? { ...current, ...updated } : current;
        });
      } else {
        setLocalEntities([]);
        setRawEntries({});
      }
    } catch (err: any) {
      console.warn('Không thể tải Series Bible từ backend:', err);
      setLoadError(
        err.message ||
          t('bible.view.loadErrorDesc', 'Không thể tải dữ liệu Series Bible từ máy chủ.'),
      );
    } finally {
      setIsLoading(false);
    }
  };

  const fetchDesignQueue = async () => {
    if (!effectiveSeries?.id) {
      setDesignQueue([]);
      return;
    }
    setLoadingQueue(true);
    try {
      const queue = await bibleService.getBibleDesignQueue(effectiveSeries.id);
      setDesignQueue(queue || []);
    } catch {
      setDesignQueue([]);
    } finally {
      setLoadingQueue(false);
    }
  };

  useEffect(() => {
    void fetchBible();
    void fetchDesignQueue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveSeries?.id, refreshTrigger]);

  const handleCreateEntity = async (newEntity: any) => {
    if (!effectiveSeries?.id) {
      onShowToast(
        t('bible.view.selectSeriesFirstTitle', 'Chưa chọn Series'),
        t('bible.view.selectSeriesFirstDesc', 'Chọn Series trước khi thêm mục.'),
      );
      return;
    }

    try {
      let catPayload: any = 'Character';
      if (newEntity.category === 'locations' || newEntity.category === 'location')
        catPayload = 'Location';
      else if (newEntity.category === 'prop') catPayload = 'Prop';
      else if (newEntity.category === 'terminology') catPayload = 'Terminology';
      else if (newEntity.category === 'style' || newEntity.category === 'rule')
        catPayload = 'StyleRule';

      const detailsPayload = JSON.stringify({
        turnaroundGallery: newEntity.gallery || [],
        attributes: newEntity.attributes || {},
      });

      const created = await bibleService.createBibleEntry(effectiveSeries.id, {
        category: catPayload,
        code: newEntity.code,
        name: newEntity.name,
        subtitle: newEntity.subtitle,
        description: newEntity.description,
        detailsJson: detailsPayload,
        referenceImageUrl: newEntity.imageUrl || undefined,
        priority: 'Standard',
        strictCheck: true,
        variantLabel: newEntity.variantLabel.trim(),
        isCrowd: newEntity.isCrowd,
      });

      setRefreshTrigger((prev) => prev + 1);
      const mapped = mapEntryToBibleEntity(created);
      if (onAddEntity) onAddEntity(mapped);
      setSelectedEntity(mapped);
      setAddEntityOpen(false);
      onShowToast(
        isProducer
          ? t('bible.view.createEntitySuccessProducer', 'Đã tạo mục Series Bible thành công')
          : t('bible.view.createEntitySuccessDraft', 'Đã tạo bản nháp thành công'),
        isProducer
          ? t(
              'bible.view.createEntityDescProducer',
              { name: created.name, code: created.code },
              'Đã lưu "{name}" ({code}) vào cơ sở tri thức của bộ truyện.',
            )
          : t(
              'bible.view.createEntityDescDraft',
              { name: created.name, code: created.code },
              'Đã gửi bản nháp "{name}" ({code}) – chờ Writer/Editor xác nhận.',
            ),
      );
    } catch (err: any) {
      onShowToast(
        t('bible.view.createEntityErrorTitle', 'Lỗi thêm mục Bible'),
        err.message || t('bible.view.createEntityErrorDesc', 'Không thể tạo bản ghi Series Bible.'),
      );
    }
  };

  const handleSaveSpecFields = async (
    entity: BibleEntity,
    attributes: Record<string, unknown>,
    variantLabel: string,
    expectedVersionNumber: number,
    targetRevisionId?: string,
  ): Promise<boolean> => {
    if (!effectiveSeries?.id) return false;
    try {
      await bibleService.addRevision(effectiveSeries.id, entity.id, {
        expectedVersionNumber,
        targetRevisionId,
        name: entity.name,
        subtitle: entity.subtitle || '',
        description: entity.description || '',
        referenceImageUrl: entity.imageUrl || undefined,
        variantLabel,
        summary: t('bible.detailModal.specSavedTitle', 'Đã lưu đặc tả'),
        detailsJson: JSON.stringify({ turnaroundGallery: entity.gallery || [], attributes }),
      });
      onShowToast(
        t('bible.detailModal.specSavedTitle', 'Đã lưu đặc tả'),
        t('bible.detailModal.specSavedDesc', 'Đã tạo bản nháp mới với các trường vừa nhập.'),
      );
      setRefreshTrigger((prev) => prev + 1);
      setSelectedEntity((cur) =>
        cur && cur.id === entity.id ? { ...cur, attributes: attributes as any } : cur,
      );
      return true;
    } catch (err: any) {
      const isConflict = err?.code === 'CONFLICT' || err?.status === 409;
      onShowToast(
        isConflict
          ? t('bible.view.conflictTitleGeneric', 'Xung đột phiên bản')
          : t('bible.detailModal.specSaveFailedTitle', 'Không lưu được đặc tả'),
        err?.message || '',
      );
      // 409: tải lại dữ liệu mới nhất; giữ nguyên nội dung người dùng đang nhập.
      if (isConflict) setRefreshTrigger((prev) => prev + 1);
      return false;
    }
  };

  const handleSubmitConceptFile = async (
    entity: BibleEntity,
    revision: BibleEntryRevisionDto | null,
    file: File,
  ): Promise<boolean> => {
    if (!effectiveSeries?.id) return false;
    try {
      const uploaded = await bibleService.uploadReferenceImage(effectiveSeries.id, file);
      const effectiveRevision = rawEntries[entity.id]?.effectiveRevision ?? revision;
      const queueItem = designQueue.find((item) => item.entryId === entity.id);
      await bibleService.submitConceptArt(effectiveSeries.id, entity.id, {
        referenceImageUrl: uploaded.url,
        assetSha256: uploaded.sha256,
        variantLabel: effectiveRevision ? getRevisionVariantLabel(effectiveRevision) : '',
        summary:
          effectiveRevision?.reviewStatus === 'ReworkRequired'
            ? t('bible.view.revisionSummaryRework', 'Nộp bản vẽ sửa đổi theo nhận xét')
            : t('bible.view.revisionSummarySubmit', 'Nộp bản vẽ Concept Art'),
        name: entity.name,
        subtitle: entity.subtitle,
        description: entity.description,
        expectedVersionNumber: effectiveRevision?.versionNumber,
        revisionId: queueItem?.revisionId ?? undefined,
      });
      setSelectedEntity((current) =>
        current?.id === entity.id ? { ...current, imageUrl: uploaded.url } : current,
      );
      setRefreshTrigger((current) => current + 1);
      onShowToast(
        t('bible.view.saveRevisionSuccessConcept', 'Đã nộp bản vẽ Concept Art'),
        t(
          'bible.view.saveRevisionDescConcept',
          { name: entity.name },
          `Đã gửi bản vẽ Concept Art cho ${entity.name}.`,
        ),
      );
      return true;
    } catch (err: any) {
      onShowToast(
        t('bible.view.revisionImageUploadErrorTitle', 'Không thể nộp bản vẽ'),
        err.message ||
          t('bible.view.revisionImageUploadErrorDesc', 'Không thể tải ảnh reference sheet.'),
      );
      return false;
    }
  };

  const handleDeleteRevision = async (entity: BibleEntity, rev: BibleEntryRevisionDto) => {
    if (!effectiveSeries?.id) return;
    try {
      await bibleService.deleteRevision(effectiveSeries.id, entity.id, rev.id);
      onShowToast(
        t('common.success', 'Thành công'),
        t(
          'bible.view.deleteRevisionSuccess',
          { version: rev.versionNumber, name: entity.name },
          'Đã xóa phiên bản v{version} của {name}.',
        ),
      );
      setRefreshTrigger((prev) => prev + 1);
    } catch (err: any) {
      onShowToast(
        t('bible.view.deleteRevisionError', 'Lỗi xóa phiên bản'),
        err.message || t('bible.view.deleteRevisionErrorDesc', 'Không thể xóa phiên bản này.'),
      );
      throw err;
    }
  };

  const handleOpenHistory = async (entity: BibleEntity) => {
    setHistoryEntity(entity);
    setHistoryEntityName(entity.name);
    setHistoryModalOpen(true);
    setLoadingHistory(true);
    try {
      if (effectiveSeries?.id) {
        const history = await bibleService.getEntryHistory(effectiveSeries.id, entity.id);
        setHistoryRevisions(history || []);
      } else {
        setHistoryRevisions([]);
      }
    } catch {
      setHistoryRevisions([]);
    } finally {
      setLoadingHistory(false);
    }
  };

  // Category counts
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: localEntities.length,
      review: 0,
      characters: 0,
      locations: 0,
      terminology: 0,
      style: 0,
    };
    localEntities.forEach((item) => {
      const cat = String(item.category);
      if (counts[cat] !== undefined) {
        counts[cat]++;
      }
      const st = rawEntries[item.id]?.effectiveRevision?.reviewStatus;
      if (st === 'ConceptSubmitted' || st === 'ReworkRequired') {
        counts.review++;
      }
    });
    return counts;
  }, [localEntities, rawEntries]);

  // KPI calculations
  const bibleStats = useMemo(() => {
    const statusOf = (id: string) => rawEntries[id]?.effectiveRevision?.reviewStatus;
    const pending = localEntities.filter((e) => statusOf(e.id) === 'ConceptSubmitted').length;
    const rework = localEntities.filter((e) => statusOf(e.id) === 'ReworkRequired').length;
    const locked = localEntities.filter((e) => statusOf(e.id) === 'CanonLocked').length;
    const drafts = localEntities.filter((e) => {
      const st = statusOf(e.id);
      return !st || st === 'Draft';
    }).length;

    return { pending, rework, locked, drafts, total: localEntities.length };
  }, [localEntities, rawEntries]);

  // Filtered entities
  const filteredEntities = useMemo(() => {
    return localEntities.filter((item) => {
      const matchesTab =
        activeTab === 'all'
          ? true
          : activeTab === 'review'
            ? rawEntries[item.id]?.effectiveRevision?.reviewStatus === 'ConceptSubmitted' ||
              rawEntries[item.id]?.effectiveRevision?.reviewStatus === 'ReworkRequired'
            : item.category === activeTab;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        (item.code && item.code.toLowerCase().includes(q)) ||
        (item.subtitle && item.subtitle.toLowerCase().includes(q)) ||
        item.description.toLowerCase().includes(q);

      const matchesStatus =
        statusFilter === 'ALL' ||
        rawEntries[item.id]?.effectiveRevision?.reviewStatus === statusFilter;

      return matchesTab && matchesSearch && matchesStatus;
    });
  }, [localEntities, rawEntries, activeTab, searchQuery, statusFilter]);

  // Automatically select first entity if none selected
  useEffect(() => {
    if (!selectedEntity || !filteredEntities.some((e) => e.id === selectedEntity.id)) {
      if (filteredEntities.length > 0) {
        setSelectedEntity(filteredEntities[0]);
      }
    }
  }, [filteredEntities, selectedEntity]);

  const hasActiveFilters =
    searchQuery.trim() !== '' || statusFilter !== 'ALL' || activeTab !== 'all';

  const handleResetFilters = () => {
    setSearchQuery('');
    clearUrlSearchParam();
    setStatusFilter('ALL');
    setActiveTab('all');
  };

  const getSearchPlaceholder = () => {
    switch (activeTab) {
      case 'characters':
        return t('bible.view.searchPlaceholderCharacters', 'Tìm tên, mã hoặc mô tả nhân vật...');
      case 'locations':
        return t('bible.view.searchPlaceholderLocations', 'Tìm tên, mã hoặc mô tả địa điểm...');
      case 'terminology':
        return t('bible.view.searchPlaceholderTerminology', 'Tìm thuật ngữ, đạo cụ, cốt truyện...');
      case 'style':
        return t('bible.view.searchPlaceholderStyle', 'Tìm quy tắc mỹ thuật, phong cách...');
      default:
        return t(
          'bible.view.searchPlaceholderDefault',
          'Tìm tên, mã hoặc mô tả trong Series Bible...',
        );
    }
  };

  // Helper for status pill presentation
  const renderStatusPill = (status?: string | null) => {
    switch (status) {
      case 'CanonLocked':
        return (
          <span className='px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold whitespace-nowrap flex items-center gap-1'>
            <span className='w-1.5 h-1.5 rounded-full bg-emerald-500'></span>
            {t('bible.view.cardCanonLocked', 'Đã khóa')}
          </span>
        );
      case 'ConceptSubmitted':
        return (
          <span className='px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-xs font-semibold whitespace-nowrap flex items-center gap-1'>
            <span className='w-1.5 h-1.5 rounded-full bg-blue-500'></span>
            {t('bible.view.cardConceptSubmitted', 'Chờ nét in')}
          </span>
        );
      case 'WriterEndorsed':
        return (
          <span className='px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold whitespace-nowrap flex items-center gap-1'>
            <span className='w-1.5 h-1.5 rounded-full bg-amber-500'></span>
            {t('bible.detailModal.stepWriterEndorse', 'Chờ khóa')}
          </span>
        );
      case 'ReworkRequired':
        return (
          <span className='px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold whitespace-nowrap flex items-center gap-1'>
            <span className='w-1.5 h-1.5 rounded-full bg-rose-500'></span>
            {t('bible.view.cardReworkRequired', 'Cần sửa')}
          </span>
        );
      default:
        return (
          <span className='px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold whitespace-nowrap flex items-center gap-1'>
            <span className='w-1.5 h-1.5 rounded-full bg-rose-500'></span>
            {t('bible.view.cardDraft', 'Draft')}
          </span>
        );
    }
  };

  const activeEntityRaw = selectedEntity ? rawEntries[selectedEntity.id] : null;
  const activeEffRev = activeEntityRaw?.effectiveRevision;

  return (
    <PageContainer
      className={`space-y-5 pb-12 font-sans ${isArtist || isWriter || isEditor ? 'min-h-full bg-studio-track/50 pt-4' : 'pt-2'}`}
    >
      {isProducer ? (
        !workbenchOpen && (
          <ProducerBibleLayout
            seriesTitle={effectiveSeries?.title}
            entities={localEntities}
            rawEntries={rawEntries}
            chapters={chaptersList}
            // IMP-0.1: tạo mục/biến thể Bible chỉ dành cho Writer của Series; Producer chỉ xem
            onAddEntity={canCreateDraft ? () => setAddEntityOpen(true) : undefined}
            onAddEra={
              canCreateDraft
                ? (ent) => {
                    void handleOpenAddRevision(ent, null, false, undefined, false, true);
                  }
                : undefined
            }
            onOpenDetail={(ent) => {
              setSelectedEntity(ent);
              setWorkbenchOpen(true);
            }}
          />
        )
      ) : !workbenchOpen && (isArtist || isWriter) && renderContributorOverview ? (
        renderContributorOverview({
          description: effectiveSeries?.title,
          headerActions: canCreateDraft ? (
            <Button
              size='sm'
              variant='primary'
              leadingIcon={<Plus className='h-4 w-4' />}
              onClick={() => setAddEntityOpen(true)}
              data-testid='add-bible-entry-btn'
            >
              {t('bible.view.createDraftBtn', 'Tạo mục nháp')}
            </Button>
          ) : undefined,
          isEntryActionable: (entry) =>
            isArtist ? Boolean(artistTodoByEntry.get(entry.id)) : Boolean(entry.isStub),
          entryBadge: (entry) => {
            const todo = isArtist ? artistTodoByEntry.get(entry.id) : undefined;
            if (todo?.reviewStatus === 'ReworkRequired')
              return (
                <span className='shrink-0 rounded-full bg-rose-50 px-1.5 text-xs font-semibold text-rose-700'>
                  {t('bible.view.contributor.badgeRedraw', 'Cần vẽ lại')}
                </span>
              );
            if (todo || (isWriter && entry.isStub))
              return (
                <span className='shrink-0 rounded-full bg-studio-accent-soft px-1.5 text-xs font-semibold text-orange-800'>
                  {isArtist
                    ? t('bible.view.contributor.badgeDraw', 'Cần vẽ')
                    : t('bible.view.contributor.badgeDefine', 'Cần định nghĩa')}
                </span>
              );
            return null;
          },
          renderEntryActions: (entry, revisionId) => {
            const entity = localEntities.find((e) => e.id === entry.id);
            if (!entity) return null;
            const todo = isArtist ? artistTodoByEntry.get(entry.id) : undefined;
            const openWorkbench = (revId?: string) => {
              setSelectedEntity(entity);
              setWorkbenchRevisionId(revId);
              setWorkbenchOpen(true);
            };
            return (
              <div
                className='flex flex-wrap items-center justify-end gap-2'
                data-testid='bible-entry-role-actions'
              >
                {todo && (
                  <Button
                    size='sm'
                    variant='primary'
                    onClick={() => openWorkbench(todo.revisionId ?? undefined)}
                    data-testid={`open-concept-${entry.id}`}
                  >
                    {todo.reviewStatus === 'ReworkRequired'
                      ? t('bible.view.contributor.redrawConcept', 'Vẽ lại concept')
                      : t('bible.view.contributor.submitConcept', 'Nộp concept')}
                  </Button>
                )}
                {canCreateDraft && entity.isStub && (
                  <Button
                    size='sm'
                    variant='primary'
                    onClick={() => setDefineTarget(entity)}
                    data-testid={`define-stub-btn-${entity.id}`}
                  >
                    {t('bible.view.defineStubBtn', 'Định nghĩa')}
                  </Button>
                )}
                {canCreateDraft && !entity.isStub && (
                  <Button
                    size='sm'
                    variant='secondary'
                    onClick={() => void handleOpenAddRevision(entity)}
                    data-testid={`add-revision-btn-${entity.id}`}
                  >
                    {t('bible.view.contributor.addRevision', 'Thêm phiên bản')}
                  </Button>
                )}
                <Button
                  size='sm'
                  variant='ghost'
                  onClick={() => openWorkbench(revisionId)}
                  data-testid={`open-entry-workbench-${entry.id}`}
                >
                  {t('bible.view.contributor.openFull', 'Mở hồ sơ đầy đủ')}
                </Button>
              </div>
            );
          },
        })
      ) : !workbenchOpen ? (
        <>
          {/* Series selection hint if not configured */}
          {!effectiveSeries && (
            <div className='p-3.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl flex items-center gap-2.5 text-xs'>
              <AlertCircle className='w-4 h-4 text-amber-600 shrink-0' />
              <span>
                {t(
                  'bible.view.selectSeriesPlaceholder',
                  'Chưa chọn Series nào trong Workspace. Hãy chọn một Series để xem và quản lý Series Bible.',
                )}
              </span>
            </div>
          )}

          {/* PAGE HEADER + bộ lọc: Artist/Writer/Editor gộp thành một khối để đỡ một tầng chiều cao */}
          <div
            className={
              isArtist || isWriter || isEditor
                ? 'overflow-hidden rounded-xl border border-studio-line/80 bg-studio-paper-pure shadow-sm'
                : 'contents'
            }
            data-testid='bible-header-block'
          >
            <PageHeader
              variant={isArtist || isWriter || isEditor ? 'card' : 'page'}
              icon={<BookOpen className='w-5 h-5' />}
              eyebrow={isArtist ? undefined : t('bible.view.canonHub', 'Canon Hub')}
              titleAriaLabel={t('bible.view.seriesBible', 'Series Bible')}
              title={
                isArtist ? (
                  t('bible.view.artistPageTitle')
                ) : (
                  <div className='flex items-center gap-2'>
                    <span>{t('bible.view.pageTitle', 'Hồ sơ thiết kế & Model Sheets')}</span>
                    <span className='text-xs font-mono font-semibold px-2 py-0.5 rounded-full bg-kraft text-kraft-ink'>
                      {t(
                        'bible.view.knowledgeEntries',
                        { count: localEntities.length },
                        `${localEntities.length} mục tri thức`,
                      )}
                    </span>
                  </div>
                )
              }
              description={
                isArtist
                  ? t('bible.view.artistPageSubtitle')
                  : t(
                      'bible.view.pageSubtitle',
                      'Kho quy chuẩn tạo hình, tính cách và bối cảnh chuẩn cho toàn bộ họa sĩ xưởng.',
                    )
              }
              actions={
                <div className='flex items-center gap-2 shrink-0'>
                  {availableSeries.length > 1 && (
                    <select
                      value={effectiveSeries?.id || ''}
                      onChange={(e) => {
                        const found = availableSeries.find((x) => x.id === e.target.value);
                        if (found) {
                          setSelectedSeriesId(found.id);
                          if (onSelectSeries) onSelectSeries(found);
                        }
                      }}
                      aria-label={t('bible.view.selectSeriesAria', 'Chọn Series')}
                      className='px-2.5 py-1.5 bg-studio-paper-warm border border-studio-line-soft/80 rounded-lg text-xs font-semibold text-studio-ink-muted focus:outline-none focus:border-orange-500 cursor-pointer'
                    >
                      {availableSeries.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.title}
                        </option>
                      ))}
                    </select>
                  )}

                  {canCreateDraft ? (
                    <button
                      type='button'
                      onClick={() => setAddEntityOpen(true)}
                      className='px-3.5 py-1.5 rounded-lg bg-studio-accent-hover hover:bg-studio-accent-dark text-studio-accent-ink text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer'
                      data-testid='add-bible-entry-btn'
                    >
                      <Plus className='w-4 h-4' />
                      <span>
                        {isProducer
                          ? t('bible.view.addEntityBtn', 'Thêm mục mới')
                          : t('bible.view.createDraftBtn', 'Tạo mục nháp')}
                      </span>
                    </button>
                  ) : (
                    <span
                      className='px-3 py-1.5 rounded-lg bg-studio-hover border border-studio-line-soft/80 text-studio-ink-muted text-xs font-medium flex items-center gap-1.5'
                      data-testid='bible-readonly-badge'
                    >
                      <Lock className='w-3.5 h-3.5 text-studio-ink-subtle' />
                      <span>{t('bible.view.readOnlyBadge', 'Chế độ chỉ xem')}</span>
                    </span>
                  )}
                </div>
              }
            />

            {/* CATEGORY & FILTER TOOLBAR */}
            <div
              className={`select-none p-3 ${isArtist || isWriter || isEditor ? '' : 'rounded-xl border border-studio-line/80 bg-studio-paper-pure shadow-sm'}`}
            >
              <div className='flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3'>
                {/* Segmented Tabs (acts as sidebar for test assertions) */}
                <div
                  className='inline-flex p-1 rounded-lg bg-studio-hover border border-studio-line-soft/80 text-xs flex-wrap gap-0.5'
                  data-testid='bible-sidebar'
                >
                  <button
                    type='button'
                    onClick={() => setActiveTab('all')}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer ${
                      activeTab === 'all'
                        ? 'bg-studio-paper-pure font-semibold text-studio-ink shadow-xs'
                        : `text-stone-600 hover:text-stone-900 ${categoryCounts.all === 0 ? 'opacity-50' : ''}`
                    }`}
                    data-testid='tab-category-all'
                  >
                    <LayoutGrid
                      className={`w-3.5 h-3.5 ${activeTab === 'all' ? 'text-orange-600' : 'text-studio-ink-subtle'}`}
                    />
                    <span>
                      {t('bible.view.tabAll', 'Tất cả')} ({categoryCounts.all})
                    </span>
                  </button>
                  <button
                    type='button'
                    onClick={() => setActiveTab('characters')}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer ${
                      activeTab === 'characters'
                        ? 'bg-studio-paper-pure font-semibold text-studio-ink shadow-xs'
                        : `text-stone-600 hover:text-stone-900 ${categoryCounts.characters === 0 ? 'opacity-50' : ''}`
                    }`}
                    data-testid='tab-category-characters'
                  >
                    <User
                      className={`w-3.5 h-3.5 ${activeTab === 'characters' ? 'text-orange-600' : 'text-studio-ink-subtle'}`}
                    />
                    <span>
                      {t('bible.view.tabCharacters', 'Nhân vật')} ({categoryCounts.characters})
                    </span>
                  </button>
                  <button
                    type='button'
                    onClick={() => setActiveTab('locations')}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer ${
                      activeTab === 'locations'
                        ? 'bg-studio-paper-pure font-semibold text-studio-ink shadow-xs'
                        : `text-stone-600 hover:text-stone-900 ${categoryCounts.locations === 0 ? 'opacity-50' : ''}`
                    }`}
                    data-testid='tab-category-locations'
                  >
                    <MapPin
                      className={`w-3.5 h-3.5 ${activeTab === 'locations' ? 'text-orange-600' : 'text-studio-ink-subtle'}`}
                    />
                    <span>
                      {t('bible.view.tabLocations', 'Địa điểm')} ({categoryCounts.locations})
                    </span>
                  </button>
                  <button
                    type='button'
                    onClick={() => setActiveTab('terminology')}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer ${
                      activeTab === 'terminology'
                        ? 'bg-studio-paper-pure font-semibold text-studio-ink shadow-xs'
                        : `text-stone-600 hover:text-stone-900 ${categoryCounts.terminology === 0 ? 'opacity-50' : ''}`
                    }`}
                    data-testid='tab-category-terminology'
                  >
                    <Wrench
                      className={`w-3.5 h-3.5 ${activeTab === 'terminology' ? 'text-orange-600' : 'text-studio-ink-subtle'}`}
                    />
                    <span>
                      {t('bible.view.tabProps', 'Đạo cụ')} ({categoryCounts.terminology})
                    </span>
                  </button>
                  <button
                    type='button'
                    onClick={() => setActiveTab('style')}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer ${
                      activeTab === 'style'
                        ? 'bg-studio-paper-pure font-semibold text-studio-ink shadow-xs'
                        : `text-stone-600 hover:text-stone-900 ${categoryCounts.style === 0 ? 'opacity-50' : ''}`
                    }`}
                    data-testid='tab-category-style'
                  >
                    <ShieldCheck
                      className={`w-3.5 h-3.5 ${activeTab === 'style' ? 'text-orange-600' : 'text-studio-ink-subtle'}`}
                    />
                    <span>
                      {t('bible.view.tabRules', 'Quy tắc')} ({categoryCounts.style})
                    </span>
                  </button>
                  <button
                    type='button'
                    onClick={() => setActiveTab('glossary')}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer ${
                      activeTab === 'glossary'
                        ? 'bg-studio-paper-pure font-semibold text-studio-ink shadow-xs'
                        : 'text-studio-ink-muted hover:text-studio-ink'
                    }`}
                    data-testid='tab-category-glossary'
                  >
                    <Languages
                      className={`w-3.5 h-3.5 ${activeTab === 'glossary' ? 'text-orange-600' : 'text-studio-ink-subtle'}`}
                    />
                    <span>{t('bible.glossary.tabLabel', 'Thuật ngữ dịch')}</span>
                  </button>
                </div>

                {/* Search, Filter & View Controls */}
                {activeTab !== 'glossary' && (
                  <div className='flex items-center gap-2.5 flex-1 lg:max-w-lg'>
                    <div className='relative flex-1'>
                      <Search className='w-3.5 h-3.5 absolute left-2.5 top-2.5 text-studio-ink-faint' />
                      <input
                        data-testid='bible-search-input'
                        type='text'
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={getSearchPlaceholder()}
                        className='w-full pl-8 pr-3 py-1.5 rounded-lg bg-studio-paper-warm border border-studio-line-soft/80 text-xs text-studio-ink placeholder-stone-400 focus:outline-none focus:bg-studio-paper-pure focus:border-orange-500'
                      />
                    </div>

                    <select
                      data-testid='bible-status-filter'
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value as any)}
                      className='px-2.5 py-1.5 rounded-lg bg-studio-paper-warm border border-studio-line-soft/80 text-xs text-studio-ink-muted font-medium focus:outline-none focus:border-orange-500 cursor-pointer'
                    >
                      <option value='ALL'>{t('bible.view.statusAll', 'Tất cả trạng thái')}</option>
                      <option value='ConceptSubmitted'>
                        {t('bible.view.statusPending', 'Chờ khóa chuẩn')}
                      </option>
                      <option value='CanonLocked'>
                        {t('bible.view.statusLocked', 'Đã khóa chuẩn')}
                      </option>
                      <option value='ReworkRequired'>
                        {t('bible.view.statusFilterRework', 'Cần vẽ lại')}
                      </option>
                      <option value='Draft'>{t('bible.view.statusFilterDraft', 'Bản thảo')}</option>
                    </select>

                    {hasActiveFilters && (
                      <button
                        type='button'
                        onClick={handleResetFilters}
                        className='px-2 py-1.5 text-xs text-orange-600 hover:text-orange-700 font-semibold cursor-pointer'
                      >
                        {t('bible.view.resetFilters', 'Xóa bộ lọc')}
                      </button>
                    )}

                    <div
                      className={`${isArtist || isWriter || isEditor ? 'hidden' : 'hidden sm:inline-flex'} p-0.5 rounded-lg bg-studio-hover border border-studio-line-soft/80 text-xs`}
                    >
                      <button
                        type='button'
                        onClick={() => handleToggleViewMode('grid')}
                        className={`p-1 rounded ${viewMode === 'grid' ? 'bg-studio-paper-pure shadow-xs text-studio-ink' : 'text-studio-ink-subtle hover:text-studio-ink'}`}
                        aria-label={t('bible.view.gridViewAria', 'Xem dạng lưới')}
                      >
                        <LayoutGrid className='w-3.5 h-3.5' />
                      </button>
                      <button
                        type='button'
                        onClick={() => handleToggleViewMode('list')}
                        className={`p-1 rounded ${viewMode === 'list' ? 'bg-studio-paper-pure shadow-xs text-studio-ink' : 'text-studio-ink-subtle hover:text-studio-ink'}`}
                        aria-label={t('bible.view.listViewAria', 'Xem dạng danh sách')}
                      >
                        <List className='w-3.5 h-3.5' />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {activeTab === 'glossary' && effectiveSeries?.id && (
            <BibleGlossaryPanel
              seriesId={effectiveSeries.id}
              originalLanguage={seriesLangMap[effectiveSeries.id]?.originalLanguage}
              releaseLanguages={seriesLangMap[effectiveSeries.id]?.releaseLanguages}
              canEdit={canRequestRework}
              onShowToast={onShowToast}
            />
          )}

          {/* DRAWING QUEUE BANNER IF ACTIVE */}
          {activeTab !== 'glossary' && !isArtist && !isWriter && designQueue.length > 0 && (
            <div className='rounded-xl border border-amber-200/80 bg-amber-50/40 p-4 space-y-3'>
              <div className='flex items-center justify-between'>
                <div className='flex items-center gap-2'>
                  <PenTool className='w-4 h-4 text-amber-700' />
                  <h3 className='text-xs font-bold uppercase tracking-wider text-amber-900'>
                    {t(
                      'bible.view.queueHeading',
                      { count: designQueue.length },
                      `Hàng đợi vẽ thiết kế Concept Art (${designQueue.length} mục chờ xử lý)`,
                    )}
                  </h3>
                </div>
                <span className='text-xs text-amber-700 font-medium'>
                  {t(
                    'bible.view.queueSubheading',
                    'Artist & Writer phối hợp thiết kế trước khi đưa vào sản xuất chương',
                  )}
                </span>
              </div>

              <div className='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3'>
                {designQueue.map((item) => {
                  const matchedEntity = localEntities.find((e) => e.id === item.entryId);
                  const queueKey = item.revisionId || item.entryId;
                  return (
                    <div
                      key={queueKey}
                      className='bg-studio-paper-pure rounded-xl border border-amber-200 p-3 flex items-center justify-between gap-2 shadow-xs'
                    >
                      <div className='min-w-0 flex-1'>
                        <div className='flex items-center gap-1.5 flex-wrap'>
                          <span className='font-mono font-bold text-xs px-1.5 py-0.5 bg-studio-hover text-studio-ink rounded'>
                            {item.code}
                          </span>
                          <span className='font-semibold text-xs text-studio-ink truncate'>
                            {item.name}
                          </span>
                        </div>
                        <div className='flex items-center gap-1 mt-1 flex-wrap'>
                          {(item.isPriorityRework || item.reviewStatus === 'ReworkRequired') && (
                            <span
                              className='px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300 text-xs font-semibold'
                              data-testid={`queue-priority-rework-${queueKey}`}
                            >
                              {t('bible.view.queuePriorityRework', 'Ưu tiên vẽ lại')}
                            </span>
                          )}
                          {item.waitingChapterNumbers && item.waitingChapterNumbers.length > 0 && (
                            <span
                              className='px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 font-mono text-xs font-semibold'
                              data-testid={`waiting-chapters-${queueKey}`}
                            >
                              {t(
                                'bible.view.queueWaitingChapters',
                                { chapters: item.waitingChapterNumbers.join(', ') },
                                'Chương đang chờ: Ch.{chapters}',
                              )}
                            </span>
                          )}
                        </div>
                      </div>

                      {isArtist && (
                        <button
                          type='button'
                          onClick={() => {
                            if (matchedEntity) {
                              void handleOpenAddRevision(
                                matchedEntity,
                                null,
                                true,
                                item.reworkFeedback ?? undefined,
                                item.reviewStatus === 'ConceptSubmitted' ||
                                  item.reviewStatus === 'ReworkRequired',
                                false,
                                item.revisionId,
                              );
                            }
                          }}
                          className='px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shrink-0 cursor-pointer transition-colors shadow-xs flex items-center gap-1'
                          data-testid={`resubmit-concept-${item.entryId}`}
                        >
                          <RotateCcw className='w-3 h-3' />
                          <span>{t('bible.view.resubmitBtn', 'Nộp lại')}</span>
                        </button>
                      )}
                      {!isArtist && matchedEntity && (
                        <button
                          type='button'
                          onClick={() => {
                            setSelectedEntity(matchedEntity);
                            setWorkbenchOpen(true);
                          }}
                          className='px-2.5 py-1 bg-studio-hover hover:bg-studio-track text-studio-ink-muted rounded-lg text-xs font-semibold shrink-0 cursor-pointer transition-colors border border-studio-line flex items-center gap-1'
                          data-testid={`view-concept-history-${item.entryId}`}
                        >
                          <Eye className='w-3 h-3' />
                          <span>{t('bible.view.cardViewDetail', 'Xem chi tiết')}</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* UIQ-11o: Editor dùng chung màn tổng quan Series Bible với Writer/Artist */}
          {activeTab !== 'glossary' && (isArtist || isWriter || isEditor) && (
            <ArtistBibleOverview
              role={isWriter ? 'writer' : isEditor ? 'editor' : 'artist'}
              entities={localEntities}
              filteredEntities={filteredEntities}
              rawEntries={rawEntries}
              designQueue={designQueue}
              stats={bibleStats}
              onOpenEntity={(entity, revisionId) => {
                setSelectedEntity(entity);
                setWorkbenchRevisionId(revisionId);
                setWorkbenchOpen(true);
              }}
            />
          )}

          {/* VIEW PANEL: TWO-COLUMN MANGA PAPER & INK WORKSPACE */}
          {activeTab !== 'glossary' && !isArtist && !isWriter && !isEditor && (
            <div className='grid grid-cols-1 lg:grid-cols-12 gap-5 items-start font-sans'>
              {/* CỘT TRÁI (35% - lg:col-span-4): Danh sách thực thể */}
              <div className='lg:col-span-4 space-y-2.5'>
                <div className='flex items-center justify-between text-xs px-1'>
                  <span className='font-bold uppercase tracking-wider text-studio-ink-subtle'>
                    {activeTab === 'characters'
                      ? t('bible.view.listLabelCharacters', 'DANH SÁCH THỰC THỂ')
                      : activeTab === 'locations'
                        ? t('bible.view.listLabelLocations', 'DANH SÁCH ĐỊA ĐIỂM')
                        : activeTab === 'terminology'
                          ? t('bible.view.listLabelProps', 'DANH SÁCH ĐẠO CỤ & VŨ KHÍ')
                          : activeTab === 'style'
                            ? t('bible.view.listLabelRules', 'DANH SÁCH QUY TẮC')
                            : t('bible.view.listLabelAll', 'TẤT CẢ THỰC THỂ')}
                  </span>
                  <span className='text-studio-ink-faint font-mono'>
                    {t(
                      'bible.view.itemsShown',
                      { count: filteredEntities.length },
                      `${filteredEntities.length} mục hiển thị`,
                    )}
                  </span>
                </div>

                <div className='space-y-2.5' id='master-entities-list'>
                  {filteredEntities.length === 0 ? (
                    <div className='bg-studio-paper-pure border border-studio-line-soft/80 rounded-xl p-6 text-center text-xs text-studio-ink-subtle'>
                      {t('bible.view.emptyTitle', 'Không tìm thấy mục tri thức nào')}
                    </div>
                  ) : (
                    filteredEntities.map((entity) => {
                      const raw = rawEntries[entity.id];
                      const effRev = raw?.effectiveRevision;
                      const isSelected = selectedEntity?.id === entity.id;

                      // Initials or icon
                      const initials = entity.name
                        .split(' ')
                        .map((s) => s[0])
                        .join('')
                        .substring(0, 2)
                        .toUpperCase();

                      return (
                        <div
                          key={entity.id}
                          onClick={() => setSelectedEntity(entity)}
                          className={`rounded-xl p-3 shadow-xs cursor-pointer space-y-2 transition-all ${
                            isSelected
                              ? 'bg-studio-paper-pure border-2 border-orange-500'
                              : 'bg-studio-paper-pure border border-studio-line-soft/80 hover:border-studio-accent-border'
                          }`}
                          data-testid={`bible-card-${entity.id}`}
                        >
                          <div className='flex items-start justify-between gap-2'>
                            <div className='flex items-center gap-2.5 min-w-0'>
                              <div className='w-10 h-10 rounded-lg bg-stone-900 text-orange-500 font-bold flex items-center justify-center text-xs shrink-0 border border-stone-800'>
                                {entity.category === 'characters' ? (
                                  <span>{initials}</span>
                                ) : entity.category === 'locations' ? (
                                  <MapPin className='w-5 h-5' />
                                ) : entity.category === 'terminology' ? (
                                  <Wrench className='w-5 h-5' />
                                ) : (
                                  <ShieldCheck className='w-5 h-5' />
                                )}
                              </div>
                              <div className='min-w-0'>
                                <h3 className='font-bold text-studio-ink text-sm truncate flex items-center gap-1.5'>
                                  <span>{entity.name}</span>
                                  {effRev?.stageName && (
                                    <span className='text-xs font-normal text-studio-ink-subtle'>
                                      · {effRev.stageName}
                                    </span>
                                  )}
                                </h3>
                              </div>
                            </div>

                            {renderStatusPill(effRev?.reviewStatus)}
                          </div>

                          {/* Pending Draft badge */}
                          {entity.latestDraftVersionNumber && (
                            <div className='pt-1'>
                              <span
                                className='px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-xs font-mono font-semibold'
                                data-testid={`pending-draft-badge-${entity.id}`}
                              >
                                {t('bible.view.hasDraftVersion', {
                                  version: entity.latestDraftVersionNumber,
                                  defaultValue: `Có bản nháp v${entity.latestDraftVersionNumber}`,
                                })}
                              </span>
                            </div>
                          )}

                          {/* Timeline Variants if Character */}
                          {entity.category === 'characters' && isSelected && (
                            <div className='pt-2 border-t border-studio-line-soft space-y-1.5'>
                              <div className='flex items-center justify-between text-xs font-semibold text-studio-ink-muted px-0.5'>
                                <div className='flex items-center gap-1 text-orange-700'>
                                  <GitCommit className='w-3.5 h-3.5' />
                                  <span className='uppercase tracking-wider font-bold'>
                                    {t('bible.view.timelineTitle', 'THỜI KỲ')}
                                  </span>
                                </div>
                              </div>
                              <div className='space-y-1 pt-0.5'>
                                <div className='p-1.5 rounded-lg bg-studio-accent-soft/70 border border-orange-200/60 flex items-center justify-between text-xs'>
                                  <div className='flex items-center gap-1.5 min-w-0'>
                                    <span className='w-1.5 h-1.5 rounded-full bg-orange-600 shrink-0'></span>
                                    <span className='truncate font-semibold text-studio-ink text-xs'>
                                      {effRev?.stageName ||
                                        t('bible.view.defaultVariant', 'Mặc định')}
                                    </span>
                                  </div>
                                  <span className='text-xs font-mono px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 font-semibold shrink-0'>
                                    v{effRev?.versionNumber || 1}{' '}
                                    {effRev?.reviewStatus === 'CanonLocked'
                                      ? t('bible.view.statusCanon', 'Canon')
                                      : t('bible.view.statusInUse', 'Đang áp dụng')}
                                  </span>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Footer Info & Selection Indicator */}
                          <div className='flex items-center justify-between pt-2 border-t border-studio-line-soft text-xs text-studio-ink-subtle'>
                            <span className='truncate'>
                              {entity.imageUrl ? (
                                <span className='inline-flex items-center gap-1 text-emerald-700 font-medium'>
                                  <span className='w-1.5 h-1.5 rounded-full bg-emerald-500'></span>
                                  {t('bible.view.artworkUploaded')}
                                </span>
                              ) : (
                                <span>{t('bible.view.standardSubtitle', 'Tiêu chuẩn')}</span>
                              )}
                            </span>
                            {isSelected ? (
                              <span className='font-medium text-orange-600 flex items-center gap-0.5'>
                                {t('bible.view.selectedBadge', 'Đang chọn')}
                                <ChevronRight className='w-3.5 h-3.5' />
                              </span>
                            ) : (
                              <ChevronRight className='w-3.5 h-3.5 text-studio-ink-faint' />
                            )}
                          </div>

                          {/* Action buttons on card for test compatibility */}
                          <div className='flex items-center gap-1.5 pt-1.5 border-t border-studio-line-soft flex-wrap'>
                            {isArtist && effRev?.reviewStatus === 'ConceptSubmitted' && (
                              <button
                                type='button'
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleOpenAddRevision(entity, null, true, undefined, true);
                                }}
                                className='px-2 py-0.5 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold'
                                data-testid={`artist-resubmit-btn-${entity.id}`}
                              >
                                {t('bible.view.resubmitBtn', 'Nộp lại')}
                              </button>
                            )}

                            {canCreateDraft && entity.isStub && (
                              <button
                                type='button'
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDefineTarget(entity);
                                }}
                                className='px-2 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-semibold'
                                data-testid={`define-stub-btn-${entity.id}`}
                              >
                                {t('bible.view.defineStubBtn', 'Định nghĩa')}
                              </button>
                            )}

                            {canCreateDraft && !entity.isStub && (
                              <button
                                type='button'
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleOpenAddRevision(entity);
                                }}
                                className='px-2 py-0.5 rounded bg-studio-hover hover:bg-studio-track text-studio-ink-muted text-xs font-medium'
                                data-testid={
                                  entity.isStub
                                    ? `define-stub-btn-${entity.id}`
                                    : `add-revision-btn-${entity.id}`
                                }
                              >
                                {entity.isStub
                                  ? t('bible.view.defineStubBtn', 'Định nghĩa')
                                  : t('bible.view.addRevisionBtn', '+ Bản')}
                              </button>
                            )}

                            {/* Q19 (chốt 2026-12-03): chỉ Writer bật/tắt Quần chúng; vai khác chỉ thấy nhãn */}
                            {isWriter ? (
                              <button
                                type='button'
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleToggleCrowd(entity);
                                }}
                                className={`px-2 py-0.5 rounded text-xs font-semibold transition-colors ${
                                  entity.isCrowd
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-studio-hover text-studio-ink-muted hover:bg-studio-track'
                                }`}
                                data-testid={`crowd-badge-${entity.id}`}
                              >
                                {entity.isCrowd
                                  ? t('bible.view.crowdStatusActive', 'Quần chúng')
                                  : t('bible.view.crowdStatusSet', 'Đặt Quần chúng')}
                              </button>
                            ) : (
                              entity.isCrowd && (
                                <span
                                  className='px-2 py-0.5 rounded text-xs font-semibold bg-emerald-100 text-emerald-800'
                                  data-testid={`crowd-badge-${entity.id}`}
                                >
                                  {t('bible.view.crowdStatusActive', 'Quần chúng')}
                                </span>
                              )
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* CỘT PHẢI (65% - lg:col-span-8): Chi tiết Inspector Pane */}
              <div className='lg:col-span-8 min-w-0'>
                {!selectedEntity ? (
                  <div className='bg-studio-paper-pure border border-studio-line-soft/80 rounded-xl p-12 text-center text-studio-ink-subtle shadow-xs'>
                    <p className='text-sm'>
                      {t('bible.drawer.selectToView', 'Chọn một mục để xem chi tiết.')}
                    </p>
                  </div>
                ) : (
                  <div className='bg-studio-paper-pure border border-studio-line-soft/80 rounded-xl p-6 shadow-xs space-y-6 min-w-0'>
                    {/* Header Chi tiết */}
                    <div className='flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-studio-line-soft/80 min-w-0'>
                      <div className='flex items-start gap-4 min-w-0 flex-1'>
                        <div className='w-14 h-14 rounded-xl bg-stone-900 text-orange-500 font-bold text-lg flex items-center justify-center shrink-0 border border-stone-800 shadow-xs'>
                          {selectedEntity.category === 'characters' ? (
                            <span>
                              {selectedEntity.name
                                .split(' ')
                                .map((s) => s[0])
                                .join('')
                                .substring(0, 2)
                                .toUpperCase()}
                            </span>
                          ) : selectedEntity.category === 'locations' ? (
                            <MapPin className='w-6 h-6' />
                          ) : selectedEntity.category === 'terminology' ? (
                            <Wrench className='w-6 h-6' />
                          ) : (
                            <ShieldCheck className='w-6 h-6' />
                          )}
                        </div>

                        <div className='min-w-0 flex-1'>
                          <div className='flex items-center gap-2.5 flex-wrap'>
                            <h2 className='text-xl font-bold text-studio-ink leading-tight break-words'>
                              {selectedEntity.name}
                            </h2>

                            {renderStatusPill(activeEffRev?.reviewStatus)}

                            <span className='text-xs font-mono font-medium px-2 py-0.5 rounded bg-studio-hover text-studio-ink-muted'>
                              v{activeEffRev?.versionNumber || 1}{' '}
                              {activeEffRev?.reviewStatus === 'CanonLocked' ? 'Canon' : 'Revision'}
                            </span>

                            {selectedEntity.latestDraftVersionNumber && (
                              <span
                                className='px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-xs font-semibold'
                                data-testid='pending-draft-badge-detail'
                              >
                                {t('bible.view.hasDraftVersion', {
                                  version: selectedEntity.latestDraftVersionNumber,
                                  defaultValue: `Có bản nháp v${selectedEntity.latestDraftVersionNumber}`,
                                })}
                              </span>
                            )}
                          </div>

                          <div className='flex items-center gap-3 text-xs text-studio-ink-subtle mt-1.5 flex-wrap'>
                            <span
                              data-testid='bible-detail-category'
                              className='font-medium text-orange-700 bg-studio-accent-soft px-2 py-0.5 rounded border border-orange-200'
                            >
                              {t(
                                `bible.categories.${selectedEntity.category}`,
                                String(selectedEntity.category),
                              )}
                            </span>
                            <span>•</span>
                            <span className='text-emerald-700 font-medium flex items-center gap-1'>
                              <CheckCircle2 className='w-3.5 h-3.5 text-emerald-600' />
                              <span>
                                {activeEffRev?.reviewStatus === 'CanonLocked'
                                  ? t('bible.view.verifiedByEditor', 'Editor đã duyệt bản vẽ')
                                  : t(
                                      'bible.view.writerApprovedMechanism',
                                      'Writer chuẩn thuận cơ chế',
                                    )}
                              </span>
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Top-Right Action Buttons: 1 nút chính + menu ⋯ (Popover API) cho thao tác phụ */}
                      <div className='flex flex-wrap items-center gap-2 min-w-0 max-w-full'>
                        {canEndorse && activeEffRev?.reviewStatus === 'ConceptSubmitted' ? (
                          <button
                            type='button'
                            onClick={() => void handleConfirmCanon(activeEffRev, selectedEntity)}
                            title={t(
                              'bible.view.endorseTitle',
                              'Writer/Editor duyệt concept art này',
                            )}
                            className='px-3.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-medium text-xs flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer whitespace-nowrap'
                            data-testid={`btn-lock-canon-${activeEffRev.id}`}
                          >
                            <Lock className='w-3.5 h-3.5 shrink-0' />
                            <span>
                              {selectedEntity.category === 'locations'
                                ? t('bible.view.actionLockLocation', 'Khóa bối cảnh')
                                : t('bible.view.actionLockCanon', 'Khóa chuẩn (Lock Canon)')}
                            </span>
                          </button>
                        ) : (
                          <button
                            type='button'
                            onClick={() => setWorkbenchOpen(true)}
                            className='px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-white font-medium text-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap'
                            data-testid='open-workbench-btn'
                          >
                            <PanelRightOpen className='w-3.5 h-3.5 shrink-0' />
                            <span>{t('bible.view.openWorkbench', 'Chi tiết')}</span>
                          </button>
                        )}

                        <div className='shrink-0'>
                          <button
                            ref={entityMenuTriggerRef}
                            type='button'
                            data-testid='bible-entity-actions-menu-btn'
                            aria-label={t('bible.view.moreActionsAria', 'Thao tác khác')}
                            aria-expanded={entityMenuOpen}
                            aria-controls={entityActionsMenuId}
                            {...invokerAttrs(entityActionsMenuId)}
                            onClick={handleToggleEntityMenuClick}
                            className='focus-ring p-1.5 rounded-lg bg-studio-paper-pure border border-studio-line-soft/80 hover:bg-studio-paper-warm text-studio-ink-muted transition-colors cursor-pointer min-w-8 min-h-8 flex items-center justify-center'
                          >
                            <MoreHorizontal className='w-4 h-4' aria-hidden='true' />
                          </button>

                          <div
                            ref={entityMenuRef}
                            id={entityActionsMenuId}
                            popover='auto'
                            data-placement='bottom-end'
                            data-testid='bible-entity-actions-menu'
                            aria-label={t('bible.view.moreActionsAria', 'Thao tác khác')}
                            className={`pf-sb-popover-menu w-60 bg-studio-paper-pure rounded-xl shadow-xl border border-studio-line-soft p-1.5 text-studio-ink ${
                              !hasNativeInvoker() && !entityMenuOpen ? 'hidden' : ''
                            }`}
                          >
                            {canEndorse && activeEffRev?.reviewStatus === 'ConceptSubmitted' && (
                              <button
                                type='button'
                                onClick={() => runEntityMenuAction(() => setWorkbenchOpen(true))}
                                className='focus-ring w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-studio-ink-muted hover:bg-studio-paper-warm hover:text-studio-ink flex items-center gap-2 transition-colors cursor-pointer'
                                data-testid='open-workbench-btn'
                              >
                                <PanelRightOpen className='w-3.5 h-3.5 text-studio-ink-muted shrink-0' />
                                <span>{t('bible.view.openWorkbench', 'Chi tiết')}</span>
                              </button>
                            )}

                            <button
                              type='button'
                              onClick={() =>
                                runEntityMenuAction(() => {
                                  if (selectedEntity.imageUrl) {
                                    setSelectedImageZoom({
                                      url: selectedEntity.imageUrl,
                                      title: selectedEntity.name,
                                    });
                                  } else {
                                    onShowToast(
                                      t('bible.view.downloadConcept', 'Tải Concept Art'),
                                      t('bible.view.noDownloadFile', 'Chưa có tệp tải về'),
                                    );
                                  }
                                })
                              }
                              className='focus-ring w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-studio-ink-muted hover:bg-studio-paper-warm hover:text-studio-ink flex items-center gap-2 transition-colors cursor-pointer'
                            >
                              <Download className='w-3.5 h-3.5 text-studio-ink-subtle shrink-0' />
                              <span>
                                {selectedEntity.category === 'characters'
                                  ? t('bible.view.exportModelSheet', 'Xuất Model Sheet (PDF/ZIP)')
                                  : t('bible.view.downloadConcept', 'Tải Concept Art')}
                              </span>
                            </button>

                            <button
                              type='button'
                              onClick={() =>
                                runEntityMenuAction(() => void handleOpenHistory(selectedEntity))
                              }
                              className='focus-ring w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-studio-ink-muted hover:bg-studio-paper-warm hover:text-studio-ink flex items-center gap-2 transition-colors cursor-pointer'
                              data-testid='history-modal-btn'
                            >
                              <History className='w-3.5 h-3.5 text-studio-ink-subtle shrink-0' />
                              <span>{t('bible.view.actionFeedback', 'Góp ý')}</span>
                            </button>

                            {canCreateDraft && (
                              <button
                                type='button'
                                onClick={() =>
                                  runEntityMenuAction(
                                    () =>
                                      void handleOpenAddRevision(
                                        selectedEntity,
                                        null,
                                        false,
                                        undefined,
                                        false,
                                        true,
                                      ),
                                  )
                                }
                                className='focus-ring w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-studio-ink-muted hover:bg-studio-paper-warm hover:text-studio-ink flex items-center gap-2 transition-colors cursor-pointer'
                                data-testid='add-new-variant-btn'
                              >
                                <Plus className='w-3.5 h-3.5 text-studio-ink-subtle shrink-0' />
                                <span>{t('bible.view.addVariantBtn', '+ Biến thể')}</span>
                              </button>
                            )}

                            {canRequestRework &&
                              activeEffRev?.reviewStatus === 'ConceptSubmitted' && (
                                <button
                                  type='button'
                                  onClick={() =>
                                    runEntityMenuAction(() =>
                                      handleOpenReworkModal(activeEffRev, selectedEntity),
                                    )
                                  }
                                  title={t(
                                    'bible.view.reworkTitle',
                                    'Yêu cầu Artist vẽ lại concept',
                                  )}
                                  className='focus-ring w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-rose-700 hover:bg-rose-50 flex items-center gap-2 transition-colors cursor-pointer'
                                  data-testid={`btn-request-rework-${activeEffRev.id}`}
                                >
                                  <RotateCcw className='w-3.5 h-3.5 shrink-0' />
                                  <span>
                                    {t('bible.detailModal.reworkBtn', 'Yêu cầu vẽ lại (Rework)')}
                                  </span>
                                </button>
                              )}

                            {activeEffRev?.reviewStatus === 'CanonLocked' && isWriter && (
                              <button
                                type='button'
                                onClick={() =>
                                  runEntityMenuAction(
                                    () => void handleOpenAddRevision(selectedEntity, activeEffRev),
                                  )
                                }
                                className='focus-ring w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-studio-ink hover:bg-studio-paper-warm flex items-center gap-2 transition-colors cursor-pointer'
                              >
                                <Lock className='w-3.5 h-3.5 text-studio-ink-muted shrink-0' />
                                <span>
                                  {t('bible.canonLock.supersedeAction', 'Thay thế bản khoá')}
                                </span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* 2-Column Detail Layout: Artwork Frame Left (xl:col-span-7) & Specs/Guidance Right (xl:col-span-5) */}
                    <div className='grid grid-cols-1 xl:grid-cols-12 gap-5 items-start'>
                      {/* Cột trái (7 cols): Artwork Frame */}
                      <div className='xl:col-span-7 space-y-3'>
                        {/* Artwork Container */}
                        <div className='rounded-xl border border-studio-line-soft/80 bg-studio-paper-warm overflow-hidden shadow-xs'>
                          {/* Main Image Frame */}
                          <div className='relative w-full bg-stone-900/5 p-2 overflow-hidden flex items-center justify-center min-h-[300px]'>
                            {selectedEntity.imageUrl ? (
                              <div className='relative w-full rounded-lg overflow-hidden border border-studio-line-soft/80 bg-studio-paper-pure shadow-xs group'>
                                <AuthenticatedImage
                                  src={selectedEntity.imageUrl}
                                  alt={selectedEntity.name}
                                  className='w-full h-80 object-cover object-center cursor-pointer group-hover:scale-102 transition-transform'
                                  onClick={() =>
                                    setSelectedImageZoom({
                                      url: selectedEntity.imageUrl,
                                      title: selectedEntity.name,
                                    })
                                  }
                                />
                              </div>
                            ) : (
                              <div className='text-center p-8 text-studio-ink-faint space-y-2'>
                                <Box className='w-12 h-12 mx-auto text-studio-ink-faint' />
                                <p className='text-xs'>
                                  {t(
                                    'bible.detailModal.noReferenceImage',
                                    'Chưa có ảnh Reference Sheet cho mục này',
                                  )}
                                </p>
                              </div>
                            )}
                          </div>

                          {/* Notes line bottom */}
                          <div className='px-3.5 py-2 bg-studio-paper-pure border-t border-studio-line-soft/80 text-xs text-studio-ink-muted flex items-center justify-between'>
                            <div>
                              <span className='font-semibold text-studio-ink'>
                                {t('bible.view.notesLabel', 'Ghi chú:')}{' '}
                              </span>
                              <span>{selectedEntity.description || '—'}</span>
                            </div>
                            <div className='text-studio-ink-subtle font-mono'>
                              {selectedEntity.lockedAt
                                ? t('bible.view.approvedOn', {
                                    date: new Date(selectedEntity.lockedAt).toLocaleDateString(
                                      lang,
                                      { dateStyle: 'medium' },
                                    ),
                                  })
                                : t('bible.view.notApprovedYet', 'Chưa duyệt')}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Cột phải (5 cols): Specs & Guidance Cards */}
                      <div className='xl:col-span-5 space-y-4 text-xs'>
                        {/* Ghi chú gốc của mục Bible (đặc tả §10.3: không tách thành ô thuộc tính) */}
                        <div className='p-5 rounded-xl bg-studio-paper-pure border border-studio-line-soft/80 shadow-xs space-y-4 text-xs'>
                          <div className='space-y-3'>
                            <div className='flex items-center justify-between pb-2 border-b border-studio-line-soft/80'>
                              <div className='flex items-center gap-2'>
                                <User className='w-4 h-4 text-orange-600' />
                                <h3 className='text-xs font-bold text-studio-ink uppercase tracking-wider'>
                                  {t('bible.view.generalInfoTitle', 'THÔNG TIN CHUNG')}
                                </h3>
                              </div>
                              {canCreateDraft && (
                                <button
                                  type='button'
                                  onClick={() => void handleOpenAddRevision(selectedEntity)}
                                  className='text-xs text-orange-600 hover:text-orange-700 font-semibold cursor-pointer'
                                >
                                  {t('bible.view.editSpecsAction', 'Chỉnh sửa')}
                                </button>
                              )}
                            </div>

                            {(() => {
                              const age =
                                selectedEntity.category === 'characters'
                                  ? selectedEntity.age || selectedEntity.attributes?.age
                                  : undefined;
                              const notes = sanitizeArtistNotes(
                                selectedEntity.artistNotes ||
                                  selectedEntity.attributes?.artistNotes ||
                                  selectedEntity.description ||
                                  '',
                              );
                              if (!age && !notes) {
                                return (
                                  <p className='pt-1 text-studio-ink-subtle italic'>
                                    {t('bible.view.characterNotesEmpty')}
                                  </p>
                                );
                              }
                              return (
                                <dl className='space-y-3 pt-1'>
                                  {age && (
                                    <div className='flex items-baseline justify-between gap-3'>
                                      <dt className='text-studio-ink-muted'>
                                        {t('bible.spec.fields.age.label')}
                                      </dt>
                                      <dd className='font-semibold text-studio-ink text-right'>
                                        {age}
                                      </dd>
                                    </div>
                                  )}
                                  {notes && (
                                    <div className='space-y-1'>
                                      <dt className='text-studio-ink-muted'>
                                        {t('bible.spec.fields.artistNotes.label')}
                                      </dt>
                                      <dd className='whitespace-pre-line leading-relaxed text-studio-ink'>
                                        {notes}
                                      </dd>
                                    </div>
                                  )}
                                </dl>
                              );
                            })()}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      ) : null}

      <ImageViewerLightbox
        isOpen={selectedImageZoom !== null}
        onClose={() => setSelectedImageZoom(null)}
        slides={
          selectedImageZoom ? [{ src: selectedImageZoom.url, title: selectedImageZoom.title }] : []
        }
      />

      {/* DETAIL WORKBENCH: phiên bản concept, góp ý, đặc tả, khoá Canon / vẽ lại */}
      {workbenchOpen && selectedEntity && (
        <BibleEntityDetailModal
          key={selectedEntity.id}
          entity={selectedEntity}
          entities={localEntities}
          onSelectEntity={setSelectedEntity}
          rawEntry={rawEntries[selectedEntity.id]}
          initialRevisionId={workbenchRevisionId}
          isProducer={isProducer}
          isArtist={isArtist}
          isWriter={isWriter}
          isEditor={isEditor}
          workspaceRole={workspaceRole}
          currentUserId={currentUserId}
          canCreateDraft={canCreateDraft}
          canEndorse={canEndorse}
          canRequestRework={canRequestRework}
          seriesId={effectiveSeries?.id}
          onClose={() => {
            setWorkbenchOpen(false);
            setWorkbenchRevisionId(undefined);
            if (searchParams.has('entityId') || searchParams.has('bibleEntryId')) {
              const next = new URLSearchParams(searchParams);
              next.delete('entityId');
              next.delete('bibleEntryId');
              setSearchParams(next, { replace: true });
            }
            onCloseWorkbench?.();
          }}
          onOpenHistory={(e) => {
            void handleOpenHistory(e);
          }}
          onOpenAddRevision={(
            e,
            supersede,
            fromQueue,
            reworkFeedback,
            isResubmit,
            isNewVariant,
          ) => {
            void handleOpenAddRevision(
              e,
              supersede,
              fromQueue,
              reworkFeedback,
              isResubmit,
              isNewVariant,
            );
          }}
          onOpenDefineStub={(ent) => setDefineTarget(ent)}
          onRequestRework={(ent, rev) => handleOpenReworkModal(rev, ent)}
          onConfirmCanon={(rev) => handleConfirmCanon(rev, selectedEntity)}
          onShowToast={onShowToast}
          onToggleCrowd={isWriter ? handleToggleCrowd : undefined}
          onZoomImage={(img) => setSelectedImageZoom(img)}
          onDeleteRevision={(ent, rev) => handleDeleteRevision(ent, rev)}
          onSubmitConceptFile={handleSubmitConceptFile}
          onSaveSpecFields={handleSaveSpecFields}
          onRefreshBible={() => setRefreshTrigger((prev) => prev + 1)}
        />
      )}

      {/* DEFINE STUB MODAL */}
      {defineTarget && (
        <DefineStubModal
          isOpen={Boolean(defineTarget)}
          entity={defineTarget}
          seriesId={effectiveSeries?.id || ''}
          isWriter={isWriter}
          onClose={() => setDefineTarget(null)}
          onDefined={() => {
            setDefineTarget(null);
            setRefreshTrigger((prev) => prev + 1);
          }}
          onShowToast={onShowToast}
        />
      )}

      {/* ADD REVISION MODAL */}
      <AddRevisionModal
        isOpen={addRevModalOpen}
        revisionTarget={revisionTarget}
        supersedeTarget={supersedeTarget}
        isNewVariantInitial={isNewVariantRequested}
        existingVariants={targetEntityVariants}
        isArtistConceptSubmit={isArtistConceptSubmit}
        isArtistResubmit={isArtistResubmit}
        isArtist={isArtist}
        isProducer={isProducer}
        revisionReworkFeedback={revisionReworkFeedback}
        initialVariantLabel={revisionVariantLabel}
        initialName={revisionName}
        initialSubtitle={revisionSubtitle}
        initialSummary={revisionSummary}
        initialDescription={revisionDescription}
        initialReferenceImageUrl={revisionReferenceImageUrl}
        expectedVersionNumber={expectedVersionNumber}
        savingRevision={savingRevision}
        uploadingRevImage={uploadingRevImage}
        onUploadImage={async (file: File) => {
          if (!effectiveSeries?.id || !revisionTarget) return;
          if (file.size > referenceLimit.maxBytes) {
            onShowToast(
              t('bible.view.revisionImageUploadErrorTitle', 'Lỗi tải ảnh tham chiếu'),
              t('bible.view.revisionImageSizeExceededDesc', { max: referenceLimit.maxMb }),
            );
            return;
          }
          setUploadingRevImage(true);
          try {
            const uploaded = await bibleService.uploadReferenceImage(effectiveSeries.id, file);
            setRevisionReferenceImageUrl(uploaded.url);
            setRevisionAssetSha256(uploaded.sha256);
            onShowToast(
              t('bible.view.revisionImageUploadedTitle', 'Đã tải ảnh reference sheet mới'),
              file.name,
            );
            return uploaded.url;
          } catch (err: any) {
            onShowToast(
              t('bible.view.revisionImageUploadErrorTitle', 'Lỗi tải ảnh tham chiếu'),
              err.message ||
                t('bible.view.revisionImageUploadErrorDesc', 'Không thể tải ảnh reference sheet.'),
            );
          } finally {
            setUploadingRevImage(false);
          }
        }}
        onClose={() => setAddRevModalOpen(false)}
        onSubmit={executeSaveRevision}
        onConfirmArtistSubmit={async (content) => {
          const isResubmit = isArtistResubmit;
          const confirmed = await confirm({
            title: isResubmit
              ? t('bible.view.confirmResubmitConceptArtistTitle', 'Nộp lại Concept Art')
              : t('bible.view.confirmSubmitConceptArtistTitle', 'Nộp duyệt Concept Art'),
            description: isResubmit
              ? t(
                  'bible.view.confirmResubmitConceptArtistDesc',
                  { name: revisionTarget?.name || '' },
                  'Bạn có chắc chắn muốn nộp lại bản vẽ thay thế cho "{name}" không? Bản nộp mới này sẽ thay thế bản vẽ đang chờ duyệt.',
                )
              : t(
                  'bible.view.confirmSubmitConceptArtistDesc',
                  { name: revisionTarget?.name || '' },
                  'Bạn có chắc chắn muốn nộp bản vẽ Concept Art cho "{name}" không? Editor sẽ duyệt và khoá Canon.',
                ),
            confirmText: isResubmit
              ? t('bible.view.confirmResubmitConceptArtistBtn', 'Nộp lại bản')
              : t('bible.view.confirmSubmitConceptArtistBtn', 'Nộp duyệt'),
            cancelText: t('bible.view.confirmSubmitConceptArtistCancel', 'Kiểm tra lại'),
            variant: 'info',
          });
          if (confirmed) {
            await executeSaveRevision(content);
          }
        }}
      />

      {/* REWORK MODAL */}
      <ReworkModal
        isOpen={reworkModalOpen}
        targetRev={reworkTargetRev}
        entityName={historyEntityName}
        isSubmitting={submittingRework}
        onClose={() => setReworkModalOpen(false)}
        onSubmit={handleSubmitRework}
      />

      {/* ADD ENTITY MODAL */}
      <AddEntityModal
        isOpen={addEntityOpen}
        onClose={() => setAddEntityOpen(false)}
        onAdd={handleCreateEntity}
        onShowToast={onShowToast}
        seriesId={effectiveSeries?.id}
        isProducer={isProducer}
        isArtist={isArtist}
      />

      {/* HISTORY MODAL */}
      <Modal
        isOpen={historyModalOpen}
        onClose={() => setHistoryModalOpen(false)}
        size='lg'
        closeLabel={t('bible.view.closeHistoryAria', 'Đóng')}
        title={t(
          'bible.view.historyModalTitle',
          { name: historyEntityName },
          `Lịch sử phiên bản: ${historyEntityName}`,
        )}
        description={t(
          'bible.view.historyNotice',
          'Toàn bộ lịch sử chỉnh sửa thiết kế được lưu giữ đầy đủ, đảm bảo tính nhất quán và bảo toàn tiến trình sáng tác.',
        )}
      >
        <div className='p-4 space-y-4 max-h-[70vh] overflow-y-auto text-xs'>
          {loadingHistory ? (
            <div className='py-8 text-center text-studio-ink-subtle flex items-center justify-center gap-2'>
              <Loader2 className='w-4 h-4 animate-spin' />
              <span>{t('bible.view.loadingHistory', 'Đang tải lịch sử phiên bản...')}</span>
            </div>
          ) : historyRevisions.length === 0 ? (
            <p className='py-6 text-center text-studio-ink-subtle'>
              {t('bible.view.noHistory', 'Chưa có phiên bản nào được ghi nhận.')}
            </p>
          ) : (
            <div className='space-y-3'>
              {historyRevisions.map((rev) => (
                <div
                  key={rev.id}
                  className='p-3.5 bg-studio-paper-warm border border-studio-line-soft/80 rounded-xl space-y-2'
                >
                  <div className='flex items-center justify-between'>
                    <div className='flex items-center gap-2'>
                      <span className='font-mono font-bold text-xs px-2 py-0.5 rounded bg-studio-paper-pure border border-studio-line-soft/80'>
                        v{rev.versionNumber}
                      </span>
                      <span className='font-semibold text-studio-ink'>
                        {rev.stageName || t('bible.view.defaultVariant', 'Mặc định')}
                      </span>
                      {rev.reviewStatus === 'CanonLocked' ? (
                        <span className='px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold'>
                          {t('bible.view.statusCanonLocked', 'Đã khóa Canon')}
                        </span>
                      ) : rev.reviewStatus === 'ConceptSubmitted' ? (
                        <span className='px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-xs font-semibold'>
                          {t('bible.view.statusWaitingInker', 'Chờ nét in')}
                        </span>
                      ) : rev.reviewStatus === 'ReworkRequired' ? (
                        <span className='px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold'>
                          {t('bible.view.statusReworkNeeded', 'Cần sửa')}
                        </span>
                      ) : null}
                    </div>
                    <span className='text-xs text-studio-ink-faint font-mono'>
                      {new Date(rev.createdAt).toLocaleString()}
                    </span>
                  </div>

                  {rev.summary && <p className='text-xs text-studio-ink-muted'>{rev.summary}</p>}

                  {rev.reworkFeedback && (
                    <div className='p-2 rounded bg-rose-50 border border-rose-200 text-xs text-rose-800'>
                      <span className='font-semibold'>
                        {t('bible.view.reworkComment', 'Nhận xét sửa:')}{' '}
                      </span>
                      {rev.reworkFeedback}
                    </div>
                  )}

                  <div className='flex items-center justify-between pt-2 border-t border-studio-line-soft/60'>
                    <span className='text-xs text-studio-ink-faint'>
                      {t('bible.view.revisionRecordedLabel', 'Đã lưu phiên bản')}
                    </span>
                    <div className='flex items-center gap-1.5'>
                      {canEndorse && rev.reviewStatus === 'ConceptSubmitted' && (
                        <button
                          type='button'
                          onClick={() => void handleConfirmCanon(rev)}
                          className='px-3 py-1 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold'
                          data-testid={`btn-lock-canon-${rev.id}`}
                        >
                          {t('bible.view.lockCanonBtn', 'Khóa chuẩn')}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>
    </PageContainer>
  );
};
