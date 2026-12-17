import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  Plus,
  ArrowRight,
  AlertCircle,
  RotateCw,
  Camera,
  ListTodo,
  Mail,
  ShieldCheck,
  Search,
  ArrowUpDown,
  BookOpen,
  X,
  Crown,
  HardDrive,
  PenLine,
} from 'lucide-react';
import { assignmentService } from '@/services/assignment.service';
import { formatBytes } from './studio-overview/formatters';
import { PendingInvitations, type PendingInvitation } from './WorkspaceShelfSections';
import { flattenMyWork } from './myWorkItems';
import { formatWorkDeadline, workDeadlineBucket, workStageLabel } from '@/shared/lib/workDisplay';
import { Alert, Badge, Button, Card, CardBody, PageHeader, Panel, SummaryBand } from '@/shared/ui';
import { sortByDue, type TodayTask } from './workspaceShelfTasks';
import { extractInitials, getAvatarColor } from '@/shared/ui/dashboard/AvatarInitials';
import {
  WorkspaceDto,
  WorkspaceRole,
  isPersonalWorkspace,
  isWorkspaceProducer,
  normalizeWorkspaceRole,
} from '@/types';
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

  // COL-01: mỗi người tối đa 1 không gian viết riêng; đã có thì nút mở thẳng nó.
  const personalWorkspace = loadedWorkspaces.find(isPersonalWorkspace) ?? null;
  const [personalBusy, setPersonalBusy] = useState(false);
  const [personalError, setPersonalError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const handleWriteAlone = async () => {
    if (personalWorkspace) {
      void queryClient.invalidateQueries({ queryKey: ['workspaces', 'mine'] });
      onSelectWorkspace(personalWorkspace);
      return;
    }
    setPersonalBusy(true);
    setPersonalError(null);
    try {
      const created = await workspaceService.createPersonalWorkspace();
      // Tổng quan và thanh bên đọc `kind` từ cache ['workspaces','mine']; cache cũ chưa có không gian mới thì
      // Tổng quan rơi về Studio khác và thanh bên hiện mục chỉ của Studio.
      await queryClient.invalidateQueries({ queryKey: ['workspaces', 'mine'] });
      onSelectWorkspace({
        ...created,
        currentUserRole: normalizeWorkspaceRole(created.currentUserRole),
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'PERSONAL_WORKSPACE_EXISTS') {
        const existing = (await workspaceService.getMyWorkspaces()).find(isPersonalWorkspace);
        await queryClient.invalidateQueries({ queryKey: ['workspaces', 'mine'] });
        if (existing) {
          onSelectWorkspace({
            ...existing,
            currentUserRole: normalizeWorkspaceRole(existing.currentUserRole),
          });
          return;
        }
      }
      setPersonalError((error as Error).message);
    } finally {
      setPersonalBusy(false);
    }
  };
  const writeAloneButton = isAdmin ? null : (
    <Button
      size='sm'
      variant='secondary'
      loading={personalBusy}
      leadingIcon={<PenLine aria-hidden='true' />}
      onClick={() => void handleWriteAlone()}
      data-testid='write-alone-btn'
    >
      {personalWorkspace ? t('workspace.personal.open') : t('workspace.personal.create')}
    </Button>
  );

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
    return isWorkspaceProducer(ws);
  };

  const recent = recentWorkspaceId ? workspaces.find((w) => w.id === recentWorkspaceId) : null;

  // Thống kê số lượng thực tế
  const ownedCount = workspaces.filter((w) => w.isOwner && !isPersonalWorkspace(w)).length;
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
      const isProd = isWorkspaceProducer(ws);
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
      return workspaces.filter(isWorkspaceProducer);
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
  const overdueTotal = [...myWorkByStudio.values()].reduce((n, w) => n + w.overdue, 0);
  const q = query.trim().toLowerCase();
  const searched = useMemo(() => {
    const list = filteredByRole;
    if (!q) return list;
    return list.filter(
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

  // Bìa studio: ảnh bìa riêng > dải bìa series > ô chữ viết tắt theo màu cố định của studio.
  const studioArt = (ws: WorkspaceDto, size: 'tile' | 'hero' = 'tile') => {
    const toneArt = (
      <div
        className={`grid h-full w-full place-items-center text-sm font-bold text-white ${getAvatarColor(ws.id)}`}
        aria-hidden='true'
      >
        {extractInitials(ws.name)}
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

  const roleKey = (ws: WorkspaceDto) =>
    isWorkspaceProducer(ws) ? 'PRODUCER' : String(ws.currentUserRole || 'MEMBER').toUpperCase();

  // Thành viên chưa có quyền tạo Studio: lối mua gói Mở Studio (D12)
  const openOwnCard = (
    <Panel
      key='open-own-studio'
      title={t('workspace.shelf.openOwn.title')}
      icon={Crown}
      data-testid='open-own-studio-card'
    >
      <p className='text-xs leading-relaxed text-studio-ink-muted'>
        {t('workspace.shelf.openOwn.desc')}
      </p>
      <Button
        variant='secondary'
        size='sm'
        className='mt-3'
        onClick={() => navigate('/catalog/pricing')}
      >
        {t('workspace.shelf.openOwn.cta')}
      </Button>
    </Panel>
  );

  const myWorkLine = (ws: WorkspaceDto) => {
    const work = myWorkByStudio.get(ws.id);
    if (!work) {
      return (
        <span className='text-xs text-studio-ink-subtle' data-testid='ws-card-mywork'>
          {t('workspace.shelf.myWork.none')}
        </span>
      );
    }
    return (
      <button
        type='button'
        onClick={() => navigate(`/my-work?studio=${ws.id}`)}
        className='focus-ring flex flex-col items-start rounded-md text-left text-xs hover:underline cursor-pointer'
        data-testid='ws-card-mywork'
      >
        <span className='inline-flex items-center gap-1.5'>
          <span className='font-semibold text-studio-ink tabular-nums'>
            {t('workspace.shelf.myWork.count', { count: work.count })}
          </span>
          {work.overdue > 0 && (
            <Badge tone='danger' size='sm' className='tabular-nums'>
              {t('workspace.shelf.myWork.overdue', { count: work.overdue })}
            </Badge>
          )}
        </span>
        {work.nextDue && (
          <span className='mt-0.5 text-studio-ink-subtle'>
            {t('workspace.shelf.myWork.nextDue', {
              date: formatWorkDeadline(work.nextDue, lang),
            })}
          </span>
        )}
      </button>
    );
  };

  const renderStudioRow = (ws: WorkspaceDto) => {
    const isCurrent = ws.id === recentWorkspaceId;
    const isProducer = isWorkspaceProducer(ws);
    const isPersonal = isPersonalWorkspace(ws);
    const isEditor = String(ws.currentUserRole || '').toUpperCase() === 'EDITOR';
    const mayManageCover = canManageCover(ws);
    const reviews = ws.pendingEditorReviews ?? 0;
    const quota = ws.storageQuotaBytes || 0;
    const used = ws.usedStorageBytes || 0;
    const storagePercent =
      quota > 0 ? Math.min(100, Math.max(0, Math.round((used / quota) * 100))) : 0;
    const ctaLabel = isEditor
      ? t('workspace.shelf.enterReview')
      : isProducer
        ? t('workspace.studioHub.directory.enterStudio')
        : t('workspace.shelf.enter');
    const previews = ws.seriesPreviews || [];
    const moreSeries = (ws.seriesCount ?? previews.length) - Math.min(previews.length, 2);

    const metaParts: string[] = [
      ws.seriesCount
        ? t('workspace.shelf.series', { count: ws.seriesCount })
        : t('workspace.shelf.noSeries'),
      t('workspace.shelf.members', { count: ws.memberCount ?? 1 }),
    ];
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

    return (
      <article
        key={ws.id}
        aria-label={ws.name}
        data-role={ws.currentUserRole || 'Member'}
        data-title={ws.name.toLowerCase()}
        className='flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-studio-hover/60'
      >
        <div className='grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 md:grid-cols-[auto_minmax(0,1fr)_13rem_auto]'>
          <span
            aria-hidden='true'
            className='relative h-12 w-20 shrink-0 overflow-hidden rounded-lg border border-studio-line-soft bg-head-wash max-sm:hidden'
          >
            {studioArt(ws, 'hero')}
          </span>

          <div className='min-w-0'>
            <div className='flex min-w-0 flex-wrap items-center gap-1.5'>
              {/* Tên cũng mở studio khi bấm chuột; bàn phím dùng nút "Vào studio" ở cuối hàng. */}
              <h3
                onClick={() => onSelectWorkspace(ws)}
                className='min-w-0 cursor-pointer truncate text-sm font-semibold text-studio-ink hover:text-studio-accent-hover'
              >
                {ws.name}
              </h3>
              <span
                className={`ws-role-badge ws-role-${ws.isOwner && !isPersonal ? 'owner' : roleKey(ws).toLowerCase()} inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-semibold`}
              >
                {isPersonal ? (
                  <>
                    <PenLine className='w-3 h-3' aria-hidden='true' />
                    {t('workspace.personal.badge')}
                  </>
                ) : ws.isOwner ? (
                  <>
                    <Crown className='w-3 h-3' aria-hidden='true' />
                    {t('workspace.shelf.ownerBadge')}
                  </>
                ) : (
                  roleLabel(ws.currentUserRole)
                )}
              </span>
              {isCurrent && (
                <Badge tone='success' size='sm'>
                  {t('workspace.studioHub.directory.currentStudio')}
                </Badge>
              )}
            </div>
            <p className='mt-0.5 truncate text-xs text-studio-ink-subtle'>
              {metaParts.join(' · ')}
            </p>
            {previews.length > 0 && (
              <p
                className='mt-0.5 truncate text-xs text-studio-ink-muted'
                data-testid='ws-series-shelf'
                title={previews.map((s) => s.title).join(', ')}
              >
                <BookOpen
                  className='mr-1 inline w-3.5 h-3.5 align-[-2px] text-studio-ink-subtle'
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
            {ws.description?.trim() && (
              <p className='mt-0.5 line-clamp-1 text-xs text-studio-ink-muted'>
                {ws.description.trim()}
              </p>
            )}
          </div>

          <div className='col-span-3 flex flex-col items-start gap-1 md:col-span-1'>
            {isEditor
              ? reviews > 0 && (
                  <Badge tone='warning' size='sm' icon={<ShieldCheck aria-hidden='true' />}>
                    {t('workspace.shelf.pendingReviews', { count: reviews })}
                  </Badge>
                )
              : isProducer
                ? mayManageCover &&
                  quota > 0 && (
                    <span
                      className='inline-flex items-center gap-1.5 text-xs text-studio-ink-subtle tabular-nums'
                      data-testid='ws-card-storage'
                      title={t('workspace.studioHub.directory.storageLabel', {
                        used: formatBytes(used),
                        quota: formatBytes(quota),
                      })}
                    >
                      <HardDrive className='w-3.5 h-3.5' aria-hidden='true' />
                      {formatBytes(used)} / {formatBytes(quota)} · {storagePercent}%
                    </span>
                  )
                : myWorkLine(ws)}
          </div>

          <div className='col-start-3 row-start-1 flex items-center gap-1.5 md:col-start-4'>
            {mayManageCover && (
              <Button
                variant='ghost'
                size='sm'
                onClick={() => setCoverModalWorkspace(ws)}
                title={t('workspace.shelf.changeCover')}
                aria-label={t('workspace.shelf.changeCover')}
              >
                <Camera className='w-4 h-4' aria-hidden='true' />
              </Button>
            )}
            <Button
              variant='secondary'
              size='sm'
              onClick={() => onSelectWorkspace(ws)}
              aria-label={`${t('workspace.shelf.enter')}: ${ws.name}`}
              data-testid={`ws-card-enter-${ws.id}`}
            >
              {ctaLabel}
              <ArrowRight className='w-3.5 h-3.5' aria-hidden='true' />
            </Button>
          </div>
        </div>
        {isProducer && ws.seriesCount !== 0 && <StudioChapterProgress workspaceId={ws.id} />}
      </article>
    );
  };

  const ownedVisible = visibleWorkspaces.filter((w) => w.isOwner);
  const joinedVisible = visibleWorkspaces.filter((w) => !w.isOwner);

  const renderGroups = () => {
    // Studio tự mở chưa có series thì nhóm "tôi tham gia" (nơi có việc) lên trước.
    const ownedIdle = ownedVisible.every((w) => !(w.seriesCount ?? 0));
    const groups = [
      { id: 'owned', title: t('workspace.shelf.groups.owned'), items: ownedVisible },
      { id: 'joined', title: t('workspace.shelf.groups.joined'), items: joinedVisible },
    ].filter((g) => g.items.length > 0);
    if (ownedIdle) groups.reverse();
    return (
      <div id='dir-studio-grid' className='flex flex-col gap-5'>
        {groups.map((g) => (
          <Panel
            key={g.id}
            as='section'
            aria-label={g.title}
            title={g.title}
            icon={g.id === 'owned' ? Crown : Building2}
            count={g.items.length}
            flush
          >
            <div className='divide-y divide-studio-line-soft border-t border-studio-line-soft'>
              {g.items.map(renderStudioRow)}
            </div>
          </Panel>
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
                <div className='flex flex-col items-stretch gap-2'>
                  {canCreate && createButton}
                  {writeAloneButton}
                  {personalError && <Alert tone='danger'>{personalError}</Alert>}
                </div>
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
                  </div>
                }
                actions={
                  <div className='flex flex-wrap items-center gap-2'>
                    {writeAloneButton}
                    {canCreate && (
                      <div className='flex flex-wrap items-center gap-2'>
                        <Button
                          size='sm'
                          variant='secondary'
                          onClick={() => navigate('/workspaces/resources')}
                          data-testid='open-studio-resources'
                        >
                          <HardDrive className='size-4' aria-hidden='true' />
                          {t('workspace.shelf.groups.manageResources')}
                        </Button>
                        <Button size='sm' variant='primary' onClick={handleOpenCreate}>
                          <Plus className='size-4' aria-hidden='true' />
                          {t('workspace.studioHub.directory.createStudioBtn')}
                        </Button>
                      </div>
                    )}
                  </div>
                }
              />

              {personalError && (
                <Alert tone='danger' data-testid='write-alone-error'>
                  {personalError}
                </Alert>
              )}
              {/* Danh sách việc nằm ở trang Tổng quan (/my-work); ở đây chỉ báo lỗi tải việc. */}
              {todayError && (
                <Alert tone='warning' data-testid='workspace-priority-error'>
                  {t('workspace.shelf.today.error')}
                </Alert>
              )}

              <SummaryBand
                aria-label={t('workspace.shelf.band.label')}
                items={[
                  {
                    id: 'work',
                    label: t('workspace.shelf.band.work'),
                    value: pendingTotal,
                    icon: <ListTodo />,
                    muted: pendingTotal === 0,
                    onActivate: () => navigate('/my-work'),
                    testId: 'ws-chip-pending',
                  },
                  {
                    id: 'overdue',
                    label: t('workspace.shelf.band.overdue'),
                    value: overdueTotal,
                    icon: <AlertCircle />,
                    tone: overdueTotal > 0 ? 'danger' : 'default',
                    muted: overdueTotal === 0,
                    onActivate: () => navigate('/my-work?due=overdue'),
                  },
                  ...(reviewTotal > 0
                    ? [
                        {
                          id: 'reviews',
                          label: t('workspace.shelf.band.reviews'),
                          value: reviewTotal,
                          icon: <ShieldCheck />,
                          tone: 'warning' as const,
                          testId: 'ws-chip-reviews',
                        },
                      ]
                    : []),
                  {
                    id: 'invitations',
                    label: t('workspace.shelf.band.invitations'),
                    value: invitations.length,
                    icon: <Mail />,
                    tone: invitations.length > 0 ? 'warning' : 'default',
                    muted: invitations.length === 0,
                  },
                ]}
              />

              <div className='grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]'>
                <div className='flex min-w-0 flex-col gap-4'>
                  {(showFilter || workspaces.length >= 6) && (
                    <div className='flex flex-col gap-2.5 xl:flex-row xl:items-center xl:justify-between'>
                      {showFilter && (
                        <div
                          className='flex min-w-0 flex-wrap items-center gap-1.5'
                          role='group'
                          aria-label={t('workspace.studioHub.directory.filterRoleLabel')}
                        >
                          {roleFilters.map((pill) => {
                            const isActive = selectedRoleFilter === pill.id;
                            return (
                              <button
                                key={pill.id}
                                type='button'
                                onClick={() => setSelectedRoleFilter(pill.id)}
                                aria-pressed={isActive}
                                className={`focus-ring shrink-0 cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors ${
                                  isActive
                                    ? 'border-studio-accent bg-studio-accent-soft text-studio-ink'
                                    : 'border-studio-line-soft bg-studio-paper-pure text-studio-ink-muted hover:text-studio-ink'
                                }`}
                              >
                                {pill.label}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {workspaces.length >= 6 && (
                        <div className='flex items-center gap-2 xl:ml-auto'>
                          <div className='relative w-full xl:w-72'>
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
                              className='w-full rounded-lg border border-studio-line-soft bg-studio-paper-pure py-2 pl-9 pr-3 text-xs placeholder:text-studio-ink-faint focus:border-studio-accent focus:outline-none'
                            />
                          </div>
                          <div className='relative shrink-0'>
                            <select
                              value={sort}
                              onChange={(e) => setSort(e.target.value as typeof sort)}
                              aria-label={t('workspace.shelf.search.sort')}
                              className='cursor-pointer appearance-none rounded-lg border border-studio-line-soft bg-studio-paper-pure py-2 pl-3 pr-7 text-xs font-medium text-studio-ink-muted focus:border-studio-accent focus:outline-none'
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
                        </div>
                      )}
                    </div>
                  )}

                  {q && visibleWorkspaces.length === 0 && (
                    <p className='rounded-xl border border-studio-line-soft bg-studio-paper-pure p-6 text-center text-sm text-studio-ink-muted'>
                      {t('workspace.shelf.search.empty', { query: query.trim() })}
                    </p>
                  )}

                  {renderGroups()}
                </div>

                <aside className='flex flex-col gap-4 lg:sticky lg:top-20'>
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
                  {!canCreate && !isAdmin && openOwnCard}
                </aside>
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
