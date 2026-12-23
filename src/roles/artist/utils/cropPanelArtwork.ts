import { translate } from '@/lib/i18n';
import type { PanelDto } from '@/types/pipeline';
import { parseBoundingBox } from '@/shared/utils/panelBoundingBox';
import { pageNormalizedBoxToImage } from './splitDraft';

/**
 * Cắt một vùng ảnh [x, y, w, h] từ tệp ảnh gốc sang File ảnh mới để tải lên cho từng ô khung tranh (Panel).
 */
export async function cropPanelArtwork(
  source: File | HTMLImageElement | string,
  bbox: [number, number, number, number],
  fileName = 'panel-artwork.png',
  /** Khung cắt chéo: đỉnh 0–1 trong bbox; phần ngoài đa giác để trong suốt. */
  corners?: { x: number; y: number }[],
): Promise<File> {
  const [x, y, w, h] = bbox;
  const safeW = Math.max(1, Math.round(w));
  const safeH = Math.max(1, Math.round(h));

  // Determine export format and options
  // If corners are present (>=3), we need transparency support -> prefer image/webp, fallback to image/png
  // Also if fileName ends with .png, keep png unless webp is needed for transparent shape
  let mimeType = 'image/png';
  let quality: number | undefined = undefined;

  const hasCorners = corners && corners.length >= 3;
  if (hasCorners) {
    mimeType = 'image/webp';
    quality = 0.92;
  } else if (fileName.toLowerCase().endsWith('.jpg') || fileName.toLowerCase().endsWith('.jpeg')) {
    mimeType = 'image/jpeg';
    quality = 0.9;
  } else if (fileName.toLowerCase().endsWith('.webp')) {
    mimeType = 'image/webp';
    quality = 0.92;
  }

  const { img, cleanup } = await loadImageSource(source);
  const canvas = document.createElement('canvas');
  try {
    canvas.width = safeW;
    canvas.height = safeH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error(translate('artist.crop.canvasContextError'));
    }

    if (hasCorners) {
      ctx.beginPath();
      corners.forEach((c, i) =>
        i === 0 ? ctx.moveTo(c.x * safeW, c.y * safeH) : ctx.lineTo(c.x * safeW, c.y * safeH),
      );
      ctx.closePath();
      ctx.clip();
    }
    ctx.drawImage(img, x, y, w, h, 0, 0, safeW, safeH);

    // Try encoding to preferred mimeType; fallback if webp/jpeg returns null or fails
    let blob = await canvasToBlobWithFallback(canvas, mimeType, quality);
    if (!blob) {
      blob = await canvasToBlobWithFallback(canvas, 'image/png');
      mimeType = 'image/png';
    }

    return new File([blob], fileName, { type: mimeType });
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    cleanup();
  }
}

export interface NormalizedCropBox {
  x: number; // 0..1 relative to image width
  y: number; // 0..1 relative to image height
  w: number; // 0..1
  h: number; // 0..1
  corners?: { x: number; y: number }[]; // 0..1 relative to box
  fileNameBase?: string;
}

export interface CroppedBoxResult {
  url: string;
  file: File;
  sizeBytes: number;
  oversized: boolean;
  mimeType: string;
}

export interface CropNormalizedOptions {
  concurrency?: number; // default 2
  maxBytes?: number; // default 25 * 1024 * 1024 (25MB)
  preferWebp?: boolean; // default true
}

/**
 * Tải ảnh nguồn 1 lần duy nhất, cắt nhiều khung với tọa độ chuẩn hóa (0..1), giới hạn concurrency và giải phóng canvas.
 */
