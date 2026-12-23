import React, { useEffect, useState } from 'react';
import Lightbox from 'yet-another-react-lightbox';
import Zoom from 'yet-another-react-lightbox/plugins/zoom';
import Fullscreen from 'yet-another-react-lightbox/plugins/fullscreen';
import Captions from 'yet-another-react-lightbox/plugins/captions';
import 'yet-another-react-lightbox/styles.css';
import 'yet-another-react-lightbox/plugins/captions.css';
import { resolveImageUrl } from '@/shared/components/AuthenticatedImage';

export interface ImageViewerSlide {
  src: string;
  title?: string;
  description?: string;
  alt?: string;
}

export interface ImageViewerLightboxProps {
  isOpen: boolean;
  onClose: () => void;
  slides: ImageViewerSlide[];
  index?: number;
  onIndexChange?: (index: number) => void;
  /** Hiện title/description của ảnh đang xem (plugin Captions). */
  showCaptions?: boolean;
}

/**
 * Trình xem ảnh Lightbox toàn màn hình, hỗ trợ:
 * - Zoom mượt mà bằng cuộn chuột, pinch cảm ứng hoặc double click (plugin Zoom)
 * - Chế độ toàn màn hình Fullscreen
 * - Đóng bằng phím Escape hoặc click nền
 * - Ảnh `/api/...` cần xác thực được tải thành blob URL trước khi hiện (như `AuthenticatedImage`)
 */
export const ImageViewerLightbox: React.FC<ImageViewerLightboxProps> = ({
  isOpen,
  onClose,
  slides,
  index = 0,
  onIndexChange,
  showCaptions = false,
}) => {
  const [resolved, setResolved] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    for (const slide of slides) {
      // Tải lỗi thì giữ URL gốc để lightbox hiện trạng thái ảnh hỏng của chính nó.
      resolveImageUrl(slide.src)
        .catch(() => slide.src)
        .then((url) => {
          if (!cancelled) {
            setResolved((prev) => (prev[slide.src] === url ? prev : { ...prev, [slide.src]: url }));
          }
        });
    }
    return () => {
      cancelled = true;
    };
  }, [isOpen, slides]);

  if (!isOpen || slides.length === 0) return null;

  return (
    <Lightbox
      open={isOpen}
      close={onClose}
      index={index}
      on={{ view: ({ index: i }) => onIndexChange?.(i) }}
      slides={slides.map((s) => ({
        src: resolved[s.src] ?? '',
        alt: s.alt || s.title,
        title: s.title,
        description: s.description,
      }))}
      plugins={showCaptions ? [Zoom, Fullscreen, Captions] : [Zoom, Fullscreen]}
      // Một ảnh thì không có gì để chuyển: ẩn nút ← →.
      render={slides.length > 1 ? undefined : { buttonPrev: () => null, buttonNext: () => null }}
      // Chừa chỗ cho thanh tiêu đề để nó không che mép trên của ảnh.
      carousel={showCaptions ? { padding: 56 } : undefined}
      controller={{ closeOnBackdropClick: true }}
      zoom={{
        maxZoomPixelRatio: 4,
        zoomInMultiplier: 1.5,
        doubleTapDelay: 300,
        doubleClickDelay: 300,
        doubleClickMaxStops: 2,
        keyboardMoveDistance: 50,
        wheelZoomDistanceFactor: 100,
        pinchZoomDistanceFactor: 100,
        scrollToZoom: true,
      }}
      styles={{
        root: { '--yarl__portal_zindex': 'var(--studio-z-lightbox)' },
        container: { backgroundColor: 'rgba(10, 10, 12, 0.97)' },
      }}
    />
  );
};
