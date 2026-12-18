import { describe, it, expect, vi, beforeEach } from 'vitest';
import axiosClient from '@/api/axiosClient';
import {
  aiImageDraftsService,
  AiImageApiError,
  formatAiDownloadRefs,
  hasDeclinedAiDownload,
  isActiveDraftStatus,
  isAiDownloadBasedArtwork,
  isAiOriginatedArtwork,
} from './aiImageDrafts.service';

vi.mock('@/api/axiosClient', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

describe('aiImageDraftsService (TASK-425.10 / TASK-425.20)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls listBibleDrafts, createBibleDraft with targetRevisionId, and useBibleDraft with expectedVersionNumber', async () => {
    vi.mocked(axiosClient.get).mockResolvedValueOnce({
      data: [{ id: 'sheet-1', status: 'Ready' }],
    });
    const drafts = await aiImageDraftsService.listBibleDrafts('ser-1', 'ent-1');
    expect(drafts).toHaveLength(1);
    expect(axiosClient.get).toHaveBeenCalledWith(
      '/series/ser-1/bible/entries/ent-1/ai-image-drafts',
    );

    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: { id: 'sheet-2', bibleEntryId: 'ent-1', status: 'Queued' },
    });
    const created = await aiImageDraftsService.createBibleDraft('ser-1', 'ent-1', {
      instruction: '  màu ấm  ',
      targetRevisionId: 'rev-1',
    });
    expect(created.id).toBe('sheet-2');
    expect(axiosClient.post).toHaveBeenCalledWith(
      '/series/ser-1/bible/entries/ent-1/ai-image-drafts',
      { instruction: 'màu ấm', targetRevisionId: 'rev-1' },
    );

    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: {
        id: 'rev-2',
        bibleEntryId: 'ent-1',
        versionNumber: 3,
        reviewStatus: 'ConceptSubmitted',
      },
    });
    const rev = await aiImageDraftsService.useBibleDraft('ser-1', 'sheet-1', {
      targetRevisionId: 'rev-1',
      expectedVersionNumber: 2,
    });
    expect(rev.id).toBe('rev-2');
    expect(axiosClient.post).toHaveBeenCalledWith(
      '/series/ser-1/ai-image-drafts/sheet-1/use-in-bible',
      {
        targetRevisionId: 'rev-1',
        expectedVersionNumber: 2,
      },
    );
  });

  it('calls discardDraft, regenerateDraft, version graph, and usage endpoints', async () => {
    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: { id: 'd1', status: 'Discarded' } });
    await aiImageDraftsService.discardDraft('ser-1', 'd1');
    expect(axiosClient.post).toHaveBeenCalledWith('/series/ser-1/ai-image-drafts/d1/discard');

    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: { id: 'd2', status: 'Queued' } });
    await aiImageDraftsService.regenerateDraft('ser-1', 'd1', 'đổi góc rộng hơn');
    expect(axiosClient.post).toHaveBeenCalledWith('/series/ser-1/ai-image-drafts/d1/regenerate', {
      instruction: 'đổi góc rộng hơn',
    });

    vi.mocked(axiosClient.get).mockResolvedValueOnce({
      data: { panelId: 'pan-1', pageId: 'pg-1', stages: [], references: [] },
    });
    await aiImageDraftsService.getPanelVersionGraph('ser-1', 'pan-1');
    expect(axiosClient.get).toHaveBeenCalledWith('/series/ser-1/panels/pan-1/ai-version-graph');

    vi.mocked(axiosClient.get).mockResolvedValueOnce({ data: { generated: 5 } });
    await aiImageDraftsService.getSeriesUsage('ser-1', { from: '2026-12-01', to: '2026-12-03' });
    expect(axiosClient.get).toHaveBeenCalledWith('/series/ser-1/ai-image-usage', {
      params: { from: '2026-12-01', to: '2026-12-03' },
    });

    vi.mocked(axiosClient.get).mockResolvedValueOnce({ data: { generated: 12 } });
    await aiImageDraftsService.getWorkspaceUsage('ws-1');
    expect(axiosClient.get).toHaveBeenCalledWith('/workspaces/ws-1/ai-image-usage', {
      params: undefined,
    });
  });

  it('maps 403 / 409 / 429 / 503 server errors into typed AiImageApiError preserving status and code', async () => {
    vi.mocked(axiosClient.post).mockRejectedValueOnce({
      response: {
        status: 429,
        data: { code: 'DAILY_IMAGE_QUOTA_EXCEEDED', error: 'Đã hết hạn mức ảnh ngày.' },
      },
    });
    await expect(
      aiImageDraftsService.createBibleDraft('ser-1', 'ent-1', { instruction: 'mưa' }),
    ).rejects.toMatchObject({
      status: 429,
      code: 'DAILY_IMAGE_QUOTA_EXCEEDED',
      message: 'Đã hết hạn mức ảnh ngày.',
    });

    vi.mocked(axiosClient.post).mockRejectedValueOnce({
      response: { status: 403, data: {} },
    });
    try {
      await aiImageDraftsService.useBibleDraft('ser-1', 'd1');
      expect.fail('Should throw AiImageApiError');
    } catch (err) {
      expect(err).toBeInstanceOf(AiImageApiError);
      expect((err as AiImageApiError).status).toBe(403);
    }
  });

  it('helper predicates identify active draft statuses and AI-originated artwork versions', () => {
    expect(isActiveDraftStatus('Queued')).toBe(true);
    expect(isActiveDraftStatus('Running')).toBe(true);
    expect(isActiveDraftStatus('Ready')).toBe(false);
    expect(isActiveDraftStatus('Discarded')).toBe(false);

    expect(isAiOriginatedArtwork({ sourceAiImageDraftId: 'd-1' })).toBe(true);
    expect(isAiOriginatedArtwork({ sourceAiSuggestionId: 's-1' })).toBe(true);
    expect(isAiOriginatedArtwork({ hasAiLineage: true })).toBe(true);
    expect(isAiOriginatedArtwork({ aiDownloadDraftIds: ['d-1'], aiDownloadDeclined: false })).toBe(
      true,
    );
    expect(isAiOriginatedArtwork({ aiDownloadDraftIds: ['d-1'], aiDownloadDeclined: true })).toBe(
      false,
    );
    expect(isAiOriginatedArtwork({ sourceAiImageDraftId: null, sourceAiSuggestionId: null })).toBe(
      false,
    );

    expect(
      isAiDownloadBasedArtwork({ aiDownloadDraftIds: ['d-1'], aiDownloadDeclined: false }),
    ).toBe(true);
    expect(
      isAiDownloadBasedArtwork({
        sourceAiImageDraftId: 'd-1',
        aiDownloadDraftIds: ['d-1'],
        aiDownloadDeclined: false,
      }),
    ).toBe(false);
    expect(hasDeclinedAiDownload({ aiDownloadDraftIds: ['d-1'], aiDownloadDeclined: true })).toBe(
      true,
    );
    expect(
      formatAiDownloadRefs(
        ['draft-a', 'draft-b'],
        new Map([
          ['draft-a', 1],
          ['draft-b', 3],
        ]),
      ),
    ).toBe('#1, #3');
    expect(formatAiDownloadRefs(['abcdef123456'])).toBe('#abcdef');
  });

  it('calls page estimate, createPageDraft, listPageDrafts, and regenerateDraft for full-page AI workflow', async () => {
    vi.mocked(axiosClient.get).mockResolvedValueOnce({
      data: {
        estimatedTokens: 1200,
        reservedTokens: 1500,
        remainingTokens: 8000,
        triesUsed: 1,
        triesLimit: 5,
        canGenerate: true,
        reasons: [],
      },
    });
    const estimate = await aiImageDraftsService.getPageEstimate('chap-1', 'page-1', {
      stageId: 'st-pencil',
    });
    expect(estimate.canGenerate).toBe(true);
    expect(axiosClient.get).toHaveBeenCalledWith(
      '/chapters/chap-1/pages/page-1/ai-image-estimate',
      { params: { stageId: 'st-pencil', kind: 'Page' } },
    );

    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: { id: 'draft-page-1', kind: 'Page', status: 'Queued', triesUsed: 2, triesLimit: 5 },
    });
    const created = await aiImageDraftsService.createPageDraft('chap-1', 'page-1', {
      stageId: 'st-pencil',
      instruction: '  mưa đêm đậm nét  ',
    });
    expect(created.id).toBe('draft-page-1');
    expect(axiosClient.post).toHaveBeenCalledWith('/chapters/chap-1/pages/page-1/ai-image-drafts', {
      stageId: 'st-pencil',
      instruction: 'mưa đêm đậm nét',
    });

    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: { id: 'draft-page-2', kind: 'Page', status: 'Queued' },
    });
    await aiImageDraftsService.createPageDraft('chap-1', 'page-1', {
      stageId: 'st-pencil',
      instruction: '   ',
    });
    expect(axiosClient.post).toHaveBeenLastCalledWith(
      '/chapters/chap-1/pages/page-1/ai-image-drafts',
      { stageId: 'st-pencil' },
    );

    vi.mocked(axiosClient.get).mockResolvedValueOnce({ data: [{ id: 'draft-page-1' }] });
    const list = await aiImageDraftsService.listPageDrafts('chap-1', 'page-1', {
      stageId: 'st-pencil',
      includeDiscarded: false,
    });
    expect(list).toHaveLength(1);
    expect(axiosClient.get).toHaveBeenLastCalledWith(
      '/chapters/chap-1/pages/page-1/ai-image-drafts',
      { params: { stageId: 'st-pencil', includeDiscarded: false } },
    );

    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: { id: 'draft-page-3', status: 'Queued' },
    });
    await aiImageDraftsService.regenerateDraft('ser-1', 'draft-page-1', 'tăng tương phản', {
      allowEmptyInstruction: true,
    });
    expect(axiosClient.post).toHaveBeenLastCalledWith(
      '/series/ser-1/ai-image-drafts/draft-page-1/regenerate',
      { instruction: 'tăng tương phản' },
    );
    const lastRegenPayload = vi.mocked(axiosClient.post).mock.calls.at(-1)?.[1] as Record<
      string,
      unknown
    >;
    expect(lastRegenPayload).not.toHaveProperty('editedPrompt');
    expect(lastRegenPayload).not.toHaveProperty('useParentAsReference');

    // Khi xoá trống lời dặn với allowEmptyInstruction: true -> gửi instruction: "" để BE xoá lời dặn cũ
    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: { id: 'draft-page-4', status: 'Queued' },
    });
    await aiImageDraftsService.regenerateDraft('ser-1', 'draft-page-1', '   ', {
      allowEmptyInstruction: true,
    });
    expect(axiosClient.post).toHaveBeenLastCalledWith(
      '/series/ser-1/ai-image-drafts/draft-page-1/regenerate',
      { instruction: '' },
    );

    // Các màn panel / Model Sheet gọi regenerateDraft mặc định vẫn giữ cách bỏ field khi rỗng
    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: { id: 'draft-panel-1', status: 'Queued' },
    });
    await aiImageDraftsService.regenerateDraft('ser-1', 'draft-panel-0', '   ');
    expect(axiosClient.post).toHaveBeenLastCalledWith(
      '/series/ser-1/ai-image-drafts/draft-panel-0/regenerate',
      {},
    );

    vi.mocked(axiosClient.post).mockRejectedValueOnce({
      response: {
        status: 400,
        data: {
          code: 'AI_BLOCKED_TERMS',
          error: 'Instruction blocked.',
          details: { code: 'AI_BLOCKED_TERMS', terms: ['badword'] },
        },
      },
    });
    await expect(
      aiImageDraftsService.createPageDraft('chap-1', 'page-1', {
        stageId: 'st-pencil',
        instruction: 'badword',
      }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'AI_BLOCKED_TERMS',
      message: 'Instruction blocked.',
      details: { code: 'AI_BLOCKED_TERMS', terms: ['badword'] },
    });

    // Khi BE không trả data.details -> details giữ nguyên undefined (không gom cả data)
    vi.mocked(axiosClient.post).mockRejectedValueOnce({
      response: { status: 409, data: { code: 'CONFLICT', error: 'Conflict' } },
    });
    await expect(
      aiImageDraftsService.createPageDraft('chap-1', 'page-1', { stageId: 'st-pencil' }),
    ).rejects.toMatchObject({ status: 409, code: 'CONFLICT', details: undefined });
  });

  it('calls useDraft with optional acceptOutdatedContent and maps 409 AI_DRAFT_OUTDATED / check-issue details', async () => {
    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: { id: 'asset-ref-1', versionNumber: 3, fileName: 'ai-page.png' },
    });
    const usedDefault = await aiImageDraftsService.useDraft('ser-1', 'draft-1');
    expect(usedDefault.id).toBe('asset-ref-1');
    expect(axiosClient.post).toHaveBeenCalledWith('/series/ser-1/ai-image-drafts/draft-1/use', {});

    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: { id: 'asset-ref-2', versionNumber: 4, fileName: 'ai-page.png' },
    });
    const usedAccepted = await aiImageDraftsService.useDraft('ser-1', 'draft-1', {
      acceptOutdatedContent: true,
    });
    expect(usedAccepted.versionNumber).toBe(4);
    expect(axiosClient.post).toHaveBeenLastCalledWith('/series/ser-1/ai-image-drafts/draft-1/use', {
      acceptOutdatedContent: true,
    });

    vi.mocked(axiosClient.post).mockRejectedValueOnce({
      response: {
        status: 409,
        data: { code: 'AI_DRAFT_OUTDATED', error: 'Kịch bản trang đã đổi.' },
      },
    });
    await expect(aiImageDraftsService.useDraft('ser-1', 'draft-1')).rejects.toMatchObject({
      status: 409,
      code: 'AI_DRAFT_OUTDATED',
      message: 'Kịch bản trang đã đổi.',
    });

    vi.mocked(axiosClient.post).mockRejectedValueOnce({
      response: {
        status: 409,
        data: {
          code: 'CONFLICT',
          error: 'Nháp không đạt kiểm tra.',
          details: [{ code: 'SLOT_EMPTY', message: 'Empty slot', panelId: 'pan-1' }],
        },
      },
    });
    await expect(aiImageDraftsService.useDraft('ser-1', 'draft-1')).rejects.toMatchObject({
      status: 409,
      code: 'CONFLICT',
      details: [{ code: 'SLOT_EMPTY', message: 'Empty slot', panelId: 'pan-1' }],
    });
  });

  it('calls downloadDraft, extracts Content-Disposition or mime fallback filename, and decodes 409 blob errors', async () => {
    const pngBlob = new Blob(['png-data'], { type: 'image/png' });
    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: pngBlob,
      headers: { 'content-disposition': 'attachment; filename="trang-1-ban-2.png"' },
    });
    const withQuotedHeader = await aiImageDraftsService.downloadDraft('ser-1', 'draft-1', {
      pageNumber: 1,
      draftNumber: 2,
    });
    expect(axiosClient.post).toHaveBeenCalledWith(
      '/series/ser-1/ai-image-drafts/draft-1/download',
      null,
      { responseType: 'blob' },
    );
    expect(withQuotedHeader).toEqual({ blob: pngBlob, fileName: 'trang-1-ban-2.png' });

    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: pngBlob,
      headers: {
        'content-disposition':
          "attachment; filename=fallback.png; filename*=UTF-8''ai%20trang%203.png",
      },
    });
    const withUtf8Header = await aiImageDraftsService.downloadDraft('ser-1', 'draft-1');
    expect(withUtf8Header.fileName).toBe('ai trang 3.png');

    const webpBlob = new Blob(['webp-data'], { type: 'image/webp' });
    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: webpBlob,
      headers: {},
    });
    const withWebpFallback = await aiImageDraftsService.downloadDraft('ser-1', 'draft-1', {
      pageNumber: 5,
      draftNumber: 3,
    });
    expect(withWebpFallback.fileName).toBe('ai-trang-5-3.webp');

    const jpgBlob = new Blob(['jpg-data'], { type: 'image/jpeg' });
    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: jpgBlob,
      headers: {},
    });
    const withJpgFallback = await aiImageDraftsService.downloadDraft('ser-1', 'draft-1', {
      pageNumber: 2,
      draftNumber: 1,
    });
    expect(withJpgFallback.fileName).toBe('ai-trang-2-1.jpg');

    const errorJsonBlob = {
      text: vi.fn().mockResolvedValue(
        JSON.stringify({
          code: 'CONFLICT',
          error: 'Bản đã duyệt bước trước đã đổi.',
        }),
      ),
    };
    vi.mocked(axiosClient.post).mockRejectedValueOnce({
      response: { status: 409, data: errorJsonBlob },
    });
    await expect(aiImageDraftsService.downloadDraft('ser-1', 'draft-1')).rejects.toMatchObject({
      status: 409,
      code: 'CONFLICT',
      message: 'Bản đã duyệt bước trước đã đổi.',
    });
  });

  it('calls getPatchEstimate without stageId and createPatchDraft for panel patch workflow', async () => {
    vi.mocked(axiosClient.get).mockResolvedValueOnce({
      data: {
        estimatedTokens: 900,
        reservedTokens: 1100,
        remainingTokens: 6000,
        triesUsed: 2,
        triesLimit: 7,
        canGenerate: true,
        reasons: [],
      },
    });
    const estimate = await aiImageDraftsService.getPatchEstimate('chap-1', 'page-2', {
      panelId: 'pan-2',
      changeRequestId: 'cr-9',
    });
    expect(estimate.triesLimit).toBe(7);
    expect(axiosClient.get).toHaveBeenCalledWith(
      '/chapters/chap-1/pages/page-2/ai-image-estimate',
      {
        params: {
          kind: 'Patch',
          panelId: 'pan-2',
          changeRequestId: 'cr-9',
        },
      },
    );
    const estParams = vi.mocked(axiosClient.get).mock.calls[0]?.[1]?.params as Record<
      string,
      unknown
    >;
    expect(estParams).not.toHaveProperty('stageId');

    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: {
        id: 'draft-patch-1',
        kind: 'Patch',
        status: 'Queued',
        patchPanelId: 'pan-2',
        baseReferenceId: 'asset-base-1',
        changeRequestId: 'cr-9',
        triesUsed: 3,
        triesLimit: 7,
      },
    });
    const created = await aiImageDraftsService.createPatchDraft('chap-1', 'page-2', {
      changeRequestId: 'cr-9',
      panelId: 'pan-2',
    });
    expect(created.kind).toBe('Patch');
    expect(created.patchPanelId).toBe('pan-2');
    expect(created.baseReferenceId).toBe('asset-base-1');
    expect(created.changeRequestId).toBe('cr-9');
    expect(axiosClient.post).toHaveBeenCalledWith(
      '/chapters/chap-1/pages/page-2/ai-image-drafts/patch',
      {
        changeRequestId: 'cr-9',
        panelId: 'pan-2',
      },
    );

    vi.mocked(axiosClient.post).mockRejectedValueOnce({
      response: {
        status: 409,
        data: { code: 'PATCH_BASE_REQUIRED', error: 'Chưa có bản cả trang mới nhất.' },
      },
    });
    await expect(
      aiImageDraftsService.createPatchDraft('chap-1', 'page-2', {
        changeRequestId: 'cr-9',
        panelId: 'pan-2',
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'PATCH_BASE_REQUIRED',
      message: 'Chưa có bản cả trang mới nhất.',
    });
  });
});