export async function cropNormalizedBoxes(
  imageSource: File | HTMLImageElement | string,
  boxes: NormalizedCropBox[],
  options?: CropNormalizedOptions,
): Promise<(CroppedBoxResult | null)[]> {
  const concurrency = Math.max(1, options?.concurrency ?? 2);
  const maxBytes = options?.maxBytes ?? 25 * 1024 * 1024;
  const preferWebp = options?.preferWebp !== false;

  const { img, cleanup } = await loadImageSource(imageSource);
  const imgW = img.naturalWidth || img.width || 1000;
  const imgH = img.naturalHeight || img.height || 1000;

  try {
    const results: (CroppedBoxResult | null)[] = new Array(boxes.length).fill(null);
    let currentIndex = 0;

    const worker = async () => {
      for (;;) {
        const index = currentIndex++;
        if (index >= boxes.length) break;

        const box = boxes[index];
        try {
          const absX = box.x * imgW;
          const absY = box.y * imgH;
          const absW = box.w * imgW;
          const absH = box.h * imgH;

          const safeW = Math.max(1, Math.round(absW));
          const safeH = Math.max(1, Math.round(absH));

          const canvas = document.createElement('canvas');
          canvas.width = safeW;
          canvas.height = safeH;

          try {
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              results[index] = null;
              continue;
            }

            const hasCorners = box.corners && box.corners.length >= 3;
            let mimeType = 'image/png';
            let quality: number | undefined = undefined;

            if (hasCorners) {
              mimeType = preferWebp ? 'image/webp' : 'image/png';
              quality = 0.92;
            } else if (preferWebp) {
              mimeType = 'image/webp';
              quality = 0.92;
            }

            if (hasCorners) {
              ctx.beginPath();
              box.corners!.forEach((c, i) =>
                i === 0
                  ? ctx.moveTo(c.x * safeW, c.y * safeH)
                  : ctx.lineTo(c.x * safeW, c.y * safeH),
              );
              ctx.closePath();
              ctx.clip();
            }

            ctx.drawImage(img, absX, absY, absW, absH, 0, 0, safeW, safeH);

            let blob = await canvasToBlobWithFallback(canvas, mimeType, quality);
            if (!blob) {
              blob = await canvasToBlobWithFallback(canvas, 'image/png');
              mimeType = 'image/png';
            }

            // Check maxBytes and re-compress if webp/jpeg exceeds maxBytes
            if (blob.size > maxBytes && mimeType === 'image/webp' && quality && quality > 0.8) {
              const lowerQualityBlob = await canvasToBlobWithFallback(canvas, 'image/webp', 0.8);
              if (lowerQualityBlob && lowerQualityBlob.size < blob.size) {
                blob = lowerQualityBlob;
              }
            } else if (
              blob.size > maxBytes &&
              mimeType === 'image/jpeg' &&
              quality &&
              quality > 0.8
            ) {
              const lowerQualityBlob = await canvasToBlobWithFallback(canvas, 'image/jpeg', 0.8);
              if (lowerQualityBlob && lowerQualityBlob.size < blob.size) {
                blob = lowerQualityBlob;
              }
            }

            const ext =
              mimeType === 'image/webp' ? 'webp' : mimeType === 'image/jpeg' ? 'jpg' : 'png';
            const baseName = box.fileNameBase || `panel-${index + 1}`;
            const fileName = baseName.includes('.') ? baseName : `${baseName}.${ext}`;

            const file = new File([blob], fileName, { type: mimeType });
            const sizeBytes = file.size;
            const oversized = sizeBytes > maxBytes;
            const url = URL.createObjectURL(file);

            results[index] = {
              url,
              file,
              sizeBytes,
              oversized,
              mimeType,
            };
          } finally {
            canvas.width = 0;
            canvas.height = 0;
          }
        } catch {
          results[index] = null;
        }
      }
    };

    const workers = Array.from({ length: Math.min(concurrency, boxes.length) }, () => worker());
    await Promise.all(workers);

    return results;
  } finally {
    cleanup();
  }
}

/** Cắt đúng một khung từ ảnh cả trang (để xem hoặc tải về, không tạo artwork mới). Người gọi thu hồi `url`. */
export async function cropPanelFromPage(
  pageImageUrl: string,
  panel: Pick<PanelDto, 'boundingBox'>,
  pageWidth: number,
  pageHeight: number,
  fileNameBase: string,
): Promise<CroppedBoxResult> {
  const { img, cleanup } = await loadImageSource(pageImageUrl);
  try {
    const box = parseBoundingBox(panel.boundingBox, pageWidth, pageHeight);
    const mapped = pageNormalizedBoxToImage(
      {
        x: box.percentX / 100,
        y: box.percentY / 100,
        w: box.percentW / 100,
        h: box.percentH / 100,
      },
      img.naturalWidth,
      img.naturalHeight,
      pageWidth,
      pageHeight,
    );
    const [result] = await cropNormalizedBoxes(
      img,
      [{ ...mapped, corners: box.corners, fileNameBase }],
      { preferWebp: false },
    );
    if (!result) throw new Error(translate('artist.crop.loadSourceError'));
    return result;
  } finally {
    cleanup();
  }
}

async function loadImageSource(
  source: File | HTMLImageElement | string,
): Promise<{ img: HTMLImageElement; cleanup: () => void }> {
  if (source instanceof HTMLImageElement) {
    if (source.complete && source.naturalWidth > 0) {
      return { img: source, cleanup: () => {} };
    }
    return new Promise((resolve, reject) => {
      source.onload = () => resolve({ img: source, cleanup: () => {} });
      source.onerror = () => reject(new Error(translate('artist.crop.loadSourceError')));
    });
  }

  const img = new Image();
  img.crossOrigin = 'anonymous';
  const isFile = source instanceof File;
  const url = isFile ? URL.createObjectURL(source) : source;
  return new Promise((resolve, reject) => {
    img.onload = () => {
      resolve({
        img,
        cleanup: () => {
          if (isFile) URL.revokeObjectURL(url);
        },
      });
    };
    img.onerror = () => {
      if (isFile) URL.revokeObjectURL(url);
      reject(new Error(translate('artist.crop.loadSourceError')));
    };
    img.src = url;
  });
}

function canvasToBlobWithFallback(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob(
        (blob) => {
          resolve(blob);
        },
        mimeType,
        quality,
      );
    } catch {
      resolve(null);
    }
  });
}
