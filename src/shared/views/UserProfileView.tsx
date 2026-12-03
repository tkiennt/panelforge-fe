import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { User, signOut } from 'firebase/auth';
import { useNavigate } from 'react-router-dom';
import { auth } from '@/config/firebase';
import {
  ShieldCheck,
  Key,
  KeyRound,
  LogOut,
  Edit3,
  Camera,
  Check,
  X,
  Building2,
  Briefcase,
  RefreshCw,
  AlertCircle,
  Lock,
  ArrowRight,
  Calendar,
  Mail,
  Shield,
  Image as ImageIcon,
} from 'lucide-react';
import { ProfileCoverPickerDialog } from '@/shared/features/profile/ProfileCoverPickerDialog';
import { resolveProfileCover } from '@/shared/utils/profileCovers';
import { TwoFactorSetupModal } from '@/shared/features/account/TwoFactorSetupModal';
import { ChangePasswordModal } from '@/shared/features/account/ChangePasswordModal';
import { authService } from '@/services/auth.service';
import { userService, UserProfileDto, UpdateUserProfileRequest } from '@/services/user.service';
import { SYSTEM_AVATARS, isSystemAvatarUrl } from '@/shared/utils/systemImages';
import { workspaceService, WorkspaceDto } from '@/services/workspace.service';
import { useTranslation } from '@/lib/i18n';
import { Modal } from '@/shared/ui';

export interface UserProfileProps {
  user?: User | null;
  onLogout: () => void;
  onOpenTwoFactor?: () => void;
  onShowToast?: (title: string, desc: string, type?: 'success' | 'error') => void;
  /** 'reader': độc giả không thuộc Studio nào, ẩn mọi phần về Studio. */
  variant?: 'studio' | 'reader';
}

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#44403C]';

const AVATAR_PRESETS = SYSTEM_AVATARS;

const WORKSPACE_ROLE_CONFIG: Record<string, { bg: string; text: string; border: string }> = {
  PRODUCER: {
    bg: 'bg-studio-accent-soft',
    text: 'text-studio-accent-text',
    border: 'border-studio-accent-border',
  },
  ARTIST: {
    bg: 'bg-purple-50',
    text: 'text-purple-700',
    border: 'border-purple-200',
  },
  WRITER: {
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    border: 'border-emerald-200',
  },
  LETTERER: {
    bg: 'bg-blue-50',
    text: 'text-blue-700',
    border: 'border-blue-200',
  },
  EDITOR: {
    bg: 'bg-amber-50',
    text: 'text-amber-700',
    border: 'border-amber-200',
  },
  READER: {
    bg: 'bg-studio-paper-warm',
    text: 'text-studio-ink-muted',
    border: 'border-studio-line-soft',
  },
};

