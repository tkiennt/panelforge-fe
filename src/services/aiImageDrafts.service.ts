// src/services/aiImageDrafts.service.ts
// Nháp ảnh AI theo panel, đồ thị version AI và bảng chi phí/quota sinh ảnh (BE: AiImageDraftsController, TASK-425.10 / 425.20).
import axiosClient from '@/api/axiosClient';
import { translate } from '@/lib/i18n';
import type { AssetReferenceDto } from '@/types/pipeline';
import type { AiImageTool } from './pipeline.service';
import type { BibleEntryRevisionDto } from './bible.service';

export type AiImageDraftPurpose = 'Draft' | 'Reference';

export type AiImageDraftKind = 'Panel' | 'Page' | 'Patch' | 'Bible';

export type AiImageDraftStatus = 'Queued' | 'Running' | 'Ready' | 'Failed' | 'Used' | 'Discarded';

/** Trạng thái tự kiểm Vision sau khi sinh nháp (BE: AiImageSelfCheckStatus). */
export type AiImageSelfCheckStatus =
  'Pending' | 'Checking' | 'Passed' | 'Failed' | 'Skipped' | 'Unavailable';

export interface AiImageCheckIssue {
  code?: string | null;
  message?: string | null;
  panelId?: string | null;
}

export interface AiImageCheckResult {
  blockingErrors?: AiImageCheckIssue[] | null;
  warnings?: AiImageCheckIssue[] | null;
}

export interface AiPageBlock {
  code?: string | null;
  message?: string | null;
  panelIds?: string[] | null;
  entryId?: string | null;
  revisionId?: string | null;
  entryName?: string | null;
  variantName?: string | null;
  terms?: string[] | null;
}

export interface AiPageEstimateDto {
  estimatedTokens: number;
  reservedTokens: number;
  remainingTokens?: number | null;
  triesUsed: number;
  triesLimit: number;
  /** Token AI so ảnh với Bible sau khi vẽ; estimatedTokens chỉ tính bước vẽ. */
  selfCheckTokens?: number | null;
  /** Ảnh lệch thiết kế thì AI tự vẽ lại 1 lần. */
  mayAutoRedraw?: boolean | null;
  reasons?: AiPageBlock[] | null;
  canGenerate: boolean;
  missingVariants?: AiPageBlock[] | null;
  invalidPanelIds?: string[] | null;
}

export interface CreateAiPageDraftRequest {
  stageId: string;
  instruction?: string | null;
}

export interface GetAiPatchEstimateParams {
  panelId: string;
  changeRequestId: string;
}

export interface CreateAiPatchDraftRequest {
  changeRequestId: string;
  panelId: string;
}

export interface AiImageDraftDto {
  id: string;
  seriesId: string;
  /** null với nháp Model Sheet Bible (xem bibleEntryId). */
  chapterId: string | null;
  pageId: string | null;
  panelId: string | null;
  pipelineStageId?: string | null;
  /** Plan 19 AIIMG-02: mục Bible mà nháp Model Sheet sinh ảnh cho; null = nháp panel. */
  bibleEntryId?: string | null;
  /** Bản Bible nhận ảnh làm Concept khi Artist bấm Dùng. */
  usedBibleRevisionId?: string | null;
  tool: AiImageTool;
  purpose: AiImageDraftPurpose;
  backgroundOnly: boolean;
  status: AiImageDraftStatus;
  requestedByUserId: string;
  instruction?: string | null;
  prompt: string;
  promptTemplate: string;
  bibleRevisionIdsJson: string;
  referenceEntryIdsJson: string;
  inputAssetReferenceId?: string | null;
  parentDraftId?: string | null;
  provider: string;
  model: string;
  sha256?: string | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  createdAt: string;
  startedAt?: string | null;
  completedAt?: string | null;
  usedAssetReferenceId?: string | null;
  decidedByUserId?: string | null;
  decidedAt?: string | null;
  queuePosition?: number | null;
  previousPanelAssetReferenceId?: string | null;
  /** Phần prompt người dùng xem/sửa được (TASK-425.15). */
  editablePrompt: string;
  /** Phần ràng buộc khoá do server ghép ở cuối, không sửa được. */
  lockedConstraints: string;
  /** TASK-425.31: tên bước & số version của InputAssetReferenceId. */
  inputStageName?: string | null;
  inputVersionNumber?: number | null;
  /** false = dựa trên bản cũ; null = không áp dụng. */
  inputIsCurrent?: boolean | null;
  /** true = ảnh dựa trên nội dung cũ (mô tả/nhân vật panel đã đổi). */
  contentChanged?: boolean | null;
  /** TASK-425.34: seed chọn lúc tạo theo model dự kiến. */
  seed?: number | null;
  kind?: AiImageDraftKind;
  checkResult?: AiImageCheckResult | null;
  triesUsed?: number | null;
  triesLimit?: number | null;
  estimatedTokens?: number | null;
  countsTowardTryLimit?: boolean | null;
  baseReferenceId?: string | null;
  patchPanelId?: string | null;
  changeRequestId?: string | null;
  /** TASK-521: trạng thái tự kiểm Vision sau khi sinh nháp; null = không thuộc diện tự kiểm. */
  selfCheckStatus?: AiImageSelfCheckStatus | null;
  /** true = nháp do hệ thống tự vẽ lại từ parentDraftId khi bản cha lệch thiết kế. */
  isAutoFix?: boolean;
}

