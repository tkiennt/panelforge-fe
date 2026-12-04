import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  ShieldCheck,
  ShieldOff,
  Copy,
  Check,
  Smartphone,
  KeyRound,
  RefreshCw,
  Trash2,
  LifeBuoy,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { authService } from '@/services/auth.service';
import { Alert, Button, Modal } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';
import { RecoveryCodesPanel } from './RecoveryCodesPanel';
import { isRecoveryCode, normalizeRecoveryInput, onlyDigits } from './recoveryCodes';

interface TwoFactorSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  twoFactorEnabled?: boolean;
  isTwoFactorEnabled?: boolean;
  /** Số mã khôi phục còn lại (GET /Auth/me twoFactorRecoveryCodesLeft); không truyền thì ẩn dòng này. */
  recoveryCodesLeft?: number;
  token?: string;
  onSuccess?: () => void;
  /** Gọi khi người dùng đóng modal sau khi đã tắt 2FA thành công */
  onDisabled?: () => void;
}

type Step = 'status' | 'loading' | 'setup' | 'success' | 'codes' | 'error' | 'disabled';
type StatusForm = 'none' | 'disable' | 'regenerate';

const SETUP_FORM_ID = 'pf-2fa-setup-form';
const STATUS_FORM_ID = 'pf-2fa-status-form';

const otpInputClass =
  'w-full rounded-xl border border-studio-line-strong bg-studio-surface-2 py-3 text-center font-mono font-bold tracking-[0.5em] text-studio-ink outline-none placeholder:text-studio-ink-subtle focus:border-studio-accent focus:ring-2 focus:ring-studio-accent-soft aria-[invalid=true]:border-[var(--studio-status-danger)] aria-[invalid=true]:ring-[var(--studio-status-danger-soft)]';

const StepBadge: React.FC<{ n: number }> = ({ n }) => (
  <span
    aria-hidden='true'
    className='grid size-6 shrink-0 place-items-center rounded-full bg-studio-ink font-mono text-xs font-bold text-studio-surface-0'
  >
    {n}
  </span>
);

/** Ô nhập yếu tố thứ hai: mã 6 số, hoặc mã khôi phục khi mất điện thoại. */
const SecondFactorInput: React.FC<{
  id: string;
  value: string;
  onChange: (value: string) => void;
  recovery: boolean;
  onToggleRecovery: () => void;
  invalid: boolean;
}> = ({ id, value, onChange, recovery, onToggleRecovery, invalid }) => {
  const { t } = useTranslation();
  return (
    <div className='space-y-1.5'>
      <label htmlFor={id} className='block text-xs font-semibold text-studio-ink'>
        {recovery
          ? t('profile.twoFactorModal.recoveryCodeLabel')
          : t('profile.twoFactorModal.secondFactorLabel')}
      </label>
      <input
        id={id}
        type='text'
        inputMode={recovery ? 'text' : 'numeric'}
        autoComplete={recovery ? 'off' : 'one-time-code'}
        autoCapitalize={recovery ? 'characters' : undefined}
        spellCheck={false}
        value={value}
        onChange={(e) =>
          onChange(recovery ? normalizeRecoveryInput(e.target.value) : onlyDigits(e.target.value))
        }
        placeholder={recovery ? 'ABCDE-FGHJK' : '000000'}
        aria-invalid={invalid || undefined}
        className={`${otpInputClass} text-xl ${recovery ? 'tracking-[0.2em]' : ''}`}
      />
      <button
        type='button'
        onClick={onToggleRecovery}
        className='text-xs font-semibold text-studio-accent-dark underline-offset-2 hover:underline cursor-pointer'
      >
        {recovery
          ? t('profile.twoFactorModal.useAuthenticatorCode')
          : t('profile.twoFactorModal.useRecoveryCode')}
      </button>
    </div>
  );
};

const secondFactorReady = (value: string, recovery: boolean) =>
  recovery ? isRecoveryCode(value) : value.length === 6;