export const UserProfileView: React.FC<UserProfileProps> = ({
  user: firebaseUser,
  onLogout,
  onOpenTwoFactor,
  onShowToast,
  variant = 'studio',
}) => {
  const isReaderProfile = variant === 'reader';
  const { t, lang } = useTranslation();
  const navigate = useNavigate();

  // Profile data state
  const [profile, setProfile] = useState<UserProfileDto | null>(null);
  const [loadingProfile, setLoadingProfile] = useState<boolean>(true);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Workspaces state
  const [workspaces, setWorkspaces] = useState<WorkspaceDto[]>([]);
  const [loadingWorkspaces, setLoadingWorkspaces] = useState<boolean>(false);

  // Edit Mode state
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [editUsername, setEditUsername] = useState<string>('');
  const [editPhone, setEditPhone] = useState<string>('');
  const [editAvatar, setEditAvatar] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [formErrors, setFormErrors] = useState<{
    username?: string;
    phone?: string;
    avatar?: string;
  }>({});

  // Modals state
  const [isTwoFactorOpen, setIsTwoFactorOpen] = useState<boolean>(false);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState<boolean>(false);
  const [isAvatarPickerOpen, setIsAvatarPickerOpen] = useState<boolean>(false);
  const [activeJwtToken, setActiveJwtToken] = useState<string>('');

  // Toast / feedback message
  const [localFeedback, setLocalFeedback] = useState<{
    message: string;
    type: 'success' | 'error';
  } | null>(null);

  // Entrance animation played state - ensures entrance animations only execute once on initial mount
  const [hasAnimatedMount, setHasAnimatedMount] = useState<boolean>(false);

  // Banner hồ sơ: chỉ lớp ảnh bìa dịch nhẹ theo con trỏ (chữ/avatar/nút đứng yên)
  const mangaSpreadRef = useRef<HTMLDivElement | null>(null);
  const coverImgRef = useRef<HTMLImageElement | null>(null);
  const [isCoverPickerOpen, setIsCoverPickerOpen] = useState(false);
  // undefined = không xem trước; null = xem trước bìa mặc định
  const [coverPreviewId, setCoverPreviewId] = useState<string | null | undefined>(undefined);
  const [coverImgError, setCoverImgError] = useState(false);
  const [avatarImgError, setAvatarImgError] = useState(false);

  const showFeedback = useCallback(
    (message: string, type: 'success' | 'error' = 'success') => {
      setLocalFeedback({ message, type });
      if (onShowToast) {
        onShowToast(
          type === 'success' ? t('profile.toastSuccess') : t('profile.toastError'),
          message,
          type,
        );
      }
      setTimeout(() => {
        setLocalFeedback(null);
      }, 4000);
    },
    [onShowToast, t],
  );

  // Nạp thông tin hồ sơ người dùng từ API hoặc localStorage fallback
  const loadProfile = useCallback(async () => {
    setLoadingProfile(true);
    setProfileError(null);

    let loadedUser: UserProfileDto | null = null;
    try {
      const apiUser = await userService.getMyProfile();
      if (apiUser) {
        loadedUser = apiUser;
        try {
          const storedStr = localStorage.getItem('user');
          const stored = storedStr ? JSON.parse(storedStr) : {};
          stored.fullName = apiUser.username;
          stored.username = apiUser.username;
          stored.avatarUrl = apiUser.avatar;
          stored.avatar = apiUser.avatar;
          localStorage.setItem('user', JSON.stringify(stored));
          window.dispatchEvent(
            new CustomEvent('user-profile-updated', {
              detail: { avatarUrl: apiUser.avatar, name: apiUser.username },
            }),
          );
        } catch {
          // ignore
        }
      }
    } catch {
      try {
        const storedStr = localStorage.getItem('user');
        const stored = storedStr ? JSON.parse(storedStr) : {};
        const email = firebaseUser?.email || stored.email || 'creator@panelforge.studio';
        const username =
          stored.fullName ||
          stored.username ||
          firebaseUser?.displayName ||
          email.split('@')[0] ||
          'Mangaka Creator';
        const avatar = stored.avatarUrl || stored.avatar || firebaseUser?.photoURL || null;

        loadedUser = {
          id: stored.id || 'usr-local-default',
          firebaseUid: firebaseUser?.uid || stored.firebaseUid || null,
          username,
          email,
          avatar,
          phoneNumber: stored.phoneNumber || null,
          isActive: true,
          role: stored.role || localStorage.getItem('userRole') || 'USER',
          createdAt: stored.createdAt || '2026-01-01T00:00:00Z',
        };
      } catch (e: any) {
        setProfileError(e?.message || t('profile.errors.loadFailed'));
      }
    }

    if (loadedUser) {
      setProfile(loadedUser);
      setEditUsername(loadedUser.username);
      setEditPhone(loadedUser.phoneNumber || '');
      setEditAvatar(loadedUser.avatar || '');
    }
    setLoadingProfile(false);
  }, [firebaseUser, t]);

  // Nạp danh sách workspaces của người dùng
  const loadWorkspaces = useCallback(async () => {
    setLoadingWorkspaces(true);
    try {
      const list = await workspaceService.getMyWorkspaces();
      setWorkspaces(list || []);
    } catch (err) {
      console.warn('Không thể nạp danh sách workspace người dùng:', err);
    } finally {
      setLoadingWorkspaces(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
    if (!isReaderProfile) void loadWorkspaces();
  }, [loadProfile, loadWorkspaces, isReaderProfile]);

  // Đánh dấu hoàn tất chuỗi animation xuất hiện sau 1000ms
  useEffect(() => {
    if (profile && !hasAnimatedMount) {
      const timer = setTimeout(() => {
        setHasAnimatedMount(true);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [profile, hasAnimatedMount]);

  // Parallax rất nhẹ cho riêng ảnh bìa (±6px), chỉ trên chuột/trackpad và khi không bật giảm chuyển động
  useEffect(() => {
    const container = mangaSpreadRef.current;
    if (!container || typeof window === 'undefined') return;
    const isPointerFine = window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
    const isReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!isPointerFine || isReduced) return;

    let rafId: number | null = null;
    const setShift = (x: number, y: number) => {
      if (coverImgRef.current) {
        coverImgRef.current.style.transform = `translate3d(${x}px, ${y}px, 0) scale(1.04)`;
      }
    };
    const handleMouseMove = (e: MouseEvent) => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const rect = container.getBoundingClientRect();
        const x = Math.max(
          -1,
          Math.min(1, (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2)),
        );
        const y = Math.max(
          -1,
          Math.min(1, (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2)),
        );
        setShift(-x * 6, -y * 4);
      });
    };
    const handleMouseLeave = () => {
      if (rafId) cancelAnimationFrame(rafId);
      setShift(0, 0);
    };
    container.addEventListener('mousemove', handleMouseMove, { passive: true });
    container.addEventListener('mouseleave', handleMouseLeave, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      container.removeEventListener('mousemove', handleMouseMove);
      container.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, [profile]);

  // Ảnh avatar đổi thì thử tải lại
  useEffect(() => {
    setAvatarImgError(false);
  }, [profile?.avatar]);

  // Bìa hồ sơ: lựa chọn đã lưu trên tài khoản (null = mặc định) và bìa đang hiển thị (có thể là xem trước)
  const savedCoverId = profile?.profileCoverPresetId ?? null;
  const shownCover = resolveProfileCover(
    coverPreviewId !== undefined ? coverPreviewId : savedCoverId,
  );

  const handleApplyCover = async (presetId: string | null) => {
    const updated = await userService.setMyProfileCover(presetId);
    setProfile((p) =>
      p ? { ...p, profileCoverPresetId: updated.profileCoverPresetId ?? null } : p,
    );
    showFeedback(t('profile.feedbackSavedCover'));
  };

  // Validation form chỉnh sửa
  const validateForm = (): boolean => {
    const errors: { username?: string; phone?: string; avatar?: string } = {};

    if (!editUsername.trim()) {
      errors.username = t('profile.errors.nameRequired');
    } else if (editUsername.length > 30) {
      errors.username = t('profile.errors.nameTooLong');
    }

    if (editPhone.trim()) {
      const phoneRegex = /^[+]?[(]?[0-9]{3}[)]?[-\s.]?[0-9]{3}[-\s.]?[0-9]{4,6}$/;
      if (!phoneRegex.test(editPhone.trim())) {
        errors.phone = t('profile.errors.phoneInvalid');
      }
    }

    if (editAvatar.trim()) {
      if (editAvatar.length > 2048) {
        errors.avatar = t('profile.errors.avatarTooLong');
      } else if (
        !isSystemAvatarUrl(editAvatar.trim()) &&
        !editAvatar.startsWith('http://') &&
        !editAvatar.startsWith('https://') &&
        !editAvatar.startsWith('data:image/')
      ) {
        errors.avatar = t('profile.errors.avatarInvalid');
      }
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm() || !profile) return;
    const ok = await persistProfile({
      username: editUsername.trim(),
      phoneNumber: editPhone.trim() || null,
      avatar: editAvatar.trim() || null,
    });
    if (ok) setIsEditing(false);
  };

  // Ảnh đại diện mẫu lưu ngay như ảnh bìa (trước đây chỉ đổi bản nháp → tải lại trang là mất)
  const handleApplyAvatar = async (url: string) => {
    if (!profile) return;
    setEditAvatar(url);
    setFormErrors((prev) => ({ ...prev, avatar: undefined }));
    setIsAvatarPickerOpen(false);
    await persistProfile({
      username: profile.username,
      phoneNumber: profile.phoneNumber || null,
      avatar: url,
    });
  };

  const persistProfile = async (payload: UpdateUserProfileRequest): Promise<boolean> => {
    if (!profile) return false;
    setSaving(true);
    try {
      let updated: UserProfileDto | null = null;
      if (profile.id && profile.id !== 'usr-local-default') {
        updated = await userService.updateProfile(profile.id, payload);
      } else if (profile.firebaseUid) {
        updated = await userService.updateProfileByFirebaseUid(profile.firebaseUid, payload);
      } else {
        updated = {
          ...profile,
          username: payload.username,
          phoneNumber: payload.phoneNumber,
          avatar: payload.avatar,
        };
      }

      if (updated) {
        setProfile(updated);
        try {
          const storedStr = localStorage.getItem('user');
          const stored = storedStr ? JSON.parse(storedStr) : {};
          stored.fullName = updated.username;
          stored.username = updated.username;
          stored.avatarUrl = updated.avatar;
          stored.avatar = updated.avatar;
          stored.phoneNumber = updated.phoneNumber;
          localStorage.setItem('user', JSON.stringify(stored));
          window.dispatchEvent(
            new CustomEvent('user-profile-updated', {
              detail: { avatarUrl: updated.avatar, name: updated.username },
            }),
          );
        } catch {
          // ignore
        }
      }

      showFeedback(t('profile.feedbackSuccess'), 'success');
      return true;
    } catch (err: any) {
      showFeedback(err?.message || t('profile.errors.saveFailed'), 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleCancelEdit = () => {
    if (profile) {
      setEditUsername(profile.username);
      setEditPhone(profile.phoneNumber || '');
      setEditAvatar(profile.avatar || '');
    }
    setFormErrors({});
    setIsEditing(false);
  };

  const handleOpen2FA = async () => {
    let currentToken = localStorage.getItem('token') || '';
    if (firebaseUser) {
      try {
        const idToken = await firebaseUser.getIdToken();
        const res = await authService.externalLogin(idToken);
        if (res?.token) {
          currentToken = res.token;
        }
      } catch (err) {
        console.error('Lỗi đồng bộ token backend từ Firebase:', err);
      }
    }

    setActiveJwtToken(currentToken);
    if (onOpenTwoFactor) {
      onOpenTwoFactor();
    } else {
      setIsTwoFactorOpen(true);
    }
  };

  // State (không phải memo) để cập nhật ngay khi bật/tắt 2FA trong modal
  const [is2faActive, setIs2faActive] = useState(() => {
    try {
      const savedUser = JSON.parse(localStorage.getItem('user') || '{}');
      return Boolean(savedUser.isTwoFactorEnabled ?? savedUser.twoFactorEnabled);
    } catch {
      return false;
    }
  });
  const rememberTwoFactorState = (enabled: boolean) => {
    setIs2faActive(enabled);
    try {
      const savedUser = JSON.parse(localStorage.getItem('user') || '{}');
      localStorage.setItem(
        'user',
        JSON.stringify({
          ...savedUser,
          isTwoFactorEnabled: enabled,
          twoFactorEnabled: enabled,
          // Bật 2FA cấp 10 mã khôi phục mới; tắt thì xoá hết
          twoFactorRecoveryCodesLeft: enabled ? 10 : 0,
        }),
      );
    } catch {
      // bỏ qua
    }
  };

  const handleLogoutClick = async () => {
    try {
      await signOut(auth);
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      localStorage.removeItem('userRole');
      localStorage.removeItem('activeWorkspace');
      localStorage.removeItem('workspaceRole');
      localStorage.removeItem('activeProject');
      onLogout();
    } catch (error) {
      console.error('Lỗi khi đăng xuất:', error);
    }
  };

  const userInitials = useMemo(() => {
    if (!profile?.username) return 'PF';
    const parts = profile.username.trim().split(' ');
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return profile.username.slice(0, 2).toUpperCase();
  }, [profile]);

  const formattedJoinDate = useMemo(() => {
    if (!profile?.createdAt) return t('profile.joinedRecent', 'Gia nhập: Mới đây');
    try {
      return t('profile.joinedDate', 'Gia nhập: {date}').replace(
        '{date}',
        new Date(profile.createdAt).toLocaleDateString(lang === 'en' ? 'en-US' : 'vi-VN', {
          month: 'long',
          year: 'numeric',
        }),
      );
    } catch {
      return t('profile.joinedRecent', 'Gia nhập: Mới đây');
    }
  }, [profile, t, lang]);

  if (loadingProfile && !profile) {
    return (
      <div className='w-full min-h-[70vh] flex flex-col items-center justify-center gap-3 bg-studio-paper text-studio-ink-muted'>
        <RefreshCw className='w-8 h-8 animate-spin text-studio-accent' />
        <p className='text-sm font-medium'>
          {t('profile.loadingProfile', 'Đang nạp hồ sơ tác giả PanelForge...')}
        </p>
      </div>
    );
  }

  return (
    <div className='w-full min-h-screen min-w-0 bg-studio-paper font-sans text-studio-ink-muted selection:bg-studio-accent/20'>
      {/* Scoped CSS keyframes for Manga Cover entrance sequence & manuscript ink motions */}
      <style>{`
        @keyframes mangaCoverSpreadEnter {
          0% {
            opacity: 0.86;
            transform: translateY(12px) scale(0.995);
          }
          100% {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }

        @keyframes mangaPortraitReveal {
          0% {
            opacity: 0;
            transform: scale(0.96);
          }
          100% {
            opacity: 1;
            transform: scale(1);
          }
        }

        @keyframes mangaInfoReveal {
          0% {
            opacity: 0;
            transform: translateY(10px);
          }
          100% {
            opacity: 1;
            transform: translateY(0);
          }
        }

        /* Hiệu ứng mực in manga hơi loang nhẹ và sần viền chữ (Manga Manuscript Ink Bleed) */
        .pf-ink-bleed-title {
          filter: url(#pf-manuscript-ink-bleed);
          color: #1c1917;
          text-rendering: geometricPrecision;
          -webkit-font-smoothing: subpixel-antialiased;
        }
        @supports not (filter: url(#pf-manuscript-ink-bleed)) {
          .pf-ink-bleed-title {
            filter: none;
          }
        }

        /* Quệt nét cọ cam từ trái sang phải bằng clip-path giữ nguyên tỷ lệ tự nhiên */
        @keyframes brushWipeReveal {
          0% {
            clip-path: inset(0 100% 0 0);
            opacity: 0;
          }
          20% {
            opacity: 0.95;
          }
          100% {
            clip-path: inset(0 0% 0 0);
            opacity: 0.82;
          }
        }

        @keyframes strokeDrawCheck {
          0% {
            stroke-dashoffset: 24;
          }
          100% {
            stroke-dashoffset: 0;
          }
        }

        .pf-cover-scrim {
          background: linear-gradient(180deg, rgba(252,251,248,0) 0px, rgba(252,251,248,0) 128px, rgba(252,251,248,0.9) 184px, #FCFBF8 196px);
        }
        @media (min-width: 640px) {
          .pf-cover-scrim {
            background: linear-gradient(180deg, rgba(252,251,248,0) 0px, rgba(252,251,248,0) 160px, rgba(252,251,248,0.9) 216px, #FCFBF8 228px);
          }
        }
        @media (min-width: 768px) {
          .pf-cover-scrim {
            background: linear-gradient(90deg, rgba(252,251,248,0) 0%, rgba(252,251,248,0.06) 34%, rgba(252,251,248,0.8) 50%, rgba(252,251,248,0.93) 62%, rgba(252,251,248,0.96) 100%);
          }
        }
        .pf-cover-swap {
          transform: scale(1.04);
          transition: transform 400ms cubic-bezier(0.16, 1, 0.3, 1);
          animation: pfCoverSwap 420ms ease-out both;
        }
        @keyframes pfCoverSwap {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @media (prefers-reduced-motion: reduce) {
          .pf-cover-swap { animation: none; transition: none; }
        }
        .pf-cover-enter {
          animation: mangaCoverSpreadEnter 550ms cubic-bezier(0.16, 1, 0.3, 1) both;
        }

        .pf-portrait-enter {
          animation: mangaPortraitReveal 480ms cubic-bezier(0.16, 1, 0.3, 1) 120ms both;
        }

        .pf-info-enter {
          animation: mangaInfoReveal 480ms cubic-bezier(0.16, 1, 0.3, 1) 200ms both;
        }

        .pf-brush-wipe {
          clip-path: inset(0 100% 0 0);
          animation: brushWipeReveal 620ms cubic-bezier(0.16, 1, 0.3, 1) 200ms forwards;
          will-change: clip-path, opacity;
        }

        /* Micro-interactions: Card Hover Lift (max 2-3px) */
        .pf-editorial-card {
          transition: transform 220ms cubic-bezier(0.16, 1, 0.3, 1), box-shadow 220ms cubic-bezier(0.16, 1, 0.3, 1), border-color 220ms ease-out;
        }
        @media (hover: hover) and (pointer: fine) {
          .pf-editorial-card:hover {
            transform: translateY(-2px);
            box-shadow: 0 8px 20px -4px rgba(68, 64, 60, 0.08);
          }
        }

        /* Respect prefers-reduced-motion: zero shifts, instant full display */
        @media (prefers-reduced-motion: reduce) {
          .pf-cover-enter,
          .pf-portrait-enter,
          .pf-info-enter,
          .pf-brush-wipe {
            animation: none !important;
            transform: none !important;
            opacity: 0.82 !important;
            clip-path: none !important;
          }
          .pf-editorial-card {
            transition: none !important;
            transform: none !important;
          }
        }
      `}</style>

      {/* SVG Filter cho hiệu ứng mực in loang sần mép (Manga Manuscript Ink Bleed) */}
      <svg
        width='0'
        height='0'
        className='absolute pointer-events-none -z-50 overflow-hidden'
        aria-hidden='true'
        focusable='false'
      >
        <defs>
          <filter
            id='pf-manuscript-ink-bleed'
            x='-10%'
            y='-10%'
            width='120%'
            height='120%'
            filterUnits='objectBoundingBox'
          >
            {/* Nhiễu hạt vi mô mô phỏng xơ sợi giấy bản thảo Nhật Bản */}
            <feTurbulence
              type='fractalNoise'
              baseFrequency='0.065 0.065'
              numOctaves='2'
              seed='23'
              result='paperGrain'
            />
            {/* Độ dịch chuyển tinh tế (1.25px) giúp mép chữ sần tự nhiên nhưng thân chữ và dấu tiếng Việt sắc nét */}
            <feDisplacementMap
              in='SourceGraphic'
              in2='paperGrain'
              scale='1.25'
              xChannelSelector='R'
              yChannelSelector='G'
              result='raggedEdge'
            />
            {/* Ghép lớp mép sần với bản gốc để bảo toàn 100% độ đậm và nét dấu tiếng Việt */}
            <feMerge>
              <feMergeNode in='raggedEdge' />
              <feMergeNode in='SourceGraphic' opacity='0.92' />
            </feMerge>
          </filter>
        </defs>
      </svg>

      <div className='flex min-w-0 flex-col gap-6 px-4 py-5 sm:px-6 lg:px-8 lg:py-6 w-full'>
        {/* Header ngữ cảnh đồng bộ với WorkspaceView (Quy trình sản xuất) */}
        <header className='flex min-w-0 flex-col gap-4 border-b border-studio-line pb-5 lg:flex-row lg:items-end lg:justify-between'>
          <div className='min-w-0'>
            {/* Nhãn phân loại phụ */}
            <div className='flex items-center gap-2 mb-1.5'>
              <h1 className='inline-flex items-center rounded border border-studio-line bg-studio-track/70 px-2 py-0.5 text-xs font-bold uppercase tracking-wider text-studio-ink-muted font-mono'>
                {t('profile.headerBadge', 'Hồ sơ cá nhân')}
              </h1>
              {!isReaderProfile && (
                <span className='inline-flex items-center rounded-md border border-studio-line bg-studio-paper-card px-2 py-0.5 text-xs font-semibold text-studio-ink-muted'>
                  Studio Creator
                </span>
              )}
            </div>

            {/* Tiêu đề chính */}
            <h2 className='font-serif text-2xl font-bold tracking-tight text-studio-ink-muted sm:text-3xl'>
              {isReaderProfile
                ? t('profile.readerProfileTitle')
                : t('profile.authorProfileTitle', 'Hồ Sơ Tác Giả & Không Gian Sáng Tác')}
            </h2>
            <p className='text-xs sm:text-sm text-studio-ink-muted mt-1'>
              {isReaderProfile
                ? t('profile.readerProfileSubtitle')
                : t('profile.authorProfileSubtitle')}
            </p>
          </div>

          {/* Nhóm nút hành động trên header */}
          <div className='flex flex-wrap items-center gap-2.5 shrink-0'>
            <button
              type='button'
              onClick={() => void loadProfile()}
              aria-label={t('profile.refreshAria', 'Làm mới hồ sơ')}
              title={t('profile.refreshAria', 'Làm mới hồ sơ')}
              className={`inline-flex min-h-10 items-center gap-2 rounded-lg border border-studio-line bg-studio-paper-card px-3.5 text-sm font-semibold text-studio-ink-muted hover:bg-studio-paper-pure shadow-2xs transition-colors cursor-pointer active:scale-[0.99] ${focusRing}`}
            >
              <RefreshCw
                className={`h-4 w-4 text-studio-ink-muted ${loadingProfile ? 'animate-spin' : ''}`}
                aria-hidden='true'
              />
              <span className='max-sm:sr-only'>{t('profile.syncBtn', 'Đồng bộ')}</span>
            </button>
          </div>
        </header>

        {/* Global Feedback Banner with SVG animated checkmark */}
        {localFeedback && (
          <div
            role='status'
            aria-live='polite'
            className={`p-3.5 rounded-xl border text-xs flex items-center justify-between transition-all duration-200 animate-in fade-in slide-in-from-top-2 ${
              localFeedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            }`}
          >
            <div className='flex items-center gap-2.5 font-medium'>
              {localFeedback.type === 'success' ? (
                <svg
                  className='w-4 h-4 text-emerald-600 shrink-0'
                  viewBox='0 0 24 24'
                  fill='none'
                  stroke='currentColor'
                  strokeWidth='2.5'
                  strokeLinecap='round'
                  strokeLinejoin='round'
                  aria-hidden='true'
                >
                  <path
                    d='M20 6L9 17l-5-5'
                    style={{
                      strokeDasharray: 24,
                      animation: 'strokeDrawCheck 320ms cubic-bezier(0.16, 1, 0.3, 1) forwards',
                    }}
                  />
                </svg>
              ) : (
                <AlertCircle className='w-4 h-4 text-rose-600 shrink-0' />
              )}
              <span>{localFeedback.message}</span>
            </div>
            <button
              type='button'
              onClick={() => setLocalFeedback(null)}
              className='p-1 hover:opacity-70 cursor-pointer'
              aria-label={t('profile.closeAlertAria', 'Đóng thông báo')}
            >
              <X className='w-3.5 h-3.5' />
            </button>
          </div>
        )}

        {/* Profile Error Banner */}
        {profileError && (
          <div className='p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center justify-between'>
            <div className='flex items-center gap-2'>
              <AlertCircle className='w-4 h-4 text-rose-600' />
              <span>{profileError}</span>
            </div>
            <button
              type='button'
              onClick={() => void loadProfile()}
              className='underline hover:text-rose-900 font-medium cursor-pointer'
            >
              {t('profile.retry', 'Thử lại')}
            </button>
          </div>
        )}

        {/* ========================================================================= */}
        {/* BANNER HỒ SƠ: ảnh bìa liền mạch · lớp phủ kem (trong → đậm sang phải) · nội dung */}
        {/* ========================================================================= */}
        <section
          ref={mangaSpreadRef}
          aria-label={t('profile.coverAria', 'Ảnh bìa và thông tin tác giả')}
          data-testid='profile-banner'
          className={`pf-profile-banner relative isolate w-full min-w-0 overflow-hidden rounded-2xl border border-studio-line bg-studio-paper-card shadow-[0_12px_36px_rgba(68,64,60,0.08)] ${
            !hasAnimatedMount ? 'pf-cover-enter' : ''
          }`}
        >
          {/* Lớp 1: ảnh bìa (mobile: dải ảnh phía trên; từ md: phủ toàn banner) */}
          <div
            className='absolute inset-x-0 top-0 h-48 sm:h-56 md:h-full overflow-hidden bg-[#ECE7DC] -z-20'
            aria-hidden='true'
            data-testid='profile-cover-layer'
          >
            {coverImgError ? (
              <div className='w-full h-full bg-[linear-gradient(135deg,#FFF2E6_0%,#F3F0E9_55%,#ECE7DC_100%)]' />
            ) : (
              <img
                key={shownCover.id}
                ref={coverImgRef}
                src={shownCover.src}
                alt=''
                decoding='async'
                data-testid='profile-cover-img'
                data-cover-id={shownCover.id}
                onError={() => setCoverImgError(true)}
                className='pf-cover-swap w-full h-full object-cover will-change-transform'
                style={{ objectPosition: shownCover.position }}
              />
            )}
          </div>

          {/* Lớp 2: phủ kem — ngang trên desktop, dọc trên mobile; không phủ lên nội dung */}
          <div
            className='pf-cover-scrim absolute inset-0 -z-10 pointer-events-none'
            aria-hidden='true'
            data-testid='profile-cover-scrim'
          />

          {/* Nút đổi ảnh bìa: góc trên trái, chỉ đổi bìa */}
          <button
            type='button'
            onClick={() => setIsCoverPickerOpen(true)}
            data-testid='change-cover-btn'
            className={`absolute top-3 left-3 z-20 inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-studio-paper-card/90 hover:bg-studio-paper-pure border border-studio-line px-3 text-xs font-semibold text-studio-ink-muted shadow-xs backdrop-blur-sm cursor-pointer ${focusRing}`}
          >
            <ImageIcon className='w-3.5 h-3.5 text-studio-accent-text' aria-hidden='true' />
            {t('profile.changeCover', 'Đổi ảnh bìa')}
          </button>

          {/* Lớp 3: nội dung */}
          <div className='relative z-10 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] gap-x-6 min-h-0 md:min-h-[300px] lg:min-h-[320px]'>
            {/* Vùng trái: avatar trên nền ảnh rõ */}
            <div className='flex items-end px-5 pt-32 sm:pt-40 md:pt-6 md:pb-6 md:px-7'>
              <div className='relative'>
                <div className='w-28 h-28 sm:w-32 sm:h-32 lg:w-36 lg:h-36 rounded-2xl border-[3px] border-[#FCFBF8] bg-studio-paper-card p-0.5 shadow-[0_8px_24px_rgba(28,25,23,0.25)]'>
                  {profile?.avatar && profile.avatar.trim() && !avatarImgError ? (
                    <img
                      src={profile.avatar}
                      alt={t('workspace.profileExtra.avatarAlt', { name: profile.username })}
                      className='w-full h-full rounded-[13px] object-cover bg-studio-hover select-none'
                      onError={() => setAvatarImgError(true)}
                      data-testid='profile-avatar-img'
                    />
                  ) : (
                    <div
                      className='w-full h-full rounded-[13px] bg-studio-accent-soft flex items-center justify-center text-studio-accent-text font-serif font-black text-4xl select-none'
                      data-testid='profile-avatar-fallback'
                    >
                      {userInitials}
                    </div>
                  )}
                </div>
                <button
                  type='button'
                  onClick={() => setIsAvatarPickerOpen(true)}
                  title={t('profile.changeAvatar')}
                  aria-label={t('profile.changeAvatar')}
                  data-testid='change-avatar-btn'
                  className={`absolute -bottom-2 -right-2 w-9 h-9 rounded-full bg-studio-paper-card border-2 border-studio-line text-studio-ink-muted hover:border-studio-accent hover:text-studio-accent-text flex items-center justify-center shadow-md cursor-pointer active:scale-95 ${focusRing}`}
                >
                  <Camera className='w-4 h-4' aria-hidden='true' />
                </button>
              </div>
            </div>

            {/* Vùng phải: chữ thật, rõ nét trên lớp phủ kem */}
            <div
              className={`min-w-0 flex flex-col justify-center gap-3 px-5 pb-6 pt-4 md:py-8 md:pr-8 md:pl-2 ${
                !hasAnimatedMount ? 'pf-info-enter' : ''
              }`}
              data-testid='profile-banner-info'
            >
              <div className='min-w-0'>
                <div className='relative inline-block max-w-full'>
                  <h2
                    style={{
                      fontFamily: "'Playfair Display', 'Lora', 'Be Vietnam Pro', Georgia, serif",
                    }}
                    className='pf-ink-bleed-title relative z-10 text-2xl sm:text-3xl lg:text-4xl font-bold text-studio-ink tracking-tight leading-tight break-words [overflow-wrap:anywhere] select-text'
                    data-testid='profile-display-name'
                  >
                    {profile?.username || t('workspace.profileExtra.defaultAuthorName')}
                  </h2>
                  {/* Nét cọ cam dưới tên (giữ ngôn ngữ thiết kế cũ) */}
                  <svg
                    className={`absolute -bottom-1.5 left-0 w-full max-w-[280px] h-[12px] pointer-events-none z-0 overflow-visible ${
                      !hasAnimatedMount ? 'pf-brush-wipe' : ''
                    }`}
                    viewBox='0 0 320 16'
                    fill='none'
                    aria-hidden='true'
                  >
                    <path
                      d='M 3 10 C 14 6.2, 40 8.5, 78 7.2 C 126 5.5, 192 9.5, 248 7.0 C 278 5.6, 304 7.2, 317 6.0 C 314 9.0, 286 11.2, 252 10.8 C 196 10.2, 134 13.0, 82 11.6 C 46 10.5, 16 12.2, 3 10 Z'
                      fill='#F97316'
                      opacity='0.8'
                    />
                  </svg>
                </div>
                <p className='mt-1 text-sm font-mono text-studio-ink-muted break-all'>
                  @{profile?.username?.toLowerCase().replace(/\s+/g, '_') || 'creator'}
                </p>
              </div>

              <dl className='flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-studio-ink-muted'>
                <div className='inline-flex items-center gap-1.5 min-w-0'>
                  <dt className='sr-only'>Email</dt>
                  <Mail
                    className='w-3.5 h-3.5 text-studio-accent-text shrink-0'
                    aria-hidden='true'
                  />
                  <dd className='break-all'>{profile?.email}</dd>
                </div>
                <div className='inline-flex items-center gap-1.5'>
                  <dt className='sr-only'>{t('profile.role', 'Vai trò hệ thống')}</dt>
                  <Shield
                    className='w-3.5 h-3.5 text-studio-accent-text shrink-0'
                    aria-hidden='true'
                  />
                  <dd>
                    {profile?.role === 'ADMINISTRATOR'
                      ? t('profile.systemRoles.admin', 'Quản trị viên hệ thống')
                      : isReaderProfile
                        ? t('profile.systemRoles.reader')
                        : t('profile.systemRoles.user', 'Thành viên')}
                  </dd>
                </div>
                <div className='inline-flex items-center gap-1.5'>
                  <dt className='sr-only'>{t('profile.joinedDate', 'Ngày tham gia')}</dt>
                  <Calendar
                    className='w-3.5 h-3.5 text-studio-accent-text shrink-0'
                    aria-hidden='true'
                  />
                  <dd>{formattedJoinDate}</dd>
                </div>
                {!isReaderProfile && (
                  <div className='inline-flex items-center gap-1.5'>
                    <dt className='sr-only'>
                      {t('profile.activeWorkspaces', 'Studio đang tham gia')}
                    </dt>
                    <Building2
                      className='w-3.5 h-3.5 text-studio-accent-text shrink-0'
                      aria-hidden='true'
                    />
                    <dd>
                      {loadingWorkspaces
                        ? t('profile.loadingWorkspaces', 'Đang tải…')
                        : `${workspaces.length} studio`}
                    </dd>
                  </div>
                )}
                <div className='inline-flex items-center gap-1.5'>
                  <dt className='sr-only'>{t('profile.twoFactorTitle', 'Xác thực hai lớp')}</dt>
                  <Key
                    className='w-3.5 h-3.5 text-studio-accent-text shrink-0'
                    aria-hidden='true'
                  />
                  <dd className={is2faActive ? 'text-emerald-800' : 'text-amber-800'}>
                    2FA{' '}
                    {is2faActive
                      ? t('profile.twoFactorEnabled', 'đã bật')
                      : t('profile.twoFactorDisabled', 'chưa bật')}
                  </dd>
                </div>
              </dl>

              {!isEditing && (
                <div>
                  <button
                    type='button'
                    onClick={() => setIsEditing(true)}
                    className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-studio-accent hover:bg-studio-accent-hover px-4 text-sm font-semibold text-studio-accent-ink shadow-xs cursor-pointer active:scale-[0.99] ${focusRing}`}
                  >
                    <Edit3 className='h-3.5 w-3.5' aria-hidden='true' />
                    {t('profile.editProfile', 'Chỉnh sửa hồ sơ')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>

        {isCoverPickerOpen && (
          <ProfileCoverPickerDialog
            savedId={savedCoverId}
            onPreview={(id) => {
              setCoverImgError(false);
              setCoverPreviewId(id);
            }}
            onApply={handleApplyCover}
            onClose={() => {
              setIsCoverPickerOpen(false);
              setCoverPreviewId(undefined);
            }}
          />
        )}

        {/* ========================================================================= */}
        {/* PHẦN THÔNG TIN PHÍA DƯỚI: FORM CÁ NHÂN, BẢO MẬT & WORKSPACE THỰC TẾ       */}
        {/* ========================================================================= */}
        <div className='grid grid-cols-1 lg:grid-cols-12 gap-6 items-start w-full min-w-0'>
          {/* ================= CỘT TRÁI (7 COLS): THÔNG TIN HỒ SƠ & FORM CHỈNH SỬA ================= */}
          <div className='lg:col-span-7 space-y-6 min-w-0'>
            <div className='pf-editorial-card bg-studio-paper-card border border-studio-line rounded-xl p-5 sm:p-6 shadow-2xs'>
              <div className='flex items-center justify-between pb-4 border-b border-[#E7E2D9] mb-5'>
                <div>
                  <h3 className='text-base font-serif font-bold text-studio-ink-muted'>
                    {t('profile.title', 'Thông Tin Hồ Sơ Cá Nhân')}
                  </h3>
                  <p className='text-xs text-studio-ink-muted mt-0.5'>{t('profile.subtitle')}</p>
                </div>
                <span
                  className={`text-xs font-mono px-2 py-0.5 rounded-md font-semibold border ${
                    isEditing
                      ? 'bg-studio-accent-soft text-studio-accent-text border-studio-accent-border'
                      : 'bg-studio-paper text-studio-ink-muted border-studio-line'
                  }`}
                >
                  {isEditing
                    ? t('profile.editingBadge', 'ĐANG CHỈNH SỬA')
                    : t('profile.viewBadge', 'CHẾ ĐỘ XEM')}
                </span>
              </div>

              {!isEditing ? (
                /* VIEW MODE: Bảng hiển thị thông tin rõ ràng */
                <div className='space-y-4 animate-in fade-in-50 duration-200'>
                  <div className='grid grid-cols-1 sm:grid-cols-2 gap-4'>
                    <div className='p-3.5 bg-studio-paper-pure border border-[#E7E2D9] rounded-lg shadow-2xs'>
                      <span className='text-xs font-mono uppercase tracking-wider text-studio-ink-muted block mb-1 font-semibold'>
                        {t('profile.fullNameLabel', 'Tên hiển thị / Bút danh')}
                      </span>
                      <span className='text-sm font-semibold text-studio-ink-muted block'>
                        {profile?.username || '—'}
                      </span>
                    </div>

                    <div className='p-3.5 bg-studio-paper-pure border border-[#E7E2D9] rounded-lg shadow-2xs'>
                      <span className='text-xs font-mono uppercase tracking-wider text-studio-ink-muted block mb-1 font-semibold'>
                        {t('workspace.profileExtra.usernameIdLabel')}
                      </span>
                      <span className='text-sm font-mono text-studio-ink-muted block'>
                        @{profile?.username?.toLowerCase().replace(/\s+/g, '_') || 'creator'}
                      </span>
                    </div>

                    <div className='p-3.5 bg-studio-paper-pure border border-[#E7E2D9] rounded-lg shadow-2xs'>
                      <div className='flex items-center justify-between mb-1'>
                        <span className='text-xs font-mono uppercase tracking-wider text-studio-ink-muted font-semibold'>
                          {t('profile.email')}
                        </span>
                        <span className='text-xs font-mono text-studio-ink-muted bg-[#EFECE6] px-1.5 rounded'>
                          {t('workspace.profileExtra.internalBadge')}
                        </span>
                      </div>
                      <span className='text-sm font-medium text-studio-ink-muted block truncate'>
                        {profile?.email || '—'}
                      </span>
                    </div>

                    <div className='p-3.5 bg-studio-paper-pure border border-[#E7E2D9] rounded-lg shadow-2xs'>
                      <span className='text-xs font-mono uppercase tracking-wider text-studio-ink-muted block mb-1 font-semibold'>
                        {t('profile.phoneLabel', 'Số điện thoại liên hệ')}
                      </span>
                      <span className='text-sm text-studio-ink-muted block'>
                        {profile?.phoneNumber ? (
                          <span className='font-mono tabular-nums'>{profile.phoneNumber}</span>
                        ) : (
                          <span className='text-studio-ink-faint italic text-xs'>
                            {t('profile.notUpdated', 'Chưa cập nhật')}
                          </span>
                        )}
                      </span>
                    </div>

                    <div className='p-3.5 bg-studio-paper-pure border border-[#E7E2D9] rounded-lg shadow-2xs'>
                      <span className='text-xs font-mono uppercase tracking-wider text-studio-ink-muted block mb-1 font-semibold'>
                        {t('profile.role', 'Vai trò hệ thống')}
                      </span>
                      <span className='text-sm font-medium text-studio-ink-muted block'>
                        {profile?.role === 'ADMINISTRATOR'
                          ? t('profile.systemRoles.admin', 'Quản trị viên (Admin)')
                          : isReaderProfile
                            ? t('profile.systemRoles.reader')
                            : t('profile.systemRoles.user', 'Thành viên (Creator / User)')}
                      </span>
                    </div>

                    <div className='p-3.5 bg-studio-paper-pure border border-[#E7E2D9] rounded-lg shadow-2xs'>
                      <span className='text-xs font-mono uppercase tracking-wider text-studio-ink-muted block mb-1 font-semibold'>
                        {t('profile.statusLabel', 'Trạng thái kích hoạt')}
                      </span>
                      <span className='text-sm font-medium text-emerald-700 flex items-center gap-1.5'>
                        <span className='w-2 h-2 rounded-full bg-emerald-500' />
                        {t('profile.activeNormal', 'Hoạt động bình thường')}
                      </span>
                    </div>
                  </div>

                  {/* Mã tác giả sáng tác */}
                  <div className='p-3.5 bg-studio-paper-pure border border-[#E7E2D9] rounded-lg flex items-center justify-between text-xs shadow-2xs'>
                    <div className='flex items-center gap-2.5 min-w-0'>
                      <Lock className='w-4 h-4 text-studio-ink-muted shrink-0' />
                      <div className='min-w-0'>
                        <span className='font-semibold text-studio-ink-muted block'>
                          {t('profile.authorCode', 'Mã tác giả sáng tác')}
                        </span>
                        <span
                          className='text-xs font-mono text-studio-ink-muted block truncate'
                          title={profile?.id}
                        >
                          {profile?.id ? `PF-${profile.id.slice(0, 8).toUpperCase()}` : '—'}
                        </span>
                      </div>
                    </div>
                    <span className='text-xs font-mono text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200 shrink-0 font-semibold'>
                      {t('profile.verified', 'ĐÃ XÁC THỰC')}
                    </span>
                  </div>

                  <div className='flex justify-end pt-2'>
                    <button
                      type='button'
                      onClick={() => setIsEditing(true)}
                      className={`min-h-10 px-4 py-2 bg-studio-accent hover:bg-studio-accent-hover text-studio-accent-ink text-xs font-semibold rounded-lg flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer active:scale-[0.99] ${focusRing}`}
                    >
                      <Edit3 className='w-3.5 h-3.5' />
                      <span>{t('profile.editThisInfo', 'Chỉnh sửa thông tin này')}</span>
                    </button>
                  </div>
                </div>
              ) : (
                /* EDIT MODE: Form chỉnh sửa ổn định, không remount */
                <form
                  onSubmit={handleSaveProfile}
                  className='space-y-4 animate-in fade-in-50 duration-200'
                >
                  {/* Field: Username */}
                  <div>
                    <label
                      htmlFor='edit-username'
                      className='block text-xs font-bold text-studio-ink-muted mb-1'
                    >
                      {t('profile.fullNameLabel', 'Tên hiển thị / Bút danh tác giả')}{' '}
                      <span className='text-studio-accent-text'>*</span>
                    </label>
                    <input
                      id='edit-username'
                      type='text'
                      value={editUsername}
                      onChange={(e) => {
                        setEditUsername(e.target.value);
                        if (formErrors.username) {
                          setFormErrors((prev) => ({ ...prev, username: undefined }));
                        }
                      }}
                      placeholder={t('profile.fullNamePlaceholder', 'Ví dụ: Tatsuki Fujimoto')}
                      maxLength={30}
                      className={`min-h-10 w-full px-3.5 py-2 bg-studio-paper-pure border rounded-lg text-xs sm:text-sm text-studio-ink-muted transition-colors ${focusRing} ${
                        formErrors.username
                          ? 'border-rose-400 focus:border-rose-500'
                          : 'border-studio-line focus:border-studio-accent-dark'
                      }`}
                    />
                    <div className='flex justify-between items-center mt-1'>
                      {formErrors.username ? (
                        <span className='text-xs text-rose-600 font-medium'>
                          {formErrors.username}
                        </span>
                      ) : (
                        <span className='text-xs text-studio-ink-muted'>
                          {t('profile.fullNameHint')}
                        </span>
                      )}
                      <span className='text-xs font-mono text-studio-ink-muted tabular-nums'>
                        {editUsername.length}/30
                      </span>
                    </div>
                  </div>

                  {/* Field: Phone */}
                  <div>
                    <label
                      htmlFor='edit-phone'
                      className='block text-xs font-bold text-studio-ink-muted mb-1'
                    >
                      {t('profile.phoneLabel', 'Số điện thoại liên hệ (Tùy chọn)')}
                    </label>
                    <input
                      id='edit-phone'
                      type='text'
                      value={editPhone}
                      onChange={(e) => {
                        setEditPhone(e.target.value);
                        if (formErrors.phone) {
                          setFormErrors((prev) => ({ ...prev, phone: undefined }));
                        }
                      }}
                      placeholder={t('profile.phonePlaceholder', 'Ví dụ: +84 901 234 567')}
                      className={`min-h-10 w-full px-3.5 py-2 bg-studio-paper-pure border rounded-lg text-xs sm:text-sm text-studio-ink-muted transition-colors ${focusRing} ${
                        formErrors.phone
                          ? 'border-rose-400 focus:border-rose-500'
                          : 'border-studio-line focus:border-studio-accent-dark'
                      }`}
                    />
                    {formErrors.phone ? (
                      <span className='text-xs text-rose-600 font-medium mt-1 block'>
                        {formErrors.phone}
                      </span>
                    ) : (
                      <span className='text-xs text-studio-ink-muted mt-1 block'>
                        {t('profile.phoneHint')}
                      </span>
                    )}
                  </div>

                  {/* Field: Avatar URL */}
                  <div>
                    <div className='flex items-center justify-between mb-1'>
                      <label
                        htmlFor='edit-avatar'
                        className='text-xs font-bold text-studio-ink-muted'
                      >
                        {t('profile.avatarUrlLabel', 'Đường dẫn ảnh đại diện (Avatar URL)')}
                      </label>
                      <button
                        type='button'
                        onClick={() => setIsAvatarPickerOpen(true)}
                        className='text-xs text-studio-accent-text hover:underline font-semibold cursor-pointer'
                      >
                        {t('profile.choosePresetBtn', 'Chọn mẫu tác giả có sẵn')}
                      </button>
                    </div>
                    <input
                      id='edit-avatar'
                      type='text'
                      value={editAvatar}
                      onChange={(e) => {
                        setEditAvatar(e.target.value);
                        if (formErrors.avatar) {
                          setFormErrors((prev) => ({ ...prev, avatar: undefined }));
                        }
                      }}
                      placeholder={t('profile.avatarPlaceholder')}
                      className={`min-h-10 w-full px-3.5 py-2 bg-studio-paper-pure border rounded-lg text-xs sm:text-sm text-studio-ink-muted transition-colors ${focusRing} ${
                        formErrors.avatar
                          ? 'border-rose-400 focus:border-rose-500'
                          : 'border-studio-line focus:border-studio-accent-dark'
                      }`}
                    />
                    {formErrors.avatar && (
                      <span className='text-xs text-rose-600 font-medium mt-1 block'>
                        {formErrors.avatar}
                      </span>
                    )}

                    {/* Quick Avatar Preview in Edit Mode */}
                    {editAvatar.trim() && (
                      <div className='mt-2 p-2.5 bg-studio-paper-pure border border-[#E7E2D9] rounded-lg flex items-center gap-3'>
                        <img
                          src={editAvatar}
                          alt='Preview'
                          className='w-10 h-10 rounded-full border border-studio-line object-cover bg-studio-paper-warm'
                          onError={(e) => {
                            (e.target as HTMLElement).style.opacity = '0.3';
                          }}
                        />
                        <div className='text-xs text-studio-ink-muted truncate'>
                          <span className='font-semibold text-studio-ink-muted block'>
                            {t('profile.previewImage', 'Xem trước ảnh')}
                          </span>
                          <span className='truncate block max-w-md'>{editAvatar}</span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Field: Read-Only Email */}
                  <div>
                    <label className='block text-xs font-bold text-studio-ink-muted mb-1'>
                      {t('profile.emailLabel', 'Địa chỉ Email tài khoản (Chỉ đọc)')}
                    </label>
                    <div className='relative'>
                      <input
                        type='email'
                        disabled
                        value={profile?.email || ''}
                        className='min-h-10 w-full px-3.5 py-2 bg-studio-paper-warm border border-[#E7E2D9] rounded-lg text-xs sm:text-sm text-studio-ink-muted cursor-not-allowed select-none'
                      />
                      <Lock className='w-4 h-4 text-studio-ink-muted absolute right-3.5 top-1/2 -translate-y-1/2' />
                    </div>
                    <span className='text-xs text-studio-ink-muted mt-1 block'>
                      {t('profile.emailHint')}
                    </span>
                  </div>

                  {/* Form Action Buttons */}
                  <div className='flex items-center justify-end gap-2.5 pt-3 border-t border-[#E7E2D9]'>
                    <button
                      type='button'
                      onClick={handleCancelEdit}
                      disabled={saving}
                      className={`min-h-10 px-4 py-2 rounded-lg border border-studio-line bg-studio-paper-card hover:bg-studio-paper-pure text-studio-ink-muted text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 active:scale-[0.99] ${focusRing}`}
                    >
                      {t('profile.cancel', 'Hủy bỏ')}
                    </button>
                    <button
                      type='submit'
                      disabled={saving}
                      className={`min-h-10 px-5 py-2 rounded-lg bg-studio-accent hover:bg-studio-accent-hover text-studio-accent-ink text-xs font-semibold transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-50 active:scale-[0.99] ${focusRing}`}
                    >
                      {saving ? (
                        <>
                          <RefreshCw className='w-3.5 h-3.5 animate-spin' />
                          <span>{t('profile.saving', 'Đang lưu...')}</span>
                        </>
                      ) : (
                        <>
                          <Check className='w-3.5 h-3.5' />
                          <span>{t('profile.saveChanges', 'Lưu thay đổi')}</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>

          {/* ================= CỘT PHẢI (5 COLS): BẢO MẬT & PHIÊN ĐĂNG NHẬP ================= */}
          <div className='lg:col-span-5 space-y-6 min-w-0'>
            <div className='pf-editorial-card bg-studio-paper-card border border-studio-line rounded-xl p-5 sm:p-6 shadow-2xs space-y-4'>
              <div className='flex items-center gap-2 pb-2 border-b border-[#E7E2D9]'>
                <ShieldCheck className='w-4 h-4 text-studio-accent-text' />
                <h4 className='text-xs font-mono font-bold tracking-wider uppercase text-studio-ink-muted'>
                  {t('profile.securitySection', 'Bảo Mật & Phiên Đăng Nhập')}
                </h4>
              </div>

              {/* 2FA Status Box */}
              <div className='p-3.5 bg-studio-paper-pure border border-studio-line rounded-lg space-y-2'>
                <div className='flex items-center justify-between'>
                  <span className='text-xs font-semibold text-studio-ink-muted flex items-center gap-1.5'>
                    <Key className='w-3.5 h-3.5 text-studio-accent-text' />
                    {t('profile.twoFactorTitle', 'Xác Thực 2 Bước (2FA)')}
                  </span>
                  {is2faActive ? (
                    <span className='text-xs font-mono px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold'>
                      {t('profile.twoFactorActive', 'BẢO VỆ')}
                    </span>
                  ) : (
                    <span className='text-xs font-mono px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 font-bold'>
                      {t('profile.twoFactorInactive', 'CHƯA BẬT')}
                    </span>
                  )}
                </div>
                <p className='text-xs text-studio-ink-muted leading-relaxed'>
                  {t('profile.twoFactorDesc')}
                </p>
                <button
                  type='button'
                  onClick={() => void handleOpen2FA()}
                  className={`w-full mt-1 min-h-10 px-3 py-2 bg-studio-paper-card hover:bg-studio-paper-pure text-studio-ink-muted border border-studio-line hover:border-studio-accent text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs active:scale-[0.99] ${focusRing}`}
                >
                  <Key className='w-3.5 h-3.5 text-studio-accent-text' />
                  <span>
                    {is2faActive
                      ? t('profile.manage2fa', 'Quản lý Google Authenticator')
                      : t('profile.setup2fa', 'Cài đặt 2FA Authenticator')}
                  </span>
                </button>
              </div>

              {/* Đổi mật khẩu tài khoản */}
              <button
                type='button'
                onClick={() => {
                  const token = localStorage.getItem('token') || '';
                  setActiveJwtToken(token);
                  setIsChangePasswordOpen(true);
                }}
                className={`w-full min-h-10 px-3 py-2 bg-studio-paper-card hover:bg-studio-paper-pure text-studio-ink-muted border border-studio-line hover:border-studio-accent text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-2 cursor-pointer shadow-2xs active:scale-[0.99] ${focusRing}`}
              >
                <KeyRound className='w-3.5 h-3.5 text-studio-ink-muted' />
                <span>{t('profile.changePasswordBtn', 'Đổi mật khẩu tài khoản')}</span>
              </button>

              {/* Đăng xuất khỏi thiết bị */}
              <div className='pt-2 border-t border-[#E7E2D9]'>
                <button
                  type='button'
                  onClick={() => void handleLogoutClick()}
                  className={`w-full min-h-10 px-4 py-2.5 rounded-lg border border-studio-line bg-studio-paper-warm hover:bg-[#EFECE6] text-studio-ink-muted hover:text-studio-ink-muted text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer active:scale-[0.99] ${focusRing}`}
                >
                  <LogOut className='w-3.5 h-3.5' />
                  <span>{t('profile.logoutBtn', 'Đăng xuất khỏi thiết bị này')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* HÀNG TOÀN CHIỀU RỘNG: XƯỞNG SÁNG TÁC ĐANG THAM GIA (STUDIO WORKSPACES)      */}
        {/* ========================================================================= */}
        {!isReaderProfile && (
          <div className='w-full min-w-0'>
            <div className='pf-editorial-card bg-studio-paper-card border border-studio-line rounded-xl p-5 sm:p-6 shadow-2xs space-y-4'>
              <div className='flex items-center justify-between pb-3 border-b border-[#E7E2D9]'>
                <div className='flex items-center gap-2'>
                  <Building2 className='w-4 h-4 text-studio-accent' />
                  <h3 className='text-sm sm:text-base font-serif font-bold text-studio-ink-muted'>
                    {t('profile.workspacesSection')}
                  </h3>
                </div>
                <span className='text-xs font-mono text-studio-ink-muted tabular-nums'>
                  {workspaces.length} Studio
                </span>
              </div>

              <p className='text-xs text-studio-ink-muted leading-relaxed'>
                {t('profile.workspacesDesc')}
              </p>

              {loadingWorkspaces ? (
                <div className='py-8 text-center text-studio-ink-muted flex items-center justify-center gap-2'>
                  <RefreshCw className='w-4 h-4 animate-spin text-studio-accent' />
                  <span className='text-xs'>
                    {t('profile.loadingWorkspaces', 'Đang tải danh sách xưởng truyện tranh...')}
                  </span>
                </div>
              ) : workspaces.length === 0 ? (
                <div className='py-8 text-center bg-studio-paper-pure border border-dashed border-studio-line rounded-lg p-5 space-y-2'>
                  <Briefcase className='w-6 h-6 text-studio-ink-faint mx-auto' />
                  <p className='text-xs font-semibold text-studio-ink-muted'>
                    {t('profile.noWorkspaces', 'Bạn chưa tham gia xưởng truyện tranh nào.')}
                  </p>
                  <p className='text-xs text-studio-ink-muted max-w-sm mx-auto'>
                    {t('profile.noWorkspacesDesc')}
                  </p>
                  <button
                    type='button'
                    onClick={() => navigate('/workspaces')}
                    className={`mt-2 min-h-9 px-3.5 py-1.5 bg-[#44403C] hover:bg-[#292524] text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5 active:scale-[0.99] ${focusRing}`}
                  >
                    <span>{t('profile.exploreWorkspaces', 'Khám phá Workspaces')}</span>
                    <ArrowRight className='w-3 h-3' />
                  </button>
                </div>
              ) : (
                <div className='divide-y divide-[#E7E2D9] border border-[#E7E2D9] rounded-lg overflow-hidden bg-studio-paper-pure'>
                  {workspaces.map((ws) => {
                    const roleKey = String(ws.currentUserRole || 'ARTIST').toUpperCase();
                    const roleBadge =
                      WORKSPACE_ROLE_CONFIG[roleKey] || WORKSPACE_ROLE_CONFIG['ARTIST'];

                    return (
                      <div
                        key={ws.id}
                        className='p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-studio-paper-warm transition-colors'
                      >
                        <div className='space-y-1 min-w-0'>
                          <div className='flex items-center gap-2 flex-wrap'>
                            <span className='text-xs sm:text-sm font-bold text-studio-ink-muted truncate'>
                              {ws.name}
                            </span>
                            {ws.isOwner && (
                              <span className='text-xs font-mono font-bold bg-studio-paper-deckle text-studio-ink-muted px-1.5 py-0.2 rounded'>
                                {t('profile.studioOwner', 'CHỦ STUDIO')}
                              </span>
                            )}
                          </div>
                          <div className='flex items-center gap-2 text-xs text-studio-ink-muted font-mono tabular-nums'>
                            <span>
                              {t('profile.membersCount', '{count} thành viên').replace(
                                '{count}',
                                String(ws.memberCount || 1),
                              )}
                            </span>
                            <span>•</span>
                            <span>
                              {t('profile.usedStorage', 'Đã dùng: {size} MB').replace(
                                '{size}',
                                String(Math.round((ws.usedStorageBytes || 0) / (1024 * 1024))),
                              )}
                            </span>
                          </div>
                        </div>

                        <div className='flex items-center gap-3 shrink-0 self-start sm:self-auto'>
                          <span
                            className={`text-xs font-mono px-2.5 py-0.5 rounded-full font-semibold border ${roleBadge.bg} ${roleBadge.text} ${roleBadge.border}`}
                          >
                            {t(`workspace.roles.${roleKey.toLowerCase()}`)}
                          </span>
                          <button
                            type='button'
                            onClick={() => navigate(`/workspaces/${ws.id}`)}
                            className={`min-h-9 px-3 py-1 bg-studio-paper-card hover:bg-studio-paper-pure border border-studio-line text-studio-ink-muted text-xs font-semibold rounded-lg transition-colors cursor-pointer flex items-center gap-1 shadow-2xs active:scale-[0.99] ${focusRing}`}
                          >
                            <span>{t('profile.enterStudio', 'Vào xưởng')}</span>
                            <ArrowRight className='w-3 h-3 text-studio-ink-muted' />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Avatar Presets Modal / Popover */}
      {isAvatarPickerOpen && (
        <Modal
          isOpen={isAvatarPickerOpen}
          onClose={() => setIsAvatarPickerOpen(false)}
          closeLabel={t('profile.presetModalClose', 'Đóng hộp thoại')}
          size='md'
          title={t('profile.presetModalTitle', 'Chọn ảnh đại diện có sẵn')}
        >
          <div className='bg-studio-paper-card border border-studio-line rounded-xl shadow-2xl max-w-lg w-full p-5 space-y-4 animate-in fade-in zoom-in-95 duration-150'>
            <div className='flex items-center justify-between pb-3 border-b border-[#E7E2D9]'>
              <div className='flex items-center gap-2'>
                <Camera className='w-4 h-4 text-studio-accent' />
                <h3 id='avatar-modal-title' className='text-sm font-bold text-studio-ink-muted'>
                  {t('profile.presetModalTitle', 'Chọn ảnh đại diện có sẵn')}
                </h3>
              </div>
              <button
                type='button'
                onClick={() => setIsAvatarPickerOpen(false)}
                className='text-studio-ink-muted hover:text-studio-ink-muted cursor-pointer p-1'
                aria-label={t('profile.presetModalClose', 'Đóng hộp thoại')}
              >
                <X className='w-4 h-4' />
              </button>
            </div>

            <p className='text-xs text-studio-ink-muted'>{t('profile.presetModalDesc')}</p>

            <div className='grid grid-cols-3 gap-3' data-testid='system-avatar-grid'>
              {AVATAR_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type='button'
                  onClick={() => void handleApplyAvatar(preset.url)}
                  aria-pressed={editAvatar === preset.url}
                  className={`p-2 rounded-lg border ${editAvatar === preset.url ? 'border-studio-accent bg-studio-accent-soft' : 'border-studio-line'} hover:border-studio-accent bg-studio-paper-pure hover:bg-studio-accent-soft/50 flex flex-col items-center gap-2 transition-all cursor-pointer ${focusRing}`}
                >
                  <img
                    src={preset.url}
                    alt={preset.name}
                    className='w-full aspect-square rounded-xl object-cover border border-studio-line bg-studio-paper-warm'
                  />
                  <span className='text-xs font-semibold text-studio-ink-muted text-center'>
                    {preset.name}
                  </span>
                </button>
              ))}
            </div>

            <div className='pt-2 flex justify-end'>
              <button
                type='button'
                onClick={() => setIsAvatarPickerOpen(false)}
                className={`min-h-9 px-4 py-1.5 bg-studio-paper-card hover:bg-studio-paper-pure border border-studio-line text-studio-ink-muted text-xs font-semibold rounded-lg cursor-pointer ${focusRing}`}
              >
                {t('profile.close', 'Đóng')}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* 2FA Setup Modal */}
      <TwoFactorSetupModal
        isOpen={isTwoFactorOpen}
        token={activeJwtToken}
        twoFactorEnabled={is2faActive}
        isTwoFactorEnabled={is2faActive}
        onClose={() => setIsTwoFactorOpen(false)}
        recoveryCodesLeft={(() => {
          try {
            const left = JSON.parse(
              localStorage.getItem('user') || '{}',
            ).twoFactorRecoveryCodesLeft;
            return typeof left === 'number' ? left : undefined;
          } catch {
            return undefined;
          }
        })()}
        onSuccess={() => rememberTwoFactorState(true)}
        onDisabled={() => rememberTwoFactorState(false)}
      />

      {/* Change Password Modal */}
      <ChangePasswordModal
        isOpen={isChangePasswordOpen}
        token={activeJwtToken}
        twoFactorEnabled={is2faActive}
        onClose={() => setIsChangePasswordOpen(false)}
      />
    </div>
  );
};

export const UserProfile = UserProfileView;
