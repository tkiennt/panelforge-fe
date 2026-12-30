import { translate, type SupportedLanguage } from '@/lib/i18n';
import {
  AiImageApiError,
  type AiImageCheckIssue,
  type AiImageDraftDto,
  type AiPageBlock,
} from '@/services/aiImageDrafts.service';
import { getArtistStageKind, type ArtistStageKind } from '@/roles/artist/utils/artistStage';
import { isOpenChangeRequest } from '@/roles/artist/utils/changeRequestLocation';
import type { PipelineStageDto } from '@/services/pipeline.service';
import { normalizeWorkspaceRole } from '@/types';
import type { ChangeRequestDto } from '@/types/pipeline';

export type AiPageCtaKind =
  | 'uploadManual'
  | 'drawManual'
  | 'editLayout'
  | 'editInstruction'
  | 'regenerate'
  | 'retryGenerate'
  | 'previewDraft'
  | 'reloadChangeRequests';

export interface AiPagePanelRef {
  panelId: string;
  panelNumber: number | null;
}

export interface MappedAiPageMessage {
  code: string;
  tone: 'danger' | 'warning' | 'info';
  text: string;
  ctas: AiPageCtaKind[];
  panelRefs: AiPagePanelRef[];
}

export interface AiPageMessageContext {
  mode?: 'page' | 'patch';
  pageNumber?: number | null;
  stageLabel?: string | null;
  triesUsed?: number | null;
  triesLimit?: number | null;
  reservedTokens?: number | null;
  remainingTokens?: number | null;
  panelNumberById?: ReadonlyMap<string, number>;
  lang?: SupportedLanguage;
}

export interface CanShowAiPageButtonParams {
  seriesId?: string | null;
  chapterId?: string | null;
  pageId?: string | null;
  stageId?: string | null;
  stageKind: ArtistStageKind;
  workspaceRole?: string | null;
  isViewingPreviousStage: boolean;
  isPreProduction: boolean;
  currentUserId?: string | null;
  gridTasks: ReadonlyArray<{
    pipelineStageId: string;
    pageId?: string | null;
    status: string;
    assigneeUserId?: string | null;
  }>;
}

const ALLOWED_STAGE_KINDS = new Set<ArtistStageKind>(['pencil', 'ink', 'color']);
const HELD_CELL_STATUSES = new Set(['InProgress', 'ReworkRequired', 'Submitted']);

/** Xác định loại công đoạn đang mở trên bàn Artist (Pencil/Ink/Color/Letter) từ pipeline/grid. */
export function resolveArtistDeskStageKind(params: {
  isStageFlowCompleted: boolean;
  currentStageId?: string | null;
  currentStageKey?: string | null;
  pipelineStages: ReadonlyArray<PipelineStageDto>;
  gridStages: ReadonlyArray<{ id: string; name: string; allowedRole?: string | null }>;
}): ArtistStageKind {
  const { isStageFlowCompleted, currentStageId, currentStageKey, pipelineStages, gridStages } =
    params;
  if (isStageFlowCompleted || !currentStageId) return null;
  const matchedMeta = pipelineStages.find((s) => s.id === currentStageId);
  if (matchedMeta) return getArtistStageKind(matchedMeta);
  const matchedGrid = gridStages.find((s) => s.id === currentStageId);
  if (matchedGrid) {
    return getArtistStageKind({
      name: matchedGrid.name,
      slug: matchedGrid.name.toLowerCase(),
      allowedRole: matchedGrid.allowedRole,
    });
  }
  if (
    currentStageKey === 'pencil' ||
    currentStageKey === 'ink' ||
    currentStageKey === 'color' ||
    currentStageKey === 'lettering'
  ) {
    return currentStageKey;
  }
  return null;
}

