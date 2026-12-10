import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { QueryClientContext } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import {
  workspaceService,
  WorkspaceDto,
  WorkspaceMemberDto,
  WorkspaceUsageDto,
  WorkspaceReaderStatsDto,
} from '@/services/workspace.service';
import { pipelineService, PipelineTemplateDto } from '@/services/pipeline.service';
import {
  seriesService,
  SeriesDto,
  type ReaderLayout,
  type SeriesColorMode,
} from '@/services/series.service';
import { SERIES_QUERY_KEYS } from '@/hooks/queries/useSeries';
import { SeriesPipelineModal } from '@/roles/producer/modals/SeriesPipelineModal';
import { SeriesPresetsModal } from '@/roles/producer/modals/SeriesPresetsModal';
import { SeriesMembersModal } from '@/roles/producer/modals/SeriesMembersModal';
import { InviteMemberModal } from '@/roles/producer/modals/InviteMemberModal';
import { systemImageToFile } from '@/shared/utils/systemImages';
import { buildSeriesPath } from '@/app/routePaths';
import { normalizeWorkspaceRole } from '@/types/auth';
import { readCachedWorkspace, writeCachedWorkspace } from '@/types/workspace';
import { StudioGovernanceBar } from './studio-overview/StudioGovernanceBar';
import { QuotaIncreaseRequestModal } from './studio-overview/QuotaIncreaseRequestModal';
import { MembersTabContent } from './studio-overview/MembersTabContent';
import { StudioScheduleTab } from './studio-overview/StudioScheduleTab';
import { StudioAuditTab } from './studio-overview/StudioAuditTab';
import { StudioAutomationTab } from './studio-overview/StudioAutomationTab';
import { ContributorStudioOverview } from './studio-overview/ContributorStudioOverview';
import { ProducerStudioOverview } from '@/roles/producer/views/ProducerStudioOverview';
import { isMemberPending } from '@/roles/producer/lib/studioOverview';
import { Alert, Spinner } from '@/shared/ui';
import {
  CoverPickerModal,
  UPLOAD_COVER_ID,
  CreateSeriesModal,
  EditSeriesModal,
} from './studio-overview/SeriesModals';
import { WorkspaceAuditModal, EditMemberAccessModal } from './studio-overview/StudioModals';
import { CreateWorkspaceModal } from '@/roles/producer/modals/CreateWorkspaceModal';
import { useConfirm } from '@/shared/context/ConfirmContext';
import { useToast } from '@/shared/context/ToastContext';
import { useTranslation } from '@/lib/i18n';

const STUDIO_TABS = ['series', 'members', 'schedule', 'audit', 'automation'] as const;
type StudioTab = (typeof STUDIO_TABS)[number];

