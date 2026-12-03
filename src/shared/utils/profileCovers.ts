import { translate } from '@/lib/i18n';

/**
 * Danh mục bìa hồ sơ mẫu (public/presets/profile-covers). ID phải khớp Backend
 * `ProfileCoverPresets.Ids`. Ảnh sạch (không chữ/gradient), tỷ lệ 3:1.
 */
export interface ProfileCoverPreset {
  id: string;
  name: string;
  src: string;
  thumb: string;
  /** object-position giữ nhân vật (bên trái) trong khung khi cắt cover. */
  position: string;
  /** Màu trang hồ sơ đi theo ảnh: main đủ đậm để đặt chữ trắng (≥ 4.5:1), soft là nền, line là đường kẻ. */
  theme: { main: string; soft: string; line: string };
}

const preset = (
  id: string,
  nameKey: string,
  position: string,
  [main, soft, line]: [string, string, string],
): ProfileCoverPreset => ({
  id,
  get name() {
    return translate(nameKey);
  },
  src: `/presets/profile-covers/${id}.webp`,
  thumb: `/presets/profile-covers/${id}-thumb.webp`,
  position,
  theme: { main, soft, line },
});

export const PROFILE_COVER_PRESETS: ProfileCoverPreset[] = [
  preset('profile-cover-manga-studio', 'shared.profileCovers.mangaStudio', '22% 32%', [
    '#6b2fa0',
    '#f4ebfb',
    '#dcc3f0',
  ]),
  preset('profile-cover-green-workspace', 'shared.profileCovers.greenWorkspace', '20% 30%', [
    '#0f6356',
    '#e6f4ee',
    '#b5ddcf',
  ]),
  preset('profile-cover-robot-studio', 'shared.profileCovers.robotStudio', '24% 30%', [
    '#b8324c',
    '#fdecec',
    '#f5c3c6',
  ]),
  preset('profile-cover-sunny-loft', 'shared.profileCovers.sunnyLoft', '28% 30%', [
    '#7a5800',
    '#fff6d6',
    '#f0da8c',
  ]),
  preset('profile-cover-sketch-desk', 'shared.profileCovers.sketchDesk', '30% 25%', [
    '#0a6580',
    '#e3f4f9',
    '#aedbe8',
  ]),
  preset('profile-cover-cozy-orange', 'shared.profileCovers.cozyOrange', '26% 28%', [
    '#b93c0a',
    '#fff0e2',
    '#fbcda6',
  ]),
];

/** Bìa mặc định khi người dùng chưa chọn (hoặc ID cũ không còn trong danh mục). */
export const DEFAULT_PROFILE_COVER = PROFILE_COVER_PRESETS[0];

export const resolveProfileCover = (presetId?: string | null): ProfileCoverPreset =>
  PROFILE_COVER_PRESETS.find((p) => p.id === presetId) ?? DEFAULT_PROFILE_COVER;
