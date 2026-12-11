import { describe, expect, it } from 'vitest';
import { computeScriptGroupSpacers } from './scriptPanelAlignment';

describe('computeScriptGroupSpacers', () => {
  it('đặt tiêu đề mỗi khung ngang đỉnh khung trên ảnh', () => {
    // Ảnh cao 800px bắt đầu thấp hơn danh sách 20px; khung ở 0%, 25%, 50%.
    const spacers = computeScriptGroupSpacers(
      20,
      800,
      [
        { topRatio: 0, height: 100 },
        { topRatio: 0.25, height: 100 },
        { topRatio: 0.5, height: 100 },
      ],
      8,
    );
    expect(spacers).toEqual([20, 100, 100]);
  });

  it('kịch bản dài hơn khung thì nhóm sau nối tiếp, chỉ giữ khoảng cách tối thiểu', () => {
    const spacers = computeScriptGroupSpacers(
      0,
      400,
      [
        { topRatio: 0, height: 300 },
        { topRatio: 0.25, height: 50 },
      ],
      8,
    );
    expect(spacers).toEqual([0, 8]);
  });

  it('dòng không gắn khung đứng đầu và không bị căn', () => {
    const spacers = computeScriptGroupSpacers(
      0,
      1000,
      [
        { topRatio: null, height: 40 },
        { topRatio: 0.3, height: 60 },
      ],
      8,
    );
    expect(spacers).toEqual([0, 260]);
  });
});