export interface UseAiImageDraftRequest {
  acceptOutdatedContent?: boolean;
}

export interface DownloadAiImageDraftResult {
  blob: Blob;
  fileName: string;
}

export interface CreateBibleAiImageDraftRequest {
  instruction?: string | null;
  parentDraftId?: string | null;
  targetRevisionId?: string | null;
}

export interface UseBibleAiImageDraftRequest {
  expectedVersionNumber?: number | null;
  note?: string | null;
  targetRevisionId?: string | null;
}

export interface AiVersionNodeDto {
  id: string;
  kind: 'Version' | 'Draft' | string;
  pipelineStageId?: string | null;
  versionNumber?: number | null;
  source: 'Manual' | 'AiThumbnail' | 'AiDraft' | 'AiDownload' | string;
  tool?: AiImageTool | null;
  status?: AiImageDraftStatus | null;
  sha256?: string | null;
  byUserId: string;
  createdAt: string;
  isCurrent: boolean;
  parentDraftId?: string | null;
  usedAssetReferenceId?: string | null;
  inputAssetReferenceId?: string | null;
  previousPanelAssetReferenceId?: string | null;
  sourceDraftId?: string | null;
  sourceAiSuggestionId?: string | null;
  aiDownloadDraftIds?: string[] | null;
  aiDownloadDeclined?: boolean;
  /** Lời dặn người dùng gõ khi sinh/sinh lại nháp (chỉ có ở Draft) */
  instruction?: string | null;
  /** true = ảnh cả trang, không phải ảnh riêng của khung */
  isWholePage?: boolean;
  /** Nháp vá: số khung được vá (ảnh vẫn là cả trang) */
  patchPanelNumber?: number | null;
}

export interface AiVersionStageDto {
  stageId: string;
  name: string;
  stageOrder: number;
  aiImageTool: AiImageTool;
  aiPixelsInFinal: boolean;
  approvedPriorVersionId?: string | null;
  currentVersionId?: string | null;
  versions: AiVersionNodeDto[];
  drafts: AiVersionNodeDto[];
}

export interface AiVersionGraphDto {
  panelId: string;
  pageId: string;
  panelNumber?: number;
  /** Vị trí khung trên trang, để cắt phần của khung từ ảnh cả trang */
  boundingBox?: string | null;
  pageWidthPx?: number;
  pageHeightPx?: number;
  stages: AiVersionStageDto[];
  references: AiVersionNodeDto[];
}

export interface AiImageUsageRowDto {
  key: string;
  generated: number;
  used: number;
  discarded: number;
  failed: number;
  /** null = chưa có giá. */
  estimatedCostUsd: number | null;
}

export interface AiImageUsageDto {
  from: string;
  to: string;
  requested: number;
  generated: number;
  used: number;
  discarded: number;
  failed: number;
  pending: number;
  regenerations: number;
  thumbnailsGenerated: number;
  useRate: number;
  avgSeconds?: number | null;
  p95Seconds?: number | null;
  returnedAiSubmissions: number;
  usersReusingAcrossChapters: number;
  /** null = chưa có giá. */
  estimatedCostUsd: number | null;
  bySeries: AiImageUsageRowDto[];
  byUser: AiImageUsageRowDto[];
  byTool: AiImageUsageRowDto[];
  /** TASK-425.36: số nháp Lên nét + Tô phẳng đã Dùng, số mục trả về lý do lệch bước trước, và tỉ lệ lệch (null = chưa có dữ liệu). */
  aiTransformUsed?: number;
  deviatesFromPreviousStage?: number;
  deviationRate?: number | null;
}

