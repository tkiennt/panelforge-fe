import React, { useState } from 'react';
import { AuthBrand } from '../landing/AuthBrand';
import { InkBrush, InkFrame } from '../landing/homepage/Ink';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Eye, EyeOff, Mail, KeyRound, AlertCircle, ArrowLeft, ArrowRight } from 'lucide-react';
import { signInWithPopup, auth, googleProvider } from '@/config/firebase';
import { authService } from '@/services/auth.service';
import {
  isRecoveryCode,
  normalizeRecoveryInput,
  onlyDigits,
} from '@/shared/features/account/recoveryCodes';
import { AuthResponse, SystemRole, normalizeSystemRole } from '@/types';
import { useTranslation } from '@/lib/i18n';
import { Spinner } from '@/shared/ui/Spinner';
import { Alert } from '@/shared/ui/Alert';
import { SESSION_EXPIRED_FLAG } from '@/api/axiosClient';
import '@/styles/modules/auth.css';
import { safeRedirectTarget } from '../redirectTarget';
import { resolveMemberLanding } from '@/app/memberLanding';
import { workspaceService } from '@/services/workspace.service';

export interface LoginPageProps {
  onLoginSuccess?: (authResponse: AuthResponse) => void;
  /** Dùng trong modal có tab (trang chủ): đổi sang tab Đăng ký thay vì chuyển trang. */
  onSwitchMode?: () => void;
  /** Ẩn dòng logo khi khung chứa đã có thương hiệu. */
  hideBrand?: boolean;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onLoginSuccess,
  onSwitchMode,
  hideBrand,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();

  // Search parameters for maintaining redirect query
  const queryParams = new URLSearchParams(location.search);
  const redirectTarget = safeRedirectTarget(
    queryParams.get('redirect') || queryParams.get('returnUrl'),
  );

  // Multi-step modes: 'login' | '2fa' | 'forgot' | 'reset'
  const [step, setStep] = useState<'login' | '2fa' | 'forgot' | 'reset'>('login');

