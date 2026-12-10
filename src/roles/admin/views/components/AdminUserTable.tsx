import React from 'react';
import { ChevronRight, Shield } from 'lucide-react';
import { AdminUserItem } from '@/services/admin.service';
import { useTranslation } from '@/lib/i18n';
import { AdminBadge, AdminButton, AdminPagination, AdminTableState } from './AdminUi';
import { adminTable } from './adminUiStyles';

interface AdminUserTableProps {
  filteredUsers: AdminUserItem[];
  total: number;
  page: number;
  pageSize: number;
  loading: boolean;
  isError?: boolean;
  isFiltered?: boolean;
  onRetry?: () => void;
  setPage: React.Dispatch<React.SetStateAction<number>>;
  setAssigningUser: (user: AdminUserItem) => void;
  setSelectedNewRoles: (roles: string[]) => void;
  setInspectUser: (user: AdminUserItem) => void;
  renderProjectRoles: (user: AdminUserItem) => React.ReactNode;
}

const COLS = 7;

export const AdminUserTable: React.FC<AdminUserTableProps> = ({
  filteredUsers,
  total,
  page,
  pageSize,
  loading,
  isError,
  isFiltered,
  onRetry,
  setPage,
  setAssigningUser,
  setSelectedNewRoles,
  setInspectUser,
  renderProjectRoles,
}) => {
  const { t, lang } = useTranslation();
  const locale = lang === 'en' ? 'en-US' : 'vi-VN';
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const body = () => {
    if (loading)
      return (
        <AdminTableState colSpan={COLS} kind='loading' message={t('admin.users.table.loading')} />
      );
    if (isError)
      return (
        <AdminTableState
          colSpan={COLS}
          kind='error'
          message={t('admin.users.table.loadError')}
          action={
            onRetry && (
              <AdminButton size='sm' onClick={onRetry}>
                {t('admin.users.table.retry')}
              </AdminButton>
            )
          }
        />
      );
    if (filteredUsers.length === 0)
      return isFiltered ? (
        <AdminTableState
          colSpan={COLS}
          kind='no-results'
          message={t('admin.users.table.noResults')}
          hint={t('admin.users.table.noResultsHint')}
        />
      ) : (
        <AdminTableState colSpan={COLS} kind='empty' message={t('admin.users.table.empty')} />
      );

    return filteredUsers.map((user) => {
      const admin = ['admin', 'administrator'].includes((user.role || '').toLowerCase());
      const name = user.fullName || user.email;
      const open = () => setInspectUser(user);
      return (
        <tr key={user.id} className={`${adminTable.tr} cursor-pointer`} onClick={open}>
          <td className={adminTable.td}>
            <div className='flex items-center gap-3 min-w-[220px]'>
              <div
                className='size-9 rounded-full bg-admin-subtle border border-admin-line text-admin-ink flex items-center justify-center font-semibold text-sm shrink-0'
                aria-hidden
              >
                {name.charAt(0).toUpperCase()}
              </div>
              <div className='min-w-0'>
                <button
                  type='button'
                  onClick={(e) => {
                    e.stopPropagation();
                    open();
                  }}
                  aria-label={t('admin.users.table.open', { name })}
                  className='font-semibold text-admin-ink-strong text-left break-words hover:text-admin-accent-text focus-visible:outline-2 focus-visible:outline-admin-accent rounded'
                >
                  {user.fullName || (
                    <span className='text-admin-muted font-normal'>
                      {t('admin.users.table.unnamed')}
                    </span>
                  )}
                </button>
                <div className='text-xs text-admin-muted break-all'>{user.email}</div>
              </div>
            </div>
          </td>
          <td className={adminTable.td}>
            {admin ? (
              <AdminBadge tone='info'>{t('admin.users.roles.admin')}</AdminBadge>
            ) : user.canCreateStudio ? (
              <AdminBadge tone='accent'>{t('admin.users.roles.producer')}</AdminBadge>
            ) : (
              <span className='text-admin-ink'>{t('admin.users.roles.user')}</span>
            )}
          </td>
          <td className={adminTable.td}>
            {!user.isActive ? (
              <AdminBadge tone='danger'>{t('admin.users.table.statusLocked')}</AdminBadge>
            ) : user.isEmailConfirmed ? (
              <AdminBadge tone='success'>{t('admin.users.table.statusActive')}</AdminBadge>
            ) : (
              <AdminBadge tone='warning'>{t('admin.users.table.statusUnverified')}</AdminBadge>
            )}
          </td>
          <td className={adminTable.td}>
            {user.twoFactorEnabled ? (
              <span className='inline-flex items-center gap-1 whitespace-nowrap text-emerald-700'>
                <Shield className='size-3.5' aria-hidden />
                {t('admin.users.table.twoFactorEnabled')}
              </span>
            ) : (
              <span className='whitespace-nowrap text-admin-muted'>
                {t('admin.users.table.twoFactorDisabled')}
              </span>
            )}
          </td>
          <td className={adminTable.td}>{renderProjectRoles(user)}</td>
          <td className={`${adminTable.td} whitespace-nowrap tabular-nums text-admin-muted`}>
            {user.createdAt ? new Date(user.createdAt).toLocaleDateString(locale) : '—'}
          </td>
          <td className={`${adminTable.td} text-right`}>
            <div className='flex items-center justify-end gap-1'>
              <AdminButton
                size='sm'
                onClick={(e) => {
                  e.stopPropagation();
                  setAssigningUser(user);
                  setSelectedNewRoles(
                    user.canCreateStudio && !admin ? ['Producer'] : [user.role || 'User'],
                  );
                }}
              >
                {t('admin.users.table.assignRole')}
              </AdminButton>
              <ChevronRight className='size-4 text-admin-muted' aria-hidden />
            </div>
          </td>
        </tr>
      );
    });
  };

  return (
    <div className='bg-admin-card rounded-2xl border border-admin-line overflow-hidden'>
      <div className={adminTable.wrap}>
        <table className={adminTable.table}>
          <thead className={adminTable.thead}>
            <tr>
              <th className={adminTable.th}>{t('admin.users.table.colUser')}</th>
              <th className={adminTable.th}>{t('admin.users.table.colRole')}</th>
              <th className={adminTable.th}>{t('admin.users.table.colStatus')}</th>
              <th className={adminTable.th}>{t('admin.users.table.col2fa')}</th>
              <th className={adminTable.th}>{t('admin.users.table.colPlan')}</th>
              <th className={adminTable.th}>{t('admin.users.table.colRegisteredAt')}</th>
              <th className={`${adminTable.th} text-right`}>{t('admin.users.table.colActions')}</th>
            </tr>
          </thead>
          <tbody className={adminTable.tbody}>{body()}</tbody>
        </table>
      </div>
      <AdminPagination
        page={page}
        totalPages={totalPages}
        shown={filteredUsers.length}
        total={total}
        unit={t('admin.users.table.unit')}
        disabled={loading}
        onPageChange={setPage}
      />
    </div>
  );
};
