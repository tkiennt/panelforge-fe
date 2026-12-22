import React, { useState, useMemo } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueries, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { UserPlus, Trash2, Users, ListTodo, AlertTriangle, Gauge } from 'lucide-react';
import { buildStudioBoardUrl } from '@/app/routePaths';
import { NeedsYouPanel, type NeedsYouItem } from '@/shared/features/needs-you/NeedsYouPanel';
import { PageHeader } from '@/shared/ui/Surface';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { DashboardErrorState } from '@/shared/ui/dashboard/DashboardErrorState';
import { SummaryBand } from '@/shared/ui/dashboard/SummaryBand';
import { MiniBars } from '@/shared/ui/dashboard/MiniBars';
import { FilterChips } from '@/shared/ui/dashboard/FilterChips';
import { AvatarInitials } from '@/shared/ui/dashboard/AvatarInitials';
import { BulletBar } from '@/shared/ui/dashboard/BulletBar';
import {
  Badge,
  Button,
  DataTable,
  IconButton,
  Pagination,
  Select,
  useClientPagination,
} from '@/shared/ui';
import { workspaceService, type WorkspaceMemberDto } from '@/services/workspace.service';
import { seriesService, type SeriesDto } from '@/services/series.service';
import { useConfirm } from '@/shared/context/ConfirmContext';
import { useToast } from '@/shared/context/ToastContext';
import { getStoredCurrentUserId } from '@/types';
import { isMemberPending } from '../lib/studioOverview';
import { InviteMemberModal } from '../modals/InviteMemberModal';

/** Open tasks above this count mark a member as overloaded. */
const OVERLOAD_THRESHOLD = 8;

// Spec D10, Q44: a studio role is only Producer, Publisher or Member; craft roles are set per series.
// Producer chỉ xếp người vào Studio là Thành viên hoặc Publisher (Kiên chốt 2026-12-11); vai Producer hiện có vẫn hiển thị.
const STUDIO_ROLES = ['Member', 'Publisher'] as const;

const MEMBER_PAGE_SIZE = 20;

