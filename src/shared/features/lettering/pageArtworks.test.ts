import { describe, expect, it } from 'vitest';
import type { AssetReferenceDto } from '@/types/pipeline';
import { dropReplacedPanelArtworks } from './pageArtworks';

const art = (id: string, panelId: string | null, createdAt: string) =>
  ({ id, panelId, createdAt }) as AssetReferenceDto;

describe('dropReplacedPanelArtworks', () => {
  const oldPanel = art('k1', 'p1', '2026-12-04T06:00:00Z');
  const page = art('page', null, '2026-12-23T03:00:00Z');
  const newPanel = art('k2', 'p1', '2026-12-24T03:00:00Z');

  it('bỏ ảnh khung cũ khi ảnh cả trang mới hơn', () => {
    expect(dropReplacedPanelArtworks([oldPanel, page])).toEqual([page]);
  });

  it('giữ nguyên khi ảnh khung mới hơn hoặc không có ảnh cả trang', () => {
    expect(dropReplacedPanelArtworks([page, newPanel])).toEqual([page, newPanel]);
    expect(dropReplacedPanelArtworks([oldPanel])).toEqual([oldPanel]);
  });
});
