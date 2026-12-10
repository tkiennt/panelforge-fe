import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Cpu,
  KeyRound,
  Lock,
  MonitorSmartphone,
  RefreshCw,
  ShieldPlus,
  Unlock,
  Wallet,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { adminDetailService } from '@/services/adminDetail.service';
import { adminService } from '@/services/admin.service';
import { Button, Modal } from '@/shared/ui';
import { BulletBar, StorageMeter } from '@/shared/ui/dashboard';
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminPageHeader,
  AdminStat,
  AdminTableState,
  AdminToast,
} from '../../components/AdminUi';
import { adminTable, useAdminToast } from '../../components/adminUiStyles';
import { useLocale } from '../resources/resourceFormat';
import { ActivityList, BackButton, InfoRow } from './DetailUi';
import { EmailVerificationCard } from './EmailVerificationCard';
import { formatDateTime } from './detailFormat';

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(Math.abs(bytes)) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function formatVnd(v: number): string {
  return `${v.toLocaleString('vi-VN')} ₫`;
}

export const AdminUserDetailView: React.FC<{
  userId: string;
  onBack: () => void;
  onOpenStudio: (workspaceId: string) => void;
  onOpenAudit: (email: string) => void;
}> = ({ userId, onBack, onOpenStudio, onOpenAudit }) => {
  const { t } = useTranslation();
  const locale = useLocale();
  const { toast, show: showToast, clear: clearToast } = useAdminToast();
  const [busyAction, setBusyAction] = useState(false);
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ['adminUserDetail', userId],
    queryFn: () => adminDetailService.getUser(userId),
  });

  if (isLoading || error || !data) {
    return (
      <div className='space-y-4'>
        <BackButton label={t('admin.details.user.back')} onClick={onBack} />
        <table className='w-full'>
          <tbody>
            <AdminTableState
              colSpan={1}
              kind={isLoading ? 'loading' : 'error'}
              message={isLoading ? t('admin.details.loading') : (error as Error)?.message}
              action={
                !isLoading && (
                  <AdminButton size='sm' onClick={() => refetch()}>
                    {t('admin.details.retry')}
                  </AdminButton>
                )
              }
            />
          </tbody>
        </table>
      </div>
    );
  }

  const u = data;
  const n = (v: number) => v.toLocaleString(locale);

  const handleToggleActive = async () => {
    setBusyAction(true);
    try {
      await adminService.updateUser(u.id, {
        fullName: u.fullName,
        role: u.role === 'Admin' ? 'Admin' : 'User',
        isActive: !u.isActive,
      });
      showToast(u.isActive ? 'Đã khoá tài khoản.' : 'Đã mở khoá tài khoản.');
      await refetch();
    } catch (e: any) {
      showToast(e?.message ?? 'Không đổi được trạng thái.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleGrantStudio = async () => {
    setBusyAction(true);
    try {
      await adminService.assignProducer({ userId: u.id, newRole: 'Producer' });
      showToast('Đã cấp quyền tạo Studio.');
      await refetch();
    } catch (e: any) {
      showToast(e?.message ?? 'Không cấp được quyền tạo Studio.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Math.floor(Number(refundAmount) || 0);
    if (amount <= 0 || refundReason.trim().length < 5) {
      showToast('Nhập số tiền > 0 và lý do tối thiểu 5 ký tự.', 'error');
      return;
    }
    setBusyAction(true);
    try {
      const res = await adminService.refundUserWallet(u.id, {
        amountVnd: amount,
        reason: refundReason.trim(),
      });
      showToast(res.message);
      setRefundOpen(false);
      setRefundAmount('');
      setRefundReason('');
      await refetch();
    } catch (err: any) {
      showToast(err?.message ?? 'Không hoàn được vào Ví.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className='space-y-6'>
      <AdminToast toast={toast} onClose={clearToast} />
      <BackButton label={t('admin.details.user.back')} onClick={onBack} />
      <AdminPageHeader
        title={u.fullName || u.email}
        description={u.email}
        actions={
          <>
            <AdminButton onClick={handleToggleActive} disabled={busyAction}>
              {u.isActive ? (
                <>
                  <Lock className='w-4 h-4 mr-1 inline' />
                  Khoá
                </>
              ) : (
                <>
                  <Unlock className='w-4 h-4 mr-1 inline' />
                  Mở khoá
                </>
              )}
            </AdminButton>
            {!u.canCreateStudio && (
              <AdminButton variant='primary' onClick={handleGrantStudio} disabled={busyAction}>
                <ShieldPlus className='w-4 h-4 mr-1 inline' />
                Cấp quyền tạo Studio
              </AdminButton>
            )}
            <AdminButton onClick={() => onOpenAudit(u.email)}>
              {t('admin.details.openAudit')}
            </AdminButton>
            <AdminButton
              onClick={() => refetch()}
              isLoading={isFetching}
              icon={<RefreshCw className='w-4 h-4' />}
            >
              {t('admin.details.refresh')}
            </AdminButton>
          </>
        }
      />

      <div className='flex flex-wrap gap-2'>
        <AdminBadge tone={u.isActive ? 'success' : 'danger'}>
          {u.isActive ? t('admin.details.user.active') : t('admin.details.user.locked')}
        </AdminBadge>
        {u.isPendingInvitation && (
          <AdminBadge tone='warning'>{t('admin.details.user.pendingInvitation')}</AdminBadge>
        )}
        {!u.isEmailConfirmed && !u.isPendingInvitation && (
          <AdminBadge tone='warning'>{t('admin.users.table.emailUnverified')}</AdminBadge>
        )}
        {u.canCreateStudio && (
          <AdminBadge tone='accent'>{t('admin.users.roles.producer')}</AdminBadge>
        )}
        <AdminBadge>{u.role}</AdminBadge>
      </div>

      {!u.isEmailConfirmed && <EmailVerificationCard user={u} />}

      <div className='grid gap-4 grid-cols-1 sm:grid-cols-4'>
        <AdminStat
          label={t('admin.details.user.sessions')}
          value={n(u.activeSessions.length)}
          hint={t('admin.details.user.lastActive', {
            time: formatDateTime(u.lastActiveAt, locale),
          })}
          icon={<MonitorSmartphone className='w-4 h-4' />}
        />
        <AdminStat
          label={t('admin.details.user.studios')}
          value={n(u.memberships.length)}
          icon={<KeyRound className='w-4 h-4' />}
        />
        <AdminStat
          label='Số dư Ví'
          value={formatVnd(u.wallet?.balanceVnd ?? 0)}
          hint={`Đã nạp ${formatVnd(u.wallet?.topUpTotalVnd ?? 0)}`}
          icon={<Wallet className='w-4 h-4' />}
        />
        <AdminStat
          label={t('admin.details.user.aiThisMonth')}
          value={n(u.aiUsageThisMonth.tokens)}
          hint={t('admin.details.aiCallsHint', {
            calls: n(u.aiUsageThisMonth.calls),
            failed: n(u.aiUsageThisMonth.failedCalls),
          })}
          icon={<Cpu className='w-4 h-4' />}
        />
      </div>

      <div className='grid gap-6 grid-cols-1 xl:grid-cols-2'>
        <AdminCard title={t('admin.details.user.profile')}>
          <dl className='divide-y divide-admin-line/70'>
            <InfoRow label={t('admin.users.detailsModal.phoneNumber')}>
              <span className='tabular-nums'>{u.phoneNumber || '-'}</span>
            </InfoRow>
            <InfoRow label={t('admin.users.detailsModal.twoFactor')}>
              {u.twoFactorEnabled
                ? t('admin.users.table.twoFactorEnabled')
                : t('admin.users.table.twoFactorDisabled')}
            </InfoRow>
            <InfoRow label={t('admin.users.detailsModal.emailVerification')}>
              {u.isEmailConfirmed
                ? t('admin.users.table.emailVerified')
                : t('admin.users.table.emailUnverified')}
            </InfoRow>
            <InfoRow label={t('admin.users.detailsModal.createdAt')}>
              <span className='tabular-nums'>{formatDateTime(u.createdAt, locale)}</span>
            </InfoRow>
            <InfoRow label={t('admin.users.detailsModal.accountId')}>
              <span className='font-mono text-xs break-all select-all'>{u.id}</span>
            </InfoRow>
          </dl>
        </AdminCard>

        <AdminCard title={t('admin.details.user.memberships')} bodyClassName='p-0'>
          {u.memberships.length === 0 ? (
            <p className='p-5 text-sm text-admin-muted'>{t('admin.details.user.noMemberships')}</p>
          ) : (
            <ul className='divide-y divide-admin-line/70'>
              {u.memberships.map((m) => (
                <li key={m.workspaceId} className='flex flex-wrap items-center gap-3 px-5 py-3'>
                  <div className='min-w-0 flex-1'>
                    <div className='font-semibold text-admin-ink-strong truncate'>
                      {m.workspaceName}
                    </div>
                    <div className='text-xs text-admin-muted tabular-nums'>
                      {t('admin.details.joinedAt', { time: formatDateTime(m.joinedAt, locale) })}
                    </div>
                  </div>
                  <AdminBadge>{t(`workspace.roles.${m.role.toLowerCase()}`)}</AdminBadge>
                  {m.isOwner && <AdminBadge tone='accent'>{t('workspace.owner')}</AdminBadge>}
                  {m.status !== 'Active' && (
                    <AdminBadge tone='warning'>
                      {t(`admin.details.memberStatus.${m.status}`)}
                    </AdminBadge>
                  )}
                  <AdminButton size='sm' onClick={() => onOpenStudio(m.workspaceId)}>
                    {t('admin.details.user.openStudio')}
                  </AdminButton>
                </li>
              ))}
            </ul>
          )}
        </AdminCard>
      </div>

      {u.resourcePool && (
        <AdminCard title='Kho tài nguyên'>
          <div className='space-y-5'>
            <div className='grid gap-4 md:grid-cols-2'>
              <div>
                <div className='mb-1.5 text-xs font-medium text-admin-muted'>Dung lượng</div>
                <StorageMeter
                  used={u.resourcePool.usedStorageBytes}
                  allocated={u.resourcePool.allocatedStorageBytes}
                  total={u.resourcePool.totalStorageBytes}
                  formatValue={formatBytes}
                  usedLabel='Đã dùng'
                  allocatedLabel='Đã chia chưa dùng'
                  freeLabel='Còn trống'
                  ariaLabel='Dung lượng kho tài nguyên'
                />
              </div>
              <div>
                <div className='mb-1.5 text-xs font-medium text-admin-muted'>Token AI</div>
                <StorageMeter
                  used={u.resourcePool.usedTokens}
                  allocated={u.resourcePool.allocatedTokens}
                  total={u.resourcePool.totalTokens}
                  formatValue={(v) => v.toLocaleString('vi-VN')}
                  usedLabel='Đã dùng'
                  allocatedLabel='Đã chia chưa dùng'
                  freeLabel='Còn trống'
                  ariaLabel='Token AI kho tài nguyên'
                />
              </div>
            </div>

            {u.resourcePool.studios.length > 0 && (
              <div className={adminTable.wrap}>
                <table className={adminTable.table}>
                  <thead className={adminTable.thead}>
                    <tr>
                      <th className={adminTable.th}>Studio</th>
                      <th className={adminTable.th}>Dung lượng</th>
                      <th className={adminTable.th}>Token AI</th>
                      <th className={adminTable.th}>Ký tự dịch</th>
                    </tr>
                  </thead>
                  <tbody className={adminTable.tbody}>
                    {u.resourcePool.studios.map((s) => (
                      <tr key={s.workspaceId} className={adminTable.tr}>
                        <td className={adminTable.td}>
                          <button
                            type='button'
                            onClick={() => onOpenStudio(s.workspaceId)}
                            className='font-medium text-admin-ink hover:underline cursor-pointer'
                          >
                            {s.workspaceName}
                          </button>
                        </td>
                        <td className={adminTable.td}>
                          <div className='flex items-center gap-2'>
                            <BulletBar
                              segments={[
                                {
                                  value: s.usedStorageBytes,
                                  className: 'bg-[var(--color-admin-accent,#F97316)]',
                                },
                              ]}
                              target={Math.max(s.allocatedStorageBytes, 1)}
                              max={Math.max(s.allocatedStorageBytes, s.usedStorageBytes, 1)}
                              label={`${s.workspaceName} storage`}
                            />
                            <span className='text-xs tabular-nums whitespace-nowrap'>
                              {formatBytes(s.usedStorageBytes)} /{' '}
                              {formatBytes(s.allocatedStorageBytes)}
                            </span>
                          </div>
                        </td>
                        <td className={adminTable.td}>
                          <span className='text-xs tabular-nums'>
                            {n(s.usedTokens)} / {n(s.allocatedTokens)}
                          </span>
                        </td>
                        <td className={adminTable.td}>
                          <span className='text-xs tabular-nums'>
                            {n(s.usedTranslationCharacters)} / {n(s.allocatedTranslationCharacters)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </AdminCard>
      )}

      <AdminCard
        title='Ví và giao dịch gần nhất'
        actions={
          <AdminButton size='sm' onClick={() => setRefundOpen(true)}>
            Hoàn vào Ví
          </AdminButton>
        }
        bodyClassName='p-0'
      >
        <div className={adminTable.wrap}>
          <table className={adminTable.table}>
            <thead className={adminTable.thead}>
              <tr>
                <th className={adminTable.th}>Mã đơn</th>
                <th className={adminTable.th}>Loại</th>
                <th className={adminTable.th}>Số tiền</th>
                <th className={adminTable.th}>Trạng thái</th>
                <th className={adminTable.th}>Thời điểm</th>
              </tr>
            </thead>
            <tbody className={adminTable.tbody}>
              {!u.wallet?.recentTransactions?.length ? (
                <AdminTableState colSpan={5} kind='empty' message='Chưa có dữ liệu' />
              ) : (
                u.wallet.recentTransactions.map((tx) => (
                  <tr key={tx.id} className={adminTable.tr}>
                    <td className={`${adminTable.td} font-mono text-xs`}>{tx.orderCode}</td>
                    <td className={adminTable.td}>
                      {t(`admin.details.user.txType.${tx.type}`, tx.type)}
                    </td>
                    <td className={`${adminTable.td} tabular-nums`}>{formatVnd(tx.amountVnd)}</td>
                    <td className={adminTable.td}>
                      {t(`admin.details.user.txStatus.${tx.status}`, tx.status)}
                    </td>
                    <td className={`${adminTable.td} tabular-nums whitespace-nowrap`}>
                      {formatDateTime(tx.createdAt, locale)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </AdminCard>

      <AdminCard title={t('admin.details.user.activeSessions')} bodyClassName='p-0'>
        <div className={adminTable.wrap}>
          <table className={adminTable.table}>
            <thead className={adminTable.thead}>
              <tr>
                <th className={adminTable.th}>{t('admin.details.user.colDevice')}</th>
                <th className={adminTable.th}>{t('admin.details.user.colIp')}</th>
                <th className={adminTable.th}>{t('admin.details.user.colStarted')}</th>
                <th className={adminTable.th}>{t('admin.details.user.colLastActive')}</th>
              </tr>
            </thead>
            <tbody className={adminTable.tbody}>
              {u.activeSessions.length === 0 ? (
                <AdminTableState
                  colSpan={4}
                  kind='empty'
                  message={t('admin.details.user.noSessions')}
                />
              ) : (
                u.activeSessions.map((s) => (
                  <tr key={s.sessionId} className={adminTable.tr}>
                    <td className={adminTable.td}>
                      <div>{s.deviceName || t('admin.details.user.unknownDevice')}</div>
                      {s.userAgent && (
                        <div className='text-xs text-admin-muted break-all max-w-md'>
                          {s.userAgent}
                        </div>
                      )}
                    </td>
                    <td className={`${adminTable.td} font-mono text-xs`}>{s.ipAddress || '-'}</td>
                    <td className={`${adminTable.td} tabular-nums whitespace-nowrap`}>
                      {formatDateTime(s.startedAt, locale)}
                    </td>
                    <td className={`${adminTable.td} tabular-nums whitespace-nowrap`}>
                      {formatDateTime(s.lastActiveAt, locale)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </AdminCard>

      <AdminCard title={t('admin.details.recentActivity')}>
        <ActivityList
          items={u.recentActivity}
          locale={locale}
          emptyLabel={t('admin.details.noActivity')}
        />
      </AdminCard>

      <Modal
        isOpen={refundOpen}
        title='Hoàn tiền vào Ví'
        size='sm'
        closeLabel='Đóng'
        onClose={() => setRefundOpen(false)}
      >
        <form onSubmit={handleRefund} className='space-y-4'>
          <div>
            <label className='block text-xs font-medium text-admin-muted mb-1'>Số tiền (VNĐ)</label>
            <input
              type='number'
              min={1000}
              step={1000}
              required
              value={refundAmount}
              onChange={(e) => setRefundAmount(e.target.value)}
              className='w-full h-9 rounded-md border border-admin-line bg-admin-surface px-3 text-sm tabular-nums'
            />
          </div>
          <div>
            <label className='block text-xs font-medium text-admin-muted mb-1'>Lý do</label>
            <input
              type='text'
              required
              minLength={5}
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              className='w-full h-9 rounded-md border border-admin-line bg-admin-surface px-3 text-sm'
            />
          </div>
          <div className='flex justify-end gap-2'>
            <Button
              type='button'
              variant='secondary'
              size='sm'
              onClick={() => setRefundOpen(false)}
            >
              Huỷ
            </Button>
            <Button type='submit' variant='primary' size='sm' disabled={busyAction}>
              Xác nhận hoàn Ví
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
