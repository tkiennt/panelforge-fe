import { useThemeColors } from '@/shared/lib/themeColors';
// PanelForge symbol ("Trang khung P"): three manga panels forming a P; the orange panel is the page in progress.
// Master artwork + usage rules: design/logo/final (BRAND-GUIDE.md). UI sizes are ≤ 40px, so this is the
// small-size cut (orange panel filled solid).
interface BrandMarkProps {
  size?: number;
  /** 'ink' on light backgrounds, 'paper' on dark ones, 'current' follows the text colour. */
  tone?: 'ink' | 'paper' | 'current';
  className?: string;
}

export function BrandMark({ size = 32, tone = 'ink', className }: BrandMarkProps) {
  const colors = useThemeColors();
  return (
    <svg
      width={size}
      height={size}
      viewBox='24 24 208 208'
      className={className}
      aria-hidden='true'
      focusable='false'
    >
      <path
        fill={
          tone === 'current'
            ? 'currentColor'
            : tone === 'ink'
              ? colors.decorativeInk
              : colors.decorativePaper
        }
        d='M32 32H96V224H32Z M112 32H168A56 56 0 0 1 168 144H112Z'
      />
      <path fill={colors.decorativeAccent} d='M112 160H224V224H112Z' />
    </svg>
  );
}
