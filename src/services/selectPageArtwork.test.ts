import { describe, it, expect } from 'vitest';
import { selectPageArtwork, type StageOrderInfo } from './selectPageArtwork';
import type { AssetReferenceDto } from '@/types';

function createMockArtwork(overrides: {
  id: string;
  pipelineStageId: string;
  versionNumber: number;
  panelId?: string | null;
  createdAt?: string;
}): AssetReferenceDto {
  return {
    id: overrides.id,
    assetId: `asset-${overrides.id}`,
    chapterId: 'ch-1',
    pageId: 'page-1',
    pipelineStageId: overrides.pipelineStageId,
    versionNumber: overrides.versionNumber,
    layerType: null,
    fileName: `${overrides.id}.png`,
    contentType: 'image/png',
    sizeBytes: 1024,
    sha256: 'mock-sha256',
    reused: false,
    uploadedByUserId: 'user-1',
    createdAt: overrides.createdAt ?? '2026-11-20T00:00:00Z',
    panelId: overrides.panelId ?? null,
  };
}

describe('selectPageArtwork', () => {
  const mockStages: StageOrderInfo[] = [
    { id: 'stage-sketch', stageOrder: 1 },
    { id: 'stage-line', stageOrder: 2 },
    { id: 'stage-color', stageOrder: 3 },
  ];

  it('phác thảo v5 không thắng màu v1: chọn ảnh ở công đoạn có stageOrder lớn nhất trước', () => {
    const artworks: AssetReferenceDto[] = [
      createMockArtwork({
        id: 'art-sketch-v5',
        pipelineStageId: 'stage-sketch',
        versionNumber: 5,
      }),
      createMockArtwork({
        id: 'art-color-v1',
        pipelineStageId: 'stage-color',
        versionNumber: 1,
      }),
    ];

    const result = selectPageArtwork(artworks, mockStages);
    expect(result).not.toBeNull();
    expect(result?.id).toBe('art-color-v1');
  });

  it('ảnh một khung không được dùng làm ảnh cả trang', () => {
    const artworks: AssetReferenceDto[] = [
      createMockArtwork({
        id: 'art-panel-1',
        pipelineStageId: 'stage-color',
        versionNumber: 3,
        panelId: 'panel-uuid-1',
      }),
      createMockArtwork({
        id: 'art-panel-2',
        pipelineStageId: 'stage-line',
        versionNumber: 2,
        panelId: 'panel-uuid-2',
      }),
    ];

    const result = selectPageArtwork(artworks, mockStages);
    expect(result).toBeNull();
  });

  it('thiếu thứ tự công đoạn thì không đoán', () => {
    const artworks: AssetReferenceDto[] = [
      createMockArtwork({
        id: 'art-1',
        pipelineStageId: 'unknown-stage',
        versionNumber: 5,
      }),
    ];

    // Không có stages hoặc stages rỗng
    expect(selectPageArtwork(artworks, [])).toBeNull();
    expect(selectPageArtwork(artworks, undefined)).toBeNull();

    // Stages không chứa stage của artwork
    expect(selectPageArtwork(artworks, mockStages)).toBeNull();

    // Stages có stageOrder là NaN
    expect(
      selectPageArtwork(artworks, [{ id: 'unknown-stage', stageOrder: Number.NaN }]),
    ).toBeNull();
  });

  it('trong cùng một công đoạn cao nhất, chọn phiên bản lớn nhất', () => {
    const artworks: AssetReferenceDto[] = [
      createMockArtwork({
        id: 'art-color-v1',
        pipelineStageId: 'stage-color',
        versionNumber: 1,
      }),
      createMockArtwork({
        id: 'art-color-v2',
        pipelineStageId: 'stage-color',
        versionNumber: 2,
      }),
      createMockArtwork({
        id: 'art-line-v9',
        pipelineStageId: 'stage-line',
        versionNumber: 9,
      }),
    ];

    const result = selectPageArtwork(artworks, mockStages);
    expect(result).not.toBeNull();
    expect(result?.id).toBe('art-color-v2');
  });
});
