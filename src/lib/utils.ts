import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// Without this, `text-control` (a font size) is read as a colour and dropped next to `text-studio-*`.
const twMerge = extendTailwindMerge({ extend: { theme: { text: ['control'] } } });

/**
 * Utility function to merge tailwind classes safely.
 * Combines clsx for conditional classes and tailwind-merge to avoid style conflicts.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
