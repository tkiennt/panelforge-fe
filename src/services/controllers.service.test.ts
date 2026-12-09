import { describe, it, expect, vi, beforeEach } from 'vitest';
import axiosClient from '../api/axiosClient';
import { workspaceService } from './workspace.service';
import { pageService, DEFAULT_CHAPTER_ID } from './page.service';
import { elementService } from './element.service';
import { PageVisualContinuityDto } from '../types/pipeline';

const DEFAULT_PAGE_ID = '813ad7b2-3570-4def-8321-c6603a11c450';

// Giả lập các method HTTP của axiosClient
vi.mock('../api/axiosClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/axiosClient')>();
  return { ...actual, default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } };
});

const get = vi.mocked(axiosClient.get);
const post = vi.mocked(axiosClient.post);
const put = vi.mocked(axiosClient.put);
const del = vi.mocked(axiosClient.delete);

describe('Workspaces, Pages, and Elements Services', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
  });

  describe('workspaceService', () => {
    it('lấy danh sách Workspaces thành công từ API khi có token', async () => {
      localStorage.setItem('token', 'jwt');
      const sampleWorkspaces = [{ id: 'w-1', name: 'Alpha Studio', currentUserRole: 'PRODUCER' }];
      get.mockResolvedValue({ data: sampleWorkspaces });

      const result = await workspaceService.getMyWorkspaces();

      expect(result.length).toBe(1);
      expect(get).toHaveBeenCalledWith('/Workspaces');
    });

    it('vẫn gọi API khi localStorage chưa có user/token (phiên cookie HttpOnly lúc mới mở app)', async () => {
      const sampleWorkspaces = [{ id: 'w-1', name: 'Alpha Studio', currentUserRole: 'PRODUCER' }];
      get.mockResolvedValue({ data: sampleWorkspaces });

      const result = await workspaceService.getMyWorkspaces();

      expect(result).toEqual(sampleWorkspaces);
      expect(get).toHaveBeenCalledWith('/Workspaces');
    });

    it('trả về danh sách rỗng khi API lỗi (vd. 401 chưa đăng nhập)', async () => {
      get.mockRejectedValue(new Error('401'));

      const result = await workspaceService.getMyWorkspaces();

      expect(result).toEqual([]);
    });

    it('tạo Workspace mới thành công', async () => {
      const newWs = { id: 'w-new', name: 'New Studio', isOwner: true };
      post.mockResolvedValue({ data: newWs });

      const result = await workspaceService.createWorkspace({ name: 'New Studio' });

      expect(result.name).toBe('New Studio');
      expect(post).toHaveBeenCalledWith('/Workspaces', { name: 'New Studio' });
    });

    it('lấy thông tin Workspace Usage bao gồm storage, aiTokens và images', async () => {
      const mockUsage = {
        workspaceId: 'ws-123',
        storage: { used: 1048576, quota: 10737418240, isUnlimited: false, percentUsed: 0.1 },
        aiTokens: { used: 5000, quota: 500000, isUnlimited: false, percentUsed: 1.0 },
        aiEnabled: true,
        images: { used: 10, quota: 100, isUnlimited: false, percentUsed: 10.0 },
      };
      get.mockResolvedValue({ data: mockUsage });

      const result = await workspaceService.getWorkspaceUsage('ws-123');

      expect(result).toEqual(mockUsage);
      expect(result.images?.used).toBe(10);
      expect(get).toHaveBeenCalledWith('/workspaces/ws-123/usage');
    });
  });

  describe('pageService', () => {
    it('lấy danh sách trang của một chapter thành công', async () => {
      get.mockResolvedValue({ data: [] });

      const result = await pageService.getPagesByChapter(DEFAULT_CHAPTER_ID);

      expect(result.length).toBe(0);
      expect(get).toHaveBeenCalledWith(
        expect.stringContaining(`/chapters/${DEFAULT_CHAPTER_ID}/pages`),
      );
    });

    it('cập nhật canvas settings thành công', async () => {
      put.mockResolvedValue({ data: { message: 'Success' } });

      const result = await pageService.updateCanvasSettings(DEFAULT_PAGE_ID, {
        widthPx: 1400,
        heightPx: 2000,
        dpi: 600,
        layoutFormat: 'SpreadLeft',
      });

      expect(result.message).toBe('Success');
      expect(put).toHaveBeenCalledWith(
        expect.stringContaining(`/pages/${DEFAULT_PAGE_ID}/canvas-settings`),
        expect.objectContaining({ widthPx: 1400 }),
      );
    });

    it('checkVisualContinuity gọi POST /api/pages/{pageId}/visual-continuity và trả về kết quả từng panel', async () => {
      const mockResult: PageVisualContinuityDto = {
        pageId: DEFAULT_PAGE_ID,
        passed: 1,
        warnings: 1,
        skipped: 1,
        failed: 0,
        panels: [
          {
            panelId: 'p-1',
            panelNumber: 1,
            status: 'Passed',
            result: {
              panelId: 'p-1',
              score: 0.85,
              threshold: 0.75,
              passed: true,
              deviations: [],
              skipped: false,
            },
          },
          {
            panelId: 'p-2',
            panelNumber: 2,
            status: 'Warning',
            result: {
              panelId: 'p-2',
              score: 0.6,
              threshold: 0.75,
              passed: false,
              deviations: [{ aspect: 'Hair', description: 'Tóc khác màu' }],
              skipped: false,
            },
          },
          {
            panelId: 'p-3',
            panelNumber: 3,
            status: 'Skipped',
            result: {
              panelId: 'p-3',
              score: 0,
              threshold: 0.75,
              passed: false,
              summaryReason: 'Panel chưa có artwork.',
              deviations: [],
              skipped: true,
            },
          },
        ],
      };
      post.mockResolvedValue({ data: mockResult });

      const res = await pageService.checkVisualContinuity(DEFAULT_PAGE_ID);

      expect(post).toHaveBeenCalledWith(`/pages/${DEFAULT_PAGE_ID}/visual-continuity`);
      expect(res.passed).toBe(1);
      expect(res.warnings).toBe(1);
      expect(res.skipped).toBe(1);
      expect(res.panels).toHaveLength(3);
    });

    it('reorderPage gọi PUT /api/pages/{pageId}/reorder với newPageNumber', async () => {
      const mockUpdatedPage = {
        id: DEFAULT_PAGE_ID,
        chapterId: DEFAULT_CHAPTER_ID,
        pageNumber: 3,
        layoutFormat: 'StandardPage',
        widthPx: 1200,
        heightPx: 1800,
        dpi: 600,
        elementsCount: 0,
      };
      put.mockResolvedValue({ data: mockUpdatedPage });

      const res = await pageService.reorderPage(DEFAULT_PAGE_ID, 3);

      expect(put).toHaveBeenCalledWith(
        expect.stringContaining(`/pages/${DEFAULT_PAGE_ID}/reorder`),
        { newPageNumber: 3 },
      );
      expect(res.pageNumber).toBe(3);
    });

    it('getKeepOutZones gọi GET /api/pages/{pageId}/keep-out-zones và trả về zones + version', async () => {
      const mockDto = {
        pageId: DEFAULT_PAGE_ID,
        zones: [{ x: 0.1, y: 0.2, width: 0.3, height: 0.25, label: 'Mặt nhân vật', panelId: null }],
        version: 3,
        updatedAt: '2026-11-21T14:00:00Z',
      };
      get.mockResolvedValue({ data: mockDto });

      const res = await pageService.getKeepOutZones(DEFAULT_PAGE_ID);

      expect(get).toHaveBeenCalledWith(`/pages/${DEFAULT_PAGE_ID}/keep-out-zones`);
      expect(res).toEqual(mockDto);
    });

    it('replaceKeepOutZones gọi PUT /api/pages/{pageId}/keep-out-zones với zones và expectedVersion', async () => {
      const body = {
        zones: [{ x: 0.1, y: 0.2, width: 0.3, height: 0.2, label: 'Tay', panelId: null }],
        expectedVersion: 3,
      };
      const updated = { pageId: DEFAULT_PAGE_ID, zones: body.zones, version: 4, updatedAt: null };
      put.mockResolvedValue({ data: updated });

      const res = await pageService.replaceKeepOutZones(DEFAULT_PAGE_ID, body);

      expect(put).toHaveBeenCalledWith(`/pages/${DEFAULT_PAGE_ID}/keep-out-zones`, body);
      expect(res.version).toBe(4);
    });

    it('replaceKeepOutZones giữ nguyên status 409/400 và message từ BE khi có lỗi', async () => {
      put.mockRejectedValueOnce({
        response: {
          status: 409,
          data: {
            error: 'Vùng cấm chữ đã được người khác cập nhật. Tải lại rồi thử lại.',
            code: 'CONFLICT',
          },
        },
      });

      await expect(
        pageService.replaceKeepOutZones(DEFAULT_PAGE_ID, { zones: [], expectedVersion: 1 }),
      ).rejects.toMatchObject({
        status: 409,
        code: 'CONFLICT',
        message: 'Vùng cấm chữ đã được người khác cập nhật. Tải lại rồi thử lại.',
      });

      put.mockRejectedValueOnce({
        response: {
          status: 400,
          data: { error: 'Tối đa 50 vùng cấm mỗi trang.' },
        },
      });

      await expect(
        pageService.replaceKeepOutZones(DEFAULT_PAGE_ID, { zones: [], expectedVersion: 1 }),
      ).rejects.toMatchObject({
        status: 400,
        message: 'Tối đa 50 vùng cấm mỗi trang.',
      });
    });
  });

  describe('elementService', () => {
    it('lấy snapshot các elements của page thành công', async () => {
      const mockSnapshot = {
        pageId: DEFAULT_PAGE_ID,
        version: 2,
        pageNumber: 1,
        elements: [],
      };
      get.mockResolvedValue({ data: mockSnapshot });

      const result = await elementService.getPageSnapshot(DEFAULT_PAGE_ID);

      expect(result.elements.length).toBe(0);
      expect(get).toHaveBeenCalledWith(
        expect.stringContaining(`/pages/${DEFAULT_PAGE_ID}/elements`),
        expect.anything(),
      );
    });

    it('thêm Element mới vào Marten Event Stream thành công (202 Accepted)', async () => {
      post.mockResolvedValue({ status: 202, data: { elementId: 'elem-new', version: 3 } });

      const result = await elementService.addElement(DEFAULT_PAGE_ID, {
        elementType: 'DialogueBalloon',
        x: 100,
        y: 150,
        width: 200,
        height: 100,
        zIndex: 1,
        content: 'Xin chào!',
      });

      expect(result.elementId).toBe('elem-new');
      expect(post).toHaveBeenCalledWith(
        expect.stringContaining(`/pages/${DEFAULT_PAGE_ID}/elements`),
        expect.objectContaining({ elementType: 'DialogueBalloon' }),
      );
    });

    it('thêm Element với clientElementId an toàn khi gửi lại (NFR-09)', async () => {
      const clientElementId = '12345678-1234-1234-1234-1234567890ab';
      post.mockResolvedValue({
        status: 202,
        data: {
          elementId: clientElementId,
          pageId: DEFAULT_PAGE_ID,
          elementType: 'DialogueBalloon',
          replayed: true,
        },
      });

      const result = await elementService.addElement(DEFAULT_PAGE_ID, {
        elementType: 'DialogueBalloon',
        x: 50,
        y: 60,
        width: 150,
        height: 80,
        zIndex: 2,
        clientElementId,
      });

      expect(result.elementId).toBe(clientElementId);
      expect(result.replayed).toBe(true);
      expect(post).toHaveBeenCalledWith(
        expect.stringContaining(`/pages/${DEFAULT_PAGE_ID}/elements`),
        expect.objectContaining({ clientElementId }),
      );
    });

    it('thêm Element ảnh với layer, rotation, bibleEntryId và panelId thành công', async () => {
      post.mockResolvedValue({
        status: 201,
        data: {
          elementId: 'elem-img-1',
          pageId: DEFAULT_PAGE_ID,
          elementType: 'CHARACTER_INSTANCE',
          panelId: 'p-1',
          rotation: 45,
          bibleEntryId: 'be-1',
          assetId: 'asset-1',
        },
      });

      const result = await elementService.addElement(DEFAULT_PAGE_ID, {
        elementType: 'CHARACTER_INSTANCE',
        x: 100,
        y: 150,
        width: 300,
        height: 400,
        zIndex: 3,
        panelId: 'p-1',
        rotation: 45,
        bibleEntryId: 'be-1',
        assetId: 'asset-1',
      });

      expect(result.elementId).toBe('elem-img-1');
      expect(result.elementType).toBe('CHARACTER_INSTANCE');
      expect(result.panelId).toBe('p-1');
      expect(result.rotation).toBe(45);
      expect(post).toHaveBeenCalledWith(
        expect.stringContaining(`/pages/${DEFAULT_PAGE_ID}/elements`),
        expect.objectContaining({
          elementType: 'CHARACTER_INSTANCE',
          panelId: 'p-1',
          rotation: 45,
          bibleEntryId: 'be-1',
          assetId: 'asset-1',
        }),
      );
    });

    it('di chuyển Element với expectedElementVersion, newRotation và newZIndex thành công', async () => {
      put.mockResolvedValue({ status: 200, data: { message: 'Element moved successfully' } });

      const result = await elementService.moveElement(DEFAULT_PAGE_ID, 'elem-1', {
        newX: 120,
        newY: 160,
        newWidth: 220,
        newHeight: 110,
        expectedElementVersion: 2,
        newRotation: 90,
        newZIndex: 5,
      });

      expect(result.message).toBe('Element moved successfully');
      expect(put).toHaveBeenCalledWith(
        expect.stringContaining('/position'),
        expect.objectContaining({
          expectedElementVersion: 2,
          newRotation: 90,
          newZIndex: 5,
        }),
      );
    });

    it('cập nhật text của element và gán scriptLineId thành công', async () => {
      put.mockResolvedValue({
        status: 200,
        data: { elementId: 'elem-1', content: 'Thoại mới', scriptLineId: 'line-1' },
      });

      const result = await elementService.updateElementText(DEFAULT_PAGE_ID, 'elem-1', {
        content: 'Thoại mới',
        scriptLineId: 'line-1',
        expectedElementVersion: 2,
      });

      expect(result.content).toBe('Thoại mới');
      expect(put).toHaveBeenCalledWith(
        expect.stringContaining('/text'),
        expect.objectContaining({ content: 'Thoại mới', scriptLineId: 'line-1' }),
      );
    });

    it('ghi đè thứ tự đọc của element thành công', async () => {
      put.mockResolvedValue({ status: 200, data: { message: 'Reading order updated' } });

      const result = await elementService.setReadingOrder(DEFAULT_PAGE_ID, 'elem-1', {
        readingOrder: 3,
        expectedElementVersion: 2,
      });

      expect(result.message).toBe('Reading order updated');
      expect(put).toHaveBeenCalledWith(
        expect.stringContaining('/reading-order'),
        expect.objectContaining({ readingOrder: 3 }),
      );
    });

    it('xác nhận cảnh báo tràn chữ overflow-ack thành công', async () => {
      post.mockResolvedValue({ status: 202, data: { message: 'Overflow acknowledged' } });

      const result = await elementService.acknowledgeOverflow(DEFAULT_PAGE_ID, 'elem-1', {
        reason: 'Chữ cố tình để dài tạo hiệu ứng kịch tính',
      });

      expect(result.message).toBe('Overflow acknowledged');
      expect(post).toHaveBeenCalledWith(
        expect.stringContaining('/overflow-ack'),
        expect.objectContaining({ reason: 'Chữ cố tình để dài tạo hiệu ứng kịch tính' }),
      );
    });

    it('xóa element với expectedElementVersion truyền query param', async () => {
      del.mockResolvedValue({
        status: 200,
        data: { message: 'Element removed', elementId: 'elem-1', canRestore: true },
      });

      const result = await elementService.removeElement(DEFAULT_PAGE_ID, 'elem-1', 4);

      expect(result.canRestore).toBe(true);
      expect(del).toHaveBeenCalledWith(
        expect.stringContaining('/elements/'),
        expect.objectContaining({
          params: expect.objectContaining({ expectedElementVersion: 4 }),
        }),
      );
    });

    it('bắt lỗi ELEMENT_VERSION_CONFLICT và ném thông báo tiếng Việt chuẩn', async () => {
      put.mockRejectedValue({
        response: {
          status: 409,
          data: {
            code: 'CONFLICT',
            conflict: 'ELEMENT_VERSION_CONFLICT',
            message: 'Element version mismatch',
          },
        },
      });

      await expect(
        elementService.moveElement(DEFAULT_PAGE_ID, 'elem-1', {
          newX: 10,
          newY: 20,
          newWidth: 100,
          newHeight: 50,
          expectedElementVersion: 1,
        }),
      ).rejects.toMatchObject({
        conflict: 'ELEMENT_VERSION_CONFLICT',
        message: 'Phần tử vừa bị chỉnh sửa bởi thao tác khác. Tải lại để lấy bản mới nhất.',
      });
    });
  });
});
