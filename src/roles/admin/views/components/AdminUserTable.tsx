import { StatusText } from '@/shared/ui/dashboard/StatusText';
import React from 'react';
import { ChevronRight } from 'lucide-react';
import { AdminUserItem } from '@/services/admin.service';
import { useTranslation } from '@/lib/i18n';
import { Button, Pagination, TableStateRow } from '@/shared/ui';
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
        <TableStateRow
          emptyTestId='admin-table-empty'
          colSpan={COLS}
          kind='loading'
          message={t('admin.users.table.loading')}
        />
      );
    if (isError)
      return (
        <TableStateRow
          emptyTestId='admin-table-empty'
          colSpan={COLS}
          kind='error'
          message={t('admin.users.table.loadError')}
          action={
            onRetry && (
              <Button size='sm' onClick={onRetry}>
                {t('admin.users.table.retry')}
              </Button>
            )
          }
        />
      );
    if (filteredUsers.length === 0)
      return isFiltered ? (
        <TableStateRow
          emptyTestId='admin-table-empty'
          colSpan={COLS}
          kind='no-results'
          message={t('admin.users.table.noResults')}
          hint={t('admin.users.table.noResultsHint')}
        />
      ) : (
        <TableStateRow
          emptyTestId='admin-table-empty'
          colSpan={COLS}
          kind='empty'
          message={t('admin.users.table.empty')}
        />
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
                className='size-9 rounded-full bg-studio-hover border border-studio-line text-studio-ink-muted flex items-center justify-center font-semibold text-sm shrink-0'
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
                  className='font-semibold text-studio-ink text-left break-words hover:text-studio-accent-text focus-visible:outline-2 focus-visible:outline-studio-accent rounded-none'
                >
                  {user.fullName || (
                    <span className='text-studio-ink-subtle font-normal'>
                      {t('admin.users.table.unnamed')}
                    </span>
                  )}
                </button>
                <div className='text-xs text-studio-ink-subtle break-all'>{user.email}</div>
              </div>
            </div>
          </td>
          <td data-label={t('admin.users.table.colRole')} className={adminTable.td}>
            {admin || user.canCreateStudio ? (
              <span className={admin ? 'font-medium text-studio-ink' : 'text-studio-ink-muted'}>
                {t(`admin.users.roles.${admin ? 'admin' : 'producer'}`)}
              </span>
            ) : (
              // Người dùng thường là vai mặc định, chỉ nêu vai khác.
              <>
                <span aria-hidden='true'>—</span>
                <span className='sr-only'>{t('admin.users.roles.user')}</span>
              </>
            )}
          </td>
          <td data-label={t('admin.users.table.colStatus')} className={adminTable.td}>
            {!user.isActive ? (
              <StatusText tone='rework'>{t('admin.users.table.statusLocked')}</StatusText>
            ) : user.isEmailConfirmed ? (
              <span className='text-studio-ink-subtle'>
                <span aria-hidden>—</span>
                <span className='sr-only'>{t('admin.users.table.statusActive')}</span>
              </span>
            ) : (
              <StatusText tone='todo'>{t('admin.users.table.statusUnverified')}</StatusText>
            )}
          </td>
          <td data-label={t('admin.users.table.col2fa')} className={adminTable.td}>
            {user.twoFactorEnabled ? (
              <StatusText tone='done'> {t('admin.users.table.twoFactorEnabled')}</StatusText>
            ) : (
              <span className='text-studio-ink-subtle'>
                <span aria-hidden>—</span>
                <span className='sr-only'>{t('admin.users.table.twoFactorDisabled')}</span>
              </span>
            )}
          </td>
          <td data-label={t('admin.users.table.colPlan')} className={adminTable.td}>
            {renderProjectRoles(user)}
          </td>
          <td
            data-label={t('admin.users.table.colRegisteredAt')}
            className={`${adminTable.td} whitespace-nowrap tabular-nums text-studio-ink-subtle`}
          >
            {user.createdAt ? new Date(user.createdAt).toLocaleDateString(locale) : '—'}
          </td>
          <td className={`${adminTable.td} text-right`}>
            <div className='flex items-center justify-end gap-1'>
              <Button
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
              </Button>
              <ChevronRight className='size-4 text-studio-ink-subtle' aria-hidden />
            </div>
          </td>
        </tr>
      );
    });
  };

  return (
    <div className='border border-studio-ink bg-studio-paper-pure'>
      <div className={adminTable.wrap}>
        <table className={`${adminTable.table} admin-rows`}>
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
      <Pagination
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
