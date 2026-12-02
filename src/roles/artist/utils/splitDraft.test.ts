import { describe, expect, it } from 'vitest';
import {
  clampRegion,
  draftFromSplitResult,
  imageNormalizedBoxToPage,
  imageRectToPage,
  newRegion,
  pageNormalizedBoxToImage,
  pageRectToImage,
  panelAt,
} from './splitDraft';

const result = {
  width: 1200,
  height: 1800,
  panels: [
    { order: 2, bbox: [40, 660, 551, 561] as [number, number, number, number] },
    { order: 1, bbox: [40, 40, 1121, 601] as [number, number, number, number] },
  ],
  bubbles: [
    { panelOrder: 2, bbox: [179, 704, 323, 113] as [number, number, number, number], polygon: [] },
    { panelOrder: 9, bbox: [10, 10, 20, 20] as [number, number, number, number], polygon: [] },
  ],
};

describe('splitDraft', () => {
  it('sắp panel theo order và gắn bóng vào đúng panel', () => {
    const d = draftFromSplitResult(result);
    expect(d.panels.map((p) => p.y)).toEqual([40, 660]);
    expect(d.bubbles[0].panelId).toBe(d.panels[1].id);
    expect(d.bubbles[1].panelId).toBeNull();
  });

  it('không cho vùng vượt ảnh hoặc quá nhỏ', () => {
    const r = clampRegion({ id: 'a', kind: 'panel', x: -50, y: 1790, w: 2, h: 4000 }, 1200, 1800);
    expect(r).toMatchObject({ x: 0, y: 0, w: 8, h: 1800 });
    const r2 = clampRegion({ id: 'b', kind: 'panel', x: 1195, y: 10, w: 100, h: 100 }, 1200, 1800);
    expect(r2.x + r2.w).toBe(1200);
  });

  it('đổi toạ độ ảnh sang trang có tính viền trống object-fit: contain', () => {
    // Ảnh ngang 2000x1000 trong trang dọc 1000x1500: scale 0.5, lề trên 500
    expect(imageRectToPage({ x: 0, y: 0, w: 2000, h: 1000 }, 2000, 1000, 1000, 1500)).toEqual({
      x: 0,
      y: 500,
      w: 1000,
      h: 500,
    });
    // Cùng tỉ lệ: chỉ nhân hệ số
    expect(imageRectToPage({ x: 100, y: 200, w: 300, h: 400 }, 600, 900, 1200, 1800)).toEqual({
      x: 200,
      y: 400,
      w: 600,
      h: 800,
    });
  });

  it('vùng mới nằm trong ảnh; panelAt theo tâm vùng', () => {
    const n = newRegion('bubble', 1200, 1800);
    expect(n.x).toBeGreaterThanOrEqual(0);
    expect(n.x + n.w).toBeLessThanOrEqual(1200);
    const d = draftFromSplitResult(result);
    expect(panelAt(d.panels, d.bubbles[0])).toBe(d.panels[1].id);
  });

  it('nhận diện khung dẫn chuyện / caption chữ nhật qua isCaptionPolygon', () => {
    // 1. Hình chữ nhật 4 đỉnh bao phủ gần như toàn bộ bounding box [100, 100, 200, 80]
    const rectPoly: [number, number][] = [
      [100, 100],
      [300, 100],
      [300, 180],
      [100, 180],
    ];
    const draftWithRect = draftFromSplitResult({
      width: 1200,
      height: 1800,
      panels: [{ order: 1, bbox: [0, 0, 1200, 1800] }],
      bubbles: [{ panelOrder: 1, bbox: [100, 100, 200, 80], polygon: rectPoly }],
    });
    expect(draftWithRect.bubbles[0].isCaption).toBe(true);

    // 2. Hình elip / đa giác nhiều đỉnh diện tích < 80% bounding box -> không phải caption
    const ellipsePoly: [number, number][] = [
      [200, 100],
      [270, 115],
      [300, 140],
      [270, 165],
      [200, 180],
      [130, 165],
      [100, 140],
      [130, 115],
    ];
    const draftWithEllipse = draftFromSplitResult({
      width: 1200,
      height: 1800,
      panels: [{ order: 1, bbox: [0, 0, 1200, 1800] }],
      bubbles: [{ panelOrder: 1, bbox: [100, 100, 200, 80], polygon: ellipsePoly }],
    });
    expect(draftWithEllipse.bubbles[0].isCaption).toBe(false);
  });
});