export class AiImageApiError extends Error {
  code?: string;
  status?: number;
  details?: Record<string, any> | AiImageCheckIssue[];
  constructor(
    message: string,
    code?: string,
    status?: number,
    details?: Record<string, any> | AiImageCheckIssue[],
  ) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export const isActiveDraftStatus = (status?: AiImageDraftStatus | null): boolean =>
  status === 'Queued' || status === 'Running';

export const isAiOriginatedArtwork = (
  ref?: Pick<
    AssetReferenceDto,
    | 'sourceAiImageDraftId'
    | 'sourceAiSuggestionId'
    | 'aiDownloadDraftIds'
    | 'aiDownloadDeclined'
    | 'hasAiLineage'
  > | null,
): boolean =>
  Boolean(
    ref?.hasAiLineage ||
    ref?.sourceAiImageDraftId ||
    ref?.sourceAiSuggestionId ||
    ((ref?.aiDownloadDraftIds?.length ?? 0) > 0 && !ref?.aiDownloadDeclined),
  );

/** Version tải lên sau khi "Tải PNG gốc" mà không khai báo không dùng (dòng AI từ lượt tải, TASK-425.27). */
export const isAiDownloadBasedArtwork = (
  ref?: Pick<
    AssetReferenceDto,
    'sourceAiImageDraftId' | 'sourceAiSuggestionId' | 'aiDownloadDraftIds' | 'aiDownloadDeclined'
  > | null,
): boolean =>
  Boolean(
    !ref?.sourceAiImageDraftId &&
    !ref?.sourceAiSuggestionId &&
    (ref?.aiDownloadDraftIds?.length ?? 0) > 0 &&
    !ref?.aiDownloadDeclined,
  );

/** Version có lượt "Tải PNG gốc" trước đó nhưng Artist đã khai báo "Tôi không dùng ảnh AI đã tải". */
export const hasDeclinedAiDownload = (
  ref?: Pick<AssetReferenceDto, 'aiDownloadDraftIds' | 'aiDownloadDeclined'> | null,
): boolean => Boolean(ref?.aiDownloadDeclined && (ref?.aiDownloadDraftIds?.length ?? 0) > 0);

/** Định dạng danh sách mã nháp AI đã tải: ưu tiên số thứ tự "#1, #2" nếu có map, ngược lại rút gọn id "#a1b2c3". */
export function formatAiDownloadRefs(
  draftIds?: readonly string[] | null,
  draftIndexById?: ReadonlyMap<string, number> | Record<string, number> | null,
): string {
  if (!draftIds || draftIds.length === 0) return '';
  const unique = Array.from(new Set(draftIds.filter(Boolean)));
  return unique
    .map((id) => {
      const idx =
        draftIndexById instanceof Map
          ? draftIndexById.get(id)
          : draftIndexById && typeof draftIndexById === 'object'
            ? draftIndexById[id]
            : undefined;
      return idx != null ? `#${idx}` : `#${id.slice(0, 6)}`;
    })
    .join(', ');
}

function toError(error: any, fallback: string): AiImageApiError {
  const data = error?.response?.data;
  const status: number | undefined = error?.response?.status;
  const serverMsg =
    typeof data?.error === 'string' && data.error.trim()
      ? data.error.trim()
      : typeof data?.message === 'string' && data.message.trim()
        ? data.message.trim()
        : typeof data?.detail === 'string' && data.detail.trim()
          ? data.detail.trim()
          : typeof data?.title === 'string' && data.title.trim()
            ? data.title.trim()
            : '';
  const code: string | undefined =
    data?.code ||
    (status === 403
      ? 'FORBIDDEN'
      : status === 409
        ? 'CONFLICT'
        : status === 429
          ? 'AI_QUOTA_EXCEEDED'
          : status === 503
            ? 'AI_UNAVAILABLE'
            : undefined);
  const message = serverMsg || fallback;
  return new AiImageApiError(message, code, status, data?.details);
}

/** Giải mã body JSON khi request dùng responseType: 'blob' trả lỗi (403/409/404...). */
async function toBlobAwareError(error: any, fallback: string): Promise<AiImageApiError> {
  const rawData = error?.response?.data;
  if (rawData && typeof rawData.text === 'function') {
    try {
      const text = await rawData.text();
      if (text) {
        const parsed = JSON.parse(text);
        return toError({ ...error, response: { ...error.response, data: parsed } }, fallback);
      }
    } catch {
      // rơi về fallback
    }
  }
  return toError(error, fallback);
}

function extensionFromMimeType(mimeType?: string | null): string {
  const normalized = mimeType?.split(';')[0]?.trim().toLowerCase();
  if (normalized === 'image/jpeg' || normalized === 'image/jpg') return 'jpg';
  if (normalized === 'image/webp') return 'webp';
  if (normalized === 'image/png') return 'png';
  return 'png';
}

function parseContentDispositionFileName(header?: string | null): string | null {
  if (!header) return null;
  const extMatch = header.match(/filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;\r\n]+)/i);
  const plainMatch =
    extMatch ??
    header.match(/filename\s*=\s*"([^"\r\n]+)"/i) ??
    header.match(/filename\s*=\s*'([^'\r\n]+)'/i) ??
    header.match(/filename\s*=\s*([^;\r\n]+)/i);
  const raw = plainMatch?.[1]?.trim();
  if (!raw) return null;
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    decoded = raw;
  }
  const sanitized = decoded.replace(/[/\\]/g, '').trim();
  return sanitized || null;
}

