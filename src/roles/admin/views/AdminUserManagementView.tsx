import { Tabs } from '@/shared/ui';
import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Search, RefreshCw, UserPlus } from 'lucide-react';
import { adminService, AdminUserItem } from '@/services/admin.service';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import { AdminUserTable } from './components/AdminUserTable';
import { AdminAssignRoleModal } from './components/AdminAssignRoleModal';
import { AdminCreateUserModal } from './components/AdminCreateUserModal';
import { SummaryBand, Button, Card } from '@/shared/ui';
import { StatBarChart } from '@/shared/ui/charts/StatBarChart';
import { adminFieldClass, useAdminToast } from './components/adminUiStyles';

const isAdminRole = (role: string) =>
  ['admin', 'administrator'].includes((role || '').toLowerCase());
const isProducer = (user: AdminUserItem) =>
  user.canCreateStudio === true && !isAdminRole(user.role);

/** onOpenUser: mở trang chi tiết tài khoản (OPS-30) thay cho hộp thoại xem nhanh cũ. */
export type UserFilters = {
  page: number;
  searchQuery: string;
  selectedRoleFilter: string;
};
export const AdminUserManagementView: React.FC<{
  initial?: UserFilters;
  onOpenUser?: (userId: string, filters: UserFilters) => void;
}> = ({ initial, onOpenUser }) => {
  const { t, lang } = useTranslation();
  const queryClient = useQueryClient();

  const roleFilters = [
    { value: 'ALL', label: t('admin.users.roles.all') },
    { value: 'Admin', label: t('admin.users.roles.admin') },
    { value: 'User', label: t('admin.users.roles.user') },
  ];
  const [page, setPage] = useState(initial?.page ?? 1);
  const [pageSize] = useState(10);

  const [searchQuery, setSearchQuery] = useState(initial?.searchQuery ?? '');
  const [selectedRoleFilter, setSelectedRoleFilter] = useState(
    initial?.selectedRoleFilter ?? 'ALL',
  );

  const [assigningUser, setAssigningUser] = useState<AdminUserItem | null>(null);
  const [creatingUser, setCreatingUser] = useState(false);
  const [selectedNewRoles, setSelectedNewRoles] = useState<string[]>(['Producer']);
  const { show: showToast } = useAdminToast();

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['adminUsers', page, pageSize],
    queryFn: () => adminService.getAllUsers(page, pageSize),
  });

  // Số đếm toàn nền tảng (không theo trang đang xem) lấy từ system-stats.
  const { data: stats } = useQuery({
    queryKey: ['adminSystemStats'],
    queryFn: () => adminService.getSystemStats(),
  });

  const users = useMemo(() => data?.items || [], [data?.items]);
  const total = data?.total || 0;
  const locale = lang === 'vi' ? 'vi-VN' : 'en-US';
  const userGrowthBars = useMemo(
    () =>
      (stats?.weeks ?? []).map((row) => ({
        key: row.start,
        label: new Date(row.start + 'T00:00:00Z').toLocaleDateString(locale, {
          day: 'numeric',
          month: 'numeric',
          timeZone: 'UTC',
        }),
        value: row.users,
      })),
    [stats?.weeks, locale],
  );
  const totalNewUsers = useMemo(
    () => userGrowthBars.reduce((sum, item) => sum + item.value, 0),
    [userGrowthBars],
  );

  const assignRoleMutation = useMutation({
    mutationFn: (variables: { userId: string; newRole: string }) =>
      adminService.assignProducer(variables),
    onSuccess: (result, variables) => {
      queryClient.invalidateQueries({ queryKey: ['adminUsers'] });
      showToast(
        result.message ||
          (result.canCreateStudio
            ? t('admin.users.toast.producerGranted')
            : t('admin.users.toast.roleUpdated', { role: result.newRole || variables.newRole })),
      );
      setAssigningUser(null);
    },
    onError: (err: any) => {
      showToast(err.message || t('admin.users.toast.updateFailed'), 'error');
    },
  });

  const handleAssignRoleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!assigningUser || assignRoleMutation.isPending) return;
    assignRoleMutation.mutate({
      userId: assigningUser.id,
      newRole: selectedNewRoles.join(', '),
    });
  };

  const filteredUsers = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return users.filter((user) => {
      const producer = isProducer(user);
      const roleDisplayName = producer ? 'producer' : user.role.toLowerCase();
      const matchesQuery =
        !q ||
        user.email.toLowerCase().includes(q) ||
        (user.fullName && user.fullName.toLowerCase().includes(q)) ||
        (user.phoneNumber && user.phoneNumber.includes(q)) ||
        user.role.toLowerCase().includes(q) ||
        roleDisplayName.includes(q);

      let matchesRole: boolean;
      if (selectedRoleFilter === 'ALL') matchesRole = true;
      else if (selectedRoleFilter === 'Admin') matchesRole = isAdminRole(user.role);
      else if (selectedRoleFilter === 'User') matchesRole = !isAdminRole(user.role);
      else matchesRole = user.role.toLowerCase() === selectedRoleFilter.toLowerCase();

      return matchesQuery && matchesRole;
    });
  }, [users, searchQuery, selectedRoleFilter]);

  const isFiltered = searchQuery.trim() !== '' || selectedRoleFilter !== 'ALL';

  const renderProjectRoles = (user: AdminUserItem) => {
    if (user.currentPlanName) {
      return <span className='text-studio-ink-muted'>{user.currentPlanName}</span>;
    }
    return (
      <span className='text-studio-ink-subtle'>
        <span aria-hidden>—</span>
        <span className='sr-only'>{t('admin.users.table.noPlan')}</span>
      </span>
    );
  };

  return (
    <>
      <header className='flex flex-wrap items-center justify-end gap-2'>
        <h1 className='sr-only'>{t('admin.users.title')}</h1>
        <>
          <Button
            onClick={() => refetch()}
            loading={isFetching}
            leadingIcon={<RefreshCw className='w-4 h-4' />}
          >
            {t('admin.users.refresh')}
          </Button>
          <Button
            variant={creatingUser || assigningUser ? 'secondary' : 'primary'}
            onClick={() => setCreatingUser(true)}
            leadingIcon={<UserPlus className='w-4 h-4' />}
          >
            {t('admin.users.create')}
          </Button>
        </>
      </header>

      <SummaryBand
        className='admin-metrics'
        items={[
          {
            visible: Boolean(stats?.totalUsers ?? total),
            label: t('admin.users.summary.total'),
            value: stats?.totalUsers ?? total,
          },
          {
            visible: Boolean(stats?.admins),
            label: t('admin.users.summary.admins'),
            value: stats?.admins ?? 0,
          },
          {
            visible: Boolean(stats?.registeredUsers),
            label: t('admin.users.summary.users'),
            value: stats?.registeredUsers ?? 0,
          },
          {
            visible: Boolean(stats?.totalWorkspaces),
            label: t('admin.users.summary.studios'),
            value: stats?.totalWorkspaces ?? 0,
          },
        ].filter((item) => item.visible)}
      />

      <div className='flex flex-wrap items-center gap-3'>
        <div className='relative flex-1 min-w-[240px]'>
          <Search
            className='w-4 h-4 text-studio-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none'
            aria-hidden
          />
          <input
            type='search'
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('admin.users.searchPlaceholder')}
            aria-label={t('admin.users.searchAriaLabel')}
            className={cn(adminFieldClass, 'pl-9')}
          />
        </div>
        <Tabs
          idPrefix='users-role'
          aria-label={t('admin.users.roleFilterAriaLabel')}
          value={selectedRoleFilter}
          onChange={(id) => setSelectedRoleFilter(id as typeof selectedRoleFilter)}
          items={roleFilters.map((r) => ({ id: r.value, label: r.label }))}
        />
      </div>
      <div
        role='tabpanel'
        id={`users-role-panel-${selectedRoleFilter}`}
        aria-labelledby={`users-role-tab-${selectedRoleFilter}`}
      >
        <AdminUserTable
          filteredUsers={filteredUsers}
          total={total}
          page={page}
          pageSize={pageSize}
          loading={isLoading}
          isError={isError}
          isFiltered={isFiltered}
          onRetry={() => refetch()}
          setPage={setPage}
          setAssigningUser={setAssigningUser}
          setSelectedNewRoles={setSelectedNewRoles}
          setInspectUser={(user) =>
            onOpenUser?.(user.id, { page, searchQuery, selectedRoleFilter })
          }
          renderProjectRoles={renderProjectRoles}
        />
      </div>
      {userGrowthBars.length > 0 && (
        <Card
          className='admin-frame'
          title={t('admin.users.growth.title')}
          description={t('admin.users.growth.description', { count: totalNewUsers })}
        >
          <div className='min-w-0' data-testid='admin-user-growth-chart'>
            <StatBarChart
              ariaLabel={t('admin.users.growth.title')}
              valueLabel={t('admin.users.growth.valueLabel')}
              data={userGrowthBars}
              height={140}
              formatValue={(n) => n.toLocaleString(locale)}
            />
          </div>
        </Card>
      )}

      {assigningUser && (
        <AdminAssignRoleModal
          user={assigningUser}
          selectedNewRoles={selectedNewRoles}
          setSelectedNewRoles={setSelectedNewRoles}
          onClose={() => setAssigningUser(null)}
          onSubmit={handleAssignRoleSubmit}
          isSubmitting={assignRoleMutation.isPending}
        />
      )}
      {creatingUser && (
        <AdminCreateUserModal
          onClose={() => setCreatingUser(false)}
          onCreated={(user) => {
            queryClient.invalidateQueries({ queryKey: ['adminUsers'] });
            setCreatingUser(false);
            showToast(t('admin.users.toast.userCreated', { email: user.email }));
          }}
        />
      )}
    </>
  );
};

// Export alias for UI Architecture compliance
export const AdminUserManagement = AdminUserManagementView;
