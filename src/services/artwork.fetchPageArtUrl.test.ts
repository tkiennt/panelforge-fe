import { describe, it, expect, vi, beforeEach } from 'vitest';
import { artworkService, clearArtworkAccessLinkCache } from './artwork.service';
import type { StageOrderInfo } from './selectPageArtwork';
import axiosClient from '../api/axiosClient';
import type { AssetReferenceDto, ArtworkAccessLinkDto } from '@/types';

vi.mock('../api/axiosClient', () => {
  return {
    default: {
      get: vi.fn(),
      post: vi.fn(),
      defaults: { baseURL: 'https://example.com' },
    },
  };
});

function createMockArtwork(overrides: {
  id: string;
  pipelineStageId: string;
  versionNumber: number;
  panelId?: string | null;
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
    createdAt: '2026-11-20T00:00:00Z',
    panelId: overrides.panelId ?? null,
  };
}

describe('artworkService.fetchPageArtUrl', () => {
  const stages: StageOrderInfo[] = [
    { id: 'stage-sketch', stageOrder: 1 },
    { id: 'stage-color', stageOrder: 2 },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    clearArtworkAccessLinkCache();
  });

  it('phác thảo v5 và màu v1 thì lấy link của màu v1', async () => {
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

    vi.mocked(axiosClient.get).mockResolvedValueOnce({
      data: artworks,
    });

    const accessLink: ArtworkAccessLinkDto = {
      url: '/api/assets/download?token=color-v1-token',
      expiresAtUtc: '2099-01-01T00:00:00Z',
    };

    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: accessLink,
    });

    const result = await artworkService.fetchPageArtUrl('ch-1', 'page-1', stages);

    expect(axiosClient.get).toHaveBeenCalledWith('/chapters/ch-1/pages/page-1/artwork');
    expect(axiosClient.post).toHaveBeenCalledWith(
      '/chapters/ch-1/artwork/art-color-v1/access-link',
    );
    expect(result).toBe('https://example.com/api/assets/download?token=color-v1-token');
  });

  it('API danh sách ảnh lỗi thì hàm ném lỗi', async () => {
    const apiError = new Error('Lỗi máy chủ khi lấy danh sách ảnh');
    vi.mocked(axiosClient.get).mockRejectedValueOnce(apiError);

    await expect(artworkService.fetchPageArtUrl('ch-1', 'page-1', stages)).rejects.toThrow(
      'Lỗi máy chủ khi lấy danh sách ảnh',
    );
  });
});
