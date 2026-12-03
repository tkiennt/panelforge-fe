export const STUDIO_SIDEBAR_ARTWORK = [
  { id: 'default', src: '/images/member-profile-kyoto.webp' },
  { id: 'teaGarden', src: '/presets/sidebar-backgrounds/01-tea-garden.webp' },
  { id: 'zenNight', src: '/presets/sidebar-backgrounds/02-zen-night.webp' },
  { id: 'roninMoon', src: '/presets/sidebar-backgrounds/03-ronin-moon.webp' },
  { id: 'fujiSakura', src: '/presets/sidebar-backgrounds/04-fuji-sakura.webp' },
  { id: 'koiAutumn', src: '/presets/sidebar-backgrounds/05-koi-autumn.webp' },
  { id: 'kyotoNight', src: '/presets/sidebar-backgrounds/06-kyoto-night.webp' },
  { id: 'ukiyoE', src: '/presets/sidebar-backgrounds/07-ukiyo-e.webp' },
  { id: 'zenMaple', src: '/presets/sidebar-backgrounds/08-zen-maple.webp' },
  { id: 'tokyoNeon', src: '/presets/sidebar-backgrounds/09-tokyo-neon.webp' },
  { id: 'kyotoSakura', src: '/presets/sidebar-backgrounds/10-kyoto-sakura.webp' },
] as const;

export type StudioSidebarArtworkId = (typeof STUDIO_SIDEBAR_ARTWORK)[number]['id'];
const storageKey = 'pf.profile.sidebar-artwork';

export function readStudioSidebarArtwork(): StudioSidebarArtworkId {
  try {
    const saved = localStorage.getItem(storageKey);
    return STUDIO_SIDEBAR_ARTWORK.find(({ id }) => id === saved)?.id ?? 'default';
  } catch {
    return 'default';
  }
}

export function saveStudioSidebarArtwork(id: StudioSidebarArtworkId) {
  try {
    localStorage.setItem(storageKey, id);
  } catch {
    // The active selection still applies for this page.
  }
}
