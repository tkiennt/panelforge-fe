import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// `text-control` là cỡ chữ 13px của dự án; không khai báo thì tailwind-merge tưởng là màu và xoá nhầm.
const twMerge = extendTailwindMerge({ extend: { theme: { text: ['control'] } } });

/**
 * Utility function to merge tailwind classes safely.
 * Combines clsx for conditional classes and tailwind-merge to avoid style conflicts.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
