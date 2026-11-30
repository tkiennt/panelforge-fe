import React, { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

/** Nhịp nền xen kẽ của trang chủ: Giấy ấm / Trắng / Xám nhạt / Mực (dải tối cục bộ, kể cả khi trang sáng). */
export type LandingTone = 'paper' | 'white' | 'gray' | 'ink';

const TONE_BG: Record<LandingTone, string> = {
  paper: 'bg-studio-paper-warm',
  white: 'bg-studio-paper-pure',
  gray: 'bg-studio-paper',
  ink: 'pf-band-dark bg-studio-paper',
};

/** Khung nội dung chung của mọi khối (khớp với thanh điều hướng). */
export const LANDING_CONTAINER = 'mx-auto w-full max-w-6xl px-4 sm:px-6';

interface LandingSectionProps extends React.HTMLAttributes<HTMLElement> {
  id?: string;
  tone?: LandingTone;
  /** Bỏ đường kẻ mảnh phía trên (khối đầu trang). */
  flush?: boolean;
  /** Lớp cho khung nội dung bên trong. */
  containerClassName?: string;
}

/** Một khối của trang chủ: nền theo nhịp, kẻ mảnh phía trên, khung max-w-6xl, chừa chỗ thanh điều hướng khi cuộn tới. */
export const LandingSection: React.FC<LandingSectionProps> = ({
  id,
  tone = 'paper',
  flush = false,
  className,
  containerClassName,
  children,
  ...rest
}) => (
  <section
    id={id}
    className={cn(
      'relative scroll-mt-16',
      TONE_BG[tone],
      !flush && 'border-t border-studio-line-soft',
      className,
    )}
    {...rest}
  >
    <div className={cn(LANDING_CONTAINER, 'py-12 md:py-14', containerClassName)}>{children}</div>
  </section>
);

const prefersReducedMotion = () =>
  typeof window === 'undefined' ||
  !window.matchMedia ||
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

interface RevealProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Trễ (ms) để các phần tử cùng hàng hiện nối tiếp nhau. */
  delay?: number;
}

/**
 * Hiện dần nhẹ (mờ → rõ, nhích 8px) khi phần tử vào khung nhìn, chỉ chạy một lần.
 * Người dùng chọn giảm chuyển động hoặc trình duyệt không có IntersectionObserver thì hiện ngay.
 */
export const Reveal: React.FC<RevealProps> = ({
  delay = 0,
  className,
  style,
  children,
  ...rest
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(
    () => prefersReducedMotion() || typeof IntersectionObserver === 'undefined',
  );

  useEffect(() => {
    if (shown || !ref.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShown(true);
          observer.disconnect();
        }
      },
      { rootMargin: '0px 0px -10% 0px' },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [shown]);

  return (
    <div
      ref={ref}
      className={cn(
        'transition-[opacity,translate] duration-500 ease-out',
        shown ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0',
        className,
      )}
      style={{ transitionDelay: shown && delay ? `${delay}ms` : undefined, ...style }}
      {...rest}
    >
      {children}
    </div>
  );
};
