import { useThemeColors } from '@/shared/lib/themeColors';
import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Users,
  UserPlus,
  Trash2,
  Shield,
  Mail,
  Search,
  CheckCircle2,
  Plus,
  Crown,
  Lock,
  AlertCircle,
  AlertTriangle,
  Info,
} from 'lucide-react';
import { seriesService, SeriesMemberDto, SeriesCandidateDto } from '@/services/series.service';
import { workspaceService, WorkspaceMemberDto } from '@/services/workspace.service';
import { useConfirm } from '@/shared/context/ConfirmContext';
import { useToast } from '@/shared/context/ToastContext';
import { useTranslation } from '@/lib/i18n';
import '@/styles/modules/lucian/lucian-285.css';
import { Badge, Modal, Spinner } from '@/shared/ui';

export interface SeriesMembersModalProps {
  isOpen: boolean;
  workspaceId: string;
  workspaceName?: string;
  seriesId: string;
  seriesTitle: string;
  onClose: () => void;
  onMembersChanged?: () => void;
}

const SERIES_ROLES = [
  { value: 'Writer', label: 'Writer', slug: 'writer' },
  { value: 'Artist', label: 'Artist', slug: 'artist' },
  { value: 'Letterer', label: 'Letterer', slug: 'letterer' },
  { value: 'Editor', label: 'Editor', slug: 'editor' },
  { value: 'Publisher', label: 'Publisher', slug: 'publisher' },
];

const ASSIGNABLE_ROLES = ['Writer', 'Artist', 'Letterer', 'Editor'] as const;
const KNOWN_ROLES = ['Writer', 'Artist', 'Letterer', 'Editor', 'Publisher', 'Producer'] as const;

const getDefaultCandidateRole = (studioRole?: string | null): string => {
  const normalized = studioRole?.trim().toLowerCase();
  const matched = ASSIGNABLE_ROLES.find((r) => r.toLowerCase() === normalized);
  return matched ?? 'Artist';
};

const isProducerMember = (
  m?: { seriesRole?: string; studioRole?: string; role?: string; userId?: string } | null,
  wsMemberList: WorkspaceMemberDto[] = [],
): boolean => {
  if (!m) return false;
  const roleStr = `${m.seriesRole || ''} ${m.studioRole || ''} ${m.role || ''}`.toLowerCase();
  if (roleStr.includes('producer') || roleStr.includes('owner')) {
    return true;
  }
  const wsMember = wsMemberList.find((wm) => wm.userId === m.userId);
  if (wsMember) {
    const wsRole = (wsMember.role || '').toString().toLowerCase();
    if (wsRole === 'producer' || wsRole === 'owner' || Boolean(wsMember.isOwner)) {
      return true;
    }
  }
  return false;
};