  // Login form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Field validation errors
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});

  // 2FA state
  const [twoFactorCode, setTwoFactorCode] = useState('');
  // Mất điện thoại: nhập mã khôi phục (ABCDE-FGHJK) thay cho mã 6 số
  const [useRecoveryCode, setUseRecoveryCode] = useState(false);
  const [twoFactorEmail, setTwoFactorEmail] = useState('');
  const [rememberDevice, setRememberDevice] = useState(true);

  // Forgot & Reset state
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  // General loading & notification states
  const [isLoading, setIsLoading] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [sessionExpired] = useState(() => {
    const ended = sessionStorage.getItem(SESSION_EXPIRED_FLAG) === '1';
    sessionStorage.removeItem(SESSION_EXPIRED_FLAG);
    return ended;
  });

  // Handle successful login routing
  const handleAuthTransition = async (response: AuthResponse) => {
    if (onLoginSuccess) {
      onLoginSuccess(response);
      return;
    }

    // Default standalone auth handling if not provided by App wrapper
    localStorage.removeItem('activeWorkspace');
    localStorage.removeItem('workspaceRole');
    localStorage.removeItem('activeProject');
    const role: SystemRole = normalizeSystemRole(response.user?.role);
    localStorage.setItem('userRole', role);
    localStorage.setItem('pf_has_session', 'true');
    if (response.user) {
      localStorage.setItem('user', JSON.stringify(response.user));
    }

    if (redirectTarget) {
      navigate(redirectTarget);
      return;
    }

    try {
      const landing = await authService.getLandingContext();
      if (landing?.suggestedLanding === 'AdminDashboard' || role === 'ADMINISTRATOR') {
        navigate('/admin');
      } else if (landing?.suggestedLanding === 'PublicCatalog') {
        // Độc giả (không thuộc Studio nào, không được tạo Studio) vào thẳng thư viện truyện.
        navigate('/catalog');
      } else {
        navigate(resolveMemberLanding(await workspaceService.getMyWorkspaces()));
      }
    } catch {
      if (role === 'ADMINISTRATOR') {
        navigate('/admin');
      } else {
        navigate('/workspaces');
      }
    }
  };

  // 1. Submit login credentials
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setServerError(null);
    setSuccessNotice(null);

    const errors: { email?: string; password?: string } = {};
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      errors.email = t('common.auth.errEmailRequired');
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errors.email = t('common.auth.errEmailInvalid');
    }

    if (!password) {
      errors.password = t('common.auth.errPasswordRequired');
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});

    setIsLoading(true);

    try {
      const response = await authService.login(trimmedEmail, password);

      // Handle 2FA Challenge requirement
      if (response?.requiresTwoFactor) {
        setTwoFactorEmail(response.twoFactorEmail || trimmedEmail);
        setStep('2fa');
        setServerError(null);
        return;
      }

      await handleAuthTransition(response);
    } catch (err: any) {
      // Không log err: lỗi HTTP có thể chứa payload kèm mật khẩu.
      setServerError(err?.message || t('common.auth.errLoginFailed'));
    } finally {
      setIsLoading(false);
    }
  };

  // 2. Submit 2FA TOTP code
  const handleTwoFactorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = twoFactorCode.trim();
    if (useRecoveryCode ? !isRecoveryCode(cleanCode) : cleanCode.length !== 6) {
      setServerError(
        useRecoveryCode
          ? t('common.auth.errRecoveryCodeFormat')
          : t('common.auth.errTwoFactorCodeLength'),
      );
      return;
    }

    setIsLoading(true);
    setServerError(null);

    try {
      const response = await authService.verifyTwoFactor({
        email: twoFactorEmail || email.trim(),
        code: cleanCode,
        rememberDevice,
        deviceName:
          typeof navigator !== 'undefined' ? navigator.userAgent.substring(0, 100) : 'Browser',
      });

      if (response?.rememberDeviceToken) {
        localStorage.setItem('pf_remember_device', response.rememberDeviceToken);
      }

      await handleAuthTransition(response);
    } catch (err: any) {
      console.error('Lỗi xác thực 2FA:', err);
      setServerError(err.message || t('common.auth.errTwoFactorInvalid'));
    } finally {
      setIsLoading(false);
    }
  };

  // 3. Submit Forgot Password request
  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmail = forgotEmail.trim() || email.trim();
    if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      setServerError(t('common.auth.errForgotEmailRequired'));
      return;
    }

    setIsLoading(true);
    setServerError(null);

    try {
      await authService.forgotPassword(targetEmail);
      setForgotEmail(targetEmail);
      setStep('reset');
      setSuccessNotice(t('common.auth.otpSentNotice', { email: targetEmail }));
    } catch (err: any) {
      console.error('Lỗi yêu cầu quên mật khẩu:', err);
      setServerError(err.message || t('common.auth.errForgotFailed'));
    } finally {
      setIsLoading(false);
    }
  };

  // 4. Submit Reset Password & Activate Account
  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmail = forgotEmail.trim() || email.trim();
    if (!targetEmail) {
      setServerError(t('common.auth.errEmailRequired'));
      return;
    }

    if (resetOtp.trim().length !== 6) {
      setServerError(t('common.auth.errOtpLength'));
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setServerError(t('common.auth.errPasswordMismatch'));
      return;
    }

    const pwdRegex = /^(?=.*[A-Z])(?=.*[^a-zA-Z0-9]).{6,}$/;
    if (!pwdRegex.test(newPassword)) {
      setServerError(t('common.auth.errPasswordComplexity'));
      return;
    }

    setIsLoading(true);
    setServerError(null);

    try {
      await authService.resetPassword({
        email: targetEmail,
        token: resetOtp.trim(),
        newPassword,
        confirmPassword: confirmNewPassword,
      });

      setEmail(targetEmail);
      setPassword('');
      setStep('login');
      setSuccessNotice(t('common.auth.resetSuccessNotice'));
    } catch (err: any) {
      console.error('Lỗi đặt lại mật khẩu:', err);
      setServerError(err.message || t('common.auth.errLoginFailed'));
    } finally {
      setIsLoading(false);
    }
  };

  // 5. Google Sign In via Firebase OAuth
  const handleGoogleSignIn = async () => {
    setIsLoading(true);
    setServerError(null);

    try {
      const result = await signInWithPopup(auth, googleProvider);
      const idToken = await result.user.getIdToken();
      const backendResponse = await authService.externalLogin(idToken);
      await handleAuthTransition(backendResponse);
    } catch (err: any) {
      if (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request') {
        setIsLoading(false);
        return;
      }
      console.error('Lỗi đăng nhập Google:', err);
      setServerError(err.message || t('landing.auth.errGoogleLoginFailed'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className='pf-auth'>
      <div className='auth-heading'>
        <div className={hideBrand ? 'hidden' : 'mb-4'}>
          <AuthBrand />
        </div>

        {step === 'login' && (
          <div>
            <h1 id='auth-dialog-title'>{t('common.auth.welcomeBack')}</h1>
            <p>{t('common.auth.loginSubtitle')}</p>
          </div>
        )}

        {step === '2fa' && (
          <div>
            <div className='flex items-center gap-2 mb-1'>
              <button type='button' onClick={() => setStep('login')} className='auth-back'>
                <ArrowLeft className='w-4 h-4' />
              </button>
              <h1>{t('common.auth.twoFactorTitle', 'Xác thực hai bước (2FA)')}</h1>
            </div>
            <p>{t('common.auth.twoFactorDesc')}</p>
          </div>
        )}

        {step === 'forgot' && (
          <div>
            <div className='flex items-center gap-2 mb-1'>
              <button type='button' onClick={() => setStep('login')} className='auth-back'>
                <ArrowLeft className='w-4 h-4' />
              </button>
              <h1>{t('common.auth.forgotTitle', 'Quên mật khẩu')}</h1>
            </div>
            <p>{t('common.auth.forgotDesc', 'Nhập email để nhận mã xác nhận đặt lại mật khẩu.')}</p>
          </div>
        )}

        {step === 'reset' && (
          <div>
            <div className='flex items-center gap-2 mb-1'>
              <button type='button' onClick={() => setStep('login')} className='auth-back'>
                <ArrowLeft className='w-4 h-4' />
              </button>
              <h1>{t('common.auth.resetTitle', 'Kích hoạt & Đặt lại mật khẩu')}</h1>
            </div>
            <p>{t('common.auth.resetDesc', 'Nhập mã OTP 6 số và thiết lập mật khẩu mới.')}</p>
          </div>
        )}
      </div>

      {successNotice && (
        <Alert tone='success' announce className='mb-5'>
          {successNotice}
        </Alert>
      )}

      {sessionExpired && !serverError && !successNotice && step === 'login' && (
        <Alert tone='warning' announce className='mb-5'>
          {t('navigation.app.sessionExpiredTitle')}. {t('navigation.app.sessionExpiredDesc')}
        </Alert>
      )}

      {serverError && (
        <Alert tone='danger' className='mb-5'>
          {serverError}
        </Alert>
      )}

      {step === 'login' && (
        <form onSubmit={handleLoginSubmit} noValidate>
          <div>
            <label htmlFor='login-email'>{t('common.auth.email')}</label>
            <div className='pf-field'>
              <InkFrame shape='field' />
              <span className='pf-field-icon' aria-hidden='true'>
                <Mail className='w-4 h-4' />
              </span>
              <input
                id='login-email'
                type='email'
                autoComplete='username'
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
                }}
                placeholder='creator@studio.com'
                required
                aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
                aria-invalid={!!fieldErrors.email}
                readOnly={isLoading}
                className='pf-field-input'
              />
            </div>
            {fieldErrors.email && (
              <p id='login-email-error' className='pf-field-error'>
                <AlertCircle className='w-3.5 h-3.5 shrink-0' aria-hidden='true' />
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div>
            <div className='auth-label-row'>
              <label htmlFor='login-password'>{t('common.auth.password')}</label>
              <button
                type='button'
                onClick={() => {
                  setForgotEmail(email);
                  setServerError(null);
                  setSuccessNotice(null);
                  setStep('forgot');
                }}
                className='auth-link'
              >
                {t('common.auth.forgot')}
              </button>
            </div>
            <div className='pf-field'>
              <InkFrame shape='field' />
              <span className='pf-field-icon' aria-hidden='true'>
                <KeyRound className='w-4 h-4' />
              </span>
              <input
                id='login-password'
                type={showPassword ? 'text' : 'password'}
                autoComplete='current-password'
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password)
                    setFieldErrors((prev) => ({ ...prev, password: undefined }));
                }}
                placeholder='••••••••'
                required
                aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
                aria-invalid={!!fieldErrors.password}
                readOnly={isLoading}
                className='pf-field-input'
              />
              <button
                type='button'
                onClick={() => setShowPassword(!showPassword)}
                aria-label={
                  showPassword ? t('common.auth.hidePassword') : t('common.auth.showPassword')
                }
                aria-pressed={showPassword}
                className='pf-field-action'
              >
                {showPassword ? <EyeOff className='w-4 h-4' /> : <Eye className='w-4 h-4' />}
              </button>
            </div>
            {fieldErrors.password && (
              <p id='login-password-error' className='pf-field-error'>
                <AlertCircle className='w-3.5 h-3.5 shrink-0' aria-hidden='true' />
                {fieldErrors.password}
              </p>
            )}
          </div>

          <button
            id='login-submit-btn'
            type='submit'
            disabled={isLoading}
            aria-busy={isLoading}
            className='pf-btn pf-btn-primary'
          >
            <InkBrush />

            <span className='pf-btn-label'>
              {isLoading && <Spinner />}
              {isLoading ? t('common.auth.submitting') : t('common.auth.submit')}
            </span>
            <ArrowRight size={18} aria-hidden='true' />
          </button>

          <div className='auth-divider' aria-hidden='true'>
            {t('common.auth.or')}
          </div>
          <button
            type='button'
            onClick={handleGoogleSignIn}
            disabled={isLoading}
            className='pf-btn pf-btn-secondary'
          >
            <InkFrame shape='field' />

            <svg className='w-4 h-4 shrink-0' viewBox='0 0 24 24' aria-hidden='true'>
              <path
                d='M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z'
                fill='#4285F4'
              />
              <path
                d='M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z'
                fill='#34A853'
              />
              <path
                d='M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z'
                fill='#FBBC05'
              />
              <path
                d='M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z'
                fill='#EA4335'
              />
            </svg>
            <span>{t('common.auth.google')}</span>
          </button>

          <div className='auth-switch'>
            <p>
              {t('common.auth.noAccount')}{' '}
              {onSwitchMode ? (
                <button type='button' onClick={onSwitchMode} className='auth-link'>
                  {t('common.auth.createAccount')}
                </button>
              ) : (
                <Link to={`/register${location.search}`} replace className='auth-link'>
                  {t('common.auth.createAccount')}
                </Link>
              )}
            </p>
            <button
              type='button'
              onClick={() => {
                setForgotEmail(email);
                setServerError(null);
                setSuccessNotice(null);
                setStep('reset');
              }}
              className='auth-link'
            >
              {t('common.auth.activate')}
            </button>
          </div>
        </form>
      )}

      {step === '2fa' && (
        <form onSubmit={handleTwoFactorSubmit}>
          <div>
            <label htmlFor='two-factor-code'>
              {useRecoveryCode
                ? t('common.auth.twoFactorRecoveryLabel')
                : t('common.auth.twoFactorCodeLabel', 'Mã xác thực 6 chữ số')}
            </label>
            <div className='pf-field'>
              <InkFrame shape='field' />
              <input
                id='two-factor-code'
                type='text'
                inputMode={useRecoveryCode ? 'text' : 'numeric'}
                autoComplete={useRecoveryCode ? 'off' : 'one-time-code'}
                autoCapitalize={useRecoveryCode ? 'characters' : undefined}
                spellCheck={false}
                value={twoFactorCode}
                onChange={(e) =>
                  setTwoFactorCode(
                    useRecoveryCode
                      ? normalizeRecoveryInput(e.target.value)
                      : onlyDigits(e.target.value),
                  )
                }
                placeholder={useRecoveryCode ? 'ABCDE-FGHJK' : '000000'}
                aria-describedby={useRecoveryCode ? 'two-factor-recovery-hint' : undefined}
                autoFocus
                required
                disabled={isLoading}
                className='pf-field-input'
              />
            </div>
            {useRecoveryCode && (
              <p id='two-factor-recovery-hint'>{t('common.auth.twoFactorRecoveryHint')}</p>
            )}
            <button
              type='button'
              onClick={() => {
                setUseRecoveryCode((v) => !v);
                setTwoFactorCode('');
                setServerError(null);
              }}
              className='auth-link'
            >
              {useRecoveryCode
                ? t('common.auth.twoFactorUseAuthenticator')
                : t('common.auth.twoFactorUseRecovery')}
            </button>
          </div>

          <div className='flex items-center gap-2 pt-1'>
            <input
              id='remember-device'
              type='checkbox'
              checked={rememberDevice}
              onChange={(e) => setRememberDevice(e.target.checked)}
            />
            <label htmlFor='remember-device'>
              {t('common.auth.rememberDevice', 'Ghi nhớ thiết bị này trong 30 ngày')}
            </label>
          </div>

          <button
            type='submit'
            disabled={
              isLoading ||
              (useRecoveryCode ? !isRecoveryCode(twoFactorCode) : twoFactorCode.trim().length !== 6)
            }
            className='pf-btn pf-btn-primary'
          >
            <InkBrush />
            {isLoading ? (
              <>
                <Spinner />
                <span>{t('common.auth.twoFactorChecking', 'Đang kiểm tra mã 2FA…')}</span>
              </>
            ) : (
              <span>{t('common.auth.twoFactorConfirm', 'Xác nhận & Vào Studio')}</span>
            )}
          </button>
        </form>
      )}

      {step === 'forgot' && (
        <form onSubmit={handleForgotPasswordSubmit}>
          <div>
            <label htmlFor='forgot-email'>{t('common.auth.accountEmail', 'Email tài khoản')}</label>
            <div className='pf-field'>
              <InkFrame shape='field' />
              <input
                id='forgot-email'
                type='email'
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                placeholder='creator@studio.com'
                required
                disabled={isLoading}
                className='pf-field-input'
              />
            </div>
          </div>

          <button type='submit' disabled={isLoading} className='pf-btn pf-btn-primary'>
            <InkBrush />
            {isLoading ? (
              <>
                <Spinner />
                <span>{t('common.auth.sendingOtp', 'Đang gửi mã…')}</span>
              </>
            ) : (
              <span>{t('common.auth.sendOtp', 'Gửi mã xác nhận OTP')}</span>
            )}
          </button>
        </form>
      )}

      {step === 'reset' && (
        <form onSubmit={handleResetPasswordSubmit}>
          <div>
            <label htmlFor='reset-email'>{t('common.auth.email', 'Email')}</label>
            <div className='pf-field'>
              <InkFrame shape='field' />
              <input
                id='reset-email'
                type='email'
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                placeholder='creator@studio.com'
                required
                disabled={isLoading}
                className='pf-field-input'
              />
            </div>
          </div>

          <div>
            <label htmlFor='reset-otp'>{t('common.auth.otpLabel', 'Mã OTP (6 số)')}</label>
            <div className='pf-field'>
              <InkFrame shape='field' />
              <input
                id='reset-otp'
                type='text'
                maxLength={6}
                value={resetOtp}
                onChange={(e) => setResetOtp(e.target.value.replace(/\D/g, ''))}
                placeholder='123456'
                required
                disabled={isLoading}
                className='pf-field-input'
              />
            </div>
          </div>

          <div>
            <label htmlFor='reset-new-password'>
              {t('common.auth.newPassword', 'Mật khẩu mới')}
            </label>
            <div className='pf-field'>
              <InkFrame shape='field' />
              <input
                id='reset-new-password'
                type={showNewPassword ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                disabled={isLoading}
                className='pf-field-input'
              />
              <button
                type='button'
                onClick={() => setShowNewPassword(!showNewPassword)}
                className='pf-field-action'
              >
                {showNewPassword ? <EyeOff className='w-4 h-4' /> : <Eye className='w-4 h-4' />}
              </button>
            </div>
            <p>{t('common.auth.newPasswordHint')}</p>
          </div>

          <div>
            <label htmlFor='reset-confirm-password'>
              {t('common.auth.confirmNewPassword', 'Xác nhận mật khẩu mới')}
            </label>
            <div className='pf-field'>
              <InkFrame shape='field' />
              <input
                id='reset-confirm-password'
                type={showNewPassword ? 'text' : 'password'}
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder={t(
                  'common.auth.confirmNewPasswordPlaceholder',
                  'Nhập lại mật khẩu mới',
                )}
                required
                disabled={isLoading}
                className='pf-field-input'
              />
            </div>
          </div>

          <button type='submit' disabled={isLoading} className='pf-btn pf-btn-primary'>
            <InkBrush />
            {isLoading ? (
              <>
                <Spinner />
                <span>{t('common.actions.saving', 'Đang xử lý…')}</span>
              </>
            ) : (
              <span>{t('common.auth.resetSubmit', 'Xác nhận & Cập nhật mật khẩu')}</span>
            )}
          </button>
        </form>
      )}
    </div>
  );
};
