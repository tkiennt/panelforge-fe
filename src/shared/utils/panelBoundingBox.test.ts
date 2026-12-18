import { describe, it, expect } from 'vitest';
import { parseBoundingBox, buildBoundingBoxJson, parseStrictBoundingBox } from './panelBoundingBox';

describe('panelBoundingBox utility', () => {
  it('phân giải toạ độ chuẩn hoá 0–1 khi có coordinateSpace: "page-normalized"', () => {
    const json = JSON.stringify({
      x: 0.1,
      y: 0.2,
      w: 0.8,
      h: 0.35,
      coordinateSpace: 'page-normalized',
    });
    const parsed = parseBoundingBox(json, 1200, 1800);

    expect(parsed.percentX).toBeCloseTo(10);
    expect(parsed.percentY).toBeCloseTo(20);
    expect(parsed.percentW).toBeCloseTo(80);
    expect(parsed.percentH).toBeCloseTo(35);
    expect(parsed.pixelX).toBe(120);
    expect(parsed.pixelY).toBe(360);
    expect(parsed.pixelW).toBe(960);
    expect(parsed.pixelH).toBe(630);
  });

  it('phân giải toạ độ chuẩn hoá 0–1 khi mọi giá trị <= 1 dù không có coordinateSpace', () => {
    const json = JSON.stringify({
      x: 0.05,
      y: 0.1,
      w: 0.9,
      h: 0.4,
    });
    const parsed = parseBoundingBox(json, 1200, 1800);

    expect(parsed.percentX).toBeCloseTo(5);
    expect(parsed.percentY).toBeCloseTo(10);
    expect(parsed.percentW).toBeCloseTo(90);
    expect(parsed.percentH).toBeCloseTo(40);
    expect(parsed.pixelX).toBe(60);
    expect(parsed.pixelY).toBe(180);
    expect(parsed.pixelW).toBe(1080);
    expect(parsed.pixelH).toBe(720);
  });

  it('phân giải toạ độ pixel thực tế (unit: "px" hoặc width > 100)', () => {
    const json = JSON.stringify({
      x: 120,
      y: 180,
      width: 960,
      height: 630,
      unit: 'px',
    });
    const parsed = parseBoundingBox(json, 1200, 1800);

    expect(parsed.pixelX).toBe(120);
    expect(parsed.pixelY).toBe(180);
    expect(parsed.pixelW).toBe(960);
    expect(parsed.pixelH).toBe(630);
    expect(parsed.percentX).toBeCloseTo(10);
    expect(parsed.percentY).toBeCloseTo(10);
    expect(parsed.percentW).toBeCloseTo(80);
    expect(parsed.percentH).toBeCloseTo(35);
  });

  it('phân giải toạ độ phần trăm 0–100 kiểu cũ', () => {
    const json = JSON.stringify({
      x: 15,
      y: 25,
      w: 70,
      h: 50,
    });
    const parsed = parseBoundingBox(json, 1200, 1800);

    expect(parsed.percentX).toBe(15);
    expect(parsed.percentY).toBe(25);
    expect(parsed.percentW).toBe(70);
    expect(parsed.percentH).toBe(50);
    expect(parsed.pixelX).toBe(180);
    expect(parsed.pixelY).toBe(450);
    expect(parsed.pixelW).toBe(840);
    expect(parsed.pixelH).toBe(900);
  });

  it('xây dựng JSON bounding box với đầy đủ cả pixel và normalized', () => {
    const built = buildBoundingBoxJson(10, 20, 80, 35, 1200, 1800);
    const parsed = JSON.parse(built);

    expect(parsed.unit).toBe('px');
    expect(parsed.width).toBe(960);
    expect(parsed.height).toBe(630);
    expect(parsed.normalized.x).toBe(0.1);
    expect(parsed.normalized.w).toBe(0.8);
  });
});