function buildFallbackDraftFileName(
  blobType?: string | null,
  fallback?: { pageNumber?: number | null; draftNumber?: number | null },
): string {
  const pagePart = fallback?.pageNumber != null ? String(fallback.pageNumber) : '0';
  const draftPart = fallback?.draftNumber != null ? String(fallback.draftNumber) : '1';
  return `ai-trang-${pagePart}-${draftPart}.${extensionFromMimeType(blobType)}`;
}

export const aiImageDraftsService = {
  /** Đường dẫn ảnh nháp để truyền cho <AuthenticatedImage> (dùng Bearer/cookie, không để token trên URL). */
  getDraftImagePath(seriesId: string, draftId: string): string {
    return `/api/series/${seriesId}/ai-image-drafts/${draftId}/image`;
  },

  /** GET /api/chapters/{chapterId}/pages/{pageId}/ai-image-estimate?stageId=&kind=Page */
  async getPageEstimate(
    chapterId: string,
    pageId: string,
    params: { stageId: string; kind?: AiImageDraftKind },
  ): Promise<AiPageEstimateDto> {
    try {
      const res = await axiosClient.get<AiPageEstimateDto>(
        `/chapters/${chapterId}/pages/${pageId}/ai-image-estimate`,
        { params: { stageId: params.stageId, kind: params.kind ?? 'Page' } },
      );
      return res.data;
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.estimateFailed'));
    }
  },

  /** GET /api/chapters/{chapterId}/pages/{pageId}/ai-image-estimate?kind=Patch&panelId=&changeRequestId= */
  async getPatchEstimate(
    chapterId: string,
    pageId: string,
    params: GetAiPatchEstimateParams,
  ): Promise<AiPageEstimateDto> {
    try {
      const res = await axiosClient.get<AiPageEstimateDto>(
        `/chapters/${chapterId}/pages/${pageId}/ai-image-estimate`,
        {
          params: {
            kind: 'Patch',
            panelId: params.panelId,
            changeRequestId: params.changeRequestId,
          },
        },
      );
      return res.data;
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.estimateFailed'));
    }
  },

  /** POST /api/chapters/{chapterId}/pages/{pageId}/ai-image-drafts/patch → 202 AiImageDraftDto */
  async createPatchDraft(
    chapterId: string,
    pageId: string,
    body: CreateAiPatchDraftRequest,
  ): Promise<AiImageDraftDto> {
    try {
      const res = await axiosClient.post<AiImageDraftDto>(
        `/chapters/${chapterId}/pages/${pageId}/ai-image-drafts/patch`,
        {
          changeRequestId: body.changeRequestId,
          panelId: body.panelId,
        },
      );
      return res.data;
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.createFailed'));
    }
  },

  /** POST /api/chapters/{chapterId}/pages/{pageId}/ai-image-drafts → 202 AiImageDraftDto */
  async createPageDraft(
    chapterId: string,
    pageId: string,
    body: CreateAiPageDraftRequest,
  ): Promise<AiImageDraftDto> {
    try {
      const payload: CreateAiPageDraftRequest = { stageId: body.stageId };
      if (body.instruction?.trim()) {
        payload.instruction = body.instruction.trim();
      }
      const res = await axiosClient.post<AiImageDraftDto>(
        `/chapters/${chapterId}/pages/${pageId}/ai-image-drafts`,
        payload,
      );
      return res.data;
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.createFailed'));
    }
  },

  /** GET /api/chapters/{chapterId}/pages/{pageId}/ai-image-drafts?stageId=&includeDiscarded= */
  async listPageDrafts(
    chapterId: string,
    pageId: string,
    params: { stageId: string; includeDiscarded?: boolean },
  ): Promise<AiImageDraftDto[]> {
    try {
      const query: Record<string, string | boolean> = { stageId: params.stageId };
      if (params.includeDiscarded !== undefined) {
        query.includeDiscarded = params.includeDiscarded;
      }
      const res = await axiosClient.get<AiImageDraftDto[]>(
        `/chapters/${chapterId}/pages/${pageId}/ai-image-drafts`,
        { params: query },
      );
      return res.data || [];
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.listFailed'));
    }
  },

  /** Tải ảnh nháp dạng blob bản xem WebP (có xác thực) để hiển thị trong modal so sánh/chồng lớp. */
  async fetchDraftImageBlobUrl(seriesId: string, draftId: string): Promise<string> {
    try {
      const res = await axiosClient.get(`/series/${seriesId}/ai-image-drafts/${draftId}/image`, {
        responseType: 'blob',
      });
      return URL.createObjectURL(res.data);
    } catch (e) {
      throw await toBlobAwareError(e, translate('errors.services.aiImage.downloadFailed'));
    }
  },

  /** POST /api/series/{seriesId}/ai-image-drafts/{draftId}/discard → 200 AiImageDraftDto */
  async discardDraft(seriesId: string, draftId: string): Promise<AiImageDraftDto> {
    try {
      const res = await axiosClient.post<AiImageDraftDto>(
        `/series/${seriesId}/ai-image-drafts/${draftId}/discard`,
      );
      return res.data;
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.discardFailed'));
    }
  },

  /** POST /api/series/{seriesId}/ai-image-drafts/{draftId}/use → 200 AssetReferenceDto */
  async useDraft(
    seriesId: string,
    draftId: string,
    options?: UseAiImageDraftRequest,
  ): Promise<AssetReferenceDto> {
    try {
      const body: UseAiImageDraftRequest =
        options?.acceptOutdatedContent !== undefined
          ? { acceptOutdatedContent: options.acceptOutdatedContent }
          : {};
      const res = await axiosClient.post<AssetReferenceDto>(
        `/series/${seriesId}/ai-image-drafts/${draftId}/use`,
        body,
      );
      return res.data;
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.useFailed'));
    }
  },

  /** POST /api/series/{seriesId}/ai-image-drafts/{draftId}/download → 200 file ảnh gốc (blob). */
  async downloadDraft(
    seriesId: string,
    draftId: string,
    fallback?: { pageNumber?: number | null; draftNumber?: number | null },
  ): Promise<DownloadAiImageDraftResult> {
    try {
      const res = await axiosClient.post<Blob>(
        `/series/${seriesId}/ai-image-drafts/${draftId}/download`,
        null,
        { responseType: 'blob' },
      );
      const header =
        res.headers?.['content-disposition'] ?? res.headers?.['Content-Disposition'] ?? null;
      const fileName =
        parseContentDispositionFileName(typeof header === 'string' ? header : null) ??
        buildFallbackDraftFileName(res.data?.type, fallback);
      return { blob: res.data, fileName };
    } catch (e) {
      throw await toBlobAwareError(e, translate('errors.services.aiImage.downloadFailed'));
    }
  },

  /** GET /api/series/{seriesId}/bible/entries/{entryId}/ai-image-drafts — nháp Model Sheet của mục Bible (AIIMG-02). */
  async listBibleDrafts(seriesId: string, entryId: string): Promise<AiImageDraftDto[]> {
    try {
      const res = await axiosClient.get<AiImageDraftDto[]>(
        `/series/${seriesId}/bible/entries/${entryId}/ai-image-drafts`,
      );
      return res.data || [];
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.listFailed'));
    }
  },

  /** POST /api/series/{seriesId}/bible/entries/{entryId}/ai-image-drafts → 202 AiImageDraftDto (chỉ Artist). */
  async createBibleDraft(
    seriesId: string,
    entryId: string,
    body: CreateBibleAiImageDraftRequest = {},
  ): Promise<AiImageDraftDto> {
    try {
      const payload: CreateBibleAiImageDraftRequest = {};
      if (body.instruction?.trim()) payload.instruction = body.instruction.trim();
      if (body.parentDraftId) payload.parentDraftId = body.parentDraftId;
      if (body.targetRevisionId) payload.targetRevisionId = body.targetRevisionId;
      const res = await axiosClient.post<AiImageDraftDto>(
        `/series/${seriesId}/bible/entries/${entryId}/ai-image-drafts`,
        payload,
      );
      return res.data;
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.createFailed'));
    }
  },

  /**
   * POST /api/series/{seriesId}/ai-image-drafts/{draftId}/use-in-bible — Artist nộp Model Sheet làm Concept cho biến thể;
   * Editor duyệt và khoá Canon sau (BR-06).
   */
  async useBibleDraft(
    seriesId: string,
    draftId: string,
    body: UseBibleAiImageDraftRequest = {},
  ): Promise<BibleEntryRevisionDto> {
    try {
      const payload: UseBibleAiImageDraftRequest = {};
      if (body.note?.trim()) payload.note = body.note.trim();
      if (body.targetRevisionId) payload.targetRevisionId = body.targetRevisionId;
      if (typeof body.expectedVersionNumber === 'number') {
        payload.expectedVersionNumber = body.expectedVersionNumber;
      }
      const res = await axiosClient.post<BibleEntryRevisionDto>(
        `/series/${seriesId}/ai-image-drafts/${draftId}/use-in-bible`,
        payload,
      );
      return res.data;
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.bibleUseFailed'));
    }
  },

  /**
   * POST /api/series/{seriesId}/ai-image-drafts/{draftId}/regenerate → 202 AiImageDraftDto. `useParentAsReference`: gửi ảnh nháp gốc
   * làm tham chiếu để giữ bố cục (Plan 19 §6.8, chỉ nháp panel đã có ảnh).
   */
  async regenerateDraft(
    seriesId: string,
    draftId: string,
    instruction?: string | null,
    options?: {
      discardOldest?: boolean;
      editedPrompt?: string | null;
      useParentAsReference?: boolean;
      allowEmptyInstruction?: boolean;
    },
  ): Promise<AiImageDraftDto> {
    try {
      const body: Record<string, unknown> = {};
      const trimmed = instruction?.trim() ?? '';
      if (trimmed) {
        body.instruction = trimmed;
      } else if (options?.allowEmptyInstruction) {
        body.instruction = '';
      }
      if (options?.discardOldest) body.discardOldest = true;
      if (options?.editedPrompt?.trim()) body.editedPrompt = options.editedPrompt.trim();
      if (options?.useParentAsReference) body.useParentAsReference = true;
      const res = await axiosClient.post<AiImageDraftDto>(
        `/series/${seriesId}/ai-image-drafts/${draftId}/regenerate`,
        body,
      );
      return res.data;
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.regenerateFailed'));
    }
  },

  /** GET /api/series/{seriesId}/panels/{panelId}/ai-version-graph → 200 AiVersionGraphDto */
  async getPanelVersionGraph(seriesId: string, panelId: string): Promise<AiVersionGraphDto> {
    try {
      const res = await axiosClient.get<AiVersionGraphDto>(
        `/series/${seriesId}/panels/${panelId}/ai-version-graph`,
      );
      return res.data;
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.versionGraphFailed'));
    }
  },

  /** GET /api/series/{seriesId}/ai-image-usage?from=&to= (Producer/Editor) */
  async getSeriesUsage(
    seriesId: string,
    params?: { from?: string; to?: string },
  ): Promise<AiImageUsageDto> {
    try {
      const res = await axiosClient.get<AiImageUsageDto>(`/series/${seriesId}/ai-image-usage`, {
        params,
      });
      return res.data;
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.usageFailed'));
    }
  },

  /** GET /api/workspaces/{workspaceId}/ai-image-usage?from=&to= (Producer/Editor) */
  async getWorkspaceUsage(
    workspaceId: string,
    params?: { from?: string; to?: string },
  ): Promise<AiImageUsageDto> {
    try {
      const res = await axiosClient.get<AiImageUsageDto>(
        `/workspaces/${workspaceId}/ai-image-usage`,
        { params },
      );
      return res.data;
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.usageFailed'));
    }
  },
};
