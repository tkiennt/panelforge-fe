import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Building2,
  Plus,
  ArrowRight,
  AlertCircle,
  RotateCw,
  Camera,
  Clock,
  ListTodo,
  ShieldCheck,
  Search,
  ArrowUpDown,
  BookOpen,
  Users,
  X,
  Crown,
  HardDrive,
} from 'lucide-react';
import { assignmentService } from '@/services/assignment.service';
import { formatBytes } from './studio-overview/formatters';
import { PendingInvitations, TodayTasks, type PendingInvitation } from './WorkspaceShelfSections';
import { Alert, Card, CardBody, PageHeader } from '@/shared/ui';
import { sortByDue, type TodayTask } from './workspaceShelfTasks';
import { studioToneMap, toneTitleLength } from './studio-overview/studioTones';
import { WorkspaceDto, WorkspaceRole, normalizeWorkspaceRole } from '@/types';
import { workspaceService } from '@/services/workspace.service';
import { CreateWorkspaceModal } from '@/roles/producer/modals/CreateWorkspaceModal';
import { PageContainer } from '@/shared/components/PageContainer';
import { StudioDirectoryHeader } from './StudioDirectoryHeader';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { ScreentoneCover } from './studio-overview/ScreentoneCover';
import { useTranslation } from '@/lib/i18n';
import { WorkspaceCoverPickerDialog } from '@/shared/components/WorkspaceCoverPickerDialog';
import { useConfirm } from '@/shared/context/ConfirmContext';
import { LucianInlineAlert } from '@/shared/components/lucian';
import { BlankPageSketch } from '@/shared/components/BlankPageSketch';
import './workspaceShelf.css';

interface WorkspaceListViewProps {
  onSelectWorkspace: (workspace: WorkspaceDto) => void;
  onCreateWorkspace?: () => void;
  currentUser?: {
    name: string;
    email: string;
    role: string;
    avatarUrl?: string | null;
    canCreateStudio?: boolean;
  } | null;
  onLogout?: () => void;
  /** Studio the user last entered (from the app's activeWorkspace), if any. */
  recentWorkspaceId?: string | null;
}

