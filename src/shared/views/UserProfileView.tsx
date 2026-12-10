import React, { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { User, signOut } from 'firebase/auth';
import {
  BookOpen,
  Camera,
  History,
  KeyRound,
  Languages,
  Mail,
  Monitor,
  Pencil,
  Phone,
  ShieldCheck,
  Upload,
  UserRound,
  Wallet,
} from 'lucide-react';
import { auth } from '@/config/firebase';
import { formatDateTime, LOCALE_MAP } from '@/lib/format';
import { useTranslation, type SupportedLanguage } from '@/lib/i18n';
import { accountService } from '@/services/account.service';
import { authService } from '@/services/auth.service';
import { userService, type UserProfileDto } from '@/services/user.service';
import { walletService } from '@/services/wallet.service';
import { ChangePasswordModal } from '@/shared/features/account/ChangePasswordModal';
import { SecurityHistoryDialog } from '@/shared/features/account/SecurityHistoryDialog';
import { SessionsDialog } from '@/shared/features/account/SessionsDialog';
import { TwoFactorSetupModal } from '@/shared/features/account/TwoFactorSetupModal';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  IconButton,
  Input,
  Modal,
  Select,
  Skeleton,
} from '@/shared/ui';
import { AvatarInitials } from '@/shared/ui/dashboard/AvatarInitials';
import { getLanguageName } from '@/shared/ui/dashboard/statusTokens';
import { PROFILE_COVER_PRESETS, resolveProfileCover } from '@/shared/utils/profileCovers';
import { SYSTEM_AVATARS } from '@/shared/utils/systemImages';
import { normalizeSystemRole } from '@/types/auth';
import { StudioProfile } from './StudioProfile';
import { AdminProfileDashboard } from './AdminProfileDashboard';
import './UserProfileView.css';
import './AdminProfileDashboard.css';

export interface UserProfileProps {
  user?: User | null;
  onLogout: () => void;
  twoFactorEnabled?: boolean;
  onOpenChangePassword?: () => void;
  onOpenTwoFactor?: () => void;
  onShowToast?: (title: string, desc: string, type?: 'success' | 'error') => void;
  /** 'reader': độc giả không thuộc Studio nào, ẩn mọi phần về Studio. */
  variant?: 'studio' | 'reader';
  activeWorkspaceId?: string;
}

/** language null = chưa đổi, theo ngôn ngữ giao diện hiện tại (cùng thiết lập với nút VI/EN). */
type Draft = { username: string; phoneNumber: string; language: SupportedLanguage | null };
type DraftErrors = Partial<Record<'username' | 'phoneNumber', string>>;

