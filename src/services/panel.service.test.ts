import { describe, it, expect, vi, beforeEach } from 'vitest';
import axiosClient from '../api/axiosClient';
import { panelService } from './panel.service';
import { PanelDto, PanelDetailDto } from '../types/pipeline';

vi.mock('../api/axiosClient');

describe('panelService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockPanel: PanelDto = {
    id: 'panel-1',
    pageId: 'page-101',
    panelNumber: 1,
    boundingBox: '{"x": 10, "y": 10, "width": 80, "height": 40}',
    readingOrder: 1,
    currentStageId: null,
    createdAt: '2026-10-08T00:00:00Z',
    updatedAt: null,
    createdBy: 'user-1',
    sceneId: 'scene-99',
  };

  const mockPanelDetail: PanelDetailDto = {
    ...mockPanel,
    scriptLineIds: ['line-1', 'line-2'],
  };

  it('createPanel gọi đúng POST /api/pages/{pageId}/panels và trả về PanelDto', async () => {
    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: mockPanel });

    const result = await panelService.createPanel('page-101', {
      panelNumber: 1,
      readingOrder: 1,
      boundingBox: '{"x": 10, "y": 10, "width": 80, "height": 40}',
    });

    expect(axiosClient.post).toHaveBeenCalledWith('/pages/page-101/panels', {
      panelNumber: 1,
      readingOrder: 1,
      boundingBox: '{"x": 10, "y": 10, "width": 80, "height": 40}',
    });
    expect(result).toEqual(mockPanel);
  });

  it('replacePageLayout calls PUT /api/pages/{pageId}/panels/layout', async () => {
    const request = [
      {
        panelNumber: 1,
        readingOrder: 1,
        boundingBox: mockPanel.boundingBox,
        direction: null,
      },
    ];
    const response = { panels: [mockPanel], unassignedArtworkCount: 2 };
    vi.mocked(axiosClient.put).mockResolvedValueOnce({ data: response });

    const result = await panelService.replacePageLayout('page-101', request);

    expect(axiosClient.put).toHaveBeenCalledWith('/pages/page-101/panels/layout', request);
    expect(result).toEqual(response);
  });

  it('getPanelsByPage gọi đúng GET /api/pages/{pageId}/panels và trả về danh sách PanelDto', async () => {
    vi.mocked(axiosClient.get).mockResolvedValueOnce({ data: [mockPanel] });

    const result = await panelService.getPanelsByPage('page-101');

    expect(axiosClient.get).toHaveBeenCalledWith('/pages/page-101/panels');
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('panel-1');
  });

  it('getPanelById gọi đúng GET /api/panels/{panelId} và trả về PanelDetailDto', async () => {
    vi.mocked(axiosClient.get).mockResolvedValueOnce({ data: mockPanelDetail });

    const result = await panelService.getPanelById('panel-1');

    expect(axiosClient.get).toHaveBeenCalledWith('/panels/panel-1');
    expect(result.id).toBe('panel-1');
    expect(result.scriptLineIds).toEqual(['line-1', 'line-2']);
  });

  it('updatePanelCoordinates gọi đúng PUT /api/panels/{panelId}/coordinates', async () => {
    const updated = { ...mockPanel, readingOrder: 2 };
    vi.mocked(axiosClient.put).mockResolvedValueOnce({ data: updated });

    const result = await panelService.updatePanelCoordinates('panel-1', {
      boundingBox: '{"x": 20, "y": 20, "width": 60, "height": 50}',
      readingOrder: 2,
    });

    expect(axiosClient.put).toHaveBeenCalledWith('/panels/panel-1/coordinates', {
      boundingBox: '{"x": 20, "y": 20, "width": 60, "height": 50}',
      readingOrder: 2,
    });
    expect(result.readingOrder).toBe(2);
  });

  it('assignPanelScene gọi đúng PUT /api/panels/{panelId}/scene', async () => {
    const assigned = { ...mockPanel, sceneId: 'scene-new' };
    vi.mocked(axiosClient.put).mockResolvedValueOnce({ data: assigned });

    const result = await panelService.assignPanelScene('panel-1', 'scene-new');

    expect(axiosClient.put).toHaveBeenCalledWith('/panels/panel-1/scene', {
      sceneId: 'scene-new',
    });
    expect(result.sceneId).toBe('scene-new');
  });

  it('assignPanelScriptLines gọi đúng PUT /api/panels/{panelId}/script-lines', async () => {
    vi.mocked(axiosClient.put).mockResolvedValueOnce({ data: ['line-a', 'line-b'] });

    const result = await panelService.assignPanelScriptLines('panel-1', ['line-a', 'line-b']);

    expect(axiosClient.put).toHaveBeenCalledWith('/panels/panel-1/script-lines', {
      scriptLineIds: ['line-a', 'line-b'],
    });
    expect(result).toEqual(['line-a', 'line-b']);
  });

  it('deletePanel gọi đúng DELETE /api/panels/{panelId}', async () => {
    vi.mocked(axiosClient.delete).mockResolvedValueOnce({
      data: { message: 'Panel panel-1 đã được xóa thành công.' },
    });

    const result = await panelService.deletePanel('panel-1');

    expect(axiosClient.delete).toHaveBeenCalledWith('/panels/panel-1');
    expect(result.message).toContain('Panel panel-1 đã được xóa');
  });

  it('ném lỗi có cấu trúc khi API thất bại', async () => {
    vi.mocked(axiosClient.post).mockRejectedValueOnce({
      response: {
        status: 400,
        data: { error: 'Tọa độ không hợp lệ' },
      },
    });

    await expect(
      panelService.createPanel('page-101', {
        boundingBox: 'invalid',
      }),
    ).rejects.toThrow('Tọa độ không hợp lệ');
  });
  it('giữ nguyên lý do 403 cụ thể từ WorkScopeGuard (error hoặc message) và dùng fallback khi body rỗng', async () => {
    vi.mocked(axiosClient.post).mockRejectedValueOnce({
      response: {
        status: 403,
        data: {
          code: 'FORBIDDEN',
          error: 'Ô việc chưa bắt đầu: bấm Bắt đầu khi công đoạn trước đã được duyệt.',
        },
      },
    });

    const specific = panelService.createPanel('page-101', {
      panelNumber: 1,
      readingOrder: 1,
      boundingBox: '{"x": 10, "y": 10, "width": 80, "height": 40}',
    });

    await expect(specific).rejects.toThrow(
      'Ô việc chưa bắt đầu: bấm Bắt đầu khi công đoạn trước đã được duyệt.',
    );
    await expect(specific).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 });

    vi.mocked(axiosClient.post).mockRejectedValueOnce({
      response: {
        status: 403,
        data: { code: 'FORBIDDEN' },
      },
    });

    const fallback = panelService.createPanel('page-101', {
      panelNumber: 1,
      readingOrder: 1,
      boundingBox: '{"x": 10, "y": 10, "width": 80, "height": 40}',
    });

    await expect(fallback).rejects.toThrow('Phần này thuộc việc của người khác / đang chờ duyệt');
    await expect(fallback).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 });
  });

  it('splitArtwork giữ tương thích 3 tham số cũ và gửi đúng readingDirection cho OpenCV Backend', async () => {
    const splitResponse = {
      width: 1200,
      height: 1800,
      panels: [{ order: 1, bbox: [0, 0, 1200, 900] }],
      bubbles: [],
    };
    const file = new File(['png'], 'sketch.png', { type: 'image/png' });

    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: splitResponse });
    const legacyRes = await panelService.splitArtwork('page-1', file, true);
    expect(legacyRes).toEqual(splitResponse);
    const legacyCall = vi.mocked(axiosClient.post).mock.calls[0];
    expect(legacyCall[0]).toBe('/pages/page-1/split-artwork');
    const legacyForm = legacyCall[1] as FormData;
    expect(legacyForm.get('file')).toBe(file);
    expect(legacyForm.get('rightToLeft')).toBe('true');
    expect(legacyForm.get('readingDirection')).toBeNull();

    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: splitResponse });
    await panelService.splitArtwork('page-1', file, false, 'vertical');
    const verticalForm = vi.mocked(axiosClient.post).mock.calls[1][1] as FormData;
    expect(verticalForm.get('rightToLeft')).toBeNull();
    expect(verticalForm.get('readingDirection')).toBe('Vertical');

    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: splitResponse });
    await panelService.splitArtwork('page-1', file, false, 'ltr');
    const ltrForm = vi.mocked(axiosClient.post).mock.calls[2][1] as FormData;
    expect(ltrForm.get('readingDirection')).toBe('LeftToRight');

    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: splitResponse });
    await panelService.splitArtwork('page-1', file, true, 'rtl');
    const rtlForm = vi.mocked(axiosClient.post).mock.calls[3][1] as FormData;
    expect(rtlForm.get('rightToLeft')).toBe('true');
    expect(rtlForm.get('readingDirection')).toBe('RightToLeft');
  });

  it('splitArtwork chuẩn hoá lỗi 503 khi dịch vụ tách khung không sẵn sàng', async () => {
    const file = new File(['png'], 'sketch.png', { type: 'image/png' });
    vi.mocked(axiosClient.post).mockRejectedValueOnce({
      response: {
        status: 503,
        data: { code: 'PANEL_SPLITTER_UNAVAILABLE' },
      },
    });

    await expect(panelService.splitArtwork('page-1', file, true, 'rtl')).rejects.toMatchObject({
      code: 'PANEL_SPLITTER_UNAVAILABLE',
      status: 503,
    });
  });
});
