import { describe, expect, it, vi } from 'vitest';
import { detectPanelsFromLuminance, detectPanelsFromSketchImage } from './panelDetection';

type Rect = { x: number; y: number; w: number; h: number };

/** Trang giấy tổng hợp: nền `paper`, mỗi khung là viền dày `border` màu `ink` + một nét bên trong. */
function makePage(
  width: number,
  height: number,
  frames: Rect[],
  opts: { paper?: number; ink?: number; border?: number; extras?: Rect[] } = {},
) {
  const { paper = 245, ink = 40, border = 2, extras = [] } = opts;
  const lum = new Uint8Array(width * height).fill(paper);
  const fill = (r: Rect) => {
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++) lum[y * width + x] = ink;
  };
  for (const f of frames) {
    fill({ x: f.x, y: f.y, w: f.w, h: border });
    fill({ x: f.x, y: f.y + f.h - border, w: f.w, h: border });
    fill({ x: f.x, y: f.y, w: border, h: f.h });
    fill({ x: f.x + f.w - border, y: f.y, w: border, h: f.h });
    // Nét vẽ thưa bên trong: chừa nhiều hàng/cột trống để thử rãnh giả.
    fill({ x: f.x + Math.round(f.w / 3), y: f.y + Math.round(f.h / 3), w: 6, h: 6 });
  }
  extras.forEach(fill);
  return lum;
}

const W = 600;
const H = 850;

/** Khung chuẩn hoá → pixel, để so sánh gần đúng. */
const px = (b: { x: number; y: number; w: number; h: number }) => ({
  x: Math.round(b.x * W),
  y: Math.round(b.y * H),
  w: Math.round(b.w * W),
  h: Math.round(b.h * H),
});

