import React, { useState, useEffect } from 'react';
import { BrandMark } from '@/shared/components/BrandMark';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  Eye,
  EyeOff,
  Check,
  X,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  MailCheck,
  RotateCw,
} from 'lucide-react';
import { signInWithPopup, auth, googleProvider } from '@/config/firebase';
import { authService } from '@/services/auth.service';
import { AuthResponse, SystemRole, normalizeSystemRole } from '@/types';
import { useTranslation } from '@/lib/i18n';
import { Spinner } from '@/shared/ui/Spinner';
import { safeRedirectTarget } from '../redirectTarget';

export interface RegisterPageProps {
  onRegisterSuccess?: (authResponse: AuthResponse) => void;
  /** Dùng trong modal có tab (trang chủ): đổi sang tab Đăng nhập thay vì chuyển trang. */
  onSwitchMode?: () => void;
  /** Ẩn dòng logo khi khung chứa đã có thương hiệu. */
  hideBrand?: boolean;
}

export const RegisterPage: React.FC<RegisterPageProps> = ({
  onRegisterSuccess,
  onSwitchMode,
  hideBrand,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();

  // Search parameters for maintaining redirect query
  const queryParams = new URLSearchParams(location.search);
  const redirectTarget = safeRedirectTarget(
    queryParams.get('redirect') || queryParams.get('returnUrl'),
  );

  // Step: 'register' | 'verify_pin'
  const [step, setStep] = useState<'register' | 'verify_pin'>('register');

  // Fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');

  // UI state
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Field validation and blur tracking
  const [fieldErrors, setFieldErrors] = useState<{
    fullName?: string;
    email?: string;
    password?: string;
    confirmPassword?: string;
    phoneNumber?: string;
  }>({});
  const [confirmPasswordTouched, setConfirmPasswordTouched] = useState(false);

  // PIN verification state
  const [pinCode, setPinCode] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  // Loading & alerts
  const [isLoading, setIsLoading] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  // Password validation rules according to backend regex: ^(?=.*[A-Z])(?=.*[^a-zA-Z0-9]).{6,}$
  const hasMinLength = password.length >= 6;
  const hasUppercase = /[A-Z]/.test(password);
  const hasSpecialChar = /[^a-zA-Z0-9]/.test(password);
  const isPasswordValid = hasMinLength && hasUppercase && hasSpecialChar;

  // Handle countdown for resend PIN
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => prev - 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  // Validate confirmPassword immediately on blur
  const handleConfirmPasswordBlur = () => {
    setConfirmPasswordTouched(true);
    if (!confirmPassword) {
      setFieldErrors((prev) => ({
        ...prev,
        confirmPassword: t('common.auth.errConfirmPasswordRequired', 'Vui lòng xác nhận mật khẩu.'),
      }));
    } else if (confirmPassword !== password) {
      setFieldErrors((prev) => ({
        ...prev,
        confirmPassword: t('common.auth.errPasswordMismatch', 'Mật khẩu xác nhận không khớp.'),
      }));
    } else {
      setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
    }
  };

  // Re-check confirmPassword when password changes if touched
  useEffect(() => {
    if (confirmPasswordTouched && confirmPassword) {
      if (confirmPassword !== password) {
        setFieldErrors((prev) => ({
          ...prev,
          confirmPassword: t('common.auth.errPasswordMismatch', 'Mật khẩu xác nhận không khớp.'),
        }));
      } else {
        setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
      }
    }
  }, [password, confirmPassword, confirmPasswordTouched, t]);

  // Auth transition after PIN verification or Google Sign-In
  const handleAuthTransition = async (response: AuthResponse) => {
    if (onRegisterSuccess) {
      onRegisterSuccess(response);
      return;
    }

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
      } else if (landing?.suggestedLanding === 'PublicCatalog') {
        // Độc giả (không thuộc Studio nào, không được tạo Studio) vào thẳng thư viện truyện.
        navigate('/catalog');
      } else {
        navigate('/workspaces');
      }
    } catch {
      navigate(role === 'ADMINISTRATOR' ? '/admin' : '/workspaces');
    }
  };

  // 1. Submit Register form
  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setSuccessNotice(null);

    const errors: {
      fullName?: string;
      email?: string;
      password?: string;
      confirmPassword?: string;
      phoneNumber?: string;
    } = {};

    const cleanFullName = fullName.trim();
    if (!cleanFullName) {
      errors.fullName = t('landing.auth.errFullNameRequired');
    } else if (cleanFullName.length > 100) {
      errors.fullName = t('landing.auth.errFullNameMaxLength');
    }

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      errors.email = t('landing.auth.errEmailRequired');
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      errors.email = t('landing.auth.errEmailInvalid');
    }

    if (!password) {
      errors.password = t('landing.auth.errPasswordRequired');
    } else if (!isPasswordValid) {
      errors.password = t('landing.auth.errPasswordCriteria');
    }

    if (!confirmPassword) {
      errors.confirmPassword = t('landing.auth.errConfirmPasswordRequired');
    } else if (confirmPassword !== password) {
      errors.confirmPassword = t('common.auth.errPasswordMismatch');
    }

    if (phoneNumber.trim() && !/^[0-9+() -]{8,16}$/.test(phoneNumber.trim())) {
      errors.phoneNumber = t('landing.auth.errPhoneInvalid');
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});

    setIsLoading(true);

    try {
      const res = await authService.register(
        cleanEmail,
        password,
        cleanFullName,
        phoneNumber.trim() || undefined,
      );

      setSuccessNotice(res.message || t('landing.auth.registerSuccessPinNotice'));
      setStep('verify_pin');
      setResendCooldown(60);
    } catch (err: any) {
      console.error('Lỗi đăng ký:', err);
      setServerError(err.message || t('landing.auth.errRegisterFailed'));
    } finally {
      setIsLoading(false);
    }
  };

  // 2. Submit PIN Verification
  const handleVerifyPinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);

    const cleanPin = pinCode.trim();
    if (cleanPin.length !== 6) {
      setServerError(t('landing.auth.errPinLength'));
      return;
    }

    setIsLoading(true);

    try {
      const authResponse = await authService.verifyEmail(email.trim(), cleanPin);
      setSuccessNotice(t('landing.auth.verifySuccessRedirect'));
      setTimeout(() => {
        handleAuthTransition(authResponse);
      }, 600);
    } catch (err: any) {
      console.error('Lỗi xác thực mã PIN:', err);
      setServerError(err.message || t('landing.auth.errPinInvalid'));
    } finally {
      setIsLoading(false);
    }
  };

  // 3. Resend Verification PIN
  const handleResendPin = async () => {
    if (resendCooldown > 0 || isLoading) return;
    setServerError(null);
    setSuccessNotice(null);

    setIsLoading(true);
    try {
      const res = await authService.resendVerification(email.trim());
      setSuccessNotice(res.message || t('landing.auth.resendPinSuccess'));
      setResendCooldown(60);
    } catch (err: any) {
      console.error('Lỗi gửi lại PIN:', err);
      setServerError(err.message || t('landing.auth.errResendPinFailed'));
    } finally {
      setIsLoading(false);
    }
  };

  // 4. Google Sign In (Auto registers new user on backend)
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
      console.error('Lỗi đăng ký qua Google:', err);
      setServerError(err.message || t('landing.auth.errGoogleRegisterFailed'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className='w-full'>
      {/* Brand Header */}
      <div className='mb-7'>
        <div className={hideBrand ? 'hidden' : 'flex items-center gap-3 mb-3'}>
          <BrandMark size={36} className='shrink-0' />
          <div>
            <span className='font-serif text-2xl font-bold tracking-tight text-studio-ink'>
              PanelForge
            </span>
            <p className='text-xs text-studio-ink-subtle font-medium'>
              {t('common.auth.mangaWorkspaceTagline', 'Không gian sản xuất truyện tranh')}
            </p>
          </div>
        </div>

        {step === 'register' ? (
          <div>
            <h1
              id='auth-dialog-title'
              className='text-2xl sm:text-3xl font-serif font-light text-studio-ink tracking-tight'
            >
              {t('common.auth.registerTitle', 'Bắt đầu câu chuyện mới')}
            </h1>
            <p className='text-xs sm:text-sm text-studio-ink-subtle mt-1'>
              {t('common.auth.registerSubtitle', 'Tạo tài khoản để cộng tác cùng studio của bạn.')}
            </p>
          </div>
        ) : (
          <div>
            <div className='flex items-center gap-2 mb-1'>
              <button
                type='button'
                onClick={() => setStep('register')}
                className='text-studio-ink-subtle hover:text-studio-ink transition-colors p-1 -ml-1 rounded-md'
                title={t('common.auth.backToRegister', 'Quay lại form đăng ký')}
              >
                <ArrowLeft className='w-4 h-4' />
              </button>
              <h1 className='text-2xl font-serif font-bold text-studio-ink tracking-tight'>
                {t('common.auth.checkEmailTitle', 'Kiểm tra email để kích hoạt')}
              </h1>
            </div>
            <p className='text-xs text-studio-ink-subtle mt-1 leading-relaxed'>
              {t('common.auth.checkEmailDesc', { email })}
            </p>
          </div>
        )}
      </div>

      {/* Global Alerts */}
      {successNotice && (
        <div
          role='status'
          className='mb-4 p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-start gap-2.5 animate-in fade-in'
        >
          <CheckCircle2 className='w-4 h-4 text-emerald-600 shrink-0 mt-0.5' />
          <span>{successNotice}</span>
        </div>
      )}

      {serverError && (
        <div
          role='alert'
          className='mb-4 p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-start gap-2.5 animate-in fade-in'
        >
          <AlertCircle className='w-4 h-4 text-red-500 shrink-0 mt-0.5' />
          <span>{serverError}</span>
        </div>
      )}

      {/* ================================================================ */}
      {/* STEP 1: FORM ĐĂNG KÝ                                            */}
      {/* ================================================================ */}
      {step === 'register' && (
        <form onSubmit={handleRegisterSubmit} className='space-y-3.5'>
          {/* Họ và tên */}
          <div>
            <label
              htmlFor='register-fullname'
              className='block text-xs font-semibold text-studio-ink mb-1'
            >
              {t('common.auth.fullName', 'Họ và tên')} <span className='text-red-500'>*</span>
            </label>
            <input
              id='register-fullname'
              type='text'
              autoComplete='name'
              maxLength={100}
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                if (fieldErrors.fullName) setFieldErrors((p) => ({ ...p, fullName: undefined }));
              }}
              placeholder='Eiichiro Oda'
              required
              aria-describedby={fieldErrors.fullName ? 'register-fullname-error' : undefined}
              aria-invalid={!!fieldErrors.fullName}
              disabled={isLoading}
              className={`w-full px-3.5 py-2.5 bg-studio-paper-pure border ${
                fieldErrors.fullName
                  ? 'border-red-400 focus:ring-red-400'
                  : 'border-studio-line-soft focus:border-studio-accent focus:ring-studio-accent/20'
              } rounded-xl text-xs sm:text-sm text-studio-ink placeholder:text-studio-ink-faint outline-none focus:ring-2 transition-all shadow-xs`}
            />
            {fieldErrors.fullName && (
              <p id='register-fullname-error' className='mt-1 text-xs text-red-600'>
                {fieldErrors.fullName}
              </p>
            )}
          </div>

          {/* Email */}
          <div>
            <label
              htmlFor='register-email'
              className='block text-xs font-semibold text-studio-ink mb-1'
            >
              {t('common.auth.email', 'Email')} <span className='text-red-500'>*</span>
            </label>
            <input
              id='register-email'
              type='email'
              autoComplete='email'
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
              }}
              placeholder='creator@studio.com'
              required
              aria-describedby={fieldErrors.email ? 'register-email-error' : undefined}
              aria-invalid={!!fieldErrors.email}
              disabled={isLoading}
              className={`w-full px-3.5 py-2.5 bg-studio-paper-pure border ${
                fieldErrors.email
                  ? 'border-red-400 focus:ring-red-400'
                  : 'border-studio-line-soft focus:border-studio-accent focus:ring-studio-accent/20'
              } rounded-xl text-xs sm:text-sm text-studio-ink placeholder:text-studio-ink-faint outline-none focus:ring-2 transition-all shadow-xs`}
            />
            {fieldErrors.email && (
              <p id='register-email-error' className='mt-1 text-xs text-red-600'>
                {fieldErrors.email}
              </p>
            )}
          </div>

          {/* Mật khẩu */}
          <div>
            <label
              htmlFor='register-password'
              className='block text-xs font-semibold text-studio-ink mb-1'
            >
              {t('common.auth.password', 'Mật khẩu')} <span className='text-red-500'>*</span>
            </label>
            <div className='relative'>
              <input
                id='register-password'
                type={showPassword ? 'text' : 'password'}
                autoComplete='new-password'
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
                }}
                placeholder='••••••••'
                required
                aria-describedby='register-password-requirements'
                aria-invalid={!!fieldErrors.password}
                disabled={isLoading}
                className={`w-full pl-3.5 pr-10 py-2.5 bg-studio-paper-pure border ${
                  fieldErrors.password
                    ? 'border-red-400 focus:ring-red-400'
                    : 'border-studio-line-soft focus:border-studio-accent focus:ring-studio-accent/20'
                } rounded-xl text-xs sm:text-sm text-studio-ink placeholder:text-studio-ink-faint outline-none focus:ring-2 transition-all shadow-xs`}
              />
              <button
                type='button'
                onClick={() => setShowPassword(!showPassword)}
                aria-label={
                  showPassword
                    ? t('common.auth.hidePassword', 'Ẩn mật khẩu')
                    : t('common.auth.showPassword', 'Hiện mật khẩu')
                }
                className='absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-studio-ink-subtle hover:text-studio-ink transition-colors cursor-pointer rounded-md'
              >
                {showPassword ? <EyeOff className='w-4 h-4' /> : <Eye className='w-4 h-4' />}
              </button>
            </div>

            {/* Password checklist (tick dần khi gõ) */}
            <div
              id='register-password-requirements'
              className='mt-2 p-2.5 rounded-lg bg-studio-hover/70 border border-studio-line-soft/80 space-y-1'
            >
              <div className='text-xs font-mono uppercase font-semibold text-studio-ink-subtle mb-1'>
                {t('common.auth.passwordChecklistTitle', 'Yêu cầu mật khẩu:')}
              </div>
              <div className='flex items-center gap-2 text-xs'>
                {hasMinLength ? (
                  <Check className='w-3.5 h-3.5 text-emerald-600 shrink-0' />
                ) : (
                  <span className='w-3.5 h-3.5 rounded-full border border-studio-line shrink-0 inline-block' />
                )}
                <span
                  className={
                    hasMinLength ? 'text-emerald-700 font-medium' : 'text-studio-ink-subtle'
                  }
                >
                  {t('common.auth.reqMinChars', 'Ít nhất 6 ký tự')}
                </span>
              </div>

              <div className='flex items-center gap-2 text-xs'>
                {hasUppercase ? (
                  <Check className='w-3.5 h-3.5 text-emerald-600 shrink-0' />
                ) : (
                  <span className='w-3.5 h-3.5 rounded-full border border-studio-line shrink-0 inline-block' />
                )}
                <span
                  className={
                    hasUppercase ? 'text-emerald-700 font-medium' : 'text-studio-ink-subtle'
                  }
                >
                  {t('common.auth.reqUppercase', 'Ít nhất 1 chữ cái viết hoa (A-Z)')}
                </span>
              </div>

              <div className='flex items-center gap-2 text-xs'>
                {hasSpecialChar ? (
                  <Check className='w-3.5 h-3.5 text-emerald-600 shrink-0' />
                ) : (
                  <span className='w-3.5 h-3.5 rounded-full border border-studio-line shrink-0 inline-block' />
                )}
                <span
                  className={
                    hasSpecialChar ? 'text-emerald-700 font-medium' : 'text-studio-ink-subtle'
                  }
                >
                  {t('common.auth.reqSpecial', 'Ít nhất 1 ký tự đặc biệt (ví dụ: !@#$%^&*...)')}
                </span>
              </div>
            </div>
            {fieldErrors.password && (
              <p className='mt-1 text-xs text-red-600'>{fieldErrors.password}</p>
            )}
          </div>

          {/* Xác nhận mật khẩu (báo lệch ngay khi blur) */}
          <div>
            <label
              htmlFor='register-confirm-password'
              className='block text-xs font-semibold text-studio-ink mb-1'
            >
              {t('common.auth.confirmNewPassword', 'Xác nhận mật khẩu')}{' '}
              <span className='text-red-500'>*</span>
            </label>
            <div className='relative'>
              <input
                id='register-confirm-password'
                type={showConfirmPassword ? 'text' : 'password'}
                autoComplete='new-password'
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                onBlur={handleConfirmPasswordBlur}
                placeholder={t('common.auth.confirmPasswordPlaceholder')}
                required
                aria-describedby={
                  fieldErrors.confirmPassword ? 'register-confirm-error' : undefined
                }
                aria-invalid={!!fieldErrors.confirmPassword}
                disabled={isLoading}
                className={`w-full pl-3.5 pr-10 py-2.5 bg-studio-paper-pure border ${
                  fieldErrors.confirmPassword
                    ? 'border-red-400 focus:ring-red-400'
                    : 'border-studio-line-soft focus:border-studio-accent focus:ring-studio-accent/20'
                } rounded-xl text-xs sm:text-sm text-studio-ink placeholder:text-studio-ink-faint outline-none focus:ring-2 transition-all shadow-xs`}
              />
              <button
                type='button'
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                aria-label={
                  showConfirmPassword
                    ? t('common.auth.hidePassword', 'Ẩn mật khẩu')
                    : t('common.auth.showPassword', 'Hiện mật khẩu')
                }
                className='absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-studio-ink-subtle hover:text-studio-ink transition-colors cursor-pointer rounded-md'
              >
                {showConfirmPassword ? <EyeOff className='w-4 h-4' /> : <Eye className='w-4 h-4' />}
              </button>
            </div>
            {fieldErrors.confirmPassword && (
              <p id='register-confirm-error' className='mt-1 text-xs text-red-600'>
                {fieldErrors.confirmPassword}
              </p>
            )}
          </div>

          {/* Số điện thoại (tùy chọn) */}
          <div>
            <label
              htmlFor='register-phone'
              className='block text-xs font-semibold text-studio-ink mb-1'
            >
              {t('common.auth.phoneNumber', 'Số điện thoại')}{' '}
              <span className='text-studio-ink-faint font-normal'>
                {t('common.auth.phoneOptional', '(Tùy chọn)')}
              </span>
            </label>
            <input
              id='register-phone'
              type='tel'
              autoComplete='tel'
              value={phoneNumber}
              onChange={(e) => {
                setPhoneNumber(e.target.value);
                if (fieldErrors.phoneNumber)
                  setFieldErrors((p) => ({ ...p, phoneNumber: undefined }));
              }}
              placeholder='+84 901 234 567'
              disabled={isLoading}
              className='w-full px-3.5 py-2.5 bg-studio-paper-pure border border-studio-line-soft focus:border-studio-accent focus:ring-2 focus:ring-studio-accent/20 rounded-xl text-xs sm:text-sm text-studio-ink placeholder:text-studio-ink-faint outline-none transition-all shadow-xs'
            />
            {fieldErrors.phoneNumber && (
              <p className='mt-1 text-xs text-red-600'>{fieldErrors.phoneNumber}</p>
            )}
          </div>

          {/* Submit Button */}
          <button
            type='submit'
            disabled={isLoading}
            className='w-full mt-3 py-3 px-4 bg-[#292524] hover:bg-[#0c0a09] disabled:bg-stone-300 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-medium rounded-xl transition-all shadow-soft-sm flex items-center justify-center gap-2 cursor-pointer'
          >
            {isLoading ? (
              <>
                <Spinner />
                <span>{t('common.auth.registerSubmitting', 'Đang tạo tài khoản…')}</span>
              </>
            ) : (
              <span>{t('common.auth.registerSubmit', 'Đăng ký tài khoản')}</span>
            )}
          </button>

          {/* Divider "hoặc" */}
          <div className='relative flex items-center justify-center my-3.5'>
            <div className='w-full border-t border-studio-line-soft' />
            <span className='absolute bg-studio-paper-warm px-3 text-xs font-mono text-studio-ink-subtle uppercase tracking-wider'>
              {t('common.auth.or', 'hoặc')}
            </span>
          </div>

          {/* Google Sign In Button */}
          <button
            type='button'
            onClick={handleGoogleSignIn}
            disabled={isLoading}
            className='w-full py-2.5 px-4 bg-studio-paper-pure hover:bg-studio-paper-warm border border-studio-line-soft hover:border-[#171717] text-studio-ink text-xs sm:text-sm font-medium rounded-xl transition-all shadow-xs flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50'
          >
            <svg className='w-4 h-4 shrink-0' viewBox='0 0 24 24'>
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
            <span>{t('common.auth.googleSignUp', 'Đăng ký với Google')}</span>
          </button>

          {/* Switch to login */}
          <div className='text-center pt-3'>
            <p className='text-xs text-studio-ink-subtle'>
              {t('common.auth.haveAccount', 'Đã có tài khoản?')}{' '}
              {onSwitchMode ? (
                <button
                  type='button'
                  onClick={onSwitchMode}
                  className='font-semibold text-studio-ink hover:text-studio-accent hover:underline'
                >
                  {t('common.auth.signIn', 'Đăng nhập')}
                </button>
              ) : (
                <Link
                  to={`/login${location.search}`}
                  replace
                  className='font-semibold text-studio-ink hover:text-studio-accent hover:underline'
                >
                  {t('common.auth.signIn', 'Đăng nhập')}
                </Link>
              )}
            </p>
          </div>
        </form>
      )}

      {/* ================================================================ */}
      {/* STEP 2: NHẬP MÃ PIN XÁC THỰC EMAIL                              */}
      {/* ================================================================ */}
      {step === 'verify_pin' && (
        <form onSubmit={handleVerifyPinSubmit} className='space-y-4'>
          <div>
            <div className='flex items-center justify-between mb-1.5'>
              <label htmlFor='register-pin' className='block text-xs font-semibold text-studio-ink'>
                {t('common.auth.pinSecurityLabel', 'Mã PIN bảo mật 6 số')}
              </label>
              <span className='text-xs font-mono text-studio-ink-subtle'>
                {t('common.auth.pinExpires', 'Hạn 15 phút')}
              </span>
            </div>
            <input
              id='register-pin'
              type='text'
              inputMode='numeric'
              pattern='[0-9]*'
              maxLength={6}
              value={pinCode}
              onChange={(e) => setPinCode(e.target.value.replace(/\D/g, ''))}
              placeholder='••••••'
              autoFocus
              required
              disabled={isLoading}
              className='w-full text-center text-3xl font-mono font-bold tracking-[0.5em] py-3.5 px-4 bg-studio-paper-pure border border-studio-line-soft focus:border-studio-accent focus:ring-2 focus:ring-studio-accent/20 rounded-xl outline-none transition-all shadow-xs'
            />
            <p className='text-xs text-studio-ink-subtle text-center mt-2'>
              {t('common.auth.checkSpamHint', 'Kiểm tra hộp thư chính hoặc thư rác (Spam).')}
            </p>
          </div>

          <button
            type='submit'
            disabled={isLoading || pinCode.trim().length !== 6}
            className='w-full py-3 px-4 bg-[#292524] hover:bg-[#0c0a09] disabled:bg-stone-300 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-medium rounded-xl transition-all shadow-soft-sm flex items-center justify-center gap-2 cursor-pointer'
          >
            {isLoading ? (
              <>
                <Spinner />
                <span>{t('common.auth.verifyingPin', 'Đang xác thực mã PIN…')}</span>
              </>
            ) : (
              <span>{t('common.auth.verifyPinSubmit', 'Xác thực & Vào Studio')}</span>
            )}
          </button>

          {/* Gửi lại mã PIN */}
          <div className='pt-2 text-center'>
            <button
              type='button'
              onClick={handleResendPin}
              disabled={resendCooldown > 0 || isLoading}
              className='inline-flex items-center gap-1.5 text-xs text-studio-ink-subtle hover:text-studio-ink disabled:text-studio-ink-faint font-medium cursor-pointer transition-colors'
            >
              <RotateCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>
                {resendCooldown > 0
                  ? t('common.auth.resendPinCountdown', { seconds: resendCooldown })
                  : t('common.auth.resendPinPrompt')}
              </span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
