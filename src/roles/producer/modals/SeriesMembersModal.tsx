import React, { useState, useEffect, useMemo } from 'react';
import { UserMinus, UserPlus } from 'lucide-react';
import { seriesService, SeriesMemberDto, SeriesCandidateDto } from '@/services/series.service';
import { workspaceService } from '@/services/workspace.service';
import { useConfirm } from '@/shared/context/ConfirmContext';
import { useToast } from '@/shared/context/ToastContext';
import { useTranslation } from '@/lib/i18n';
import { getStoredCurrentUserId } from '@/types/workspace';
import { CrewRow, crewListClass } from '@/shared/features/series-crew/CrewRow';
import {
  Alert,
  Button,
  EmptyState,
  Modal,
  SearchInput,
  Select,
  Skeleton,
  Spinner,
} from '@/shared/ui';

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

// GET /series/{id}/members trả Producer/Owner của Studio với vai Producer (MIG-01: một nguồn thành viên).
const isProducerMember = (
  m?: { seriesRole?: string; studioRole?: string; role?: string } | null,
): boolean => {
  if (!m) return false;
  const roleStr = `${m.seriesRole || ''} ${m.studioRole || ''} ${m.role || ''}`.toLowerCase();
  return roleStr.includes('producer') || roleStr.includes('owner');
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
  const confirm = useConfirm();
  const toast = useToast();
  const { t: tProd } = useTranslation('production');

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
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [seriesMembers, setSeriesMembers] = useState<SeriesMemberDto[]>([]);
  const [candidates, setCandidates] = useState<SeriesCandidateDto[]>([]);

  const formatRoleLabel = (role?: string | null): string => {
    if (!role) return '';
    const matched = KNOWN_ROLES.find((r) => r.toLowerCase() === role.trim().toLowerCase());
    return matched ? tProd(`producer.seriesMembersModal.roles.${matched}`) : role;
  };

  // Vai trò chuẩn bị trước cho từng ứng viên trong Talent Pool

  // Tìm kiếm ứng viên Workspace
  const [candidateSearchQuery, setCandidateSearchQuery] = useState('');

  const [adding, setAdding] = useState(false);
  const currentUserId = getStoredCurrentUserId();
  const displayNameOf = (person: { fullName?: string | null; email?: string }) =>
    person.fullName?.trim() ||
    person.email?.split('@')[0] ||
    tProd('producer.seriesMembersModal.defaultMemberTitle');

  // Đổi vai trò inline cho thành viên Series
  const handleUpdateMemberRole = async (member: SeriesMemberDto, nextRole: string) => {
    if (isProducerMember(member)) return;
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
    setLoadError(null);
    try {
      const [sMembers, cList] = await Promise.all([
        seriesService.getSeriesMembers(workspaceId, seriesId),
        seriesService.getSeriesCandidates(seriesId),
      ]);
      setSeriesMembers(sMembers || []);
      setCandidates(cList || []);
    } catch (err: any) {
      setLoadError(err?.message || tProd('producer.seriesMembersModal.loadErrorDesc'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadData();
      setCandidateSearchQuery('');
      setAdding(false);
      setStatusAlert(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ tải lại khi mở modal hoặc đổi series; loadData đọc toast (không memo) nên thêm vào sẽ tải lặp
  }, [isOpen, seriesId, workspaceId]);

  // Danh sách ứng viên Talent Pool (Producer luôn mặc định trong Series nên không xuất hiện ở cột ứng viên)
  const availableWorkspaceMembers = useMemo(
    () =>
      candidates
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
        })),
    [candidates],
  );

  // Publisher ở cấp Studio được xem mọi Series (chỉ đọc)
  const studioPublishers = useMemo(
    () => candidates.filter((c) => c.workspaceRole?.toLowerCase() === 'publisher'),
    [candidates],
  );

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
    const isProducer = isProducerMember(member);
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
      size='lg'
      title={tProd('producer.seriesMembersModal.modalTitle')}
      description={tProd('producer.seriesMembersModal.modalSubtitle')}
      closeLabel={tProd('producer.seriesMembersModal.closeLabel')}
      footer={<Button onClick={onClose}>{tProd('producer.seriesMembersModal.footerClose')}</Button>}
    >
      {/* Modal dùng chung đã có tiêu đề, nút đóng, footer: không lồng thêm khung/header riêng. */}
      <div className='flex flex-col gap-4'>
        {loadError && !loading && (
          <Alert
            tone='danger'
            title={tProd('producer.seriesMembersModal.loadErrorTitle')}
            data-testid='series-members-load-error'
            action={
              <Button size='sm' variant='secondary' onClick={() => void loadData()}>
                {tProd('common.actions.retry')}
              </Button>
            }
          >
            {loadError}
          </Alert>
        )}

        {statusAlert && (
          <Alert
            tone={statusAlert.type}
            announce
            title={statusAlert.title}
            dismissLabel={tProd('producer.seriesMembersModal.closeAlertLabel')}
            onDismiss={() => setStatusAlert(null)}
          >
            {statusAlert.message}
          </Alert>
        )}

        <div className='flex items-center justify-between gap-3'>
          <p className='text-sm font-medium text-studio-ink-muted'>
            {tProd('producer.seriesMembersModal.memberCount', { count: seriesMembers.length })}
          </p>
          <Button
            variant={adding ? 'secondary' : 'primary'}
            size='sm'
            aria-expanded={adding}
            onClick={() => setAdding((open) => !open)}
            leadingIcon={adding ? undefined : <UserPlus className='size-4' aria-hidden='true' />}
            data-testid='crew-toggle-add'
          >
            {tProd(`producer.seriesMembersModal.${adding ? 'doneAdding' : 'addPeople'}`)}
          </Button>
        </div>

        {adding && (
          <section
            aria-label={tProd('producer.seriesMembersModal.candidatePoolTitle')}
            className='space-y-3 rounded-xl border border-studio-line bg-studio-zone p-3'
            data-testid='crew-candidates'
          >
            <div className='flex items-center justify-between gap-3'>
              <h3 className='text-sm font-semibold text-studio-ink'>
                {tProd('producer.seriesMembersModal.candidatePoolTitle')}
              </h3>
              <span className='text-xs text-studio-ink-subtle'>
                {tProd('producer.seriesMembersModal.personCount', {
                  count: availableWorkspaceMembers.length,
                })}
              </span>
            </div>
            <SearchInput
              value={candidateSearchQuery}
              onClear={() => setCandidateSearchQuery('')}
              clearLabel={tProd('producer.seriesMembersModal.clearSearch')}
              onChange={(e) => setCandidateSearchQuery(e.target.value)}
              placeholder={tProd('producer.seriesMembersModal.candidatePoolSearch')}
              aria-label={tProd('producer.seriesMembersModal.candidatePoolSearch')}
            />
            {loading ? (
              <Skeleton className='h-16 w-full' />
            ) : filteredCandidates.length === 0 ? (
              <div className='space-y-1 py-3 text-center'>
                <p className='text-sm font-semibold text-studio-ink'>
                  {candidateSearchQuery
                    ? tProd('producer.seriesMembersModal.candidatePoolEmptySearch')
                    : tProd('producer.seriesMembersModal.candidatePoolEmptyAll', {
                        workspaceName: displayWsName,
                      })}
                </p>
                <p className='text-xs text-studio-ink-subtle'>
                  {candidateSearchQuery
                    ? tProd('producer.seriesMembersModal.candidatePoolEmptySearchDesc')
                    : tProd('producer.seriesMembersModal.candidatePoolEmptyAllDesc', {
                        workspaceName: displayWsName,
                      })}
                </p>
                {workspaceId && !candidateSearchQuery && (
                  <a
                    href={`/workspaces/${workspaceId}/members`}
                    onClick={onClose}
                    className='focus-ring inline-block rounded text-xs font-semibold text-studio-accent-text hover:underline'
                  >
                    {tProd('producer.seriesMembersModal.manageWorkspaceMembers')}
                  </a>
                )}
              </div>
            ) : (
              <ul className={crewListClass}>
                {filteredCandidates.map((candidate) => {
                  const name = displayNameOf(candidate);
                  const isAdding = actionLoadingId === candidate.userId;
                  return (
                    <CrewRow
                      key={candidate.userId}
                      id={candidate.userId}
                      name={name}
                      avatarUrl={candidate.avatarUrl}
                      detail={[candidate.email, formatRoleLabel(candidate.role)]
                        .filter(Boolean)
                        .join(' · ')}
                    >
                      <Select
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
                        className='w-56'
                      >
                        <option value='Writer'>{tProd('members.roles.writer')}</option>
                        <option value='Artist'>{tProd('members.roles.artist')}</option>
                        <option value='Letterer'>{tProd('members.roles.letterer')}</option>
                        <option value='Editor'>{tProd('members.roles.editor')}</option>
                      </Select>
                      <Button
                        size='sm'
                        disabled={isAdding}
                        onClick={() => handleAddCandidateToSeries(candidate.userId)}
                        title={tProd('producer.seriesMembersModal.candidatePoolAddBtn')}
                      >
                        {isAdding ? (
                          <Spinner size='sm' tone='current' />
                        ) : (
                          tProd('producer.seriesMembersModal.candidatePoolAddBtn')
                        )}
                      </Button>
                    </CrewRow>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {loading && seriesMembers.length === 0 ? (
          <Skeleton className='h-40 w-full' />
        ) : seriesMembers.length + studioPublishers.length === 0 ? (
          <EmptyState
            title={tProd('producer.seriesMembersModal.rosterEmpty')}
            description={tProd('producer.seriesMembersModal.rosterEmptyDesc')}
          />
        ) : (
          <ul className={crewListClass}>
            {seriesMembers.map((m) => {
              const isProducer = isProducerMember(m);
              const role = String(m.seriesRole ?? m.studioRole ?? 'Artist');
              const isRowActionLoading = actionLoadingId === m.userId;
              return (
                <CrewRow
                  key={m.id || m.userId}
                  id={m.userId}
                  name={displayNameOf(m)}
                  avatarUrl={m.avatarUrl}
                  detail={m.email}
                  tag={
                    m.userId === currentUserId
                      ? tProd('producer.seriesMembersModal.you')
                      : undefined
                  }
                >
                  {isProducer ? (
                    <span
                      className='px-3 text-sm text-studio-ink'
                      title={tProd('producer.seriesMembersModal.producerLockTooltip')}
                    >
                      {tProd('producer.seriesMembersModal.roles.Producer')}
                    </span>
                  ) : (
                    <>
                      <Select
                        aria-label={tProd('producer.seriesMembersModal.memberRoleLabel')}
                        data-testid={`member-role-select-${m.userId}`}
                        value={
                          ASSIGNABLE_ROLES.find((r) => r.toLowerCase() === role.toLowerCase()) ??
                          'Artist'
                        }
                        disabled={isRowActionLoading}
                        onChange={(e) => void handleUpdateMemberRole(m, e.target.value)}
                        className='w-56'
                      >
                        {ASSIGNABLE_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {tProd(`producer.seriesMembersModal.roles.${r}`)}
                          </option>
                        ))}
                      </Select>
                      <button
                        type='button'
                        disabled={isRowActionLoading}
                        onClick={() => handleRemoveMember(m)}
                        title={tProd('producer.seriesMembersModal.removeMemberTooltip')}
                        aria-label={`${tProd('producer.seriesMembersModal.removeMemberTooltip')}: ${displayNameOf(m)}`}
                        className='focus-ring grid size-9 place-items-center rounded-lg text-studio-ink-muted hover:bg-studio-hover hover:text-studio-danger disabled:opacity-60'
                      >
                        <UserMinus className='size-4' aria-hidden='true' />
                      </button>
                    </>
                  )}
                </CrewRow>
              );
            })}
            {studioPublishers.map((p) => (
              <CrewRow
                key={`publisher-${p.userId}`}
                id={p.userId}
                name={p.fullName || p.email}
                detail={tProd('producer.seriesMembersModal.publisherNote')}
                data-testid={`series-publisher-${p.userId}`}
              >
                <span className='px-3 text-sm text-studio-ink-muted'>
                  {tProd('producer.seriesMembersModal.roles.Publisher')}
                </span>
              </CrewRow>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
};