export const SeriesMembersModal: React.FC<SeriesMembersModalProps> = ({
  isOpen,
  workspaceId,
  workspaceName,
  seriesId,
  seriesTitle,
  onClose,
  onMembersChanged,
}) => {
  const colors = useThemeColors();
  const avatarPalette = [
    colors.decorativeAccent,
    '#6366F1',
    '#EC4899',
    '#0EA5E9',
    colors.decorativeMint,
    colors.decorativeViolet,
  ];
  const confirm = useConfirm();
  const toast = useToast();
  const { t: tProd, lang } = useTranslation('production');

  const [currentWorkspaceName, setCurrentWorkspaceName] = useState<string>(() => {
    if (workspaceName?.trim()) return workspaceName.trim();
    try {
      const stored = localStorage.getItem('activeWorkspace');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed?.name?.trim()) return parsed.name.trim();
      }
    } catch {
      // ignore
    }
    return '';
  });

  useEffect(() => {
    if (workspaceName?.trim()) {
      setCurrentWorkspaceName(workspaceName.trim());
      return;
    }
    try {
      const stored = localStorage.getItem('activeWorkspace');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed?.name?.trim()) {
          setCurrentWorkspaceName(parsed.name.trim());
          return;
        }
      }
    } catch {
      // ignore
    }
    if (workspaceId && typeof workspaceService.getWorkspaceById === 'function') {
      workspaceService
        .getWorkspaceById(workspaceId)
        .then((ws) => {
          if (ws?.name?.trim()) {
            setCurrentWorkspaceName(ws.name.trim());
          }
        })
        .catch(() => {});
    }
  }, [workspaceId, workspaceName]);

  const displayWsName = currentWorkspaceName?.trim() || 'Workspace';

  const [loading, setLoading] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [seriesMembers, setSeriesMembers] = useState<SeriesMemberDto[]>([]);
  const [candidates, setCandidates] = useState<SeriesCandidateDto[]>([]);
  const [workspaceMembers, setWorkspaceMembers] = useState<WorkspaceMemberDto[]>([]);

  const formatRoleLabel = (role?: string | null): string => {
    if (!role) return '';
    const matched = KNOWN_ROLES.find((r) => r.toLowerCase() === role.trim().toLowerCase());
    return matched ? tProd(`producer.seriesMembersModal.roles.${matched}`) : role;
  };

  // Vai trò chuẩn bị trước cho từng ứng viên trong Talent Pool

  // Tìm kiếm ứng viên Workspace
  const [candidateSearchQuery, setCandidateSearchQuery] = useState('');

  // Tìm kiếm & lọc thành viên Series
  const [seriesSearchQuery, setSeriesSearchQuery] = useState('');
  const [filterRole, setFilterRole] = useState<string>('ALL');

  // Đổi vai trò inline cho thành viên Series
  const handleUpdateMemberRole = async (member: SeriesMemberDto, nextRole: string) => {
    if (isProducerMember(member, workspaceMembers)) return;
    const currentRole = member.seriesRole || member.studioRole || 'Artist';
    if (currentRole.toLowerCase() === nextRole.toLowerCase()) return;

    const memberName =
      member.fullName?.trim() ||
      member.email?.split('@')[0] ||
      tProd('producer.seriesMembersModal.defaultMember');

    setActionLoadingId(member.userId);
    try {
      await seriesService.updateSeriesMember(workspaceId, seriesId, member.userId, {
        seriesRole: nextRole,
      });
      const roleLabel = formatRoleLabel(nextRole);
      setStatusAlert({
        type: 'success',
        title: tProd('producer.seriesMembersModal.updateRoleSuccessTitle'),
        message: tProd('producer.seriesMembersModal.updateRoleSuccessMsg', {
          name: memberName,
          role: roleLabel,
        }),
      });
      toast.success(
        tProd('producer.seriesMembersModal.updateRoleSuccessTitle'),
        tProd('producer.seriesMembersModal.updateRoleSuccessMsg', {
          name: memberName,
          role: roleLabel,
        }),
      );
      await loadData();
      onMembersChanged?.();
    } catch (err: any) {
      const errorMsg = err.message || tProd('producer.seriesMembersModal.updateRoleErrorTitle');
      setStatusAlert({
        type: 'danger',
        title: tProd('producer.seriesMembersModal.updateRoleErrorTitle'),
        message: errorMsg,
      });
      toast.error(tProd('producer.seriesMembersModal.updateRoleErrorTitle'), errorMsg);
    } finally {
      setActionLoadingId(null);
    }
  };

  // Thông báo Alert trực tiếp bên trong Modal (thành công / lỗi / cảnh báo)
  const [statusAlert, setStatusAlert] = useState<{
    type: 'success' | 'danger' | 'warning' | 'info';
    title: string;
    message: string;
  } | null>(null);

  const loadData = async () => {
    if (!seriesId) return;
    setLoading(true);
    try {
      const candidatesPromise =
        typeof seriesService.getSeriesCandidates === 'function'
          ? seriesService.getSeriesCandidates(seriesId).catch(() => [])
          : Promise.resolve([]);

      const wsMembersPromise = workspaceId
        ? workspaceService.getMembers(workspaceId).catch(() => [])
        : Promise.resolve([]);

      const [sMembers, cList, wsMembers] = await Promise.all([
        seriesService.getSeriesMembers(workspaceId, seriesId),
        candidatesPromise,
        wsMembersPromise,
      ]);
      setSeriesMembers(sMembers || []);
      setCandidates(cList || []);
      setWorkspaceMembers(wsMembers || []);
    } catch (err: any) {
      toast.error(
        tProd('producer.seriesMembersModal.loadErrorTitle'),
        err.message || tProd('producer.seriesMembersModal.loadErrorDesc'),
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadData();
      setCandidateSearchQuery('');
      setSeriesSearchQuery('');
      setFilterRole('ALL');
      setStatusAlert(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ tải lại khi mở modal hoặc đổi series; loadData đọc toast (không memo) nên thêm vào sẽ tải lặp
  }, [isOpen, seriesId, workspaceId]);

  // Danh sách ứng viên Talent Pool (Producer luôn mặc định trong Series nên không xuất hiện ở cột ứng viên)
  const availableWorkspaceMembers = useMemo(() => {
    if (candidates.length > 0) {
      return candidates
        .filter(
          (c) =>
            !c.isAlreadyMember &&
            c.workspaceRole?.toLowerCase() !== 'producer' &&
            c.workspaceRole?.toLowerCase() !== 'owner' &&
            c.workspaceRole?.toLowerCase() !== 'publisher',
        )
        .map((c) => ({
          userId: c.userId,
          fullName: c.fullName || '',
          email: c.email || '',
          role: c.workspaceRole || 'Member',
          avatarUrl: c.avatarUrl || null,
        }));
    }
    const existingIds = new Set(seriesMembers.map((m) => m.userId));
    return workspaceMembers
      .filter((m) => {
        const statusKey = String(m.status ?? '').toLowerCase();
        const roleKey = m.role?.toString().toLowerCase();
        return (
          !existingIds.has(m.userId) &&
          !m.isOwner &&
          roleKey !== 'producer' &&
          roleKey !== 'owner' &&
          roleKey !== 'publisher' &&
          statusKey !== '0' &&
          statusKey !== 'pending' &&
          statusKey !== '2' &&
          statusKey !== 'rejected'
        );
      })
      .map((m) => ({
        userId: m.userId,
        fullName: m.fullName || '',
        email: m.email || '',
        role: m.role?.toString() || 'Member',
        avatarUrl: m.avatarUrl || null,
      }));
  }, [candidates, workspaceMembers, seriesMembers]);

  // Publisher ở cấp Studio được xem mọi Series (chỉ đọc)
  const studioPublishers = useMemo(() => {
    return workspaceMembers.filter((m) => {
      const statusKey = String(m.status ?? '').toLowerCase();
      return (
        m.role?.toString().toLowerCase() === 'publisher' &&
        statusKey !== '0' &&
        statusKey !== 'pending' &&
        statusKey !== '2' &&
        statusKey !== 'rejected'
      );
    });
  }, [workspaceMembers]);

  // Lọc danh sách ứng viên theo tìm kiếm
  const filteredCandidates = useMemo(() => {
    if (!candidateSearchQuery.trim()) return availableWorkspaceMembers;
    const q = candidateSearchQuery.toLowerCase();
    return availableWorkspaceMembers.filter(
      (c) =>
        (c.fullName && c.fullName.toLowerCase().includes(q)) ||
        (c.email && c.email.toLowerCase().includes(q)) ||
        (c.role && c.role.toLowerCase().includes(q)),
    );
  }, [availableWorkspaceMembers, candidateSearchQuery]);

  // Lọc danh sách thành viên hiện có trong Series
  const filteredSeriesMembers = useMemo(() => {
    return seriesMembers.filter((m) => {
      const rawRole = (m as any).seriesRole ?? (m as any).role ?? (m as any).studioRole ?? '';
      const memberRole =
        typeof rawRole === 'number'
          ? ['Producer', 'Writer', 'Artist', 'Letterer', 'Editor', 'Publisher'][rawRole] || ''
          : String(rawRole || '');

      const matchesSearch =
        !seriesSearchQuery.trim() ||
        m.fullName?.toLowerCase().includes(seriesSearchQuery.toLowerCase()) ||
        m.email?.toLowerCase().includes(seriesSearchQuery.toLowerCase()) ||
        memberRole.toLowerCase().includes(seriesSearchQuery.toLowerCase());

      const matchesRole =
        filterRole === 'ALL' ||
        memberRole.toLowerCase() === filterRole.toLowerCase() ||
        (filterRole === 'Producer' && isProducerMember(m, workspaceMembers));

      return matchesSearch && matchesRole;
    });
  }, [seriesMembers, seriesSearchQuery, filterRole, workspaceMembers]);

  // Chọn vai trò cho 1 ứng viên trước khi bấm Thêm
  // Spec D10: vai trò chuyên môn chọn khi thêm vào Series (mặc định Artist).
  const [candidateRoles, setCandidateRoles] = useState<Record<string, string>>({});
  const handleAddCandidateToSeries = async (candidateUserId: string) => {
    const candidate = availableWorkspaceMembers.find((m) => m.userId === candidateUserId);
    const roleToAdd = candidateRoles[candidateUserId] || getDefaultCandidateRole(candidate?.role);
    setActionLoadingId(candidateUserId);
    try {
      await seriesService.addSeriesMember(workspaceId, seriesId, {
        userId: candidateUserId,
        seriesRole: roleToAdd,
      });

      const memberName = candidate?.fullName || candidateUserId;

      setStatusAlert({
        type: 'success',
        title: tProd('producer.seriesMembersModal.addSuccessTitle'),
        message: tProd('producer.seriesMembersModal.addSuccessMsg', {
          name: memberName,
          seriesTitle,
        }),
      });

      toast.success(
        tProd('producer.seriesMembersModal.addSuccessTitle'),
        tProd('producer.seriesMembersModal.addSuccessMsg', { name: memberName, seriesTitle }),
      );
      await loadData();
      onMembersChanged?.();
    } catch (err: any) {
      const errorMsg = err.message || tProd('producer.seriesMembersModal.addErrorTitle');
      setStatusAlert({
        type: 'danger',
        title: tProd('producer.seriesMembersModal.addErrorTitle'),
        message: errorMsg,
      });
      toast.error(tProd('producer.seriesMembersModal.addErrorTitle'), errorMsg);
    } finally {
      setActionLoadingId(null);
    }
  };

  // Rút thành viên khỏi Series
  const handleRemoveMember = async (member: SeriesMemberDto) => {
    const isProducer = isProducerMember(member, workspaceMembers);
    if (isProducer) {
      setStatusAlert({
        type: 'warning',
        title: tProd('producer.seriesMembersModal.cannotRemoveProducerTitle'),
        message: tProd('producer.seriesMembersModal.cannotRemoveProducerMsg'),
      });
      toast.warning(
        tProd('producer.seriesMembersModal.cannotRemoveProducerTitle'),
        tProd('producer.seriesMembersModal.cannotRemoveProducerMsg'),
      );
      return;
    }

    const memberName =
      member.fullName?.trim() ||
      member.email?.split('@')[0] ||
      tProd('producer.seriesMembersModal.defaultMember');

    const confirmed = await confirm({
      title: tProd('producer.seriesMembersModal.removeMemberTitle'),
      description: tProd('producer.seriesMembersModal.removeMemberDesc', {
        name: memberName,
        seriesTitle,
      }),
      confirmText: tProd('producer.seriesMembersModal.confirmRemoveBtn'),
      cancelText: tProd('producer.seriesMembersModal.cancelBtn'),
      variant: 'danger',
    });

    if (!confirmed) return;

    setActionLoadingId(member.userId);
    try {
      await seriesService.removeSeriesMember(workspaceId, seriesId, member.userId);
      setStatusAlert({
        type: 'info',
        title: tProd('producer.seriesMembersModal.removeSuccessTitle', { seriesTitle }),
        message: tProd('producer.seriesMembersModal.removeSuccessMsg', {
          name: memberName,
          seriesTitle,
        }),
      });
      toast.success(
        tProd('producer.seriesMembersModal.updateRoleSuccessTitle'),
        tProd('producer.seriesMembersModal.removeSuccessMsg', {
          name: memberName,
          seriesTitle,
        }),
      );
      await loadData();
      onMembersChanged?.();
    } catch (err: any) {
      const errorMsg = err.message || tProd('producer.seriesMembersModal.removeErrorTitle');
      setStatusAlert({
        type: 'danger',
        title: tProd('producer.seriesMembersModal.removeErrorTitle'),
        message: errorMsg,
      });
      toast.error(tProd('producer.seriesMembersModal.removeErrorTitle'), errorMsg);
    } finally {
      setActionLoadingId(null);
    }
  };

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size='xl'
      title={tProd('producer.seriesMembersModal.modalTitle')}
      description={`${tProd('producer.seriesMembersModal.modalSubtitle', { seriesTitle })} · ${tProd(
        'producer.seriesMembersModal.memberCount',
        { count: seriesMembers.length },
      )}`}
      closeLabel={tProd('producer.seriesMembersModal.closeLabel')}
      footer={
        <>
          <div className='mr-auto flex items-center gap-2 text-xs text-studio-ink-subtle'>
            <span className='w-2 h-2 rounded-full bg-emerald-500 shrink-0 inline-block' />
            <span className='font-mono'>
              {tProd('producer.seriesMembersModal.footerStatus', {
                seriesCount: seriesMembers.length,
              })}
            </span>
          </div>
          <button
            type='button'
            onClick={onClose}
            className='px-4 py-2 rounded-xl bg-studio-paper-pure hover:bg-studio-paper active:scale-[0.98] border border-studio-line-soft text-studio-ink text-xs font-bold transition-all cursor-pointer shadow-2xs'
          >
            {tProd('producer.seriesMembersModal.footerClose')}
          </button>
        </>
      }
    >
      {/* Modal dùng chung đã có tiêu đề, nút đóng, footer: không lồng thêm khung/header riêng. */}
      <div className='flex flex-col gap-4'>
        {/* In-Modal Alert Báo trạng thái tinh tế, hài hòa với giao diện Studio */}
        {statusAlert && (
          <div className='shrink-0'>
            <div
              className={`p-2.5 sm:p-3 rounded-xl border flex items-center justify-between gap-3 text-xs shadow-2xs transition-all ${
                statusAlert.type === 'success'
                  ? 'bg-emerald-50/70 border-emerald-200/90 text-emerald-950'
                  : statusAlert.type === 'danger'
                    ? 'bg-rose-50/70 border-rose-200/90 text-rose-950'
                    : statusAlert.type === 'warning'
                      ? 'bg-amber-50/70 border-amber-200/90 text-amber-950'
                      : 'bg-studio-paper-warm border-studio-line-soft text-studio-ink'
              }`}
              role='status'
            >
              <div className='flex items-center gap-2.5 min-w-0'>
                <div
                  className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                    statusAlert.type === 'success'
                      ? 'bg-emerald-100 text-emerald-700'
                      : statusAlert.type === 'danger'
                        ? 'bg-rose-100 text-rose-700'
                        : statusAlert.type === 'warning'
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-studio-track/80 text-studio-ink-muted'
                  }`}
                >
                  {statusAlert.type === 'success' && <CheckCircle2 className='w-3.5 h-3.5' />}
                  {statusAlert.type === 'danger' && <AlertCircle className='w-3.5 h-3.5' />}
                  {statusAlert.type === 'warning' && <AlertTriangle className='w-3.5 h-3.5' />}
                  {statusAlert.type === 'info' && <Info className='w-3.5 h-3.5' />}
                </div>
                <div className='min-w-0 flex-1 leading-snug'>
                  <span className='font-bold mr-1.5'>{statusAlert.title}:</span>
                  <span className='opacity-90'>{statusAlert.message}</span>
                </div>
              </div>

              <button
                type='button'
                onClick={() => setStatusAlert(null)}
                aria-label={tProd('producer.seriesMembersModal.closeAlertLabel')}
                className='group w-6 h-6 rounded-md hover:bg-black/5 flex items-center justify-center shrink-0'
              >
                <X className='w-3.5 h-3.5 text-studio-ink-faint group-hover:text-studio-ink-muted transition-colors' />
              </button>
            </div>
          </div>
        )}

        {/* Body Layout: 2 Cột Trực Quan Thoáng Đãng */}
        <div className='flex-1 overflow-y-auto custom-scrollbar'>
          <div className='grid grid-cols-1 lg:grid-cols-2 gap-5 items-start'>
            {/* ==================== CỘT 1: TALENT POOL SẴN SÀNG ==================== */}
            <div className='bg-studio-paper-pure rounded-2xl border border-studio-line-soft shadow-xs flex flex-col min-h-[260px] max-h-[520px] overflow-hidden'>
              {/* Header Cột 1 */}
              <div className='p-3.5 sm:p-4 bg-studio-paper-warm border-b border-studio-line-soft space-y-2.5 shrink-0'>
                <div className='flex items-center justify-between'>
                  <div className='flex items-center gap-2'>
                    <div className='w-6 h-6 rounded-lg bg-orange-100/70 border border-orange-200 text-orange-600 flex items-center justify-center shrink-0'>
                      <UserPlus className='w-3.5 h-3.5' />
                    </div>
                    <div>
                      <h4 className='text-xs font-bold text-studio-ink tracking-tight'>
                        {tProd('producer.seriesMembersModal.candidatePoolTitle')}
                      </h4>
                      <p className='text-xs text-studio-ink-subtle'>
                        {tProd('producer.seriesMembersModal.candidatePoolSubtitle')}
                      </p>
                    </div>
                  </div>
                  <span className='text-xs font-mono text-studio-ink-subtle font-semibold shrink-0'>
                    {tProd('producer.seriesMembersModal.personCount', {
                      count: availableWorkspaceMembers.length,
                    })}
                  </span>
                </div>

                {/* Search input ứng viên */}
                <div className='relative'>
                  <Search className='w-3.5 h-3.5 text-studio-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none' />
                  <input
                    type='text'
                    placeholder={tProd('producer.seriesMembersModal.candidatePoolSearch')}
                    value={candidateSearchQuery}
                    onChange={(e) => setCandidateSearchQuery(e.target.value)}
                    className='w-full h-8 pl-8 pr-7 text-xs rounded-lg border border-studio-line-soft bg-studio-paper-pure text-studio-ink placeholder-[#737373] focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40 focus:border-orange-500'
                  />
                  {candidateSearchQuery && (
                    <button
                      type='button'
                      onClick={() => setCandidateSearchQuery('')}
                      className='absolute right-2.5 top-1/2 -translate-y-1/2 text-studio-ink-subtle hover:text-studio-ink'
                    >
                      <X className='w-3 h-3' />
                    </button>
                  )}
                </div>
              </div>

              {/* Danh sách hiển thị ra hết */}
              <div className='flex-1 overflow-y-auto custom-scrollbar p-3 space-y-2.5'>
                {loading ? (
                  <div className='py-20 text-center text-studio-ink-subtle text-xs flex flex-col items-center justify-center gap-2'>
                    <Spinner size='lg' tone='brand' />
                    <span className='font-mono text-xs'>
                      {tProd('producer.seriesMembersModal.loadingCandidates')}
                    </span>
                  </div>
                ) : filteredCandidates.length === 0 ? (
                  <div className='py-10 px-4 text-center space-y-2 text-studio-ink-subtle'>
                    <CheckCircle2 className='w-9 h-9 text-emerald-600 mx-auto' />
                    <p className='text-xs font-semibold text-studio-ink'>
                      {candidateSearchQuery
                        ? tProd('producer.seriesMembersModal.candidatePoolEmptySearch')
                        : tProd('producer.seriesMembersModal.candidatePoolEmptyAll', {
                            workspaceName: displayWsName,
                          })}
                    </p>
                    <p className='text-xs text-studio-ink-subtle max-w-xs mx-auto leading-relaxed'>
                      {candidateSearchQuery
                        ? tProd('producer.seriesMembersModal.candidatePoolEmptySearchDesc')
                        : tProd('producer.seriesMembersModal.candidatePoolEmptyAllDesc', {
                            workspaceName: displayWsName,
                          })}
                    </p>
                    {workspaceId && !candidateSearchQuery && (
                      <div className='pt-2'>
                        <a
                          href={`/workspaces/${workspaceId}/members`}
                          onClick={onClose}
                          className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-studio-paper-warm hover:bg-studio-accent-soft border border-studio-line-soft hover:border-orange-200 text-studio-ink-muted hover:text-orange-600 text-xs font-medium transition-colors cursor-pointer shadow-2xs'
                        >
                          <UserPlus className='w-3.5 h-3.5' />
                          <span>{tProd('producer.seriesMembersModal.manageWorkspaceMembers')}</span>
                        </a>
                      </div>
                    )}
                  </div>
                ) : (
                  filteredCandidates.map((candidate, idx) => {
                    const avatarColor = avatarPalette[idx % avatarPalette.length];
                    const displayName =
                      candidate.fullName?.trim() ||
                      candidate.email?.split('@')[0] ||
                      tProd('producer.seriesMembersModal.defaultMemberTitle');
                    const initialLetter = displayName.charAt(0).toUpperCase();
                    const isAdding = actionLoadingId === candidate.userId;

                    return (
                      <div
                        key={candidate.userId}
                        className='p-3 bg-studio-paper-warm/70 hover:bg-studio-paper-warm border border-studio-line-soft rounded-xl transition-all flex flex-wrap items-center justify-between gap-3 shadow-2xs group'
                      >
                        {/* Tên giữ tối thiểu 10rem; cột hẹp thì cụm vai trò + nút xuống dòng thay vì đè lên tên */}
                        <div className='flex items-center gap-3 min-w-[10rem] flex-1'>
                          <div
                            className='u285-av shrink-0 w-9 h-9'
                            style={{ '--c': avatarColor } as React.CSSProperties}
                          >
                            {candidate.avatarUrl ? (
                              <img
                                src={candidate.avatarUrl}
                                alt={displayName}
                                className='w-full h-full object-cover rounded-full'
                              />
                            ) : (
                              <span className='text-xs font-bold'>{initialLetter}</span>
                            )}
                          </div>
                          <div className='min-w-0 flex-1'>
                            <div className='flex items-center gap-2 flex-wrap'>
                              <span className='text-sm font-bold text-studio-ink tracking-tight truncate'>
                                {displayName}
                              </span>
                              {candidate.role && (
                                <Badge tone='neutral' size='sm' className='font-mono shrink-0'>
                                  {formatRoleLabel(candidate.role)}
                                </Badge>
                              )}
                            </div>
                            <span
                              title={candidate.email}
                              className='text-xs font-mono text-studio-ink-subtle truncate block mt-0.5'
                            >
                              {candidate.email}
                            </span>
                          </div>
                        </div>

                        {/* Thao tác chọn vai trò và nút Thêm trực tiếp */}
                        <div className='flex items-center gap-2 shrink-0 ml-auto'>
                          <select
                            aria-label={tProd('producer.seriesMembersModal.candidateRoleLabel')}
                            value={
                              candidateRoles[candidate.userId] ||
                              getDefaultCandidateRole(candidate.role)
                            }
                            onChange={(e) =>
                              setCandidateRoles((prev) => ({
                                ...prev,
                                [candidate.userId]: e.target.value,
                              }))
                            }
                            disabled={isAdding}
                            data-testid={`candidate-role-${candidate.userId}`}
                            className='h-8 rounded-lg border border-studio-line-soft bg-studio-paper-pure px-2 text-xs font-semibold text-studio-ink'
                          >
                            <option value='Writer'>{tProd('members.roles.writer')}</option>
                            <option value='Artist'>{tProd('members.roles.artist')}</option>
                            <option value='Letterer'>{tProd('members.roles.letterer')}</option>
                            <option value='Editor'>{tProd('members.roles.editor')}</option>
                          </select>
                          <button
                            type='button'
                            disabled={isAdding}
                            onClick={() => handleAddCandidateToSeries(candidate.userId)}
                            className='h-8 px-3.5 bg-[#171717] hover:bg-black active:scale-[0.98] disabled:bg-[#888888] text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs shrink-0 whitespace-nowrap'
                            title={tProd('producer.seriesMembersModal.candidatePoolAddBtn')}
                          >
                            {isAdding ? (
                              <Spinner size='sm' tone='current' />
                            ) : (
                              <>
                                <Plus className='w-3.5 h-3.5 text-orange-400' />
                                <span>
                                  {tProd('producer.seriesMembersModal.candidatePoolAddBtn')}
                                </span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* ==================== CỘT 2: THÀNH VIÊN TRONG BỘ TRUYỆN ==================== */}
            <div className='bg-studio-paper-pure rounded-2xl border border-studio-line-soft shadow-xs flex flex-col min-h-[360px] max-h-[520px] overflow-hidden'>
              {/* Header Cột 2 */}
              <div className='p-3.5 sm:p-4 bg-studio-paper-warm border-b border-studio-line-soft space-y-2.5 shrink-0'>
                <div className='flex items-center justify-between'>
                  <div className='flex items-center gap-2'>
                    <div className='w-6 h-6 rounded-lg bg-studio-hover border border-studio-line-soft text-studio-ink-muted flex items-center justify-center shrink-0'>
                      <Shield className='w-3.5 h-3.5' />
                    </div>
                    <div>
                      <h4 className='text-xs font-bold text-studio-ink tracking-tight'>
                        {tProd('producer.seriesMembersModal.rosterTitle')}
                      </h4>
                      <p className='text-xs text-studio-ink-subtle'>
                        {tProd('producer.seriesMembersModal.rosterSubtitle')}
                      </p>
                    </div>
                  </div>
                  <span className='text-xs font-mono text-studio-ink font-semibold shrink-0'>
                    {tProd('producer.seriesMembersModal.memberCount', {
                      count: seriesMembers.length,
                    })}
                  </span>
                </div>

                {/* Toolbar tìm kiếm & lọc vai trò */}
                <div className='flex items-center gap-2'>
                  <div className='relative flex-1 min-w-0'>
                    <Search className='w-3.5 h-3.5 text-studio-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none' />
                    <input
                      type='text'
                      placeholder={tProd('producer.seriesMembersModal.rosterSearch')}
                      value={seriesSearchQuery}
                      onChange={(e) => setSeriesSearchQuery(e.target.value)}
                      className='w-full h-8 pl-8 pr-7 text-xs rounded-lg border border-studio-line-soft bg-studio-paper-pure text-studio-ink placeholder-[#737373] focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40 focus:border-orange-500'
                    />
                    {seriesSearchQuery && (
                      <button
                        type='button'
                        onClick={() => setSeriesSearchQuery('')}
                        className='absolute right-2.5 top-1/2 -translate-y-1/2 text-studio-ink-subtle hover:text-studio-ink'
                      >
                        <X className='w-3 h-3' />
                      </button>
                    )}
                  </div>

                  <select
                    value={filterRole}
                    onChange={(e) => setFilterRole(e.target.value)}
                    className='h-8 px-2.5 text-xs font-semibold rounded-lg border border-studio-line-soft bg-studio-paper-pure text-studio-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40 focus:border-orange-500 shrink-0 w-32 cursor-pointer'
                  >
                    <option value='ALL'>
                      {tProd('producer.seriesMembersModal.rosterAllRoles')}
                    </option>
                    <option value='Producer'>
                      {tProd('producer.seriesMembersModal.roles.Producer')}
                    </option>
                    {SERIES_ROLES.filter((r) => r.value !== 'Publisher').map((r) => (
                      <option key={r.value} value={r.value}>
                        {tProd(`producer.seriesMembersModal.roles.${r.value}`)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Danh sách thành viên Series */}
              <div className='flex-1 overflow-y-auto custom-scrollbar p-3 space-y-2.5'>
                {loading ? (
                  <div className='py-20 text-center text-studio-ink-subtle text-xs flex flex-col items-center justify-center gap-2'>
                    <Spinner size='lg' tone='brand' />
                    <span className='font-mono text-xs'>
                      {tProd('producer.seriesMembersModal.loadingSeriesMembers')}
                    </span>
                  </div>
                ) : filteredSeriesMembers.length === 0 ? (
                  <div className='py-20 px-4 text-center space-y-2 text-studio-ink-subtle'>
                    <Users className='w-9 h-9 text-studio-ink-faint mx-auto' />
                    <p className='text-xs font-semibold text-studio-ink'>
                      {seriesSearchQuery || filterRole !== 'ALL'
                        ? tProd('producer.seriesMembersModal.rosterEmptySearch')
                        : tProd('producer.seriesMembersModal.rosterEmpty')}
                    </p>
                    <p className='text-xs text-studio-ink-subtle max-w-xs mx-auto leading-relaxed'>
                      {seriesSearchQuery || filterRole !== 'ALL'
                        ? tProd('producer.seriesMembersModal.rosterEmptySearchDesc')
                        : tProd('producer.seriesMembersModal.rosterEmptyDesc')}
                    </p>
                  </div>
                ) : (
                  filteredSeriesMembers.map((m, idx) => {
                    const isProducer = isProducerMember(m, workspaceMembers);

                    const rawRole =
                      (m as any).seriesRole ?? (m as any).role ?? (m as any).studioRole ?? 'Artist';
                    const memberRole =
                      typeof rawRole === 'number'
                        ? ['Producer', 'Writer', 'Artist', 'Letterer', 'Editor', 'Publisher'][
                            rawRole
                          ] || 'Artist'
                        : String(rawRole || 'Artist');
                    const normalizedRole = memberRole.toLowerCase();

                    const matched = SERIES_ROLES.find(
                      (r) => r.value.toLowerCase() === normalizedRole,
                    );

                    const roleConfig = isProducer
                      ? {
                          value: 'Producer',
                          label: tProd('producer.seriesMembersModal.roles.Producer'),
                          slug: 'producer',
                        }
                      : matched
                        ? {
                            ...matched,
                            label: tProd(`producer.seriesMembersModal.roles.${matched.value}`),
                          }
                        : {
                            value: memberRole,
                            label:
                              memberRole.toLowerCase() === 'artist'
                                ? tProd('producer.seriesMembersModal.roles.Artist')
                                : memberRole,
                            slug: normalizedRole.includes('writer')
                              ? 'writer'
                              : normalizedRole.includes('artist')
                                ? 'artist'
                                : normalizedRole.includes('letter')
                                  ? 'letterer'
                                  : normalizedRole.includes('edit')
                                    ? 'editor'
                                    : normalizedRole.includes('publish')
                                      ? 'publisher'
                                      : 'artist',
                          };

                    const avatarColor = isProducer
                      ? colors.decorativeAmber
                      : avatarPalette[idx % avatarPalette.length];
                    const displayName =
                      m.fullName?.trim() ||
                      m.email?.split('@')[0] ||
                      tProd('producer.seriesMembersModal.defaultMemberTitle');
                    const initialLetter = displayName.charAt(0).toUpperCase();
                    const isRowActionLoading = actionLoadingId === m.userId;

                    return (
                      <div
                        key={m.id || m.userId}
                        className={`p-3 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs ${
                          isProducer
                            ? 'bg-amber-50/40 border-amber-200/90 hover:bg-amber-50/60'
                            : 'bg-studio-paper-pure hover:bg-studio-paper-warm border-studio-line-soft'
                        }`}
                      >
                        {/* Thông tin thành viên: Tên chữ to, dưới đó có email nhỏ */}
                        <div className='flex items-center gap-3 min-w-0 flex-1'>
                          <div
                            className='u285-av shrink-0 w-9 h-9'
                            style={{ '--c': avatarColor } as React.CSSProperties}
                          >
                            {m.avatarUrl ? (
                              <img
                                src={m.avatarUrl}
                                alt={displayName}
                                className='w-full h-full object-cover rounded-full'
                              />
                            ) : (
                              <span className='text-xs font-bold'>{initialLetter}</span>
                            )}
                          </div>

                          <div className='min-w-0 flex-1'>
                            <div className='flex items-center gap-2 flex-wrap'>
                              <span className='text-sm font-bold text-studio-ink tracking-tight truncate'>
                                {displayName}
                              </span>
                              {isProducer && (
                                <span className='text-xs font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 flex items-center gap-1 shrink-0'>
                                  <Crown className='w-2.5 h-2.5 text-amber-600' />
                                  <span>
                                    {tProd('producer.seriesMembersModal.producerAdminTag')}
                                  </span>
                                </span>
                              )}
                              {m.joinedAt && (
                                <span className='text-xs font-mono text-studio-ink-subtle hidden sm:inline'>
                                  •{' '}
                                  {new Date(m.joinedAt).toLocaleDateString(
                                    lang === 'en' ? 'en-US' : 'vi-VN',
                                  )}
                                </span>
                              )}
                            </div>
                            <span
                              title={m.email}
                              className='text-xs font-mono text-studio-ink-subtle truncate block mt-0.5'
                            >
                              {m.email}
                            </span>
                          </div>
                        </div>

                        {/* Vai trò & Hành động */}
                        <div className='flex items-center gap-2 justify-end shrink-0 self-end sm:self-center'>
                          {isProducer ? (
                            <span
                              className={`u285-role-badge ${roleConfig.slug}`}
                              title={roleConfig.label}
                            >
                              <Crown className='w-3 h-3 text-amber-600' />
                              <span>{roleConfig.label}</span>
                            </span>
                          ) : (
                            <select
                              aria-label={tProd('producer.seriesMembersModal.memberRoleLabel')}
                              title={tProd('producer.seriesMembersModal.memberRoleLabel')}
                              data-testid={`member-role-select-${m.userId}`}
                              value={
                                ASSIGNABLE_ROLES.find((r) => r.toLowerCase() === normalizedRole) ??
                                'Artist'
                              }
                              disabled={isRowActionLoading}
                              onChange={(e) => void handleUpdateMemberRole(m, e.target.value)}
                              className='h-8 rounded-lg border border-studio-line-soft bg-studio-paper-pure px-2 text-xs font-semibold text-studio-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40 focus:border-orange-500 cursor-pointer disabled:opacity-60'
                            >
                              {ASSIGNABLE_ROLES.map((role) => (
                                <option key={role} value={role}>
                                  {tProd(`producer.seriesMembersModal.roles.${role}`)}
                                </option>
                              ))}
                            </select>
                          )}

                          <div className='flex items-center gap-1'>
                            {isProducer ? (
                              <span
                                className='w-7 h-7 rounded-lg flex items-center justify-center text-amber-600'
                                title={tProd('producer.seriesMembersModal.producerLockTooltip')}
                              >
                                <Lock className='w-3.5 h-3.5 opacity-60' />
                              </span>
                            ) : (
                              <>
                                <button
                                  type='button'
                                  disabled={isRowActionLoading}
                                  onClick={() => handleRemoveMember(m)}
                                  className='w-7 h-7 rounded-lg text-studio-ink-subtle hover:text-[#DC2626] hover:bg-[#FEE2E2]/60 border border-transparent hover:border-[#FECACA] flex items-center justify-center transition-all cursor-pointer'
                                  title={tProd('producer.seriesMembersModal.removeMemberTooltip')}
                                >
                                  <Trash2 className='w-3.5 h-3.5' />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                {!loading &&
                  studioPublishers.map((p) => (
                    <div
                      key={`publisher-${p.userId}`}
                      data-testid={`series-publisher-${p.userId}`}
                      className='p-3 rounded-xl border border-dashed border-studio-line-soft bg-studio-paper-warm/40 flex items-center justify-between gap-3'
                    >
                      <div className='min-w-0'>
                        <div className='text-sm font-bold text-studio-ink truncate'>
                          {p.fullName || p.email}
                        </div>
                        <div className='text-xs text-studio-ink-subtle'>
                          {tProd('producer.seriesMembersModal.publisherNote')}
                        </div>
                      </div>
                      <Badge tone='neutral' size='sm' className='shrink-0'>
                        {tProd('producer.seriesMembersModal.roles.Publisher')}
                      </Badge>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
};
