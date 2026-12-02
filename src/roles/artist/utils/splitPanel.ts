import { translate } from '@/lib/i18n';
import type { PanelDto } from '@/types/pipeline';
import { MAX_ARTWORK_IMAGE_BYTES } from './artistStage';
import { cropNormalizedBoxes, type NormalizedCropBox } from './cropPanelArtwork';

export interface SplitPanelDeps {
  updateCoordinates: (
    panelId: string,
    data: { boundingBox: string; readingOrder?: number; expectedVersion?: number },
  ) => Promise<PanelDto>;
  createPanel: (
    pageId: string,
    data: { panelNumber?: number; readingOrder?: number; boundingBox?: string },
  ) => Promise<PanelDto>;
}

export interface SplitPanelArgs {
  panel: Pick<PanelDto, 'id' | 'readingOrder' | 'boundingBox' | 'version'>;
  pageId: string;
  firstBox: string;
  secondBox: string;
  newPanelNumber: number;
  newReadingOrder: number;
}

/**
 * Chia đôi khung trên máy chủ: (1) PUT thu khung gốc về nửa đầu, (2) POST tạo khung ở nửa sau.
 * Hai lời gọi không nguyên tử: nếu (2) lỗi thì PUT trả khung gốc về kích thước cũ rồi ném lại lỗi
 * của BE, không để lại nửa khung trống. BR-11: (1) gửi version khung đã thấy (người khác vừa sửa → 409, không
 * chia); bước hoàn tác gửi version vừa nhận từ (1).
 */
export async function splitPanelWithRollback(
  deps: SplitPanelDeps,
  args: SplitPanelArgs,
): Promise<{ updated: PanelDto; created: PanelDto }> {
  const { panel } = args;
  const updated = await deps.updateCoordinates(panel.id, {
    boundingBox: args.firstBox,
    readingOrder: panel.readingOrder,
    expectedVersion: panel.version,
  });
  try {
    const created = await deps.createPanel(args.pageId, {
      panelNumber: args.newPanelNumber,
      readingOrder: args.newReadingOrder,
      boundingBox: args.secondBox,
    });
    return { updated, created };
  } catch (err) {
    try {
      await deps.updateCoordinates(panel.id, {
        boundingBox: panel.boundingBox ?? '',
        readingOrder: panel.readingOrder,
        expectedVersion: updated.version,
      });
    } catch {
      /* hoàn tác thất bại: vẫn báo lỗi gốc của lần tạo */
    }
    throw err;
  }
}

export interface SplitPanelArtworkOptions {
  maxBytes?: number;
  preferWebp?: boolean;
  fileNameBase?: string;
}

/**
 * Cắt ảnh gốc của một khung thành 2 `File` nửa đầu và nửa sau theo chiều chia đôi (`horizontal` | `vertical`).
 * - `vertical`: 2 cột trái/phải (`x: 0..ratio` và `x: ratio..1`).
 * - `horizontal`: 2 hàng trên/dưới (`y: 0..ratio` và `y: ratio..1`).
 */
export async function splitPanelArtworkImage(
  imageSource: File | HTMLImageElement | string,
  orientation: 'horizontal' | 'vertical',
  ratio = 0.5,
  options?: SplitPanelArtworkOptions,
): Promise<[File, File]> {
  const safeRatio = Number.isFinite(ratio) ? Math.min(0.95, Math.max(0.05, ratio)) : 0.5;
  const base = options?.fileNameBase || 'split-panel';

  const boxes: NormalizedCropBox[] =
    orientation === 'vertical'
      ? [
          { x: 0, y: 0, w: safeRatio, h: 1, fileNameBase: `${base}-1` },
          { x: safeRatio, y: 0, w: 1 - safeRatio, h: 1, fileNameBase: `${base}-2` },
        ]
      : [
          { x: 0, y: 0, w: 1, h: safeRatio, fileNameBase: `${base}-1` },
          { x: 0, y: safeRatio, w: 1, h: 1 - safeRatio, fileNameBase: `${base}-2` },
        ];

  const results = await cropNormalizedBoxes(imageSource, boxes, {
    concurrency: 2,
    maxBytes: options?.maxBytes ?? MAX_ARTWORK_IMAGE_BYTES,
    preferWebp: options?.preferWebp ?? true,
  });

  const [first, second] = results;
  if (first?.url?.startsWith('blob:')) URL.revokeObjectURL(first.url);
  if (second?.url?.startsWith('blob:')) URL.revokeObjectURL(second.url);

  if (!first?.file || !second?.file) {
    throw new Error(translate('artist.crop.loadSourceError'));
  }

  return [first.file, second.file];
}