/** Nút "AI vẽ trang" chỉ hiện khi công đoạn là Pencil/Ink/Color và Artist hiện tại đang giữ ô trang này. */
export function canShowArtistAiPageButton(params: CanShowAiPageButtonParams): boolean {
  const {
    seriesId,
    chapterId,
    pageId,
    stageId,
    stageKind,
    workspaceRole,
    isViewingPreviousStage,
    isPreProduction,
    currentUserId,
    gridTasks,
  } = params;

  if (!seriesId || !chapterId || !pageId || !stageId) return false;
  if (!ALLOWED_STAGE_KINDS.has(stageKind)) return false;
  if (isViewingPreviousStage || isPreProduction) return false;

  const role = normalizeWorkspaceRole(workspaceRole);
  if (role === 'LETTERER' || role === 'WRITER' || role === 'PRODUCER' || role === 'EDITOR') {
    return false;
  }

  if (!currentUserId) return false;

  return gridTasks.some(
    (task) =>
      task.pipelineStageId === stageId &&
      task.pageId === pageId &&
      HELD_CELL_STATUSES.has(task.status) &&
      task.assigneeUserId === currentUserId,
  );
}

export interface CanShowAiPatchButtonParams extends Omit<CanShowAiPageButtonParams, 'pageId'> {
  changeRequest: Pick<
    ChangeRequestDto,
    'status' | 'panelId' | 'pageId' | 'pipelineStageId' | 'layer'
  >;
}

/**
 * Nút "AI sửa panel này" trên yêu cầu sửa:
 * - Yêu cầu còn Open, lớp Artwork (không phải Lettering), có panelId & pageId
 * - Đúng công đoạn đang mở và Artist hiện tại giữ ô của ĐÚNG trang trong yêu cầu (dùng lại canShowArtistAiPageButton).
 */
export function canShowArtistAiPatchButton(params: CanShowAiPatchButtonParams): boolean {
  const { changeRequest, ...pageParams } = params;
  if (!isOpenChangeRequest(changeRequest as ChangeRequestDto)) return false;
  if (!changeRequest.panelId || !changeRequest.pageId) return false;
  if (!pageParams.stageId || changeRequest.pipelineStageId !== pageParams.stageId) return false;
  if (
    changeRequest.layer != null &&
    String(changeRequest.layer).toLowerCase() !== 'artwork' &&
    String(changeRequest.layer) !== '0'
  ) {
    return false;
  }
  return canShowArtistAiPageButton({
    ...pageParams,
    pageId: changeRequest.pageId,
  });
}

/** Định dạng số lượng token theo ngôn ngữ hiện hành. */
export function formatAiTokenCount(count: number, lang?: SupportedLanguage): string {
  const locale = lang === 'en' ? 'en-US' : 'vi-VN';
  return new Intl.NumberFormat(locale).format(count);
}

/** Số token làm tròn để đọc nhanh: chi phí làm tròn lên, số còn lại làm tròn xuống. */
export function formatApproxTokenCount(
  count: number,
  rounding: 'up' | 'down',
  lang?: SupportedLanguage,
): string {
  const step = count >= 10_000 ? 1_000 : count >= 1_000 ? 100 : 1;
  const rounded = (rounding === 'up' ? Math.ceil : Math.floor)(count / step) * step;
  return formatAiTokenCount(rounded, lang);
}

