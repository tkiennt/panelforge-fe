import { describe, expect, it } from 'vitest';
import { AiImageApiError } from '@/services/aiImageDrafts.service';
import {
  canShowArtistAiPageButton,
  canShowArtistAiPatchButton,
  mapApiErrorToMessages,
  mapDraftCheckIssue,
  mapDraftFailure,
  mapEstimateBlock,
  sortPageDraftsNewestFirst,
  type AiPageMessageContext,
} from './artistAiPageMessages';

const baseCtx: AiPageMessageContext = {
  pageNumber: 3,
  stageLabel: 'Pencil',
  triesUsed: 2,
  triesLimit: 5,
  reservedTokens: 1500,
  remainingTokens: 8000,
  panelNumberById: new Map([
    ['pan-1', 1],
    ['pan-2', 2],
    ['pan-3', 3],
  ]),
  lang: 'vi',
};

describe('canShowArtistAiPageButton', () => {
  const baseParams = {
    seriesId: 'ser-1',
    chapterId: 'chap-1',
    pageId: 'page-1',
    stageId: 'st-1',
    stageKind: 'pencil' as const,
    workspaceRole: 'ARTIST',
    isViewingPreviousStage: false,
    isPreProduction: false,
    currentUserId: 'artist-1',
    gridTasks: [
      {
        pipelineStageId: 'st-1',
        pageId: 'page-1',
        status: 'InProgress',
        assigneeUserId: 'artist-1',
      },
    ],
  };

  it('returns true for Pencil, Ink, and Color when current Artist holds the cell', () => {
    expect(canShowArtistAiPageButton({ ...baseParams, stageKind: 'pencil' })).toBe(true);
    expect(canShowArtistAiPageButton({ ...baseParams, stageKind: 'ink' })).toBe(true);
    expect(canShowArtistAiPageButton({ ...baseParams, stageKind: 'color' })).toBe(true);
    expect(
      canShowArtistAiPageButton({
        ...baseParams,
        gridTasks: [
          {
            pipelineStageId: 'st-1',
            pageId: 'page-1',
            status: 'ReworkRequired',
            assigneeUserId: 'artist-1',
          },
        ],
      }),
    ).toBe(true);
    expect(
      canShowArtistAiPageButton({
        ...baseParams,
        gridTasks: [
          {
            pipelineStageId: 'st-1',
            pageId: 'page-1',
            status: 'Submitted',
            assigneeUserId: 'artist-1',
          },
        ],
      }),
    ).toBe(true);
  });

  it('returns false for Letter stage, Letterer/Producer/Editor roles, non-holder, and read-only states', () => {
    expect(canShowArtistAiPageButton({ ...baseParams, stageKind: 'lettering' })).toBe(false);
    expect(canShowArtistAiPageButton({ ...baseParams, stageKind: null })).toBe(false);
    expect(canShowArtistAiPageButton({ ...baseParams, workspaceRole: 'LETTERER' })).toBe(false);
    expect(canShowArtistAiPageButton({ ...baseParams, workspaceRole: 'PRODUCER' })).toBe(false);
    expect(canShowArtistAiPageButton({ ...baseParams, workspaceRole: 'EDITOR' })).toBe(false);
    expect(canShowArtistAiPageButton({ ...baseParams, currentUserId: 'other-artist' })).toBe(false);
    expect(canShowArtistAiPageButton({ ...baseParams, currentUserId: null })).toBe(false);
    expect(
      canShowArtistAiPageButton({
        ...baseParams,
        gridTasks: [
          {
            pipelineStageId: 'st-1',
            pageId: 'page-1',
            status: 'Assigned',
            assigneeUserId: 'artist-1',
          },
        ],
      }),
    ).toBe(false);
    expect(
      canShowArtistAiPageButton({
        ...baseParams,
        gridTasks: [
          {
            pipelineStageId: 'st-1',
            pageId: 'page-1',
            status: 'Approved',
            assigneeUserId: 'artist-1',
          },
        ],
      }),
    ).toBe(false);
    expect(canShowArtistAiPageButton({ ...baseParams, isViewingPreviousStage: true })).toBe(false);
    expect(canShowArtistAiPageButton({ ...baseParams, isPreProduction: true })).toBe(false);
    expect(canShowArtistAiPageButton({ ...baseParams, stageId: undefined })).toBe(false);

    // Ô cấp chương (pageId: null / undefined) -> KHÔNG hiện vì BE chỉ nhận ô đúng trang
    expect(
      canShowArtistAiPageButton({
        ...baseParams,
        gridTasks: [
          {
            pipelineStageId: 'st-1',
            pageId: null,
            status: 'InProgress',
            assigneeUserId: 'artist-1',
          },
        ],
      }),
    ).toBe(false);
    expect(
      canShowArtistAiPageButton({
        ...baseParams,
        gridTasks: [
          {
            pipelineStageId: 'st-1',
            pageId: undefined,
            status: 'InProgress',
            assigneeUserId: 'artist-1',
          },
        ],
      }),
    ).toBe(false);
  });
});