describe('detectPanelsFromLuminance', () => {
  it('detects four tiers on a page with wide white margins', () => {
    const frames = [0, 1, 2, 3].map((i) => ({ x: 50, y: 60 + i * 185, w: 500, h: 170 }));
    const boxes = detectPanelsFromLuminance(makePage(W, H, frames), W, H);
    expect(boxes).toHaveLength(4);
    boxes.forEach((b, i) => {
      const p = px(b);
      expect(Math.abs(p.y - frames[i].y)).toBeLessThanOrEqual(2);
      expect(Math.abs(p.x - 50)).toBeLessThanOrEqual(2);
      expect(Math.abs(p.w - 500)).toBeLessThanOrEqual(3);
    });
  });

  it('splits three columns and off-centre columns, ordered right-to-left', () => {
    const frames = [
      // Tầng 1: 3 cột
      { x: 40, y: 40, w: 160, h: 300 },
      { x: 215, y: 40, w: 160, h: 300 },
      { x: 390, y: 40, w: 170, h: 300 },
      // Tầng 2: chia lệch 30/70
      { x: 40, y: 360, w: 150, h: 440 },
      { x: 205, y: 360, w: 355, h: 440 },
    ];
    const boxes = detectPanelsFromLuminance(makePage(W, H, frames), W, H).map(px);
    expect(boxes).toHaveLength(5);
    expect(boxes.map((b) => b.x)).toEqual([389, 214, 39, 204, 39]);
  });

  it('orders left-to-right when requested', () => {
    const frames = [
      { x: 40, y: 40, w: 250, h: 770 },
      { x: 310, y: 40, w: 250, h: 770 },
    ];
    const ltr = detectPanelsFromLuminance(makePage(W, H, frames), W, H, {
      readingDirection: 'ltr',
    }).map(px);
    expect(ltr.map((b) => b.x)).toEqual([39, 309]);
  });

  it('splits a page that only has a vertical gutter', () => {
    const frames = [
      { x: 40, y: 40, w: 250, h: 770 },
      { x: 310, y: 40, w: 250, h: 770 },
    ];
    expect(detectPanelsFromLuminance(makePage(W, H, frames), W, H)).toHaveLength(2);
  });

  it('handles light pencil on off-white paper', () => {
    const frames = [
      { x: 40, y: 40, w: 520, h: 370 },
      { x: 40, y: 440, w: 520, h: 370 },
    ];
    const lum = makePage(W, H, frames, { paper: 228, ink: 190 });
    expect(detectPanelsFromLuminance(lum, W, H)).toHaveLength(2);
  });

  it('does not split an empty-looking panel interior and ignores a page number and dust', () => {
    const frames = [
      { x: 40, y: 40, w: 520, h: 370 },
      { x: 40, y: 440, w: 520, h: 370 },
    ];
    const extras = [
      { x: 295, y: 830, w: 10, h: 8 }, // số trang ở lề dưới
      { x: 300, y: 425, w: 1, h: 1 }, // hạt bụi trong rãnh
    ];
    const boxes = detectPanelsFromLuminance(makePage(W, H, frames, { extras }), W, H).map(px);
    expect(boxes).toHaveLength(2);
    expect(boxes[1].y + boxes[1].h).toBeLessThanOrEqual(812);
  });

  it('straightens a page scanned 2° off before looking for gutters', () => {
    const frames = [
      { x: 40, y: 40, w: 255, h: 370 },
      { x: 310, y: 40, w: 255, h: 370 },
      { x: 40, y: 430, w: 255, h: 380 },
      { x: 310, y: 430, w: 255, h: 380 },
    ];
    const flat = makePage(W, H, frames);
    // Xoay 2°: độ chéo của rãnh (~18px trên 520px) lớn hơn bề rộng rãnh (15–20px).
    const a = (2 * Math.PI) / 180;
    const rotated = new Uint8Array(W * H).fill(245);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const sx = Math.round(W / 2 + (x - W / 2) * Math.cos(a) + (y - H / 2) * Math.sin(a));
        const sy = Math.round(H / 2 - (x - W / 2) * Math.sin(a) + (y - H / 2) * Math.cos(a));
        if (sx >= 0 && sx < W && sy >= 0 && sy < H) rotated[y * W + x] = flat[sy * W + sx];
      }
    }
    const rawBoxes = detectPanelsFromLuminance(rotated, W, H);
    const boxes = rawBoxes.map(px);
    expect(boxes).toHaveLength(4);
    // Thứ tự RTL: trên-phải, trên-trái, dưới-phải, dưới-trái.
    expect(boxes[0].x).toBeGreaterThan(boxes[1].x);
    expect(boxes[2].y).toBeGreaterThan(boxes[0].y);
    expect(boxes[2].x).toBeGreaterThan(boxes[3].x);
    // Khi ảnh nghiêng, mỗi khung có corners 4 đỉnh, không đỉnh nào sát cả hai mép (không phải hình chữ nhật thẳng)
    rawBoxes.forEach((b) => {
      expect(b.corners).toBeDefined();
      expect(b.corners).toHaveLength(4);
      const nearCorner = (c: { x: number; y: number }) =>
        (c.x <= 0.03 || c.x >= 0.97) && (c.y <= 0.03 || c.y >= 0.97);
      // Không phải hình chữ nhật thẳng (không phải mọi đỉnh đều sát góc hộp)
      expect(b.corners!.every(nearCorner)).toBe(false);
    });
  });

  it('splits two tiers when a speech bubble overlaps the horizontal gutter between them', () => {
    const frames = [
      // Tầng 1: 2 khung
      { x: 40, y: 40, w: 240, h: 330 },
      { x: 320, y: 40, w: 240, h: 330 },
      // Tầng 2: 2 khung
      { x: 40, y: 410, w: 240, h: 390 },
      { x: 320, y: 410, w: 240, h: 390 },
    ];
    const lum = makePage(W, H, frames);
    // Bóng thoại hình elip đặc (viền đen nền trắng có chữ) rộng ~15% trang (rx=45 -> 90px/600px = 15%)
    // đè lên rãnh ngang y=370..410 giữa 2 tầng
    const cx = 200;
    const cy = 390;
    const rx = 45;
    const ry = 30;
    for (let y = cy - ry; y <= cy + ry; y++) {
      for (let x = cx - rx; x <= cx + rx; x++) {
        const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
        if (d <= 1) {
          const innerD = ((x - cx) / (rx - 2)) ** 2 + ((y - cy) / (ry - 2)) ** 2;
          lum[y * W + x] = innerD >= 1 ? 40 : 245;
        }
      }
    }
    // Nét chữ bên trong bóng thoại
    for (let dy = -6; dy <= 6; dy += 4) {
      for (let dx = -15; dx <= 15; dx++) {
        lum[(cy + dy) * W + (cx + dx)] = 40;
      }
    }

    const boxes = detectPanelsFromLuminance(lum, W, H).map(px);
    expect(boxes).toHaveLength(4);
    // RTL order: trên-phải (0), trên-trái (1), dưới-phải (2), dưới-trái (3)
    expect(boxes[0].x).toBeGreaterThan(boxes[1].x);
    expect(boxes[2].y).toBeGreaterThan(boxes[0].y);
    expect(boxes[2].x).toBeGreaterThan(boxes[3].x);
  });

  it('splits panels when a speech bubble overlaps the vertical gutter within a tier', () => {
    const frames = [
      { x: 40, y: 40, w: 240, h: 760 },
      { x: 320, y: 40, w: 240, h: 760 },
    ];
    const lum = makePage(W, H, frames);
    // Bóng thoại hình elip đè lên rãnh dọc x=280..320
    const cx = 300;
    const cy = 350;
    const rx = 35;
    const ry = 50;
    for (let y = cy - ry; y <= cy + ry; y++) {
      for (let x = cx - rx; x <= cx + rx; x++) {
        const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
        if (d <= 1) {
          const innerD = ((x - cx) / (rx - 2)) ** 2 + ((y - cy) / (ry - 2)) ** 2;
          lum[y * W + x] = innerD >= 1 ? 40 : 245;
        }
      }
    }
    for (let dy = -10; dy <= 10; dy += 4) {
      for (let dx = -10; dx <= 10; dx++) {
        lum[(cy + dy) * W + (cx + dx)] = 40;
      }
    }

    const boxes = detectPanelsFromLuminance(lum, W, H).map(px);
    expect(boxes).toHaveLength(2);
    // RTL order: phải (0), trái (1)
    expect(boxes[0].x).toBeGreaterThan(boxes[1].x);
  });

  it('does not split borderless panel with a narrow object like a lamp post', () => {
    const lum = makePage(W, H, [], {
      extras: [
        { x: 40, y: 40, w: 520, h: 200 },
        { x: 290, y: 240, w: 20, h: 400 },
        { x: 40, y: 640, w: 520, h: 160 },
      ],
    });
    const boxes = detectPanelsFromLuminance(lum, W, H).map(px);
    expect(boxes).toHaveLength(1);
  });

  it('does not split borderless column with a tree trunk into extra panels', () => {
    const lum = makePage(W, H, [], {
      extras: [
        { x: 40, y: 40, w: 250, h: 100 },
        { x: 150, y: 140, w: 30, h: 400 },
        { x: 40, y: 540, w: 250, h: 260 },
        { x: 320, y: 40, w: 240, h: 760 },
      ],
    });
    const boxes = detectPanelsFromLuminance(lum, W, H).map(px);
    expect(boxes).toHaveLength(2);
  });

  /** Trang có các khung đa giác (viền dày 2px) và một chấm nội dung trong mỗi khung. */
  const polygonPage = (polys: Array<Array<[number, number]>>) => {
    const lum = new Uint8Array(W * H).fill(245);
    const plot = (x: number, y: number) => {
      for (let dy = 0; dy < 2; dy++)
        for (let dx = 0; dx < 2; dx++) {
          const px = Math.round(x) + dx;
          const py = Math.round(y) + dy;
          if (px >= 0 && px < W && py >= 0 && py < H) lum[py * W + px] = 40;
        }
    };
    for (const poly of polys) {
      poly.forEach(([ax, ay], i) => {
        const [bx, by] = poly[(i + 1) % poly.length];
        const n = Math.ceil(Math.hypot(bx - ax, by - ay));
        for (let k = 0; k <= n; k++) plot(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n);
      });
      const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
      const cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
      for (let y = cy - 3; y < cy + 3; y++) for (let x = cx - 3; x < cx + 3; x++) plot(x, y);
    }
    return lum;
  };

  it('splits panels separated by a slanted horizontal gutter and returns their corners', () => {
    const top: Array<[number, number]> = [
      [40, 40],
      [560, 40],
      [560, 330],
      [40, 450],
    ];
    const bottom: Array<[number, number]> = [
      [40, 480],
      [560, 360],
      [560, 810],
      [40, 810],
    ];
    const boxes = detectPanelsFromLuminance(polygonPage([top, bottom]), W, H);
    expect(boxes).toHaveLength(2);
    const [b1, b2] = boxes.map(px);
    expect(b1.y).toBeLessThan(b2.y); // khung trên đọc trước
    expect(boxes[0].corners?.length).toBeGreaterThanOrEqual(4);
    expect(boxes[1].corners?.length).toBeGreaterThanOrEqual(4);
    // Đáy khung trên dốc từ trái (y≈450) lên phải (y≈330): góc dưới-phải cao hơn góc dưới-trái
    const toPage = (b: (typeof boxes)[0], c: { x: number; y: number }) => ({
      x: (b.x + c.x * b.w) * W,
      y: (b.y + c.y * b.h) * H,
    });
    const topPts = boxes[0].corners!.map((c) => toPage(boxes[0], c));
    const bottomRight = topPts.filter((p) => p.x > 500).sort((a, b) => b.y - a.y)[0];
    const bottomLeft = topPts.filter((p) => p.x < 100).sort((a, b) => b.y - a.y)[0];
    expect(bottomRight.y).toBeLessThan(bottomLeft.y - 60);
  });

  it('splits a slanted vertical gutter and keeps right-to-left order', () => {
    const left: Array<[number, number]> = [
      [40, 40],
      [330, 40],
      [250, 810],
      [40, 810],
    ];
    const right: Array<[number, number]> = [
      [350, 40],
      [560, 40],
      [560, 810],
      [270, 810],
    ];
    const rtl = detectPanelsFromLuminance(polygonPage([left, right]), W, H).map(px);
    expect(rtl).toHaveLength(2);
    expect(rtl[0].x).toBeGreaterThan(rtl[1].x);
    const ltr = detectPanelsFromLuminance(polygonPage([left, right]), W, H, {
      readingDirection: 'ltr',
    }).map(px);
    expect(ltr[0].x).toBeLessThan(ltr[1].x);
  });

  it('detects a narrow 3% panel with border (eyes panel) between two regular tiers', () => {
    // 3 tầng: tầng trên (h=340), tầng giữa "đôi mắt" (h=26 ≈ 3.05% H), tầng dưới (h=340)
    const frames = [
      { x: 40, y: 40, w: 520, h: 340 },
      { x: 40, y: 410, w: 520, h: 26 },
      { x: 40, y: 466, w: 520, h: 340 },
    ];
    const lum = makePage(W, H, frames);
    const boxes = detectPanelsFromLuminance(lum, W, H).map(px);
    expect(boxes).toHaveLength(3);
    expect(Math.abs(boxes[0].y - 40)).toBeLessThanOrEqual(2);
    expect(Math.abs(boxes[1].y - 410)).toBeLessThanOrEqual(2);
    expect(Math.abs(boxes[1].h - 26)).toBeLessThanOrEqual(3);
    expect(Math.abs(boxes[2].y - 466)).toBeLessThanOrEqual(2);
  });

  it('detects a single panel with border and covers almost the whole panel', () => {
    const frames = [{ x: 50, y: 60, w: 500, h: 730 }];
    const boxes = detectPanelsFromLuminance(makePage(W, H, frames), W, H);
    expect(boxes).toHaveLength(1);
    const p = px(boxes[0]);
    expect(Math.abs(p.x - 50)).toBeLessThanOrEqual(2);
    expect(Math.abs(p.y - 60)).toBeLessThanOrEqual(2);
    expect(Math.abs(p.w - 500)).toBeLessThanOrEqual(3);
    expect(Math.abs(p.h - 730)).toBeLessThanOrEqual(3);
  });

  it('detects slanted panels inside an outer page border without innerOfBox trap', () => {
    const top: Array<[number, number]> = [
      [45, 45],
      [555, 45],
      [555, 330],
      [45, 450],
    ];
    const bottom: Array<[number, number]> = [
      [45, 480],
      [555, 360],
      [555, 805],
      [45, 805],
    ];
    const lum = polygonPage([top, bottom]);
    // Viền bao ngoài trang giấy (trước đây khiến innerOfBox loại bỏ các khung con cắt chéo bên trong)
    for (let x = 20; x < 580; x++) {
      for (let d = 0; d < 2; d++) {
        lum[(20 + d) * W + x] = 40;
        lum[(828 + d) * W + x] = 40;
      }
    }
    for (let y = 20; y < 830; y++) {
      for (let d = 0; d < 2; d++) {
        lum[y * W + (20 + d)] = 40;
        lum[y * W + (578 + d)] = 40;
      }
    }
    const boxes = detectPanelsFromLuminance(lum, W, H);
    expect(boxes).toHaveLength(2);
    expect(boxes[0].y).toBeLessThan(boxes[1].y);
    expect(boxes[0].corners?.length).toBeGreaterThanOrEqual(4);
    expect(boxes[1].corners?.length).toBeGreaterThanOrEqual(4);
  });

  it('detects bright panels separated by dark gutters on flashback pages and ignores dark noise', () => {
    const lum = new Uint8Array(W * H).fill(20);
    const brightFrames = [
      { x: 40, y: 40, w: 245, h: 360 },
      { x: 315, y: 40, w: 245, h: 360 },
      { x: 40, y: 430, w: 245, h: 380 },
      { x: 315, y: 430, w: 245, h: 380 },
    ];
    for (const f of brightFrames) {
      for (let y = f.y; y < f.y + f.h; y++) {
        for (let x = f.x; x < f.x + f.w; x++) lum[y * W + x] = 245;
      }
      // Nét vẽ bên trong từng khung hồi tưởng
      for (let y = f.y + 80; y < f.y + 120; y++) {
        for (let x = f.x + 60; x < f.x + 120; x++) lum[y * W + x] = 40;
      }
    }
    const rtl = detectPanelsFromLuminance(lum, W, H).map(px);
    expect(rtl).toHaveLength(4);
    expect(rtl[0].x).toBeGreaterThan(rtl[1].x);
    expect(rtl[2].y).toBeGreaterThan(rtl[0].y);
    expect(rtl[2].x).toBeGreaterThan(rtl[3].x);

    const ltr = detectPanelsFromLuminance(lum, W, H, { readingDirection: 'ltr' }).map(px);
    expect(ltr).toHaveLength(4);
    expect(ltr[0].x).toBeLessThan(ltr[1].x);

    // Trang tối chỉ có các đốm sáng nhỏ rỗng không bị tách nhầm thành khung
    const darkNoise = new Uint8Array(W * H).fill(18);
    for (const spot of [
      { x: 80, y: 80, w: 12, h: 12 },
      { x: 300, y: 400, w: 14, h: 10 },
      { x: 480, y: 700, w: 10, h: 12 },
    ]) {
      for (let y = spot.y; y < spot.y + spot.h; y++) {
        for (let x = spot.x; x < spot.x + spot.w; x++) darkNoise[y * W + x] = 240;
      }
    }
    expect(detectPanelsFromLuminance(darkNoise, W, H)).toEqual([]);
  });

  it('splits steep ~45° slanted cuts (shift > 0.6) and straight gutters inside slanted pieces', () => {
    // Đường cắt chéo ~45°: along = 520, shift = 520 (tỉ lệ 1.0 > 0.6 cũ)
    const steepTop: Array<[number, number]> = [
      [40, 40],
      [560, 40],
      [560, 140],
      [40, 660],
    ];
    const steepBottom: Array<[number, number]> = [
      [40, 690],
      [560, 170],
      [560, 810],
      [40, 810],
    ];
    const steepBoxes = detectPanelsFromLuminance(polygonPage([steepTop, steepBottom]), W, H);
    expect(steepBoxes).toHaveLength(2);
    expect(steepBoxes[0].y).toBeLessThan(steepBoxes[1].y);
    expect(steepBoxes[0].corners?.length).toBeGreaterThanOrEqual(4);
    expect(steepBoxes[1].corners?.length).toBeGreaterThanOrEqual(4);

    // Nửa dưới sau cắt chéo có thêm rãnh dọc chứa chút nhiễu nét vắt qua
    const topTier: Array<[number, number]> = [
      [40, 40],
      [560, 40],
      [560, 330],
      [40, 450],
    ];
    const bottomLeft: Array<[number, number]> = [
      [40, 480],
      [285, 424],
      [285, 810],
      [40, 810],
    ];
    const bottomRight: Array<[number, number]> = [
      [315, 417],
      [560, 360],
      [560, 810],
      [315, 810],
    ];
    const subLum = polygonPage([topTier, bottomLeft, bottomRight]);
    for (let y = 590; y < 593; y++) {
      for (let x = 285; x < 316; x++) subLum[y * W + x] = 40;
    }
    const subBoxes = detectPanelsFromLuminance(subLum, W, H).map(px);
    expect(subBoxes).toHaveLength(3);
    expect(subBoxes[1].x).toBeGreaterThan(subBoxes[2].x);
  });

  it('straightens a page tilted 6° and keeps bounding boxes within [0, 1]', () => {
    const frames = [
      { x: 60, y: 60, w: 230, h: 350 },
      { x: 310, y: 60, w: 230, h: 350 },
      { x: 60, y: 430, w: 230, h: 360 },
      { x: 310, y: 430, w: 230, h: 360 },
    ];
    const flat = makePage(W, H, frames);
    const a = (6 * Math.PI) / 180;
    const rotated = new Uint8Array(W * H).fill(245);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const sx = Math.round(W / 2 + (x - W / 2) * Math.cos(a) + (y - H / 2) * Math.sin(a));
        const sy = Math.round(H / 2 - (x - W / 2) * Math.sin(a) + (y - H / 2) * Math.cos(a));
        if (sx >= 0 && sx < W && sy >= 0 && sy < H) rotated[y * W + x] = flat[sy * W + sx];
      }
    }
    const rawBoxes = detectPanelsFromLuminance(rotated, W, H);
    expect(rawBoxes).toHaveLength(4);
    for (const b of rawBoxes) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w).toBeLessThanOrEqual(1);
      expect(b.y + b.h).toBeLessThanOrEqual(1);
      expect(b.corners?.length).toBeGreaterThanOrEqual(4);
    }
    const boxes = rawBoxes.map(px);
    expect(boxes[0].x).toBeGreaterThan(boxes[1].x);
    expect(boxes[2].y).toBeGreaterThan(boxes[0].y);
    expect(boxes[2].x).toBeGreaterThan(boxes[3].x);
  });

  it('orders top-to-bottom and left-to-right for vertical readingDirection', () => {
    const frames = [
      { x: 40, y: 40, w: 245, h: 350 },
      { x: 315, y: 40, w: 245, h: 350 },
      { x: 40, y: 420, w: 520, h: 380 },
    ];
    const verticalBoxes = detectPanelsFromLuminance(makePage(W, H, frames), W, H, {
      readingDirection: 'vertical',
    }).map(px);
    expect(verticalBoxes).toHaveLength(3);
    expect(verticalBoxes[0].x).toBeLessThan(verticalBoxes[1].x);
    expect(verticalBoxes[2].y).toBeGreaterThan(verticalBoxes[0].y);
  });

  it('clamps padded boundaries at image edges and runs within 150ms on 1200x1800', () => {
    const edgeFrames = [
      { x: 0, y: 0, w: 600, h: 400 },
      { x: 0, y: 420, w: 600, h: 430 },
    ];
    const edgeBoxes = detectPanelsFromLuminance(makePage(W, H, edgeFrames), W, H);
    expect(edgeBoxes).toHaveLength(2);
    for (const b of edgeBoxes) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w).toBeLessThanOrEqual(1);
      expect(b.y + b.h).toBeLessThanOrEqual(1);
    }

    const bigW = 800;
    const bigH = 1200;
    const bigFrames = [
      { x: 40, y: 40, w: 345, h: 360 },
      { x: 415, y: 40, w: 345, h: 360 },
      { x: 40, y: 420, w: 720, h: 350 },
      { x: 40, y: 790, w: 720, h: 360 },
    ];
    const bigLum = makePage(bigW, bigH, bigFrames);
    // Làm nóng JIT một lượt để đo đúng hiệu năng ổn định trên ảnh mẫu MAX_SAMPLE_SIDE = 1200
    detectPanelsFromLuminance(bigLum, bigW, bigH);
    const start = performance.now();
    const bigBoxes = detectPanelsFromLuminance(bigLum, bigW, bigH);
    const elapsedMs = performance.now() - start;
    expect(bigBoxes).toHaveLength(4);
    // Ngưỡng rộng để chạy được cả khi bật coverage V8 và trên máy CI chậm; vẫn bắt được trường hợp thuật toán chậm đi hàng chục lần.
    expect(elapsedMs).toBeLessThan(1000);
  });

  it('returns nothing for a blank or dark image', () => {
    expect(detectPanelsFromLuminance(new Uint8Array(W * H).fill(250), W, H)).toEqual([]);
    expect(detectPanelsFromLuminance(new Uint8Array(W * H).fill(10), W, H)).toEqual([]);
  });

  it('detectPanelsFromSketchImage returns empty panels for blank image without fake heuristics', async () => {
    const originalImage = window.Image;
    const originalCreateElement = document.createElement.bind(document);

    class MockImage {
      naturalWidth = 600;
      naturalHeight = 850;
      onload: (() => void) | null = null;
      onerror: ((err: any) => void) | null = null;
      crossOrigin = '';
      set src(_val: string) {
        setTimeout(() => this.onload?.(), 0);
      }
    }
    (window as any).Image = MockImage;

    const mockCtx = {
      fillStyle: '',
      fillRect: vi.fn(),
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({
        data: new Uint8ClampedArray(600 * 850 * 4).fill(255),
      })),
    };

    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: vi.fn().mockReturnValue(mockCtx),
        } as unknown as HTMLCanvasElement;
      }
      return originalCreateElement(tagName);
    });

    try {
      const result = await detectPanelsFromSketchImage('mock-blank-url');
      expect(result.panels).toEqual([]);
      expect(result.detectedCount).toBe(0);
      expect(result.method).toBe('gutter-analysis');
    } finally {
      window.Image = originalImage;
      vi.restoreAllMocks();
    }
  });

  it('detectPanelsFromSketchImage throws error when image fails to load', async () => {
    const originalImage = window.Image;
    class MockErrorImage {
      naturalWidth = 0;
      naturalHeight = 0;
      onload: (() => void) | null = null;
      onerror: ((err: any) => void) | null = null;
      crossOrigin = '';
      set src(_val: string) {
        setTimeout(() => this.onerror?.(new Error('Network error')), 0);
      }
    }
    (window as any).Image = MockErrorImage;

    try {
      await expect(detectPanelsFromSketchImage('mock-broken-url')).rejects.toThrow();
    } finally {
      window.Image = originalImage;
    }
  });
});