export const StudioOverviewView: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = React.useContext(QueryClientContext);
  const { t } = useTranslation();
  const confirm = useConfirm();
  const { workspaceId } = useParams();
  const [, setWorkspaces] = useState<WorkspaceDto[]>([]);
  const [activeWorkspace, setActiveWorkspace] = useState<WorkspaceDto | null>(() =>
    readCachedWorkspace(),
  );

  const userRole = localStorage.getItem('userRole');
  const wsRole =
    normalizeWorkspaceRole(activeWorkspace?.currentUserRole) ||
    (activeWorkspace ? normalizeWorkspaceRole(localStorage.getItem('workspaceRole')) : null);
  const isProducer = wsRole === 'PRODUCER' || !!activeWorkspace?.isOwner;
  const isProducerOrAdmin = userRole === 'ADMINISTRATOR' || isProducer;

  const [members, setMembers] = useState<WorkspaceMemberDto[]>([]);
  // GET /members không trả InvitationEmailSent: nhớ trong phiên những lời mời chưa gửi được mail
  const [failedInviteIds, setFailedInviteIds] = useState<ReadonlySet<string>>(new Set());
  const [resendingMemberId, setResendingMemberId] = useState<string | null>(null);
  const [seriesList, setSeriesList] = useState<SeriesDto[]>([]);
  // The studio tabs live in the AppShell top bar, so the active tab is shared through `?tab=`.
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const activeTab: StudioTab = STUDIO_TABS.includes(tabParam as StudioTab)
    ? (tabParam as StudioTab)
    : 'series';
  const setActiveTab = (tab: StudioTab) =>
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (tab === 'series') next.delete('tab');
      else next.set('tab', tab);
      return next;
    });
  const [loading, setLoading] = useState(false);
  // Vai trong studio chỉ biết chắc sau lần nạp đầu khi không có cache (vd ngay sau đăng nhập).
  const [loadedOnce, setLoadedOnce] = useState(false);

  // Selected series for UC-03 Modals
  const [selectedPipelineSeries, setSelectedPipelineSeries] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [selectedPresetsSeries, setSelectedPresetsSeries] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [selectedMembersSeries, setSelectedMembersSeries] = useState<{
    id: string;
    title: string;
  } | null>(null);

  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [createStudioModalOpen, setCreateStudioModalOpen] = useState(false);

  // UC-03: Create Series Modal State
  const [createSeriesModalOpen, setCreateSeriesModalOpen] = useState(false);

  // "Tạo Series mới" sits in the AppShell top bar and asks this view to open the modal via `?action=`.
  useEffect(() => {
    if (searchParams.get('action') !== 'create-series') return;
    if (isProducerOrAdmin) setCreateSeriesModalOpen(true);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('action');
        return next;
      },
      { replace: true },
    );
  }, [searchParams, isProducerOrAdmin, setSearchParams]);
  const [newSeriesTitle, setNewSeriesTitle] = useState('');
  const [newSeriesFormat, setNewSeriesFormat] = useState('WEBTOON');
  const [newSeriesDirection, setNewSeriesDirection] = useState(1);
  const [newSeriesReaderLayout, setNewSeriesReaderLayout] =
    useState<ReaderLayout>('VerticalScroll');
  const [newSeriesColorMode, setNewSeriesColorMode] = useState<SeriesColorMode>('FullColor');
  const [newSeriesColorFirstPageCount, setNewSeriesColorFirstPageCount] = useState(4);
  const [newSeriesGenre, setNewSeriesGenre] = useState('Shonen / Action');
  const [newSeriesSynopsis, setNewSeriesSynopsis] = useState('');
  const [creatingSeries, setCreatingSeries] = useState(false);

  // Pipeline Templates (B1 / UC-03)
  const [pipelineTemplates, setPipelineTemplates] = useState<PipelineTemplateDto[]>([]);
  const [newSeriesTemplateId, setNewSeriesTemplateId] = useState('');
  const [newSeriesAiImage, setNewSeriesAiImage] = useState(false);

  // Edit Series Modal State (F5)
  const [editingSeries, setEditingSeries] = useState<SeriesDto | null>(null);
  const [editSeriesTitle, setEditSeriesTitle] = useState('');
  const [editSeriesSynopsis, setEditSeriesSynopsis] = useState('');
  const [editSeriesStoryArc, setEditSeriesStoryArc] = useState('');
  const [editSeriesGenre, setEditSeriesGenre] = useState('Action / Sci-Fi');
  const [editSeriesFormat, setEditSeriesFormat] = useState('MANGA');
  const [editSeriesDirection, setEditSeriesDirection] = useState(1);
  const [editSeriesReaderLayout, setEditSeriesReaderLayout] = useState<ReaderLayout>('Paged');
  const [editSeriesSchedule, setEditSeriesSchedule] = useState('');
  const [editSeriesCompleted, setEditSeriesCompleted] = useState(false);
  const [editSeriesColorMode, setEditSeriesColorMode] = useState<SeriesColorMode>('Monochrome');
  const [editSeriesColorFirstPageCount, setEditSeriesColorFirstPageCount] = useState(4);
  const [editSeriesOriginalLanguage, setEditSeriesOriginalLanguage] = useState('vi');
  const [editSeriesReleaseLanguages, setEditSeriesReleaseLanguages] = useState<string[]>([
    'vi',
    'en',
  ]);
  const [updatingSeries, setUpdatingSeries] = useState(false);

  // Workspace Usage (NFR Resource Governance - Storage & AI Tokens)
  const [workspaceUsage, setWorkspaceUsage] = useState<WorkspaceUsageDto | null>(null);
  const [isPendingUsage, setIsPendingUsage] = useState(false);
  const [isErrorUsage, setIsErrorUsage] = useState(false);
  const [quotaRequestOpen, setQuotaRequestOpen] = useState(false);
  const [isResourcesExpanded, setIsResourcesExpanded] = useState(false);
  const [readerStats, setReaderStats] = useState<WorkspaceReaderStatsDto | null>(null);

  // Workspace Audit Modal State (F8)
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditFilterEntity, setAuditFilterEntity] = useState('');

  // Members UI States
  const [memberRoleFilter, setMemberRoleFilter] = useState<
    'ALL' | 'LEAD' | 'ARTIST' | 'WRITER' | 'EDITOR'
  >('ALL');
  const [memberSearchQuery, setMemberSearchQuery] = useState('');
  const [editingMember, setEditingMember] = useState<any>(null);
  const [editRole, setEditRole] = useState('');
  const [editMemberError, setEditMemberError] = useState<string | null>(null);
  const [savingMemberRole, setSavingMemberRole] = useState(false);

  const [loadError, setLoadError] = useState<string | null>(null);

  // CanCreateStudio check (B3 / F4)
  const currentUser = React.useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem('user') || '{}');
    } catch {
      return {};
    }
  }, []);
  const canCreateStudio = currentUser?.canCreateStudio === true;

  const toast = useToast();
  const showToast = toast.showToast;

  const studioMembers = React.useMemo(() => {
    return members.map((m) => {
      const roleStr =
        typeof m.role === 'number'
          ? m.role === 0
            ? 'PRODUCER'
            : m.role === 1
              ? 'WRITER'
              : m.role === 2
                ? 'ARTIST'
                : m.role === 3
                  ? 'LETTERER'
                  : m.role === 4
                    ? 'EDITOR'
                    : m.role === 5
                      ? 'PUBLISHER'
                      : 'ADMINISTRATOR'
          : String(m.role).toUpperCase();

      const initials = m.fullName
        ? m.fullName
            .split(' ')
            .map((p) => p[0])
            .join('')
            .substring(0, 2)
            .toUpperCase()
        : 'ME';

      const isPending = isMemberPending(m);

      return {
        id: m.userId,
        name: m.fullName || m.email.split('@')[0],
        email: m.email,
        role: roleStr,
        avatarBg: '#171717',
        initials,
        status: isPending ? 'Pending' : 'Active',
        isEmailConfirmed: m.isEmailConfirmed,
        invitationEmailSent: failedInviteIds.has(m.userId) ? false : m.invitationEmailSent,
        isOwner: m.isOwner,
        isYou: currentUser?.id === m.userId || currentUser?.email === m.email,
      };
    });
  }, [members, currentUser, failedInviteIds]);

  const filteredMembers = React.useMemo(() => {
    return studioMembers.filter((m) => {
      const q = memberSearchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        (m.role && m.role.toLowerCase().includes(q));

      const roleStr = (m.role || '').toLowerCase();
      const matchesTab =
        memberRoleFilter === 'ALL' ||
        (memberRoleFilter === 'LEAD' &&
          (roleStr.includes('lead') || roleStr.includes('producer'))) ||
        (memberRoleFilter === 'ARTIST' &&
          (roleStr.includes('artist') || roleStr.includes('line'))) ||
        (memberRoleFilter === 'WRITER' &&
          (roleStr.includes('writer') || roleStr.includes('script'))) ||
        (memberRoleFilter === 'EDITOR' && roleStr.includes('editor'));

      return matchesSearch && matchesTab;
    });
  }, [studioMembers, memberSearchQuery, memberRoleFilter]);

  const tabCounts = React.useMemo(() => {
    return {
      ALL: studioMembers.length,
      LEAD: studioMembers.filter(
        (m) =>
          (m.role || '').toLowerCase().includes('lead') ||
          (m.role || '').toLowerCase().includes('producer'),
      ).length,
      ARTIST: studioMembers.filter((m) => (m.role || '').toLowerCase().includes('artist')).length,
      WRITER: studioMembers.filter((m) => (m.role || '').toLowerCase().includes('writer')).length,
      EDITOR: studioMembers.filter((m) => (m.role || '').toLowerCase().includes('editor')).length,
    };
  }, [studioMembers]);

  const activeWorkspaceIdRef = React.useRef<string | undefined>(activeWorkspace?.id);
  const inFlightLoadRef = React.useRef<Promise<void> | null>(null);
  const templatesLoadedRef = React.useRef(false);

  const loadData = React.useCallback(async () => {
    if (inFlightLoadRef.current) return inFlightLoadRef.current;
    const cachedFetch = <T,>(queryKey: readonly unknown[], queryFn: () => Promise<T>) =>
      queryClient ? queryClient.fetchQuery({ queryKey, queryFn, staleTime: 30 * 1000 }) : queryFn();
    const hasWarmCache = Boolean(
      queryClient &&
      workspaceId &&
      queryClient.getQueryData(['workspaces', 'mine']) &&
      queryClient.getQueryData(SERIES_QUERY_KEYS.all(workspaceId)),
    );
    const run = (async () => {
      if (!hasWarmCache) setLoading(true);
      setLoadError(null);
      try {
        const wsList = await cachedFetch(['workspaces', 'mine'], () =>
          workspaceService.getMyWorkspaces(),
        );
        if (wsList && wsList.length > 0) {
          setWorkspaces(wsList);
          const fallbackId = activeWorkspaceIdRef.current;
          const cur = workspaceId
            ? wsList.find((w) => w.id === workspaceId) ||
              wsList.find((w) => w.id === fallbackId) ||
              wsList[0]
            : wsList.find((w) => w.id === fallbackId) || wsList[0];
          activeWorkspaceIdRef.current = cur.id;
          setActiveWorkspace(cur);

          const knownProducer =
            !!cur.isOwner || normalizeWorkspaceRole(cur.currentUserRole) === 'PRODUCER';
          if (knownProducer) {
            setIsPendingUsage(true);
            setIsErrorUsage(false);
          }

          const fetchUsageAndStats = async (wsId: string) => {
            const [usageRes, readerRes] = await Promise.allSettled([
              cachedFetch(['workspace', wsId, 'usage'], () =>
                workspaceService.getWorkspaceUsage(wsId),
              ),
              cachedFetch(['workspace', wsId, 'readerStats'], () =>
                workspaceService.getReaderStats(wsId),
              ),
            ]);
            if (usageRes.status === 'fulfilled') {
              setWorkspaceUsage(usageRes.value);
              setIsErrorUsage(false);
            } else {
              setWorkspaceUsage(null);
              setIsErrorUsage(true);
            }
            setIsPendingUsage(false);
            setReaderStats(readerRes.status === 'fulfilled' ? readerRes.value : null);
          };

          const [memRes, seriesRes] = await Promise.all([
            cachedFetch(['workspace', cur.id, 'members'], () =>
              workspaceService.getMembers(cur.id),
            ).catch(() => [] as WorkspaceMemberDto[]),
            cachedFetch(SERIES_QUERY_KEYS.all(cur.id), () =>
              seriesService.getSeriesList(cur.id),
            ).catch(() => [] as SeriesDto[]),
            ...(knownProducer ? [fetchUsageAndStats(cur.id)] : []),
          ]);

          const memList = memRes;
          setMembers(memList);
          setSeriesList(seriesRes);

          const resolvedWsRole =
            normalizeWorkspaceRole(cur.currentUserRole) ||
            normalizeWorkspaceRole(
              memList.find(
                (m) =>
                  (currentUser?.id && m.userId === currentUser.id) ||
                  (currentUser?.email && m.email === currentUser.email),
              )?.role,
            );
          const syncedCur = writeCachedWorkspace(
            {
              ...cur,
              currentUserRole: resolvedWsRole ?? normalizeWorkspaceRole(cur.currentUserRole),
            },
            currentUser?.id,
          );
          setActiveWorkspace(syncedCur);
          try {
            if (resolvedWsRole) localStorage.setItem('workspaceRole', resolvedWsRole);
            else localStorage.removeItem('workspaceRole');
          } catch {
            /* ignore */
          }
          const isCurrentProducer = !!cur.isOwner || resolvedWsRole === 'PRODUCER';

          if (isCurrentProducer && !knownProducer) {
            setIsPendingUsage(true);
            setIsErrorUsage(false);
            await fetchUsageAndStats(cur.id);
          } else if (!isCurrentProducer) {
            setWorkspaceUsage(null);
            setIsPendingUsage(false);
            setIsErrorUsage(false);
            setReaderStats(null);
          }
        } else {
          setWorkspaces([]);
          setActiveWorkspace(null);
          setMembers([]);
          setSeriesList([]);
          setWorkspaceUsage(null);
          setReaderStats(null);
        }
      } catch (err: any) {
        console.error(err);
        setLoadError(err.message || t('workspace.overviewView.serverConnectError'));
        showToast(
          t('workspace.overviewView.loadDataErrorTitle'),
          err.message || t('workspace.overviewView.serverConnectError'),
        );
      } finally {
        inFlightLoadRef.current = null;
        setLoading(false);
        setLoadedOnce(true);
      }
    })();
    inFlightLoadRef.current = run;
    return run;
    // Chỉ nạp lại khi đổi workspaceId trên URL; tránh phụ thuộc activeWorkspace?.id gây gọi lặp.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, queryClient]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Load Active Pipeline Templates from API (GET /api/pipeline-templates) (B1 / UC-03)
  useEffect(() => {
    if (templatesLoadedRef.current) return;
    templatesLoadedRef.current = true;
    const fetchTemplates = async () => {
      try {
        const templates = await pipelineService.getActivePipelineTemplates();
        setPipelineTemplates(templates);
      } catch (err: any) {
        console.warn('Lỗi tải danh sách template pipeline:', err);
      }
    };
    void fetchTemplates();
  }, []);

  const handleCreateSeries = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace) {
      showToast(
        t('workspace.overviewView.errorTitle'),
        t('workspace.overviewView.selectWorkspaceFirst'),
      );
      return;
    }
    if (!newSeriesTitle.trim()) return;
    setCreatingSeries(true);
    try {
      const created = await seriesService.createSeries(activeWorkspace.id, {
        title: newSeriesTitle.trim(),
        format: newSeriesFormat,
        readingDirection: Number(newSeriesDirection),
        readerLayout: newSeriesReaderLayout,
        genre: newSeriesGenre.trim() || undefined,
        synopsis: newSeriesSynopsis.trim() || undefined,
        colorMode: newSeriesColorMode,
        colorFirstPageCount:
          newSeriesColorMode === 'ColorFirstPages' ? newSeriesColorFirstPageCount : undefined,
        pipelineTemplateId: newSeriesAiImage ? undefined : newSeriesTemplateId || undefined,
        aiImageLevel: newSeriesAiImage ? 'DraftPerStep' : 'Off',
      });

      setSeriesList((prev) => [created, ...prev]);
      setCreateSeriesModalOpen(false);
      void queryClient?.invalidateQueries({
        queryKey: SERIES_QUERY_KEYS.all(activeWorkspace.id),
      });
      setNewSeriesTitle('');
      setNewSeriesSynopsis('');
      setNewSeriesGenre('Shonen / Action');
      setNewSeriesFormat('WEBTOON');
      setNewSeriesDirection(1);
      setNewSeriesReaderLayout('VerticalScroll');
      setNewSeriesColorMode('FullColor');
      setNewSeriesColorFirstPageCount(4);
      setNewSeriesTemplateId('');
      setNewSeriesAiImage(false);
      showToast(
        t('workspace.overviewView.createSeriesSuccessTitle'),
        t('workspace.overviewView.createSeriesSuccessDesc', { title: created.title }),
      );
    } catch (err: any) {
      showToast(t('workspace.overviewView.createSeriesErrorTitle'), err.message);
    } finally {
      setCreatingSeries(false);
    }
  };

  // Edit Series Handlers (F5)
  const [coverPickerSeries, setCoverPickerSeries] = useState<{ id: string; title: string } | null>(
    null,
  );
  const [savingCoverId, setSavingCoverId] = useState<string | null>(null);
  const setSeriesCover = (seriesId: string, coverUrl: string | null) =>
    setSeriesList((prev) => prev.map((x) => (x.id === seriesId ? { ...x, coverUrl } : x)));

  const saveCover = async (savingId: string, label: string, getFile: () => Promise<File>) => {
    const target = coverPickerSeries;
    if (!target || savingCoverId) return;
    setSavingCoverId(savingId);
    try {
      const file = await getFile();
      setSeriesCover(target.id, await seriesService.setCover(target.id, file));
      void queryClient?.invalidateQueries({
        queryKey: SERIES_QUERY_KEYS.all(activeWorkspace?.id || workspaceId || ''),
      });
      showToast(t('workspace.overviewView.coverUpdatedTitle'), `${target.title}: ${label}`);
      setCoverPickerSeries(null);
    } catch (err: any) {
      showToast(t('workspace.overviewView.coverErrorTitle'), err.message);
    } finally {
      setSavingCoverId(null);
    }
  };

  const handleClearCover = async (seriesId: string) => {
    try {
      await seriesService.clearCover(seriesId);
      setSeriesCover(seriesId, null);
      void queryClient?.invalidateQueries({
        queryKey: SERIES_QUERY_KEYS.all(activeWorkspace?.id || workspaceId || ''),
      });
      showToast(
        t('workspace.overviewView.coverClearedTitle'),
        t('workspace.overviewView.coverClearedDesc'),
      );
    } catch (err: any) {
      showToast(t('workspace.overviewView.coverErrorTitle'), err.message);
    }
  };

  const handleOpenEditSeries = (s: SeriesDto) => {
    setEditingSeries(s);
    setEditSeriesTitle(s.title);
    setEditSeriesSynopsis(s.synopsis || '');
    setEditSeriesStoryArc(s.storyArc || '');
    setEditSeriesGenre(s.genre || 'Action / Sci-Fi');
    setEditSeriesFormat(s.format || 'MANGA');
    // Khớp enum BE ReadingDirection (0 RightToLeft, 1 LeftToRight); BE trả chuỗi tên enum.
    setEditSeriesDirection(
      s.readingDirection === 1 || s.readingDirection === 'LeftToRight' ? 1 : 0,
    );
    setEditSeriesReaderLayout(s.readerLayout ?? 'Paged');
    setEditSeriesSchedule(s.releaseScheduleJson || '');
    setEditSeriesCompleted(Boolean(s.isCompleted));
    setEditSeriesColorMode(s.colorMode ?? 'Monochrome');
    setEditSeriesColorFirstPageCount(s.colorFirstPageCount ?? 4);
    setEditSeriesOriginalLanguage(s.originalLanguage || 'vi');
    setEditSeriesReleaseLanguages(
      s.releaseLanguages && s.releaseLanguages.length > 0 ? s.releaseLanguages : ['vi'],
    );
  };

  const handleUpdateSeries = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSeries) return;
    setUpdatingSeries(true);
    // Chỉ gửi kiểu màu khi Producer đổi: đổi màu bật/tắt công đoạn Color và có thể bị chặn (409).
    const colorChanged =
      editSeriesColorMode !== (editingSeries.colorMode ?? 'Monochrome') ||
      (editSeriesColorMode === 'ColorFirstPages' &&
        editSeriesColorFirstPageCount !== editingSeries.colorFirstPageCount);
    try {
      const updated = await seriesService.updateSeries(editingSeries.id, {
        title: editSeriesTitle.trim(),
        synopsis: editSeriesSynopsis.trim() === '' ? '' : editSeriesSynopsis.trim(),
        storyArc: editSeriesStoryArc.trim() === '' ? '' : editSeriesStoryArc.trim(),
        genre: editSeriesGenre || undefined,
        format: editSeriesFormat || undefined,
        readingDirection: editSeriesDirection,
        readerLayout: editSeriesReaderLayout,
        releaseScheduleJson: editSeriesSchedule || undefined,
        isCompleted: editSeriesCompleted,
        colorMode: colorChanged ? editSeriesColorMode : undefined,
        colorFirstPageCount:
          colorChanged && editSeriesColorMode === 'ColorFirstPages'
            ? editSeriesColorFirstPageCount
            : undefined,
      });

      let finalSeries = updated;
      try {
        const langUpdated = await seriesService.updateSeriesLanguages(
          editingSeries.id,
          editSeriesOriginalLanguage,
          editSeriesReleaseLanguages,
        );
        finalSeries = {
          ...updated,
          originalLanguage: langUpdated.originalLanguage,
          releaseLanguages: langUpdated.releaseLanguages,
        };
      } catch (langErr) {
        // Thông tin chung đã lưu; giữ form mở để Producer sửa ngôn ngữ bị chặn (vd. 409 ngôn ngữ đã có ấn bản).
        setSeriesList((prev) => prev.map((s) => (s.id === updated.id ? { ...s, ...updated } : s)));
        showToast(
          t('workspace.overviewView.updateSeriesLanguagesErrorTitle'),
          langErr instanceof Error ? langErr.message : '',
        );
        return;
      }

      setSeriesList((prev) => prev.map((s) => (s.id === finalSeries.id ? finalSeries : s)));
      setEditingSeries(null);
      void queryClient?.invalidateQueries({
        queryKey: SERIES_QUERY_KEYS.all(activeWorkspace?.id || workspaceId || ''),
      });
      showToast(
        t('workspace.overviewView.updateSeriesSuccessTitle'),
        t('workspace.overviewView.updateSeriesSuccessDesc', { title: finalSeries.title }),
      );
    } catch (err: any) {
      showToast(t('workspace.overviewView.updateSeriesErrorTitle'), err.message);
    } finally {
      setUpdatingSeries(false);
    }
  };

  // Delete Series Handlers (F5) - Lucian Confirm & Toast
  const handleDeleteSeries = async (series: SeriesDto) => {
    if (
      !(await confirm({
        title: t('workspace.overviewView.deleteSeriesTitle', { title: series.title }),
        description: t('workspace.overviewView.deleteSeriesDesc'),
        confirmText: t('workspace.overviewView.deleteSeriesConfirm'),
        cancelText: t('workspace.overviewView.keepBtn'),
        variant: 'danger',
      }))
    )
      return;

    try {
      await seriesService.deleteSeries(series.id);
      setSeriesList((prev) => prev.filter((s) => s.id !== series.id));
      void queryClient?.invalidateQueries({
        queryKey: SERIES_QUERY_KEYS.all(activeWorkspace?.id || workspaceId || ''),
      });
      toast.success(
        t('workspace.overviewView.deleteSeriesSuccessTitle'),
        t('workspace.overviewView.deleteSeriesSuccessDesc', { title: series.title }),
      );
    } catch (err: any) {
      toast.error(
        t('workspace.overviewView.deleteSeriesErrorTitle'),
        err.message || t('workspace.overviewView.deleteSeriesErrorFallback'),
      );
    }
  };

  // Delete Member Handlers - Lucian Confirm & Toast
  const handleDeleteMember = async (member: { id: string; email: string }) => {
    if (!activeWorkspace) return;
    if (
      !(await confirm({
        title: t('workspace.overviewView.deleteMemberTitle'),
        description: t('workspace.overviewView.deleteMemberDesc', { email: member.email }),
        confirmText: t('workspace.overviewView.deleteMemberConfirm'),
        cancelText: t('workspace.overviewView.keepBtn'),
        variant: 'danger',
      }))
    )
      return;

    try {
      await workspaceService.removeMember(activeWorkspace.id, member.id);
      setMembers((prev) => prev.filter((m) => m.userId !== member.id));
      void queryClient?.invalidateQueries({
        queryKey: ['workspace', activeWorkspace.id, 'members'],
      });
      toast.success(
        t('workspace.overviewView.deleteMemberSuccessTitle'),
        t('workspace.overviewView.deleteMemberSuccessDesc', { email: member.email }),
      );
    } catch (err: any) {
      toast.error(
        t('workspace.overviewView.deleteMemberErrorTitle'),
        err.message || t('workspace.overviewView.deleteMemberErrorFallback'),
      );
    }
  };

  // Workspace Audit Log Loader (F8)
  const loadWorkspaceAudit = React.useCallback(async () => {
    if (!activeWorkspace) return;
    setAuditLoading(true);
    try {
      const res = await workspaceService.getWorkspaceAuditLogs(activeWorkspace.id, {
        entityName: auditFilterEntity || undefined,
        pageSize: 50,
      });
      setAuditLogs(res?.items || []);
    } catch (err: any) {
      showToast(t('workspace.overviewView.auditLoadErrorTitle'), err.message);
    } finally {
      setAuditLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWorkspace, auditFilterEntity]);

  useEffect(() => {
    if (auditModalOpen) {
      loadWorkspaceAudit();
    }
  }, [auditModalOpen, loadWorkspaceAudit]);

  useEffect(() => {
    if (activeTab === 'audit' && auditLogs.length === 0 && activeWorkspace) {
      loadWorkspaceAudit();
    }
  }, [activeTab, activeWorkspace, auditLogs.length, loadWorkspaceAudit]);

  const markInviteEmailFailed = (userId: string, failed: boolean) =>
    setFailedInviteIds((prev) => {
      if (prev.has(userId) === failed) return prev;
      const next = new Set(prev);
      if (failed) next.add(userId);
      else next.delete(userId);
      return next;
    });

  const handleResendInvitation = async (userId: string) => {
    if (!activeWorkspace || resendingMemberId) return;
    setResendingMemberId(userId);
    try {
      await workspaceService.resendInvitation(activeWorkspace.id, userId);
      void queryClient?.invalidateQueries({
        queryKey: ['workspace', activeWorkspace.id, 'members'],
      });
      markInviteEmailFailed(userId, false);
      showToast(
        t('workspace.overviewView.resendSuccessTitle'),
        t('workspace.overviewView.resendSuccessDesc'),
        { tone: 'success' },
      );
    } catch (err: any) {
      markInviteEmailFailed(userId, true);
      showToast(t('workspace.overviewView.resendErrorTitle'), err.message, { tone: 'danger' });
    } finally {
      setResendingMemberId(null);
    }
  };

  const handleOpenEditAccess = (member: any) => {
    setEditingMember(member);
    setEditRole(member.role);
    setEditMemberError(null);
  };

  const handleSaveAccess = async () => {
    if (!editingMember || !activeWorkspace || savingMemberRole) return;
    setEditMemberError(null);
    setSavingMemberRole(true);
    try {
      await workspaceService.updateMemberRole(activeWorkspace.id, editingMember.id, {
        newRole: editRole,
      });
      const memList = await workspaceService.getMembers(activeWorkspace.id);
      setMembers(memList);
      void queryClient?.invalidateQueries({
        queryKey: ['workspace', activeWorkspace.id, 'members'],
      });
      showToast(
        t('members.crewTab.editAccess.savedTitle'),
        t('members.crewTab.editAccess.savedDesc', {
          name: editingMember.fullName || editingMember.name || editingMember.email,
        }),
      );
      setEditingMember(null);
    } catch (err: any) {
      const message = err?.message || t('workspace.overviewView.updateRoleErrorFallback');
      setEditMemberError(message);
      toast.error(t('workspace.overviewView.updateRoleErrorTitle'), message);
    } finally {
      setSavingMemberRole(false);
    }
  };

  const handleOpenSeries = (sId: string) => {
    const wsId = workspaceId || activeWorkspace?.id;
    if (wsId) navigate(buildSeriesPath(wsId, sId));
  };

  const handleRetryUsage = React.useCallback(async () => {
    const wsId = workspaceId || activeWorkspace?.id;
    if (!wsId) return;
    setIsPendingUsage(true);
    setIsErrorUsage(false);
    try {
      const usage = await workspaceService.getWorkspaceUsage(wsId);
      setWorkspaceUsage(usage);
      setIsErrorUsage(false);
    } catch {
      setWorkspaceUsage(null);
      setIsErrorUsage(true);
    } finally {
      setIsPendingUsage(false);
    }
  }, [activeWorkspace?.id, workspaceId]);

  const viewsBySeries = useMemo(
    () =>
      Object.fromEntries(
        (readerStats?.series ?? []).map(
          (r: { seriesId: string; views?: number; viewCount?: number }) => [
            r.seriesId,
            r.views ?? r.viewCount ?? 0,
          ],
        ),
      ),
    [readerStats],
  );

  // Chưa biết vai: không dựng màn của thành viên cho Producer trong lúc chờ.
  if (!activeWorkspace && !loadedOnce && userRole !== 'ADMINISTRATOR') {
    return (
      <div className='flex flex-1 items-center justify-center py-16' role='status'>
        <Spinner />
      </div>
    );
  }

  // CTR-03 cấp 2: mọi vai không phải Producer xem một tổng quan studio gộp vai theo series (D10).
  if (!isProducerOrAdmin) {
    const wsId = workspaceId || activeWorkspace?.id;
    if (!wsId) return null;
    return (
      <ContributorStudioOverview
        workspaceId={wsId}
        workspaceName={activeWorkspace?.id === wsId ? activeWorkspace?.name : undefined}
      />
    );
  }

  const storageUsed = workspaceUsage
    ? workspaceUsage.storage.used
    : activeWorkspace?.usedStorageBytes;
  const storageQuota = workspaceUsage
    ? workspaceUsage.storage.quota
    : activeWorkspace?.storageQuotaBytes;

  const isSwitchingWorkspace = Boolean(
    workspaceId && activeWorkspace && activeWorkspace.id !== workspaceId && loading,
  );

  return (
    <div className='flex-1 bg-studio-paper-warm min-h-full px-4 md:px-8 xl:px-12 py-5 text-studio-ink font-sans'>
      <div className='max-w-[1440px] mx-auto w-full space-y-5'>
        {/* Chọn ảnh bìa có sẵn của hệ thống */}
        <CoverPickerModal
          series={coverPickerSeries}
          savingCoverId={savingCoverId}
          onClose={() => !savingCoverId && setCoverPickerSeries(null)}
          onPickSystemCover={(img) =>
            void saveCover(img.id, img.name, () => systemImageToFile(img))
          }
          onUploadCover={(file) =>
            void saveCover(UPLOAD_COVER_ID, file.name, () => Promise.resolve(file))
          }
        />

        {activeTab === 'series' && activeWorkspace && (
          <StudioGovernanceBar
            activeWorkspace={activeWorkspace}
            workspaceUsage={workspaceUsage}
            isResourcesExpanded={isResourcesExpanded}
            onToggleResourcesExpanded={() => setIsResourcesExpanded((prev) => !prev)}
            onOpenAuditModal={() => setAuditModalOpen(true)}
            onRequestQuotaIncrease={isProducer ? () => setQuotaRequestOpen(true) : undefined}
          />
        )}

        {activeWorkspace && isProducer && (
          <QuotaIncreaseRequestModal
            isOpen={quotaRequestOpen}
            workspaceId={activeWorkspace.id}
            workspaceUsage={workspaceUsage}
            onClose={() => setQuotaRequestOpen(false)}
          />
        )}

        <div className='space-y-5'>
          {/* TAB 1: Series Projects View */}
          {activeTab === 'series' && (
            <div className='space-y-5'>
              {/* Error Message with Retry */}
              {loadError && (
                <Alert tone='danger' className='text-xs sm:text-sm'>
                  <div className='flex items-center gap-2.5'>
                    <AlertTriangle className='w-5 h-5 text-rose-600 shrink-0' aria-hidden='true' />
                    <span>{loadError}</span>
                  </div>
                  <button
                    type='button'
                    onClick={() => loadData()}
                    className='btn-cta-danger focus-ring min-h-9 px-3.5 text-xs font-semibold cursor-pointer shrink-0'
                  >
                    {t('workspace.shelf.retry')}
                  </button>
                </Alert>
              )}

              {isSwitchingWorkspace ? (
                <div className='py-12 text-center text-studio-ink-faint animate-pulse'>…</div>
              ) : (
                <div className='space-y-5'>
                  <ProducerStudioOverview
                    key={workspaceId || activeWorkspace?.id || ''}
                    workspaceId={activeWorkspace?.id || workspaceId || ''}
                    workspaceUsage={workspaceUsage}
                    isPendingUsage={isPendingUsage}
                    isErrorUsage={isErrorUsage}
                    onRetryUsage={handleRetryUsage}
                    viewsBySeries={viewsBySeries}
                    canCreateSeries={isProducerOrAdmin}
                    onCreateSeries={() => setCreateSeriesModalOpen(true)}
                    onOpenPipeline={(ser) => setSelectedPipelineSeries(ser)}
                    onOpenPresets={(ser) => setSelectedPresetsSeries(ser)}
                    onOpenMembers={(ser) => setSelectedMembersSeries(ser)}
                    onPickCover={(ser) => setCoverPickerSeries(ser)}
                    onClearCover={(sId) => void handleClearCover(sId)}
                    onEditSeries={handleOpenEditSeries}
                    onDeleteSeries={handleDeleteSeries}
                    onOpenSeries={handleOpenSeries}
                  />
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Studio Members View */}
          {activeTab === 'members' && (
            <MembersTabContent
              filteredMembers={filteredMembers}
              tabCounts={tabCounts}
              memberRoleFilter={memberRoleFilter}
              onMemberRoleFilterChange={setMemberRoleFilter}
              memberSearchQuery={memberSearchQuery}
              onMemberSearchQueryChange={setMemberSearchQuery}
              canCreateStudio={canCreateStudio}
              onResendInvitation={handleResendInvitation}
              resendingMemberId={resendingMemberId}
              onOpenEditAccess={handleOpenEditAccess}
              onDeleteMember={handleDeleteMember}
              onOpenInviteModal={() => setInviteModalOpen(true)}
            />
          )}

          {/* TAB 3: Release Schedule View */}
          {activeTab === 'schedule' && (
            <StudioScheduleTab
              seriesList={seriesList}
              workspaceId={activeWorkspace?.id || workspaceId}
              isProducer={isProducer}
            />
          )}

          {/* TAB 4: Audit Logs View */}
          {activeTab === 'audit' && (
            <StudioAuditTab
              logs={auditLogs}
              loading={auditLoading}
              filterEntity={auditFilterEntity}
              onFilterChange={setAuditFilterEntity}
              onRefresh={loadWorkspaceAudit}
              workspaceName={activeWorkspace?.name}
              members={members}
            />
          )}

          {/* TAB 5: Assign Automation Settings View */}
          {activeTab === 'automation' && (
            <StudioAutomationTab
              workspaceId={activeWorkspace?.id || workspaceId}
              workspaceName={activeWorkspace?.name}
              canEdit={isProducer}
              onShowToast={showToast}
            />
          )}
        </div>

        {/* Invite Member Modal */}
        {activeWorkspace && (
          <InviteMemberModal
            isOpen={inviteModalOpen}
            workspaceId={activeWorkspace.id}
            onClose={() => setInviteModalOpen(false)}
            onInvited={async (newMember) => {
              markInviteEmailFailed(newMember.userId, newMember.invitationEmailSent === false);
              const memList = await workspaceService.getMembers(activeWorkspace.id);
              setMembers(memList);
              void queryClient?.invalidateQueries({
                queryKey: ['workspace', activeWorkspace.id, 'members'],
              });
            }}
            onShowToast={showToast}
          />
        )}

        {/* UC-03: Create Series Modal */}
        <CreateSeriesModal
          isOpen={createSeriesModalOpen}
          onClose={() => setCreateSeriesModalOpen(false)}
          onSubmit={handleCreateSeries}
          title={newSeriesTitle}
          onTitleChange={setNewSeriesTitle}
          format={newSeriesFormat}
          onFormatChange={setNewSeriesFormat}
          direction={newSeriesDirection}
          onDirectionChange={setNewSeriesDirection}
          readerLayout={newSeriesReaderLayout}
          onReaderLayoutChange={setNewSeriesReaderLayout}
          colorMode={newSeriesColorMode}
          onColorModeChange={setNewSeriesColorMode}
          colorFirstPageCount={newSeriesColorFirstPageCount}
          onColorFirstPageCountChange={setNewSeriesColorFirstPageCount}
          genre={newSeriesGenre}
          onGenreChange={setNewSeriesGenre}
          synopsis={newSeriesSynopsis}
          onSynopsisChange={setNewSeriesSynopsis}
          pipelineTemplates={pipelineTemplates}
          templateId={newSeriesTemplateId}
          onTemplateIdChange={setNewSeriesTemplateId}
          creating={creatingSeries}
          aiImageEnabled={newSeriesAiImage}
          onAiImageEnabledChange={setNewSeriesAiImage}
          studioAiEnabled={workspaceUsage?.aiEnabled}
        />

        {/* UC-03: Series Pipeline Configuration Modal */}
        {selectedPipelineSeries && (
          <SeriesPipelineModal
            isOpen={!!selectedPipelineSeries}
            seriesId={selectedPipelineSeries.id}
            seriesTitle={selectedPipelineSeries.title}
            onClose={() => setSelectedPipelineSeries(null)}
            onShowToast={showToast}
          />
        )}

        {/* NFR-08: Series Typography Presets & Consistency Rules Modal */}
        {selectedPresetsSeries && (
          <SeriesPresetsModal
            isOpen={!!selectedPresetsSeries}
            seriesId={selectedPresetsSeries.id}
            seriesTitle={selectedPresetsSeries.title}
            onClose={() => setSelectedPresetsSeries(null)}
            onShowToast={showToast}
          />
        )}

        {/* UC-04 / RBAC: Series Members Management Modal */}
        {selectedMembersSeries && activeWorkspace && (
          <SeriesMembersModal
            isOpen={!!selectedMembersSeries}
            workspaceId={activeWorkspace.id}
            seriesId={selectedMembersSeries.id}
            seriesTitle={selectedMembersSeries.title}
            onClose={() => setSelectedMembersSeries(null)}
          />
        )}

        {/* F5: Edit Series Modal */}
        <EditSeriesModal
          series={editingSeries}
          onClose={() => setEditingSeries(null)}
          onSubmit={handleUpdateSeries}
          title={editSeriesTitle}
          onTitleChange={setEditSeriesTitle}
          synopsis={editSeriesSynopsis}
          onSynopsisChange={setEditSeriesSynopsis}
          storyArc={editSeriesStoryArc}
          onStoryArcChange={setEditSeriesStoryArc}
          genre={editSeriesGenre}
          onGenreChange={setEditSeriesGenre}
          format={editSeriesFormat}
          onFormatChange={setEditSeriesFormat}
          direction={editSeriesDirection}
          onDirectionChange={setEditSeriesDirection}
          readerLayout={editSeriesReaderLayout}
          onReaderLayoutChange={setEditSeriesReaderLayout}
          schedule={editSeriesSchedule}
          onScheduleChange={setEditSeriesSchedule}
          isCompleted={editSeriesCompleted}
          onCompletedChange={setEditSeriesCompleted}
          originalLanguage={editSeriesOriginalLanguage}
          releaseLanguages={editSeriesReleaseLanguages}
          onReleaseLanguagesChange={setEditSeriesReleaseLanguages}
          colorMode={editSeriesColorMode}
          onColorModeChange={setEditSeriesColorMode}
          colorFirstPageCount={editSeriesColorFirstPageCount}
          onColorFirstPageCountChange={setEditSeriesColorFirstPageCount}
          updating={updatingSeries}
        />

        {/* F8: Workspace Audit Log Modal */}
        <WorkspaceAuditModal
          isOpen={auditModalOpen}
          onClose={() => setAuditModalOpen(false)}
          activeWorkspace={activeWorkspace}
          filterEntity={auditFilterEntity}
          onFilterEntityChange={setAuditFilterEntity}
          onSearch={loadWorkspaceAudit}
          loading={auditLoading}
          logs={auditLogs}
        />

        {/* Edit Access & Role Modal */}
        <EditMemberAccessModal
          member={editingMember}
          onClose={() => {
            setEditingMember(null);
            setEditMemberError(null);
          }}
          role={editRole}
          onRoleChange={(r) => {
            setEditRole(r);
            setEditMemberError(null);
          }}
          onSave={handleSaveAccess}
          error={editMemberError}
          saving={savingMemberRole}
        />

        {/* Create Studio Modal */}
        <CreateWorkspaceModal
          isOpen={createStudioModalOpen}
          onClose={() => setCreateStudioModalOpen(false)}
          onSuccess={(newWs) => {
            setCreateStudioModalOpen(false);
            const normalized = {
              ...newWs,
              currentUserRole: normalizeWorkspaceRole(newWs.currentUserRole),
            } as any;
            setActiveWorkspace(normalized);
            writeCachedWorkspace(normalized, currentUser?.id);
            navigate(`/workspaces/${newWs.id}`);
          }}
          onShowToast={showToast}
        />
      </div>
    </div>
  );
};

export { StudioOverviewView as ProducerWorkspaceView };
export default StudioOverviewView;