export const TwoFactorSetupModal: React.FC<TwoFactorSetupModalProps> = ({
  isOpen,
  onClose,
  twoFactorEnabled,
  isTwoFactorEnabled,
  recoveryCodesLeft,
  token,
  onSuccess,
  onDisabled,
}) => {
  const { t } = useTranslation();
  const [step, setStep] = useState<Step>('loading');
  const [qrUri, setQrUri] = useState('');
  const [backupKey, setBackupKey] = useState('');
  const [formattedKey, setFormattedKey] = useState('');
  const [code, setCode] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusForm, setStatusForm] = useState<StatusForm>('none');
  const [factorCode, setFactorCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [disablePassword, setDisablePassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [savedAck, setSavedAck] = useState(false);
  const [codesLeft, setCodesLeft] = useState<number | undefined>(recoveryCodesLeft);
  const justDisabledRef = useRef(false);
  const wasOpenRef = useRef(false);

  // Phiên thật nằm ở cookie HttpOnly; token chỉ là fallback khi cookie bị chặn
  const activeToken =
    token || (typeof window !== 'undefined' ? localStorage.getItem('token') || '' : '');

  const is2faActive = Boolean(twoFactorEnabled ?? isTwoFactorEnabled);

  const loadTwoFactorData = useCallback(async () => {
    setStep('loading');
    setErrorMessage(null);
    setCode('');

    try {
      const data = await authService.enableTwoFactor(activeToken || undefined);
      setBackupKey(data.sharedKey);
      setFormattedKey(data.formattedKey || data.sharedKey);
      setQrUri(data.authenticatorUri);
      setStep('setup');
    } catch (err: any) {
      setErrorMessage(err.message || t('profile.twoFactorModal.initError'));
      setStep('error');
    }
  }, [activeToken, t]);

  const resetStatusForm = () => {
    setStatusForm('none');
    setFactorCode('');
    setUseRecovery(false);
    setDisablePassword('');
    setErrorMessage(null);
  };

  // Chỉ khởi tạo khi modal vừa MỞ. Không chạy lại khi cha đổi trạng thái 2FA lúc modal còn mở
  // (vd. onSuccess bật cờ 2FA → trước đây nhảy sang màn "trạng thái", mất màn "thành công").
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      justDisabledRef.current = false;
      setStatusForm('none');
      setFactorCode('');
      setUseRecovery(false);
      setDisablePassword('');
      setStatusMessage(null);
      setErrorMessage(null);
      setCopied(false);
      setRecoveryCodes(null);
      setSavedAck(false);
      setCodesLeft(recoveryCodesLeft);
      if (is2faActive) {
        setStep('status');
      } else {
        void loadTwoFactorData();
      }
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, is2faActive, loadTwoFactorData, recoveryCodesLeft]);

  const handleCopyKey = async () => {
    if (!backupKey) return;
    try {
      await navigator.clipboard.writeText(backupKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Trình duyệt chặn clipboard: khoá vẫn hiển thị và chọn được để chép tay
    }
  };

  const handleForgetCurrentDevice = async () => {
    try {
      await authService.forgetDevice();
      localStorage.removeItem('pf_remember_device');
      setStatusMessage(t('profile.twoFactorModal.forgetSuccess'));
    } catch (err: any) {
      setStatusMessage(
        t('profile.twoFactorModal.forgetErrorPrefix') +
          (err.message || t('profile.twoFactorModal.unknownError')),
      );
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length !== 6) {
      setErrorMessage(t('profile.twoFactorModal.otpLengthError'));
      return;
    }

    setIsVerifying(true);
    setErrorMessage(null);

    try {
      const response = await authService.verifyTwoFactor({ code }, activeToken || undefined);
      const codes: string[] | undefined = response?.recoveryCodes;
      setRecoveryCodes(codes?.length ? codes : null);
      setCodesLeft(codes?.length);
      setSavedAck(false);
      setStep('success');
      onSuccess?.();
    } catch (err: any) {
      setErrorMessage(err.message || t('profile.twoFactorModal.verifyError'));
      setCode('');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleStatusSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!secondFactorReady(factorCode, useRecovery)) {
      setErrorMessage(t('profile.twoFactorModal.otpLengthError'));
      return;
    }
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      if (statusForm === 'regenerate') {
        const codes = (await authService.regenerateRecoveryCodes(factorCode)).recoveryCodes;
        setRecoveryCodes(codes);
        setCodesLeft(codes.length);
        setSavedAck(false);
        resetStatusForm();
        setStep('codes');
        return;
      }

      await authService.disableTwoFactor({
        code: factorCode,
        currentPassword: disablePassword || undefined,
      });
      justDisabledRef.current = true;
      try {
        const savedUser = localStorage.getItem('user');
        if (savedUser) {
          const parsed = JSON.parse(savedUser);
          parsed.isTwoFactorEnabled = false;
          parsed.twoFactorEnabled = false;
          localStorage.setItem('user', JSON.stringify(parsed));
        }
      } catch {
        // bỏ qua
      }
      localStorage.removeItem('pf_remember_device');
      resetStatusForm();
      setStep('disabled');
    } catch (err: any) {
      setErrorMessage(
        err.message ||
          (statusForm === 'regenerate'
            ? t('errors.services.auth.regenerateRecoveryCodesFailed')
            : t('profile.twoFactorModal.disableError')),
      );
      setFactorCode('');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Đóng sau khi tắt 2FA: báo cho component cha cập nhật trạng thái
  const handleClose = () => {
    if (justDisabledRef.current) {
      justDisabledRef.current = false;
      onDisabled?.();
    }
    onClose();
  };

  if (!isOpen) return null;

  // Còn mã khôi phục chưa xác nhận đã lưu → không cho đóng bằng nút X / Esc (mã chỉ hiện một lần)
  const mustAckCodes =
    Boolean(recoveryCodes) && !savedAck && (step === 'success' || step === 'codes');

  const errorAlert = errorMessage ? (
    <Alert tone='danger' role='alert' className='text-xs'>
      {errorMessage}
    </Alert>
  ) : null;

  const footer = (() => {
    switch (step) {
      case 'setup':
        return (
          <>
            <Button variant='ghost' size='sm' onClick={handleClose} disabled={isVerifying}>
              {t('profile.twoFactorModal.cancelFull')}
            </Button>
            <Button
              type='submit'
              form={SETUP_FORM_ID}
              variant='primary'
              size='sm'
              disabled={isVerifying || code.length !== 6}
              leadingIcon={isVerifying ? <RefreshCw className='animate-spin' /> : undefined}
            >
              {isVerifying
                ? t('profile.twoFactorModal.verifying')
                : t('profile.twoFactorModal.confirmEnable')}
            </Button>
          </>
        );
      case 'status':
        if (statusForm !== 'none') {
          const isDisable = statusForm === 'disable';
          return (
            <>
              <Button variant='ghost' size='sm' disabled={isSubmitting} onClick={resetStatusForm}>
                {t('profile.twoFactorModal.cancel')}
              </Button>
              <Button
                type='submit'
                form={STATUS_FORM_ID}
                variant={isDisable ? 'danger' : 'primary'}
                size='sm'
                disabled={isSubmitting || !secondFactorReady(factorCode, useRecovery)}
                leadingIcon={isSubmitting ? <RefreshCw className='animate-spin' /> : undefined}
              >
                {isSubmitting
                  ? isDisable
                    ? t('profile.twoFactorModal.disabling')
                    : t('profile.twoFactorModal.recoveryRegenerating')
                  : isDisable
                    ? t('profile.twoFactorModal.confirmDisable')
                    : t('profile.twoFactorModal.recoveryRegenerateConfirm')}
              </Button>
            </>
          );
        }
        return (
          <div className='flex w-full flex-wrap items-center justify-between gap-2'>
            <div className='flex flex-wrap items-center gap-2'>
              <Button
                variant='ghost'
                size='sm'
                onClick={handleForgetCurrentDevice}
                leadingIcon={<Trash2 />}
              >
                {t('profile.twoFactorModal.forgetDeviceBtn')}
              </Button>
              <Button
                variant='danger'
                size='sm'
                leadingIcon={<ShieldOff />}
                onClick={() => {
                  resetStatusForm();
                  setStatusForm('disable');
                }}
              >
                {t('profile.twoFactorModal.disableBtn')}
              </Button>
            </div>
            <Button variant='secondary' size='sm' onClick={handleClose}>
              {t('profile.twoFactorModal.close')}
            </Button>
          </div>
        );
      case 'success':
        return (
          <Button variant='primary' size='sm' onClick={handleClose} disabled={mustAckCodes}>
            {recoveryCodes
              ? t('profile.twoFactorModal.doneSaved')
              : t('profile.twoFactorModal.doneAndClose')}
          </Button>
        );
      case 'codes':
        return (
          <Button
            variant='primary'
            size='sm'
            disabled={mustAckCodes}
            onClick={() => {
              setRecoveryCodes(null);
              setStep('status');
            }}
          >
            {t('profile.twoFactorModal.doneSaved')}
          </Button>
        );
      case 'disabled':
        return (
          <Button variant='secondary' size='sm' onClick={handleClose}>
            {t('profile.twoFactorModal.close')}
          </Button>
        );
      default:
        return undefined;
    }
  })();

  return (
    <Modal
      className='profile-account-dialog'
      isOpen={isOpen}
      onClose={handleClose}
      dismissible={!mustAckCodes}
      closeLabel={t('profile.twoFactorModal.close')}
      size='md'
      title={
        <span className='flex items-center gap-2'>
          <ShieldCheck className='size-5 text-studio-accent-dark' aria-hidden='true' />
          {t('profile.twoFactorModal.heading')}
        </span>
      }
      description={t('profile.twoFactorModal.subheading')}
      footer={footer}
    >
      {/* Đã bật 2FA: trạng thái, mã khôi phục, tắt 2FA */}
      {step === 'status' && (
        <div className='space-y-4'>
          <Alert tone='success' title={t('profile.twoFactorModal.activeTitle')}>
            {t('profile.twoFactorModal.activeDesc')}
          </Alert>

          {statusMessage && (
            <Alert tone='info' role='status' className='text-xs'>
              {statusMessage}
            </Alert>
          )}

          <dl className='divide-y divide-[var(--studio-line-soft)] rounded-xl border border-studio-line bg-studio-surface-1 px-4 text-xs'>
            <div className='flex items-center justify-between gap-3 py-2.5'>
              <dt className='font-medium text-studio-ink'>
                {t('profile.twoFactorModal.securityStatusLabel')}
              </dt>
              <dd className='inline-flex items-center gap-1.5 font-semibold text-[var(--studio-status-success)]'>
                <span
                  aria-hidden='true'
                  className='size-2 rounded-full bg-[var(--studio-status-success)]'
                />
                {t('profile.twoFactorModal.securityStatusActive')}
              </dd>
            </div>
            {codesLeft !== undefined && (
              <div className='flex items-center justify-between gap-3 py-2.5'>
                <dt className='font-medium text-studio-ink'>
                  {t('profile.twoFactorModal.recoveryLeftLabel')}
                </dt>
                <dd
                  className={
                    codesLeft <= 2
                      ? 'font-semibold text-[var(--studio-status-warning)]'
                      : 'text-studio-ink-muted'
                  }
                  data-testid='recovery-codes-left'
                >
                  {t('profile.twoFactorModal.recoveryLeft', { count: codesLeft })}
                </dd>
              </div>
            )}
            <div className='flex items-center justify-between gap-3 py-2.5'>
              <dt className='font-medium text-studio-ink'>
                {t('profile.twoFactorModal.trustedDeviceLabel')}
              </dt>
              <dd className='text-studio-ink-muted'>
                {t('profile.twoFactorModal.trustedDeviceValue')}
              </dd>
            </div>
            <div className='flex items-center justify-between gap-3 py-2.5'>
              <dt className='font-medium text-studio-ink'>
                {t('profile.twoFactorModal.supportedAppsLabel')}
              </dt>
              <dd className='text-studio-ink-muted'>Google / Microsoft Authenticator</dd>
            </div>
          </dl>

          {statusForm === 'none' && (
            <div className='flex flex-wrap items-center justify-between gap-2 rounded-xl border border-studio-line px-4 py-3'>
              <p className='flex items-center gap-2 text-xs text-studio-ink-muted'>
                <LifeBuoy
                  className='size-4 shrink-0 text-[var(--studio-status-warning)]'
                  aria-hidden='true'
                />
                {codesLeft !== undefined && codesLeft <= 2
                  ? t('profile.twoFactorModal.recoveryLow')
                  : t('profile.twoFactorModal.recoveryRegenerateHint')}
              </p>
              <Button
                size='sm'
                variant='secondary'
                onClick={() => {
                  resetStatusForm();
                  setStatusForm('regenerate');
                }}
              >
                {t('profile.twoFactorModal.recoveryRegenerateBtn')}
              </Button>
            </div>
          )}

          {statusForm !== 'none' && (
            <form
              id={STATUS_FORM_ID}
              onSubmit={handleStatusSubmit}
              className={`space-y-3 rounded-xl border p-4 ${
                statusForm === 'disable'
                  ? 'border-[var(--studio-status-danger-line)] bg-[var(--studio-status-danger-soft)]'
                  : 'border-[var(--studio-status-warning-line)] bg-[var(--studio-status-warning-soft)]'
              }`}
            >
              <h3
                className={`flex items-center gap-1.5 text-sm font-bold ${
                  statusForm === 'disable'
                    ? 'text-[var(--studio-status-danger)]'
                    : 'text-studio-ink'
                }`}
              >
                {statusForm === 'disable' ? (
                  <ShieldOff className='size-4' aria-hidden='true' />
                ) : (
                  <LifeBuoy
                    className='size-4 text-[var(--studio-status-warning)]'
                    aria-hidden='true'
                  />
                )}
                {statusForm === 'disable'
                  ? t('profile.twoFactorModal.disableHeading')
                  : t('profile.twoFactorModal.recoveryRegenerateHeading')}
              </h3>
              {statusForm === 'regenerate' && (
                <p className='text-xs text-studio-ink-muted'>
                  {t('profile.twoFactorModal.recoveryRegenerateHint')}
                </p>
              )}
              {errorAlert}
              {statusForm === 'disable' && (
                <div className='space-y-1.5'>
                  <label
                    htmlFor='pf-2fa-disable-password'
                    className='block text-xs font-semibold text-studio-ink'
                  >
                    {t('profile.twoFactorModal.currentPasswordLabel')}{' '}
                    <span className='font-normal text-studio-ink-muted'>
                      {t('profile.twoFactorModal.socialLoginHint')}
                    </span>
                  </label>
                  <input
                    id='pf-2fa-disable-password'
                    type='password'
                    value={disablePassword}
                    onChange={(e) => setDisablePassword(e.target.value)}
                    autoComplete='current-password'
                    className='w-full rounded-lg border border-studio-line-strong bg-studio-surface-2 px-3 py-2 text-sm outline-none focus:border-studio-accent focus:ring-2 focus:ring-studio-accent-soft'
                  />
                </div>
              )}
              <SecondFactorInput
                id='pf-2fa-status-code'
                value={factorCode}
                onChange={setFactorCode}
                recovery={useRecovery}
                onToggleRecovery={() => {
                  setUseRecovery((v) => !v);
                  setFactorCode('');
                }}
                invalid={Boolean(errorMessage)}
              />
            </form>
          )}
        </div>
      )}

      {step === 'loading' && (
        <div
          role='status'
          className='flex flex-col items-center justify-center gap-3 py-12 text-studio-ink-muted'
        >
          <RefreshCw className='size-8 animate-spin text-studio-accent-dark' aria-hidden='true' />
          <p className='text-xs font-medium'>{t('profile.twoFactorModal.loadingKey')}</p>
        </div>
      )}

      {step === 'error' && (
        <div className='space-y-4 py-4 text-center'>
          <Alert tone='danger' title={t('profile.twoFactorModal.errorTitle')} className='text-left'>
            {errorMessage}
          </Alert>
          <Button
            variant='secondary'
            size='sm'
            leadingIcon={<RefreshCw />}
            onClick={() => void loadTwoFactorData()}
          >
            {t('profile.twoFactorModal.retry')}
          </Button>
        </div>
      )}

      {/* Thiết lập: quét QR rồi nhập mã */}
      {step === 'setup' && (
        <div className='space-y-5'>
          <section aria-labelledby='pf-2fa-step1' className='space-y-3'>
            <h3
              id='pf-2fa-step1'
              className='flex items-center gap-2 text-sm font-bold text-studio-ink'
            >
              <StepBadge n={1} />
              <Smartphone className='size-4 text-studio-accent-dark' aria-hidden='true' />
              {t('profile.twoFactorModal.step1Title')}
            </h3>
            <div className='flex flex-col items-center gap-5 rounded-xl border border-studio-line bg-studio-surface-1 p-4 sm:flex-row sm:items-start'>
              <div className='shrink-0 rounded-xl border border-studio-line bg-white p-3'>
                {qrUri ? (
                  <QRCodeSVG
                    value={qrUri}
                    size={148}
                    level='M'
                    title={t('profile.twoFactorModal.qrPlaceholder')}
                  />
                ) : (
                  <div className='grid size-[148px] place-items-center bg-studio-surface-0 text-xs text-studio-ink-muted'>
                    {t('profile.twoFactorModal.qrPlaceholder')}
                  </div>
                )}
              </div>

              <div className='min-w-0 flex-1 space-y-3 text-xs leading-relaxed text-studio-ink-muted'>
                <p>
                  {t('profile.twoFactorModal.step1GuidePrefix')}{' '}
                  <strong className='text-studio-ink'>Google Authenticator</strong>{' '}
                  {t('profile.twoFactorModal.step1GuideOr')}{' '}
                  <strong className='text-studio-ink'>Microsoft Authenticator</strong>{' '}
                  {t('profile.twoFactorModal.step1GuideMiddle')}{' '}
                  <strong className='text-studio-ink'>+</strong>{' '}
                  {t('profile.twoFactorModal.step1GuideAndSelect')}{' '}
                  <strong className='text-studio-ink'>
                    {t('profile.twoFactorModal.step1GuideScanQr')}
                  </strong>
                  .
                </p>
                <div className='space-y-1.5 border-t border-studio-line pt-3'>
                  <p className='flex items-center gap-1 font-semibold text-studio-ink'>
                    <KeyRound className='size-3.5 text-studio-ink-muted' aria-hidden='true' />
                    {t('profile.twoFactorModal.backupKeyLabel')}
                  </p>
                  <div className='flex items-start gap-2'>
                    {/* Nhóm 4 ký tự, chỉ xuống dòng giữa các nhóm (không cắt đôi một nhóm) */}
                    <code className='min-w-0 flex-1 select-all rounded-lg border border-studio-line bg-studio-surface-2 px-2.5 py-1.5 font-mono text-xs font-semibold leading-6 tracking-wider text-studio-ink'>
                      {formattedKey || backupKey}
                    </code>
                    <button
                      type='button'
                      onClick={() => void handleCopyKey()}
                      aria-label={t('profile.twoFactorModal.copyKeyTitle')}
                      title={t('profile.twoFactorModal.copyKeyTitle')}
                      className='grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg border border-studio-line bg-studio-surface-2 text-studio-ink-muted transition-colors hover:bg-studio-surface-0 hover:text-studio-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--studio-focus-ring)]'
                    >
                      {copied ? (
                        <Check
                          className='size-4 text-[var(--studio-status-success)]'
                          aria-hidden='true'
                        />
                      ) : (
                        <Copy className='size-4' aria-hidden='true' />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <form id={SETUP_FORM_ID} onSubmit={handleVerify} className='space-y-2'>
            <h3 className='flex items-center gap-2 text-sm font-bold text-studio-ink'>
              <StepBadge n={2} />
              <label htmlFor='pf-2fa-setup-code'>{t('profile.twoFactorModal.step2Title')}</label>
            </h3>
            {errorAlert}
            <input
              id='pf-2fa-setup-code'
              type='text'
              inputMode='numeric'
              autoComplete='one-time-code'
              pattern='[0-9]{6}'
              value={code}
              onChange={(e) => {
                setCode(onlyDigits(e.target.value));
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder='000000'
              aria-describedby='pf-2fa-setup-hint'
              aria-invalid={Boolean(errorMessage) || undefined}
              className={`${otpInputClass} text-2xl`}
              autoFocus
            />
            <p id='pf-2fa-setup-hint' className='text-center text-xs text-studio-ink-muted'>
              {t('profile.twoFactorModal.otpRefreshHint')}
            </p>
          </form>
        </div>
      )}

      {step === 'disabled' && (
        <div className='space-y-3 py-6 text-center'>
          <div className='mx-auto grid size-14 place-items-center rounded-2xl border border-studio-line bg-studio-surface-1 text-studio-ink-muted'>
            <ShieldOff className='size-8' aria-hidden='true' />
          </div>
          <h3 className='font-serif text-xl font-bold text-studio-ink'>
            {t('profile.twoFactorModal.disabledTitle')}
          </h3>
          <p className='mx-auto max-w-md text-xs leading-relaxed text-studio-ink-muted'>
            {t('profile.twoFactorModal.disabledDesc')}
          </p>
        </div>
      )}

      {step === 'success' && (
        <div className='space-y-4'>
          <div className='flex items-start gap-3 text-left'>
            <div className='grid size-11 shrink-0 place-items-center rounded-xl border border-[var(--studio-status-success-line)] bg-[var(--studio-status-success-soft)] text-[var(--studio-status-success)]'>
              <ShieldCheck className='size-6' aria-hidden='true' />
            </div>
            <div>
              <h3 className='font-serif text-lg font-bold text-studio-ink'>
                {t('profile.twoFactorModal.successTitle')}
              </h3>
              <p className='mt-1 text-xs leading-relaxed text-studio-ink-muted'>
                {t('profile.twoFactorModal.successDesc')}
              </p>
            </div>
          </div>
          {recoveryCodes && (
            <RecoveryCodesPanel
              codes={recoveryCodes}
              acknowledged={savedAck}
              onAcknowledgedChange={setSavedAck}
            />
          )}
        </div>
      )}

      {step === 'codes' && recoveryCodes && (
        <div className='space-y-4'>
          <Alert tone='success' title={t('profile.twoFactorModal.recoveryNewTitle')}>
            {t('profile.twoFactorModal.recoveryRegenerateHint')}
          </Alert>
          <RecoveryCodesPanel
            codes={recoveryCodes}
            acknowledged={savedAck}
            onAcknowledgedChange={setSavedAck}
          />
        </div>
      )}
    </Modal>
  );
};