describe('panel cắt chéo (polygon từ BE)', () => {
  it('khung chữ nhật không sinh corners', () => {
    const draft = draftFromSplitResult({
      width: 900,
      height: 600,
      panels: [
        {
          order: 1,
          bbox: [20, 20, 400, 300],
          polygon: [
            [20, 20],
            [419, 20],
            [419, 319],
            [20, 319],
          ],
        },
      ],
      bubbles: [],
    });
    expect(draft.panels[0].corners).toBeUndefined();
  });

  it('khung hình thang giữ corners 0–1 trong hộp', () => {
    const draft = draftFromSplitResult({
      width: 900,
      height: 600,
      panels: [
        {
          order: 1,
          bbox: [20, 20, 480, 560],
          polygon: [
            [20, 20],
            [500, 20],
            [380, 580],
            [20, 580],
          ],
        },
      ],
      bubbles: [],
    });
    expect(draft.panels[0].corners).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0.75, y: 1 },
      { x: 0, y: 1 },
    ]);
  });

  it('BE cũ không gửi polygon → khung chữ nhật', () => {
    const draft = draftFromSplitResult({
      width: 900,
      height: 600,
      panels: [{ order: 1, bbox: [0, 0, 100, 100] }],
      bubbles: [],
    });
    expect(draft.panels[0].corners).toBeUndefined();
  });
});