export const StudioMembersView: React.FC = () => {
  const { workspaceId = '' } = useParams<{ workspaceId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useTranslation('workspace');
  const navigate = useNavigate();
  const confirm = useConfirm();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const currentUserId = getStoredCurrentUserId();
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);

  // URL Query param ?filter=
  const currentFilter = searchParams.get('filter') || 'all';
  const handleFilterChange = (newFilter: string) => {
    const next = new URLSearchParams(searchParams);
    if (newFilter === 'all') {
      next.delete('filter');
    } else {
      next.set('filter', newFilter);
    }
    setSearchParams(next);
  };

  // 1. Tải danh sách thành viên studio
  const {
    data: members = [],
    isLoading: isMembersLoading,
    isError: isMembersError,
    errorUpdateCount: membersErrorCount,
    refetch: refetchMembers,
  } = useQuery({
    queryKey: ['workspace', workspaceId, 'members'],
    queryFn: () => workspaceService.getMembers(workspaceId),
    enabled: Boolean(workspaceId),
  });

  // A refetch with no data drops back to pending; once a query has failed, keep its error widget
  // mounted through the retry so the countdown, backoff and attempt dots carry on.
  const membersFailed = isMembersError || (isMembersLoading && membersErrorCount > 0);

  // 2. Tải danh sách series của Studio
  const { data: seriesList = [] } = useQuery({
    queryKey: ['workspace', workspaceId, 'series'],
    queryFn: () => seriesService.getSeriesList(workspaceId),
    enabled: Boolean(workspaceId),
  });

  // 3. Tải workload / progress của từng series
  const progressQueries = useQueries({
    queries: seriesList.map((series) => ({
      queryKey: ['series', series.id, 'progress'],
      queryFn: () => seriesService.getSeriesProgress(series.id),
      enabled: Boolean(series.id),
      staleTime: 60_000,
    })),
  });

  const hasProgressError = progressQueries.some((q) => q.isError);

  // Gom workload của từng thành viên qua mọi series
  const memberWorkloadMap = useMemo(() => {
    const map = new Map<
      string,
      { open: number; overdue: number; waitingReview: number; seriesMap: Map<string, string> }
    >();

    progressQueries.forEach((q, idx) => {
      const series = seriesList[idx];
      const prog = q.data;
      if (!prog || !series) return;

      prog.workload?.forEach((w) => {
        const existing = map.get(w.userId) || {
          open: 0,
          overdue: 0,
          waitingReview: 0,
          seriesMap: new Map<string, string>(),
        };

        existing.open += w.open || 0;
        existing.overdue += w.overdue || 0;
        existing.waitingReview += w.waitingReview || 0;
        existing.seriesMap.set(series.id, series.title);
        map.set(w.userId, existing);
      });
    });

    return map;
  }, [progressQueries, seriesList]);

  // One shared scale so the threshold mark sits at the same spot on every row.
  const workloadScale = useMemo(() => {
    let maxOpen = 0;
    memberWorkloadMap.forEach((wl) => {
      maxOpen = Math.max(maxOpen, wl.open);
    });
    return Math.max(OVERLOAD_THRESHOLD * 1.5, maxOpen);
  }, [memberWorkloadMap]);

  // Decisions first: who is late or over the limit, each with a way into their tasks.
  const decideItems = useMemo<NeedsYouItem[]>(() => {
    const items: NeedsYouItem[] = [];
    members.forEach((m) => {
      if (isMemberPending(m)) return;
      const wl = memberWorkloadMap.get(m.userId);
      const assigneeId = m.userId === currentUserId ? 'me' : m.userId;
      if (!wl) return;
      const name = m.fullName || m.email;
      if (wl.overdue > 0) {
        items.push({
          id: `late-${m.userId}`,
          severity: 'bad',
          title: t('producer.members.decide.lateTitle', { name, count: wl.overdue }),
          description: t('producer.members.decide.lateDesc', { open: wl.open }),
          actionLabel: t('producer.members.decide.lateAction'),
          href: buildStudioBoardUrl(workspaceId, { assigneeId, flags: 'overdue' }),
        });
      }
      if (wl.open > OVERLOAD_THRESHOLD) {
        items.push({
          id: `overload-${m.userId}`,
          severity: 'warn',
          title: t('producer.members.decide.overloadTitle', { name }),
          description: t('producer.members.decide.overloadDesc', {
            open: wl.open,
            limit: OVERLOAD_THRESHOLD,
          }),
          actionLabel: t('producer.members.decide.overloadAction'),
          href: buildStudioBoardUrl(workspaceId, { assigneeId }),
        });
      }
    });
    return items.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'bad' ? -1 : 1));
  }, [members, memberWorkloadMap, workspaceId, currentUserId, t]);
  // Stay mounted once shown, so clearing the last item plays the "all done" line.
  const [decideShown, setDecideShown] = useState(false);
  if (decideItems.length > 0 && !decideShown) setDecideShown(true);

  // Tính toán 4 thẻ KPI
  const kpiData = useMemo(() => {
    const totalMembers = members.length;
    const pendingInvites = members.filter((m) => isMemberPending(m)).length;

    if (hasProgressError) {
      return {
        totalMembers,
        pendingInvites,
        totalOpen: null,
        totalOverdue: null,
        overdueCount: null,
        overloadedCount: null,
      };
    }

    let totalOpen = 0;
    let totalOverdue = 0;
    let overdueCount = 0;
    let overloadedCount = 0;

    memberWorkloadMap.forEach((wl) => {
      totalOpen += wl.open;
      totalOverdue += wl.overdue;
      if (wl.overdue > 0) overdueCount++;
      if (wl.open > OVERLOAD_THRESHOLD) overloadedCount++;
    });

    return {
      totalMembers,
      pendingInvites,
      totalOpen,
      totalOverdue,
      overdueCount,
      overloadedCount,
    };
  }, [members, hasProgressError, memberWorkloadMap]);

  const workloadBars = members
    .map((m) => ({ name: m.fullName, open: memberWorkloadMap.get(m.userId)?.open ?? 0 }))
    .sort((a, b) => b.open - a.open);
  const membersMeter = (value: number | null, max: number | null, key: string) =>
    value !== null && max ? { value, max, label: t(key, { value, max }) } : undefined;

  // Lọc danh sách thành viên theo filter
  const filteredMembers = useMemo(() => {
    return members.filter((m) => {
      const isInvited = isMemberPending(m);
      const wl = memberWorkloadMap.get(m.userId) || { open: 0, overdue: 0 };

      if (currentFilter === 'all') return true;
      if (currentFilter === 'late') return wl.overdue > 0;
      if (currentFilter === 'invited') return isInvited;

      const roleStr = String(m.role || '').toLowerCase();
      return roleStr === currentFilter.toLowerCase();
    });
  }, [members, currentFilter, memberWorkloadMap]);
  const memberPage = useClientPagination(filteredMembers, MEMBER_PAGE_SIZE, currentFilter);

  // Hành động: Đổi vai trò có xác nhận
  const handleRoleChange = async (member: WorkspaceMemberDto, newRole: string) => {
    const confirmed = await confirm({
      title: t('producer.members.changeRoleTitle', 'Đổi vai trò thành viên'),
      description: t(
        'producer.members.changeRoleDesc',
        { name: member.fullName || member.email },
        `Đổi vai trò ${member.fullName || member.email} → ${newRole}?`,
      ),
      confirmText: t('producer.members.changeRoleConfirm', 'Xác nhận'),
      cancelText: t('common.cancel', 'Hủy'),
    });

    if (!confirmed) return;

    try {
      await workspaceService.updateMemberRole(workspaceId, member.userId, { newRole });
      showToast(
        t('producer.members.roleUpdatedTitle', 'Đã đổi vai trò'),
        `${member.fullName || member.email} → ${newRole}`,
      );
      void refetchMembers();
      void queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'members'] });
    } catch (err) {
      // BE explains refusals such as "remove from series before switching to Publisher".
      showToast(
        t('producer.members.roleUpdateError', 'Lỗi đổi vai trò'),
        err instanceof Error && err.message
          ? err.message
          : t('producer.members.roleUpdateErrorDesc', 'Không thể cập nhật vai trò thành viên'),
      );
    }
  };

  // Hành động: Gửi lại lời mời bằng userId
  const handleResend = async (member: WorkspaceMemberDto) => {
    try {
      await workspaceService.resendInvitation(workspaceId, member.userId);
      showToast(
        t('producer.members.resendSuccess', 'Đã gửi lại lời mời'),
        member.fullName || member.email,
      );
    } catch {
      showToast(
        t('producer.members.resendError', 'Lỗi gửi lời mời'),
        t('producer.members.resendErrorDesc', 'Không thể gửi lại lời mời'),
      );
    }
  };

  // Hành động: Xoá thành viên có xác nhận
  const handleDelete = async (member: WorkspaceMemberDto) => {
    const name = member.fullName || member.email;
    const open = memberWorkloadMap.get(member.userId)?.open ?? 0;
    const confirmed = await confirm({
      title: t('producer.members.removeTitle', { name }),
      description: t('producer.members.removeDesc', { name }),
      confirmText: t('producer.members.removeConfirm'),
      cancelText: t('producer.members.removeCancel'),
      children: (
        <p className='mt-3 text-sm text-studio-ink'>
          {open > 0
            ? t('producer.members.removeOpenWork', { count: open })
            : t('producer.members.removeNoWork')}
        </p>
      ),
      variant: 'danger',
    });

    if (!confirmed) return;

    try {
      await workspaceService.removeMember(workspaceId, member.userId);
      showToast(
        t('producer.members.deleteSuccess', 'Đã xóa thành viên'),
        member.fullName || member.email,
      );
      void refetchMembers();
      void queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'members'] });
    } catch (err) {
      showToast(
        t('producer.members.deleteError'),
        err instanceof Error && err.message ? err.message : t('producer.members.deleteErrorDesc'),
      );
    }
  };

  // Filter chips options
  const filterOptions = [
    { id: 'all', label: t('producer.members.filterAll', 'Tất cả') },
    ...STUDIO_ROLES.map((role) => ({ id: role, label: role })),
    { id: 'late', label: t('producer.members.filterLate', 'Có việc trễ') },
    { id: 'invited', label: t('producer.members.filterInvited', 'Chờ nhận lời mời') },
  ];

  return (
    <div
      className='flex flex-col gap-3.5 px-7 pt-5 pb-10 min-w-0 max-md:p-4'
      data-testid='studio-members-view'
    >
      {/* Header với nút + Mời thành viên */}
      <PageHeader
        eyebrow={t('producerStudioOverview.header.eyebrow')}
        title={t('producer.members.title', 'Nhân sự')}
        actions={
          <Button
            variant='primary'
            leadingIcon={<UserPlus aria-hidden='true' />}
            onClick={() => setIsInviteModalOpen(true)}
          >
            {t('producer.members.inviteBtn')}
          </Button>
        }
        accentRule
      />

      <SummaryBand
        variant='tinted'
        aria-label={t('producer.members.bandLabel')}
        data-testid='members-summary'
        items={[
          {
            id: 'members',
            icon: <Users aria-hidden='true' />,
            label: t('producer.members.kpiMembers', 'Thành viên'),
            value: kpiData.totalMembers,
            hint:
              kpiData.pendingInvites > 0
                ? t('producer.members.pendingInvitesSub', { count: kpiData.pendingInvites })
                : undefined,
            tone: 'default',
            meter:
              kpiData.totalMembers > 0
                ? {
                    value: kpiData.totalMembers - kpiData.pendingInvites,
                    max: kpiData.totalMembers,
                    label: t('producer.members.meterActive', {
                      value: kpiData.totalMembers - kpiData.pendingInvites,
                      max: kpiData.totalMembers,
                    }),
                  }
                : undefined,
            onActivate:
              kpiData.pendingInvites > 0 ? () => handleFilterChange('invited') : undefined,
          },
          {
            id: 'open',
            icon: <ListTodo aria-hidden='true' />,
            label: t('producer.members.kpiOpen', 'Việc đang mở'),
            value: kpiData.totalOpen ?? '—',
            hint: hasProgressError ? t('producer.members.progressDataError') : undefined,
            tone: 'default',
            visual: workloadBars.some((w) => w.open > 0) ? (
              <MiniBars
                tone='doing'
                height={28}
                highlightLast={false}
                label={t('producer.members.workloadAria')}
                data={workloadBars.map((w) => ({ value: w.open, title: `${w.name}: ${w.open}` }))}
              />
            ) : undefined,
            muted: kpiData.totalOpen === 0,
          },
          {
            id: 'overdue',
            icon: <AlertTriangle aria-hidden='true' />,
            label: t('producer.members.kpiOverdue', 'Việc trễ'),
            value: kpiData.totalOverdue ?? '—',
            hint: hasProgressError
              ? t('producer.members.progressDataError')
              : kpiData.overdueCount
                ? t('producer.members.overduePeople', { count: kpiData.overdueCount })
                : undefined,
            tone: 'danger',
            meter: membersMeter(
              kpiData.totalOverdue,
              kpiData.totalOpen,
              'producer.members.meterOverdue',
            ),
            muted: kpiData.totalOverdue === 0,
            onActivate: kpiData.totalOverdue ? () => handleFilterChange('late') : undefined,
          },
          {
            id: 'overloaded',
            icon: <Gauge aria-hidden='true' />,
            label: t('producer.members.kpiOverloaded', 'Quá tải'),
            value: kpiData.overloadedCount ?? '—',
            hint: hasProgressError
              ? t('producer.members.progressDataError')
              : t('producer.members.overloadedSub', '> 8 việc mở'),
            tone: 'warning',
            meter: membersMeter(
              kpiData.overloadedCount,
              kpiData.totalMembers,
              'producer.members.meterOverloaded',
            ),
            muted: kpiData.overloadedCount === 0,
          },
        ]}
      />

      {decideShown && (
        <NeedsYouPanel
          emphasis
          className='mb-3.5'
          items={decideItems}
          isLoading={false}
          limit={6}
          labels={{
            title: t('producer.members.decide.title'),
            note: t('producer.members.decide.note'),
            empty: t('producer.members.decide.empty'),
            showAll: t('producer.members.decide.showAll', { count: decideItems.length }),
            showLess: t('producer.members.decide.showLess'),
          }}
          testIds={{
            panel: 'panel-members-decide',
            item: (id) => `members-decide-${id}`,
            empty: 'members-decide-empty',
          }}
        />
      )}

      {/* Filter Chips 8 options */}
      <div className='mb-3.5' data-testid='members-filter-chips'>
        <FilterChips
          options={filterOptions}
          value={currentFilter}
          onChange={handleFilterChange}
          aria-label={t('producer.members.filterAria', 'Lọc thành viên')}
        />
      </div>

      {/* Bảng 6 cột */}
      <Panel flush className='overflow-hidden'>
        <DataTable minWidth={760} className='[&_td]:align-middle'>
          <thead>
            <tr>
              <th scope='col'>{t('producer.members.colMember', 'Thành viên')}</th>
              <th scope='col'>{t('producer.members.colRole', 'Vai trò')}</th>
              <th scope='col'>{t('producer.members.colSeries', 'Series')}</th>
              <th scope='col' className='w-[24%]'>
                {t('producer.members.colWorkload', 'Khối lượng')}
                <span className='ml-1.5 font-normal text-studio-ink-subtle dark:text-stone-500'>
                  {t('producer.members.workloadTargetNote', { limit: OVERLOAD_THRESHOLD })}
                </span>
              </th>
              <th scope='col'>{t('producer.members.colStatus', 'Trạng thái')}</th>
              <th scope='col' className='text-right'>
                <span className='sr-only'>{t('producer.members.colActions', 'Hành động')}</span>
              </th>
            </tr>
          </thead>
          <tbody data-testid='members-table-body'>
            {isMembersLoading && !membersFailed ? (
              <tr>
                <td colSpan={6} className='py-12 text-center text-studio-ink-subtle'>
                  {t('common.loading', 'Đang tải dữ liệu...')}
                </td>
              </tr>
            ) : membersFailed ? (
              <tr>
                <td colSpan={6}>
                  <DashboardErrorState
                    title={t('producer.members.loadError', 'Không tải được danh sách thành viên')}
                    onRetry={() => refetchMembers({ throwOnError: true })}
                  />
                </td>
              </tr>
            ) : filteredMembers.length === 0 ? (
              <tr>
                <td colSpan={6} className='py-12 text-center text-studio-ink-subtle'>
                  {t('producer.members.empty', 'Không có ai')}
                </td>
              </tr>
            ) : (
              memberPage.pageItems.map((member) => {
                const isInvited = isMemberPending(member);
                const isSelf = member.userId === currentUserId;
                const wl = memberWorkloadMap.get(member.userId) || {
                  open: 0,
                  overdue: 0,
                  waitingReview: 0,
                  seriesMap: new Map(),
                };

                // Series tham gia
                const seriesNames = Array.from(wl.seriesMap.values());

                const invitedDaysText = member.joinedAt
                  ? t('producer.members.invited')
                  : t('producer.members.invitedPending');

                return (
                  <tr key={member.userId} data-testid={`member-row-${member.userId}`}>
                    {/* Cột 1: Thành viên */}
                    <td>
                      <div className='flex items-center gap-3'>
                        <AvatarInitials
                          id={member.userId}
                          name={member.fullName || member.email}
                          size={28}
                        />
                        <div className='min-w-0'>
                          <div className='font-semibold text-studio-ink dark:text-stone-100 truncate'>
                            {member.fullName || member.email}
                          </div>
                          {member.email && member.fullName && (
                            <div className='text-xs text-studio-ink-subtle dark:text-stone-400 truncate'>
                              {member.email}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Cột 2: Vai trò */}
                    <td>
                      <Select
                        value={String(member.role || 'Member')}
                        disabled={isSelf}
                        onChange={(e) => handleRoleChange(member, e.target.value)}
                        aria-label={t('producer.members.roleOf', {
                          name: member.fullName || member.email,
                        })}
                        className='h-8 w-32 py-0 text-xs'
                      >
                        {/* Vai cũ (Producer, vai sáng tác) vẫn hiện nhưng không chọn lại được. */}
                        {member.role &&
                          !STUDIO_ROLES.includes(
                            String(member.role) as (typeof STUDIO_ROLES)[number],
                          ) && (
                            <option value={String(member.role)} disabled>
                              {String(member.role)}
                            </option>
                          )}
                        {STUDIO_ROLES.map((role) => (
                          <option key={role} value={role}>
                            {role}
                          </option>
                        ))}
                      </Select>
                    </td>

                    {/* Cột 3: Series */}
                    <td>
                      {seriesNames.length > 0 ? (
                        <div className='flex flex-wrap gap-1'>
                          {seriesNames.map((name) => (
                            <span
                              key={name}
                              className='inline-block px-1.5 py-0.5 rounded text-xs font-medium bg-studio-hover dark:bg-stone-800 text-studio-ink-muted dark:text-stone-400'
                            >
                              {name}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className='text-studio-ink-subtle'>—</span>
                      )}
                    </td>

                    {/* Cột 4: Khối lượng */}
                    <td>
                      {isInvited ? (
                        <span className='text-studio-ink-subtle'>—</span>
                      ) : (
                        <div className='flex items-center gap-2'>
                          <BulletBar
                            segments={[
                              {
                                value: wl.open - wl.overdue,
                                className:
                                  wl.open > OVERLOAD_THRESHOLD ? 'bg-amber-500' : 'bg-blue-500',
                              },
                              { value: wl.overdue, className: 'bg-rose-500' },
                            ]}
                            target={OVERLOAD_THRESHOLD}
                            max={workloadScale}
                            label={t('producer.members.workloadAria', {
                              open: wl.open,
                              overdue: wl.overdue,
                              limit: OVERLOAD_THRESHOLD,
                            })}
                          />
                          <span className='text-xs text-studio-ink-muted tabular-nums w-[72px] text-right shrink-0'>
                            {wl.open} {t('producer.members.tasksUnit', 'việc')}
                            {wl.overdue > 0 && (
                              <span className='font-medium text-studio-danger'>
                                {' '}
                                · {wl.overdue} {t('producer.members.lateUnit', 'trễ')}
                              </span>
                            )}
                          </span>
                        </div>
                      )}
                    </td>

                    {/* Cột 5: Trạng thái */}
                    <td>
                      {isInvited ? (
                        <Badge tone='warning' size='sm'>
                          {invitedDaysText}
                        </Badge>
                      ) : wl.open > OVERLOAD_THRESHOLD ? (
                        <Badge tone='warning' size='sm' className='font-semibold'>
                          {t('producer.members.overloaded', 'Quá tải')}
                        </Badge>
                      ) : (
                        <span className='text-xs font-medium text-studio-success'>
                          {t('producer.members.active', 'Đang hoạt động')}
                        </span>
                      )}
                    </td>

                    {/* Cột 6: Hành động */}
                    <td className='text-right'>
                      <div className='flex items-center justify-end gap-1.5'>
                        {isInvited ? (
                          <Button size='sm' onClick={() => handleResend(member)}>
                            {t('producer.members.resendBtn', 'Gửi lại')}
                          </Button>
                        ) : isSelf ? null : (
                          <Button
                            size='sm'
                            onClick={() =>
                              navigate(
                                buildStudioBoardUrl(workspaceId, { assigneeId: member.userId }),
                              )
                            }
                          >
                            {t('producer.members.viewWorkBtn', 'Xem việc')}
                          </Button>
                        )}
                        {!isSelf && (
                          <IconButton
                            size='sm'
                            variant='ghost'
                            icon={<Trash2 aria-hidden='true' />}
                            aria-label={t('producer.members.removeAria', {
                              name: member.fullName || member.email,
                            })}
                            title={t('producer.members.deleteMember')}
                            onClick={() => handleDelete(member)}
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </DataTable>
        {memberPage.totalPages > 1 && (
          <Pagination
            page={memberPage.page}
            totalPages={memberPage.totalPages}
            onPageChange={memberPage.setPage}
            shown={memberPage.pageItems.length}
            total={memberPage.total}
            unit={t('producer.members.memberUnit')}
          />
        )}
      </Panel>

      {/* Modal Mời thành viên */}
      <InviteMemberModal
        isOpen={isInviteModalOpen}
        workspaceId={workspaceId}
        onClose={() => setIsInviteModalOpen(false)}
        onInvited={() => {
          setIsInviteModalOpen(false);
          void refetchMembers();
          void queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId, 'members'] });
        }}
        onShowToast={showToast}
      />
    </div>
  );
};
