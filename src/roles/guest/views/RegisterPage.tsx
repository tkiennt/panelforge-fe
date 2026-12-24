import '@/styles/modules/auth.css';
import React, { useState, useEffect } from 'react';
import { AuthBrand } from '../landing/AuthBrand';
import { InkBrush, InkFrame } from '../landing/homepage/Ink';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Eye, EyeOff, Check, ArrowLeft, RotateCw } from 'lucide-react';
import { signInWithPopup, auth, googleProvider } from '@/config/firebase';
import { authService } from '@/services/auth.service';
import { AuthResponse, SystemRole, normalizeSystemRole } from '@/types';
import { useTranslation } from '@/lib/i18n';
import { Spinner } from '@/shared/ui/Spinner';
import { Alert } from '@/shared/ui/Alert';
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
        confirmPassword: t('common.auth.errConfirmPasswordRequired', 'Xác nhận mật khẩu.'),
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
    <div className='pf-auth'>
      <div className='auth-heading'>
        <div className={hideBrand ? 'hidden' : 'mb-4'}>
          <AuthBrand />
          <p>{t('common.auth.mangaWorkspaceTagline', 'Không gian sản xuất truyện tranh')}</p>
        </div>

        {step === 'register' ? (
          <div>
            <h1 id='auth-dialog-title'>
              {t('common.auth.registerTitle', 'Bắt đầu câu chuyện mới')}
            </h1>
            <p>
              {t('common.auth.registerSubtitle', 'Tạo tài khoản để cộng tác cùng studio của bạn.')}
            </p>
          </div>
        ) : (
          <div>
            <div className='flex items-center gap-2 mb-1'>
              <button
                type='button'
                onClick={() => setStep('register')}
                className='auth-back'
                title={t('common.auth.backToRegister', 'Quay lại form đăng ký')}
              >
                <ArrowLeft className='w-4 h-4' />
              </button>
              <h1>{t('common.auth.checkEmailTitle', 'Kiểm tra email để kích hoạt')}</h1>
            </div>
            <p>{t('common.auth.checkEmailDesc', { email })}</p>
          </div>
        )}
      </div>

      {successNotice && (
        <Alert tone='success' announce className='mb-4'>
          {successNotice}
        </Alert>
      )}

      {serverError && (
        <Alert tone='danger' className='mb-4'>
          {serverError}
        </Alert>
      )}

      {step === 'register' && (
        <form className='auth-register' onSubmit={handleRegisterSubmit}>
          <div className='auth-identity'>
            <label htmlFor='register-fullname'>
              {t('common.auth.fullName', 'Họ và tên')} <span className='auth-required'>*</span>
            </label>
            <div className='pf-field'>
              <InkFrame shape='field' />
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
                className='pf-field-input'
              />
            </div>
            {fieldErrors.fullName && (
              <p id='register-fullname-error' className='pf-field-error'>
                {fieldErrors.fullName}
              </p>
            )}
          </div>

          <div className='auth-identity'>
            <label htmlFor='register-email'>
              {t('common.auth.email', 'Email')} <span className='auth-required'>*</span>
            </label>
            <div className='pf-field'>
              <InkFrame shape='field' />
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
                className='pf-field-input'
              />
            </div>
            {fieldErrors.email && (
              <p id='register-email-error' className='pf-field-error'>
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div>
            <label htmlFor='register-password'>
              {t('common.auth.password', 'Mật khẩu')} <span className='auth-required'>*</span>
            </label>
            <div className='pf-field'>
              <InkFrame shape='field' />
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
                className='pf-field-input'
              />
              <button
                type='button'
                onClick={() => setShowPassword(!showPassword)}
                aria-label={
                  showPassword
                    ? t('common.auth.hidePassword', 'Ẩn mật khẩu')
                    : t('common.auth.showPassword', 'Hiện mật khẩu')
                }
                className='pf-field-action'
              >
                {showPassword ? <EyeOff className='w-4 h-4' /> : <Eye className='w-4 h-4' />}
              </button>
            </div>

            <div id='register-password-requirements' className='auth-checklist'>
              <div className='font-semibold'>
                {t('common.auth.passwordChecklistTitle', 'Yêu cầu mật khẩu:')}
              </div>
              <div className='flex items-center gap-2 text-xs'>
                {hasMinLength ? (
                  <Check className='size-4 shrink-0' />
                ) : (
                  <span className='auth-box' />
                )}
                <span>{t('common.auth.reqMinChars', 'Ít nhất 6 ký tự')}</span>
              </div>

              <div className='flex items-center gap-2 text-xs'>
                {hasUppercase ? (
                  <Check className='size-4 shrink-0' />
                ) : (
                  <span className='auth-box' />
                )}
                <span>{t('common.auth.reqUppercase', 'Ít nhất 1 chữ cái viết hoa (A-Z)')}</span>
              </div>

              <div className='flex items-center gap-2 text-xs'>
                {hasSpecialChar ? (
                  <Check className='size-4 shrink-0' />
                ) : (
                  <span className='auth-box' />
                )}
                <span>
                  {t('common.auth.reqSpecial', 'Ít nhất 1 ký tự đặc biệt (ví dụ: !@#$%^&*...)')}
                </span>
              </div>
            </div>
            {fieldErrors.password && <p className='pf-field-error'>{fieldErrors.password}</p>}
          </div>

          <div>
            <label htmlFor='register-confirm-password'>
              {t('common.auth.confirmNewPassword', 'Xác nhận mật khẩu')}{' '}
              <span className='auth-required'>*</span>
            </label>
            <div className='pf-field'>
              <InkFrame shape='field' />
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
                className='pf-field-input'
              />
              <button
                type='button'
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                aria-label={
                  showConfirmPassword
                    ? t('common.auth.hidePassword', 'Ẩn mật khẩu')
                    : t('common.auth.showPassword', 'Hiện mật khẩu')
                }
                className='pf-field-action'
              >
                {showConfirmPassword ? <EyeOff className='w-4 h-4' /> : <Eye className='w-4 h-4' />}
              </button>
            </div>
            <p className='auth-confirm-hint'>{t('common.auth.confirmPasswordPlaceholder')}</p>
            {fieldErrors.confirmPassword && (
              <p id='register-confirm-error' className='pf-field-error'>
                {fieldErrors.confirmPassword}
              </p>
            )}
          </div>

          <div>
            <label htmlFor='register-phone'>
              {t('common.auth.phoneNumber', 'Số điện thoại')}{' '}
              <span>{t('common.auth.phoneOptional', '(Tùy chọn)')}</span>
            </label>
            <div className='pf-field'>
              <InkFrame shape='field' />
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
                className='pf-field-input'
              />
            </div>
            {fieldErrors.phoneNumber && <p className='pf-field-error'>{fieldErrors.phoneNumber}</p>}
          </div>

          <button type='submit' disabled={isLoading} className='pf-btn pf-btn-primary'>
            <InkBrush tone='flame' />
            {isLoading ? (
              <>
                <Spinner />
                <span>{t('common.auth.registerSubmitting', 'Đang tạo tài khoản…')}</span>
              </>
            ) : (
              <span>{t('common.auth.registerSubmit', 'Đăng ký tài khoản')}</span>
            )}
          </button>

          <div className='auth-divider'>{t('common.auth.or', 'hoặc')}</div>
          <button
            type='button'
            onClick={handleGoogleSignIn}
            disabled={isLoading}
            className='pf-btn pf-btn-secondary'
          >
            <InkFrame shape='field' />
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

          <div className='auth-switch'>
            <p>
              {t('common.auth.haveAccount', 'Đã có tài khoản?')}{' '}
              {onSwitchMode ? (
                <button type='button' onClick={onSwitchMode} className='auth-link'>
                  {t('common.auth.signIn', 'Đăng nhập')}
                </button>
              ) : (
                <Link to={`/login${location.search}`} replace className='auth-link'>
                  {t('common.auth.signIn', 'Đăng nhập')}
                </Link>
              )}
            </p>
          </div>
        </form>
      )}

      {step === 'verify_pin' && (
        <form onSubmit={handleVerifyPinSubmit}>
          <div>
            <div className='auth-label-row'>
              <label htmlFor='register-pin'>
                {t('common.auth.pinSecurityLabel', 'Mã PIN bảo mật 6 số')}
              </label>
              <span>{t('common.auth.pinExpires', 'Hạn 15 phút')}</span>
            </div>
            <div className='pf-field'>
              <InkFrame shape='field' />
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
                className='pf-field-input'
              />
            </div>
            <p>{t('common.auth.checkSpamHint', 'Kiểm tra hộp thư chính hoặc thư rác (Spam).')}</p>
          </div>

          <button
            type='submit'
            disabled={isLoading || pinCode.trim().length !== 6}
            className='pf-btn pf-btn-primary'
          >
            <InkBrush tone='flame' />
            {isLoading ? (
              <>
                <Spinner />
                <span>{t('common.auth.verifyingPin', 'Đang xác thực mã PIN…')}</span>
              </>
            ) : (
              <span>{t('common.auth.verifyPinSubmit', 'Xác thực & Vào Studio')}</span>
            )}
          </button>

          <div className='pt-2 text-center'>
            <button
              type='button'
              onClick={handleResendPin}
              disabled={resendCooldown > 0 || isLoading}
              className='auth-link'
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