describe('mapEstimateBlock', () => {
  it('maps AI_TRIES_EXHAUSTED with page, stage, tries and uploadManual CTA', () => {
    const res = mapEstimateBlock(
      { code: 'AI_TRIES_EXHAUSTED' },
      { ...baseCtx, triesUsed: 5, triesLimit: 5 },
    );
    expect(res.code).toBe('AI_TRIES_EXHAUSTED');
    expect(res.text).toContain('Trang 3 (Pencil)');
    expect(res.text).toContain('5/5');
    expect(res.text).toContain('tải bản vẽ tay');
    expect(res.ctas).toEqual(['uploadManual']);
  });

  it('distinguishes AI_QUOTA_EXCEEDED between low Studio tokens and queue full', () => {
    const lowTokens = mapEstimateBlock(
      { code: 'AI_QUOTA_EXCEEDED', message: 'Quota msg from backend' },
      { ...baseCtx, reservedTokens: 1500, remainingTokens: 500 },
    );
    expect(lowTokens.text).toContain('1.500');
    expect(lowTokens.text).toContain('500');
    expect(lowTokens.text).toContain('Không trừ lượt');
    expect(lowTokens.ctas).toEqual(['uploadManual']);

    const zeroTokens = mapEstimateBlock(
      { code: 'AI_QUOTA_EXCEEDED', message: 'Quota msg from backend' },
      { ...baseCtx, reservedTokens: 0, remainingTokens: 0 },
    );
    expect(zeroTokens.text).toContain('Không trừ lượt');
    expect(zeroTokens.ctas).toEqual(['uploadManual']);

    const queueFull = mapEstimateBlock(
      { code: 'AI_QUOTA_EXCEEDED', message: 'Hàng đợi cá nhân đang đầy 3 lượt.' },
      { ...baseCtx, reservedTokens: 1500, remainingTokens: 5000 },
    );
    expect(queueFull.text).toBe('Hàng đợi cá nhân đang đầy 3 lượt.');
    expect(queueFull.ctas).toEqual([]);

    const unlimitedQueueFull = mapEstimateBlock(
      { code: 'AI_QUOTA_EXCEEDED', message: 'Hàng đợi bộ truyện đã đầy.' },
      { ...baseCtx, reservedTokens: 1500, remainingTokens: null },
    );
    expect(unlimitedQueueFull.text).toBe('Hàng đợi bộ truyện đã đầy.');
  });

  it('maps AI_SHEET_MISSING and AI_SHEET_LIMIT without unprovided fields or model-sheet CTA', () => {
    const missing = mapEstimateBlock(
      {
        code: 'AI_SHEET_MISSING',
        entryName: 'Hana',
        variantName: 'Đồng phục trường',
      },
      baseCtx,
    );
    expect(missing.text).toContain('Hana');
    expect(missing.text).toContain('Đồng phục trường');
    expect(missing.text).toContain('chưa được Editor khoá Canon hoặc thiếu ảnh concept');
    expect(missing.text).toContain('chưa trừ token');
    expect(missing.ctas).toEqual(['drawManual']);

    const limit = mapEstimateBlock(
      {
        code: 'AI_SHEET_LIMIT',
        terms: ['Hana', 'Kenji', 'Kiếm gỗ'],
      },
      baseCtx,
    );
    expect(limit.text).toContain('Pencil');
    expect(limit.text).toContain('Hana, Kenji, Kiếm gỗ');
    expect(limit.text).toContain('Chưa trừ token');
    expect(limit.ctas).toEqual(['drawManual']);
  });

  it('maps AI_BLOCKED_TERMS, AI_DISABLED, AI_NOT_CONFIGURED, and CONFLICT', () => {
    const blocked = mapEstimateBlock(
      { code: 'AI_BLOCKED_TERMS', terms: ['máu', 'bạo lực'] },
      baseCtx,
    );
    expect(blocked.text).toContain('máu, bạo lực');
    expect(blocked.text).toContain('chưa trừ lượt hay token');
    expect(blocked.ctas).toEqual(['editInstruction', 'uploadManual']);

    const disabledWithBackendReason = mapEstimateBlock(
      { code: 'AI_DISABLED', message: 'Studio chưa cấu hình khoá AI.' },
      baseCtx,
    );
    expect(disabledWithBackendReason.text).toContain('Studio chưa cấu hình khoá AI.');
    expect(disabledWithBackendReason.text).toContain('Chưa trừ lượt hay token.');
    expect(disabledWithBackendReason.ctas).toEqual(['uploadManual']);

    const disabledFallback = mapEstimateBlock({ code: 'AI_DISABLED' }, baseCtx);
    expect(disabledFallback.text).toContain('Chưa trừ lượt hay token.');
    expect(disabledFallback.ctas).toEqual(['uploadManual']);

    const notConfigured = mapEstimateBlock({ code: 'AI_NOT_CONFIGURED' }, baseCtx);
    expect(notConfigured.text).toContain('chưa cấu hình');
    expect(notConfigured.ctas).toEqual(['uploadManual']);

    const conflict = mapEstimateBlock(
      { code: 'CONFLICT', message: 'Trang vừa bị khoá bởi Editor.' },
      baseCtx,
    );
    expect(conflict.text).toBe('Trang vừa bị khoá bởi Editor.');
  });

  it('maps all geometry codes with correct CTAs and panel refs', () => {
    const fixableCases: Array<{ code: string; panelIds?: string[]; expectedSnippet: string }> = [
      { code: 'PAGE_SIZE_MISSING', expectedSnippet: 'kích thước pixel' },
      { code: 'PAGE_NO_PANELS', expectedSnippet: 'chưa có khung tranh' },
      { code: 'PAGE_ASPECT_UNSUPPORTED', expectedSnippet: 'Tỉ lệ trang' },
      { code: 'PANEL_BOX_INVALID', panelIds: ['pan-1'], expectedSnippet: 'Khung #1' },
      {
        code: 'PANEL_UNIT_AMBIGUOUS',
        panelIds: ['pan-2'],
        expectedSnippet: 'Mở chỉnh khung, đặt lại khung rồi lưu',
      },
      { code: 'PANEL_ZERO_AREA', panelIds: ['pan-1'], expectedSnippet: 'bằng 0' },
      { code: 'PANEL_TOO_SMALL', panelIds: ['pan-1'], expectedSnippet: 'quá nhỏ' },
      { code: 'PANEL_OVERLAP', panelIds: ['pan-1', 'pan-2'], expectedSnippet: '#1, #2' },
      { code: 'PANEL_GUTTER_TOO_NARROW', panelIds: ['pan-1'], expectedSnippet: 'Rãnh' },
      { code: 'PANEL_TOUCHES_PAGE_EDGE', panelIds: ['pan-3'], expectedSnippet: 'mép trang' },
    ];

    for (const item of fixableCases) {
      const mapped = mapEstimateBlock({ code: item.code, panelIds: item.panelIds }, baseCtx);
      expect(mapped.text).toContain(item.expectedSnippet);
      expect(mapped.text.toLowerCase()).toContain('chưa trừ token');
      expect(mapped.ctas).toContain('editLayout');
      if (item.panelIds) {
        expect(mapped.panelRefs.map((p) => p.panelId)).toEqual(item.panelIds);
      }
    }

    const notRect = mapEstimateBlock(
      { code: 'PANEL_NOT_RECTANGULAR', panelIds: ['pan-1'] },
      baseCtx,
    );
    expect(notRect.text).toContain('#1');
    expect(notRect.ctas).toEqual(['drawManual']);

    const borderless = mapEstimateBlock({ code: 'PANEL_BORDERLESS', panelIds: ['pan-2'] }, baseCtx);
    expect(borderless.text).toContain('#2');
    expect(borderless.ctas).toEqual(['drawManual']);
  });

  it('preserves backend message for unknown codes and supports EN locale', () => {
    const unknown = mapEstimateBlock(
      { code: 'SOME_FUTURE_CODE', message: 'Backend provided reason.', panelIds: ['pan-1'] },
      baseCtx,
    );
    expect(unknown.text).toBe('Backend provided reason.');
    expect(unknown.panelRefs).toEqual([{ panelId: 'pan-1', panelNumber: 1 }]);

    const enExhausted = mapEstimateBlock(
      { code: 'AI_TRIES_EXHAUSTED' },
      { ...baseCtx, lang: 'en', triesUsed: 5, triesLimit: 5 },
    );
    expect(enExhausted.text).toContain('Page 3 (Pencil)');
    expect(enExhausted.text).toContain('5/5');
  });

  it('maps AiImageApiError details and reasons arrays accurately', () => {
    const err = new AiImageApiError('Terms blocked', 'AI_BLOCKED_TERMS', 400, {
      terms: ['dao', 'súng'],
    });
    const mapped = mapApiErrorToMessages(err, baseCtx);
    expect(mapped).toHaveLength(1);
    expect(mapped[0].text).toContain('dao, súng');
    expect(mapped[0].ctas).toEqual(['editInstruction', 'uploadManual']);
  });
});

