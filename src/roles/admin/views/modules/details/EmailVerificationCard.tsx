import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { MailCheck, Send } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { adminDetailService, type AdminUserDetailDto } from '@/services/adminDetail.service';
import { Button, Card, ConfirmDialog, Field } from '@/shared/ui';
import { adminFieldClass, useAdminToast } from '../../components/adminUiStyles';

const REASON_MAX = 500;

/**
 * Tài khoản chưa xác thực email: Admin gửi lại OTP hoặc xác thực thủ công kèm lý do (BE ghi audit log, BR-18).
 * Tài khoản đang chờ nhận lời mời Studio xác thực qua lời mời nên không có thao tác ở đây; BE cũng chặn (409).
 */
export const EmailVerificationCard: React.FC<{ user: AdminUserDetailDto }> = ({ user }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { show: showToast } = useAdminToast();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [reason, setReason] = useState('');

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['adminUserDetail', user.id] });

  const resend = useMutation({
    mutationFn: () => adminDetailService.resendVerification(user.id),
    onSuccess: () => {
      showToast(t('admin.details.user.resendVerificationSent', { email: user.email }));
      refresh();
    },
    onError: (err: Error) => showToast(err.message, 'error'),
  });

  const confirm = useMutation({
    mutationFn: (r: string) => adminDetailService.confirmEmail(user.id, r),
    onSuccess: () => {
      setReason('');
      showToast(t('admin.details.user.confirmEmailDone', { email: user.email }));
      refresh();
    },
    onError: (err: Error) => showToast(err.message, 'error'),
  });

  const busy = resend.isPending || confirm.isPending;
  const hint = user.isPendingInvitation
    ? t('admin.details.user.emailUnverifiedInvitationHint')
    : !user.isActive
      ? t('admin.details.user.emailUnverifiedLockedHint')
      : t('admin.details.user.emailUnverifiedHint', { email: user.email });

  return (
    <>
      <Card
        radius='2xl'
        title={t('admin.details.user.emailUnverifiedTitle')}
        className='border-studio-warning-line bg-studio-warning-soft'
        actions={
          !user.isPendingInvitation && (
            <>
              <Button
                radius='xl'
                density='comfortable'
                size='sm'
                onClick={() => resend.mutate()}
                loading={resend.isPending}
                disabled={busy || !user.isActive}
                leadingIcon={<Send className='w-4 h-4' />}
              >
                {t('admin.details.user.resendVerification')}
              </Button>
              <Button
                radius='xl'
                density='comfortable'
                size='sm'
                variant='primary'
                onClick={() => setConfirmOpen(true)}
                disabled={busy}
                leadingIcon={<MailCheck className='w-4 h-4' />}
              >
                {t('admin.details.user.confirmEmail')}
              </Button>
            </>
          )
        }
      >
        <p className='text-sm text-studio-ink-muted'>{hint}</p>
      </Card>

      <ConfirmDialog
        isOpen={confirmOpen}
        title={t('admin.details.user.confirmEmailTitle')}
        description={t('admin.details.user.confirmEmailDescription', { email: user.email })}
        confirmLabel={t('admin.details.user.confirmEmailSubmit')}
        cancelLabel={t('admin.details.user.confirmEmailCancel')}
        closeLabel={t('common.close')}
        confirmDisabled={reason.trim() === ''}
        onConfirm={() => {
          // Đóng trước khi gọi: ConfirmDialog chỉ nhận một lần bấm mỗi lần mở; lý do giữ lại nếu lỗi để mở lại.
          setConfirmOpen(false);
          confirm.mutate(reason.trim());
        }}
        onCancel={() => setConfirmOpen(false)}
      >
        <Field
          labelSize='sm'
          label={t('admin.details.user.confirmEmailReason')}
          htmlFor='admin-confirm-email-reason'
          required
          hint={t('admin.details.user.confirmEmailReasonHint')}
        >
          <textarea
            id='admin-confirm-email-reason'
            rows={3}
            maxLength={REASON_MAX}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            required
            className={adminFieldClass}
          />
        </Field>
      </ConfirmDialog>
    </>
  );
};
