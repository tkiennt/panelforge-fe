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
  LayoutGrid,
  List,
} from 'lucide-react';
import { assignmentService } from '@/services/assignment.service';
import { formatBytes } from './studio-overview/formatters';
import { PendingInvitations, type PendingInvitation } from './WorkspaceShelfSections';
import { flattenMyWork } from './myWorkItems';
import { formatWorkDeadline, workDeadlineBucket, workStageLabel } from '@/shared/lib/workDisplay';
import { Alert, Badge, Card, CardBody, PageHeader } from '@/shared/ui';
import { sortByDue, type TodayTask } from './workspaceShelfTasks';
import { studioToneMap, toneTitleLength } from './studio-overview/studioTones';
import { WorkspaceDto, WorkspaceRole, normalizeWorkspaceRole } from '@/types';
import { workspaceService } from '@/services/workspace.service';
import { CreateWorkspaceModal } from '@/roles/producer/modals/CreateWorkspaceModal';
import { PageContainer } from '@/shared/components/PageContainer';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { ScreentoneCover } from './studio-overview/ScreentoneCover';
import { useTranslation } from '@/lib/i18n';
import { WorkspaceCoverPickerDialog } from '@/shared/components/WorkspaceCoverPickerDialog';
import { useConfirm } from '@/shared/context/ConfirmContext';
import { LucianInlineAlert } from '@/shared/components/lucian';
import { BlankPageSketch } from '@/shared/components/BlankPageSketch';
import { StudioChapterProgress } from './StudioChapterProgress';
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
  /** Studio the user last entered (from the app's activeWorkspace), if any. */
  recentWorkspaceId?: string | null;
}