describe('mapDraftFailure & mapDraftCheckIssue', () => {
  it('follows countsTowardTryLimit strictly across true, false, and omitted', () => {
    const charged = mapDraftFailure(
      {
        errorCode: 'AI_IMAGE_PROCESSING_FAILED',
        errorMessage: 'Không nén được ảnh kết quả.',
        countsTowardTryLimit: true,
        triesUsed: 3,
        triesLimit: 5,
      },
      baseCtx,
    );
    expect(charged.text).toContain('Không nén được ảnh kết quả.');
    expect(charged.text).toContain('Đã tính 1 lượt (3/5) và token thật.');
    expect(charged.ctas).toEqual(['retryGenerate', 'uploadManual']);

    const chargedNoCounts = mapDraftFailure(
      { errorCode: 'INVALID_OUTPUT', countsTowardTryLimit: true },
      {},
    );
    expect(chargedNoCounts.text).toContain('Đã tính 1 lượt và token thật.');

    const refunded = mapDraftFailure(
      {
        errorCode: 'SAFETY_BLOCKED',
        errorMessage: 'Bị chặn an toàn.',
        countsTowardTryLimit: false,
      },
      baseCtx,
    );
    expect(refunded.text).toContain('Bị chặn an toàn.');
    expect(refunded.text).toContain('Không tính lượt, token giữ chỗ đã hoàn.');
    expect(refunded.ctas).toEqual(['editInstruction', 'uploadManual']);

    // Khi DTO thiếu countsTowardTryLimit: KHÔNG nói gì về lượt hay token
    const omitted = mapDraftFailure(
      {
        errorCode: 'AI_UNAVAILABLE',
        errorMessage: 'Provider timeout.',
      },
      baseCtx,
    );
    expect(omitted.text).toContain('Provider timeout.');
    expect(omitted.text).toContain('Thử vẽ lại hoặc tải bản vẽ tay.');
    expect(omitted.text).not.toMatch(/lượt|token|try|refund/i);
  });

  it('groups Backend failure codes into clear causes, CTAs, and next actions', () => {
    const providerCodes = [
      'AI_UNAVAILABLE',
      'AI_TIMEOUT',
      'PROVIDER_ERROR',
      'PROVIDER_UNAVAILABLE',
      'NO_IMAGE',
      'QUEUE_FULL',
    ];
    for (const code of providerCodes) {
      const mapped = mapDraftFailure({ errorCode: code, countsTowardTryLimit: false }, baseCtx);
      expect(mapped.ctas).toEqual(['retryGenerate', 'uploadManual']);
      expect(mapped.text).toContain('Không tính lượt, token giữ chỗ đã hoàn.');
      expect(mapped.text).toContain('Thử vẽ lại');
    }

    const dataChangedCodes = [
      'IMAGE_LAYOUT_CHANGED',
      'IMAGE_INPUT_CHANGED',
      'IMAGE_ASSIGNMENT_CHANGED',
      'IMAGE_STAGE_CHANGED',
      'IMAGE_CANVAS_UNSUPPORTED',
      'IMAGE_SNAPSHOT_INVALID',
      'IMAGE_TARGET_MISSING',
      'CHAPTER_NOT_EDITABLE',
      'AI_SHEET_MISSING',
      'AI_SHEET_LIMIT',
    ];
    for (const code of dataChangedCodes) {
      const mapped = mapDraftFailure(
        { errorCode: code, errorMessage: 'Bố cục đã đổi.', countsTowardTryLimit: false },
        baseCtx,
      );
      expect(mapped.text).toContain('Bố cục đã đổi.');
      expect(mapped.text).toContain('Không tính lượt, token giữ chỗ đã hoàn.');
      expect(mapped.ctas).toEqual(['retryGenerate', 'uploadManual']);
    }

    const unreadable = mapDraftFailure(
      { errorCode: 'IMAGE_INPUT_UNREADABLE', countsTowardTryLimit: false },
      baseCtx,
    );
    expect(unreadable.text).toContain('ảnh của công đoạn trước');
    expect(unreadable.ctas).toEqual(['retryGenerate', 'uploadManual']);

    const storageCodes = [
      'INVALID_OUTPUT',
      'IMAGE_STORAGE_FAILED',
      'STORAGE_QUOTA',
      'IMAGE_TOO_LARGE',
      'AI_IMAGE_PROCESSING_FAILED',
    ];
    for (const code of storageCodes) {
      const mapped = mapDraftFailure({ errorCode: code, countsTowardTryLimit: true }, baseCtx);
      expect(mapped.text).toContain('Đã tính 1 lượt');
      expect(mapped.ctas).toEqual(['retryGenerate', 'uploadManual']);
    }

    const quota = mapDraftFailure(
      { errorCode: 'AI_QUOTA_EXCEEDED', countsTowardTryLimit: false },
      baseCtx,
    );
    expect(quota.text).toContain('không đủ token');
    expect(quota.ctas).toEqual(['uploadManual']);

    for (const code of ['AI_DISABLED', 'IMAGE_TOOL_DISABLED']) {
      const disabled = mapDraftFailure({ errorCode: code, countsTowardTryLimit: false }, baseCtx);
      expect(disabled.ctas).toEqual(['uploadManual']);
    }

    const interrupted = mapDraftFailure(
      { errorCode: 'AI_INTERRUPTED', countsTowardTryLimit: false },
      baseCtx,
    );
    expect(interrupted.text).toContain('gián đoạn');
    expect(interrupted.text).toContain('Không tính lượt, token giữ chỗ đã hoàn.');

    const unknown = mapDraftFailure(
      { errorCode: 'WEIRD_ERR', errorMessage: 'Upstream gateway rejected frame.' },
      baseCtx,
    );
    expect(unknown.text).toContain('Upstream gateway rejected frame.');
    expect(unknown.text).not.toMatch(/lượt|token/i);
  });

  it('maps checkResult blocking errors and warnings with tries info and clickable panels', () => {
    const draft = { triesUsed: 3, triesLimit: 5 };

    const empty = mapDraftCheckIssue(
      { code: 'SLOT_EMPTY', panelId: 'pan-2' },
      'blocking',
      draft,
      baseCtx,
    );
    expect(empty.tone).toBe('danger');
    expect(empty.text).toContain('Khung #2');
    expect(empty.text).toContain('1 lượt (3/5)');
    expect(empty.panelRefs).toEqual([{ panelId: 'pan-2', panelNumber: 2 }]);
    expect(empty.ctas).toEqual(['previewDraft', 'regenerate', 'uploadManual']);

    const color = mapDraftCheckIssue(
      { code: 'SLOT_HAS_COLOR', panelId: 'pan-1' },
      'blocking',
      draft,
      baseCtx,
    );
    expect(color.text).toContain('Khung #1');
    expect(color.text).toContain('đơn sắc');

    const aspect = mapDraftCheckIssue(
      { code: 'IMAGE_ASPECT_MISMATCH' },
      'blocking',
      draft,
      baseCtx,
    );
    expect(aspect.text).toContain('sai tỉ lệ');

    const warn = mapDraftCheckIssue(
      { code: 'SLOT_DIVIDER_LINE', panelId: 'pan-3' },
      'warning',
      draft,
      baseCtx,
    );
    expect(warn.tone).toBe('warning');
    expect(warn.text).toContain('Khung #3');
    expect(warn.panelRefs).toEqual([{ panelId: 'pan-3', panelNumber: 3 }]);
  });

  it('sorts drafts newest first by createdAt', () => {
    const sorted = sortPageDraftsNewestFirst([
      { id: 'old', createdAt: '2026-12-01T08:00:00Z' } as any,
      { id: 'new', createdAt: '2026-12-01T09:00:00Z' } as any,
      { id: 'mid', createdAt: '2026-12-01T08:30:00Z' } as any,
    ]);
    expect(sorted.map((d) => d.id)).toEqual(['new', 'mid', 'old']);
  });

  it('maps array blocking check issues returned in 409 CONFLICT details via mapDraftCheckIssue', () => {
    const err = new AiImageApiError('Draft failed check', 'CONFLICT', 409, [
      { code: 'SLOT_EMPTY', panelId: 'pan-2' },
      { code: 'SLOT_HAS_COLOR', panelId: 'pan-1' },
    ]);
    const mapped = mapApiErrorToMessages(err, baseCtx, { triesUsed: 2, triesLimit: 5 });
    expect(mapped).toHaveLength(2);
    expect(mapped[0].text).toContain('Khung #2');
    expect(mapped[1].text).toContain('Khung #1');
  });
});

