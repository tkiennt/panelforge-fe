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

vi.mock('./admin.service', () => ({
  downloadBlob: vi.fn(),
}));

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

  it('calls createDraft, previewPrompt, createBatch, and listPanelDrafts with exact BE routes', async () => {
    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: { id: 'd1', status: 'Queued' } });
    const created = await aiImageDraftsService.createDraft('ser-1', 'pan-1', {
      purpose: 'Draft',
      backgroundOnly: true,
      instruction: 'mưa đêm',
      usePreviousPanel: true,
    });
    expect(created.id).toBe('d1');
    expect(axiosClient.post).toHaveBeenCalledWith('/series/ser-1/panels/pan-1/ai-image-drafts', {
      purpose: 'Draft',
      backgroundOnly: true,
      instruction: 'mưa đêm',
      usePreviousPanel: true,
    });

    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: {
        id: '00000000-0000-0000-0000-000000000000',
        editablePrompt: 'p',
        lockedConstraints: 'lock',
      },
    });
    await aiImageDraftsService.previewPrompt('ser-1', 'pan-1', { purpose: 'Draft' });
    expect(axiosClient.post).toHaveBeenCalledWith(
      '/series/ser-1/panels/pan-1/ai-image-drafts/preview',
      { purpose: 'Draft' },
    );

    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: [{ panelId: 'pan-1' }] });
    await aiImageDraftsService.createBatch('ser-1', {
      panelIds: ['pan-1', 'pan-2'],
      purpose: 'Draft',
    });
    expect(axiosClient.post).toHaveBeenCalledWith('/series/ser-1/ai-image-drafts/batch', {
      panelIds: ['pan-1', 'pan-2'],
      purpose: 'Draft',
    });

    vi.mocked(axiosClient.get).mockResolvedValueOnce({ data: [] });
    await aiImageDraftsService.listPanelDrafts('ser-1', 'pan-1', true);
    expect(axiosClient.get).toHaveBeenCalledWith('/series/ser-1/panels/pan-1/ai-image-drafts', {
      params: { includeDiscarded: true },
    });
  });

  it('calls useDraft, discardDraft, regenerateDraft, version graph, and usage endpoints', async () => {
    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: { id: 'art-1', versionNumber: 2 } });
    const art = await aiImageDraftsService.useDraft('ser-1', 'd1');
    expect(art.id).toBe('art-1');
    expect(axiosClient.post).toHaveBeenCalledWith('/series/ser-1/ai-image-drafts/d1/use');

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
      aiImageDraftsService.createDraft('ser-1', 'pan-1', { purpose: 'Draft' }),
    ).rejects.toMatchObject({
      status: 429,
      code: 'DAILY_IMAGE_QUOTA_EXCEEDED',
      message: 'Đã hết hạn mức ảnh ngày.',
    });

    vi.mocked(axiosClient.post).mockRejectedValueOnce({
      response: { status: 403, data: {} },
    });
    try {
      await aiImageDraftsService.useDraft('ser-1', 'd1');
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

  it('downloadDraftImage calls POST .../download (blob) and parses 403/409 JSON errors from Blob (TASK-425.39)', async () => {
    const pngBlob = new Blob(['png-bytes'], { type: 'image/png' });
    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: pngBlob,
      headers: { 'content-disposition': 'attachment; filename="ai-draft-1.png"' },
    });

    await aiImageDraftsService.downloadDraftImage('ser-1', 'd-1');
    expect(axiosClient.post).toHaveBeenCalledWith(
      '/series/ser-1/ai-image-drafts/d-1/download',
      null,
      { responseType: 'blob' },
    );

    // 403 error returned as JSON Blob (e.g. SuggestOnly / Reference / not holding stage)
    const err403Blob = new Blob(
      [
        JSON.stringify({
          code: 'FORBIDDEN',
          error: 'Ảnh tham khảo chỉ để xem, không tải ảnh gốc được.',
        }),
      ],
      { type: 'application/json' },
    );
    vi.mocked(axiosClient.post).mockRejectedValueOnce({
      response: { status: 403, data: err403Blob },
    });
    await expect(aiImageDraftsService.downloadDraftImage('ser-1', 'd-ref')).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
      message: 'Ảnh tham khảo chỉ để xem, không tải ảnh gốc được.',
    });

    // 409 error returned as JSON Blob (prior approved version changed)
    const err409Blob = new Blob(
      [
        JSON.stringify({
          code: 'CONFLICT',
          error: 'Bản đã duyệt của bước trước đã đổi sau khi sinh nháp. Sinh lại từ bản mới.',
        }),
      ],
      { type: 'application/json' },
    );
    vi.mocked(axiosClient.post).mockRejectedValueOnce({
      response: { status: 409, data: err409Blob },
    });
    await expect(aiImageDraftsService.downloadDraftImage('ser-1', 'd-stale')).rejects.toMatchObject(
      {
        status: 409,
        code: 'CONFLICT',
        message: 'Bản đã duyệt của bước trước đã đổi sau khi sinh nháp. Sinh lại từ bản mới.',
      },
    );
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
});