export const WorkspaceListView: React.FC<WorkspaceListViewProps> = ({
  onSelectWorkspace,
  onCreateWorkspace,
  currentUser,
  recentWorkspaceId,
}) => {
  const confirm = useConfirm();
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const [loadedWorkspaces, setWorkspaces] = useState<WorkspaceDto[]>([]);
  const [personalCounts, setPersonalCounts] = useState<Record<
    string,
    { tasks: number; reviews: number }
  > | null>(null);
  const workspaces = useMemo(
    () =>
      !personalCounts
        ? loadedWorkspaces
        : loadedWorkspaces.map((workspace) => ({
            ...workspace,
            pendingTasks: personalCounts[workspace.id]?.tasks ?? 0,
            pendingEditorReviews: personalCounts[workspace.id]?.reviews ?? 0,
          })),
    [loadedWorkspaces, personalCounts],
  );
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
        pendingEditorReviews:
          normalizeWorkspaceRole(ws.currentUserRole) === 'EDITOR'
            ? ((ws as Partial<WorkspaceDto>).pendingEditorReviews ?? 0)
            : 0,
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
    if (isAdmin || loadedWorkspaces.length === 0) {
      setTodayTasks([]);
      setTodayError(false);
      setPersonalCounts(null);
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
        const byId = new Map(loadedWorkspaces.map((w) => [w.id, w]));
        const counts: Record<string, { tasks: number; reviews: number }> = {};
        const tasks = flattenMyWork(studios).flatMap((item): TodayTask[] => {
          const workspace = byId.get(item.workspaceId);
          if (!workspace) return [];
          const count = (counts[item.workspaceId] ??= { tasks: 0, reviews: 0 });
          const review = item.bucket === 'toReview';
          if (review) count.reviews++;
          else count.tasks++;
          return [
            {
              workspace,
              assignment: {
                id: item.key,
                stageName: item.bibleCell
                  ? `Bible · ${item.bibleCell.entryName ?? ''}${item.bibleCell.stageName ? ` (${item.bibleCell.stageName})` : ''}`
                  : review
                    ? `${t('workspace.myWorkHub.bucket.toReview')} · ${workStageLabel(item.stageName)}`
                    : workStageLabel(item.stageName),
                seriesTitle: item.seriesTitle,
                chapterNumber: item.bibleCell ? 0 : item.chapterNumber,
                scopeLabel: pages(item.pages),
                brief: item.brief,
                dueDate: item.dueDate,
                seriesId: item.seriesId,
                chapterId: item.chapterId,
                href: item.href,
                reworkCount: item.reworkCount,
                startableCount: item.startableCount,
                outdatedCount: item.outdatedCount,
                pageCount: item.pages.length,
                note: item.note,
                isUrgent: item.isOverdue || Boolean(item.reworkCount || item.outdatedCount),
              },
            },
          ];
        });
        setPersonalCounts(counts);
        setTodayError(false);
        setTodayTasks(sortByDue(tasks));
      })
      .catch(() => active && setTodayError(true));
    return () => {
      active = false;
    };
  }, [loadedWorkspaces, isAdmin, t]);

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

  // Tìm kiếm, lọc việc & chế độ hiển thị Studio
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'created' | 'recent' | 'name'>('created');
  const [workFilter, setWorkFilter] = useState<'all' | 'hasWork' | 'urgent'>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  // Tóm tắt việc của tôi theo studio để thẻ trả lời ngay: bao nhiêu việc, mấy việc trễ, hạn gần nhất.
  const myWorkByStudio = useMemo(() => {
    const map = new Map<string, { count: number; overdue: number; nextDue: string | null }>();
    for (const task of todayTasks) {
      const entry = map.get(task.workspace.id) ?? { count: 0, overdue: 0, nextDue: null };
      entry.count++;
      const due = task.assignment.dueDate;
      if (due) {
        if (workDeadlineBucket(due) === 'overdue') entry.overdue++;
        if (!entry.nextDue || due < entry.nextDue) entry.nextDue = due;
      }
      map.set(task.workspace.id, entry);
    }
    return map;
  }, [todayTasks]);
  const urgentWorkspaceIds = useMemo(
    () => new Set(todayTasks.filter((t) => t.assignment.isUrgent).map((t) => t.workspace.id)),
    [todayTasks],
  );
  const q = query.trim().toLowerCase();
  const searched = useMemo(() => {
    let list = filteredByRole;
    if (workFilter === 'hasWork') {
      list = list.filter((w) => (w.pendingTasks ?? 0) > 0 || (w.pendingEditorReviews ?? 0) > 0);
    } else if (workFilter === 'urgent') {
      list = list.filter((w) => urgentWorkspaceIds.has(w.id));
    }
    if (!q) return list;
    return list.filter(
      (w) =>
        w.name.toLowerCase().includes(q) ||
        (w.ownerName || '').toLowerCase().includes(q) ||
        (w.description || '').toLowerCase().includes(q),
    );
  }, [filteredByRole, workFilter, urgentWorkspaceIds, q]);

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
              waiting > 0
                ? 'border-amber-400 ring-1 ring-amber-200'
                : isFeatured
                  ? 'border-orange-400 ring-2 ring-orange-200'
                  : 'border-studio-line-soft/80 group-hover:border-studio-accent-border'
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
              className='focus-ring absolute right-2 top-2 grid size-7 cursor-pointer place-items-center rounded-full bg-studio-paper-pure/90 text-studio-ink-muted opacity-0 shadow-xs transition-[color,opacity] hover:text-orange-600 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100'
            >
              <Camera className='w-3.5 h-3.5' aria-hidden='true' />
            </button>
          )}

          {/* Dung lượng: vạch mảnh sát đáy bìa, số liệu nằm cùng hàng series bên dưới */}
          {mayManageCover && quota > 0 && (
            <div
              className='pointer-events-none absolute inset-x-px bottom-px h-[3px] overflow-hidden rounded-b-xl bg-studio-ink/10'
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
            <p className='truncate text-xs text-studio-ink-subtle'>{metaParts.join(' · ')}</p>
          )}

          {descriptionText && (
            <p className='line-clamp-2 text-xs leading-relaxed text-studio-ink-muted'>
              {descriptionText}
            </p>
          )}

          {(previews.length > 0 || (mayManageCover && quota > 0)) && (
            <div className='flex items-center gap-2 text-xs'>
              {previews.length > 0 && (
                <p
                  className='min-w-0 flex-1 truncate text-studio-ink-muted'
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
                    <span className='ml-1 font-semibold text-studio-ink-subtle tabular-nums'>
                      +{moreSeries}
                    </span>
                  )}
                </p>
              )}
              {mayManageCover && quota > 0 && (
                <span
                  className='ml-auto inline-flex shrink-0 items-center gap-1 text-studio-ink-subtle tabular-nums'
                  data-testid='ws-card-storage'
                  title={t('workspace.studioHub.directory.storageLabel', {
                    used: formatBytes(used),
                    quota: formatBytes(quota),
                  })}
                >
                  <HardDrive className='w-3.5 h-3.5' aria-hidden='true' />
                  {formatBytes(used)} / {formatBytes(quota)}
                  <span className='font-mono font-semibold text-studio-ink-muted'>
                    · {storagePercentLabel}
                  </span>
                </span>
              )}
            </div>
          )}

          {reviews > 0 && (
            <div className='flex flex-wrap items-center gap-1.5 pt-0.5'>
              <Badge
                tone='warning'
                size='sm'
                icon={<ShieldCheck aria-hidden='true' />}
                className='tabular-nums'
              >
                {t('workspace.shelf.pendingReviews', { count: reviews })}
              </Badge>
            </div>
          )}
          {!isProducer && !isEditor && myWorkLine(ws)}
          {isProducer && <StudioChapterProgress workspaceId={ws.id} />}
          {pending > 0 && !isEditor && (
            <span className='sr-only'>
              {t('workspace.shelf.pendingForYou', { count: pending })}
            </span>
          )}

          <div className='mt-auto flex min-w-0 items-center justify-between gap-2 border-t border-studio-line-soft/70 pt-2.5'>
            {ws.memberPreviews && ws.memberPreviews.length > 0 && (
              <div className='flex shrink-0 items-center -space-x-1.5'>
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
              className='ml-auto inline-flex min-w-0 max-w-full cursor-pointer items-center gap-1 text-xs font-semibold text-studio-accent-hover hover:underline'
            >
              <span className='truncate'>{ctaLabel}</span>
              <ArrowRight
                className='w-3.5 h-3.5 shrink-0 transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none'
                aria-hidden='true'
              />
            </button>
          </div>
        </div>
      </article>
    );
  };

  // Dải truy cập nhanh gọn nhẹ (thay banner tối màu lớn để nhường chỗ cho danh sách studio & việc cần làm)
  const studioHero = (ws: WorkspaceDto, isRecent: boolean) => {
    const isEditor = String(ws.currentUserRole || '').toUpperCase() === 'EDITOR';
    const eyebrow = isRecent
      ? t('workspace.shelf.hero.eyebrow')
      : t('workspace.shelf.hero.pendingEyebrow');
    return (
      <section
        aria-label={eyebrow}
        className='flex flex-wrap items-center justify-between gap-3 rounded-xl border border-studio-line-soft/90 bg-studio-paper-pure px-3.5 py-2.5 shadow-2xs'
      >
        <div className='flex min-w-0 flex-1 items-center gap-3'>
          <div className='relative hidden h-11 w-20 shrink-0 overflow-hidden rounded-lg border border-studio-line-soft bg-head-wash sm:block'>
            {studioArt(ws, 'hero')}
          </div>
          <div className='min-w-0 flex-1'>
            <div className='flex flex-wrap items-center gap-1.5 text-xs text-studio-ink-subtle'>
              <span className='inline-flex items-center gap-1 font-semibold text-orange-700'>
                {isRecent ? (
                  <Clock className='w-3.5 h-3.5' aria-hidden='true' />
                ) : (
                  <ListTodo className='w-3.5 h-3.5' aria-hidden='true' />
                )}
                {eyebrow}
              </span>
              <span>·</span>
              <span>
                {ws.isOwner ? t('workspace.shelf.ownerBadge') : roleLabel(ws.currentUserRole)}
              </span>
              <span>·</span>
              <span>
                {ws.seriesCount
                  ? t('workspace.shelf.series', { count: ws.seriesCount })
                  : t('workspace.shelf.noSeries')}
              </span>
            </div>
            <h2 className='truncate font-serif text-base font-bold text-studio-ink'>{ws.name}</h2>
          </div>
        </div>
        <div className='flex flex-wrap items-center gap-2.5 shrink-0'>
          {(ws.pendingTasks ?? 0) > 0 && !isEditor && (
            <Badge
              tone='warning'
              size='sm'
              icon={<ListTodo aria-hidden='true' />}
              className='tabular-nums'
            >
              {t('workspace.shelf.pendingForYou', { count: ws.pendingTasks ?? 0 })}
            </Badge>
          )}
          {(ws.pendingEditorReviews ?? 0) > 0 && (
            <Badge
              tone='warning'
              size='sm'
              icon={<ShieldCheck aria-hidden='true' />}
              className='tabular-nums'
            >
              {t('workspace.shelf.pendingReviews', { count: ws.pendingEditorReviews ?? 0 })}
            </Badge>
          )}
          <button
            type='button'
            onClick={() => onSelectWorkspace(ws)}
            className='focus-ring inline-flex items-center gap-1.5 rounded-full bg-orange-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-orange-700 cursor-pointer'
          >
            {isRecent ? t('workspace.shelf.continue') : t('workspace.shelf.hero.openStudio')}
            <ArrowRight className='w-3.5 h-3.5' aria-hidden='true' />
          </button>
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
        <span className='block font-serif text-base font-bold text-studio-ink group-hover:text-studio-accent-hover'>
          {t('workspace.studioHub.directory.createNewCard')}
        </span>
        <span className='mt-0.5 block text-xs leading-relaxed text-studio-ink-subtle'>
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
        <h3 className='font-serif text-base font-bold text-studio-ink'>
          {t('workspace.shelf.openOwn.title')}
        </h3>
        <p className='mt-0.5 text-xs leading-relaxed text-studio-ink-subtle'>
          {t('workspace.shelf.openOwn.desc')}
        </p>
      </div>
    </div>
  );

  const myWorkLine = (ws: WorkspaceDto) => {
    const work = myWorkByStudio.get(ws.id);
    if (!work) {
      return (
        <p className='text-xs text-studio-ink-subtle' data-testid='ws-card-mywork'>
          {t('workspace.shelf.myWork.none')}
        </p>
      );
    }
    return (
      <button
        type='button'
        onClick={() => navigate(`/my-work?studio=${ws.id}`)}
        className='focus-ring flex w-full flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg border border-studio-line-soft bg-studio-paper-warm px-2.5 py-1.5 text-left text-xs hover:border-studio-accent-border hover:bg-studio-accent-soft cursor-pointer'
        data-testid='ws-card-mywork'
      >
        <ListTodo className='h-3.5 w-3.5 text-accent-dark' aria-hidden='true' />
        <span className='font-semibold text-studio-ink tabular-nums'>
          {t('workspace.shelf.myWork.count', { count: work.count })}
        </span>
        {work.overdue > 0 && (
          <span className='font-semibold text-rose-700 tabular-nums'>
            {t('workspace.shelf.myWork.overdue', { count: work.overdue })}
          </span>
        )}
        {work.nextDue && (
          <span className='text-studio-ink-subtle'>
            {t('workspace.shelf.myWork.nextDue', { date: formatWorkDeadline(work.nextDue, lang) })}
          </span>
        )}
        <ArrowRight className='ml-auto h-3.5 w-3.5 text-studio-ink-subtle' aria-hidden='true' />
      </button>
    );
  };

  const renderStudioRow = (ws: WorkspaceDto) => {
    const isCurrent = ws.id === recentWorkspaceId;
    const isProducer = String(ws.currentUserRole || '').toUpperCase() === 'PRODUCER' || ws.isOwner;
    const isEditor = String(ws.currentUserRole || '').toUpperCase() === 'EDITOR';
    const pending = ws.pendingTasks ?? 0;
    const reviews = ws.pendingEditorReviews ?? 0;
    const waiting = (isEditor ? 0 : pending) + reviews;
    const isUrgentWs = urgentWorkspaceIds.has(ws.id);
    const previews = ws.seriesPreviews || [];
    const ctaLabel = isEditor
      ? t('workspace.shelf.enterReview')
      : isProducer
        ? t('workspace.studioHub.directory.enterStudio')
        : t('workspace.shelf.enter');

    return (
      <article
        key={ws.id}
        aria-label={ws.name}
        data-role={ws.currentUserRole || 'Member'}
        data-title={ws.name.toLowerCase()}
        className={`group flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-studio-paper-pure px-3.5 py-2.5 shadow-2xs transition-colors hover:border-studio-accent-border ${
          isUrgentWs
            ? 'border-l-4 border-l-rose-500 border-studio-line-soft/90'
            : waiting > 0
              ? 'border-amber-300'
              : 'border-studio-line-soft/80'
        }`}
      >
        <div className='flex min-w-0 flex-1 items-center gap-3'>
          <button
            type='button'
            onClick={() => onSelectWorkspace(ws)}
            aria-label={`${t('workspace.shelf.enter')}: ${ws.name}`}
            className='focus-ring relative h-11 w-20 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-studio-line-soft bg-head-wash'
          >
            {studioArt(ws, 'hero')}
          </button>
          <div className='min-w-0 flex-1'>
            <div className='flex flex-wrap items-center gap-1.5'>
              <button
                type='button'
                onClick={() => onSelectWorkspace(ws)}
                className='focus-ring truncate text-left font-serif text-sm font-bold text-studio-ink hover:text-orange-700 cursor-pointer'
              >
                {ws.name}
              </button>
              <span
                className={`ws-role-badge ws-role-${roleKey(ws).toLowerCase()} inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-bold`}
              >
                {ws.isOwner ? t('workspace.shelf.ownerBadge') : roleLabel(ws.currentUserRole)}
              </span>
              {isCurrent && (
                <span className='rounded bg-studio-mint px-1.5 py-0.5 text-xs font-semibold text-paper-canvas'>
                  {t('workspace.studioHub.directory.currentStudio')}
                </span>
              )}
            </div>
            <p className='truncate text-xs text-studio-ink-subtle'>
              {ws.seriesCount
                ? t('workspace.shelf.series', { count: ws.seriesCount })
                : t('workspace.shelf.noSeries')}
              {previews.length > 0
                ? ` · ${previews
                    .slice(0, 2)
                    .map((s) => s.title)
                    .join(', ')}`
                : ''}
            </p>
          </div>
        </div>
        <div className='flex items-center gap-2 shrink-0'>
          {waiting > 0 && (
            <Badge
              tone={isUrgentWs ? 'danger' : 'warning'}
              size='sm'
              icon={<ListTodo aria-hidden='true' />}
              className='tabular-nums'
              data-testid='ws-card-waiting'
            >
              {t('workspace.shelf.waitingBadge', { count: waiting })}
            </Badge>
          )}
          <button
            type='button'
            onClick={() => onSelectWorkspace(ws)}
            className='focus-ring inline-flex items-center gap-1 rounded-full border border-studio-line-soft bg-studio-paper-pure px-3 py-1.5 text-xs font-semibold text-studio-ink transition-colors hover:border-studio-accent-border hover:bg-studio-accent-soft hover:text-orange-800 cursor-pointer'
          >
            {ctaLabel}
            <ArrowRight className='w-3.5 h-3.5' aria-hidden='true' />
          </button>
        </div>
      </article>
    );
  };

  const studioGridClass =
    viewMode === 'list'
      ? 'flex flex-col gap-2.5'
      : 'grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 items-start';
  const renderStudioItem = (ws: WorkspaceDto) =>
    viewMode === 'list' ? renderStudioRow(ws) : renderStudioCard(ws);

  const ownedVisible = visibleWorkspaces.filter((w) => w.isOwner);
  const joinedVisible = visibleWorkspaces.filter((w) => !w.isOwner);
  const trailingCard = canCreate ? createCard : !isAdmin ? openOwnCard : null;

  // Tiêu đề khu theo kiểu Reader: serif lớn, gạch chân mảnh, đếm số bên dưới
  const groupHeader = (id: string, title: string, count: number, action?: React.ReactNode) => (
    <div className='mb-4 flex flex-wrap items-end justify-between gap-2 border-b border-studio-line-soft/80 pb-2'>
      <div className='min-w-0'>
        <h2 id={`dir-group-${id}`} className='font-serif text-xl font-bold text-studio-ink'>
          {title}
        </h2>
        <p className='mt-0.5 text-xs text-studio-ink-subtle'>
          {t('workspace.shelf.count', { count })}
        </p>
      </div>
      {action}
    </div>
  );

  const renderGroups = () => {
    if (ownedVisible.length === 0 || joinedVisible.length === 0) {
      return (
        <div id='dir-studio-grid' className={studioGridClass}>
          {visibleWorkspaces.map(renderStudioItem)}
          {viewMode === 'grid' && trailingCard}
        </div>
      );
    }
    // Studio tự mở chưa có series thì nhóm "tôi tham gia" (nơi có việc) lên trước.
    const ownedIdle = ownedVisible.every((w) => !(w.seriesCount ?? 0));
    const groups = [
      {
        id: 'owned',
        title: t('workspace.shelf.groups.owned'),
        items: ownedVisible,
        extra: canCreate ? createCard : null,
      },
      {
        id: 'joined',
        title: t('workspace.shelf.groups.joined'),
        items: joinedVisible,
        extra: null,
      },
    ];
    if (ownedIdle) groups.reverse();
    return (
      <div id='dir-studio-grid' className='flex flex-col gap-10'>
        {groups.map((g) => (
          <section key={g.id} aria-labelledby={`dir-group-${g.id}`}>
            {groupHeader(
              g.id,
              g.title,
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
              {g.items.map(renderStudioItem)}
              {viewMode === 'grid' && g.extra}
            </div>
          </section>
        ))}
      </div>
    );
  };

  return (
    <div className='flex flex-1 flex-col font-sans bg-studio-paper-warm text-studio-ink'>
      {/* 2. MAIN DIRECTORY CONTENT */}
      <main className='w-full flex-1 bg-studio-paper-warm'>
        <PageContainer className='py-4 md:py-5 flex flex-col gap-4 max-w-[1840px] mx-auto'>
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
                <div className='h-3 w-24 rounded bg-studio-track/70' />
                <div className='h-7 w-64 rounded bg-studio-track/70' />
                <div className='h-4 w-80 rounded bg-studio-track/70' />
              </div>
              <div className='grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6'>
                {[0, 1, 2].map((i) => (
                  <Card key={i} className='animate-pulse'>
                    <div className='h-14 bg-head-wash border-b border-head-line' />
                    <CardBody className='space-y-3'>
                      <div className='h-16 rounded-xl bg-studio-track/70' />
                      <div className='h-8 rounded-lg bg-studio-track/70' />
                    </CardBody>
                  </Card>
                ))}
              </div>
            </div>
          ) : loadError ? (
            <Alert tone='danger' className='max-w-md mx-auto mt-10 text-center'>
              <AlertCircle className='w-6 h-6 text-rose-600 mx-auto mb-3' aria-hidden='true' />
              <p className='text-xs text-studio-ink mb-4'>{t('workspace.shelf.loadError')}</p>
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
                  <h1 className='text-2xl font-serif font-bold text-studio-ink mb-2 tracking-tight'>
                    {t('workspace.emptyTitle')}
                  </h1>
                  <p className='text-sm text-studio-ink-muted leading-relaxed max-w-prose'>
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
                    className='focus-ring bg-studio-paper-pure hover:bg-studio-accent-soft border border-studio-line-soft text-studio-ink font-semibold px-4 py-2.5 rounded-xl text-xs transition-colors cursor-pointer inline-flex items-center gap-2 shrink-0'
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
                title={t('workspace.shelf.title')}
                description={
                  <div className='flex flex-wrap items-center gap-x-3 gap-y-1.5'>
                    {summary && (
                      <p
                        className='text-studio-ink-muted text-sm leading-relaxed'
                        data-testid='ws-summary'
                      >
                        {summary}
                      </p>
                    )}
                    {(pendingTotal > 0 || reviewTotal > 0) && (
                      <div className='flex flex-wrap items-center gap-2'>
                        {pendingTotal > 0 && (
                          <Badge
                            tone='warning'
                            size='sm'
                            icon={<ListTodo aria-hidden='true' />}
                            className='tabular-nums'
                            data-testid='ws-chip-pending'
                          >
                            {t('workspace.shelf.pendingForYou', { count: pendingTotal })}
                          </Badge>
                        )}
                        {reviewTotal > 0 && (
                          <Badge
                            tone='warning'
                            size='sm'
                            icon={<ShieldCheck aria-hidden='true' />}
                            className='tabular-nums'
                            data-testid='ws-chip-reviews'
                          >
                            {t('workspace.shelf.pendingReviews', { count: reviewTotal })}
                          </Badge>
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
                      className='focus-ring bg-studio-paper-pure hover:bg-studio-accent-soft border border-studio-line-soft text-studio-ink font-semibold px-4 py-2 rounded-lg text-xs transition-colors cursor-pointer'
                    >
                      {t('navigation.nav.items.myOverview')}
                    </button>
                    {canCreate && (
                      <button
                        type='button'
                        onClick={() => navigate('/workspaces/resources')}
                        data-testid='open-studio-resources'
                        className='focus-ring bg-studio-paper-pure hover:bg-studio-accent-soft border border-studio-line-soft text-studio-ink font-semibold px-4 py-2 rounded-lg text-xs transition-colors cursor-pointer inline-flex items-center gap-1.5'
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

              {/* Danh sách việc nằm ở trang Tổng quan (/my-work); ở đây chỉ báo lỗi tải việc. */}
              {todayError && (
                <Alert tone='warning' data-testid='workspace-priority-error'>
                  {t('workspace.shelf.today.error')}
                </Alert>
              )}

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

              {/* Banner studio gần nhất (thay dải "Truy cập gần đây") */}
              {heroWorkspace && studioHero(heroWorkspace, heroWorkspace === recent)}

              <div>
                <div className='flex min-w-0 flex-col gap-6'>
                  <span
                    id='dir-total-badge'
                    className='text-sm font-medium text-studio-ink-muted tabular-nums'
                    data-testid='workspace-directory-scope'
                  >
                    {t('workspace.overviewScope.studioMembership', { count: workspaces.length })}
                  </span>

                  {/* TOOLBAR (kiểu thanh tab của Reader): lọc vai trò hoặc tiêu đề + ô tìm kiếm dạng pill.
                      Ít studio thì nhìn là thấy hết, không cần bộ lọc. */}
                  {(showFilter || workspaces.length >= 6) && (
                    <div className='sticky top-16 z-20 -mx-1 -mt-2 flex flex-col gap-2.5 border-b border-studio-line-soft/70 bg-studio-paper-warm px-1 py-2.5 xl:flex-row xl:items-center xl:justify-between'>
                      {showFilter ? (
                        <div
                          className='flex min-w-0 flex-wrap items-center gap-1.5'
                          role='group'
                          aria-label={t('workspace.studioHub.directory.filterRoleLabel')}
                        >
                          <span className='mr-1 shrink-0 text-xs font-semibold text-studio-ink-subtle'>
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
                                    : 'border-studio-line-soft bg-studio-paper-warm font-medium text-studio-ink-muted hover:border-studio-accent-border hover:text-studio-ink'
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
                            className='pointer-events-none absolute left-3 top-1/2 w-4 h-4 -translate-y-1/2 text-studio-ink-faint'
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
                              className='focus-ring absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded-full p-1 text-studio-ink-faint hover:text-studio-ink-muted'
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
                              className='cursor-pointer appearance-none rounded-full border border-studio-line-soft bg-studio-paper-warm py-2 pl-3 pr-7 text-xs font-medium text-studio-ink-muted focus:border-studio-accent focus:outline-none'
                            >
                              <option value='created'>{t('workspace.shelf.search.created')}</option>
                              <option value='name'>{t('workspace.shelf.search.name')}</option>
                              <option value='recent'>{t('workspace.shelf.search.recent')}</option>
                            </select>
                            <ArrowUpDown
                              className='pointer-events-none absolute right-2.5 top-1/2 w-3 h-3 -translate-y-1/2 text-studio-ink-faint'
                              aria-hidden='true'
                            />
                          </div>
                        )}
                        {(pendingTotal > 0 || reviewTotal > 0) && (
                          <div
                            className='hidden sm:inline-flex shrink-0 items-center rounded-full border border-studio-line-soft bg-studio-paper-warm p-0.5 text-xs'
                            role='group'
                            aria-label={t('workspace.shelf.filterWork', 'Lọc theo việc')}
                          >
                            <button
                              type='button'
                              onClick={() => setWorkFilter('all')}
                              aria-pressed={workFilter === 'all'}
                              className={`focus-ring rounded-full px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                                workFilter === 'all'
                                  ? 'bg-stone-900 text-white'
                                  : 'text-studio-ink-muted hover:text-studio-ink'
                              }`}
                            >
                              {t('common.all', 'Tất cả')}
                            </button>
                            <button
                              type='button'
                              onClick={() => setWorkFilter('hasWork')}
                              aria-pressed={workFilter === 'hasWork'}
                              className={`focus-ring rounded-full px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                                workFilter === 'hasWork'
                                  ? 'bg-orange-600 text-white'
                                  : 'text-studio-ink-muted hover:text-studio-ink'
                              }`}
                            >
                              {t('workspace.shelf.filterHasWork', 'Có việc')}
                            </button>
                            {urgentWorkspaceIds.size > 0 && (
                              <button
                                type='button'
                                onClick={() => setWorkFilter('urgent')}
                                aria-pressed={workFilter === 'urgent'}
                                className={`focus-ring rounded-full px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                                  workFilter === 'urgent'
                                    ? 'bg-rose-600 text-white'
                                    : 'text-rose-700 hover:text-rose-900'
                                }`}
                              >
                                {t('workspace.shelf.filterUrgent', 'Cần gấp')}
                              </button>
                            )}
                          </div>
                        )}
                        {workspaces.length > 1 && (
                          <div
                            className='inline-flex shrink-0 items-center rounded-full border border-studio-line-soft bg-studio-paper-warm p-0.5'
                            role='group'
                            aria-label={t('workspace.shelf.viewMode', 'Chế độ hiển thị')}
                          >
                            <button
                              type='button'
                              onClick={() => setViewMode('grid')}
                              aria-pressed={viewMode === 'grid'}
                              title={t('workspace.shelf.viewGrid', 'Dạng lưới')}
                              aria-label={t('workspace.shelf.viewGrid', 'Dạng lưới')}
                              className={`focus-ring rounded-full p-1.5 cursor-pointer transition-colors ${
                                viewMode === 'grid'
                                  ? 'bg-studio-paper-pure text-studio-ink shadow-2xs'
                                  : 'text-studio-ink-subtle hover:text-studio-ink'
                              }`}
                            >
                              <LayoutGrid className='w-3.5 h-3.5' aria-hidden='true' />
                            </button>
                            <button
                              type='button'
                              onClick={() => setViewMode('list')}
                              aria-pressed={viewMode === 'list'}
                              title={t('workspace.shelf.viewList', 'Dạng danh sách')}
                              aria-label={t('workspace.shelf.viewList', 'Dạng danh sách')}
                              className={`focus-ring rounded-full p-1.5 cursor-pointer transition-colors ${
                                viewMode === 'list'
                                  ? 'bg-studio-paper-pure text-studio-ink shadow-2xs'
                                  : 'text-studio-ink-subtle hover:text-studio-ink'
                              }`}
                            >
                              <List className='w-3.5 h-3.5' aria-hidden='true' />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {q && visibleWorkspaces.length === 0 && (
                    <div className='border-2 border-dashed border-head-line bg-head-wash/60 rounded-xl p-8 flex flex-col items-center justify-center gap-2 text-center'>
                      <Search className='w-6 h-6 text-accent-dark' aria-hidden='true' />
                      <p className='text-sm font-medium text-studio-ink'>
                        {t('workspace.shelf.search.empty', { query: query.trim() })}
                      </p>
                    </div>
                  )}

                  {/* STUDIO DIRECTORY GRID: Studio của tôi / Studio tôi tham gia (D12) */}
                  {renderGroups()}
                </div>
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
