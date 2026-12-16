import { useSyncExternalStore } from 'react';

type StudioToken = `--studio-${string}`;

const colorTokens = {
  chartAccent: '--studio-legacy-tangerine',
  chartPackage: '--studio-legacy-tangerine-hover',
  chartResource: '--studio-legacy-status-mint',
  chartViolet: '--studio-legacy-ai-violet',
  chartAmber: '--studio-legacy-status-amber',
  chartOther: '--studio-legacy-muted-soft',
  chartLanguageVietnamese: '--studio-legacy-tangerine-hover',
  readingFlow: '--studio-legacy-ai-violet',
  overlaySelection: '--studio-legacy-tangerine-hover',
  overlayAccent: '--studio-legacy-tangerine',
  overlayInk: '--studio-legacy-landing-ink',
  handleFill: '--studio-legacy-paper-canvas',
  handleOutline: '--studio-legacy-ink-primary',
  densityLow: '--studio-legacy-status-mint',
  densityMedium: '--studio-legacy-status-amber',
  decorativeAccent: '--studio-legacy-tangerine',
  decorativeAccentStrong: '--studio-legacy-tangerine-hover',
  decorativeAccentDeep: '--studio-legacy-tangerine-burnt',
  decorativeAccentSoft: '--studio-legacy-tangerine-light',
  decorativeViolet: '--studio-legacy-ai-violet',
  decorativeVioletDeep: '--studio-legacy-ai-deep',
  decorativeMint: '--studio-legacy-status-mint',
  decorativeAmber: '--studio-legacy-status-amber',
  decorativeInk: '--studio-legacy-landing-ink',
  decorativeInkBlack: '--studio-legacy-ink-black',
  decorativeMuted: '--studio-legacy-landing-ink-muted',
  decorativePaper: '--studio-legacy-landing-paper',
  decorativeDeckle: '--studio-legacy-landing-paper-deckle',
  decorativeLine: '--studio-legacy-landing-border',
  decorativeLineStrong: '--studio-legacy-hairline-strong',
} as const satisfies Record<string, StudioToken>;

type ColorName = keyof typeof colorTokens;
type ThemeColors = Readonly<Record<ColorName, string>>;
const entries = Object.entries(colorTokens) as [ColorName, StudioToken][];

function rootStyles(): CSSStyleDeclaration | undefined {
  if (typeof document === 'undefined') return undefined;
  return getComputedStyle(document.documentElement);
}

export function readToken(name: StudioToken): string {
  return rootStyles()?.getPropertyValue(name).trim() ?? '';
}

export function getThemeColor(name: ColorName): string {
  return readToken(colorTokens[name]);
}

/** Read the current token values for imperative consumers such as canvas draws. */
export function getThemeColors(): ThemeColors {
  const styles = rootStyles();
  return Object.fromEntries(
    entries.map(([key, token]) => [key, styles?.getPropertyValue(token).trim() ?? '']),
  ) as ThemeColors;
}

const serverColors = Object.fromEntries(entries.map(([key]) => [key, ''])) as ThemeColors;
const listeners = new Set<() => void>();
let observer: MutationObserver | undefined;
let snapshot: { theme?: string; kit?: string; colors: ThemeColors } | undefined;

function getSnapshot(): ThemeColors {
  const { theme, kit } = document.documentElement.dataset;
  if (!snapshot || snapshot.theme !== theme || snapshot.kit !== kit) {
    snapshot = { theme, kit, colors: getThemeColors() };
  }
  return snapshot.colors;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!observer) {
    observer = new MutationObserver(() => {
      snapshot = undefined;
      listeners.forEach((notify) => notify());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-kit'],
    });
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      observer?.disconnect();
      observer = undefined;
      snapshot = undefined;
    }
  };
}

export function useThemeColors(): ThemeColors {
  return useSyncExternalStore(subscribe, getSnapshot, () => serverColors);
}
