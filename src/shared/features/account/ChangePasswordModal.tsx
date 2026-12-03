import React, { useState, useEffect, useId } from 'react';
import { KeyRound, CheckCircle2, ShieldAlert, Mail, Send, RefreshCw } from 'lucide-react';
import { authService } from '@/services/auth.service';
import { Alert, Modal } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';

interface ChangePasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  twoFactorEnabled?: boolean;
  isTwoFactorEnabled?: boolean;
  token?: string;
  onSuccess?: () => void;
}

export const ChangePasswordModal: React.FC<ChangePasswordModalProps> = ({
  isOpen,
  onClose,
  twoFactorEnabled,
  isTwoFactorEnabled,
  token,
  onSuccess,
}) => {
  const { t } = useTranslation();
  const fieldId = useId();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [emailOtp, setEmailOtp] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [otpSentMessage, setOtpSentMessage] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);

  const is2FA = Boolean(
    twoFactorEnabled ??
    isTwoFactorEnabled ??
    (() => {
      try {
        const savedUser = localStorage.getItem('user');
        return savedUser ? Boolean(JSON.parse(savedUser).isTwoFactorEnabled) : false;
      } catch {
        return false;
      }
    })(),
  );

  const activeToken =
    token || (typeof window !== 'undefined' ? localStorage.getItem('token') || '' : '');

  useEffect(() => {
    if (countdown > 0) {
      const timer = setTimeout(() => setCountdown((prev) => prev - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [countdown]);

  if (!isOpen) return null;

  const handleSendEmailOtp = async () => {
    setIsSendingOtp(true);
    setError(null);
    setOtpSentMessage(null);

    try {
      await authService.sendChangePasswordOtp(activeToken || undefined);
      setOtpSentMessage(t('profile.changePasswordModal.otpSent'));
      setCountdown(60);
    } catch (err: any) {
      console.error('OTP send error:', err);
      setError(err.message || t('profile.changePasswordModal.otpSendError'));
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword !== confirmPassword) {
      setError(t('profile.changePasswordModal.passwordMismatch'));
      return;
    }

    const pwdRegex = /^(?=.*[A-Z])(?=.*[^a-zA-Z0-9]).{6,}$/;
    if (!pwdRegex.test(newPassword)) {
      setError(t('profile.changePasswordModal.passwordPolicy'));
      return;
    }

    if (emailOtp.length !== 6) {
      setError(t('profile.changePasswordModal.emailOtpRequired'));
      return;
    }

    if (is2FA && otpCode.trim().length !== 6) {
      setError(t('profile.changePasswordModal.twoFactorRequired'));
      return;
    }

    setIsLoading(true);

    try {
      await authService.changePassword(
        {
          currentPassword,
          newPassword,
          confirmPassword,
          emailOtp,
          otpCode: is2FA ? otpCode.trim() : undefined,
        },
        activeToken || undefined,
      );

      setIsSuccess(true);
      setTimeout(() => {
        setIsSuccess(false);
        handleResetForm();
        if (onSuccess) onSuccess();
      }, 1500);
    } catch (err: any) {
      console.error('Password change error:', err);
      setError(err.message || t('profile.changePasswordModal.changeFailed'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetForm = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setEmailOtp('');
    setOtpCode('');
    setError(null);
    setOtpSentMessage(null);
    setIsSuccess(false);
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleResetForm}
      closeLabel={t('profile.changePasswordModal.close')}
      size='md'
      title={t('profile.changePasswordModal.title')}
    >
      <div className='w-full bg-white'>
        <div className='h-1.5 w-full bg-gradient-to-r from-[#F97316] via-[#EA580C] to-[#C2410C]'></div>

        <div className='p-6 md:p-8'>
          <div className='flex items-center gap-3 mb-5'>
            <div className='w-10 h-10 rounded-xl bg-[#FFF7ED] border border-[#FDBA74] flex items-center justify-center text-[#F97316] shadow-2xs shrink-0'>
              <KeyRound className='w-5 h-5' />
            </div>
            <div>
              <p className='text-xs text-[#555555] mt-0.5'>
                {t('profile.changePasswordModal.subtitle')}
              </p>
            </div>
          </div>

          {isSuccess && (
            <Alert tone='success' className='mb-4 text-xs font-medium'>
              {t('profile.changePasswordModal.successMsg')}
            </Alert>
          )}

          {error && (
            <Alert tone='danger' className='mb-4 text-xs leading-relaxed'>
              {error}
            </Alert>
          )}

          <form onSubmit={handleSubmit} className='space-y-4'>
            <div>
              <label
                htmlFor={`${fieldId}-current`}
                className='block text-xs font-medium text-[#171717] mb-1.5'
              >
                {t('profile.changePasswordModal.currentPassword')}
              </label>
              <input
                id={`${fieldId}-current`}
                type='password'
                autoComplete='current-password'
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder='••••••••'
                className='w-full border border-[#E7E7E7] rounded-lg px-3.5 py-2 text-sm focus:border-[#F97316] focus:ring-1 focus:ring-[#F97316] outline-none transition-all'
                required
                disabled={isLoading}
              />
            </div>

            <div>
              <label
                htmlFor={`${fieldId}-new`}
                className='block text-xs font-medium text-[#171717] mb-1.5'
              >
                {t('profile.changePasswordModal.newPassword')}
              </label>
              <input
                id={`${fieldId}-new`}
                type='password'
                autoComplete='new-password'
                aria-describedby={`${fieldId}-hint`}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder='••••••••'
                className='w-full border border-[#E7E7E7] rounded-lg px-3.5 py-2 text-sm focus:border-[#F97316] focus:ring-1 focus:ring-[#F97316] outline-none transition-all'
                required
                disabled={isLoading}
              />
              <p id={`${fieldId}-hint`} className='text-xs text-[#777777] mt-1'>
                {t('profile.changePasswordModal.passwordHint')}
              </p>
            </div>

            <div>
              <label
                htmlFor={`${fieldId}-confirm`}
                className='block text-xs font-medium text-[#171717] mb-1.5'
              >
                {t('profile.changePasswordModal.confirmPassword')}
              </label>
              <input
                id={`${fieldId}-confirm`}
                type='password'
                autoComplete='new-password'
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder='••••••••'
                className='w-full border border-[#E7E7E7] rounded-lg px-3.5 py-2 text-sm focus:border-[#F97316] focus:ring-1 focus:ring-[#F97316] outline-none transition-all'
                required
                disabled={isLoading}
              />
            </div>

            {/* SECTION: XÁC THỰC MÃ OTP EMAIL */}
            <div className='pt-2 border-t border-[#E7E7E7] space-y-2'>
              <div className='flex items-center justify-between'>
                <label
                  htmlFor={`${fieldId}-email-otp`}
                  className='text-xs font-semibold text-[#171717] flex items-center gap-1.5'
                >
                  <Mail className='w-3.5 h-3.5 text-[#F97316]' aria-hidden='true' />
                  {t('profile.changePasswordModal.emailOtpLabel')}
                </label>
                <button
                  type='button'
                  onClick={handleSendEmailOtp}
                  disabled={isSendingOtp || countdown > 0 || isLoading}
                  className='text-xs font-semibold text-[#F97316] hover:text-[#EA580C] disabled:text-[#999999] disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer transition-colors'
                >
                  {isSendingOtp ? (
                    <>
                      <RefreshCw className='w-3 h-3 animate-spin' />
                      {t('profile.changePasswordModal.sending')}
                    </>
                  ) : countdown > 0 ? (
                    t('profile.changePasswordModal.resendIn', { seconds: countdown })
                  ) : (
                    <>
                      <Send className='w-3 h-3' />
                      {t('profile.changePasswordModal.sendOtp')}
                    </>
                  )}
                </button>
              </div>

              {otpSentMessage && (
                <div className='p-2 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg text-xs flex items-center gap-1.5'>
                  <CheckCircle2 className='w-3.5 h-3.5 text-amber-600 shrink-0' />
                  <span>{otpSentMessage}</span>
                </div>
              )}

              <input
                id={`${fieldId}-email-otp`}
                type='text'
                inputMode='numeric'
                maxLength={6}
                value={emailOtp}
                onChange={(e) => setEmailOtp(e.target.value.replace(/\D/g, ''))}
                placeholder={t('profile.changePasswordModal.emailOtpPlaceholder')}
                className='w-full text-center tracking-[0.4em] text-base font-mono font-bold py-2 bg-[#FAF8F5] border border-[#E7E7E7] focus:border-[#F97316] focus:bg-white rounded-lg outline-none transition-all text-[#171717]'
                disabled={isLoading}
              />
            </div>

            {/* SECTION: 2FA STEP-UP SECTION */}
            {is2FA && (
              <div className='space-y-3 pt-1'>
                <div className='p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl flex items-start gap-2.5 text-xs leading-relaxed'>
                  <ShieldAlert className='w-4 h-4 text-red-500 shrink-0 mt-0.5' />
                  <span>{t('profile.changePasswordModal.twoFactorNotice')}</span>
                </div>

                <div>
                  <label
                    htmlFor={`${fieldId}-authenticator`}
                    className='block text-xs font-medium text-[#171717] mb-1.5'
                  >
                    {t('profile.changePasswordModal.authenticatorCodeLabel')}
                  </label>
                  <input
                    id={`${fieldId}-authenticator`}
                    type='text'
                    inputMode='numeric'
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                    placeholder='000000'
                    className='w-full text-center tracking-[0.4em] text-lg font-mono font-bold py-2.5 bg-white border border-[#FDBA74] focus:border-[#F97316] focus:ring-1 focus:ring-[#F97316] rounded-lg outline-none transition-all text-[#171717]'
                    required
                    disabled={isLoading}
                  />
                </div>
              </div>
            )}

            <div className='pt-3 flex items-center justify-end gap-2.5'>
              <button
                type='button'
                onClick={handleResetForm}
                disabled={isLoading}
                className='px-4 py-2 text-xs font-semibold text-[#555555] hover:text-[#171717] hover:bg-[#FAF8F5] rounded-lg transition-colors cursor-pointer disabled:opacity-50'
              >
                {t('profile.changePasswordModal.cancel')}
              </button>
              <button
                type='submit'
                disabled={isLoading || isSuccess}
                className='bg-[#F97316] hover:bg-[#EA580C] disabled:bg-neutral-400 disabled:cursor-not-allowed text-white text-xs font-semibold py-2 px-5 rounded-lg shadow-sm transition-all cursor-pointer flex items-center gap-2'
              >
                {isLoading ? (
                  <>
                    <span className='w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin'></span>
                    {t('profile.changePasswordModal.saving')}
                  </>
                ) : (
                  t('profile.changePasswordModal.saveChanges')
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Modal>
  );
};