/** Sắp xếp danh sách nháp AI mới nhất lên trước. */
export function sortPageDraftsNewestFirst(drafts: readonly AiImageDraftDto[]): AiImageDraftDto[] {
  return [...drafts].sort((a, b) => {
    const timeDiff = Date.parse(b.createdAt) - Date.parse(a.createdAt);
    if (!Number.isNaN(timeDiff) && timeDiff !== 0) return timeDiff;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

function resolvePanelRefs(
  panelIds: readonly string[] | null | undefined,
  panelNumberById?: ReadonlyMap<string, number>,
): AiPagePanelRef[] {
  if (!panelIds || panelIds.length === 0) return [];
  const seen = new Set<string>();
  const refs: AiPagePanelRef[] = [];
  for (const id of panelIds) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const num = panelNumberById?.get(id) ?? null;
    refs.push({ panelId: id, panelNumber: num });
  }
  return refs;
}

function formatPanelListText(panelRefs: readonly AiPagePanelRef[]): string {
  const numbered = panelRefs
    .map((ref) => (ref.panelNumber != null ? `#${ref.panelNumber}` : null))
    .filter((item): item is string => Boolean(item));
  return numbered.join(', ');
}

function formatSheetTarget(block: AiPageBlock, lang?: SupportedLanguage): string {
  const entry = block.entryName?.trim();
  const variant = block.variantName?.trim();
  if (entry && variant) return `'${entry}' (${variant})`;
  if (entry) return `'${entry}'`;
  if (variant) return `'${variant}'`;
  return translate('artist.aiPage.messages.sheetMissingFallbackTarget', undefined, lang);
}

function formatSheetLimitItems(block: AiPageBlock): string {
  const terms = (block.terms ?? []).map((s) => s.trim()).filter(Boolean);
  if (terms.length > 0) return terms.join(', ');
  const combined = [block.entryName?.trim(), block.variantName?.trim()].filter(Boolean);
  return combined.join(' · ');
}

const GEOMETRY_FIXABLE_KEYS: Record<string, { withPanels: string; generic: string }> = {
  PANEL_BOX_INVALID: {
    withPanels: 'artist.aiPage.messages.panelBoxInvalid',
    generic: 'artist.aiPage.messages.panelBoxInvalidGeneric',
  },
  PANEL_UNIT_AMBIGUOUS: {
    withPanels: 'artist.aiPage.messages.panelUnitAmbiguous',
    generic: 'artist.aiPage.messages.panelUnitAmbiguousGeneric',
  },
  PANEL_ZERO_AREA: {
    withPanels: 'artist.aiPage.messages.panelZeroArea',
    generic: 'artist.aiPage.messages.panelZeroAreaGeneric',
  },
  PANEL_TOO_SMALL: {
    withPanels: 'artist.aiPage.messages.panelTooSmall',
    generic: 'artist.aiPage.messages.panelTooSmallGeneric',
  },
  PANEL_OVERLAP: {
    withPanels: 'artist.aiPage.messages.panelOverlap',
    generic: 'artist.aiPage.messages.panelOverlapGeneric',
  },
  PANEL_GUTTER_TOO_NARROW: {
    withPanels: 'artist.aiPage.messages.panelGutterTooNarrow',
    generic: 'artist.aiPage.messages.panelGutterTooNarrowGeneric',
  },
  PANEL_TOUCHES_PAGE_EDGE: {
    withPanels: 'artist.aiPage.messages.panelTouchesEdge',
    generic: 'artist.aiPage.messages.panelTouchesEdgeGeneric',
  },
};

const GEOMETRY_MANUAL_KEYS: Record<string, { withPanels: string; generic: string }> = {
  PANEL_NOT_RECTANGULAR: {
    withPanels: 'artist.aiPage.messages.panelNotRectangular',
    generic: 'artist.aiPage.messages.panelNotRectangularGeneric',
  },
  PANEL_BORDERLESS: {
    withPanels: 'artist.aiPage.messages.panelBorderless',
    generic: 'artist.aiPage.messages.panelBorderlessGeneric',
  },
};

/**
 * Ánh xạ một lý do chặn từ endpoint ước tính / 4xx sang câu chữ đủ nguyên nhân,
 * trạng thái trừ lượt/token, hành động tiếp theo và danh sách panel bấm chọn được.
 */
export function mapEstimateBlock(
  block: AiPageBlock,
  ctx: AiPageMessageContext = {},
): MappedAiPageMessage {
  const code = (block.code ?? '').trim();
  const lang = ctx.lang;
  const backendMessage = block.message?.trim() ?? '';
  const panelRefs = resolvePanelRefs(block.panelIds, ctx.panelNumberById);
  const panelList = formatPanelListText(panelRefs);
  const pageText = ctx.pageNumber != null ? String(ctx.pageNumber) : '?';
  const stageText = ctx.stageLabel?.trim() || 'AI';

  if (code === 'AI_TRIES_EXHAUSTED') {
    return {
      code,
      tone: 'danger',
      text: translate(
        'artist.aiPage.messages.triesExhausted',
        {
          page: pageText,
          stage: stageText,
          used: ctx.triesUsed ?? 0,
          limit: ctx.triesLimit ?? 0,
        },
        lang,
      ),
      ctas: ['uploadManual'],
      panelRefs,
    };
  }

  if (code === 'AI_TOKENS_EXHAUSTED' || code === 'AI_QUOTA_EXCEEDED') {
    const remaining = ctx.remainingTokens;
    const reserved = ctx.reservedTokens;
    const isInsufficientTokens =
      remaining != null && (remaining <= 0 || (reserved != null && remaining < reserved));
    if (isInsufficientTokens) {
      return {
        code,
        tone: 'danger',
        text: translate(
          'artist.aiPage.messages.insufficientTokens',
          {
            reserved: formatAiTokenCount(Math.max(0, reserved ?? 0), lang),
            remaining: formatAiTokenCount(Math.max(0, remaining), lang),
          },
          lang,
        ),
        ctas: ['uploadManual'],
        panelRefs,
      };
    }
    if (code === 'AI_TOKENS_EXHAUSTED') {
      return {
        code,
        tone: 'danger',
        text: translate('errors.AI_TOKENS_EXHAUSTED', undefined, lang),
        ctas: ['uploadManual'],
        panelRefs,
      };
    }
    return {
      code,
      tone: 'danger',
      text:
        backendMessage || translate('artist.aiPage.messages.queueFullFallback', undefined, lang),
      ctas: [],
      panelRefs,
    };
  }

  if (code === 'AI_SHEET_MISSING') {
    return {
      code,
      tone: 'danger',
      text: translate(
        'artist.aiPage.messages.sheetMissing',
        { target: formatSheetTarget(block, lang) },
        lang,
      ),
      ctas: ['drawManual'],
      panelRefs,
    };
  }

  if (code === 'AI_SHEET_LIMIT') {
    const items = formatSheetLimitItems(block);
    return {
      code,
      tone: 'danger',
      text: items
        ? translate('artist.aiPage.messages.sheetLimitWithItems', { stage: stageText, items }, lang)
        : translate('artist.aiPage.messages.sheetLimitGeneric', { stage: stageText }, lang),
      ctas: ['drawManual'],
      panelRefs,
    };
  }

  if (code === 'AI_BLOCKED_TERMS') {
    const terms = (block.terms ?? [])
      .map((t) => t.trim())
      .filter(Boolean)
      .join(', ');
    if (ctx.mode === 'patch') {
      return {
        code,
        tone: 'danger',
        text: terms
          ? translate('artist.aiPage.messages.patchBlockedTermsWithList', { terms }, lang)
          : translate('artist.aiPage.messages.patchBlockedTermsGeneric', undefined, lang),
        ctas: ['uploadManual'],
        panelRefs,
      };
    }
    return {
      code,
      tone: 'danger',
      text: terms
        ? translate('artist.aiPage.messages.blockedTermsWithList', { terms }, lang)
        : translate('artist.aiPage.messages.blockedTermsGeneric', undefined, lang),
      ctas: ['editInstruction', 'uploadManual'],
      panelRefs,
    };
  }

  if (code === 'PATCH_BASE_REQUIRED') {
    return {
      code,
      tone: 'danger',
      text: translate('artist.aiPage.messages.patchBaseRequired', undefined, lang),
      ctas: ['uploadManual'],
      panelRefs,
    };
  }

  if (code === 'PATCH_CHANGE_REQUEST_CLOSED') {
    return {
      code,
      tone: 'danger',
      text: translate('artist.aiPage.messages.patchChangeRequestClosed', undefined, lang),
      ctas: ['reloadChangeRequests'],
      panelRefs,
    };
  }

  if (code === 'PATCH_BASE_CHANGED') {
    return {
      code,
      tone: 'danger',
      text: translate('artist.aiPage.messages.patchBaseChangedEstimate', undefined, lang),
      ctas: ['regenerate'],
      panelRefs,
    };
  }

  if (code === 'PATCH_OUTSIDE_CHANGED') {
    return {
      code,
      tone: 'danger',
      text: translate('artist.aiPage.messages.patchOutsideChangedEstimate', undefined, lang),
      ctas: ['regenerate', 'uploadManual'],
      panelRefs,
    };
  }

  if (code === 'IMAGE_LAYOUT_CHANGED') {
    return {
      code,
      tone: 'danger',
      text: translate('artist.aiPage.messages.imageLayoutChangedBlock', undefined, lang),
      ctas: ['editLayout', 'uploadManual'],
      panelRefs,
    };
  }

  if (code === 'IMAGE_INPUT_CHANGED') {
    return {
      code,
      tone: 'danger',
      text: translate('artist.aiPage.messages.imageInputChangedBlock', undefined, lang),
      ctas: ['uploadManual'],
      panelRefs,
    };
  }

  if (code === 'IMAGE_ASSIGNMENT_CHANGED') {
    return {
      code,
      tone: 'danger',
      text: translate('artist.aiPage.messages.imageAssignmentChangedBlock', undefined, lang),
      ctas: [],
      panelRefs,
    };
  }

  if (code === 'AI_DISABLED') {
    const cause =
      backendMessage || translate('artist.aiPage.messages.aiDisabledCause', undefined, lang);
    const chargeAndNext = translate(
      'artist.aiPage.messages.aiDisabledChargeAndNext',
      undefined,
      lang,
    );
    return {
      code,
      tone: 'danger',
      text: `${ensureSentence(cause)} ${chargeAndNext}`.trim(),
      ctas: ['uploadManual'],
      panelRefs,
    };
  }

  if (code === 'AI_NOT_CONFIGURED') {
    return {
      code,
      tone: 'danger',
      text: translate('artist.aiPage.messages.aiNotConfigured', undefined, lang),
      ctas: ['uploadManual'],
      panelRefs,
    };
  }

  if (code === 'CONFLICT' || code === 'STALE_DATA') {
    return {
      code,
      tone: 'danger',
      text: backendMessage || translate('artist.aiPage.messages.conflictFallback', undefined, lang),
      ctas: [],
      panelRefs,
    };
  }

  if (code === 'PAGE_SIZE_MISSING') {
    return {
      code,
      tone: 'danger',
      text: translate('artist.aiPage.messages.pageSizeMissing', undefined, lang),
      ctas: ['editLayout'],
      panelRefs,
    };
  }

  if (code === 'PAGE_NO_PANELS') {
    return {
      code,
      tone: 'danger',
      text: translate('artist.aiPage.messages.pageNoPanels', undefined, lang),
      ctas: ['editLayout'],
      panelRefs,
    };
  }

  if (code === 'PAGE_ASPECT_UNSUPPORTED') {
    return {
      code,
      tone: 'danger',
      text: translate('artist.aiPage.messages.pageAspectUnsupported', undefined, lang),
      ctas: ['editLayout', 'uploadManual'],
      panelRefs,
    };
  }

  const fixable = GEOMETRY_FIXABLE_KEYS[code];
  if (fixable) {
    return {
      code,
      tone: 'danger',
      text: panelList
        ? translate(fixable.withPanels, { panels: panelList }, lang)
        : translate(fixable.generic, undefined, lang),
      ctas: ['editLayout'],
      panelRefs,
    };
  }

  const manualGeo = GEOMETRY_MANUAL_KEYS[code];
  if (manualGeo) {
    return {
      code,
      tone: 'danger',
      text: panelList
        ? translate(manualGeo.withPanels, { panels: panelList }, lang)
        : translate(manualGeo.generic, undefined, lang),
      ctas: ['drawManual'],
      panelRefs,
    };
  }

  return {
    code: code || 'UNKNOWN',
    tone: 'danger',
    text:
      backendMessage || translate('artist.aiPage.messages.unknownBlockFallback', undefined, lang),
    ctas: [],
    panelRefs,
  };
}

/** Ánh xạ lỗi API 4xx/5xx khi tạo, vẽ lại, dùng hoặc tải nháp. */
export function mapApiErrorToMessages(
  error: unknown,
  ctx: AiPageMessageContext = {},
  draft?: Pick<AiImageDraftDto, 'triesUsed' | 'triesLimit' | 'countsTowardTryLimit'>,
): MappedAiPageMessage[] {
  if (error instanceof AiImageApiError) {
    if (Array.isArray(error.details) && error.details.length > 0) {
      const issues = error.details.filter(
        (item): item is AiImageCheckIssue =>
          Boolean(item) &&
          typeof item === 'object' &&
          ('code' in item || 'message' in item || 'panelId' in item),
      );
      if (issues.length > 0) {
        return issues.map((issue) => mapDraftCheckIssue(issue, 'blocking', draft ?? {}, ctx));
      }
    }

    const details = error.details && !Array.isArray(error.details) ? error.details : undefined;
    const mergedCtx: AiPageMessageContext = {
      ...ctx,
      remainingTokens:
        typeof details?.remainingTokens === 'number'
          ? details.remainingTokens
          : ctx.remainingTokens,
      reservedTokens:
        typeof details?.reservedTokens === 'number' ? details.reservedTokens : ctx.reservedTokens,
    };

    if (Array.isArray(details?.reasons) && details.reasons.length > 0) {
      return (details.reasons as AiPageBlock[]).map((reason) =>
        mapEstimateBlock(reason, mergedCtx),
      );
    }

    const block: AiPageBlock = {
      code: typeof details?.code === 'string' && details.code ? details.code : error.code,
      message: error.message,
      panelIds: Array.isArray(details?.panelIds) ? (details.panelIds as string[]) : undefined,
      entryId: typeof details?.entryId === 'string' ? details.entryId : undefined,
      revisionId: typeof details?.revisionId === 'string' ? details.revisionId : undefined,
      entryName: typeof details?.entryName === 'string' ? details.entryName : undefined,
      variantName: typeof details?.variantName === 'string' ? details.variantName : undefined,
      terms: Array.isArray(details?.terms) ? (details.terms as string[]) : undefined,
    };
    return [mapEstimateBlock(block, mergedCtx)];
  }

  return [
    mapEstimateBlock({ code: '', message: error instanceof Error ? error.message : '' }, ctx),
  ];
}

function ensureSentence(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  return /[.!?…]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

const PROVIDER_FAILURE_CODES = new Set([
  'AI_UNAVAILABLE',
  'AI_TIMEOUT',
  'PROVIDER_ERROR',
  'PROVIDER_UNAVAILABLE',
  'PROVIDER_TIMEOUT',
  'TIMEOUT',
  'NO_IMAGE',
  'QUEUE_FULL',
]);

const DATA_CHANGED_FAILURE_CODES = new Set([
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
]);

const OUTPUT_STORAGE_FAILURE_CODES = new Set([
  'INVALID_OUTPUT',
  'IMAGE_STORAGE_FAILED',
  'STORAGE_QUOTA',
  'IMAGE_TOO_LARGE',
  'AI_IMAGE_PROCESSING_FAILED',
]);

function formatDraftFailureCharge(
  draft: Pick<AiImageDraftDto, 'countsTowardTryLimit' | 'triesUsed' | 'triesLimit'>,
  ctx: AiPageMessageContext,
): string {
  if (draft.countsTowardTryLimit === true) {
    const used = draft.triesUsed ?? ctx.triesUsed;
    const limit = draft.triesLimit ?? ctx.triesLimit;
    return used != null && limit != null
      ? translate('artist.aiPage.messages.failedChargedWithTries', { used, limit }, ctx.lang)
      : translate('artist.aiPage.messages.failedCharged', undefined, ctx.lang);
  }
  if (draft.countsTowardTryLimit === false) {
    return translate('artist.aiPage.messages.failedRefunded', undefined, ctx.lang);
  }
  return '';
}

/** Ánh xạ lỗi khi nháp AI thất bại (`Failed`). Chỉ nêu lượt/token theo `countsTowardTryLimit`. */
export function mapDraftFailure(
  draft: Pick<
    AiImageDraftDto,
    'errorCode' | 'errorMessage' | 'countsTowardTryLimit' | 'triesUsed' | 'triesLimit' | 'kind'
  >,
  ctx: AiPageMessageContext = {},
): MappedAiPageMessage {
  const code = (draft.errorCode ?? '').trim();
  const lang = ctx.lang;
  const backendMessage = draft.errorMessage?.trim() ?? '';
  const chargeSentence = formatDraftFailureCharge(draft, ctx);

  let causeKey = 'artist.aiPage.messages.failedGenericCause';
  let nextKey = 'artist.aiPage.messages.failedRetryNext';
  let ctas: AiPageCtaKind[] = ['retryGenerate', 'uploadManual'];

  if (code === 'SAFETY_BLOCKED') {
    causeKey = 'artist.aiPage.messages.failedSafetyCause';
    nextKey = 'artist.aiPage.messages.failedSafetyNext';
    ctas = ['editInstruction', 'uploadManual'];
  } else if (code === 'AI_BLOCKED_TERMS') {
    if (ctx.mode === 'patch' || draft.kind === 'Patch') {
      causeKey = 'artist.aiPage.messages.failedPatchBlockedTermsCause';
      nextKey = 'artist.aiPage.messages.failedPatchBlockedTermsNext';
      ctas = ['uploadManual'];
    } else {
      causeKey = 'artist.aiPage.messages.failedSafetyCause';
      nextKey = 'artist.aiPage.messages.failedSafetyNext';
      ctas = ['editInstruction', 'uploadManual'];
    }
  } else if (code === 'PATCH_BASE_REQUIRED') {
    causeKey = 'artist.aiPage.messages.failedPatchBaseRequiredCause';
    nextKey = 'artist.aiPage.messages.failedPatchBaseRequiredNext';
    ctas = ['uploadManual'];
  } else if (code === 'PATCH_CHANGE_REQUEST_CLOSED') {
    causeKey = 'artist.aiPage.messages.failedPatchCrClosedCause';
    nextKey = 'artist.aiPage.messages.failedPatchCrClosedNext';
    ctas = ['reloadChangeRequests'];
  } else if (code === 'PATCH_BASE_CHANGED') {
    causeKey = 'artist.aiPage.messages.failedPatchBaseChangedCause';
    nextKey = 'artist.aiPage.messages.failedPatchBaseChangedNext';
    ctas = ['regenerate', 'uploadManual'];
  } else if (code === 'PATCH_OUTSIDE_CHANGED') {
    causeKey = 'artist.aiPage.messages.failedPatchOutsideChangedCause';
    nextKey = 'artist.aiPage.messages.failedPatchOutsideChangedNext';
    ctas = ['regenerate', 'uploadManual'];
  } else if (code === 'IMAGE_LAYOUT_CHANGED') {
    causeKey = 'artist.aiPage.messages.failedLayoutChangedCause';
    nextKey = 'artist.aiPage.messages.failedLayoutChangedNext';
  } else if (code === 'IMAGE_INPUT_CHANGED') {
    causeKey = 'artist.aiPage.messages.failedInputChangedCause';
    nextKey = 'artist.aiPage.messages.failedInputChangedNext';
  } else if (code === 'IMAGE_ASSIGNMENT_CHANGED') {
    causeKey = 'artist.aiPage.messages.failedAssignmentChangedCause';
    nextKey = 'artist.aiPage.messages.failedAssignmentChangedNext';
  } else if (PROVIDER_FAILURE_CODES.has(code)) {
    causeKey = 'artist.aiPage.messages.failedProviderCause';
  } else if (code === 'AI_INTERRUPTED') {
    causeKey = 'artist.aiPage.messages.failedInterruptedCause';
  } else if (DATA_CHANGED_FAILURE_CODES.has(code)) {
    causeKey = 'artist.aiPage.messages.failedDataChangedCause';
    nextKey = 'artist.aiPage.messages.failedDataChangedNext';
  } else if (code === 'IMAGE_INPUT_UNREADABLE') {
    causeKey = 'artist.aiPage.messages.failedUnreadableInputCause';
    nextKey = 'artist.aiPage.messages.failedUnreadableInputNext';
  } else if (OUTPUT_STORAGE_FAILURE_CODES.has(code)) {
    causeKey = 'artist.aiPage.messages.failedOutputStorageCause';
  } else if (code === 'AI_TOKENS_EXHAUSTED' || code === 'AI_QUOTA_EXCEEDED') {
    causeKey = 'artist.aiPage.messages.failedQuotaCause';
    nextKey = 'artist.aiPage.messages.failedManualNext';
    ctas = ['uploadManual'];
  } else if (code === 'AI_DISABLED' || code === 'IMAGE_TOOL_DISABLED') {
    causeKey = 'artist.aiPage.messages.failedDisabledCause';
    nextKey = 'artist.aiPage.messages.failedManualNext';
    ctas = ['uploadManual'];
  }

  const causeText = ensureSentence(backendMessage || translate(causeKey, undefined, lang));
  const nextText = translate(nextKey, undefined, lang);
  const text = [causeText, chargeSentence, nextText].filter(Boolean).join(' ');

  return {
    code: code || 'FAILED',
    tone: 'danger',
    text,
    ctas,
    panelRefs: [],
  };
}

/** Ánh xạ từng vấn đề trong `checkResult` của nháp (lỗi chặn dùng hoặc cảnh báo). */
export function mapDraftCheckIssue(
  issue: AiImageCheckIssue,
  severity: 'blocking' | 'warning',
  draft: Pick<AiImageDraftDto, 'triesUsed' | 'triesLimit' | 'countsTowardTryLimit'>,
  ctx: AiPageMessageContext = {},
): MappedAiPageMessage {
  const code = (issue.code ?? '').trim();
  const lang = ctx.lang;
  const backendMessage = issue.message?.trim() ?? '';
  const panelRefs = resolvePanelRefs(issue.panelId ? [issue.panelId] : [], ctx.panelNumberById);
  const firstPanel = panelRefs[0];
  const panelText =
    firstPanel?.panelNumber != null
      ? translate('artist.aiPage.panelChip', { number: firstPanel.panelNumber }, lang)
      : translate('artist.aiPage.panelGeneric', undefined, lang);

  if (severity === 'warning') {
    const text =
      code === 'SLOT_DIVIDER_LINE'
        ? translate('artist.aiPage.messages.slotDividerLine', { panel: panelText }, lang)
        : backendMessage ||
          translate('artist.aiPage.messages.checkWarningFallback', { detail: code }, lang);
    return {
      code: code || 'WARNING',
      tone: 'warning',
      text,
      ctas: [],
      panelRefs,
    };
  }

  const used = draft.triesUsed ?? ctx.triesUsed;
  const limit = draft.triesLimit ?? ctx.triesLimit;
  const triesSuffix =
    used != null && limit != null
      ? translate('artist.aiPage.messages.triesSuffix', { used, limit }, lang)
      : '';

  if (code === 'SLOT_EMPTY') {
    return {
      code,
      tone: 'danger',
      text: translate('artist.aiPage.messages.slotEmpty', { panel: panelText, triesSuffix }, lang),
      ctas: ['previewDraft', 'regenerate', 'uploadManual'],
      panelRefs,
    };
  }

  if (code === 'SLOT_HAS_COLOR') {
    return {
      code,
      tone: 'danger',
      text: translate(
        'artist.aiPage.messages.slotHasColor',
        { panel: panelText, triesSuffix },
        lang,
      ),
      ctas: ['previewDraft', 'regenerate', 'uploadManual'],
      panelRefs,
    };
  }

  if (code === 'IMAGE_ASPECT_MISMATCH') {
    return {
      code,
      tone: 'danger',
      text: translate('artist.aiPage.messages.imageAspectMismatch', { triesSuffix }, lang),
      ctas: ['previewDraft', 'regenerate', 'uploadManual'],
      panelRefs,
    };
  }

  if (code === 'PATCH_OUTSIDE_CHANGED') {
    return {
      code,
      tone: 'danger',
      text: translate('artist.aiPage.messages.patchOutsideChanged', { triesSuffix }, lang),
      ctas: ['previewDraft', 'regenerate', 'uploadManual'],
      panelRefs,
    };
  }

  if (code === 'PATCH_BASE_CHANGED') {
    const causeText = ensureSentence(
      backendMessage ||
        translate('artist.aiPage.messages.failedPatchBaseChangedCause', undefined, lang),
    );
    const chargeSentence = formatDraftFailureCharge(draft, ctx);
    const nextText = translate(
      'artist.aiPage.messages.failedPatchBaseChangedNext',
      undefined,
      lang,
    );
    return {
      code,
      tone: 'danger',
      text: [causeText, chargeSentence, nextText].filter(Boolean).join(' '),
      ctas: ['regenerate', 'uploadManual'],
      panelRefs,
    };
  }

  return {
    code: code || 'CHECK_BLOCKED',
    tone: 'danger',
    text: translate(
      'artist.aiPage.messages.checkBlockingFallback',
      { detail: backendMessage || code, triesSuffix },
      lang,
    ),
    ctas: ['previewDraft', 'regenerate', 'uploadManual'],
    panelRefs,
  };
}