describe('parseStrictBoundingBox', () => {
  it('đọc unit: "px" theo khổ trang truyền vào hoặc pageWidthPx/pageHeightPx trong JSON', () => {
    const withPassedDims = parseStrictBoundingBox(
      JSON.stringify({ x: 120, y: 180, width: 960, height: 630, unit: 'px' }),
      1200,
      1800,
    );
    expect(withPassedDims).toEqual({
      ok: true,
      box: { x: 0.1, y: 0.1, w: 0.8, h: 0.35 },
    });

    const withJsonDims = parseStrictBoundingBox(
      JSON.stringify({
        x: 240,
        y: 360,
        w: 1920,
        h: 1260,
        unit: 'px',
        pageWidthPx: 2400,
        pageHeightPx: 3600,
      }),
      1200,
      1800,
    );
    expect(withJsonDims).toEqual({
      ok: true,
      box: { x: 0.1, y: 0.1, w: 0.8, h: 0.35 },
    });
  });

  it('đọc unit: "%" và unit: "percent" về toạ độ 0–1', () => {
    const pctSymbol = parseStrictBoundingBox(
      JSON.stringify({ x: 10, y: 20, w: 40, h: 30, unit: '%' }),
      1200,
      1800,
    );
    expect(pctSymbol).toEqual({
      ok: true,
      box: { x: 0.1, y: 0.2, w: 0.4, h: 0.3 },
    });

    const pctWord = parseStrictBoundingBox(
      JSON.stringify({ x: 15, y: 25, width: 70, height: 50, unit: 'percent' }),
      1200,
      1800,
    );
    expect(pctWord).toEqual({
      ok: true,
      box: { x: 0.15, y: 0.25, w: 0.7, h: 0.5 },
    });
  });

  it('đọc coordinateSpace: "page-normalized" ở gốc và normalized lồng', () => {
    const rootNorm = parseStrictBoundingBox(
      JSON.stringify({ x: 0.1, y: 0.2, w: 0.5, h: 0.3, coordinateSpace: 'page-normalized' }),
      1200,
      1800,
    );
    expect(rootNorm).toEqual({
      ok: true,
      box: { x: 0.1, y: 0.2, w: 0.5, h: 0.3 },
    });

    const nestedPage = parseStrictBoundingBox(
      JSON.stringify({
        normalized: { x: 0.05, y: 0.1, w: 0.9, h: 0.4, coordinateSpace: 'page' },
      }),
      1200,
      1800,
    );
    expect(nestedPage).toEqual({
      ok: true,
      box: { x: 0.05, y: 0.1, w: 0.9, h: 0.4 },
    });

    const nestedPageNorm = parseStrictBoundingBox(
      JSON.stringify({
        normalized: {
          x: 0.05,
          y: 0.1,
          width: 0.9,
          height: 0.4,
          coordinateSpace: 'page-normalized',
        },
      }),
      1200,
      1800,
    );
    expect(nestedPageNorm).toEqual({
      ok: true,
      box: { x: 0.05, y: 0.1, w: 0.9, h: 0.4 },
    });
  });

  it('khi có cả px ở gốc và normalized: khớp <= 1.5 px thì dùng normalized, lệch > 1.5 px thì PANEL_UNIT_AMBIGUOUS', () => {
    const built = buildBoundingBoxJson(10, 20, 80, 35, 1200, 1800);
    expect(parseStrictBoundingBox(built, 1200, 1800)).toEqual({
      ok: true,
      box: { x: 0.1, y: 0.2, w: 0.8, h: 0.35 },
    });

    // Lệch đúng 1 px trên từng cạnh (<= 1.5 px): chấp nhận và trả về normalized
    const withinTolerance = parseStrictBoundingBox(
      JSON.stringify({
        x: 121,
        y: 360,
        width: 960,
        height: 630,
        unit: 'px',
        normalized: { x: 0.1, y: 0.2, w: 0.8, h: 0.35, coordinateSpace: 'page' },
      }),
      1200,
      1800,
    );
    expect(withinTolerance).toEqual({
      ok: true,
      box: { x: 0.1, y: 0.2, w: 0.8, h: 0.35 },
    });

    // Trái lệch +1 px, rộng lệch +1 px => cạnh phải lệch 2 px (> 1.5 px)
    const rightEdgeExceeds = parseStrictBoundingBox(
      JSON.stringify({
        x: 121,
        y: 360,
        width: 961,
        height: 630,
        unit: 'px',
        normalized: { x: 0.1, y: 0.2, w: 0.8, h: 0.35, coordinateSpace: 'page' },
      }),
      1200,
      1800,
    );
    expect(rightEdgeExceeds).toEqual({ ok: false, code: 'PANEL_UNIT_AMBIGUOUS' });
  });

  it('ưu tiên width/height hơn w/h khi có cả hai', () => {
    const preferWidthHeight = parseStrictBoundingBox(
      JSON.stringify({
        x: 10,
        y: 20,
        w: 10,
        h: 10,
        width: 40,
        height: 30,
        unit: '%',
      }),
      1200,
      1800,
    );
    expect(preferWidthHeight).toEqual({
      ok: true,
      box: { x: 0.1, y: 0.2, w: 0.4, h: 0.3 },
    });

    const widthZeroWins = parseStrictBoundingBox(
      JSON.stringify({
        x: 10,
        y: 20,
        w: 40,
        h: 30,
        width: 0,
        height: 30,
        unit: '%',
      }),
      1200,
      1800,
    );
    expect(widthZeroWins).toEqual({ ok: false, code: 'PANEL_ZERO_AREA' });
  });

  it('từ chối dữ liệu hỏng, thiếu cạnh, âm hoặc vượt khoảng với PANEL_BOX_INVALID', () => {
    expect(parseStrictBoundingBox(null, 1200, 1800)).toEqual({
      ok: false,
      code: 'PANEL_BOX_INVALID',
    });
    expect(parseStrictBoundingBox('   ', 1200, 1800)).toEqual({
      ok: false,
      code: 'PANEL_BOX_INVALID',
    });
    expect(parseStrictBoundingBox('{bad-json', 1200, 1800)).toEqual({
      ok: false,
      code: 'PANEL_BOX_INVALID',
    });
    expect(parseStrictBoundingBox('[]', 1200, 1800)).toEqual({
      ok: false,
      code: 'PANEL_BOX_INVALID',
    });
    expect(
      parseStrictBoundingBox(JSON.stringify({ x: 10, y: 20, w: 30, unit: '%' }), 1200, 1800),
    ).toEqual({ ok: false, code: 'PANEL_BOX_INVALID' });
    expect(
      parseStrictBoundingBox(
        JSON.stringify({ x: 10, y: 20, w: '30', h: 40, unit: '%' }),
        1200,
        1800,
      ),
    ).toEqual({ ok: false, code: 'PANEL_BOX_INVALID' });
    expect(
      parseStrictBoundingBox(JSON.stringify({ x: 10, y: 10, w: -5, h: 20, unit: '%' }), 1200, 1800),
    ).toEqual({ ok: false, code: 'PANEL_BOX_INVALID' });
    expect(
      parseStrictBoundingBox(JSON.stringify({ x: 60, y: 10, w: 50, h: 20, unit: '%' }), 1200, 1800),
    ).toEqual({ ok: false, code: 'PANEL_BOX_INVALID' });
    expect(
      parseStrictBoundingBox(
        JSON.stringify({ x: 0.5, y: 0.1, w: 0.6, h: 0.2, coordinateSpace: 'page-normalized' }),
        1200,
        1800,
      ),
    ).toEqual({ ok: false, code: 'PANEL_BOX_INVALID' });
    expect(
      parseStrictBoundingBox(
        JSON.stringify({ x: 100, y: 100, width: 1200, height: 200, unit: 'px' }),
        1200,
        1800,
      ),
    ).toEqual({ ok: false, code: 'PANEL_BOX_INVALID' });
    expect(
      parseStrictBoundingBox(JSON.stringify({ x: 10, y: 10, w: 40, h: 30, unit: '%' }), 0, 1800),
    ).toEqual({ ok: false, code: 'PANEL_BOX_INVALID' });
    expect(
      parseStrictBoundingBox(
        JSON.stringify({ x: 10, y: 10, w: 40, h: 30, unit: 'px', pageWidthPx: -10 }),
        1200,
        1800,
      ),
    ).toEqual({ ok: false, code: 'PANEL_BOX_INVALID' });
  });

  it('từ chối dữ liệu thiếu nhãn hoặc nhãn trái nhau với PANEL_UNIT_AMBIGUOUS', () => {
    expect(
      parseStrictBoundingBox(JSON.stringify({ x: 10, y: 10, w: 40, h: 30 }), 1200, 1800),
    ).toEqual({ ok: false, code: 'PANEL_UNIT_AMBIGUOUS' });

    expect(
      parseStrictBoundingBox(JSON.stringify({ x: 0.1, y: 0.1, w: 0.4, h: 0.3 }), 1200, 1800),
    ).toEqual({ ok: false, code: 'PANEL_UNIT_AMBIGUOUS' });

    expect(
      parseStrictBoundingBox(
        JSON.stringify({
          x: 120,
          y: 180,
          w: 960,
          h: 630,
          unit: 'px',
          coordinateSpace: 'page-normalized',
        }),
        1200,
        1800,
      ),
    ).toEqual({ ok: false, code: 'PANEL_UNIT_AMBIGUOUS' });

    expect(
      parseStrictBoundingBox(
        JSON.stringify({
          x: 10,
          y: 10,
          w: 40,
          h: 30,
          unit: '%',
          coordinateSpace: 'page-normalized',
        }),
        1200,
        1800,
      ),
    ).toEqual({ ok: false, code: 'PANEL_UNIT_AMBIGUOUS' });

    expect(
      parseStrictBoundingBox(
        JSON.stringify({ x: 10, y: 10, w: 40, h: 30, unit: 'pt' }),
        1200,
        1800,
      ),
    ).toEqual({ ok: false, code: 'PANEL_UNIT_AMBIGUOUS' });

    expect(
      parseStrictBoundingBox(
        JSON.stringify({ normalized: { x: 0.1, y: 0.1, w: 0.4, h: 0.3 } }),
        1200,
        1800,
      ),
    ).toEqual({ ok: false, code: 'PANEL_UNIT_AMBIGUOUS' });

    expect(
      parseStrictBoundingBox(
        JSON.stringify({
          normalized: { x: 0.1, y: 0.1, w: 0.4, h: 0.3, coordinateSpace: 'panel' },
        }),
        1200,
        1800,
      ),
    ).toEqual({ ok: false, code: 'PANEL_UNIT_AMBIGUOUS' });
  });

  it('kiểm tra ZERO_AREA, NOT_RECTANGULAR, BORDERLESS và khung tràn lề không-borderless hợp lệ', () => {
    expect(
      parseStrictBoundingBox(
        JSON.stringify({ x: 0.1, y: 0.1, w: 0, h: 0.3, coordinateSpace: 'page-normalized' }),
        1200,
        1800,
      ),
    ).toEqual({ ok: false, code: 'PANEL_ZERO_AREA' });

    expect(
      parseStrictBoundingBox(
        JSON.stringify({
          x: 0.1,
          y: 0.1,
          w: 0.4,
          h: 0.3,
          coordinateSpace: 'page-normalized',
          corners: [
            { x: 0, y: 0 },
            { x: 1, y: 0.1 },
            { x: 1, y: 1 },
            { x: 0, y: 0.9 },
          ],
        }),
        1200,
        1800,
      ),
    ).toEqual({ ok: false, code: 'PANEL_NOT_RECTANGULAR' });

    expect(
      parseStrictBoundingBox(
        JSON.stringify({
          x: 0.1,
          y: 0.1,
          w: 0.4,
          h: 0.3,
          coordinateSpace: 'page-normalized',
          corners: [],
          borderless: false,
        }),
        1200,
        1800,
      ),
    ).toEqual({ ok: true, box: { x: 0.1, y: 0.1, w: 0.4, h: 0.3 } });

    expect(
      parseStrictBoundingBox(
        JSON.stringify({
          x: 0.1,
          y: 0.1,
          w: 0.4,
          h: 0.3,
          coordinateSpace: 'page-normalized',
          borderless: true,
        }),
        1200,
        1800,
      ),
    ).toEqual({ ok: false, code: 'PANEL_BORDERLESS' });

    expect(
      parseStrictBoundingBox(
        JSON.stringify({
          x: 0,
          y: 0,
          w: 1,
          h: 1,
          coordinateSpace: 'page-normalized',
        }),
        1200,
        1800,
      ),
    ).toEqual({ ok: true, box: { x: 0, y: 0, w: 1, h: 1 } });
  });

  it('giữ đúng thứ tự ưu tiên lỗi: INVALID > AMBIGUOUS > ZERO_AREA > NOT_RECTANGULAR > BORDERLESS', () => {
    // Âm + thiếu nhãn -> INVALID thắng AMBIGUOUS
    expect(
      parseStrictBoundingBox(JSON.stringify({ x: 0.1, y: 0.1, w: -0.2, h: 0.3 }), 1200, 1800),
    ).toEqual({ ok: false, code: 'PANEL_BOX_INVALID' });

    // Thiếu nhãn + diện tích 0 + corners + borderless -> AMBIGUOUS thắng
    expect(
      parseStrictBoundingBox(
        JSON.stringify({
          x: 10,
          y: 10,
          w: 0,
          h: 30,
          corners: [{ x: 0, y: 0 }],
          borderless: true,
        }),
        1200,
        1800,
      ),
    ).toEqual({ ok: false, code: 'PANEL_UNIT_AMBIGUOUS' });

    // Nhãn hợp lệ + diện tích 0 + corners + borderless -> ZERO_AREA thắng
    expect(
      parseStrictBoundingBox(
        JSON.stringify({
          x: 10,
          y: 10,
          w: 0,
          h: 30,
          unit: '%',
          corners: [{ x: 0, y: 0 }],
          borderless: true,
        }),
        1200,
        1800,
      ),
    ).toEqual({ ok: false, code: 'PANEL_ZERO_AREA' });

    // Nhãn hợp lệ + diện tích > 0 + corners + borderless -> NOT_RECTANGULAR thắng BORDERLESS
    expect(
      parseStrictBoundingBox(
        JSON.stringify({
          x: 10,
          y: 10,
          w: 40,
          h: 30,
          unit: '%',
          corners: [{ x: 0, y: 0 }],
          borderless: true,
        }),
        1200,
        1800,
      ),
    ).toEqual({ ok: false, code: 'PANEL_NOT_RECTANGULAR' });
  });
});
