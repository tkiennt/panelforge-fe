import { describe, it, expect } from 'vitest';
import { findIntersectingPanelIds } from './chapterReviewViewUtils';
import type { PanelDto } from '@/types';

describe('chapterReviewViewUtils', () => {
  describe('findIntersectingPanelIds', () => {
    const panels: PanelDto[] = [
      {
        id: 'panel-top',
        pageId: 'page-1',
        panelNumber: 1,
        readingOrder: 1,
        boundingBox: JSON.stringify({
          x: 0,
          y: 0,
          width: 1200,
          height: 600,
          unit: 'px',
          pageWidthPx: 1200,
          pageHeightPx: 1800,
        }),
        createdAt: '2026-10-17T00:00:00Z',
      },
      {
        id: 'panel-bottom',
        pageId: 'page-1',
        panelNumber: 2,
        readingOrder: 2,
        boundingBox: JSON.stringify({
          x: 0,
          y: 600,
          width: 1200,
          height: 1200,
          unit: 'px',
          pageWidthPx: 1200,
          pageHeightPx: 1800,
        }),
        createdAt: '2026-10-17T00:00:00Z',
      },
    ];

    it('tìm đúng panel có diện tích giao lớn nhất', () => {
      // Vùng ở nửa trên (y: 0.1 đến 0.2) -> panel-top
      const topBox = { x: 0.1, y: 0.1, w: 0.2, h: 0.1 };
      expect(findIntersectingPanelIds(topBox, panels)).toEqual(['panel-top']);

      // Vùng ở nửa dưới (y: 0.5 đến 0.8) -> panel-bottom
      const bottomBox = { x: 0.1, y: 0.5, w: 0.3, h: 0.3 };
      expect(findIntersectingPanelIds(bottomBox, panels)).toEqual(['panel-bottom']);
    });

    it('returns every panel covering at least 15% of the marked error area', () => {
      const spanningBox = { x: 0.1, y: 0.25, w: 0.2, h: 0.2 };
      expect(findIntersectingPanelIds(spanningBox, panels)).toEqual(['panel-top', 'panel-bottom']);

      const mostlyBottomBox = { x: 0.1, y: 0.31, w: 0.2, h: 0.2 };
      expect(findIntersectingPanelIds(mostlyBottomBox, panels)).toEqual(['panel-bottom']);
    });

    it('vùng khoanh lớn phủ trọn Panel nhỏ vẫn chọn Panel đó (D8: mẫu số là diện tích nhỏ hơn)', () => {
      const smallPanel: PanelDto[] = [
        {
          id: 'panel-small',
          pageId: 'page-1',
          panelNumber: 1,
          readingOrder: 1,
          boundingBox: JSON.stringify({
            x: 480,
            y: 720,
            width: 240,
            height: 360,
            unit: 'px',
            pageWidthPx: 1200,
            pageHeightPx: 1800,
          }),
          createdAt: '2026-10-17T00:00:00Z',
        },
      ];
      const fullBox = { x: 0, y: 0, w: 1, h: 1 };
      expect(findIntersectingPanelIds(fullBox, smallPanel)).toEqual(['panel-small']);
    });

    it('trả về undefined khi vùng không giao với panel nào', () => {
      const box = { x: 0.1, y: 0.1, w: 0, h: 0 };
      expect(findIntersectingPanelIds(box, panels)).toEqual([]);
    });
  });
});
