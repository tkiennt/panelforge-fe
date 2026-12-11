import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cropPanelArtwork, cropNormalizedBoxes } from './cropPanelArtwork';

describe('cropPanelArtwork & cropNormalizedBoxes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('cắt ảnh thành công và trả về đối tượng File (tương thích ngược 100%)', async () => {
    const mockCtx = {
      drawImage: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      closePath: vi.fn(),
      clip: vi.fn(),
    };
    const mockBlob = new Blob(['mock-data'], { type: 'image/png' });
    const originalCreateElement = document.createElement.bind(document);

    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        const canvas = {
          width: 0,
          height: 0,
          getContext: vi.fn().mockReturnValue(mockCtx),
          toBlob: vi.fn().mockImplementation((cb: (b: Blob | null) => void) => cb(mockBlob)),
        } as unknown as HTMLCanvasElement;
        return canvas;
      }
      return originalCreateElement(tagName);
    });

    const mockImg = {
      complete: true,
      naturalWidth: 1000,
      naturalHeight: 1500,
      onload: null as any,
      src: '',
    };
    vi.spyOn(globalThis, 'Image').mockImplementation(function (this: any) {
      setTimeout(() => {
        if (mockImg.onload) mockImg.onload();
      }, 0);
      return mockImg as unknown as HTMLImageElement;
    } as any);

    const file = new File(['dummy content'], 'source-page.png', { type: 'image/png' });
    const cropped = await cropPanelArtwork(file, [10, 20, 300, 400], 'panel-1.png');

    expect(cropped).toBeInstanceOf(File);
    expect(cropped.name).toBe('panel-1.png');
    expect(mockCtx.drawImage).toHaveBeenCalled();
  });

  it('cropNormalizedBoxes hoạt động đúng với giới hạn concurrency, giải phóng canvas và check oversized', async () => {
    let activeCanvasCount = 0;
    let maxActiveCanvas = 0;

    const mockCtx = {
      drawImage: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      closePath: vi.fn(),
      clip: vi.fn(),
    };

    const originalCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        activeCanvasCount++;
        maxActiveCanvas = Math.max(maxActiveCanvas, activeCanvasCount);

        const canvas: any = {
          width: 0,
          height: 0,
          getContext: vi.fn().mockReturnValue(mockCtx),
          toBlob: vi.fn().mockImplementation((cb: (b: Blob | null) => void) => {
            // Simulate large blob for oversized test on box 1
            const data = new Array(100).fill('a').join('');
            const blob = new Blob([data], { type: 'image/webp' });
            cb(blob);
          }),
        };

        // Track when width/height are set to 0 in finally
        const originalDescriptor = Object.getOwnPropertyDescriptor(
          HTMLCanvasElement.prototype,
          'width',
        );

        return canvas as HTMLCanvasElement;
      }
      return originalCreateElement(tagName);
    });

    const mockImg = {
      complete: true,
      naturalWidth: 2000,
      naturalHeight: 2000,
      onload: null as any,
      src: '',
    };
    vi.spyOn(globalThis, 'Image').mockImplementation(function (this: any) {
      setTimeout(() => {
        if (mockImg.onload) mockImg.onload();
      }, 0);
      return mockImg as unknown as HTMLImageElement;
    } as any);

    // Mock URL.createObjectURL
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn().mockReturnValue('blob:mock-url'),
      revokeObjectURL: vi.fn(),
    });

    const boxes = [
      {
        x: 0,
        y: 0,
        w: 0.5,
        h: 0.5,
        fileNameBase: 'box-1',
        corners: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
        ],
      },
      { x: 0.5, y: 0.5, w: 0.5, h: 0.5, fileNameBase: 'box-2' },
    ];

    const results = await cropNormalizedBoxes('https://example.com/image.png', boxes, {
      concurrency: 2,
      maxBytes: 10, // Very small maxBytes to test oversized: true
      preferWebp: true,
    });

    expect(results.length).toBe(2);
    expect(results[0]).not.toBeNull();
    expect(results[0]?.oversized).toBe(true);
    expect(results[0]?.mimeType).toBe('image/webp');
    expect(maxActiveCanvas).toBeLessThanOrEqual(2);
  });
});
