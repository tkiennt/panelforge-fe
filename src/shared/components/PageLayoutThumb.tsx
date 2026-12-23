import React from 'react';
import { cn } from '@/lib/utils';
import { parseBoundingBox } from '@/shared/utils/panelBoundingBox';

export interface PageLayoutThumbProps {
  panels: ReadonlyArray<{ id: string; boundingBox?: string | null }>;
  pageWidth?: number | null;
  pageHeight?: number | null;
  /** Ảnh cả trang đã có sẵn trong bộ nhớ; không có thì chỉ vẽ bố cục khung. */
  imageUrl?: string | null;
  className?: string;
}

/** Hình thu nhỏ của trang trong cột trang: ảnh trang nếu đã nạp, không thì các ô khung thật. */
export const PageLayoutThumb: React.FC<PageLayoutThumbProps> = ({
  panels,
  pageWidth,
  pageHeight,
  imageUrl,
  className,
}) => {
  const width = pageWidth || 1200;
  const height = pageHeight || 1800;
  return (
    <span
      aria-hidden='true'
      className={cn(
        'pf-paper-light relative block h-12 w-9 shrink-0 overflow-hidden rounded-sm border border-studio-line-card bg-studio-paper-pure',
        className,
      )}
    >
      {imageUrl ? (
        <img
          src={imageUrl}
          alt=''
          width={36}
          height={48}
          loading='lazy'
          className='h-full w-full object-cover'
        />
      ) : (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio='none'
          className='h-full w-full fill-studio-hover stroke-studio-ink-faint'
        >
          {panels.map((panel) => {
            const box = parseBoundingBox(panel.boundingBox, width, height);
            return (
              <rect
                key={panel.id}
                x={(box.percentX / 100) * width}
                y={(box.percentY / 100) * height}
                width={(box.percentW / 100) * width}
                height={(box.percentH / 100) * height}
                strokeWidth={1}
                vectorEffect='non-scaling-stroke'
              />
            );
          })}
        </svg>
      )}
    </span>
  );
};