describe('canShowArtistAiPatchButton (TASK-456.22)', () => {
  const baseParams = {
    seriesId: 'ser-1',
    chapterId: 'chap-1',
    stageId: 'st-ink',
    stageKind: 'ink' as const,
    workspaceRole: 'ARTIST',
    isViewingPreviousStage: false,
    isPreProduction: false,
    currentUserId: 'artist-1',
    gridTasks: [
      {
        pipelineStageId: 'st-ink',
        pageId: 'page-2',
        status: 'ReworkRequired',
        assigneeUserId: 'artist-1',
      },
      {
        pipelineStageId: 'st-ink',
        pageId: 'page-3',
        status: 'InProgress',
        assigneeUserId: 'artist-other',
      },
    ],
  };

  const validCr = {
    status: 'Open' as const,
    layer: 'Artwork' as const,
    panelId: 'pan-2',
    pageId: 'page-2',
    pipelineStageId: 'st-ink',
  };

  it('shows button for Open Artwork CR with panelId/pageId on held Pencil/Ink/Color cell', () => {
    expect(canShowArtistAiPatchButton({ ...baseParams, changeRequest: validCr })).toBe(true);
    expect(
      canShowArtistAiPatchButton({
        ...baseParams,
        stageKind: 'pencil',
        changeRequest: validCr,
      }),
    ).toBe(true);
    expect(
      canShowArtistAiPatchButton({
        ...baseParams,
        stageKind: 'color',
        changeRequest: validCr,
      }),
    ).toBe(true);
    expect(
      canShowArtistAiPatchButton({
        ...baseParams,
        changeRequest: { ...validCr, status: 0, layer: undefined },
      }),
    ).toBe(true);
  });

  it('hides button for Lettering CR, closed CR, missing panel/page, wrong stage, or unheld page', () => {
    expect(
      canShowArtistAiPatchButton({
        ...baseParams,
        changeRequest: { ...validCr, layer: 'Lettering' },
      }),
    ).toBe(false);
    for (const status of ['Resolved', 'Verified', 'Rejected', 1, 2, 3] as const) {
      expect(
        canShowArtistAiPatchButton({
          ...baseParams,
          changeRequest: { ...validCr, status },
        }),
      ).toBe(false);
    }
    expect(
      canShowArtistAiPatchButton({
        ...baseParams,
        changeRequest: { ...validCr, panelId: null },
      }),
    ).toBe(false);
    expect(
      canShowArtistAiPatchButton({
        ...baseParams,
        changeRequest: { ...validCr, pageId: null },
      }),
    ).toBe(false);
    expect(
      canShowArtistAiPatchButton({
        ...baseParams,
        changeRequest: { ...validCr, pipelineStageId: 'st-pencil' },
      }),
    ).toBe(false);
    expect(
      canShowArtistAiPatchButton({
        ...baseParams,
        stageKind: 'lettering',
        changeRequest: validCr,
      }),
    ).toBe(false);
    expect(
      canShowArtistAiPatchButton({
        ...baseParams,
        changeRequest: { ...validCr, pageId: 'page-3' },
      }),
    ).toBe(false);
    // Artist holds page-1, NOT page-2 -> CR on page-2 must still be denied
    expect(
      canShowArtistAiPatchButton({
        ...baseParams,
        gridTasks: [
          {
            pipelineStageId: 'st-ink',
            pageId: 'page-1',
            status: 'InProgress',
            assigneeUserId: 'artist-1',
          },
        ],
        changeRequest: validCr,
      }),
    ).toBe(false);
  });
});

