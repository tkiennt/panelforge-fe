import React, { useState } from 'react';
import { resolveCatalogImageUrl } from '@/services/catalog.service';
import { cn } from '@/lib/utils';
import type { LandingGenre, LandingSeries } from './landingSeries';

/** Tông giấy + mực theo thể loại cho bìa thay thế; không gradient, chỉ màu phẳng và chấm halftone. */
const GENRE_TONES: Record<LandingGenre | 'none', { paper: string; ink: string; accent: string }> = {
  // Màu dữ liệu truyện, không thuộc bộ UI.
  action: { paper: '#F4E9DC', ink: '#1C1917', accent: '#F97316' },
  fantasy: { paper: '#ECEBF3', ink: '#1E1B4B', accent: '#6366F1' },
  scifi: { paper: '#E4EDEA', ink: '#0F172A', accent: '#10B981' },
  slice: { paper: '#FBF1DF', ink: '#3F2A1D', accent: '#F59E0B' },
  mystery: { paper: '#ECE7E1', ink: '#262626', accent: '#DC2626' },
  none: { paper: '#F3F0E9', ink: '#171717', accent: '#F97316' },
};

interface LandingCoverProps {
  series: Pick<
    LandingSeries,
    'title' | 'studioName' | 'genre' | 'coverUrl' | 'coverPosition' | 'coverZoom'
  >;
  className?: string;
  /** Ảnh ở màn đầu (LCP) thì tải ngay với ưu tiên cao. */
  priority?: boolean;
  /** Bìa nhỏ (thumbnail): chỉ giữ tên truyện. */
  compact?: boolean;
  /** Khung ngang (key art ở hero): chữ và vòng tròn theo chiều cao thay vì chiều rộng. */
  wide?: boolean;
  children?: React.ReactNode;
}

/** Bìa 3:4; chưa có ảnh hoặc ảnh lỗi thì dựng bìa chữ kiểu tạp chí theo tông thể loại. */
export const LandingCover: React.FC<LandingCoverProps> = ({
  series,
  className,
  priority = false,
  compact = false,
  wide = false,
  children,
}) => {
  const [failed, setFailed] = useState(false);
  const src = series.coverUrl && !failed ? resolveCatalogImageUrl(series.coverUrl) : null;
  const tone = GENRE_TONES[series.genre ?? 'none'];

  return (
    <div
      className={cn(
        'relative aspect-[3/4] w-full overflow-hidden rounded-lg border border-studio-line-soft [container-type:inline-size]',
        // Bìa chữ dựng sẵn dùng tông giấy sáng: hạ sáng trên nền tối để không chói.
        !src && 'dark:brightness-[0.82] [.pf-band-dark_&]:brightness-[0.82]',
        className,
      )}
      style={{ backgroundColor: tone.paper }}
    >
      {src ? (
        <img
          src={src}
          alt={series.title}
          width={300}
          height={400}
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : 'auto'}
          onError={() => setFailed(true)}
          style={{
            objectPosition: series.coverPosition,
            transform: series.coverZoom ? `scale(${series.coverZoom})` : undefined,
          }}
          className='h-full w-full object-cover'
        />
      ) : (
        <div
          role='img'
          aria-label={series.title}
          className='flex h-full w-full flex-col justify-between text-left'
          style={{ color: tone.ink }}
        >
          <div
            aria-hidden='true'
            className='absolute inset-x-0 top-0 h-[58%] opacity-[0.16]'
            style={{
              backgroundImage: `radial-gradient(${tone.ink} 1.2px, transparent 1.3px)`,
              backgroundSize: compact ? '5px 5px' : '9px 9px',
            }}
          />
          <div
            aria-hidden='true'
            className={cn(
              'absolute right-[12%] top-[12%] aspect-square rounded-full',
              wide ? 'h-[42%]' : 'w-[38%]',
            )}
            style={{ backgroundColor: tone.accent }}
          />
          <div
            aria-hidden='true'
            className='absolute inset-x-0 top-[48%] h-px'
            style={{ backgroundColor: tone.ink }}
          />
          <div className={cn('relative mt-auto', wide ? 'px-[6%] pb-[5%]' : 'p-[9%]')}>
            <span
              aria-hidden='true'
              className='mb-[6%] block h-[3px] w-[22%]'
              style={{ backgroundColor: tone.accent }}
            />
            <p
              className={cn(
                'font-serif font-bold leading-[1.05] line-clamp-3',
                compact
                  ? 'text-[clamp(0.5rem,14cqw,0.75rem)]'
                  : wide
                    ? 'max-w-[62%] text-lg line-clamp-2 sm:text-3xl lg:text-4xl'
                    : 'text-[clamp(0.7rem,11cqw,2.4rem)]',
              )}
            >
              {series.title}
            </p>
            {!compact && (
              <p className='mt-[6%] truncate text-[clamp(0.75rem,4.5cqw,0.85rem)] opacity-70'>
                {series.studioName}
              </p>
            )}
          </div>
        </div>
      )}
      {children}
    </div>
  );
};
