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
  it.each([
    [
      'px với pageWidthPx/pageHeightPx trong JSON',
      '{"unit":"px","x":200,"y":50,"width":600,"height":150,"pageWidthPx":2000,"pageHeightPx":500}',
    ],
    [
      'coordinateSpace: "page-normalized"',
      '{"coordinateSpace":"page-normalized","x":0.1,"y":0.1,"w":0.3,"h":0.3}',
    ],
    ['unit: "%" với corners rỗng', '{"unit":"%","x":10,"y":10,"w":30,"h":30,"corners":[]}'],
    ['unit: "percent" với width/height', '{"unit":"percent","x":10,"y":10,"width":30,"height":30}'],
    [
      'normalized lồng với coordinateSpace: "page-normalized"',
      '{"normalized":{"coordinateSpace":"page-normalized","x":0.1,"y":0.1,"w":0.3,"h":0.3}}',
    ],
    [
      'px ở gốc kèm normalized lệch đúng 1.5 px',
      '{"x":101.5,"y":100,"width":300,"height":300,"unit":"px","pageWidthPx":1000,"pageHeightPx":1000,"normalized":{"coordinateSpace":"page","x":0.1,"y":0.1,"w":0.3,"h":0.3},"corners":null,"borderless":false}',
    ],
  ])('trả về ok cho ca BE chuẩn: %s', (_label, json) => {
    expect(parseStrictBoundingBox(json, 1000, 1000)).toEqual({
      ok: true,
      box: { x: 0.1, y: 0.1, w: 0.3, h: 0.3 },
    });
  });

  it.each([
    ['{', 'PANEL_BOX_INVALID'],
    ['null', 'PANEL_BOX_INVALID'],
    ['{}', 'PANEL_BOX_INVALID'],
    ['{"x":100,"y":100,"width":300,"unit":"px"}', 'PANEL_BOX_INVALID'],
    ['{"x":1e500,"y":100,"width":300,"height":300,"unit":"px"}', 'PANEL_BOX_INVALID'],
    ['{"x":100,"y":100,"w":300,"h":300,"unit":"px","pageHeightPx":0}', 'PANEL_BOX_INVALID'],
    ['{"x":100,"y":100,"w":-1,"h":300,"unit":"px"}', 'PANEL_BOX_INVALID'],
    ['{"x":100,"y":100,"w":300,"h":300,"unit":"px","corners":{}}', 'PANEL_BOX_INVALID'],
    ['{"x":100,"y":100,"w":300,"h":300,"unit":"px","borderless":"true"}', 'PANEL_BOX_INVALID'],
    ['{"normalized":{"coordinateSpace":"page","x":0.1,"y":0.1,"w":0.3}}', 'PANEL_BOX_INVALID'],
    ['{"x":0,"y":0,"w":101,"h":50,"unit":"%"}', 'PANEL_BOX_INVALID'],
    ['{"x":0,"y":0,"w":2,"h":1,"coordinateSpace":"page-normalized"}', 'PANEL_BOX_INVALID'],
    ['{"normalized":{"x":0,"y":0,"w":20,"h":30,"coordinateSpace":"page"}}', 'PANEL_BOX_INVALID'],
    ['{"x":0,"y":0,"width":100,"height":100}', 'PANEL_UNIT_AMBIGUOUS'],
    ['{"x":0.1,"y":0.1,"w":0.3,"h":0.3}', 'PANEL_UNIT_AMBIGUOUS'],
    ['{"normalized":{"x":0.1,"y":0.1,"w":0.3,"h":0.3}}', 'PANEL_UNIT_AMBIGUOUS'],
    [
      '{"unit":"px","x":100,"y":100,"w":300,"h":300,"coordinateSpace":"page-normalized"}',
      'PANEL_UNIT_AMBIGUOUS',
    ],
    [
      '{"unit":"px","x":101,"y":100,"w":301,"h":300,"normalized":{"coordinateSpace":"page","x":0.1,"y":0.1,"w":0.3,"h":0.3}}',
      'PANEL_UNIT_AMBIGUOUS',
    ],
    ['{"unit":"px","x":100,"y":100,"w":0,"h":300}', 'PANEL_ZERO_AREA'],
    [
      '{"unit":"px","x":100,"y":100,"w":300,"h":0,"normalized":{"coordinateSpace":"page","x":0.1,"y":0.1,"w":0.3,"h":0.001}}',
      'PANEL_ZERO_AREA',
    ],
    [
      '{"unit":"px","x":100,"y":100,"w":300,"h":300,"corners":[{"x":1,"y":2}]}',
      'PANEL_NOT_RECTANGULAR',
    ],
    ['{"unit":"px","x":0,"y":0,"w":1000,"h":1000,"borderless":true}', 'PANEL_BORDERLESS'],
  ] as const)('trả về mã lỗi %s khớp BE cho %s', (json, expectedCode) => {
    expect(parseStrictBoundingBox(json, 1000, 1000)).toEqual({
      ok: false,
      code: expectedCode,
    });
  });

  it('cho phép khung tràn khỏi trang với px (x âm hoặc x + width vượt khổ) để BE kiểm tra mép trang', () => {
    expect(
      parseStrictBoundingBox('{"unit":"px","x":-5,"y":10,"width":200,"height":200}', 1000, 1000),
    ).toEqual({
      ok: true,
      box: { x: -0.005, y: 0.01, w: 0.2, h: 0.2 },
    });

    expect(
      parseStrictBoundingBox('{"unit":"px","x":800,"y":100,"width":300,"height":200}', 1000, 1000),
    ).toEqual({
      ok: true,
      box: { x: 0.8, y: 0.1, w: 0.3, h: 0.2 },
    });

    expect(
      parseStrictBoundingBox(
        '{"coordinateSpace":"page-normalized","x":0.6,"y":0.1,"w":0.6,"h":0.2}',
        1000,
        1000,
      ),
    ).toEqual({
      ok: true,
      box: { x: 0.6, y: 0.1, w: 0.6, h: 0.2 },
    });

    expect(parseStrictBoundingBox('{"unit":"%","x":60,"y":10,"w":60,"h":20}', 1000, 1000)).toEqual({
      ok: true,
      box: { x: 0.6, y: 0.1, w: 0.6, h: 0.2 },
    });
  });

  it('xử lý gốc có trường kèm normalized, "normalized": null và so khớp nhãn chính xác hoa thường/khoảng trắng', () => {
    expect(
      parseStrictBoundingBox(
        '{"x":100,"y":100,"w":300,"h":300,"normalized":{"coordinateSpace":"page","x":0.1,"y":0.1,"w":0.3,"h":0.3}}',
        1000,
        1000,
      ),
    ).toEqual({ ok: false, code: 'PANEL_UNIT_AMBIGUOUS' });

    expect(
      parseStrictBoundingBox(
        '{"x":100,"y":100,"w":300,"normalized":{"coordinateSpace":"page","x":0.1,"y":0.1,"w":0.3,"h":0.3}}',
        1000,
        1000,
      ),
    ).toEqual({ ok: false, code: 'PANEL_BOX_INVALID' });

    expect(parseStrictBoundingBox('{"normalized":null}', 1000, 1000)).toEqual({
      ok: false,
      code: 'PANEL_BOX_INVALID',
    });

    expect(
      parseStrictBoundingBox('{"unit":"PX","x":100,"y":100,"w":300,"h":300}', 1000, 1000),
    ).toEqual({ ok: false, code: 'PANEL_UNIT_AMBIGUOUS' });

    expect(
      parseStrictBoundingBox('{"unit":" px ","x":100,"y":100,"w":300,"h":300}', 1000, 1000),
    ).toEqual({ ok: false, code: 'PANEL_UNIT_AMBIGUOUS' });

    expect(
      parseStrictBoundingBox(
        '{"coordinateSpace":"Page-Normalized","x":0.1,"y":0.1,"w":0.3,"h":0.3}',
        1000,
        1000,
      ),
    ).toEqual({ ok: false, code: 'PANEL_UNIT_AMBIGUOUS' });

    expect(
      parseStrictBoundingBox(
        '{"normalized":{"coordinateSpace":"PAGE","x":0.1,"y":0.1,"w":0.3,"h":0.3}}',
        1000,
        1000,
      ),
    ).toEqual({ ok: false, code: 'PANEL_UNIT_AMBIGUOUS' });
  });

  it('ưu tiên width/height hơn w/h, kiểm tra khổ trang và thứ tự ưu tiên lỗi', () => {
    const built = buildBoundingBoxJson(10, 20, 80, 35, 1200, 1800);
    expect(parseStrictBoundingBox(built, 1200, 1800)).toEqual({
      ok: true,
      box: { x: 0.1, y: 0.2, w: 0.8, h: 0.35 },
    });

    expect(
      parseStrictBoundingBox(
        '{"x":10,"y":20,"w":40,"h":30,"width":0,"height":30,"unit":"%"}',
        1000,
        1000,
      ),
    ).toEqual({ ok: false, code: 'PANEL_ZERO_AREA' });

    expect(parseStrictBoundingBox('{"x":10,"y":10,"w":40,"h":30,"unit":"%"}', 0, 1000)).toEqual({
      ok: false,
      code: 'PANEL_BOX_INVALID',
    });

    expect(parseStrictBoundingBox('{"x":0.1,"y":0.1,"w":-0.2,"h":0.3}', 1000, 1000)).toEqual({
      ok: false,
      code: 'PANEL_BOX_INVALID',
    });

    expect(
      parseStrictBoundingBox(
        '{"x":10,"y":10,"w":0,"h":30,"corners":[{"x":0,"y":0}],"borderless":true}',
        1000,
        1000,
      ),
    ).toEqual({ ok: false, code: 'PANEL_UNIT_AMBIGUOUS' });

    expect(
      parseStrictBoundingBox(
        '{"x":10,"y":10,"w":0,"h":30,"unit":"%","corners":[{"x":0,"y":0}],"borderless":true}',
        1000,
        1000,
      ),
    ).toEqual({ ok: false, code: 'PANEL_ZERO_AREA' });

    expect(
      parseStrictBoundingBox(
        '{"x":10,"y":10,"w":40,"h":30,"unit":"%","corners":[{"x":0,"y":0}],"borderless":true}',
        1000,
        1000,
      ),
    ).toEqual({ ok: false, code: 'PANEL_NOT_RECTANGULAR' });
  });
});
