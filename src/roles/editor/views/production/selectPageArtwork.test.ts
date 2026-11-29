import { describe, it, expect } from 'vitest';
import { selectPageArtwork, type StageOrderInfo } from './selectPageArtwork';
import type { AssetReferenceDto } from '@/types';

describe('selectPageArtwork', () => {
  const mockStages: StageOrderInfo[] = [
    { id: 'stage-sketch', stageOrder: 1 },
    { id: 'stage-line', stageOrder: 2 },
    { id: 'stage-color', stageOrder: 3 },
  ];

  it('phác thảo v5 không thắng màu v1: chọn ảnh ở công đoạn có stageOrder lớn nhất trước', () => {
    const artworks: AssetReferenceDto[] = [
      {
        id: 'art-sketch-v5',
        chapterId: 'ch-1',
        pipelineStageId: 'stage-sketch',
        versionNumber: 5,
        panelId: null,
      } as AssetReferenceDto,
      {
        id: 'art-color-v1',
        chapterId: 'ch-1',
        pipelineStageId: 'stage-color',
        versionNumber: 1,
        panelId: null,
      } as AssetReferenceDto,
    ];

    const result = selectPageArtwork(artworks, mockStages);
    expect(result).not.toBeNull();
    expect(result?.id).toBe('art-color-v1');
  });

  it('ảnh một khung không được dùng làm ảnh cả trang', () => {
    const artworks: AssetReferenceDto[] = [
      {
        id: 'art-panel-1',
        chapterId: 'ch-1',
        pipelineStageId: 'stage-color',
        versionNumber: 3,
        panelId: 'panel-uuid-1',
      } as AssetReferenceDto,
      {
        id: 'art-panel-2',
        chapterId: 'ch-1',
        pipelineStageId: 'stage-line',
        versionNumber: 2,
        panelId: 'panel-uuid-2',
      } as AssetReferenceDto,
    ];

    const result = selectPageArtwork(artworks, mockStages);
    expect(result).toBeNull();
  });

  it('thiếu thứ tự công đoạn thì không đoán', () => {
    const artworks: AssetReferenceDto[] = [
      {
        id: 'art-1',
        chapterId: 'ch-1',
        pipelineStageId: 'unknown-stage',
        versionNumber: 5,
        panelId: null,
      } as AssetReferenceDto,
    ];

    // Không có stages hoặc stages rỗng
    expect(selectPageArtwork(artworks, [])).toBeNull();
    expect(selectPageArtwork(artworks, undefined)).toBeNull();

    // Stages không chứa stage của artwork
    expect(selectPageArtwork(artworks, mockStages)).toBeNull();

    // Stages không có stageOrder
    expect(
      selectPageArtwork(artworks, [{ id: 'unknown-stage', stageOrder: undefined as any }]),
    ).toBeNull();
  });

  it('trong cùng một công đoạn cao nhất, chọn phiên bản lớn nhất', () => {
    const artworks: AssetReferenceDto[] = [
      {
        id: 'art-color-v1',
        chapterId: 'ch-1',
        pipelineStageId: 'stage-color',
        versionNumber: 1,
        panelId: null,
      } as AssetReferenceDto,
      {
        id: 'art-color-v2',
        chapterId: 'ch-1',
        pipelineStageId: 'stage-color',
        versionNumber: 2,
        panelId: null,
      } as AssetReferenceDto,
      {
        id: 'art-line-v9',
        chapterId: 'ch-1',
        pipelineStageId: 'stage-line',
        versionNumber: 9,
        panelId: null,
      } as AssetReferenceDto,
    ];

    const result = selectPageArtwork(artworks, mockStages);
    expect(result?.id).toBe('art-color-v2');
  });
});