export const WorkspaceListView: React.FC<WorkspaceListViewProps> = ({
  onSelectWorkspace,
  onCreateWorkspace,
  currentUser,
  onLogout,
  recentWorkspaceId,
}) => {
  const confirm = useConfirm();
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const [workspaces, setWorkspaces] = useState<WorkspaceDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [coverModalWorkspace, setCoverModalWorkspace] = useState<WorkspaceDto | null>(null);
  const [now] = useState(() => Date.now());

  const isAdmin =
    currentUser?.role?.toUpperCase() === 'ADMINISTRATOR' ||
    currentUser?.role?.toUpperCase() === 'ADMIN';
  const canCreate = !isAdmin && !!currentUser?.canCreateStudio;

  // D12: vừa mua gói Mở Studio (/workspaces?create=1) → mở ngay hộp tạo Studio đầu tiên
  const [searchParams, setSearchParams] = useSearchParams();
  const wantsCreate = searchParams.get('create') === '1';
  useEffect(() => {
    if (!wantsCreate || !canCreate) return;
    setIsModalOpen(true);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('create');
        return next;
      },
      { replace: true },
    );
  }, [wantsCreate, canCreate, setSearchParams]);

  // Lấy danh sách Workspace từ API
  const fetchWorkspaces = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const data = await workspaceService.getMyWorkspaces();
      const mapped: WorkspaceDto[] = (data || []).map((ws) => ({
        ...ws,
        currentUserRole: normalizeWorkspaceRole(ws.currentUserRole),
        pendingTasks: (ws as Partial<WorkspaceDto>).pendingTasks ?? 0,
        pendingEditorReviews: (ws as Partial<WorkspaceDto>).pendingEditorReviews ?? 0,
      }));
      setWorkspaces(mapped);
    } catch (error) {
      console.error('Lỗi khi tải danh sách Workspace:', error);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWorkspaces();
  }, []);

  // Lời mời tham gia Studio đang chờ
  const [invitations, setInvitations] = useState<PendingInvitation[]>([]);
  const [inviteBusyId, setInviteBusyId] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  useEffect(() => {
    if (isAdmin) return;
    let active = true;
    workspaceService.getPendingInvitations().then((list) => active && setInvitations(list || []));
    return () => {
      active = false;
    };
  }, [isAdmin]);

  const handleAcceptInvitation = async (inv: PendingInvitation) => {
    setInviteBusyId(inv.workspaceId);
    setInviteError(null);
    try {
      await workspaceService.acceptInvitation(inv.workspaceId);
      setInvitations((prev) => prev.filter((i) => i.workspaceId !== inv.workspaceId));
      await fetchWorkspaces();
    } catch (err) {
      setInviteError((err as Error)?.message || t('workspace.shelf.invitations.error'));
    } finally {
      setInviteBusyId(null);
    }
  };

  const handleRejectInvitation = async (inv: PendingInvitation) => {
    const ok = await confirm({
      title: t('workspace.shelf.invitations.rejectConfirmTitle'),
      description: t('workspace.shelf.invitations.rejectConfirm', { name: inv.workspaceName }),
      confirmText: t('workspace.shelf.invitations.reject'),
      cancelText: t('workspace.shelf.cancel'),
      variant: 'warning',
    });
    if (!ok) return;
    setInviteBusyId(inv.workspaceId);
    setInviteError(null);
    try {
      await workspaceService.rejectInvitation(inv.workspaceId);
      setInvitations((prev) => prev.filter((i) => i.workspaceId !== inv.workspaceId));
    } catch (err) {
      setInviteError((err as Error)?.message || t('workspace.shelf.invitations.error'));
    } finally {
      setInviteBusyId(null);
    }
  };

  // Việc của bạn trong Studio
  const [todayTasks, setTodayTasks] = useState<TodayTask[]>([]);
  const [todayError, setTodayError] = useState(false);
  // UIQ-11q: một lần gọi /api/me/work cho mọi Studio (lô Task Grid + hàng chờ duyệt của Editor)
  useEffect(() => {
    if (isAdmin || workspaces.length === 0) {
      setTodayTasks([]);
      setTodayError(false);
      return;
    }
    let active = true;
    const pages = (nums: (number | null | undefined)[]) => {
      const list = nums.filter((n): n is number => n != null);
      return list.length ? `${t('workspace.shelf.today.pageShort')} ${list.join(', ')}` : null;
    };
    assignmentService
      .getMyWork()
      .then((studios) => {
        if (!active) return;
        const byId = new Map(workspaces.map((w) => [w.id, w]));
        const tasks = studios.flatMap((s) => {
          const workspace = byId.get(s.workspaceId);
          if (!workspace) return [];
          return [
            ...s.lots.map((lot): TodayTask => ({
              workspace,
              assignment: {
                id: lot.id,
                stageName: lot.stageName,
                seriesTitle: lot.seriesTitle,
                chapterNumber: lot.chapterNumber,
                scopeLabel: pages(lot.tasks.map((c) => c.pageNumber)),
                brief: lot.brief,
                dueDate: lot.dueDate,
              },
            })),
            ...s.reviewQueue.map((item): TodayTask => ({
              workspace,
              assignment: {
                id: item.taskId,
                stageName: `${t('workspace.myWorkHub.bucket.toReview')} · ${item.stageName}`,
                seriesTitle: item.seriesTitle,
                chapterNumber: item.chapterNumber,
                scopeLabel: pages([item.pageNumber]),
                dueDate: null,
              },
            })),
          ];
        });
        setTodayError(false);
        setTodayTasks(sortByDue(tasks));
      })
      .catch(() => active && setTodayError(true));
    return () => {
      active = false;
    };
  }, [workspaces, isAdmin, t]);

  const handleOpenCreate = async () => {
    if (isAdmin) {
      await confirm({
        title: t('workspace.notices.adminTitle'),
        description: t('workspace.adminNotice'),
        confirmText: t('workspace.shelf.understood'),
        cancelText: t('common.actions.close'),
        variant: 'warning',
      });
      return;
    }
    if (!currentUser?.canCreateStudio) {
      const goToPackage = await confirm({
        title: t('workspace.shelf.openOwn.title'),
        description: t('workspace.shelf.openOwn.notice'),
        confirmText: t('workspace.shelf.openOwn.cta'),
        cancelText: t('common.actions.close'),
        variant: 'warning',
      });
      if (goToPackage) navigate('/catalog/pricing');
      return;
    }
    if (onCreateWorkspace) {
      onCreateWorkspace();
    } else {
      setIsModalOpen(true);
    }
  };

  const roleLabel = (role?: WorkspaceRole | null) => {
    const key = `workspace.shelf.role.${(role || 'member').toLowerCase()}`;
    const translated = t(key);
    return translated !== key ? translated : role || t('workspace.shelf.role.member');
  };

  const timeAgo = (dateString: string) => {
    const diffDays = Math.floor((now - new Date(dateString).getTime()) / 86400000);
    if (diffDays <= 0) return t('workspace.today');
    if (diffDays === 1) return t('workspace.yesterday');
    return t('workspace.daysAgo', { count: diffDays });
  };

  const canManageCover = (ws: WorkspaceDto) => {
    if (isAdmin) return false;
    const role = (ws.currentUserRole || '').toString().toUpperCase();
    return ws.isOwner || role === 'PRODUCER' || role === '0';
  };

  const recent = recentWorkspaceId ? workspaces.find((w) => w.id === recentWorkspaceId) : null;

  // Thống kê số lượng thực tế
  const ownedCount = workspaces.filter((w) => w.isOwner).length;
  const pendingTotal = workspaces.reduce((n, w) => n + (w.pendingTasks ?? 0), 0);
  const reviewTotal = workspaces.reduce((n, w) => n + (w.pendingEditorReviews ?? 0), 0);
  // Khi bạn sở hữu mọi studio, câu tóm tắt chỉ lặp lại con số ở tiêu đề nên bỏ đi
  const summary =
    ownedCount === workspaces.length
      ? null
      : ownedCount === 0
        ? t('workspace.shelf.summary.noneOwned', { count: workspaces.length })
        : t('workspace.shelf.summary.mixed', { count: workspaces.length, owned: ownedCount });

  // Phân tích vai trò thực tế từ danh sách workspaces
  const roleCounts = useMemo(() => {
    const counts = {
      all: workspaces.length,
      producer: 0,
      editor: 0,
      artist: 0,
      writer: 0,
      letterer: 0,
    };
    for (const ws of workspaces) {
      const isProd = ws.isOwner || String(ws.currentUserRole || '').toUpperCase() === 'PRODUCER';
      if (isProd) {
        counts.producer += 1;
      } else {
        const role = String(ws.currentUserRole || '').toUpperCase();
        if (role === 'EDITOR') counts.editor += 1;
        else if (role === 'ARTIST') counts.artist += 1;
        else if (role === 'WRITER') counts.writer += 1;
        else if (role === 'LETTERER') counts.letterer += 1;
      }
    }
    return counts;
  }, [workspaces]);

  // Bộ lọc theo vai trò: chỉ hiển thị khi người dùng có từ 2 vai trò khác nhau trở lên trên các Studio
  const [selectedRoleFilter, setSelectedRoleFilter] = useState<string>('all');
  const roleFilters = useMemo(() => {
    const list: Array<{ id: string; label: string; count: number }> = [
      {
        id: 'all',
        label: t('workspace.studioHub.directory.filterAll', { count: roleCounts.all }),
        count: roleCounts.all,
      },
    ];
    if (roleCounts.producer > 0) {
      list.push({
        id: 'Producer',
        label: t('workspace.studioHub.directory.filterProducer', { count: roleCounts.producer }),
        count: roleCounts.producer,
      });
    }
    if (roleCounts.editor > 0) {
      list.push({
        id: 'Editor',
        label: t('workspace.studioHub.directory.filterEditor', { count: roleCounts.editor }),
        count: roleCounts.editor,
      });
    }
    if (roleCounts.artist > 0) {
      list.push({
        id: 'Artist',
        label: t('workspace.studioHub.directory.filterArtist', { count: roleCounts.artist }),
        count: roleCounts.artist,
      });
    }
    if (roleCounts.writer > 0) {
      list.push({
        id: 'Writer',
        label: t('workspace.studioHub.directory.filterWriter', { count: roleCounts.writer }),
        count: roleCounts.writer,
      });
    }
    if (roleCounts.letterer > 0) {
      list.push({
        id: 'Letterer',
        label: t('workspace.studioHub.directory.filterLetterer', { count: roleCounts.letterer }),
        count: roleCounts.letterer,
      });
    }
    return list;
  }, [roleCounts, t]);

  // roleFilters[0] là "All", nên chỉ khi có >= 2 vai trò thực tế (length > 2) bộ lọc mới có tác dụng lọc
  const showFilter = roleFilters.length > 2;

  const filteredByRole = useMemo(() => {
    if (!showFilter || selectedRoleFilter === 'all') return workspaces;
    if (selectedRoleFilter === 'Producer') {
      return workspaces.filter(
        (w) => w.isOwner || String(w.currentUserRole || '').toUpperCase() === 'PRODUCER',
      );
    }
    if (selectedRoleFilter === 'Editor') {
      return workspaces.filter((w) => String(w.currentUserRole || '').toUpperCase() === 'EDITOR');
    }
    if (selectedRoleFilter === 'Artist') {
      return workspaces.filter((w) => String(w.currentUserRole || '').toUpperCase() === 'ARTIST');
    }
    if (selectedRoleFilter === 'Writer') {
      return workspaces.filter((w) => String(w.currentUserRole || '').toUpperCase() === 'WRITER');
    }
    if (selectedRoleFilter === 'Letterer') {
      return workspaces.filter((w) => String(w.currentUserRole || '').toUpperCase() === 'LETTERER');
    }
    return workspaces;
  }, [workspaces, selectedRoleFilter, showFilter]);

  // Tìm kiếm Studio
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'created' | 'recent' | 'name'>('created');
  const q = query.trim().toLowerCase();
  const searched = useMemo(() => {
    if (!q) return filteredByRole;
    return filteredByRole.filter(
      (w) =>
        w.name.toLowerCase().includes(q) ||
        (w.ownerName || '').toLowerCase().includes(q) ||
        (w.description || '').toLowerCase().includes(q),
    );
  }, [filteredByRole, q]);

  const activityTime = (w: WorkspaceDto) => new Date(w.lastActivityAt || w.createdAt).getTime();
  const visibleWorkspaces = useMemo(() => {
    if (sort === 'created') return searched;
    return [...searched].sort((a, b) =>
      sort === 'name'
        ? a.name.localeCompare(b.name, lang === 'en' ? 'en' : 'vi')
        : activityTime(b) - activityTime(a),
    );
  }, [searched, sort, lang]);

  // DESIGN_RULES §4.8.4: tối đa 1 thẻ nổi bật (studio gần nhất > studio có việc chờ > studio duy nhất)
  const featuredWorkspaceId = useMemo(() => {
    if (recentWorkspaceId && visibleWorkspaces.some((w) => w.id === recentWorkspaceId)) {
      return recentWorkspaceId;
    }
    const withUrgentOrPending = visibleWorkspaces.find(
      (w) => (w.pendingTasks ?? 0) > 0 || (w.pendingEditorReviews ?? 0) > 0,
    );
    if (withUrgentOrPending) return withUrgentOrPending.id;
    return visibleWorkspaces.length === 1 ? (visibleWorkspaces[0]?.id ?? null) : null;
  }, [visibleWorkspaces, recentWorkspaceId]);

  const createButton = (
    <button
      type='button'
      onClick={handleOpenCreate}
      className='focus-ring bg-orange-600 hover:bg-orange-700 text-white font-semibold px-4 py-2.5 rounded-xl text-xs transition-colors cursor-pointer flex items-center gap-2 shadow-xs shrink-0'
    >
      <Plus className='w-4 h-4' aria-hidden='true' />
      <span>{t('workspace.shelf.create')}</span>
    </button>
  );

  // Tông màu cố định theo id (không ngẫu nhiên) để mỗi studio / thành viên có màu riêng
  const studioTone = (key: string) => {
    let h = 0;
    for (let i = 0; i < key.length; i += 1) h = (h * 31 + key.charCodeAt(i)) >>> 0;
    return h % 8;
  };
  const studioTones = useMemo(() => studioToneMap(workspaces.map((w) => w.id)), [workspaces]);
  const dateFormat = useMemo(() => new Intl.DateTimeFormat(lang, { dateStyle: 'medium' }), [lang]);
  // Mọi studio được mời đều cùng một chủ → bỏ dòng "Được mời bởi …" lặp lại trên từng thẻ
  const singleInviter = useMemo(() => {
    const owners = new Set(workspaces.filter((w) => !w.isOwner).map((w) => w.ownerName || ''));
    return owners.size <= 1;
  }, [workspaces]);
  const duplicateNames = useMemo(() => {
    const seen = new Map<string, number>();
    for (const w of workspaces) {
      const k = w.name.trim().toLowerCase();
      seen.set(k, (seen.get(k) ?? 0) + 1);
    }
    return new Set([...seen].filter(([, n]) => n > 1).map(([k]) => k));
  }, [workspaces]);
  // Banner: studio vừa vào; chưa có thì studio đang có việc chờ (khi có từ 2 studio)
  const heroWorkspace =
    recent ??
    (workspaces.length > 1 && featuredWorkspaceId
      ? (workspaces.find((w) => w.id === featuredWorkspaceId) ?? null)
      : null);

  // Bìa studio: ảnh bìa riêng > dải bìa series (như kệ truyện bên Reader) > poster monogram theo tông riêng
  const studioArt = (ws: WorkspaceDto, size: 'tile' | 'hero' = 'tile') => {
    // Chưa có ảnh nào (hoặc ảnh tải lỗi): nền screentone kiểu manga (cố định theo id) + tên studio như logo tựa truyện
    const toneArt = (
      <div
        className={`ws-tone-art ws-tone-${studioTones.get(ws.id) ?? studioTone(ws.id)} ws-pattern-${studioTone(`${ws.id}#pattern`) % 4}${size === 'hero' ? ' ws-tone-art-hero' : ''}`}
        aria-hidden='true'
      >
        <span className='ws-tone-title' data-title={ws.name} data-len={toneTitleLength(ws.name)} />
      </div>
    );
    if (ws.coverUrl) {
      return (
        <AuthenticatedImage
          src={ws.coverUrl}
          alt=''
          loading={size === 'hero' ? 'eager' : 'lazy'}
          className='h-full w-full object-cover !bg-head-wash transition-transform duration-300 group-hover:scale-[1.03]'
          fallback={toneArt}
        />
      );
    }
    const covers = (ws.seriesPreviews || []).filter((s) => s.coverUrl).slice(0, 3);
    if (covers.length > 0) {
      return (
        <div className='ws-collage' aria-hidden='true'>
          {covers.map((s) => (
            <AuthenticatedImage
              key={s.id}
              src={s.coverUrl as string}
              alt=''
              loading={size === 'hero' ? 'eager' : 'lazy'}
              className='h-full w-full min-w-0 object-cover !bg-head-wash transition-transform duration-300 group-hover:scale-[1.03]'
              fallback={<ScreentoneCover id={s.id} title='' testId='ws-collage-fallback' />}
            />
          ))}
        </div>
      );
    }
    return toneArt;
  };

  const hasImage = (ws: WorkspaceDto) =>
    !!ws.coverUrl || (ws.seriesPreviews || []).some((s) => s.coverUrl);

  const roleKey = (ws: WorkspaceDto) =>
    ws.isOwner ? 'PRODUCER' : String(ws.currentUserRole || 'MEMBER').toUpperCase();

  const renderStudioCard = (ws: WorkspaceDto) => {
    const isCurrent = ws.id === recentWorkspaceId;
    const isFeatured = ws.id === featuredWorkspaceId;
    const isProducer = String(ws.currentUserRole || '').toUpperCase() === 'PRODUCER' || ws.isOwner;
    const isEditor = String(ws.currentUserRole || '').toUpperCase() === 'EDITOR';
    const mayManageCover = canManageCover(ws);

    const quota = ws.storageQuotaBytes || 0;
    const used = ws.usedStorageBytes || 0;
    const rawPercent = quota > 0 ? (used / quota) * 100 : 0;
    const storagePercent = quota > 0 ? Math.min(100, Math.max(0, Math.round(rawPercent))) : 0;
    const storagePercentLabel =
      quota <= 0 ? '—' : used > 0 && storagePercent === 0 ? '<1%' : `${storagePercent}%`;

    const ctaLabel = isEditor
      ? t('workspace.shelf.enterReview')
      : isProducer
        ? t('workspace.studioHub.directory.enterStudio')
        : t('workspace.shelf.enter');

    const pending = ws.pendingTasks ?? 0;
    const reviews = ws.pendingEditorReviews ?? 0;
    const waiting = (isEditor ? 0 : pending) + reviews;
    const descriptionText = ws.description?.trim();

    // Dòng phụ: người mời (chỉ khi có nhiều chủ studio) · tên trùng thì thêm ngày tạo · cập nhật
    const metaParts: string[] = [];
    // "Chủ Studio" đã có trên huy hiệu bìa nên không lặp lại ở đây
    if (!ws.isOwner && ws.ownerName && !singleInviter)
      metaParts.push(t('workspace.shelf.invitedBy', { name: ws.ownerName }));
    if (duplicateNames.has(ws.name.trim().toLowerCase())) {
      metaParts.push(
        t('workspace.shelf.createdOn', { date: dateFormat.format(new Date(ws.createdAt)) }),
      );
    }
    if (ws.lastActivityAt) {
      metaParts.push(t('workspace.shelf.updated', { days: timeAgo(ws.lastActivityAt) }));
    }

    const previews = ws.seriesPreviews || [];
    const moreSeries = (ws.seriesCount ?? previews.length) - Math.min(previews.length, 2);

    return (
      <article
        key={ws.id}
        aria-label={ws.name}
        data-role={ws.currentUserRole || 'Member'}
        data-title={ws.name.toLowerCase()}
        className='studio-dir-card group relative flex min-w-0 flex-col gap-2.5 transition-transform duration-200 hover:-translate-y-0.5 motion-reduce:transform-none'
      >
        <div className='relative'>
          <button
            type='button'
            onClick={() => onSelectWorkspace(ws)}
            aria-label={`${t('workspace.shelf.enter')}: ${ws.name}`}
            className={`focus-ring relative block aspect-[5/2] w-full cursor-pointer overflow-hidden rounded-xl border bg-head-wash shadow-xs transition-studio group-hover:shadow-md ${
              isFeatured
                ? 'border-orange-400 ring-2 ring-orange-200'
                : 'border-stone-200/80 group-hover:border-orange-300'
            }`}
          >
            {studioArt(ws)}
            {hasImage(ws) && <span className='ws-tile-scrim' aria-hidden='true' />}

            <span className='absolute left-2 top-2 flex flex-col items-start gap-1'>
              <span
                className={`ws-role-badge ws-role-${ws.isOwner ? 'owner' : roleKey(ws).toLowerCase()} inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-bold`}
              >
                {ws.isOwner ? (
                  <>
                    <Crown className='w-3 h-3' aria-hidden='true' />
                    {t('workspace.shelf.ownerBadge')}
                  </>
                ) : (
                  roleLabel(ws.currentUserRole)
                )}
              </span>
              {isCurrent && (
                <span className='rounded bg-studio-mint px-1.5 py-0.5 text-xs font-semibold text-paper-canvas'>
                  {t('workspace.studioHub.directory.currentStudio')}
                </span>
              )}
            </span>

            {waiting > 0 && (
              <span
                className={`absolute top-2 inline-flex items-center gap-1 rounded bg-amber-400 px-1.5 py-0.5 text-xs font-bold text-stone-900 tabular-nums ${
                  mayManageCover ? 'right-11' : 'right-2'
                }`}
                data-testid='ws-card-waiting'
              >
                <ListTodo className='w-3 h-3' aria-hidden='true' />
                {t('workspace.shelf.waitingBadge', { count: waiting })}
              </span>
            )}

            <span className='absolute bottom-2 left-2 inline-flex items-center gap-1 rounded bg-stone-900/80 px-1.5 py-0.5 text-xs font-semibold text-white tabular-nums'>
              <BookOpen className='w-3 h-3' aria-hidden='true' />
              {ws.seriesCount !== undefined && ws.seriesCount > 0
                ? t('workspace.shelf.series', { count: ws.seriesCount })
                : t('workspace.shelf.noSeries')}
            </span>
            <span className='absolute bottom-2 right-2 inline-flex items-center gap-1 rounded bg-stone-900/80 px-1.5 py-0.5 text-xs font-semibold text-white tabular-nums'>
              <Users className='w-3 h-3' aria-hidden='true' />
              {t('workspace.shelf.members', { count: ws.memberCount ?? 1 })}
            </span>
          </button>

          {mayManageCover && (
            <button
              type='button'
              onClick={() => setCoverModalWorkspace(ws)}
              title={t('workspace.shelf.changeCover')}
              aria-label={t('workspace.shelf.changeCover')}
              className='focus-ring absolute right-2 top-2 grid size-7 cursor-pointer place-items-center rounded-full bg-white/90 text-stone-700 opacity-0 shadow-xs transition-[color,opacity] hover:text-orange-600 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100'
            >
              <Camera className='w-3.5 h-3.5' aria-hidden='true' />
            </button>
          )}

          {/* Dung lượng: vạch mảnh sát đáy bìa, số liệu nằm cùng hàng series bên dưới */}
          {mayManageCover && quota > 0 && (
            <div
              className='pointer-events-none absolute inset-x-px bottom-px h-[3px] overflow-hidden rounded-b-xl bg-stone-900/10'
              role='progressbar'
              aria-label={t('workspace.shelf.storage')}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={storagePercent}
            >
              <div
                className={`h-full transition-all duration-500 ${
                  storagePercent >= 90
                    ? 'bg-rose-500'
                    : storagePercent >= 75
                      ? 'bg-amber-500'
                      : 'bg-orange-600'
                }`}
                style={{ width: `${storagePercent}%` }}
              />
            </div>
          )}
        </div>

        <div className='flex min-w-0 flex-1 flex-col gap-1.5 px-0.5'>
          {/* Tên và nhãn "Vào studio" ở chân card cũng mở studio khi bấm chuột; bàn phím và trình đọc
              màn hình dùng nút bìa phía trên (đã có tên "Vào studio: …"), nên chúng không nhận focus. */}
          <h3
            title={ws.name}
            onClick={() => onSelectWorkspace(ws)}
            className='line-clamp-1 cursor-pointer font-serif text-base font-bold leading-snug text-studio-ink transition-colors group-hover:text-studio-accent-hover'
          >
            {ws.name}
          </h3>

          {metaParts.length > 0 && (
            <p className='truncate text-xs text-stone-500'>{metaParts.join(' · ')}</p>
          )}

          {descriptionText && (
            <p className='line-clamp-2 text-xs leading-relaxed text-stone-600'>{descriptionText}</p>
          )}

          {(previews.length > 0 || (mayManageCover && quota > 0)) && (
            <div className='flex items-center gap-2 text-xs'>
              {previews.length > 0 && (
                <p
                  className='min-w-0 flex-1 truncate text-stone-600'
                  data-testid='ws-series-shelf'
                  title={previews.map((s) => s.title).join(', ')}
                >
                  <BookOpen
                    className='mr-1 inline w-3.5 h-3.5 align-[-2px] text-accent-dark'
                    aria-hidden='true'
                  />
                  {previews
                    .slice(0, 2)
                    .map((s) => s.title)
                    .join(', ')}
                  {moreSeries > 0 && (
                    <span className='ml-1 font-semibold text-stone-500 tabular-nums'>
                      +{moreSeries}
                    </span>
                  )}
                </p>
              )}
              {mayManageCover && quota > 0 && (
                <span
                  className='ml-auto inline-flex shrink-0 items-center gap-1 text-stone-500 tabular-nums'
                  data-testid='ws-card-storage'
                  title={t('workspace.studioHub.directory.storageLabel', {
                    used: formatBytes(used),
                    quota: formatBytes(quota),
                  })}
                >
                  <HardDrive className='w-3.5 h-3.5' aria-hidden='true' />
                  {formatBytes(used)} / {formatBytes(quota)}
                  <span className='font-mono font-semibold text-stone-600'>
                    · {storagePercentLabel}
                  </span>
                </span>
              )}
            </div>
          )}

          {(reviews > 0 || isEditor) && (
            <div className='flex flex-wrap items-center gap-1.5 pt-0.5'>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold tabular-nums ${
                  reviews > 0
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : 'border-stone-200 bg-stone-100 text-stone-600'
                }`}
              >
                <ShieldCheck className='w-3.5 h-3.5 shrink-0' aria-hidden='true' />
                {reviews > 0
                  ? t('workspace.shelf.pendingReviews', { count: reviews })
                  : t('workspace.shelf.noPendingReviews')}
              </span>
            </div>
          )}
          {pending > 0 && !isEditor && (
            <span className='sr-only'>
              {t('workspace.shelf.pendingForYou', { count: pending })}
            </span>
          )}

          <div className='mt-auto flex items-center justify-between gap-2 border-t border-stone-200/70 pt-2.5'>
            {ws.memberPreviews && ws.memberPreviews.length > 0 && (
              <div className='flex items-center -space-x-1.5'>
                {ws.memberPreviews.slice(0, 4).map((member) => (
                  <span
                    key={member.userId}
                    title={member.fullName}
                    className={`ws-avatar ws-tone-${studioTone(member.userId)} relative inline-block size-6 shrink-0 overflow-hidden rounded-full`}
                  >
                    <span className='flex h-full w-full items-center justify-center text-xs font-bold'>
                      {member.fullName.charAt(0).toUpperCase()}
                    </span>
                    {member.avatarUrl && (
                      <img
                        src={member.avatarUrl}
                        alt={member.fullName}
                        width={24}
                        height={24}
                        loading='lazy'
                        className='absolute inset-0 h-full w-full object-cover'
                        onError={(e) => e.currentTarget.remove()}
                      />
                    )}
                  </span>
                ))}
                {ws.memberCount > ws.memberPreviews.length && (
                  <span className='ws-avatar relative inline-flex size-6 items-center justify-center rounded-full bg-kraft text-xs font-bold text-kraft-ink tabular-nums'>
                    +{ws.memberCount - ws.memberPreviews.length}
                  </span>
                )}
              </div>
            )}
            <button
              type='button'
              tabIndex={-1}
              aria-hidden='true'
              onClick={() => onSelectWorkspace(ws)}
              data-testid={`ws-card-enter-${ws.id}`}
              className='ml-auto inline-flex shrink-0 cursor-pointer items-center gap-1 text-xs font-semibold text-studio-accent-hover hover:underline'
            >
              {ctaLabel}
              <ArrowRight
                className='w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none'
                aria-hidden='true'
              />
            </button>
          </div>
        </div>
      </article>
    );
  };

  // Banner nổi bật theo kiểu băng truyện của Reader: studio gần nhất, không có thì studio đang có việc chờ
  const studioHero = (ws: WorkspaceDto, isRecent: boolean) => {
    const isEditor = String(ws.currentUserRole || '').toUpperCase() === 'EDITOR';
    const eyebrow = isRecent
      ? t('workspace.shelf.hero.eyebrow')
      : t('workspace.shelf.hero.pendingEyebrow');
    return (
      <section aria-label={eyebrow} className='ws-hero'>
        {hasImage(ws) && (
          <div className='ws-hero-backdrop' aria-hidden='true'>
            {studioArt(ws, 'hero')}
          </div>
        )}
        <div className='ws-hero-scrim' aria-hidden='true' />
        <div className='ws-hero-inner'>
          <div className='ws-hero-art'>{studioArt(ws, 'hero')}</div>
          <div className='flex min-w-0 flex-col gap-2.5'>
            <span className='ws-hero-pill'>
              {isRecent ? (
                <Clock className='w-3.5 h-3.5' aria-hidden='true' />
              ) : (
                <ListTodo className='w-3.5 h-3.5' aria-hidden='true' />
              )}
              {eyebrow}
            </span>
            <h2 className='ws-hero-title'>{ws.name}</h2>
            <div className='flex flex-wrap items-center gap-2 text-xs text-[#d6d0c7]'>
              <span className='ws-hero-tag'>
                {ws.isOwner ? t('workspace.shelf.ownerBadge') : roleLabel(ws.currentUserRole)}
              </span>
              <span className='ws-hero-tag'>
                {ws.seriesCount
                  ? t('workspace.shelf.series', { count: ws.seriesCount })
                  : t('workspace.shelf.noSeries')}
              </span>
              <span className='ws-hero-tag'>
                {t('workspace.shelf.members', { count: ws.memberCount ?? 1 })}
              </span>
              {!ws.isOwner && ws.ownerName && (
                <span>{t('workspace.shelf.invitedBy', { name: ws.ownerName })}</span>
              )}
            </div>
            <p className='line-clamp-2 max-w-2xl text-sm leading-relaxed text-[#d6d0c7]'>
              {ws.description?.trim() || t('workspace.shelf.hero.noDescription')}
            </p>
            <div className='mt-1 flex flex-wrap items-center gap-3'>
              <button type='button' onClick={() => onSelectWorkspace(ws)} className='ws-hero-cta'>
                {isRecent ? t('workspace.shelf.continue') : t('workspace.shelf.hero.openStudio')}
                <ArrowRight className='w-4 h-4' aria-hidden='true' />
              </button>
              {(ws.pendingTasks ?? 0) > 0 && !isEditor && (
                <span className='inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300'>
                  <ListTodo className='w-3.5 h-3.5' aria-hidden='true' />
                  {t('workspace.shelf.pendingForYou', { count: ws.pendingTasks ?? 0 })}
                </span>
              )}
              {(ws.pendingEditorReviews ?? 0) > 0 && (
                <span className='inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300'>
                  <ShieldCheck className='w-3.5 h-3.5' aria-hidden='true' />
                  {t('workspace.shelf.pendingReviews', { count: ws.pendingEditorReviews ?? 0 })}
                </span>
              )}
            </div>
          </div>
        </div>
      </section>
    );
  };

  const createCard = (
    <button
      key='create-studio'
      type='button'
      onClick={handleOpenCreate}
      className='focus-ring group flex min-w-0 cursor-pointer flex-col gap-2.5 text-left'
    >
      <span className='flex aspect-[16/10] w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-head-line bg-head-wash/40 transition-studio group-hover:border-orange-400 group-hover:bg-head-wash'>
        <span className='grid size-11 place-items-center rounded-full bg-accent-soft text-accent-dark transition-studio-transform group-hover:scale-105'>
          <Plus className='w-5 h-5' aria-hidden='true' />
        </span>
        <span className='text-xs font-semibold text-accent-dark'>
          {t('workspace.studioHub.directory.startSetup')}
        </span>
      </span>
      <span className='block px-0.5'>
        <span className='block font-serif text-base font-bold text-stone-900 group-hover:text-studio-accent-hover'>
          {t('workspace.studioHub.directory.createNewCard')}
        </span>
        <span className='mt-0.5 block text-xs leading-relaxed text-stone-500'>
          {t('workspace.studioHub.directory.createNewDesc')}
        </span>
      </span>
    </button>
  );

  // Thành viên chưa có quyền tạo Studio: lối mua gói Mở Studio ngay trong sảnh (D12)
  const openOwnCard = (
    <div
      key='open-own-studio'
      className='flex min-w-0 flex-col gap-2.5'
      data-testid='open-own-studio-card'
    >
      <div className='flex aspect-[16/10] w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-head-line bg-head-wash/40'>
        <span className='grid size-11 place-items-center rounded-full bg-accent-soft text-accent-dark'>
          <Crown className='w-5 h-5' aria-hidden='true' />
        </span>
        <button
          type='button'
          onClick={() => navigate('/catalog/pricing')}
          className='focus-ring cursor-pointer rounded-full bg-orange-600 px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-orange-700'
        >
          {t('workspace.shelf.openOwn.cta')}
        </button>
      </div>
      <div className='px-0.5'>
        <h3 className='font-serif text-base font-bold text-stone-900'>
          {t('workspace.shelf.openOwn.title')}
        </h3>
        <p className='mt-0.5 text-xs leading-relaxed text-stone-500'>
          {t('workspace.shelf.openOwn.desc')}
        </p>
      </div>
    </div>
  );

  const hasTaskAside = todayTasks.length > 0 || todayError;
  const studioGridClass = hasTaskAside
    ? 'grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 xl:grid-cols-3 items-start'
    : 'grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 items-start';

  const ownedVisible = visibleWorkspaces.filter((w) => w.isOwner);
  const joinedVisible = visibleWorkspaces.filter((w) => !w.isOwner);
  const trailingCard = canCreate ? createCard : !isAdmin ? openOwnCard : null;

  // Tiêu đề khu theo kiểu Reader: serif lớn, gạch chân mảnh, đếm số bên dưới
  const groupHeader = (
    id: string,
    title: string,
    hint: string,
    count: number,
    action?: React.ReactNode,
  ) => (
    <div className='mb-4 flex flex-wrap items-end justify-between gap-2 border-b border-stone-200/80 pb-2'>
      <div className='min-w-0'>
        <h2 id={`dir-group-${id}`} className='font-serif text-xl font-bold text-stone-900'>
          {title}
        </h2>
        <p className='mt-0.5 text-xs text-stone-500'>
          {t('workspace.shelf.count', { count })} · {hint}
        </p>
      </div>
      {action}
    </div>
  );

  const renderGroups = () => {
    if (ownedVisible.length === 0 || joinedVisible.length === 0) {
      return (
        <div id='dir-studio-grid' className={studioGridClass}>
          {visibleWorkspaces.map(renderStudioCard)}
          {trailingCard}
        </div>
      );
    }
    const groups = [
      {
        id: 'owned',
        title: t('workspace.shelf.groups.owned'),
        hint: t('workspace.shelf.groups.ownedHint'),
        items: ownedVisible,
        extra: canCreate ? createCard : null,
      },
      {
        id: 'joined',
        title: t('workspace.shelf.groups.joined'),
        hint: t('workspace.shelf.groups.joinedHint'),
        items: joinedVisible,
        extra: null,
      },
    ];
    return (
      <div id='dir-studio-grid' className='flex flex-col gap-10'>
        {groups.map((g) => (
          <section key={g.id} aria-labelledby={`dir-group-${g.id}`}>
            {groupHeader(
              g.id,
              g.title,
              g.hint,
              g.items.length,
              g.id === 'owned' && canCreate ? (
                <button
                  type='button'
                  onClick={() => navigate('/workspaces/resources')}
                  className='focus-ring inline-flex items-center gap-1 rounded text-xs font-semibold text-studio-accent-hover hover:underline cursor-pointer'
                >
                  <HardDrive className='w-3.5 h-3.5' aria-hidden='true' />
                  {t('workspace.shelf.groups.manageResources')}
                </button>
              ) : undefined,
            )}
            <div className={studioGridClass}>
              {g.items.map(renderStudioCard)}
              {g.extra}
            </div>
          </section>
        ))}
      </div>
    );
  };

  return (
    <div className='min-h-screen flex flex-col font-sans bg-[#FAF9F5] text-stone-900'>
      <StudioDirectoryHeader currentUser={currentUser} onLogout={onLogout} />

      {/* 2. MAIN DIRECTORY CONTENT */}
      <main className='w-full flex-1 bg-[#FAF9F5]'>
        <PageContainer className='py-6 md:py-8 flex flex-col gap-6 max-w-[1840px] mx-auto'>
          {/* Admin Role Limitation Notice */}
          {isAdmin && (
            <LucianInlineAlert
              type='info'
              title={t('workspace.notices.adminBadge')}
              description={t('workspace.shelf.adminRestrictionDesc')}
              dismissible={true}
            />
          )}

          {loading ? (
            <div aria-busy='true' className='space-y-6'>
              <span className='sr-only'>{t('workspace.loading')}</span>
              <div className='border-b border-head-line pb-4 space-y-2 animate-pulse'>
                <div className='h-3 w-24 rounded bg-stone-200/70' />
                <div className='h-7 w-64 rounded bg-stone-200/70' />
                <div className='h-4 w-80 rounded bg-stone-200/70' />
              </div>
              <div className='grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6'>
                {[0, 1, 2].map((i) => (
                  <Card key={i} className='animate-pulse'>
                    <div className='h-14 bg-head-wash border-b border-head-line' />
                    <CardBody className='space-y-3'>
                      <div className='h-16 rounded-xl bg-stone-200/70' />
                      <div className='h-8 rounded-lg bg-stone-200/70' />
                    </CardBody>
                  </Card>
                ))}
              </div>
            </div>
          ) : loadError ? (
            <Alert tone='danger' className='max-w-md mx-auto mt-10 text-center'>
              <AlertCircle className='w-6 h-6 text-rose-600 mx-auto mb-3' aria-hidden='true' />
              <p className='text-xs text-stone-900 mb-4'>{t('workspace.shelf.loadError')}</p>
              <button
                type='button'
                onClick={fetchWorkspaces}
                className='focus-ring bg-orange-600 hover:bg-orange-700 text-white inline-flex items-center gap-2 h-9 px-4 text-xs font-semibold rounded-lg transition-colors cursor-pointer'
              >
                <RotateCw className='w-4 h-4' aria-hidden='true' />
                {t('workspace.shelf.retry')}
              </button>
            </Alert>
          ) : workspaces.length === 0 ? (
            /* Empty State */
            <>
              {invitations.length > 0 && (
                <PendingInvitations
                  invitations={invitations}
                  busyId={inviteBusyId}
                  error={inviteError}
                  t={t}
                  roleLabel={(r) => roleLabel(normalizeWorkspaceRole(r))}
                  timeAgo={timeAgo}
                  onAccept={(inv) => void handleAcceptInvitation(inv)}
                  onReject={(inv) => void handleRejectInvitation(inv)}
                />
              )}
              <div className='mt-4 bg-head-wash/60 border-2 border-dashed border-head-line rounded-2xl p-10 flex flex-col sm:flex-row items-center gap-8 text-center sm:text-left'>
                <BlankPageSketch />
                <div className='flex-1'>
                  <h1 className='text-2xl font-serif font-bold text-stone-900 mb-2 tracking-tight'>
                    {t('workspace.emptyTitle')}
                  </h1>
                  <p className='text-sm text-stone-600 leading-relaxed max-w-prose'>
                    {canCreate
                      ? t('workspace.shelf.emptyCreate')
                      : t('workspace.shelf.emptyInvite')}
                  </p>
                </div>
                {canCreate && createButton}
                {!canCreate && !isAdmin && (
                  <button
                    type='button'
                    onClick={() => navigate('/catalog/pricing')}
                    className='focus-ring bg-white hover:bg-orange-50 border border-stone-200 text-stone-800 font-semibold px-4 py-2.5 rounded-xl text-xs transition-colors cursor-pointer inline-flex items-center gap-2 shrink-0'
                  >
                    <Crown className='w-4 h-4 text-accent-dark' aria-hidden='true' />
                    {t('workspace.shelf.openOwn.cta')}
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              {/* PAGE HEADER (§4.8.2 — directly on paper background, no hollow wrapper card) */}
              <PageHeader
                icon={<Building2 className='w-5 h-5' aria-hidden='true' />}
                eyebrow={t('workspace.shelf.hubBadge')}
                title={
                  <span className='inline-flex flex-wrap items-center gap-2.5'>
                    <span>{t('workspace.shelf.title')}</span>
                    <span
                      id='dir-total-badge'
                      className='px-2.5 py-0.5 rounded-full bg-kraft text-kraft-ink font-sans font-semibold text-xs tabular-nums'
                    >
                      {t('workspace.shelf.count', { count: workspaces.length })}
                    </span>
                  </span>
                }
                description={
                  <div className='flex flex-wrap items-center gap-x-3 gap-y-1.5'>
                    {summary && (
                      <p
                        className='text-stone-600 text-sm leading-relaxed'
                        data-testid='ws-summary'
                      >
                        {summary}
                      </p>
                    )}
                    {(pendingTotal > 0 || reviewTotal > 0) && (
                      <div className='flex flex-wrap items-center gap-2'>
                        {pendingTotal > 0 && (
                          <span
                            className='inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold tabular-nums'
                            data-testid='ws-chip-pending'
                          >
                            <ListTodo className='w-3.5 h-3.5' aria-hidden='true' />
                            {t('workspace.shelf.pendingForYou', { count: pendingTotal })}
                          </span>
                        )}
                        {reviewTotal > 0 && (
                          <span
                            className='inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold tabular-nums'
                            data-testid='ws-chip-reviews'
                          >
                            <ShieldCheck className='w-3.5 h-3.5' aria-hidden='true' />
                            {t('workspace.shelf.pendingReviews', { count: reviewTotal })}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                }
                actions={
                  <div className='flex items-center gap-2 shrink-0'>
                    {/* UIQ-11q: việc xuyên mọi Studio */}
                    <button
                      type='button'
                      onClick={() => navigate('/my-work')}
                      data-testid='open-my-work-hub'
                      className='focus-ring bg-white hover:bg-orange-50 border border-stone-200 text-stone-800 font-semibold px-4 py-2 rounded-lg text-xs transition-colors cursor-pointer'
                    >
                      {t('workspace.myWorkHub.openMyWork')}
                    </button>
                    {canCreate && (
                      <button
                        type='button'
                        onClick={() => navigate('/workspaces/resources')}
                        data-testid='open-studio-resources'
                        className='focus-ring bg-white hover:bg-orange-50 border border-stone-200 text-stone-800 font-semibold px-4 py-2 rounded-lg text-xs transition-colors cursor-pointer inline-flex items-center gap-1.5'
                      >
                        <HardDrive className='w-4 h-4' aria-hidden='true' />
                        <span>{t('workspace.shelf.groups.manageResources')}</span>
                      </button>
                    )}
                    {canCreate && (
                      <button
                        type='button'
                        onClick={handleOpenCreate}
                        className='focus-ring bg-orange-600 hover:bg-orange-700 text-white font-semibold px-4 py-2 rounded-lg text-xs transition-colors cursor-pointer inline-flex items-center gap-1.5 shadow-xs'
                      >
                        <Plus className='w-4 h-4' aria-hidden='true' />
                        <span>{t('workspace.studioHub.directory.createStudioBtn')}</span>
                      </button>
                    )}
                  </div>
                }
              />

              {/* Banner studio gần nhất (thay dải "Truy cập gần đây") */}
              {heroWorkspace && studioHero(heroWorkspace, heroWorkspace === recent)}

              {/* Pending Studio Invitations Banner */}
              {invitations.length > 0 && (
                <PendingInvitations
                  invitations={invitations}
                  busyId={inviteBusyId}
                  error={inviteError}
                  t={t}
                  roleLabel={(r) => roleLabel(normalizeWorkspaceRole(r))}
                  timeAgo={timeAgo}
                  onAccept={(inv) => void handleAcceptInvitation(inv)}
                  onReject={(inv) => void handleRejectInvitation(inv)}
                />
              )}

              {/* Lưới studio bên trái, "Việc của bạn" thành cột bên phải (như cột Xếp hạng của Reader) */}
              <div
                className={
                  hasTaskAside ? 'grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start' : ''
                }
              >
                <div className='flex min-w-0 flex-col gap-6'>
                  {/* TOOLBAR (kiểu thanh tab của Reader): lọc vai trò hoặc tiêu đề + ô tìm kiếm dạng pill */}
                  <div className='sticky top-16 z-20 -mx-1 -mt-2 flex flex-col gap-2.5 border-b border-stone-200/70 bg-[#FAF9F5] px-1 py-2.5 xl:flex-row xl:items-center xl:justify-between'>
                    {showFilter ? (
                      <div
                        className='flex min-w-0 flex-wrap items-center gap-1.5'
                        role='group'
                        aria-label={t('workspace.studioHub.directory.filterRoleLabel')}
                      >
                        <span className='mr-1 shrink-0 text-xs font-semibold text-stone-500'>
                          {t('workspace.studioHub.directory.filterRoleLabel')}
                        </span>
                        {roleFilters.map((pill) => {
                          const isActive = selectedRoleFilter === pill.id;
                          return (
                            <button
                              key={pill.id}
                              type='button'
                              onClick={() => setSelectedRoleFilter(pill.id)}
                              aria-pressed={isActive}
                              className={`focus-ring dir-role-pill shrink-0 cursor-pointer rounded-full border px-3 py-1.5 text-xs transition-colors tabular-nums ${
                                isActive
                                  ? pill.id === 'all'
                                    ? 'border-stone-900 bg-stone-900 font-semibold text-white'
                                    : `ws-role-badge ws-role-${pill.id.toLowerCase()} border-transparent font-semibold`
                                  : 'border-stone-200 bg-studio-paper-warm font-medium text-stone-600 hover:border-orange-300 hover:text-stone-900'
                              }`}
                            >
                              {pill.label}
                            </button>
                          );
                        })}
                      </div>
                    ) : null}

                    <div
                      className={`flex w-full items-center gap-2 ${showFilter ? 'xl:ml-auto xl:w-auto' : ''}`}
                    >
                      <div className={`relative flex-1 ${showFilter ? 'xl:w-80' : 'max-w-md'}`}>
                        <Search
                          className='pointer-events-none absolute left-3 top-1/2 w-4 h-4 -translate-y-1/2 text-stone-400'
                          aria-hidden='true'
                        />
                        <input
                          id='dir-search-input'
                          type='search'
                          role='searchbox'
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                          placeholder={t('workspace.studioHub.directory.searchPlaceholder')}
                          aria-label={t('workspace.studioHub.directory.searchPlaceholder')}
                          className='w-full rounded-full border border-studio-line-soft bg-studio-paper-warm py-2 pl-9 pr-8 text-xs placeholder:text-studio-ink-faint focus:border-studio-accent focus:outline-none focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:outline-offset-2'
                        />
                        {query && (
                          <button
                            type='button'
                            onClick={() => setQuery('')}
                            aria-label={t('workspace.portal.clearSearch')}
                            className='focus-ring absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded-full p-1 text-stone-400 hover:text-stone-700'
                          >
                            <X className='w-3.5 h-3.5' aria-hidden='true' />
                          </button>
                        )}
                      </div>
                      {workspaces.length >= 6 && (
                        <div className='relative shrink-0'>
                          <select
                            value={sort}
                            onChange={(e) => setSort(e.target.value as typeof sort)}
                            aria-label={t('workspace.shelf.search.sort')}
                            className='cursor-pointer appearance-none rounded-full border border-studio-line-soft bg-studio-paper-warm py-2 pl-3 pr-7 text-xs font-medium text-stone-700 focus:border-studio-accent focus:outline-none'
                          >
                            <option value='created'>{t('workspace.shelf.search.created')}</option>
                            <option value='name'>{t('workspace.shelf.search.name')}</option>
                            <option value='recent'>{t('workspace.shelf.search.recent')}</option>
                          </select>
                          <ArrowUpDown
                            className='pointer-events-none absolute right-2.5 top-1/2 w-3 h-3 -translate-y-1/2 text-stone-400'
                            aria-hidden='true'
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {q && visibleWorkspaces.length === 0 && (
                    <div className='border-2 border-dashed border-head-line bg-head-wash/60 rounded-xl p-8 flex flex-col items-center justify-center gap-2 text-center'>
                      <Search className='w-6 h-6 text-accent-dark' aria-hidden='true' />
                      <p className='text-sm font-medium text-stone-800'>
                        {t('workspace.shelf.search.empty', { query: query.trim() })}
                      </p>
                    </div>
                  )}

                  {/* STUDIO DIRECTORY GRID: Studio của tôi / Studio tôi tham gia (D12) */}
                  {renderGroups()}
                </div>

                {hasTaskAside && (
                  <div className='lg:sticky lg:top-20'>
                    <TodayTasks
                      compact
                      tasks={todayTasks.slice(0, 6)}
                      total={todayTasks.length}
                      error={todayError}
                      now={now}
                      t={t}
                      onOpen={onSelectWorkspace}
                    />
                  </div>
                )}
              </div>
            </>
          )}
        </PageContainer>
      </main>

      {/* Modals */}
      {isModalOpen && (
        <CreateWorkspaceModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          onSuccess={(created) => {
            fetchWorkspaces();
            onSelectWorkspace(created);
          }}
        />
      )}

      {coverModalWorkspace && (
        <WorkspaceCoverPickerDialog
          workspace={coverModalWorkspace}
          isOpen={Boolean(coverModalWorkspace)}
          onClose={() => setCoverModalWorkspace(null)}
          onSuccess={(newUrl) => {
            setWorkspaces((prev) =>
              prev.map((w) => (w.id === coverModalWorkspace.id ? { ...w, coverUrl: newUrl } : w)),
            );
          }}
        />
      )}
    </div>
  );
};
