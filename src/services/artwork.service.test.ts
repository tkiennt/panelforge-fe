import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  artworkService,
  clearArtworkAccessLinkCache,
  computeFileSha256,
  toThumbnailUrl,
} from './artwork.service';
import {
  clearAllPendingAiDownloads,
  getPendingAiDownloads,
  recordPendingAiDownload,
} from './aiImageDrafts.service';
import axiosClient from '../api/axiosClient';
import { panelService } from './panel.service';
import { pageService } from './page.service';
import { buildPageComposite } from '@/shared/utils/compositePageRenderer';

vi.mock('../api/axiosClient');
vi.mock('./panel.service');
vi.mock('./page.service');
vi.mock('@/shared/utils/compositePageRenderer', () => ({ buildPageComposite: vi.fn() }));

describe('artworkService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearArtworkAccessLinkCache();
    clearAllPendingAiDownloads();
  });

  it('uploadArtwork gửi FormData multipart với file, stageId, sha256', async () => {
    const mockFile = new File(['image content'], 'page1.png', { type: 'image/png' });
    const mockRes = {
      id: 'ref-1',
      fileName: 'page1.png',
      sha256: 'abc123sha256',
      reused: false,
    };
    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: mockRes });

    const result = await artworkService.uploadArtwork(
      'chap-1',
      'page-1',
      mockFile,
      'stage-pencil',
      'abc123sha256',
      'ARTWORK_LAYER',
    );

    expect(axiosClient.post).toHaveBeenCalledWith(
      '/chapters/chap-1/pages/page-1/artwork',
      expect.any(FormData),
      expect.objectContaining({
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      }),
    );
    expect(result).toEqual(mockRes);
  });

  it('uploadArtwork gửi kèm panelId khi tải ảnh cho Panel', async () => {
    const mockFile = new File(['panel content'], 'panel1.png', { type: 'image/png' });
    const mockRes = {
      id: 'ref-panel-1',
      fileName: 'panel1.png',
      panelId: 'panel-999',
      reused: false,
    };
    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: mockRes });

    const result = await artworkService.uploadArtwork(
      'chap-1',
      'page-1',
      mockFile,
      'stage-pencil',
      'abc123sha256',
      undefined,
      'panel-999',
    );

    expect(axiosClient.post).toHaveBeenCalledWith(
      '/chapters/chap-1/pages/page-1/artwork',
      expect.any(FormData),
      expect.anything(),
    );
    expect(result).toEqual(mockRes);
  });

  it('getArtworks gọi GET /artwork kèm stageId nếu có', async () => {
    const mockArtworks = [{ id: 'ref-1', versionNumber: 1 }];
    vi.mocked(axiosClient.get).mockResolvedValueOnce({ data: mockArtworks });

    const result = await artworkService.getArtworks('chap-1', 'page-1', 'stage-pencil');
    expect(axiosClient.get).toHaveBeenCalledWith('/chapters/chap-1/pages/page-1/artwork', {
      params: { stageId: 'stage-pencil' },
    });
    expect(result).toEqual(mockArtworks);
  });

  it('ghép ảnh các khung ở stage mới hơn thay vì hiển thị ảnh cả trang của stage cũ', async () => {
    const pencil = { id: 'pencil', stageOrder: 1 };
    const ink = { id: 'ink', stageOrder: 2 };
    const submitted = [{ id: 'ink-panel', panelId: 'panel-1', pipelineStageId: ink.id }];
    const panels = [{ id: 'panel-1', boundingBox: '{"x":0,"y":0,"width":90,"height":90}' }];
    vi.mocked(axiosClient.get).mockResolvedValueOnce({
      data: [{ id: 'pencil-page', pipelineStageId: pencil.id }, ...submitted],
    });
    vi.mocked(panelService.getPanelsByPage).mockResolvedValueOnce(
      panels as Awaited<ReturnType<typeof panelService.getPanelsByPage>>,
    );
    vi.mocked(pageService.getPageById).mockResolvedValueOnce({
      widthPx: 1920,
      heightPx: 1080,
    } as Awaited<ReturnType<typeof pageService.getPageById>>);
    vi.mocked(buildPageComposite).mockImplementationOnce(async ({ getAccessUrl }) => {
      await getAccessUrl('ink-panel');
      return { mode: 'panels', dataUrl: 'data:image/png;base64,ink', failedImages: 0 };
    });
    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: { url: '/api/assets/download?token=ink' },
    });

    await expect(artworkService.fetchPageArtUrl('chap-1', 'page-1', [pencil, ink])).resolves.toBe(
      'data:image/png;base64,ink',
    );
    expect(buildPageComposite).toHaveBeenCalledWith(
      expect.objectContaining({
        panels,
        artworks: submitted,
        width: 1920,
        height: 1080,
      }),
    );
    expect(axiosClient.post).toHaveBeenCalledExactlyOnceWith(
      '/chapters/chap-1/artwork/ink-panel/access-link',
    );
  });

  it('getArtworkAccessLink gọi POST /access-link và trả về URL ngắn hạn', async () => {
    const mockLink = {
      url: '/api/assets/download?token=xyz123',
      expiresAtUtc: '2026-10-06T20:10:00Z',
    };
    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: mockLink });

    const result = await artworkService.getArtworkAccessLink('chap-1', 'ref-1');
    expect(axiosClient.post).toHaveBeenCalledWith('/chapters/chap-1/artwork/ref-1/access-link');
    expect(result).toEqual(mockLink);
  });

  it('computeFileSha256 tính toán chuỗi hash sha-256 chính xác từ File', async () => {
    const mockFile = new File(['test string'], 'test.txt', { type: 'text/plain' });
    const hash = await computeFileSha256(mockFile);
    expect(hash).toBeDefined();
    expect(hash.length).toBe(64);
  });

  it('getArtworkAccessLink dùng lại link còn hạn để trình duyệt cache được ảnh', async () => {
    const link = {
      url: '/api/assets/download?token=a',
      expiresAtUtc: new Date(Date.now() + 4 * 60_000).toISOString(),
    };
    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: link });

    const first = await artworkService.getArtworkAccessLink('chap-1', 'ref-9');
    const second = await artworkService.getArtworkAccessLink('chap-1', 'ref-9');

    expect(second).toBe(first);
    expect(axiosClient.post).toHaveBeenCalledTimes(1);
  });

  it('getArtworkAccessLink xin link mới khi link cũ sắp hết hạn', async () => {
    vi.mocked(axiosClient.post)
      .mockResolvedValueOnce({
        data: { url: '/x?token=old', expiresAtUtc: new Date(Date.now() + 30_000).toISOString() },
      })
      .mockResolvedValueOnce({
        data: { url: '/x?token=new', expiresAtUtc: new Date(Date.now() + 300_000).toISOString() },
      });

    await artworkService.getArtworkAccessLink('chap-1', 'ref-8');
    const fresh = await artworkService.getArtworkAccessLink('chap-1', 'ref-8');

    expect(fresh.url).toBe('/x?token=new');
    expect(axiosClient.post).toHaveBeenCalledTimes(2);
  });

  it('toThumbnailUrl thêm size=thumb', () => {
    expect(toThumbnailUrl('http://h/api/assets/download?token=a')).toBe(
      'http://h/api/assets/download?token=a&size=thumb',
    );
  });

  it('uploadArtwork trích xuất nguyên văn lý do chặn 403 từ Backend', async () => {
    const mockFile = new File(['image content'], 'page1.png', { type: 'image/png' });
    vi.mocked(axiosClient.post).mockRejectedValueOnce({
      response: {
        status: 403,
        data: {
          code: 'FORBIDDEN',
          error:
            'Đầu vào của ô việc đã lỗi thời, chờ Producer xử lý Impact Review trước khi sửa tiếp.',
        },
      },
    });

    const promise = artworkService.uploadArtwork(
      'chap-1',
      'page-1',
      mockFile,
      'stage-pencil',
      'abc123sha256',
    );

    await expect(promise).rejects.toThrow(
      'Đầu vào của ô việc đã lỗi thời, chờ Producer xử lý Impact Review trước khi sửa tiếp.',
    );
    await expect(promise).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 });
  });

  it('restoreArtworkVersion gọi POST /chapters/{id}/artwork/{refId}/restore và chuẩn hoá lỗi 409/403', async () => {
    const restored = { id: 'ref-3', versionNumber: 3, reused: true };
    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: restored });

    const res = await artworkService.restoreArtworkVersion('chap-1', 'ref-1');
    expect(axiosClient.post).toHaveBeenCalledWith('/chapters/chap-1/artwork/ref-1/restore');
    expect(res).toEqual(restored);

    vi.mocked(axiosClient.post).mockRejectedValueOnce({
      response: { status: 409, data: { error: 'Bản này đang là bản mới nhất' } },
    });
    await expect(artworkService.restoreArtworkVersion('chap-1', 'ref-3')).rejects.toMatchObject({
      status: 409,
      code: 'CONFLICT',
      message: 'Bản này đang là bản mới nhất',
    });

    vi.mocked(axiosClient.post).mockRejectedValueOnce({
      response: { status: 403, data: { error: 'Không giữ ô công việc' } },
    });
    await expect(artworkService.restoreArtworkVersion('chap-1', 'ref-1')).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
    });
  });

  it('uploadArtwork gửi declineDownloadedAi=true khi khai báo không dùng ảnh AI đã tải và xoá lượt tải đang chờ (TASK-425.39)', async () => {
    recordPendingAiDownload({
      draftId: 'draft-1',
      pageId: 'page-1',
      panelId: 'panel-999',
      stageId: 'stage-ink',
    });
    const mockFile = new File(['edited'], 'panel1.png', { type: 'image/png' });
    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: {
        id: 'ref-2',
        pipelineStageId: 'stage-ink',
        aiDownloadDraftIds: ['draft-1'],
        aiDownloadDeclined: true,
        hasAiLineage: false,
      },
    });

    await artworkService.uploadArtwork(
      'chap-1',
      'page-1',
      mockFile,
      'stage-ink',
      'a'.repeat(64),
      undefined,
      'panel-999',
      true,
    );

    const formData = vi.mocked(axiosClient.post).mock.calls[0][1] as FormData;
    expect(formData.get('declineDownloadedAi')).toBe('true');
    expect(
      getPendingAiDownloads({ pageId: 'page-1', stageId: 'stage-ink', panelId: 'panel-999' }),
    ).toHaveLength(0);
  });

  it('uploadArtwork trích xuất thông báo lỗi 400 khi tải lên trùng nguyên ảnh nháp AI (TASK-425.39)', async () => {
    const mockFile = new File(['ai-dup'], 'draft.png', { type: 'image/png' });
    vi.mocked(axiosClient.post).mockRejectedValueOnce({
      response: {
        status: 400,
        data: {
          code: 'VALIDATION',
          error:
            'File này trùng nguyên ảnh nháp AI. Dùng nút "Dùng ảnh này" trên nháp để gắn ảnh AI làm version (có ghi nguồn AI).',
        },
      },
    });

    await expect(
      artworkService.uploadArtwork('chap-1', 'page-1', mockFile, 'stage-ink', 'b'.repeat(64)),
    ).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION',
      message: expect.stringContaining('Dùng ảnh này'),
    });
  });
});