describe('biến đổi toạ độ hai chiều image <-> page (object-fit: contain)', () => {
  it('cùng tỉ lệ: round-trip imageRectToPage <-> pageRectToImage và hộp chuẩn hoá 0..1 chính xác', () => {
    const imgRect = { x: 120, y: 180, w: 300, h: 450 };
    const pageRect = imageRectToPage(imgRect, 600, 900, 1200, 1800);
    expect(pageRect).toEqual({ x: 240, y: 360, w: 600, h: 900 });
    expect(pageRectToImage(pageRect, 600, 900, 1200, 1800)).toEqual(imgRect);

    const imgNorm = { x: 0.2, y: 0.2, w: 0.5, h: 0.5 };
    const pageNorm = imageNormalizedBoxToPage(imgNorm, 600, 900, 1200, 1800);
    expect(pageNorm.x).toBeCloseTo(0.2, 6);
    expect(pageNorm.y).toBeCloseTo(0.2, 6);
    expect(pageNorm.w).toBeCloseTo(0.5, 6);
    expect(pageNorm.h).toBeCloseTo(0.5, 6);
    const backToImg = pageNormalizedBoxToImage(pageNorm, 600, 900, 1200, 1800);
    expect(backToImg.x).toBeCloseTo(imgNorm.x, 6);
    expect(backToImg.y).toBeCloseTo(imgNorm.y, 6);
    expect(backToImg.w).toBeCloseTo(imgNorm.w, 6);
    expect(backToImg.h).toBeCloseTo(imgNorm.h, 6);
  });

  it('ảnh rộng hơn trang (letterbox trên/dưới): round-trip, giữ đúng tỉ lệ khung cắt và kẹp viền an toàn', () => {
    // Ảnh 2000x1000 trong trang 1000x1500: s = 0.5, offX = 0, offY = 500
    const imgRect = { x: 200, y: 100, w: 800, h: 400 };
    const pageRect = imageRectToPage(imgRect, 2000, 1000, 1000, 1500);
    expect(pageRect).toEqual({ x: 100, y: 550, w: 400, h: 200 });
    expect(pageRectToImage(pageRect, 2000, 1000, 1000, 1500)).toEqual(imgRect);

    // Kẹp rect lấn ra phần viền trống trên & dưới vào trong [0, 2000] x [0, 1000]
    expect(pageRectToImage({ x: 100, y: 400, w: 400, h: 700 }, 2000, 1000, 1000, 1500)).toEqual({
      x: 200,
      y: 0,
      w: 800,
      h: 1000,
    });

    // Hộp chuẩn hoá 0..1: tỉ lệ pixel cắt trên ảnh (800/400 = 2) bằng đúng tỉ lệ trên trang
    const imgBox = { x: 0.1, y: 0.1, w: 0.4, h: 0.4 };
    const pageBox = imageNormalizedBoxToPage(imgBox, 2000, 1000, 1000, 1500);
    const cropAspect = (imgBox.w * 2000) / (imgBox.h * 1000);
    const pagePanelAspect = (pageBox.w * 1000) / (pageBox.h * 1500);
    expect(pagePanelAspect).toBeCloseTo(cropAspect, 6);

    const backToImg = pageNormalizedBoxToImage(pageBox, 2000, 1000, 1000, 1500);
    expect(backToImg.x).toBeCloseTo(imgBox.x, 6);
    expect(backToImg.y).toBeCloseTo(imgBox.y, 6);
    expect(backToImg.w).toBeCloseTo(imgBox.w, 6);
    expect(backToImg.h).toBeCloseTo(imgBox.h, 6);
  });

  it('ảnh cao hơn trang (pillarbox trái/phải): round-trip, giữ đúng tỉ lệ khung cắt và kẹp viền an toàn', () => {
    // Ảnh 1000x2000 trong trang 1200x1800: s = 0.9, offX = 150, offY = 0
    const imgRect = { x: 100, y: 200, w: 400, h: 1000 };
    const pageRect = imageRectToPage(imgRect, 1000, 2000, 1200, 1800);
    expect(pageRect.x).toBeCloseTo(240, 6);
    expect(pageRect.y).toBeCloseTo(180, 6);
    expect(pageRect.w).toBeCloseTo(360, 6);
    expect(pageRect.h).toBeCloseTo(900, 6);

    const roundTrip = pageRectToImage(pageRect, 1000, 2000, 1200, 1800);
    expect(roundTrip.x).toBeCloseTo(imgRect.x, 6);
    expect(roundTrip.y).toBeCloseTo(imgRect.y, 6);
    expect(roundTrip.w).toBeCloseTo(imgRect.w, 6);
    expect(roundTrip.h).toBeCloseTo(imgRect.h, 6);

    // Kẹp rect lấn sang viền trái/phải vào [0, 1000] x [0, 2000]
    const clamped = pageRectToImage({ x: 0, y: 180, w: 1200, h: 900 }, 1000, 2000, 1200, 1800);
    expect(clamped.x).toBe(0);
    expect(clamped.y).toBeCloseTo(200, 6);
    expect(clamped.w).toBe(1000);
    expect(clamped.h).toBeCloseTo(1000, 6);

    const imgBox = { x: 0.1, y: 0.1, w: 0.4, h: 0.5 };
    const pageBox = imageNormalizedBoxToPage(imgBox, 1000, 2000, 1200, 1800);
    const cropAspect = (imgBox.w * 1000) / (imgBox.h * 2000);
    const pagePanelAspect = (pageBox.w * 1200) / (pageBox.h * 1800);
    expect(pagePanelAspect).toBeCloseTo(cropAspect, 6);

    const backToImg = pageNormalizedBoxToImage(pageBox, 1000, 2000, 1200, 1800);
    expect(backToImg.x).toBeCloseTo(imgBox.x, 6);
    expect(backToImg.y).toBeCloseTo(imgBox.y, 6);
    expect(backToImg.w).toBeCloseTo(imgBox.w, 6);
    expect(backToImg.h).toBeCloseTo(imgBox.h, 6);
  });
});
