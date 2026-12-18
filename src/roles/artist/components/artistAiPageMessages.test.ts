import { describe, expect, it } from 'vitest';
import { AiImageApiError } from '@/services/aiImageDrafts.service';
import {
  canShowArtistAiPageButton,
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

    const disabled = mapEstimateBlock({ code: 'AI_DISABLED' }, baseCtx);
    expect(disabled.text).toContain('đang tắt');
    expect(disabled.ctas).toEqual(['uploadManual']);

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
  it('maps SAFETY_BLOCKED, AI_UNAVAILABLE/timeout, AI_INTERRUPTED, and unknown error', () => {
    const safety = mapDraftFailure({ errorCode: 'SAFETY_BLOCKED' }, baseCtx);
    expect(safety.text).toContain('bộ lọc nội dung');
    expect(safety.text).toContain('không tính lượt');
    expect(safety.ctas).toEqual(['editInstruction', 'uploadManual']);

    const unavail = mapDraftFailure({ errorCode: 'AI_UNAVAILABLE' }, baseCtx);
    expect(unavail.text).toContain('hoàn chỗ token');
    expect(unavail.ctas).toEqual(['retryGenerate', 'uploadManual']);

    const timeout = mapDraftFailure({ errorCode: 'AI_TIMEOUT' }, baseCtx);
    expect(timeout.text).toContain('hoàn chỗ token');

    const interrupted = mapDraftFailure({ errorCode: 'AI_INTERRUPTED' }, baseCtx);
    expect(interrupted.text).toContain('gián đoạn');
    expect(interrupted.text).toContain('không tính vào lượt');

    const custom = mapDraftFailure(
      { errorCode: 'WEIRD_ERR', errorMessage: 'Upstream gateway rejected frame.' },
      baseCtx,
    );
    expect(custom.text).toBe('Upstream gateway rejected frame.');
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
});