describe('TASK-456.22 patch error & block code mappings', () => {
  it('maps PATCH_BASE_REQUIRED and PATCH_CHANGE_REQUEST_CLOSED in estimate and draft failure', () => {
    const baseEst = mapEstimateBlock(
      { code: 'PATCH_BASE_REQUIRED' },
      { ...baseCtx, mode: 'patch' },
    );
    expect(baseEst.text).toContain('chưa có bản ảnh cả trang mới nhất');
    expect(baseEst.text).toContain('chưa trừ lượt hay token');
    expect(baseEst.text).toContain('Tải bản cả trang mới nhất');
    expect(baseEst.ctas).toEqual(['uploadManual']);

    const baseFailOmitted = mapDraftFailure(
      { errorCode: 'PATCH_BASE_REQUIRED', kind: 'Patch' },
      { ...baseCtx, mode: 'patch' },
    );
    expect(baseFailOmitted.text).toContain('bản ảnh cả trang mới nhất');
    expect(baseFailOmitted.text).toContain('sửa tay khung này');
    expect(baseFailOmitted.text).not.toMatch(/đã trừ|đã hoàn|lượt|token/i);

    const crClosedEst = mapEstimateBlock(
      { code: 'PATCH_CHANGE_REQUEST_CLOSED' },
      { ...baseCtx, mode: 'patch' },
    );
    expect(crClosedEst.text).toContain('đã đóng');
    expect(crClosedEst.text).toContain('chưa trừ lượt hay token');
    expect(crClosedEst.text).toContain('Tải lại danh sách yêu cầu');
    expect(crClosedEst.ctas).toEqual(['reloadChangeRequests']);

    const crClosedRefunded = mapDraftFailure(
      { errorCode: 'PATCH_CHANGE_REQUEST_CLOSED', countsTowardTryLimit: false, kind: 'Patch' },
      { ...baseCtx, mode: 'patch' },
    );
    expect(crClosedRefunded.text).toContain('đã đóng');
    expect(crClosedRefunded.text).toContain('token giữ chỗ đã hoàn');
    expect(crClosedRefunded.ctas).toEqual(['reloadChangeRequests']);
  });

  it('maps PATCH_BASE_CHANGED strictly following countsTowardTryLimit without guessing', () => {
    const charged = mapDraftFailure(
      {
        errorCode: 'PATCH_BASE_CHANGED',
        countsTowardTryLimit: true,
        triesUsed: 4,
        triesLimit: 7,
        kind: 'Patch',
      },
      { ...baseCtx, mode: 'patch' },
    );
    expect(charged.text).toContain('Bản ảnh cả trang đã đổi');
    expect(charged.text).toContain('Đã tính 1 lượt (4/7) và token thật.');
    expect(charged.text).toContain('Vẽ lại trên bản cả trang mới');
    expect(charged.ctas).toEqual(['regenerate', 'uploadManual']);

    const refunded = mapDraftFailure(
      { errorCode: 'PATCH_BASE_CHANGED', countsTowardTryLimit: false, kind: 'Patch' },
      { ...baseCtx, mode: 'patch' },
    );
    expect(refunded.text).toContain('Không tính lượt, token giữ chỗ đã hoàn.');

    const omitted = mapDraftFailure(
      { errorCode: 'PATCH_BASE_CHANGED', kind: 'Patch' },
      { ...baseCtx, mode: 'patch' },
    );
    expect(omitted.text).toContain('Vẽ lại trên bản cả trang mới');
    expect(omitted.text).not.toMatch(/lượt|token|hoàn|trừ/i);

    const est = mapEstimateBlock({ code: 'PATCH_BASE_CHANGED' }, { ...baseCtx, mode: 'patch' });
    expect(est.text).toContain('Vẽ lại trên bản cả trang mới');
    expect(est.text).not.toMatch(/đã tính|đã hoàn|lượt|token/i);
  });

  it('maps PATCH_OUTSIDE_CHANGED across checkResult, failure, and estimate', () => {
    const check = mapDraftCheckIssue(
      { code: 'PATCH_OUTSIDE_CHANGED' },
      'blocking',
      { triesUsed: 3, triesLimit: 7 },
      { ...baseCtx, mode: 'patch' },
    );
    expect(check.text).toContain('đổi phần ngoài khung');
    expect(check.text).toContain('Đã tính token thật và 1 lượt (3/7)');
    expect(check.text).toContain('Vẽ lại hoặc sửa tay');
    expect(check.ctas).toEqual(['previewDraft', 'regenerate', 'uploadManual']);

    const fail = mapDraftFailure(
      {
        errorCode: 'PATCH_OUTSIDE_CHANGED',
        countsTowardTryLimit: true,
        triesUsed: 3,
        triesLimit: 7,
        kind: 'Patch',
      },
      { ...baseCtx, mode: 'patch' },
    );
    expect(fail.text).toContain('đổi phần ngoài khung');
    expect(fail.text).toContain('Đã tính 1 lượt (3/7) và token thật.');
    expect(fail.text).toContain('Vẽ lại hoặc sửa tay khung này.');
  });

  it('maps IMAGE_LAYOUT_CHANGED, IMAGE_INPUT_CHANGED, IMAGE_ASSIGNMENT_CHANGED distinctly per code', () => {
    const layout = mapDraftFailure(
      { errorCode: 'IMAGE_LAYOUT_CHANGED', countsTowardTryLimit: false, kind: 'Patch' },
      { ...baseCtx, mode: 'patch' },
    );
    const input = mapDraftFailure(
      { errorCode: 'IMAGE_INPUT_CHANGED', countsTowardTryLimit: false, kind: 'Patch' },
      { ...baseCtx, mode: 'patch' },
    );
    const assign = mapDraftFailure(
      { errorCode: 'IMAGE_ASSIGNMENT_CHANGED', countsTowardTryLimit: false, kind: 'Patch' },
      { ...baseCtx, mode: 'patch' },
    );

    expect(layout.text).toContain('Bố cục khung');
    expect(input.text).toContain('Bản đã duyệt của công đoạn trước');
    expect(assign.text).toContain('Phân công');
    for (const item of [layout, input, assign]) {
      expect(item.text).toContain('Không tính lượt, token giữ chỗ đã hoàn.');
    }
    expect(new Set([layout.text, input.text, assign.text]).size).toBe(3);

    // Estimate / 4xx without DTO countsTowardTryLimit must not assert charge/refund
    const assignEst = mapEstimateBlock(
      { code: 'IMAGE_ASSIGNMENT_CHANGED' },
      { ...baseCtx, mode: 'patch' },
    );
    expect(assignEst.text).toContain('Phân công');
    expect(assignEst.text).not.toMatch(/đã trừ|đã hoàn/i);
  });

  it('maps IMAGE_ASPECT_MISMATCH, SLOT_EMPTY, SLOT_HAS_COLOR and patch AI_BLOCKED_TERMS', () => {
    const draft = { triesUsed: 4, triesLimit: 7 };
    expect(
      mapDraftCheckIssue({ code: 'IMAGE_ASPECT_MISMATCH' }, 'blocking', draft, {
        ...baseCtx,
        mode: 'patch',
      }).text,
    ).toContain('Đã tính token thật và 1 lượt (4/7)');
    expect(
      mapDraftCheckIssue({ code: 'SLOT_EMPTY', panelId: 'pan-2' }, 'blocking', draft, {
        ...baseCtx,
        mode: 'patch',
      }).text,
    ).toContain('Khung #2');
    expect(
      mapDraftCheckIssue({ code: 'SLOT_HAS_COLOR', panelId: 'pan-1' }, 'blocking', draft, {
        ...baseCtx,
        mode: 'patch',
      }).text,
    ).toContain('đơn sắc');

    const blockedPatch = mapEstimateBlock(
      { code: 'AI_BLOCKED_TERMS', terms: ['vũ khí', 'máu'] },
      { ...baseCtx, mode: 'patch' },
    );
    expect(blockedPatch.text).toContain('vũ khí, máu');
    expect(blockedPatch.text).toContain('chưa trừ lượt hay token');
    expect(blockedPatch.text).toContain('nhờ Editor sửa lời');
    expect(blockedPatch.ctas).toEqual(['uploadManual']);

    const blockedPage = mapEstimateBlock(
      { code: 'AI_BLOCKED_TERMS', terms: ['vũ khí'] },
      { ...baseCtx, mode: 'page' },
    );
    expect(blockedPage.ctas).toEqual(['editInstruction', 'uploadManual']);
  });
});
