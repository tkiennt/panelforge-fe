import React, { useCallback, useEffect, useRef, useState } from 'react';
import { User, signOut } from 'firebase/auth';
import { useNavigate } from 'react-router-dom';
import { Camera, Upload } from 'lucide-react';
import { auth } from '@/config/firebase';
import { useTranslation, type SupportedLanguage } from '@/lib/i18n';
import { authService } from '@/services/auth.service';
import { userService, type UserProfileDto } from '@/services/user.service';
import { workspaceService, type WorkspaceDto } from '@/services/workspace.service';
import { ChangePasswordModal } from '@/shared/features/account/ChangePasswordModal';
import { TwoFactorSetupModal } from '@/shared/features/account/TwoFactorSetupModal';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  Select,
  Skeleton,
} from '@/shared/ui';
import { getLanguageName } from '@/shared/ui/dashboard/statusTokens';
import { PROFILE_COVER_PRESETS, resolveProfileCover } from '@/shared/utils/profileCovers';
import { SYSTEM_AVATARS } from '@/shared/utils/systemImages';
import { normalizeSystemRole } from '@/types/auth';

export interface UserProfileProps {
  user?: User | null;
  onLogout: () => void;
  onOpenTwoFactor?: () => void;
  onShowToast?: (title: string, desc: string, type?: 'success' | 'error') => void;
  /** 'reader': độc giả không thuộc Studio nào, ẩn mọi phần về Studio. */
  variant?: 'studio' | 'reader';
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
}> = ({ profile, onChange, onSaved }) => {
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
      className='grid gap-x-5 gap-y-4 @lg:grid-cols-2'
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
        <Input type='email' readOnly value={profile.email} className='bg-stone-100' />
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
      {(infoChanged || languageChanged) && (
        <div className='flex gap-2 @lg:col-span-2'>
          <Button
            type='submit'
            variant='primary'
            className='bg-(--pf-main) hover:bg-(--pf-main) hover:brightness-90'
            loading={saving}
          >
            {t('profile.saveChanges')}
          </Button>
          <Button
            type='button'
            variant='ghost'
            disabled={saving}
            onClick={() => {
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

const ReadOnlyInfo: React.FC<{ profile: UserProfileDto }> = ({ profile }) => {
  const { t } = useTranslation();
  const rows = [
    [t('profile.nameLabel'), profile.username],
    [t('profile.email'), profile.email],
    [t('profile.phoneLabel'), profile.phoneNumber || t('profile.notUpdated')],
  ];
  return (
    <>
      <dl className='grid gap-4 @lg:grid-cols-2'>
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className='text-xs font-semibold text-stone-600'>{label}</dt>
            <dd className='break-words text-sm text-stone-900'>{value}</dd>
          </div>
        ))}
      </dl>
      <p className='mt-4 text-xs text-stone-600'>{t('profile.adminReadOnly')}</p>
    </>
  );
};

const Section: React.FC<{ title: string; id?: string; children: React.ReactNode }> = ({
  title,
  id,
  children,
}) => (
  <section className='@container'>
    <h2 id={id} className='mb-4 font-serif text-2xl font-bold text-(--pf-main)'>
      {title}
    </h2>
    {children}
  </section>
);

const SecurityRow: React.FC<{ label: React.ReactNode; children: React.ReactNode }> = ({
  label,
  children,
}) => (
  <div className='flex items-center justify-between gap-3 border-(--pf-line) py-3 text-sm font-semibold text-stone-900 not-first:border-t'>
    <div className='flex min-w-0 flex-wrap items-center gap-2'>{label}</div>
    <div className='shrink-0'>{children}</div>
  </div>
);

const MyStudios: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [studios, setStudios] = useState<WorkspaceDto[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setStudios((await workspaceService.getMyWorkspaces()) ?? []);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (failed) {
    return (
      <Alert
        tone='danger'
        action={
          <Button size='sm' className='mt-2' onClick={() => void load()}>
            {t('profile.retry')}
          </Button>
        }
      >
        {t('profile.errors.studiosFailed')}
      </Alert>
    );
  }
  if (!studios) return <Skeleton className='h-12 w-full' />;
  if (studios.length === 0) {
    return (
      <EmptyState
        title={t('profile.noWorkspaces')}
        description={t('profile.noWorkspacesDesc')}
        action={
          <Button onClick={() => navigate('/workspaces')}>{t('profile.exploreWorkspaces')}</Button>
        }
      />
    );
  }
  return (
    <ul className='grid gap-2.5 @md:grid-cols-2 @2xl:grid-cols-3'>
      {studios.map((studio) => (
        <li key={studio.id}>
          <button
            type='button'
            onClick={() => navigate(`/workspaces/${studio.id}`)}
            className='h-full w-full cursor-pointer rounded-lg bg-white p-4 text-left transition-colors hover:bg-(--pf-line) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--pf-main)'
          >
            <span className='block break-words text-sm font-semibold text-stone-900'>
              {studio.name}
            </span>
            <span className='text-xs font-semibold text-(--pf-main)'>
              {studio.isOwner
                ? t('profile.studioOwner')
                : t(`workspace.roles.${String(studio.currentUserRole || 'member').toLowerCase()}`)}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
};

export const UserProfileView: React.FC<UserProfileProps> = ({
  user: firebaseUser,
  onLogout,
  onOpenTwoFactor,
  onShowToast,
  variant = 'studio',
}) => {
  const { t } = useTranslation();
  const [profile, setProfile] = useState<UserProfileDto | null>(null);
  const [loadError, setLoadError] = useState('');
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [openDialog, setOpenDialog] = useState<'avatar' | 'password' | '2fa' | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const coverSaving = useRef(false);
  const [activeToken, setActiveToken] = useState('');
  const [twoFactorOn, setTwoFactorOn] = useState(() => {
    const stored = readStoredUser();
    return Boolean(stored.isTwoFactorEnabled ?? stored.twoFactorEnabled);
  });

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

  // Đổi màu ngay khi bấm, lưu lỗi thì trả lại bìa cũ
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
    if (onOpenTwoFactor) onOpenTwoFactor();
    else setOpenDialog('2fa');
  };

  const rememberTwoFactorState = (enabled: boolean) => {
    setTwoFactorOn(enabled);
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

  if (!profile) {
    return (
      <div className='mx-auto w-full max-w-5xl p-4 sm:p-6'>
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

  const role = normalizeSystemRole(profile.role);
  const canEdit = role !== 'ADMINISTRATOR';
  const showStudios = variant === 'studio' && role === 'USER';
  const cover = resolveProfileCover(profile.profileCoverPresetId);
  const themeVars = {
    '--pf-main': cover.theme.main,
    '--pf-soft': cover.theme.soft,
    '--pf-line': cover.theme.line,
  } as React.CSSProperties;
  const outlineButton = 'border-(--pf-main) text-(--pf-main)';
  const recoveryCodesLeft = readStoredUser().twoFactorRecoveryCodesLeft;

  return (
    <div
      style={themeVars}
      className='@container flex w-full min-w-0 flex-1 flex-col bg-(--pf-soft) transition-colors duration-300 motion-reduce:transition-none'
    >
      <div className='grid flex-1 @3xl:grid-cols-[320px_minmax(0,1fr)]'>
        <div className='bg-(--pf-main) text-white transition-colors duration-300 motion-reduce:transition-none'>
          <img
            src={cover.src}
            alt=''
            width={2172}
            height={724}
            fetchPriority='high'
            className='h-56 w-full object-cover @3xl:h-96'
            style={{ objectPosition: cover.position }}
          />
          <div className='-mt-12 px-6 pb-6'>
            <div className='relative w-fit'>
              <Avatar
                src={avatarFailed ? null : profile.avatar}
                name={profile.username}
                className='size-28 border-[5px] border-(--pf-main) bg-(--pf-soft) text-3xl text-(--pf-main)'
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
            <h1 className='mt-3 break-words font-serif text-4xl font-bold leading-tight'>
              {profile.username}
            </h1>
            {canEdit && (
              <div
                role='group'
                aria-label={t('profile.changeCover')}
                className='mt-6 grid grid-cols-6 gap-2 @3xl:grid-cols-3'
              >
                {PROFILE_COVER_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type='button'
                    aria-label={preset.name}
                    aria-pressed={preset.id === cover.id}
                    title={preset.name}
                    onClick={() => void handlePickCover(preset.id)}
                    className='cursor-pointer overflow-hidden rounded-lg border-3 border-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white aria-pressed:border-white'
                  >
                    <img
                      src={preset.thumb}
                      alt=''
                      width={96}
                      height={52}
                      className='h-13 w-full object-cover'
                      style={{ objectPosition: preset.position }}
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className='w-full max-w-4xl space-y-9 px-5 py-8 @3xl:px-10'>
          <Section title={t('profile.infoSection')} id='profile-info-title'>
            {canEdit ? (
              <PersonalInfoForm
                profile={profile}
                onChange={applyProfile}
                onSaved={() => notify(t('profile.feedbackSuccess'))}
              />
            ) : (
              <ReadOnlyInfo profile={profile} />
            )}
          </Section>

          <Section title={t('profile.securitySection')}>
            <SecurityRow label={t('profile.passwordLabel')}>
              <Button
                size='sm'
                className={outlineButton}
                onClick={() => {
                  setActiveToken(localStorage.getItem('token') || '');
                  setOpenDialog('password');
                }}
              >
                {t('profile.changePassword')}
              </Button>
            </SecurityRow>
            <SecurityRow
              label={
                <>
                  {t('profile.twoFactorTitle')}
                  <Badge tone={twoFactorOn ? 'success' : 'neutral'}>
                    {t(twoFactorOn ? 'profile.twoFactorActive' : 'profile.twoFactorInactive')}
                  </Badge>
                </>
              }
            >
              <Button size='sm' className={outlineButton} onClick={() => void handleOpen2FA()}>
                {t(twoFactorOn ? 'profile.manage2fa' : 'profile.setup2fa')}
              </Button>
            </SecurityRow>
            <SecurityRow label={t('profile.sessionLabel')}>
              <Button size='sm' className={outlineButton} onClick={() => void handleLogout()}>
                {t('profile.logout')}
              </Button>
            </SecurityRow>
          </Section>

          {showStudios && (
            <Section title={t('profile.workspacesSection')}>
              <MyStudios />
            </Section>
          )}
        </div>
      </div>

      <Modal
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
          <span className='text-xs text-stone-600'>{t('profile.uploadAvatarHint')}</span>
        </div>
        {avatarError && (
          <Alert tone='danger' className='mt-3'>
            {avatarError}
          </Alert>
        )}
        <p className='mb-3 mt-6 text-sm font-semibold text-stone-900'>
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
              className='space-y-2 rounded-lg border border-stone-200 bg-white p-2 text-center text-xs font-semibold text-stone-800 hover:border-orange-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 disabled:opacity-50 aria-pressed:border-orange-500 aria-pressed:bg-orange-50'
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
        token={activeToken}
        twoFactorEnabled={twoFactorOn}
        onClose={() => setOpenDialog(null)}
      />
    </div>
  );
};

export const UserProfile = UserProfileView;
