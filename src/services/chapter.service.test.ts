// src/services/chapter.service.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import axiosClient from '../api/axiosClient';
import { chapterService } from './chapter.service';
import type { ChapterScriptBody } from '@/roles/writer/components/script/flow/scriptFlowAdapter';

vi.mock('../api/axiosClient', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

describe('chapterService - saveChapterScript & submitChapterScript (SCR-14)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const dummyBody: ChapterScriptBody = {
    expectedRevisionId: 'rev-1',
    pages: [
      {
        id: 'p-1',
        number: 1,
        panels: [
          {
            id: 'pan-1',
            number: 1,
            direction: 'Toàn cảnh',
            castRevisions: null,
            lines: [],
          },
        ],
      },
    ],
  };

  describe('saveChapterScript', () => {
    it('gọi PUT /chapters/{id}/script với body và message', async () => {
      const mockResult = {
        revisionId: 'rev-2',
        versionNumber: 2,
        created: true,
        warnings: ['Trang 2 đã có artwork nên được giữ lại dù không còn trong kịch bản.'],
      };
      vi.mocked(axiosClient.put).mockResolvedValueOnce({ data: mockResult });

      const res = await chapterService.saveChapterScript('chap-1', dummyBody, 'Lưu kịch bản');
      expect(axiosClient.put).toHaveBeenCalledWith('/chapters/chap-1/script', dummyBody, {
        params: { message: 'Lưu kịch bản' },
      });
      expect(res).toEqual(mockResult);
    });

    it('bắt lỗi 409 CONFLICT và gán status 409, code CONFLICT', async () => {
      const axiosErr = {
        response: {
          status: 409,
          data: {
            message: 'Kịch bản đã có phiên bản khác do người khác lưu trước đó.',
            code: 'CONFLICT',
          },
        },
      };
      vi.mocked(axiosClient.put).mockRejectedValueOnce(axiosErr);

      await expect(chapterService.saveChapterScript('chap-1', dummyBody)).rejects.toMatchObject({
        status: 409,
        code: 'CONFLICT',
      });
    });
  });

  describe('submitChapterScript', () => {
    it('gọi POST /chapters/{id}/script/submit với body và message', async () => {
      const mockResult = {
        revisionId: 'rev-3',
        versionNumber: 3,
        created: true,
        warnings: [],
        chapter: { id: 'chap-1', scriptStatus: 'InReview' },
      };
      vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: mockResult });

      const res = await chapterService.submitChapterScript('chap-1', dummyBody, 'Gửi duyệt');
      expect(axiosClient.post).toHaveBeenCalledWith('/chapters/chap-1/script/submit', dummyBody, {
        params: { message: 'Gửi duyệt' },
      });
      expect(res).toEqual(mockResult);
    });

    it('bắt lỗi 409 CONFLICT và gán status 409, code CONFLICT', async () => {
      const axiosErr = {
        response: {
          status: 409,
          data: {
            message: 'Kịch bản đã bị sửa bởi người khác, vui lòng tải lại.',
          },
        },
      };
      vi.mocked(axiosClient.post).mockRejectedValueOnce(axiosErr);

      await expect(chapterService.submitChapterScript('chap-1', dummyBody)).rejects.toMatchObject({
        status: 409,
        code: 'CONFLICT',
      });
    });

    it('bắt lỗi 409 UNSAVED_SCRIPT_DRAFT giữ nguyên code để UI gợi ý Lưu trước (D9c)', async () => {
      const axiosErr = {
        response: {
          status: 409,
          data: {
            error:
              'Còn bản nháp tự lưu chưa lưu thành phiên bản. Bấm Lưu (hoặc Gửi duyệt từ trình soạn thảo) rồi gửi lại.',
            code: 'UNSAVED_SCRIPT_DRAFT',
          },
        },
      };
      vi.mocked(axiosClient.post).mockRejectedValueOnce(axiosErr);

      await expect(chapterService.submitChapterScript('chap-1', dummyBody)).rejects.toMatchObject({
        status: 409,
        code: 'UNSAVED_SCRIPT_DRAFT',
      });
    });
  });

  describe('script working-copy autosave & draft (D9c / SCR-42)', () => {
    it('getScriptWorkingCopyDraft trả bản nháp khi 200 và trả null khi 204', async () => {
      const mockDraft = {
        baseVersionId: 'rev-1',
        isBaseOutdated: false,
        writerUserId: 'writer-1',
        lineCount: 2,
        updatedAt: '2026-11-28T17:10:00Z',
        pages: dummyBody.pages ?? [],
      };
      vi.mocked(axiosClient.get).mockResolvedValueOnce({ status: 200, data: mockDraft });
      expect(await chapterService.getScriptWorkingCopyDraft('chap-1')).toEqual(mockDraft);
      expect(axiosClient.get).toHaveBeenCalledWith('/chapters/chap-1/script/working-copy');

      vi.mocked(axiosClient.get).mockResolvedValueOnce({ status: 204, data: '' });
      expect(await chapterService.getScriptWorkingCopyDraft('chap-1')).toBeNull();
    });

    it('saveScriptWorkingCopy gọi PUT /chapters/{id}/script/working-copy và chuẩn hoá 409', async () => {
      const summary = {
        baseVersionId: 'rev-1',
        lineCount: 1,
        contentHash: 'hash-wc',
        updatedAt: '2026-11-28T17:12:00Z',
      };
      vi.mocked(axiosClient.put).mockResolvedValueOnce({ data: summary });

      const res = await chapterService.saveScriptWorkingCopy('chap-1', {
        baseVersionId: 'rev-1',
        pages: dummyBody.pages,
      });
      expect(axiosClient.put).toHaveBeenCalledWith('/chapters/chap-1/script/working-copy', {
        baseVersionId: 'rev-1',
        pages: dummyBody.pages,
      });
      expect(res).toEqual(summary);

      vi.mocked(axiosClient.put).mockRejectedValueOnce({
        response: {
          status: 409,
          data: {
            error: 'Writer khác đang có bản nháp tự lưu chưa lưu của chương này.',
            code: 'CONFLICT',
          },
        },
      });
      await expect(
        chapterService.saveScriptWorkingCopy('chap-1', {
          baseVersionId: 'rev-1',
          pages: dummyBody.pages,
        }),
      ).rejects.toMatchObject({
        status: 409,
        code: 'CONFLICT',
      });
    });

    it('discardScriptWorkingCopy gọi DELETE /chapters/{id}/script/working-copy', async () => {
      vi.mocked(axiosClient.delete).mockResolvedValueOnce({ data: true });
      expect(await chapterService.discardScriptWorkingCopy('chap-1')).toBe(true);
      expect(axiosClient.delete).toHaveBeenCalledWith('/chapters/chap-1/script/working-copy');
    });
  });

  describe('startProduction (Gate 1)', () => {
    it('gọi POST /chapters/{id}/start-production với payload giao trang', async () => {
      const payload = {
        pageAssignments: [{ artistId: 'artist-1', pageFrom: 1, pageTo: 5 }],
        lettererAssignments: [{ artistId: 'letterer-1', pageFrom: 1, pageTo: 5 }],
      };
      const mockResult = {
        chapter: { id: 'chap-1', status: 'InProduction' } as any,
        assignments: [],
        lots: [{ id: 'lot-1', chapterId: 'chap-1', taskIds: ['task-1'] } as any],
      };
      vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: mockResult });

      const res = await chapterService.startProduction('chap-1', payload);
      expect(axiosClient.post).toHaveBeenCalledWith('/chapters/chap-1/start-production', payload);
      expect(res).toEqual(mockResult);
    });

    it('bắt lỗi 409 CONFLICT kèm message và danh sách blockers', async () => {
      const axiosErr = {
        response: {
          status: 409,
          data: {
            error: 'Không thể bắt đầu sản xuất do Series Bible chưa sẵn sàng.',
            code: 'CONFLICT',
            blockers: [
              {
                bibleEntryId: 'entry-1',
                entryName: 'Nhân vật A',
                revisionId: null,
                reason: 'Canon chưa khóa',
              },
            ],
          },
        },
      };
      vi.mocked(axiosClient.post).mockRejectedValueOnce(axiosErr);

      await expect(
        chapterService.startProduction('chap-1', {
          pageAssignments: [{ artistId: 'artist-1', pageFrom: 1, pageTo: 5 }],
        }),
      ).rejects.toMatchObject({
        message: 'Không thể bắt đầu sản xuất do Series Bible chưa sẵn sàng.',
        status: 409,
        code: 'CONFLICT',
        blockers: expect.arrayContaining([
          expect.objectContaining({ entryName: 'Nhân vật A', reason: 'Canon chưa khóa' }),
        ]),
      });
    });

    it('bắt lỗi 409 SCRIPT_MANIFEST_OUTDATED kèm details.changes (D2)', async () => {
      const axiosErr = {
        response: {
          status: 409,
          data: {
            error:
              'Series Bible của chương đã đổi sau khi Writer gửi duyệt (Hero). Writer cần gửi duyệt lại để Editor đọc đúng bản thiết kế đang dùng.',
            code: 'SCRIPT_MANIFEST_OUTDATED',
            details: {
              scriptVersionId: 'ver-1',
              changes: [
                {
                  bibleEntryId: 'entry-hero',
                  entryName: 'Hero',
                  panelId: 'panel-2',
                  submittedRevisionId: 'rev-1',
                  currentRevisionId: 'rev-2',
                },
              ],
            },
          },
        },
      };
      vi.mocked(axiosClient.post).mockRejectedValueOnce(axiosErr);

      await expect(
        chapterService.startProduction('chap-1', {
          pageAssignments: [{ artistId: 'artist-1', pageFrom: 1, pageTo: 5 }],
        }),
      ).rejects.toMatchObject({
        status: 409,
        code: 'SCRIPT_MANIFEST_OUTDATED',
        details: {
          scriptVersionId: 'ver-1',
          changes: [
            expect.objectContaining({
              bibleEntryId: 'entry-hero',
              entryName: 'Hero',
              panelId: 'panel-2',
              submittedRevisionId: 'rev-1',
              currentRevisionId: 'rev-2',
            }),
          ],
        },
      });
    });
  });
});
