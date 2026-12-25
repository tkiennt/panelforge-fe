import { describe, expect, it } from 'vitest';
import { findKeepOutCollision, rotatedBounds } from './keepOutZones';

const zone = (x: number, y: number) => [{ id: 'z', x, y, width: 20, height: 20 }];
const sfx = { x: 100, y: 180, width: 200, height: 40 };

describe('va vùng cấm có tính góc xoay (SFX-01)', () => {
  it('xoay 90 độ đổi rộng thành cao quanh tâm', () => {
    const box = rotatedBounds(sfx, 90);
    expect(box.x).toBeCloseTo(180);
    expect(box.y).toBeCloseTo(100);
    expect(box.width).toBeCloseTo(40);
    expect(box.height).toBeCloseTo(200);
  });

  it('báo vùng chỉ chạm sau khi xoay, bỏ vùng chỉ chạm khung chưa xoay', () => {
    expect(findKeepOutCollision(sfx, zone(190, 110))).toBeNull();
    expect(findKeepOutCollision({ ...sfx, rotation: 90 }, zone(190, 110))).not.toBeNull();
    expect(findKeepOutCollision(sfx, zone(110, 190))).not.toBeNull();
    expect(findKeepOutCollision({ ...sfx, rotation: 90 }, zone(110, 190))).toBeNull();
  });

  it('không báo vùng nằm trong góc trống của khung bao', () => {
    const tilted = { ...sfx, rotation: 45 };
    expect(findKeepOutCollision(tilted, zone(250, 120))).toBeNull();
    expect(findKeepOutCollision(tilted, zone(250, 250))).not.toBeNull();
  });
});
