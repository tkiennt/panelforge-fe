import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Cpu, KeyRound, Lock, MonitorSmartphone, RefreshCw, ShieldPlus, Unlock, Wallet, } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { adminDetailService } from '@/services/adminDetail.service';
import { adminService } from '@/services/admin.service';
import { Modal } from '@/shared/ui';
import { BulletBar, StorageMeter } from '@/shared/ui/dashboard';
import {
  SummaryBand, Badge, Button, Card, PageHeader, TableStateRow, ToastPortal } from '@/shared/ui';
import { adminTable, useAdminToast } from '../../components/adminUiStyles';
import { useLocale } from '../resources/resourceFormat';
import { BackButton, InfoRow } from '@/shared/ui';
import { ActivityList } from './AuditActivityList';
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
  const [refundOrderCode, setRefundOrderCode] = useState('');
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
            <TableStateRow emptyTestId='admin-table-empty'
              colSpan={1}
              kind={isLoading ? 'loading' : 'error'}
              message={isLoading ? t('admin.details.loading') : (error as Error)?.message}
              action={
                !isLoading && (
                  <Button radius='xl' density='comfortable' size='sm' onClick={() => refetch()}>
                    {t('admin.details.retry')}
                  </Button>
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
      showToast(
        u.isActive
          ? t('admin.details.user.accountLocked')
          : t('admin.details.user.accountUnlocked'),
      );
      await refetch();
    } catch (e: any) {
      showToast(e?.message ?? t('admin.details.user.toggleStatusError'), 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleGrantStudio = async () => {
    setBusyAction(true);
    try {
      await adminService.assignProducer({ userId: u.id, newRole: 'Producer' });
      showToast(t('admin.details.user.studioGranted'));
      await refetch();
    } catch (e: any) {
      showToast(e?.message ?? t('admin.details.user.grantStudioError'), 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Math.floor(Number(refundAmount) || 0);
    const orderCode = refundOrderCode.trim();
    if (!orderCode || amount <= 0 || refundReason.trim().length < 5) {
      showToast(t('admin.details.user.refund.validationError'), 'error');
      return;
    }
    setBusyAction(true);
    try {
      const res = await adminService.refundUserWallet(u.id, {
        amountVnd: amount,
        reason: refundReason.trim(),
        referenceOrderCode: orderCode,
      });
      showToast(res.message);
      setRefundOpen(false);
      setRefundOrderCode('');
      setRefundAmount('');
      setRefundReason('');
      await refetch();
    } catch (err: any) {
      showToast(err?.message ?? t('admin.details.user.refund.error'), 'error');
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className='space-y-6'>
      <ToastPortal className='pf-admin' toast={toast} onClose={clearToast} />
      <BackButton label={t('admin.details.user.back')} onClick={onBack} />
      <PageHeader accentRule={false}
        title={u.fullName || u.email}
        description={u.email}
        actions={
          <div className='flex flex-wrap items-center gap-2'>
            <Button radius='xl' density='comfortable' onClick={handleToggleActive} disabled={busyAction}>
              {u.isActive ? (
                <>
                  <Lock className='w-4 h-4 mr-1 inline' />
                  {t('admin.details.user.lock')}
                </>
              ) : (
                <>
                  <Unlock className='w-4 h-4 mr-1 inline' />
                  {t('admin.details.user.unlock')}
                </>
              )}
            </Button>
            {!u.canCreateStudio && (
              <Button radius='xl' density='comfortable' variant='primary' onClick={handleGrantStudio} disabled={busyAction}>
                <ShieldPlus className='w-4 h-4 mr-1 inline' />
                {t('admin.details.user.grantStudio')}
              </Button>
            )}
            <Button radius='xl' density='comfortable' onClick={() => onOpenAudit(u.email)}>
              {t('admin.details.openAudit')}
            </Button>
            <Button radius='xl' density='comfortable'
              onClick={() => refetch()}
              loading={isFetching}
              leadingIcon={<RefreshCw className='w-4 h-4' />}
            >
              {t('admin.details.refresh')}
            </Button>
          </div>
        }
      />

      <div className='flex flex-wrap gap-2'>
        {!u.isActive && <Badge radius='md' wrap tone='danger'>{t('admin.details.user.locked')}</Badge>}
        {u.isPendingInvitation && (
          <Badge radius='md' wrap tone='warning'>{t('admin.details.user.pendingInvitation')}</Badge>
        )}
        {!u.isEmailConfirmed && !u.isPendingInvitation && (
          <Badge radius='md' wrap tone='warning'>{t('admin.users.table.emailUnverified')}</Badge>
        )}
      </div>

      {!u.isEmailConfirmed && <EmailVerificationCard user={u} />}

      <SummaryBand
        layout='anchor'
        items={[
          {
            label: t('admin.details.user.sessions'),
            value: n(u.activeSessions.length),
            hint: t('admin.details.user.lastActive', {
              time: formatDateTime(u.lastActiveAt, locale),
            }),
            icon: <MonitorSmartphone className='w-5 h-5' />,
          },
          {
            label: t('admin.details.user.studios'),
            value: n(u.memberships.length),
            icon: <KeyRound className='w-5 h-5' />,
          },
          {
            label: t('admin.details.user.walletBalance'),
            value: formatVnd(u.wallet?.balanceVnd ?? 0),
            hint: t('admin.details.user.walletTopUp', {
              amount: formatVnd(u.wallet?.topUpTotalVnd ?? 0),
            }),
            icon: <Wallet className='w-5 h-5' />,
          },
          {
            label: t('admin.details.user.aiThisMonth'),
            value: n(u.aiUsageThisMonth.tokens),
            hint: t('admin.details.aiCallsHint', {
              calls: n(u.aiUsageThisMonth.calls),
              failed: n(u.aiUsageThisMonth.failedCalls),
            }),
            icon: <Cpu className='w-5 h-5' />,
          },
        ]}
      />

      <div className='grid gap-6 grid-cols-1 xl:grid-cols-2'>
        <Card radius='2xl' title={t('admin.details.user.profile')}>
          <dl className='divide-y divide-studio-line/70'>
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
        </Card>

        <Card radius='2xl' title={t('admin.details.user.memberships')} bodyClassName='p-0'>
          {u.memberships.length === 0 ? (
            <p className='p-5 text-sm text-studio-ink-subtle'>{t('admin.details.user.noMemberships')}</p>
          ) : (
            <ul className='divide-y divide-studio-line/70'>
              {u.memberships.map((m) => (
                <li key={m.workspaceId} className='flex flex-wrap items-center gap-3 px-5 py-3'>
                  <div className='min-w-0 flex-1'>
                    <div className='font-semibold text-studio-ink truncate'>
                      {m.workspaceName}
                    </div>
                    <div className='text-xs text-studio-ink-subtle tabular-nums'>
                      {t('admin.details.joinedAt', { time: formatDateTime(m.joinedAt, locale) })}
                    </div>
                  </div>
                  <span className='text-sm text-studio-ink-muted'>
                    {t(`workspace.roles.${m.role.toLowerCase()}`)}
                    {m.isOwner && ` · ${t('workspace.owner')}`}
                  </span>
                  {m.status !== 'Active' && (
                    <Badge radius='md' wrap tone='warning'>
                      {t(`admin.details.memberStatus.${m.status}`)}
                    </Badge>
                  )}
                  <Button radius='xl' density='comfortable' size='sm' onClick={() => onOpenStudio(m.workspaceId)}>
                    {t('admin.details.user.openStudio')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {u.resourcePool && (
        <Card radius='2xl' title={t('admin.details.user.resourcePool')}>
          <div className='space-y-5'>
            <div className='grid gap-4 md:grid-cols-2'>
              <div>
                <div className='mb-1.5 text-xs font-medium text-studio-ink-subtle'>
                  {t('admin.details.user.storage')}
                </div>
                <StorageMeter
                  used={u.resourcePool.usedStorageBytes}
                  allocated={u.resourcePool.allocatedStorageBytes}
                  total={u.resourcePool.totalStorageBytes}
                  formatValue={formatBytes}
                  usedLabel={t('admin.details.user.meterUsed')}
                  allocatedLabel={t('admin.details.user.meterAllocated')}
                  freeLabel={t('admin.details.user.meterFree')}
                  ariaLabel={t('admin.details.user.storageAriaLabel')}
                />
              </div>
              <div>
                <div className='mb-1.5 text-xs font-medium text-studio-ink-subtle'>
                  {t('admin.details.user.aiTokens')}
                </div>
                <StorageMeter
                  used={u.resourcePool.usedTokens}
                  allocated={u.resourcePool.allocatedTokens}
                  total={u.resourcePool.totalTokens}
                  formatValue={(v) => v.toLocaleString('vi-VN')}
                  usedLabel={t('admin.details.user.meterUsed')}
                  allocatedLabel={t('admin.details.user.meterAllocated')}
                  freeLabel={t('admin.details.user.meterFree')}
                  ariaLabel={t('admin.details.user.aiTokensAriaLabel')}
                />
              </div>
            </div>

            {u.resourcePool.studios.length > 0 && (
              <div className={adminTable.wrap}>
                <table className={adminTable.table}>
                  <thead className={adminTable.thead}>
                    <tr>
                      <th className={adminTable.th}>{t('admin.details.user.colStudio')}</th>
                      <th className={adminTable.th}>{t('admin.details.user.storage')}</th>
                      <th className={adminTable.th}>{t('admin.details.user.aiTokens')}</th>
                    </tr>
                  </thead>
                  <tbody className={adminTable.tbody}>
                    {u.resourcePool.studios.map((s) => (
                      <tr key={s.workspaceId} className={adminTable.tr}>
                        <td className={adminTable.td}>
                          <button
                            type='button'
                            onClick={() => onOpenStudio(s.workspaceId)}
                            className='font-medium text-studio-ink-muted hover:underline cursor-pointer'
                          >
                            {s.workspaceName}
                          </button>
                        </td>
                        <td className={adminTable.td}>
                          <div className='flex items-center gap-2'>
                            <BulletBar
                              trackClassName='pf-admin-meter-track'
                              segments={[
                                {
                                  value: s.usedStorageBytes,
                                  className: 'bg-studio-accent',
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
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Card>
      )}

      <Card radius='2xl'
        title={t('admin.details.user.walletAndTransactions')}
        actions={
          <Button radius='xl' density='comfortable' size='sm' onClick={() => setRefundOpen(true)}>
            {t('admin.details.user.refundButton')}
          </Button>
        }
        bodyClassName='p-0'
      >
        <div className={adminTable.wrap}>
          <table className={adminTable.table}>
            <thead className={adminTable.thead}>
              <tr>
                <th className={adminTable.th}>{t('admin.details.user.colOrderCode')}</th>
                <th className={adminTable.th}>{t('admin.details.user.colTxType')}</th>
                <th className={adminTable.th}>{t('admin.details.user.colAmount')}</th>
                <th className={adminTable.th}>{t('admin.details.user.colStatus')}</th>
                <th className={adminTable.th}>{t('admin.details.user.colTime')}</th>
              </tr>
            </thead>
            <tbody className={adminTable.tbody}>
              {!u.wallet?.recentTransactions?.length ? (
                <TableStateRow emptyTestId='admin-table-empty'
                  colSpan={5}
                  kind='empty'
                  message={t('admin.details.user.noTransactions')}
                />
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
      </Card>

      {u.activeSessions.length > 0 && (
        <Card radius='2xl' title={t('admin.details.user.activeSessions')} bodyClassName='p-0'>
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
                {u.activeSessions.map((s) => (
                  <tr key={s.sessionId} className={adminTable.tr}>
                    <td className={adminTable.td}>
                      <div>{s.deviceName || t('admin.details.user.unknownDevice')}</div>
                      {s.userAgent && (
                        <div className='text-xs text-studio-ink-subtle break-all max-w-md'>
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
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card radius='2xl' title={t('admin.details.recentActivity')}>
        <ActivityList
          items={u.recentActivity}
          locale={locale}
          emptyLabel={t('admin.details.noActivity')}
        />
      </Card>

      <Modal
        isOpen={refundOpen}
        title={t('admin.details.user.refund.title')}
        size='sm'
        closeLabel={t('admin.details.user.refund.close')}
        onClose={() => setRefundOpen(false)}
      >
        <form onSubmit={handleRefund} className='space-y-4'>
          <div>
            <label htmlFor='refund-order-code' className='block text-xs font-medium text-studio-ink-subtle mb-1'>
              {t('admin.details.user.refund.orderCodeLabel')}
            </label>
            <input
              id='refund-order-code'
              type='text'
              required
              value={refundOrderCode}
              onChange={(e) => setRefundOrderCode(e.target.value)}
              className='w-full h-9 rounded-md border border-studio-line bg-admin-surface px-3 text-sm font-mono'
            />
          </div>
          <div>
            <label className='block text-xs font-medium text-studio-ink-subtle mb-1'>
              {t('admin.details.user.refund.amountLabel')}
            </label>
            <input
              type='number'
              min={1000}
              step={1000}
              required
              value={refundAmount}
              onChange={(e) => setRefundAmount(e.target.value)}
              className='w-full h-9 rounded-md border border-studio-line bg-admin-surface px-3 text-sm tabular-nums'
            />
          </div>
          <div>
            <label className='block text-xs font-medium text-studio-ink-subtle mb-1'>
              {t('admin.details.user.refund.reasonLabel')}
            </label>
            <input
              type='text'
              required
              minLength={5}
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              className='w-full h-9 rounded-md border border-studio-line bg-admin-surface px-3 text-sm'
            />
          </div>
          <div className='flex justify-end gap-2'>
            <Button
              type='button'
              variant='secondary'
              size='sm'
              onClick={() => setRefundOpen(false)}
            >
              {t('admin.details.user.refund.cancel')}
            </Button>
            <Button type='submit' variant='primary' size='sm' disabled={busyAction}>
              {t('admin.details.user.refund.submit')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
