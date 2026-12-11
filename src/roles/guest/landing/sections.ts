/** id các khối trên trang chủ, dùng chung cho thanh điều hướng và các section (cuộn mượt tới đúng chỗ). */
export const LANDING_SECTION_IDS = {
  top: 'trang-chu',
  explore: 'kham-pha',
  catalog: 'kham-pha',
  genres: 'the-loai',
  studio: 'mo-studio',
  pricing: 'bang-gia',
} as const;

export function scrollToLandingSection(id: string): void {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  if (window.location.hash !== `#${id}`) {
    window.history.replaceState(window.history.state, '', `#${id}`);
  }
}
