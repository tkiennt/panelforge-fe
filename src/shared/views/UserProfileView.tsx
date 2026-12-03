import React, { useCallback, useEffect, useRef, useState } from 'react';
import { User, signOut } from 'firebase/auth';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Building2, Camera, Image as ImageIcon, Shield, UserRound } from 'lucide-react';
import { auth } from '@/config/firebase';
import { useTranslation } from '@/lib/i18n';
import { authService } from '@/services/auth.service';
import { userService, type UserProfileDto } from '@/services/user.service';
import { workspaceService, type WorkspaceDto } from '@/services/workspace.service';
import { ChangePasswordModal } from '@/shared/features/account/ChangePasswordModal';
import { TwoFactorSetupModal } from '@/shared/features/account/TwoFactorSetupModal';
import { ProfileCoverPickerDialog } from '@/shared/features/profile/ProfileCoverPickerDialog';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  Select,
  Skeleton,
} from '@/shared/ui';
import { getLanguageName } from '@/shared/ui/dashboard/statusTokens';
import { resolveProfileCover } from '@/shared/utils/profileCovers';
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

type Draft = { username: string; phoneNumber: string; language: string };
type DraftErrors = Partial<Record<'username' | 'phoneNumber', string>>;

const READING_LANGUAGES = ['vi', 'en'];
// Trình đọc chương lấy ngôn ngữ từ khoá này, thiếu thì dùng 'vi'
const READING_LANGUAGE_KEY = 'preferred_reading_language';
// Khớp UpdateUserProfileRequest.PhoneNumber ở Backend
const PHONE_PATTERN = /^[+(]?[0-9][0-9\s().-]{6,18}$/;

const toDraft = (profile: UserProfileDto): Draft => ({
  username: profile.username,
  phoneNumber: profile.phoneNumber ?? '',
  language: profile.preferredReadingLanguage || 'vi',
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
  if (profile.preferredReadingLanguage) {
    localStorage.setItem(READING_LANGUAGE_KEY, profile.preferredReadingLanguage);
  }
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
  const { t, lang } = useTranslation();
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
  const languageChanged = draft.language !== saved.language;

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
      if (languageChanged) {
        const language = await userService.updateReadingLanguage(draft.language);
        current = { ...current, preferredReadingLanguage: language };
        onChange(current);
      }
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
      className='space-y-4'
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
      <Field label={t('profile.languageLabel')} hint={t('profile.languageHint')}>
        <Select
          name='readingLanguage'
          value={draft.language}
          onChange={(event) => edit('language', event.target.value)}
        >
          {READING_LANGUAGES.map((code) => (
            <option key={code} value={code}>
              {getLanguageName(code, lang)}
            </option>
          ))}
        </Select>
      </Field>

      {saveError && <Alert tone='danger'>{saveError}</Alert>}
      {(infoChanged || languageChanged) && (
        <div className='flex justify-end gap-2 border-t border-stone-200 pt-4'>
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
          <Button type='submit' variant='primary' loading={saving}>
            {t('profile.saveChanges')}
          </Button>
        </div>
      )}
    </form>
  );
};

const ReadOnlyInfo: React.FC<{ profile: UserProfileDto }> = ({ profile }) => {
  const { t, lang } = useTranslation();
  const rows = [
    [t('profile.nameLabel'), profile.username],
    [t('profile.email'), profile.email],
    [t('profile.phoneLabel'), profile.phoneNumber || t('profile.notUpdated')],
    [t('profile.languageLabel'), getLanguageName(toDraft(profile).language, lang)],
  ];
  return (
    <>
      <dl className='space-y-3'>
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
    <ul className='divide-y divide-stone-200'>
      {studios.map((studio) => (
        <li
          key={studio.id}
          className='flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0'
        >
          <div className='min-w-0'>
            <p className='truncate text-sm font-semibold text-stone-900'>{studio.name}</p>
            <p className='text-xs text-stone-600'>
              {studio.isOwner
                ? t('profile.studioOwner')
                : t(`workspace.roles.${String(studio.currentUserRole || 'member').toLowerCase()}`)}
            </p>
          </div>
          <Button
            size='sm'
            className='shrink-0'
            aria-label={`${t('profile.enterStudio')}: ${studio.name}`}
            onClick={() => navigate(`/workspaces/${studio.id}`)}
          >
            {t('profile.enterStudio')}
            <ArrowRight aria-hidden='true' />
          </Button>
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
  const [openDialog, setOpenDialog] = useState<'avatar' | 'cover' | 'password' | '2fa' | null>(
    null,
  );
  // undefined = không xem trước; null = xem trước bìa mặc định
  const [coverPreviewId, setCoverPreviewId] = useState<string | null | undefined>(undefined);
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

  const handlePickAvatar = async (url: string) => {
    if (!profile || avatarSaving) return;
    setAvatarSaving(true);
    try {
      applyProfile(
        await userService.updateProfile(profile.id, { username: profile.username, avatar: url }),
      );
      setOpenDialog(null);
      notify(t('profile.feedbackSuccess'));
    } catch (error) {
      notify(errorMessage(error, t('profile.errors.saveFailed')), 'error');
    } finally {
      setAvatarSaving(false);
    }
  };

  const handleApplyCover = async (presetId: string | null) => {
    const updated = await userService.setMyProfileCover(presetId);
    setProfile(
      (current) =>
        current && { ...current, profileCoverPresetId: updated.profileCoverPresetId ?? null },
    );
    notify(t('profile.feedbackSavedCover'));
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
  const savedCoverId = profile.profileCoverPresetId ?? null;
  const cover = resolveProfileCover(coverPreviewId !== undefined ? coverPreviewId : savedCoverId);
  const recoveryCodesLeft = readStoredUser().twoFactorRecoveryCodesLeft;

  return (
    <div className='mx-auto w-full min-w-0 max-w-5xl space-y-5 p-4 sm:p-6'>
      <Card className='overflow-hidden'>
        <div className='relative h-32 bg-stone-200 sm:h-40'>
          <img
            src={cover.src}
            alt=''
            width={1024}
            height={160}
            className='size-full object-cover'
            style={{ objectPosition: cover.position }}
          />
          {canEdit && (
            <Button
              size='sm'
              className='absolute right-3 top-3'
              leadingIcon={<ImageIcon aria-hidden='true' />}
              onClick={() => setOpenDialog('cover')}
            >
              {t('profile.changeCover')}
            </Button>
          )}
        </div>
        <div className='flex items-end gap-4 px-5 pb-5'>
          <div className='relative -mt-10 shrink-0'>
            <Avatar
              src={avatarFailed ? null : profile.avatar}
              name={profile.username}
              className='size-24 border-4 border-white text-2xl'
              onErrorCapture={() => setAvatarFailed(true)}
            />
            {canEdit && (
              <IconButton
                variant='secondary'
                size='sm'
                className='absolute -bottom-1 -right-1'
                aria-label={t('profile.changeAvatar')}
                title={t('profile.changeAvatar')}
                icon={<Camera aria-hidden='true' />}
                onClick={() => setOpenDialog('avatar')}
              />
            )}
          </div>
          <h1 className='min-w-0 break-words pt-3 font-serif text-2xl font-bold text-stone-900'>
            {profile.username}
          </h1>
        </div>
      </Card>

      <div className='grid items-start gap-5 md:grid-cols-2'>
        <Card>
          <CardHeader
            icon={<UserRound aria-hidden='true' />}
            titleAs='h2'
            title={<span id='profile-info-title'>{t('profile.infoSection')}</span>}
          />
          <CardBody>
            {canEdit ? (
              <PersonalInfoForm
                profile={profile}
                onChange={applyProfile}
                onSaved={() => notify(t('profile.feedbackSuccess'))}
              />
            ) : (
              <ReadOnlyInfo profile={profile} />
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            icon={<Shield aria-hidden='true' />}
            titleAs='h2'
            title={t('profile.securitySection')}
          />
          <CardBody className='divide-y divide-stone-200 py-0'>
            <div className='flex items-center justify-between gap-3 py-4'>
              <p className='text-sm font-semibold text-stone-900'>{t('profile.passwordLabel')}</p>
              <Button
                size='sm'
                className='shrink-0'
                onClick={() => {
                  setActiveToken(localStorage.getItem('token') || '');
                  setOpenDialog('password');
                }}
              >
                {t('profile.changePassword')}
              </Button>
            </div>
            <div className='flex items-center justify-between gap-3 py-4'>
              <div className='flex min-w-0 flex-wrap items-center gap-2'>
                <p className='text-sm font-semibold text-stone-900'>
                  {t('profile.twoFactorTitle')}
                </p>
                <Badge tone={twoFactorOn ? 'success' : 'neutral'}>
                  {t(twoFactorOn ? 'profile.twoFactorActive' : 'profile.twoFactorInactive')}
                </Badge>
              </div>
              <Button size='sm' className='shrink-0' onClick={() => void handleOpen2FA()}>
                {t(twoFactorOn ? 'profile.manage2fa' : 'profile.setup2fa')}
              </Button>
            </div>
            <div className='flex items-center justify-between gap-3 py-4'>
              <p className='text-sm font-semibold text-stone-900'>{t('profile.sessionLabel')}</p>
              <Button
                size='sm'
                variant='danger'
                className='shrink-0'
                onClick={() => void handleLogout()}
              >
                {t('profile.logout')}
              </Button>
            </div>
          </CardBody>
        </Card>
      </div>

      {showStudios && (
        <Card>
          <CardHeader
            icon={<Building2 aria-hidden='true' />}
            titleAs='h2'
            title={t('profile.workspacesSection')}
          />
          <CardBody>
            <MyStudios />
          </CardBody>
        </Card>
      )}

      {openDialog === 'cover' && (
        <ProfileCoverPickerDialog
          savedId={savedCoverId}
          onPreview={setCoverPreviewId}
          onApply={handleApplyCover}
          onClose={() => {
            setOpenDialog(null);
            setCoverPreviewId(undefined);
          }}
        />
      )}

      <Modal
        isOpen={openDialog === 'avatar'}
        onClose={() => setOpenDialog(null)}
        closeLabel={t('profile.close')}
        title={t('profile.presetModalTitle')}
      >
        <div className='grid grid-cols-3 gap-3'>
          {SYSTEM_AVATARS.map((preset) => (
            <button
              key={preset.id}
              type='button'
              disabled={avatarSaving}
              aria-pressed={profile.avatar === preset.url}
              onClick={() => void handlePickAvatar(preset.url)}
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
