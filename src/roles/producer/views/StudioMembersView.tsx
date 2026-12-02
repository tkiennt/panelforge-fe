import React, { useState, useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueries, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { UserPlus, Trash2 } from 'lucide-react';
import { PageHeader } from '@/shared/ui/Surface';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { DashboardErrorState } from '@/shared/ui/dashboard/DashboardErrorState';
import { KpiRow } from '@/shared/ui/dashboard/KpiRow';
import { KpiCard } from '@/shared/ui/dashboard/KpiCard';
import { FilterChips } from '@/shared/ui/dashboard/FilterChips';
import { AvatarInitials } from '@/shared/ui/dashboard/AvatarInitials';
import { workspaceService, type WorkspaceMemberDto } from '@/services/workspace.service';
import { seriesService, type SeriesDto } from '@/services/series.service';
import { useConfirm } from '@/shared/context/ConfirmContext';
import { useToast } from '@/shared/context/ToastContext';
import { getStoredCurrentUserId } from '@/types';
import { isMemberPending } from '../lib/studioOverview';
import { InviteMemberModal } from '../modals/InviteMemberModal';

// Member = studio member with no craft role yet (spec D10); without it the select shows Producer.
const ROLES = ['Producer', 'Editor', 'Writer', 'Artist', 'Letterer', 'Member'] as const;

export const StudioMembersView: React.FC = () => {
  const { workspaceId = '' } = useParams<{ workspaceId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useTranslation('workspace');
  const confirm = useConfirm();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const currentUserId = getStoredCurrentUserId();
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [renderNow] = useState(() => new Date());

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
      if (wl.open > 8) overloadedCount++;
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
    } catch {
      showToast(
        t('producer.members.roleUpdateError', 'Lỗi đổi vai trò'),
        t('producer.members.roleUpdateErrorDesc', 'Không thể cập nhật vai trò thành viên'),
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
    const confirmed = await confirm({
      title: t('producer.members.deleteMemberTitle', 'Xóa thành viên'),
      description: t(
        'producer.members.deleteMemberDesc',
        { name: member.fullName || member.email },
        `Bạn có chắc muốn xóa ${member.fullName || member.email} khỏi studio?`,
      ),
      confirmText: t('common.delete', 'Xóa'),
      cancelText: t('common.cancel', 'Hủy'),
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
    } catch {
      showToast(
        t('producer.members.deleteError', 'Lỗi xóa thành viên'),
        t('producer.members.deleteErrorDesc', 'Không thể xóa thành viên khỏi studio'),
      );
    }
  };

  // Filter chips options
  const filterOptions = [
    { id: 'all', label: t('producer.members.filterAll', 'Tất cả') },
    { id: 'Producer', label: 'Producer' },
    { id: 'Editor', label: 'Editor' },
    { id: 'Writer', label: 'Writer' },
    { id: 'Artist', label: 'Artist' },
    { id: 'Letterer', label: 'Letterer' },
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
        title={t('producer.members.title', 'Nhân sự')}
        description={t(
          'producer.members.subtitle',
          'Thành viên studio, vai trò và khối lượng việc',
        )}
        actions={
          <button
            type='button'
            onClick={() => setIsInviteModalOpen(true)}
            className='inline-flex items-center gap-1.5 bg-[var(--studio-accent)] hover:bg-orange-600 text-white px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors shadow-xs cursor-pointer'
          >
            <UserPlus className='w-4 h-4' />
            <span>{t('producer.members.inviteBtn', '+ Mời thành viên')}</span>
          </button>
        }
        accentRule
      />

      {/* KPI 4 thẻ */}
      <KpiRow className='mb-3.5'>
        {/* Thẻ 1: Thành viên */}
        <KpiCard
          label={t('producer.members.kpiMembers', 'Thành viên')}
          value={kpiData.totalMembers}
          subLine={
            kpiData.pendingInvites > 0
              ? t(
                  'producer.members.pendingInvitesSub',
                  { count: kpiData.pendingInvites },
                  `${kpiData.pendingInvites} lời mời chưa nhận`,
                )
              : undefined
          }
        />

        {/* Thẻ 2: Việc đang mở */}
        <KpiCard
          label={t('producer.members.kpiOpen', 'Việc đang mở')}
          value={kpiData.totalOpen !== null ? kpiData.totalOpen : '—'}
          subLine={
            hasProgressError
              ? t('producer.members.progressDataError', 'Thiếu dữ liệu series')
              : undefined
          }
          subLineTone={hasProgressError ? 'warn' : undefined}
        />

        {/* Thẻ 3: Việc trễ */}
        <KpiCard
          label={t('producer.members.kpiOverdue', 'Việc trễ')}
          value={
            kpiData.totalOverdue !== null ? (
              <span className={cn(kpiData.totalOverdue > 0 && 'text-rose-600 dark:text-rose-400')}>
                {kpiData.totalOverdue}
              </span>
            ) : (
              '—'
            )
          }
          subLine={
            hasProgressError
              ? t('producer.members.progressDataError', 'Thiếu dữ liệu series')
              : kpiData.overdueCount !== null
                ? t(
                    'producer.members.overduePeople',
                    { count: kpiData.overdueCount },
                    `${kpiData.overdueCount} người`,
                  )
                : undefined
          }
          subLineTone={
            hasProgressError ? 'warn' : (kpiData.overdueCount ?? 0) > 0 ? 'bad' : undefined
          }
        />

        {/* Thẻ 4: Quá tải */}
        <KpiCard
          label={t('producer.members.kpiOverloaded', 'Quá tải')}
          value={
            kpiData.overloadedCount !== null ? (
              <span className='text-amber-600 dark:text-amber-400'>{kpiData.overloadedCount}</span>
            ) : (
              '—'
            )
          }
          subLine={
            hasProgressError
              ? t('producer.members.progressDataError', 'Thiếu dữ liệu series')
              : t('producer.members.overloadedSub', '> 8 việc mở')
          }
          subLineTone='warn'
        />
      </KpiRow>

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
      <Panel className='p-0 overflow-x-auto'>
        <table className='w-full text-sm text-left border-collapse min-w-[760px]'>
          <thead className='text-xs font-medium text-stone-500 dark:text-stone-400 border-b border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-900/50'>
            <tr>
              <th scope='col' className='py-2.5 px-4'>
                {t('producer.members.colMember', 'Thành viên')}
              </th>
              <th scope='col' className='py-2.5 px-3'>
                {t('producer.members.colRole', 'Vai trò')}
              </th>
              <th scope='col' className='py-2.5 px-3'>
                {t('producer.members.colSeries', 'Series')}
              </th>
              <th scope='col' className='py-2.5 px-3 w-[24%]'>
                {t('producer.members.colWorkload', 'Khối lượng')}
              </th>
              <th scope='col' className='py-2.5 px-3'>
                {t('producer.members.colStatus', 'Trạng thái')}
              </th>
              <th scope='col' className='py-2.5 px-4 text-right'>
                <span className='sr-only'>{t('producer.members.colActions', 'Hành động')}</span>
              </th>
            </tr>
          </thead>
          <tbody
            className='divide-y divide-stone-100 dark:divide-stone-800'
            data-testid='members-table-body'
          >
            {isMembersLoading && !membersFailed ? (
              <tr>
                <td colSpan={6} className='py-12 text-center text-stone-400'>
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
                <td colSpan={6} className='py-12 text-center text-stone-400'>
                  {t('producer.members.empty', 'Không có ai')}
                </td>
              </tr>
            ) : (
              filteredMembers.map((member) => {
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

                // Khối lượng thanh
                const openBarWidth = Math.min(100, Math.max(0, (wl.open - wl.overdue) * 8));
                const overdueBarWidth = Math.min(100, Math.max(0, wl.overdue * 8));

                // Ngày mời
                let invitedDaysText = t('producer.members.invitedPending', 'Chờ nhận lời mời');
                if (member.joinedAt) {
                  const joinDate = new Date(member.joinedAt);
                  if (!Number.isNaN(joinDate.getTime())) {
                    const daysAgo = Math.max(
                      0,
                      Math.floor((renderNow.getTime() - joinDate.getTime()) / 86400000),
                    );
                    invitedDaysText = `${t('producer.members.invitedPrefix', 'Mời')} ${daysAgo > 0 ? `${daysAgo} ngày` : t('common.today', 'hôm nay')} ${t('producer.members.invitedSuffix', 'trước')}`;
                  }
                }

                return (
                  <tr
                    key={member.userId}
                    className='hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors'
                    data-testid={`member-row-${member.userId}`}
                  >
                    {/* Cột 1: Thành viên */}
                    <td className='py-3 px-4'>
                      <div className='flex items-center gap-3'>
                        <AvatarInitials
                          id={member.userId}
                          name={member.fullName || member.email}
                          size={28}
                        />
                        <div className='min-w-0'>
                          <div className='font-semibold text-stone-900 dark:text-stone-100 truncate'>
                            {member.fullName || member.email}
                          </div>
                          {member.email && member.fullName && (
                            <div className='text-xs text-stone-500 dark:text-stone-400 truncate'>
                              {member.email}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Cột 2: Vai trò */}
                    <td className='py-3 px-3'>
                      <select
                        value={String(member.role || 'Artist')}
                        disabled={isSelf}
                        onChange={(e) => handleRoleChange(member, e.target.value)}
                        aria-label={`Vai trò của ${member.fullName || member.email}`}
                        className='text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 py-1 px-2 focus-ring disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed'
                      >
                        {ROLES.map((role) => (
                          <option key={role} value={role}>
                            {role}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* Cột 3: Series */}
                    <td className='py-3 px-3'>
                      {seriesNames.length > 0 ? (
                        <div className='flex flex-wrap gap-1'>
                          {seriesNames.map((name) => (
                            <span
                              key={name}
                              className='inline-block px-1.5 py-0.5 rounded text-xs font-medium bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400'
                            >
                              {name}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className='text-stone-400'>—</span>
                      )}
                    </td>

                    {/* Cột 4: Khối lượng */}
                    <td className='py-3 px-3'>
                      {isInvited ? (
                        <span className='text-stone-400'>—</span>
                      ) : (
                        <div className='flex items-center gap-2'>
                          <div className='flex-1 h-2 rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden flex'>
                            <div
                              className={wl.open > 8 ? 'bg-amber-500' : 'bg-blue-500'}
                              style={{ width: `${openBarWidth}%` }}
                            />
                            <div className='bg-rose-500' style={{ width: `${overdueBarWidth}%` }} />
                          </div>
                          <span className='text-xs text-stone-500 dark:text-stone-400 tabular-nums w-[72px] text-right shrink-0'>
                            {wl.open} {t('producer.members.tasksUnit', 'việc')}
                            {wl.overdue > 0 && (
                              <span className='text-rose-600 font-medium'>
                                {' '}
                                · {wl.overdue} {t('producer.members.lateUnit', 'trễ')}
                              </span>
                            )}
                          </span>
                        </div>
                      )}
                    </td>

                    {/* Cột 5: Trạng thái */}
                    <td className='py-3 px-3'>
                      {isInvited ? (
                        <span className='inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800'>
                          {invitedDaysText}
                        </span>
                      ) : wl.open > 8 ? (
                        <span className='inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800'>
                          {t('producer.members.overloaded', 'Quá tải')}
                        </span>
                      ) : (
                        <span className='inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800'>
                          {t('producer.members.active', 'Đang hoạt động')}
                        </span>
                      )}
                    </td>

                    {/* Cột 6: Hành động */}
                    <td className='py-3 px-4 text-right'>
                      <div className='flex items-center justify-end gap-1.5'>
                        {isInvited ? (
                          <button
                            type='button'
                            onClick={() => handleResend(member)}
                            className='px-2.5 py-1 text-xs font-semibold rounded-lg border border-stone-200 hover:bg-stone-100 dark:border-stone-700 dark:hover:bg-stone-800 transition-colors cursor-pointer'
                          >
                            {t('producer.members.resendBtn', 'Gửi lại')}
                          </button>
                        ) : isSelf ? null : (
                          <button
                            type='button'
                            onClick={() => {
                              showToast(
                                t('producer.members.viewWorkMockTitle', 'Mở việc của thành viên'),
                                member.fullName || member.email,
                              );
                            }}
                            className='px-2.5 py-1 text-xs font-medium rounded-lg border border-stone-200 hover:bg-stone-100 dark:border-stone-700 dark:hover:bg-stone-800 transition-colors cursor-pointer'
                          >
                            {t('producer.members.viewWorkBtn', 'Xem việc')}
                          </button>
                        )}

                        {!isSelf && (
                          <button
                            type='button'
                            onClick={() => handleDelete(member)}
                            title={t('producer.members.deleteMember', 'Xóa thành viên')}
                            className='p-1 text-stone-400 hover:text-rose-600 rounded-md transition-colors cursor-pointer'
                          >
                            <Trash2 className='w-3.5 h-3.5' />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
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
