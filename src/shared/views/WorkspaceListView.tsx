import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  ArrowRight,
  RotateCw,
  Camera,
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
import { Alert, Badge, Button, Card, PageHeader, Panel, Skeleton } from '@/shared/ui';
import { sortByDue, type TodayTask } from './workspaceShelfTasks';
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
import { cn } from '@/lib/utils';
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
  const writeAloneButton = (variant: 'primary' | 'secondary', className?: string) => (
    <Button
      size='sm'
      variant={variant}
      className={className}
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

  // Không gian viết riêng có thẻ riêng ở cuối lưới, không đếm và không lọc chung với Studio.
  const studios = useMemo(() => workspaces.filter((w) => !isPersonalWorkspace(w)), [workspaces]);
  // Thống kê số lượng thực tế
  const ownedCount = studios.filter((w) => w.isOwner).length;
  const pendingTotal = workspaces.reduce((n, w) => n + (w.pendingTasks ?? 0), 0);
  const reviewTotal = workspaces.reduce((n, w) => n + (w.pendingEditorReviews ?? 0), 0);
  // Khi bạn sở hữu mọi studio, câu tóm tắt chỉ lặp lại con số ở tiêu đề nên bỏ đi
  const summary =
    ownedCount === studios.length || studios.length === 0
      ? null
      : ownedCount === 0
        ? t('workspace.shelf.summary.noneOwned', { count: studios.length })
        : t('workspace.shelf.summary.mixed', { count: studios.length, owned: ownedCount });

  // Phân tích vai trò thực tế từ danh sách studios
  const roleCounts = useMemo(() => {
    const counts = {
      all: studios.length,
      producer: 0,
      editor: 0,
      artist: 0,
      writer: 0,
      letterer: 0,
    };
    for (const ws of studios) {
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
  }, [studios]);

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
    if (!showFilter || selectedRoleFilter === 'all') return studios;
    if (selectedRoleFilter === 'Producer') {
      return studios.filter(isWorkspaceProducer);
    }
    if (selectedRoleFilter === 'Editor') {
      return studios.filter((w) => String(w.currentUserRole || '').toUpperCase() === 'EDITOR');
    }
    if (selectedRoleFilter === 'Artist') {
      return studios.filter((w) => String(w.currentUserRole || '').toUpperCase() === 'ARTIST');
    }
    if (selectedRoleFilter === 'Writer') {
      return studios.filter((w) => String(w.currentUserRole || '').toUpperCase() === 'WRITER');
    }
    if (selectedRoleFilter === 'Letterer') {
      return studios.filter((w) => String(w.currentUserRole || '').toUpperCase() === 'LETTERER');
    }
    return studios;
  }, [studios, selectedRoleFilter, showFilter]);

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
    <Button
      size='sm'
      variant='primary'
      leadingIcon={<Plus aria-hidden='true' />}
      onClick={handleOpenCreate}
    >
      {t('workspace.studioHub.directory.createStudioBtn')}
    </Button>
  );

  const dateFormat = useMemo(() => new Intl.DateTimeFormat(lang, { dateStyle: 'medium' }), [lang]);
  // Mọi studio được mời đều cùng một chủ → bỏ dòng "Được mời bởi …" lặp lại trên từng thẻ
  const singleInviter = useMemo(() => {
    const owners = new Set(studios.filter((w) => !w.isOwner).map((w) => w.ownerName || ''));
    return owners.size <= 1;
  }, [studios]);
  const duplicateNames = useMemo(() => {
    const seen = new Map<string, number>();
    for (const w of studios) {
      const k = w.name.trim().toLowerCase();
      seen.set(k, (seen.get(k) ?? 0) + 1);
    }
    return new Set([...seen].filter(([, n]) => n > 1).map(([k]) => k));
  }, [studios]);

  // Bìa studio: ảnh bìa riêng > dải bìa series > nền chấm trung tính.
  const studioArt = (ws: WorkspaceDto) => {
    const dots = (
      <div
        aria-hidden='true'
        className='h-full w-full bg-studio-zone [background-image:radial-gradient(var(--studio-line-control)_1px,transparent_1.2px)] [background-size:12px_12px]'
      />
    );
    if (ws.coverUrl) {
      return (
        <AuthenticatedImage
          src={ws.coverUrl}
          alt=''
          loading='lazy'
          className='h-full w-full object-cover !bg-studio-zone'
          fallback={dots}
        />
      );
    }
    const covers = (ws.seriesPreviews || []).filter((s) => s.coverUrl).slice(0, 3);
    if (covers.length === 0) return dots;
    return (
      <div className='ws-collage' aria-hidden='true'>
        {covers.map((s) => (
          <AuthenticatedImage
            key={s.id}
            src={s.coverUrl as string}
            alt=''
            loading='lazy'
            className='h-full w-full min-w-0 object-cover !bg-studio-zone'
            fallback={<ScreentoneCover id={s.id} title='' testId='ws-collage-fallback' />}
          />
        ))}
      </div>
    );
  };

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

  const renderStudioCard = (ws: WorkspaceDto) => {
    const isProducer = isWorkspaceProducer(ws);
    const isEditor = String(ws.currentUserRole || '').toUpperCase() === 'EDITOR';
    const mayManageCover = canManageCover(ws);
    const reviews = ws.pendingEditorReviews ?? 0;
    const quota = ws.storageQuotaBytes || 0;
    const used = ws.usedStorageBytes || 0;
    const storagePercent =
      quota > 0 ? Math.min(100, Math.max(0, Math.round((used / quota) * 100))) : 0;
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
      <Card
        as='article'
        key={ws.id}
        aria-label={ws.name}
        data-role={ws.currentUserRole || 'Member'}
        className='flex flex-col'
      >
        <div className='relative h-28 shrink-0 overflow-hidden border-b border-studio-line'>
          {studioArt(ws)}
          {ws.id === recentWorkspaceId && (
            <Badge tone='success' size='sm' className='absolute left-3 top-3'>
              {t('workspace.studioHub.directory.currentStudio')}
            </Badge>
          )}
          {mayManageCover && (
            <Button
              variant='secondary'
              size='sm'
              className='absolute right-3 top-3 px-2'
              onClick={() => setCoverModalWorkspace(ws)}
              title={t('workspace.shelf.changeCover')}
              aria-label={t('workspace.shelf.changeCover')}
            >
              <Camera className='size-4' aria-hidden='true' />
            </Button>
          )}
        </div>
        <div className='flex flex-1 flex-col gap-3 p-5'>
          <div>
            <div className='flex items-start justify-between gap-2'>
              {/* Tên cũng mở studio khi bấm chuột; bàn phím dùng nút ở cuối thẻ. */}
              <h3
                onClick={() => onSelectWorkspace(ws)}
                className='min-w-0 cursor-pointer text-lg font-semibold leading-snug text-studio-ink [overflow-wrap:anywhere] hover:text-studio-accent-text'
              >
                {ws.name}
              </h3>
              <Badge
                size='sm'
                className='mt-0.5 shrink-0'
                icon={ws.isOwner ? <Crown aria-hidden='true' /> : undefined}
              >
                {ws.isOwner ? t('workspace.shelf.ownerBadge') : roleLabel(ws.currentUserRole)}
              </Badge>
            </div>
            <p className='mt-1 text-xs text-studio-ink-muted'>{metaParts.join(' · ')}</p>
            {ws.description?.trim() && (
              <p className='mt-1 line-clamp-2 text-xs text-studio-ink-muted'>
                {ws.description.trim()}
              </p>
            )}
          </div>
          {previews.length > 0 && (
            <p
              className='truncate text-xs text-studio-ink'
              data-testid='ws-series-shelf'
              title={previews.map((s) => s.title).join(', ')}
            >
              <BookOpen
                className='mr-1 inline size-3.5 align-[-2px] text-studio-ink-muted'
                aria-hidden='true'
              />
              {previews
                .slice(0, 2)
                .map((s) => s.title)
                .join(', ')}
              {moreSeries > 0 && (
                <span className='ml-1 font-semibold text-studio-ink-muted tabular-nums'>
                  +{moreSeries}
                </span>
              )}
            </p>
          )}
          {isProducer && ws.seriesCount !== 0 && <StudioChapterProgress workspaceId={ws.id} />}
          <div className='mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-studio-line pt-3'>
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
                      className='inline-flex items-center gap-1.5 text-xs text-studio-ink-muted tabular-nums'
                      data-testid='ws-card-storage'
                      title={t('workspace.studioHub.directory.storageLabel', {
                        used: formatBytes(used),
                        quota: formatBytes(quota),
                      })}
                    >
                      <HardDrive className='size-3.5' aria-hidden='true' />
                      {formatBytes(used)} / {formatBytes(quota)} · {storagePercent}%
                    </span>
                  )
                : myWorkLine(ws)}
            <Button
              variant='ghost'
              size='sm'
              className='ml-auto text-studio-accent-text'
              onClick={() => onSelectWorkspace(ws)}
              aria-label={`${t('workspace.shelf.enter')}: ${ws.name}`}
              data-testid={`ws-card-enter-${ws.id}`}
            >
              {isEditor ? t('workspace.shelf.enterReview') : t('workspace.shelf.enter')}
              <ArrowRight className='size-4' aria-hidden='true' />
            </Button>
          </div>
        </div>
      </Card>
    );
  };

  /** COL-01: thẻ cuối lưới, mời mở hoặc dẫn vào không gian viết riêng. */
  const personalCard = isAdmin ? null : (
    <article
      key='personal'
      aria-label={t('workspace.personal.title')}
      className={cn(
        'flex flex-col items-start gap-3 rounded-xl bg-studio-raised p-5',
        personalWorkspace
          ? 'border border-studio-line-card shadow-studio-1'
          : 'border-2 border-dashed border-studio-line-control',
      )}
    >
      <span className='grid size-10 place-items-center rounded-full bg-studio-accent-soft text-studio-accent-text'>
        <PenLine className='size-5' aria-hidden='true' />
      </span>
      <div>
        <h3 className='text-lg font-semibold text-studio-ink'>{t('workspace.personal.title')}</h3>
        {personalWorkspace && (
          <p className='mt-1 text-xs text-studio-ink-muted'>
            {personalWorkspace.seriesCount
              ? t('workspace.shelf.series', { count: personalWorkspace.seriesCount })
              : t('workspace.shelf.noSeries')}
          </p>
        )}
      </div>
      <p className='text-sm text-studio-ink-muted'>{t('workspace.personal.cardDesc')}</p>
      {personalError && (
        <Alert tone='danger' data-testid='write-alone-error'>
          {personalError}
        </Alert>
      )}
      <div className='mt-auto w-full space-y-2 pt-1 text-center'>
        {writeAloneButton(personalWorkspace ? 'secondary' : 'primary', 'w-full')}
        {!personalWorkspace && (
          <p className='text-xs text-studio-ink-muted'>{t('workspace.personal.onePerUser')}</p>
        )}
      </div>
    </article>
  );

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
    const grid = 'grid gap-6 md:grid-cols-2 xl:grid-cols-3';
    if (groups.length === 0) return <div className={grid}>{personalCard}</div>;
    return (
      <div id='dir-studio-grid' className='flex flex-col gap-7'>
        {groups.map((g, index) => (
          <section key={g.id} aria-label={g.title} className='space-y-3'>
            {groups.length > 1 && (
              <h2 className='text-base font-semibold text-studio-ink'>{g.title}</h2>
            )}
            <div className={grid}>
              {g.items.map(renderStudioCard)}
              {index === groups.length - 1 && personalCard}
            </div>
          </section>
        ))}
      </div>
    );
  };

  return (
    <div className='flex flex-1 flex-col font-sans text-studio-ink'>
      <main className='w-full flex-1'>
        <PageContainer className='mx-auto flex max-w-[1240px] flex-col gap-6 py-6'>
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
              <Skeleton className='h-16 w-80' />
              <div className='grid gap-6 md:grid-cols-2 xl:grid-cols-3'>
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} className='h-72 rounded-xl' />
                ))}
              </div>
            </div>
          ) : loadError ? (
            <Alert
              tone='danger'
              action={
                <Button
                  size='sm'
                  leadingIcon={<RotateCw aria-hidden='true' />}
                  onClick={fetchWorkspaces}
                >
                  {t('workspace.shelf.retry')}
                </Button>
              }
            >
              {t('workspace.shelf.loadError')}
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
              <div className='rounded-xl border-2 border-dashed border-studio-line-control bg-studio-raised p-10 flex flex-col sm:flex-row items-center gap-8 text-center sm:text-left'>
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
                  {!isAdmin && writeAloneButton('secondary')}
                  {personalError && <Alert tone='danger'>{personalError}</Alert>}
                </div>
                {!canCreate && !isAdmin && (
                  <Button
                    size='sm'
                    variant='secondary'
                    leadingIcon={<Crown aria-hidden='true' />}
                    onClick={() => navigate('/catalog/pricing')}
                  >
                    {t('workspace.shelf.openOwn.cta')}
                  </Button>
                )}
              </div>
            </>
          ) : (
            <>
              <PageHeader
                eyebrow='PanelForge'
                title={t('workspace.shelf.title')}
                description={
                  <span className='flex flex-wrap items-center gap-x-3 gap-y-1'>
                    {summary && <span data-testid='ws-summary'>{summary}</span>}
                    {pendingTotal > 0 && (
                      <button
                        type='button'
                        onClick={() => navigate('/my-work')}
                        className='focus-ring cursor-pointer rounded font-semibold text-studio-accent-text hover:underline'
                        data-testid='ws-chip-pending'
                      >
                        {t('workspace.shelf.myWork.count', { count: pendingTotal })}
                      </button>
                    )}
                    {overdueTotal > 0 && (
                      <button
                        type='button'
                        onClick={() => navigate('/my-work?due=overdue')}
                        className='focus-ring cursor-pointer rounded font-semibold text-studio-danger hover:underline'
                      >
                        {t('workspace.shelf.myWork.overdue', { count: overdueTotal })}
                      </button>
                    )}
                    {reviewTotal > 0 && (
                      <span
                        className='font-semibold text-studio-warning'
                        data-testid='ws-chip-reviews'
                      >
                        {t('workspace.shelf.pendingReviews', { count: reviewTotal })}
                      </span>
                    )}
                  </span>
                }
                actions={
                  canCreate && (
                    <div className='flex flex-wrap items-center gap-2'>
                      <Button
                        size='sm'
                        variant='secondary'
                        leadingIcon={<HardDrive aria-hidden='true' />}
                        onClick={() => navigate('/workspaces/resources')}
                        data-testid='open-studio-resources'
                      >
                        {t('workspace.shelf.groups.manageResources')}
                      </Button>
                      {createButton}
                    </div>
                  )
                }
              />

              {/* Danh sách việc nằm ở trang Tổng quan (/my-work); ở đây chỉ báo lỗi tải việc. */}
              {todayError && (
                <Alert tone='warning' data-testid='workspace-priority-error'>
                  {t('workspace.shelf.today.error')}
                </Alert>
              )}

              {(invitations.length > 0 || inviteError) && (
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

              {(showFilter || studios.length >= 6) && (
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
                  {studios.length >= 6 && (
                    <div className='flex items-center gap-2 xl:ml-auto'>
                      <div className='relative w-full xl:w-72'>
                        <Search
                          className='pointer-events-none absolute left-3 top-1/2 w-4 h-4 -translate-y-1/2 text-studio-ink-subtle'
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
                          className='pointer-events-none absolute right-2.5 top-1/2 w-3 h-3 -translate-y-1/2 text-studio-ink-subtle'
                          aria-hidden='true'
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {q && visibleWorkspaces.length === 0 && (
                <p className='rounded-xl border border-studio-line bg-studio-raised p-6 text-center text-sm text-studio-ink-muted'>
                  {t('workspace.shelf.search.empty', { query: query.trim() })}
                </p>
              )}

              {renderGroups()}
              {!canCreate && !isAdmin && openOwnCard}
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
