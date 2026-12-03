import React, { useState } from 'react';
import { BrandMark } from '@/shared/components/BrandMark';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  CheckCircle2,
  ShieldCheck,
  KeyRound,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
} from 'lucide-react';
import { signInWithPopup, auth, googleProvider } from '@/config/firebase';
import { authService } from '@/services/auth.service';
import {
  isRecoveryCode,
  normalizeRecoveryInput,
  onlyDigits,
} from '@/shared/features/account/recoveryCodes';
import { AuthResponse, SystemRole, normalizeSystemRole } from '@/types';
import { useTranslation } from '@/lib/i18n';
import '@/styles/modules/auth.css';

/** Decorative clipped layers (shadow, ink frame, fill) for a cut-corner comic panel. */
const PanelLayers = () => (
  <>
    <span className='pf-panel-layer pf-panel-shadow' aria-hidden='true' />
    <span className='pf-panel-layer pf-panel-frame' aria-hidden='true' />
    <span className='pf-panel-layer pf-panel-fill' aria-hidden='true' />
  </>
);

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
  const redirectTarget = queryParams.get('redirect') || queryParams.get('returnUrl');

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
    if (response.token) {
      localStorage.setItem('token', response.token);
    }
    if (response.refreshToken) {
      localStorage.setItem('refreshToken', response.refreshToken);
    }

    if (redirectTarget) {
      navigate(redirectTarget);
      return;
    }

    try {
      const landing = await authService.getLandingContext();
      if (landing?.suggestedLanding === 'AdminDashboard' || role === 'ADMINISTRATOR') {
        navigate('/admin');
      } else if (landing?.suggestedLanding === 'PublisherPortal' || role === 'PUBLISHER') {
        navigate('/publisher/series');
      } else if (landing?.suggestedLanding === 'PublicCatalog') {
        // Độc giả (không thuộc Studio nào, không được tạo Studio) vào thẳng thư viện truyện.
        navigate('/catalog');
      } else {
        // Spec §5.3 Bước 2: sau đăng nhập luôn vào màn chọn Studio, không tự vào studio gần nhất.
        navigate('/workspaces');
      }
    } catch {
      if (role === 'ADMINISTRATOR') {
        navigate('/admin');
      } else if (role === 'PUBLISHER') {
        navigate('/publisher/series');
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
    <div className='w-full'>
      {/* Brand Header */}
      <div className='mb-7'>
        <div className={hideBrand ? 'hidden' : 'flex items-center gap-2.5 mb-6'}>
          <BrandMark size={32} className='shrink-0' />
          <span className='font-serif text-xl font-bold tracking-tight text-studio-ink'>
            PanelForge
          </span>
        </div>

        {step === 'login' && (
          <div className='relative'>
            <h1
              id='auth-dialog-title'
              className='relative isolate inline-block text-[26px] sm:text-[28px] leading-tight font-serif font-semibold text-studio-ink tracking-tight'
            >
              {t('common.auth.welcomeBack')}
              <svg
                className='pf-title-stroke'
                viewBox='0 0 200 8'
                preserveAspectRatio='none'
                aria-hidden='true'
              >
                <path
                  d='M2 5.5 C 40 2.5, 90 6.5, 140 3.5 S 190 4, 198 3'
                  stroke='#F97316'
                  strokeWidth='3'
                  strokeLinecap='round'
                  fill='none'
                />
              </svg>
            </h1>
            <p className='text-sm text-studio-ink-muted mt-2.5'>{t('common.auth.loginSubtitle')}</p>
            {/* Doodles: empty speech bubble + pen strokes, kept in the empty top-right area */}
            <svg
              className={`pf-doodle -top-14 right-0 w-[72px] h-[52px] ${hideBrand ? 'hidden' : ''}`}
              viewBox='0 0 72 52'
              aria-hidden='true'
            >
              <path
                d='M10 6 H62 a6 6 0 0 1 6 6 V30 a6 6 0 0 1 -6 6 H30 L20 46 L22 36 H10 a6 6 0 0 1 -6 -6 V12 a6 6 0 0 1 6 -6 Z'
                fill='#FFFFFF'
                stroke='#44403C'
                strokeWidth='1.25'
              />
              <path
                d='M18 16 H52 M18 24 H42'
                stroke='#F97316'
                strokeWidth='2'
                strokeLinecap='round'
                opacity='0.55'
              />
            </svg>
          </div>
        )}

        {step === '2fa' && (
          <div>
            <div className='flex items-center gap-2 mb-1'>
              <button
                type='button'
                onClick={() => setStep('login')}
                className='text-studio-ink-subtle hover:text-studio-ink transition-colors p-1 -ml-1 rounded-md'
              >
                <ArrowLeft className='w-4 h-4' />
              </button>
              <h1 className='text-2xl font-serif font-bold text-studio-ink tracking-tight'>
                {t('common.auth.twoFactorTitle', 'Xác thực hai bước (2FA)')}
              </h1>
            </div>
            <p className='text-xs text-studio-ink-subtle mt-1'>{t('common.auth.twoFactorDesc')}</p>
          </div>
        )}

        {step === 'forgot' && (
          <div>
            <div className='flex items-center gap-2 mb-1'>
              <button
                type='button'
                onClick={() => setStep('login')}
                className='text-studio-ink-subtle hover:text-studio-ink transition-colors p-1 -ml-1 rounded-md'
              >
                <ArrowLeft className='w-4 h-4' />
              </button>
              <h1 className='text-2xl font-serif font-bold text-studio-ink tracking-tight'>
                {t('common.auth.forgotTitle', 'Quên mật khẩu')}
              </h1>
            </div>
            <p className='text-xs text-studio-ink-subtle mt-1'>
              {t('common.auth.forgotDesc', 'Nhập email để nhận mã xác nhận đặt lại mật khẩu.')}
            </p>
          </div>
        )}

        {step === 'reset' && (
          <div>
            <div className='flex items-center gap-2 mb-1'>
              <button
                type='button'
                onClick={() => setStep('login')}
                className='text-studio-ink-subtle hover:text-studio-ink transition-colors p-1 -ml-1 rounded-md'
              >
                <ArrowLeft className='w-4 h-4' />
              </button>
              <h1 className='text-2xl font-serif font-bold text-studio-ink tracking-tight'>
                {t('common.auth.resetTitle', 'Kích hoạt & Đặt lại mật khẩu')}
              </h1>
            </div>
            <p className='text-xs text-studio-ink-subtle mt-1'>
              {t('common.auth.resetDesc', 'Nhập mã OTP 6 số và thiết lập mật khẩu mới.')}
            </p>
          </div>
        )}
      </div>

      {/* Global Server Alerts */}
      {successNotice && (
        <div
          role='status'
          className='mb-5 p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-start gap-2.5 animate-in fade-in'
        >
          <CheckCircle2 className='w-4 h-4 text-emerald-600 shrink-0 mt-0.5' />
          <span>{successNotice}</span>
        </div>
      )}

      {serverError && (
        <div
          role='alert'
          className='mb-5 p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-start gap-2.5 animate-in fade-in'
        >
          <AlertCircle className='w-4 h-4 text-red-500 shrink-0 mt-0.5' />
          <span>{serverError}</span>
        </div>
      )}

      {/* ================================================================ */}
      {/* VIEW 1: FORM ĐĂNG NHẬP CHÍNH                                      */}
      {/* ================================================================ */}
      {step === 'login' && (
        <form onSubmit={handleLoginSubmit} className='pf-auth space-y-4' noValidate>
          {/* Email field */}
          <div>
            <label
              htmlFor='login-email'
              className='block text-[13px] font-semibold text-studio-ink-muted mb-1.5'
            >
              {t('common.auth.email')}
            </label>
            <div className='pf-field' data-invalid={!!fieldErrors.email}>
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

          {/* Password field with Show/Hide toggle */}
          <div>
            <div className='flex items-center justify-between mb-1.5'>
              <label
                htmlFor='login-password'
                className='block text-[13px] font-semibold text-studio-ink-muted'
              >
                {t('common.auth.password')}
              </label>
              <button
                type='button'
                onClick={() => {
                  setForgotEmail(email);
                  setServerError(null);
                  setSuccessNotice(null);
                  setStep('forgot');
                }}
                className='pf-link text-xs font-medium text-studio-ink-muted hover:text-studio-accent-hover hover:underline underline-offset-2 cursor-pointer'
              >
                {t('common.auth.forgot')}
              </button>
            </div>
            <div className='pf-field' data-invalid={!!fieldErrors.password}>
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

          {/* Submit Button */}
          <button
            id='login-submit-btn'
            type='submit'
            disabled={isLoading}
            aria-busy={isLoading}
            className='pf-panel pf-btn pf-btn-primary !mt-6'
          >
            <PanelLayers />
            <span className='pf-btn-label'>
              {isLoading && (
                <Loader2
                  className='w-4 h-4 animate-spin motion-reduce:animate-none'
                  aria-hidden='true'
                />
              )}
              {isLoading ? t('common.auth.submitting') : t('common.auth.submit')}
            </span>
            <span className='pf-btn-arrow' aria-hidden='true'>
              <ArrowRight className='w-4 h-4' />
            </span>
          </button>

          {/* Divider */}
          <div className='flex items-center gap-3 py-0.5' aria-hidden='true'>
            <div className='flex-1 h-px bg-studio-line' />
            <span className='inline-flex items-center gap-1.5 text-xs text-studio-ink-subtle'>
              <span className='w-1.5 h-1.5 rotate-45 bg-studio-accent/70' />
              {t('common.auth.or')}
            </span>
            <div className='flex-1 h-px bg-studio-line' />
          </div>

          {/* Google OAuth Button */}
          <button
            type='button'
            onClick={handleGoogleSignIn}
            disabled={isLoading}
            className='pf-panel pf-btn pf-btn-secondary'
          >
            <PanelLayers />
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

          {/* Register switch link */}
          <div className='text-center pt-2 space-y-2'>
            <p className='text-[13px] text-studio-ink-muted'>
              {t('common.auth.noAccount')}{' '}
              {onSwitchMode ? (
                <button
                  type='button'
                  onClick={onSwitchMode}
                  className='font-semibold text-studio-accent-text hover:text-[#9A3412] hover:underline underline-offset-2'
                >
                  {t('common.auth.createAccount')}
                </button>
              ) : (
                <Link
                  to={`/register${location.search}`}
                  replace
                  className='font-semibold text-studio-accent-text hover:text-[#9A3412] hover:underline underline-offset-2'
                >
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
              className='pf-link text-xs text-studio-ink-muted hover:text-studio-ink font-medium underline underline-offset-4 cursor-pointer'
            >
              {t('common.auth.activate')}
            </button>
          </div>
        </form>
      )}

      {/* ================================================================ */}
      {/* VIEW 2: 2FA TOTP CHALLENGE                                      */}
      {/* ================================================================ */}
      {step === '2fa' && (
        <form onSubmit={handleTwoFactorSubmit} className='space-y-4'>
          <div>
            <label
              htmlFor='two-factor-code'
              className='block text-xs font-semibold text-studio-ink mb-1.5'
            >
              {useRecoveryCode
                ? t('common.auth.twoFactorRecoveryLabel')
                : t('common.auth.twoFactorCodeLabel', 'Mã xác thực 6 chữ số')}
            </label>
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
              className={`w-full text-center text-2xl font-mono font-bold py-3 px-4 bg-studio-paper-pure border border-studio-line-soft focus:border-studio-accent focus:ring-2 focus:ring-studio-accent/20 rounded-xl outline-none transition-all shadow-xs ${
                useRecoveryCode ? 'tracking-[0.15em]' : 'tracking-[0.4em]'
              }`}
            />
            {useRecoveryCode && (
              <p id='two-factor-recovery-hint' className='mt-1.5 text-xs text-studio-ink-subtle'>
                {t('common.auth.twoFactorRecoveryHint')}
              </p>
            )}
            <button
              type='button'
              onClick={() => {
                setUseRecoveryCode((v) => !v);
                setTwoFactorCode('');
                setServerError(null);
              }}
              className='mt-2 text-xs font-semibold text-studio-accent-text hover:underline underline-offset-2 cursor-pointer'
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
              className='w-4 h-4 rounded border-studio-line text-studio-accent focus:ring-studio-accent'
            />
            <label
              htmlFor='remember-device'
              className='text-xs text-studio-ink-subtle cursor-pointer'
            >
              {t('common.auth.rememberDevice', 'Ghi nhớ thiết bị này trong 30 ngày')}
            </label>
          </div>

          <button
            type='submit'
            disabled={
              isLoading ||
              (useRecoveryCode ? !isRecoveryCode(twoFactorCode) : twoFactorCode.trim().length !== 6)
            }
            className='w-full py-3 px-4 bg-studio-accent hover:bg-studio-accent-hover disabled:bg-stone-300 disabled:cursor-not-allowed text-studio-accent-ink text-xs sm:text-sm font-semibold rounded-xl transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer'
          >
            {isLoading ? (
              <>
                <Loader2 className='w-4 h-4 animate-spin' />
                <span>{t('common.auth.twoFactorChecking', 'Đang kiểm tra mã 2FA…')}</span>
              </>
            ) : (
              <span>{t('common.auth.twoFactorConfirm', 'Xác nhận & Vào Studio')}</span>
            )}
          </button>
        </form>
      )}

      {/* ================================================================ */}
      {/* VIEW 3: QUÊN MẬT KHẨU (GỬI OTP)                                 */}
      {/* ================================================================ */}
      {step === 'forgot' && (
        <form onSubmit={handleForgotPasswordSubmit} className='space-y-4'>
          <div>
            <label
              htmlFor='forgot-email'
              className='block text-xs font-semibold text-studio-ink mb-1.5'
            >
              {t('common.auth.accountEmail', 'Email tài khoản')}
            </label>
            <input
              id='forgot-email'
              type='email'
              value={forgotEmail}
              onChange={(e) => setForgotEmail(e.target.value)}
              placeholder='creator@studio.com'
              required
              disabled={isLoading}
              className='w-full px-3.5 py-2.5 bg-studio-paper-pure border border-studio-line-soft focus:border-studio-accent focus:ring-2 focus:ring-studio-accent/20 rounded-xl text-xs sm:text-sm text-studio-ink placeholder:text-studio-ink-faint outline-none transition-all shadow-xs'
            />
          </div>

          <button
            type='submit'
            disabled={isLoading}
            className='w-full py-3 px-4 bg-[#171717] hover:bg-black disabled:bg-stone-300 text-white text-xs sm:text-sm font-semibold rounded-xl transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer'
          >
            {isLoading ? (
              <>
                <Loader2 className='w-4 h-4 animate-spin' />
                <span>{t('common.auth.sendingOtp', 'Đang gửi mã…')}</span>
              </>
            ) : (
              <span>{t('common.auth.sendOtp', 'Gửi mã xác nhận OTP')}</span>
            )}
          </button>
        </form>
      )}

      {/* ================================================================ */}
      {/* VIEW 4: ĐẶT LẠI MẬT KHẨU & KÍCH HOẠT VỚI OTP                   */}
      {/* ================================================================ */}
      {step === 'reset' && (
        <form onSubmit={handleResetPasswordSubmit} className='space-y-3.5'>
          <div>
            <label
              htmlFor='reset-email'
              className='block text-xs font-semibold text-studio-ink mb-1'
            >
              {t('common.auth.email', 'Email')}
            </label>
            <input
              id='reset-email'
              type='email'
              value={forgotEmail}
              onChange={(e) => setForgotEmail(e.target.value)}
              placeholder='creator@studio.com'
              required
              disabled={isLoading}
              className='w-full px-3.5 py-2 bg-studio-paper-pure border border-studio-line-soft focus:border-studio-accent focus:ring-2 focus:ring-studio-accent/20 rounded-xl text-xs text-studio-ink outline-none'
            />
          </div>

          <div>
            <label htmlFor='reset-otp' className='block text-xs font-semibold text-studio-ink mb-1'>
              {t('common.auth.otpLabel', 'Mã OTP (6 số)')}
            </label>
            <input
              id='reset-otp'
              type='text'
              maxLength={6}
              value={resetOtp}
              onChange={(e) => setResetOtp(e.target.value.replace(/\D/g, ''))}
              placeholder='123456'
              required
              disabled={isLoading}
              className='w-full px-3.5 py-2 bg-studio-paper-pure border border-studio-line-soft focus:border-studio-accent focus:ring-2 focus:ring-studio-accent/20 rounded-xl text-xs font-mono font-bold tracking-widest text-studio-ink outline-none'
            />
          </div>

          <div>
            <label
              htmlFor='reset-new-password'
              className='block text-xs font-semibold text-studio-ink mb-1'
            >
              {t('common.auth.newPassword', 'Mật khẩu mới')}
            </label>
            <div className='relative'>
              <input
                id='reset-new-password'
                type={showNewPassword ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={t('common.auth.newPasswordHint')}
                required
                disabled={isLoading}
                className='w-full pl-3.5 pr-10 py-2 bg-studio-paper-pure border border-studio-line-soft focus:border-studio-accent focus:ring-2 focus:ring-studio-accent/20 rounded-xl text-xs text-studio-ink outline-none'
              />
              <button
                type='button'
                onClick={() => setShowNewPassword(!showNewPassword)}
                className='absolute right-2.5 top-1/2 -translate-y-1/2 text-studio-ink-faint hover:text-studio-ink-muted'
              >
                {showNewPassword ? <EyeOff className='w-4 h-4' /> : <Eye className='w-4 h-4' />}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor='reset-confirm-password'
              className='block text-xs font-semibold text-studio-ink mb-1'
            >
              {t('common.auth.confirmNewPassword', 'Xác nhận mật khẩu mới')}
            </label>
            <input
              id='reset-confirm-password'
              type={showNewPassword ? 'text' : 'password'}
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              placeholder={t('common.auth.confirmNewPasswordPlaceholder', 'Nhập lại mật khẩu mới')}
              required
              disabled={isLoading}
              className='w-full px-3.5 py-2 bg-studio-paper-pure border border-studio-line-soft focus:border-studio-accent focus:ring-2 focus:ring-studio-accent/20 rounded-xl text-xs text-studio-ink outline-none'
            />
          </div>

          <button
            type='submit'
            disabled={isLoading}
            className='w-full py-2.5 px-4 bg-studio-accent hover:bg-studio-accent-hover disabled:bg-stone-300 text-studio-accent-ink text-xs sm:text-sm font-semibold rounded-xl transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer mt-2'
          >
            {isLoading ? (
              <>
                <Loader2 className='w-4 h-4 animate-spin' />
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