const LANGUAGES: SupportedLanguage[] = ['vi', 'en'];
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
// Khớp UpdateUserProfileRequest.PhoneNumber ở Backend
const PHONE_PATTERN = /^[+(]?[0-9][0-9\s().-]{6,18}$/;

const toDraft = (profile: UserProfileDto): Draft => ({
  username: profile.username,
  phoneNumber: profile.phoneNumber ?? '',
  language: null,
});

const errorMessage = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback;

const readStoredUser = (): Record<string, unknown> => {
  try {
    return JSON.parse(localStorage.getItem('user') || '{}') ?? {};
  } catch {
    return {};
  }
};

const syncStoredUser = (profile: UserProfileDto) => {
  localStorage.setItem(
    'user',
    JSON.stringify({
      ...readStoredUser(),
      fullName: profile.username,
      username: profile.username,
      avatarUrl: profile.avatar,
      avatar: profile.avatar,
      phoneNumber: profile.phoneNumber,
    }),
  );
  window.dispatchEvent(
    new CustomEvent('user-profile-updated', {
      detail: { avatarUrl: profile.avatar, name: profile.username },
    }),
  );
};

/** Thông tin cá nhân: sửa thẳng trong ô, hàng nút Lưu chỉ hiện khi có thay đổi. */
const PersonalInfoForm: React.FC<{
  profile: UserProfileDto;
  onChange: (profile: UserProfileDto) => void;
  onSaved: () => void;
  onCancel?: () => void;
}> = ({ profile, onChange, onSaved, onCancel }) => {
  const { t, lang, setLang } = useTranslation();
  const [draft, setDraft] = useState<Draft>(() => toDraft(profile));
  const [errors, setErrors] = useState<DraftErrors>({});
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const usernameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);

  const saved = toDraft(profile);
  const username = draft.username.trim();
  const phoneNumber = draft.phoneNumber.trim();
  const infoChanged = username !== saved.username || phoneNumber !== saved.phoneNumber;
  const languageChanged = draft.language !== null && draft.language !== lang;

  const validate = (): DraftErrors => ({
    username: !username
      ? t('profile.errors.nameRequired')
      : username.length > 30
        ? t('profile.errors.nameTooLong')
        : undefined,
    phoneNumber:
      phoneNumber && !PHONE_PATTERN.test(phoneNumber)
        ? t('profile.errors.phoneInvalid')
        : undefined,
  });

  const edit = (field: keyof Draft, value: string) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setSaveError('');
  };

  const validateOnBlur = (field: keyof DraftErrors) => {
    if (draft[field] !== saved[field]) {
      setErrors((current) => ({ ...current, [field]: validate()[field] }));
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving || (!infoChanged && !languageChanged)) return;
    const found = validate();
    setErrors(found);
    if (found.username) return usernameRef.current?.focus();
    if (found.phoneNumber) return phoneRef.current?.focus();

    setSaving(true);
    setSaveError('');
    let current = profile;
    try {
      if (infoChanged) {
        // Chuỗi rỗng = xoá số điện thoại (null nghĩa là giữ nguyên)
        current = await userService.updateProfile(profile.id, {
          username,
          phoneNumber,
          avatar: profile.avatar ?? null,
        });
        onChange(current);
      }
      if (draft.language) setLang(draft.language);
      setDraft(toDraft(current));
      onSaved();
    } catch (error) {
      setSaveError(errorMessage(error, t('profile.errors.saveFailed')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      aria-labelledby='profile-info-title'
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
      className='profile-info-form grid gap-x-5 gap-y-4 @lg:grid-cols-2'
    >
      <Field label={t('profile.nameLabel')} error={errors.username} required>
        <Input
          ref={usernameRef}
          name='name'
          autoComplete='name'
          required
          value={draft.username}
          onChange={(event) => edit('username', event.target.value)}
          onBlur={() => validateOnBlur('username')}
        />
      </Field>
      <Field label={t('profile.email')} hint={t('profile.emailHint')}>
        <Input type='email' readOnly value={profile.email} />
      </Field>
      <Field label={t('profile.phoneLabel')} error={errors.phoneNumber}>
        <Input
          ref={phoneRef}
          type='tel'
          name='tel'
          autoComplete='tel'
          value={draft.phoneNumber}
          onChange={(event) => edit('phoneNumber', event.target.value)}
          onBlur={() => validateOnBlur('phoneNumber')}
        />
      </Field>
      <Field label={t('profile.languageLabel')}>
        <Select
          name='language'
          value={draft.language ?? lang}
          onChange={(event) => edit('language', event.target.value)}
        >
          {LANGUAGES.map((code) => (
            <option key={code} value={code}>
              {getLanguageName(code, code)}
            </option>
          ))}
        </Select>
      </Field>

      {saveError && (
        <Alert tone='danger' className='@lg:col-span-2'>
          {saveError}
        </Alert>
      )}
      {(infoChanged || languageChanged || onCancel) && (
        <div className='flex gap-2 @lg:col-span-2'>
          {(infoChanged || languageChanged) && (
            <Button type='submit' variant='primary' loading={saving}>
              {t('profile.saveChanges')}
            </Button>
          )}
          <Button
            type='button'
            variant='ghost'
            disabled={saving}
            onClick={() => {
              if (onCancel) {
                onCancel();
                return;
              }
              setDraft(saved);
              setErrors({});
              setSaveError('');
            }}
          >
            {t('profile.cancel')}
          </Button>
        </div>
      )}
    </form>
  );
};

const ReadOnlyInfo: React.FC<{ profile: UserProfileDto; studio?: boolean; admin?: boolean }> = ({
  profile,
  studio,
  admin,
}) => {
  const { t, lang } = useTranslation();
  const rows = [
    { label: t('profile.nameLabel'), value: profile.username, icon: UserRound },
    { label: t('profile.email'), value: profile.email, icon: Mail },
    {
      label: t('profile.phoneLabel'),
      value: profile.phoneNumber || t('profile.notUpdated'),
      icon: Phone,
    },
  ];
  if (studio)
    rows.push({
      label: t('profile.languageLabel'),
      value: getLanguageName(lang, lang),
      icon: Languages,
    });
  if (admin)
    rows.push({
      label: t('profile.admin.roleLabel'),
      value: t('navigation.roles.admin'),
      icon: ShieldCheck,
    });
  return (
    <>
      <dl className='profile-details'>
        {rows.map(({ label, value, icon: Icon }) => (
          <div key={label}>
            <dt>
              {(studio || admin) && <Icon size={16} aria-hidden='true' />}
              {label}
            </dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {!studio && <p className='profile-read-only'>{t('profile.adminReadOnly')}</p>}
    </>
  );
};

const Section: React.FC<{
  title: string;
  icon: React.ReactNode;
  id?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, icon, id, actions, children }) => (
  <Card as='section' className='profile-card'>
    <CardHeader
      className='profile-card-header'
      id={id}
      icon={icon}
      title={title}
      titleAs='h2'
      actions={actions}
    />
    <CardBody className='@container'>{children}</CardBody>
  </Card>
);

const SecurityRow: React.FC<{
  label: React.ReactNode;
  description: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}> = ({ label, description, icon, children }) => (
  <div className='profile-security-row'>
    <div className='profile-security-detail'>
      <span className='profile-security-icon'>{icon}</span>
      <div className='min-w-0'>
        <div className='flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold'>{label}</div>
        <p>{description}</p>
      </div>
    </div>
    {children}
  </div>
);

export const UserProfileView: React.FC<UserProfileProps> = ({
  user: firebaseUser,
  onLogout,
  twoFactorEnabled,
  onOpenChangePassword,
  onOpenTwoFactor,
  onShowToast,
  variant = 'studio',
  activeWorkspaceId,
}) => {
  const { t, lang } = useTranslation();
  const [profile, setProfile] = useState<UserProfileDto | null>(null);
  const [editingInfo, setEditingInfo] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [openDialog, setOpenDialog] = useState<
    'avatar' | 'password' | '2fa' | 'sessions' | 'history' | 'wallet' | null
  >(null);
  const wallet = useQuery({ queryKey: ['profileWallet'], queryFn: walletService.getMyWallet });
  const money = new Intl.NumberFormat(lang, {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  });
  // API đã trả giao dịch mới → cũ; limit = số dòng xem trước trên thẻ Ví, bỏ trống = toàn bộ.
  const walletHistory = (testId: string, limit?: number) =>
    wallet.isPending ? (
      <Skeleton className='h-24 w-full' />
    ) : wallet.isError ? (
      <Alert tone='danger'>
        {errorMessage(wallet.error, t('errors.services.wallet.loadFailed'))}
      </Alert>
    ) : !wallet.data.transactions.length ? (
      <p className='py-6 text-center text-sm text-studio-ink-subtle'>
        {t('workspace.reader.wallet.historyEmpty')}
      </p>
    ) : (
      <ul className='divide-y divide-studio-line-soft/80' data-testid={testId}>
        {wallet.data.transactions.slice(0, limit).map((tx) => (
          <li key={tx.id} className='flex items-center justify-between gap-3 py-2.5'>
            <div className='min-w-0'>
              <p className='truncate text-sm font-medium text-studio-ink'>{tx.title}</p>
              <time dateTime={tx.createdAt} className='text-xs text-studio-ink-subtle'>
                {formatDateTime(tx.createdAt, undefined, LOCALE_MAP[lang])}
              </time>
            </div>
            <div className='shrink-0 text-right'>
              <p
                className={`font-mono text-sm font-semibold tabular-nums ${
                  tx.amountVnd >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {tx.amountVnd >= 0 ? '+' : ''}
                {money.format(tx.amountVnd)}
              </p>
              <p className='font-mono text-xs text-studio-ink-subtle tabular-nums'>
                {money.format(tx.balanceAfter)}
              </p>
            </div>
          </li>
        ))}
      </ul>
    );
  const fileRef = useRef<HTMLInputElement>(null);
  const coverSaving = useRef(false);
  const [activeToken, setActiveToken] = useState('');
  const [storedTwoFactor, setStoredTwoFactor] = useState(() => {
    const stored = readStoredUser();
    return Boolean(stored.isTwoFactorEnabled ?? stored.twoFactorEnabled);
  });
  const twoFactorOn = twoFactorEnabled ?? storedTwoFactor;
  // Lỗi tải thì các dòng bảo mật trở về mô tả chung, vẫn dùng được
  const overview = useQuery({
    queryKey: ['account-overview', profile?.id],
    queryFn: accountService.getOverview,
    enabled: Boolean(profile),
    retry: false,
  });
  const security = overview.data?.security;

  const notify = (message: string, type: 'success' | 'error' = 'success') =>
    onShowToast?.(
      t(type === 'success' ? 'profile.toastSuccess' : 'profile.toastError'),
      message,
      type,
    );

  const applyProfile = (next: UserProfileDto) => {
    setProfile(next);
    setAvatarFailed(false);
    syncStoredUser(next);
  };

  const loadProfile = async () => {
    setLoadError('');
    try {
      applyProfile(await userService.getMyProfile());
    } catch (error) {
      setLoadError(errorMessage(error, t('profile.errors.loadFailed')));
    }
  };

  useEffect(() => {
    void loadProfile();
    // Chỉ tải khi mở trang, để không tải lại giữa lúc đang sửa
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveAvatar = async (save: (current: UserProfileDto) => Promise<UserProfileDto>) => {
    if (!profile || avatarSaving) return;
    setAvatarSaving(true);
    setAvatarError('');
    try {
      applyProfile(await save(profile));
      setOpenDialog(null);
      notify(t('profile.feedbackSuccess'));
    } catch (error) {
      setAvatarError(errorMessage(error, t('profile.errors.saveFailed')));
    } finally {
      setAvatarSaving(false);
    }
  };

  const handleUploadAvatar = (file: File) => {
    if (file.size > MAX_AVATAR_BYTES) {
      setAvatarError(t('profile.errors.avatarTooLarge'));
      return;
    }
    void saveAvatar(async (current) => ({
      ...current,
      avatar: await userService.uploadMyAvatar(file),
    }));
  };

  // Đổi ảnh ngay khi bấm, lưu lỗi thì trả lại bìa cũ
  const handlePickCover = async (presetId: string) => {
    if (!profile || coverSaving.current) return;
    const previous = profile.profileCoverPresetId ?? null;
    const show = (id: string | null) =>
      setProfile((current) => current && { ...current, profileCoverPresetId: id });
    coverSaving.current = true;
    show(presetId);
    try {
      await userService.setMyProfileCover(presetId);
    } catch (error) {
      show(previous);
      notify(errorMessage(error, t('profile.errors.saveFailed')), 'error');
    } finally {
      coverSaving.current = false;
    }
  };

  const handleOpen2FA = async () => {
    if (onOpenTwoFactor) {
      onOpenTwoFactor();
      return;
    }
    let token = localStorage.getItem('token') || '';
    if (firebaseUser) {
      try {
        const res = await authService.externalLogin(await firebaseUser.getIdToken());
        if (res?.token) token = res.token;
      } catch (error) {
        console.error('Lỗi đồng bộ token backend từ Firebase:', error);
      }
    }
    setActiveToken(token);
    setOpenDialog('2fa');
  };

  const handleOpenPassword = () => {
    if (onOpenChangePassword) {
      onOpenChangePassword();
      return;
    }
    setActiveToken(localStorage.getItem('token') || '');
    setOpenDialog('password');
  };

  const rememberTwoFactorState = (enabled: boolean) => {
    setStoredTwoFactor(enabled);
    localStorage.setItem(
      'user',
      JSON.stringify({
        ...readStoredUser(),
        isTwoFactorEnabled: enabled,
        twoFactorEnabled: enabled,
        // Bật 2FA cấp 10 mã khôi phục mới; tắt thì xoá hết
        twoFactorRecoveryCodesLeft: enabled ? 10 : 0,
      }),
    );
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      for (const key of [
        'token',
        'user',
        'userRole',
        'activeWorkspace',
        'workspaceRole',
        'activeProject',
      ]) {
        localStorage.removeItem(key);
      }
      onLogout();
    } catch (error) {
      console.error('Lỗi khi đăng xuất:', error);
    }
  };

  const role = profile && normalizeSystemRole(profile.role);
  const showStudios = variant === 'studio' && role === 'USER';
  const showAdmin = variant === 'studio' && role === 'ADMINISTRATOR';
  const showPublisher = variant === 'studio' && role === 'PUBLISHER';
  const pageHeading = (
    <header className='profile-heading'>
      <span className='profile-heading-icon'>
        <UserRound aria-hidden='true' />
      </span>
      <div>
        <h1>{t('profile.pageTitle')}</h1>
        <p>{t(showStudios ? 'profile.studio.pageDescription' : 'profile.pageDescription')}</p>
      </div>
    </header>
  );

  if (!profile) {
    return (
      <div className='profile-page'>
        {pageHeading}
        {loadError ? (
          <Alert
            tone='danger'
            title={t('profile.errors.loadFailed')}
            action={
              <Button size='sm' className='mt-2' onClick={() => void loadProfile()}>
                {t('profile.retry')}
              </Button>
            }
          >
            {loadError}
          </Alert>
        ) : (
          <div role='status' aria-label={t('profile.loadingProfile')} className='space-y-5'>
            <Skeleton className='h-52 w-full' />
            <Skeleton className='h-72 w-full' />
          </div>
        )}
      </div>
    );
  }

  const canEdit = role !== 'ADMINISTRATOR';
  const cover = resolveProfileCover(profile.profileCoverPresetId);
  const recoveryCodesLeft = readStoredUser().twoFactorRecoveryCodesLeft;

  const identity = (summary?: React.ReactNode, scope?: React.ReactNode) => (
    <Card as='section' className='profile-identity' aria-labelledby='profile-identity-name'>
      <div className='profile-cover' aria-hidden='true'>
        <img
          src={showAdmin ? '/images/admin-profile-harbor.webp' : cover.src}
          alt=''
          width={2172}
          height={724}
          fetchPriority='high'
          style={showAdmin ? undefined : { objectPosition: cover.position }}
        />
      </div>
      <div className='profile-identity-body'>
        <div className='profile-identity-person'>
          <div className='relative shrink-0'>
            <AvatarInitials
              src={avatarFailed ? null : profile.avatar}
              name={profile.username}
              className='profile-avatar'
              // Kích thước và cỡ chữ do .profile-avatar quyết định
              style={{ width: undefined, height: undefined, fontSize: undefined }}
              onErrorCapture={() => setAvatarFailed(true)}
            />
            {canEdit && (
              <IconButton
                variant='secondary'
                className='absolute -bottom-1 -right-1'
                aria-label={t('profile.changeAvatar')}
                title={t('profile.changeAvatar')}
                icon={<Camera aria-hidden='true' />}
                onClick={() => {
                  setAvatarError('');
                  setOpenDialog('avatar');
                }}
              />
            )}
          </div>
          <div className='min-w-0'>
            <h2 id='profile-identity-name'>{profile.username}</h2>
            {(showStudios || showAdmin || showPublisher) && (
              <>
                <p className='member-profile-email'>{profile.email}</p>
                <div className='member-profile-identity-badges'>
                  {scope}
                  {showAdmin && (
                    <span className='admin-profile-role'>
                      <ShieldCheck size={14} aria-hidden='true' />
                      {t('navigation.roles.admin')}
                    </span>
                  )}
                  {showPublisher && (
                    <span className='profile-studio-role'>
                      <BookOpen size={13} aria-hidden='true' />
                      {t('navigation.roles.publisher')}
                    </span>
                  )}
                  <span className='member-profile-status' data-active={profile.isActive}>
                    {t(
                      profile.isActive
                        ? 'profile.studio.activeAccount'
                        : 'profile.studio.inactiveAccount',
                    )}
                  </span>
                </div>
              </>
            )}
            {!canEdit && !showAdmin && (
              <span className='profile-role'>{t('navigation.roles.admin')}</span>
            )}
          </div>
        </div>
        {canEdit && (
          <div role='group' aria-label={t('profile.changeCover')} className='profile-cover-options'>
            {PROFILE_COVER_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type='button'
                aria-label={preset.name}
                aria-pressed={preset.id === cover.id}
                title={preset.name}
                onClick={() => void handlePickCover(preset.id)}
                className='profile-cover-option'
              >
                <img
                  src={preset.thumb}
                  alt=''
                  width={56}
                  height={36}
                  className='h-9 w-full object-cover'
                  style={{ objectPosition: preset.position }}
                />
              </button>
            ))}
          </div>
        )}
      </div>
      {summary}
    </Card>
  );

  const withDate = (key: string, at: string) =>
    t(key, { date: formatDateTime(at, undefined, LOCALE_MAP[lang]) });

  const settings = (
    <div className='profile-settings'>
      <Section
        title={t('profile.infoSection')}
        id='profile-info-title'
        icon={<UserRound aria-hidden='true' />}
        actions={
          showStudios &&
          !editingInfo && (
            <Button
              size='sm'
              variant='secondary'
              leadingIcon={<Pencil aria-hidden='true' />}
              onClick={() => setEditingInfo(true)}
            >
              {t('profile.studio.editInfo')}
            </Button>
          )
        }
      >
        {canEdit && (!showStudios || editingInfo) ? (
          <PersonalInfoForm
            profile={profile}
            onChange={applyProfile}
            onSaved={() => {
              setEditingInfo(false);
              notify(t('profile.feedbackSuccess'));
            }}
            onCancel={showStudios ? () => setEditingInfo(false) : undefined}
          />
        ) : (
          <ReadOnlyInfo profile={profile} studio={showStudios} admin={showAdmin} />
        )}
      </Section>

      <Section title={t('workspace.reader.wallet.title')} icon={<Wallet aria-hidden='true' />}>
        <button
          type='button'
          onClick={() => setOpenDialog('wallet')}
          className='flex w-full items-center justify-between gap-3 rounded-lg p-2 text-left hover:bg-studio-hover'
          data-testid='profile-wallet'
        >
          <span>
            <span className='block text-xs text-studio-ink-subtle'>
              {t('workspace.reader.wallet.balance')}
            </span>
            <span className='font-mono text-xl font-semibold tabular-nums text-studio-ink'>
              {wallet.data ? money.format(wallet.data.balanceVnd) : wallet.isError ? '—' : '…'}
            </span>
          </span>
          <span className='text-sm font-semibold text-accent-dark'>
            {t('workspace.reader.wallet.historyTitle')}
          </span>
        </button>
        <div className='mt-2 border-t border-studio-line-soft/80 pt-1'>
          {walletHistory('profile-wallet-recent', 5)}
        </div>
      </Section>

      <Section
        title={t(
          showStudios || showAdmin ? 'profile.studio.securityTitle' : 'profile.securitySection',
        )}
        icon={<ShieldCheck aria-hidden='true' />}
      >
        <SecurityRow
          label={t('profile.passwordLabel')}
          description={
            security?.lastPasswordChangedAt
              ? withDate('profile.security.passwordChangedAt', security.lastPasswordChangedAt)
              : t(
                  security?.hasPassword === false
                    ? 'profile.security.noPassword'
                    : 'profile.passwordDescription',
                )
          }
          icon={<KeyRound aria-hidden='true' />}
        >
          {security?.hasPassword !== false && (
            <Button size='sm' onClick={handleOpenPassword}>
              {t('profile.changePassword')}
            </Button>
          )}
        </SecurityRow>
        <SecurityRow
          description={t('profile.twoFactorDescription')}
          icon={<ShieldCheck aria-hidden='true' />}
          label={
            <>
              {t('profile.twoFactorTitle')}
              <Badge tone={twoFactorOn ? 'success' : 'warning'}>
                {t(twoFactorOn ? 'profile.twoFactorActive' : 'profile.twoFactorInactive')}
              </Badge>
            </>
          }
        >
          <Button size='sm' onClick={() => void handleOpen2FA()}>
            {t(twoFactorOn ? 'profile.manage2fa' : 'profile.setup2fa')}
          </Button>
        </SecurityRow>
        <SecurityRow
          label={t('profile.sessionLabel')}
          description={
            security
              ? t('profile.security.sessionCount', { count: security.activeSessionCount })
              : t('profile.admin.sessionsDescription')
          }
          icon={<Monitor aria-hidden='true' />}
        >
          <div className='flex flex-wrap gap-2'>
            <Button size='sm' onClick={() => setOpenDialog('sessions')}>
              {t('profile.admin.viewSessions')}
            </Button>
            <Button size='sm' className='profile-logout' onClick={() => void handleLogout()}>
              {t('profile.logout')}
            </Button>
          </div>
        </SecurityRow>
        <SecurityRow
          label={t('profile.security.historyTitle')}
          description={
            security?.lastSuccessfulLoginAt
              ? withDate('profile.security.lastLoginAt', security.lastSuccessfulLoginAt)
              : t('profile.security.historyDescription')
          }
          icon={<History aria-hidden='true' />}
        >
          <Button size='sm' onClick={() => setOpenDialog('history')}>
            {t('profile.security.viewHistory')}
          </Button>
        </SecurityRow>
      </Section>
    </div>
  );

  return (
    <div
      className={
        showStudios || showPublisher
          ? 'profile-page member-profile-page'
          : showAdmin
            ? 'profile-page admin-profile-page'
            : 'profile-page'
      }
    >
      {pageHeading}
      {showStudios ? (
        <StudioProfile
          key={activeWorkspaceId}
          accountId={profile.id}
          activeWorkspaceId={activeWorkspaceId}
          renderIdentity={identity}
          settings={settings}
        />
      ) : showAdmin ? (
        <AdminProfileDashboard
          accountId={profile.id}
          renderIdentity={identity}
          settings={settings}
        />
      ) : (
        <>
          {identity()}
          {settings}
        </>
      )}

      <Modal
        className='profile-account-dialog'
        isOpen={openDialog === 'avatar'}
        onClose={() => setOpenDialog(null)}
        closeLabel={t('profile.close')}
        title={t('profile.changeAvatar')}
      >
        <input
          ref={fileRef}
          type='file'
          accept='image/png,image/jpeg,image/webp'
          aria-label={t('profile.uploadAvatar')}
          className='hidden'
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) handleUploadAvatar(file);
          }}
        />
        <div className='flex flex-wrap items-center gap-3'>
          <Button
            variant='primary'
            loading={avatarSaving}
            leadingIcon={<Upload aria-hidden='true' />}
            onClick={() => fileRef.current?.click()}
          >
            {t('profile.uploadAvatar')}
          </Button>
          <span className='text-xs text-studio-ink-muted'>{t('profile.uploadAvatarHint')}</span>
        </div>
        {avatarError && (
          <Alert tone='danger' className='mt-3'>
            {avatarError}
          </Alert>
        )}
        <p className='mb-3 mt-6 text-sm font-semibold text-studio-ink'>
          {t('profile.presetModalTitle')}
        </p>
        <div className='grid grid-cols-3 gap-3'>
          {SYSTEM_AVATARS.map((preset) => (
            <button
              key={preset.id}
              type='button'
              disabled={avatarSaving}
              aria-pressed={profile.avatar === preset.url}
              onClick={() =>
                void saveAvatar((current) =>
                  userService.updateProfile(current.id, {
                    username: current.username,
                    avatar: preset.url,
                  }),
                )
              }
              className='profile-avatar-preset space-y-2 p-2 text-center text-xs font-semibold disabled:opacity-50'
            >
              <img
                src={preset.url}
                alt=''
                width={160}
                height={160}
                className='aspect-square w-full rounded-md object-cover'
              />
              <span className='block'>{preset.name}</span>
            </button>
          ))}
        </div>
      </Modal>

      {openDialog === 'sessions' && (
        <SessionsDialog
          accountId={profile.id}
          onClose={() => setOpenDialog(null)}
          onLogout={() => void handleLogout()}
        />
      )}
      <Modal
        isOpen={openDialog === 'wallet'}
        onClose={() => setOpenDialog(null)}
        closeLabel={t('profile.close')}
        title={t('workspace.reader.wallet.historyTitle')}
        description={
          wallet.data
            ? `${t('workspace.reader.wallet.balance')}: ${money.format(wallet.data.balanceVnd)}`
            : undefined
        }
      >
        {walletHistory('profile-wallet-history')}
      </Modal>

      {openDialog === 'history' && (
        <SecurityHistoryDialog accountId={profile.id} onClose={() => setOpenDialog(null)} />
      )}
      <TwoFactorSetupModal
        isOpen={openDialog === '2fa'}
        token={activeToken}
        twoFactorEnabled={twoFactorOn}
        isTwoFactorEnabled={twoFactorOn}
        onClose={() => setOpenDialog(null)}
        recoveryCodesLeft={typeof recoveryCodesLeft === 'number' ? recoveryCodesLeft : undefined}
        onSuccess={() => rememberTwoFactorState(true)}
        onDisabled={() => rememberTwoFactorState(false)}
      />
      <ChangePasswordModal
        isOpen={openDialog === 'password'}
        onSuccess={() => void overview.refetch()}
        token={activeToken}
        twoFactorEnabled={twoFactorOn}
        onClose={() => setOpenDialog(null)}
      />
    </div>
  );
};

export const UserProfile = UserProfileView;
