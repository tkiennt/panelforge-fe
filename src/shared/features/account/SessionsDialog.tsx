import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Monitor } from 'lucide-react';
import { formatDateTime, LOCALE_MAP } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';
import { accountService } from '@/services/account.service';
import { authService } from '@/services/auth.service';
import { Alert, Badge, Button, Modal, Skeleton } from '@/shared/ui';

/** Thiết bị đang đăng nhập của chính tài khoản, đăng xuất từng thiết bị hoặc hàng loạt. */
export function SessionsDialog({
  accountId,
  onClose,
  onLogout,
}: {
  accountId: string;
  onClose: () => void;
  /** Gọi sau khi mọi phiên, kể cả phiên này, đã bị thu hồi. */
  onLogout: () => void;
}) {
  const { t, lang } = useTranslation();
  const queryClient = useQueryClient();
  const [confirmAll, setConfirmAll] = useState(false);
  const sessions = useQuery({
    queryKey: ['account-sessions', accountId],
    queryFn: authService.getActiveSessions,
    gcTime: 0,
    retry: false,
  });
  const revoke = useMutation({
    mutationFn: (sessionId: string | null) =>
      sessionId ? accountService.revokeSession(sessionId) : accountService.revokeOtherSessions(),
    // Làm mới cả khi lỗi: 404 nghĩa là thiết bị đó đã tự đăng xuất
    onSettled: () =>
      Promise.all([
        sessions.refetch(),
        queryClient.invalidateQueries({ queryKey: ['account-overview'] }),
      ]),
  });
  const revokeAll = useMutation({
    mutationFn: accountService.revokeAllSessions,
    onSuccess: onLogout,
  });
  const busy = revoke.isPending || revokeAll.isPending;

  return (
    <Modal
      className='profile-account-dialog'
      isOpen
      onClose={onClose}
      closeLabel={t('profile.close')}
      title={<span className='font-sans'>{t('profile.admin.sessionsTitle')}</span>}
      footer={
        confirmAll ? (
          <>
            <Button size='sm' disabled={busy} onClick={() => setConfirmAll(false)}>
              {t('profile.cancel')}
            </Button>
            <Button size='sm' variant='danger' disabled={busy} onClick={() => revokeAll.mutate()}>
              {t('profile.security.revokeAllNow')}
            </Button>
          </>
        ) : (
          <>
            {sessions.data?.some((session) => !session.isCurrent) && (
              <Button size='sm' disabled={busy} onClick={() => revoke.mutate(null)}>
                {t('profile.security.revokeOthers')}
              </Button>
            )}
            <Button size='sm' variant='danger' disabled={busy} onClick={() => setConfirmAll(true)}>
              {t('profile.security.revokeAll')}
            </Button>
          </>
        )
      }
    >
      <div className='grid gap-3'>
        {(revoke.isError || revokeAll.isError) && (
          <Alert tone='danger'>{t('profile.security.revokeFailed')}</Alert>
        )}
        {confirmAll && <Alert tone='warning'>{t('profile.security.revokeAllConfirm')}</Alert>}
        {sessions.isPending ? (
          <div role='status' aria-label={t('profile.admin.loading')}>
            <Skeleton className='h-20' />
          </div>
        ) : sessions.isError ? (
          <Alert
            tone='danger'
            action={
              <Button size='sm' onClick={() => void sessions.refetch()}>
                {t('profile.retry')}
              </Button>
            }
          >
            {t('profile.admin.sessionsError')}
          </Alert>
        ) : sessions.data.length === 0 ? (
          <p className='text-sm text-studio-ink-muted'>{t('profile.admin.sessionsEmpty')}</p>
        ) : (
          <ul className='admin-profile-session-list'>
            {sessions.data.map((session) => (
              <li key={session.sessionId}>
                <Monitor size={19} aria-hidden='true' />
                <div>
                  <strong>{session.deviceName}</strong>
                  <p>
                    {t('profile.admin.lastActive', {
                      date: formatDateTime(session.lastActiveAt, undefined, LOCALE_MAP[lang]),
                    })}
                  </p>
                </div>
                {session.isCurrent ? (
                  <Badge tone='success'>{t('profile.admin.currentSession')}</Badge>
                ) : (
                  <Button
                    size='sm'
                    disabled={busy}
                    aria-label={t('profile.security.revokeNamed', { device: session.deviceName })}
                    onClick={() => revoke.mutate(session.sessionId)}
                  >
                    {t('profile.logout')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
