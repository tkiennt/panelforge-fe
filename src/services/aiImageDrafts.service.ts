// src/services/aiImageDrafts.service.ts
// Nháp ảnh AI theo panel, đồ thị version AI và bảng chi phí/quota sinh ảnh (BE: AiImageDraftsController, TASK-425.10 / 425.20).
import axiosClient from '@/api/axiosClient';
import { translate } from '@/lib/i18n';
import type { AssetReferenceDto, ImageConsistencyResultDto } from '@/types/pipeline';
import type { AiImageTool } from './pipeline.service';
import type { ScriptStatus } from './chapter.service';
import { downloadBlob } from './admin.service';

export type AiImageDraftPurpose = 'Draft' | 'Reference';

export type AiImageDraftKind = 'Panel' | 'Page' | 'Patch' | 'Bible';

export type AiImageDraftStatus = 'Queued' | 'Running' | 'Ready' | 'Failed' | 'Used' | 'Discarded';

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
  reasons?: AiPageBlock[] | null;
  canGenerate: boolean;
  missingVariants?: AiPageBlock[] | null;
  invalidPanelIds?: string[] | null;
}

export interface CreateAiPageDraftRequest {
  stageId: string;
  instruction?: string | null;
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
  /** Bản Bible nhận ảnh làm Concept khi Editor bấm Dùng. */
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
}

export interface CreateAiImageDraftRequest {
  purpose?: AiImageDraftPurpose;
  backgroundOnly?: boolean;
  instruction?: string | null;
  editedPrompt?: string | null;
  usePreviousPanel?: boolean;
  discardOldest?: boolean;
  /** Chỉ với purpose Reference: ảnh màu hoàn chỉnh để xem (mặc định ảnh theo chất liệu của bước) */
  finished?: boolean;
}

export interface CreateAiImageDraftBatchRequest {
  panelIds: string[];
  purpose?: AiImageDraftPurpose;
  backgroundOnly?: boolean;
  instruction?: string | null;
  usePreviousPanel?: boolean;
  discardOldest?: boolean;
}

export interface AiImageDraftBatchItemDto {
  panelId: string;
  draft?: AiImageDraftDto | null;
  errorCode?: string | null;
  error?: string | null;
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
  stages: AiVersionStageDto[];
  references: AiVersionNodeDto[];
}

export interface AiImageUsageRowDto {
  key: string;
  generated: number;
  used: number;
  discarded: number;
  failed: number;
  estimatedCostUsd: number;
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
  estimatedCostUsd: number;
  monthlyImageQuota: number;
  usedImagesCurrentMonth: number;
  dailyImageQuota: number;
  usedImagesToday: number;
  imageQuotaWarning: boolean;
  bySeries: AiImageUsageRowDto[];
  byUser: AiImageUsageRowDto[];
  byTool: AiImageUsageRowDto[];
  /** TASK-425.36: số nháp Lên nét + Tô phẳng đã Dùng, số mục trả về lý do lệch bước trước, và tỉ lệ lệch (null = chưa có dữ liệu). */
  aiTransformUsed?: number;
  deviatesFromPreviousStage?: number;
  deviationRate?: number | null;
}

/** Q45: trạng thái ảnh AI của một trang (hàng chờ duyệt của Producer). */
export type AiPageState =
  'Empty' | 'InProgress' | 'AwaitingReview' | 'ChangesRequested' | 'Approved';
export type AiPageReviewDecision = 'Approved' | 'ChangesRequested';

export interface AiPageReviewInfoDto {
  decision: AiPageReviewDecision;
  note?: string | null;
  reviewedByUserId: string;
  createdAt: string;
}

export interface AiPageReviewStateDto {
  chapterId: string;
  pageId: string;
  pageNumber: number;
  panelsTotal: number;
  panelsChosen: number;
  running: number;
  lastChosenAt?: string | null;
  state: AiPageState;
  latestReview?: AiPageReviewInfoDto | null;
}

export interface AiChapterProgressDto {
  chapterId: string;
  chapterNumber: number;
  title?: string | null;
  status: string;
  scriptStatus?: ScriptStatus;
  pagesTotal: number;
  panelsTotal: number;
  panelsChosen: number;
  pagesAwaitingReview: number;
  pagesChangesRequested: number;
  pagesApproved: number;
  submissionState?: AiChapterSubmissionState;
  submittedAt?: string | null;
}

/** Plan 19 §6: Editing (Editor đang làm) | Submitted (chờ Producer, ảnh khoá) | Returned (Producer trả sửa ít nhất một trang). */
export type AiChapterSubmissionState = 'Editing' | 'Submitted' | 'Returned';

export interface AiChapterSubmissionDto {
  chapterId: string;
  state: AiChapterSubmissionState;
  submittedByUserId?: string | null;
  submittedAt?: string | null;
}

export class AiImageApiError extends Error {
  code?: string;
  status?: number;
  details?: Record<string, any>;
  constructor(message: string, code?: string, status?: number, details?: Record<string, any>) {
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

function parseFileName(contentDisposition: string | undefined, fallback: string): string {
  if (!contentDisposition) return fallback;
  const match = contentDisposition.match(/filename\*?=['"]?(?:UTF-8'')?([^"';]+)['"]?/i);
  if (match && match[1]) {
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  }
  return fallback;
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

  /** POST /api/series/{seriesId}/panels/{panelId}/ai-image-drafts → 202 AiImageDraftDto */
  async createDraft(
    seriesId: string,
    panelId: string,
    body: CreateAiImageDraftRequest = {},
  ): Promise<AiImageDraftDto> {
    try {
      const res = await axiosClient.post<AiImageDraftDto>(
        `/series/${seriesId}/panels/${panelId}/ai-image-drafts`,
        body,
      );
      return res.data;
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.createFailed'));
    }
  },

  /** POST /api/series/{seriesId}/panels/{panelId}/ai-image-drafts/preview → 200 AiImageDraftDto (không lưu) */
  async previewPrompt(
    seriesId: string,
    panelId: string,
    body: CreateAiImageDraftRequest = {},
  ): Promise<AiImageDraftDto> {
    try {
      const res = await axiosClient.post<AiImageDraftDto>(
        `/series/${seriesId}/panels/${panelId}/ai-image-drafts/preview`,
        body,
      );
      return res.data;
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.previewFailed'));
    }
  },

  /** POST /api/series/{seriesId}/ai-image-drafts/batch → 202 AiImageDraftBatchItemDto[] (1–6 panel) */
  async createBatch(
    seriesId: string,
    body: CreateAiImageDraftBatchRequest,
  ): Promise<AiImageDraftBatchItemDto[]> {
    try {
      const res = await axiosClient.post<AiImageDraftBatchItemDto[]>(
        `/series/${seriesId}/ai-image-drafts/batch`,
        body,
      );
      return res.data;
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.batchFailed'));
    }
  },

  /** GET /api/series/{seriesId}/panels/{panelId}/ai-image-drafts?includeDiscarded= */
  async listPanelDrafts(
    seriesId: string,
    panelId: string,
    includeDiscarded = false,
  ): Promise<AiImageDraftDto[]> {
    try {
      const res = await axiosClient.get<AiImageDraftDto[]>(
        `/series/${seriesId}/panels/${panelId}/ai-image-drafts`,
        { params: includeDiscarded ? { includeDiscarded: true } : undefined },
      );
      return res.data || [];
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.listFailed'));
    }
  },

  /** GET /api/series/{seriesId}/ai-image-drafts/{draftId} */
  async getDraft(seriesId: string, draftId: string): Promise<AiImageDraftDto> {
    try {
      const res = await axiosClient.get<AiImageDraftDto>(
        `/series/${seriesId}/ai-image-drafts/${draftId}`,
      );
      return res.data;
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.getFailed'));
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

  /**
   * POST /api/series/{seriesId}/ai-image-drafts/{draftId}/download — "Tải PNG gốc":
   * trả file gốc và ghi lượt tải trên BE để lần tải lên kế tiếp mang nguồn AI (TASK-425.27 / TASK-425.39).
   * 403 ở mức Chỉ gợi ý / ảnh tham khảo / không giữ bước; 409 khi bản duyệt bước trước đã đổi.
   */
  async downloadDraftImage(seriesId: string, draftId: string): Promise<void> {
    try {
      const res = await axiosClient.post(
        `/series/${seriesId}/ai-image-drafts/${draftId}/download`,
        null,
        { responseType: 'blob' },
      );
      const fileName = parseFileName(
        res.headers?.['content-disposition'],
        `ai-draft-${draftId.slice(0, 8)}.png`,
      );
      downloadBlob(res.data, fileName);
    } catch (e: any) {
      const status: number | undefined = e?.response?.status;
      const fallback =
        status === 403
          ? translate('errors.services.aiImage.downloadForbidden')
          : status === 409
            ? translate('errors.services.aiImage.downloadConflict')
            : translate('errors.services.aiImage.downloadFailed');
      throw await toBlobAwareError(e, fallback);
    }
  },

  /**
   * POST /api/series/{seriesId}/pages/{pageId}/ai-image-drafts/download — "Tải cả trang" (TASK-425.35):
   * chọn 1 nháp Ready cho mỗi panel trên trang → nhận file ZIP; lỗi trả details.draftId.
   */
  async downloadPageDraftsZip(seriesId: string, pageId: string, draftIds: string[]): Promise<void> {
    try {
      const res = await axiosClient.post(
        `/series/${seriesId}/pages/${pageId}/ai-image-drafts/download`,
        { draftIds },
        { responseType: 'blob' },
      );
      const fileName = parseFileName(
        res.headers?.['content-disposition'],
        `ai-page-${pageId.slice(0, 8)}.zip`,
      );
      downloadBlob(res.data, fileName);
    } catch (e: any) {
      const status: number | undefined = e?.response?.status;
      const fallback =
        status === 403
          ? translate('errors.services.aiImage.downloadForbidden')
          : status === 409
            ? translate('errors.services.aiImage.downloadConflict')
            : translate('errors.services.aiImage.downloadFailed');
      throw await toBlobAwareError(e, fallback);
    }
  },

  /** POST /api/series/{seriesId}/ai-image-drafts/{draftId}/use → 200 AssetReferenceDto */
  async useDraft(
    seriesId: string,
    draftId: string,
    options?: { acceptOutdatedContent?: boolean },
  ): Promise<AssetReferenceDto> {
    try {
      const url = `/series/${seriesId}/ai-image-drafts/${draftId}/use`;
      const res = options?.acceptOutdatedContent
        ? await axiosClient.post<AssetReferenceDto>(url, { acceptOutdatedContent: true })
        : await axiosClient.post<AssetReferenceDto>(url);
      return res.data;
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.useFailed'));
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

  /** POST /api/series/{seriesId}/bible/entries/{entryId}/ai-image-drafts → 202 AiImageDraftDto (chỉ Editor). */
  async createBibleDraft(
    seriesId: string,
    entryId: string,
    instruction?: string | null,
  ): Promise<AiImageDraftDto> {
    try {
      const res = await axiosClient.post<AiImageDraftDto>(
        `/series/${seriesId}/bible/entries/${entryId}/ai-image-drafts`,
        instruction?.trim() ? { instruction: instruction.trim() } : {},
      );
      return res.data;
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.createFailed'));
    }
  },

  /**
   * POST /api/series/{seriesId}/ai-image-drafts/{draftId}/use-in-bible — nộp Model Sheet làm Concept cho bản hiện hành của mục;
   * một Editor khác khoá Canon (BR-06).
   */
  async useBibleDraft(seriesId: string, draftId: string, note?: string | null): Promise<void> {
    try {
      await axiosClient.post(
        `/series/${seriesId}/ai-image-drafts/${draftId}/use-in-bible`,
        note?.trim() ? { note: note.trim() } : {},
      );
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

  /**
   * POST /api/series/{seriesId}/ai-image-drafts/{draftId}/check-consistency → 200 ImageConsistencyResultDto. Vision so nháp với Model
   * Sheet của các mục Bible đã dùng để sinh; chỉ cảnh báo, không ghi finding, không chặn "Dùng" (Plan 19 §6.8).
   */
  async checkDraftConsistency(
    seriesId: string,
    draftId: string,
  ): Promise<ImageConsistencyResultDto> {
    try {
      const res = await axiosClient.post<ImageConsistencyResultDto>(
        `/series/${seriesId}/ai-image-drafts/${draftId}/check-consistency`,
      );
      return res.data;
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.checkConsistencyFailed'));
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

  /** GET /api/series/{seriesId}/ai-progress (Q45, Producer/Editor) */
  async getSeriesAiProgress(seriesId: string): Promise<AiChapterProgressDto[]> {
    try {
      const res = await axiosClient.get<AiChapterProgressDto[]>(`/series/${seriesId}/ai-progress`);
      return res.data || [];
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.progressFailed'));
    }
  },

  /** GET /api/chapters/{chapterId}/ai-page-reviews (Q45, Producer/Editor) */
  async getChapterAiReview(chapterId: string): Promise<AiPageReviewStateDto[]> {
    try {
      const res = await axiosClient.get<AiPageReviewStateDto[]>(
        `/chapters/${chapterId}/ai-page-reviews`,
      );
      return res.data || [];
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.reviewListFailed'));
    }
  },

  /** POST /api/chapters/{chapterId}/pages/{pageId}/ai-review — Producer duyệt / trả sửa (cần note) ảnh AI của trang (BR-06). */
  async reviewAiPage(
    chapterId: string,
    pageId: string,
    body: { decision: AiPageReviewDecision; note?: string | null },
  ): Promise<AiPageReviewStateDto> {
    try {
      const res = await axiosClient.post<AiPageReviewStateDto>(
        `/chapters/${chapterId}/pages/${pageId}/ai-review`,
        body,
      );
      return res.data;
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.reviewFailed'));
    }
  },

  /** GET /api/chapters/{chapterId}/ai-submission — trạng thái nộp chương ảnh AI (Plan 19 §6). */
  async getAiSubmission(chapterId: string): Promise<AiChapterSubmissionDto> {
    try {
      const res = await axiosClient.get<AiChapterSubmissionDto>(
        `/chapters/${chapterId}/ai-submission`,
      );
      return res.data;
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.submissionFailed'));
    }
  },

  /** POST /api/chapters/{chapterId}/ai-submission — Editor nộp cả chương (409 nếu còn trang chưa đủ ảnh / bị trả sửa). */
  async submitAiChapter(chapterId: string): Promise<AiChapterSubmissionDto> {
    try {
      const res = await axiosClient.post<AiChapterSubmissionDto>(
        `/chapters/${chapterId}/ai-submission`,
      );
      return res.data;
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.submissionFailed'));
    }
  },

  /** POST /api/chapters/{chapterId}/ai-submission/reopen — Editor bấm "Chỉnh sửa" để rút chương về sửa ảnh. */
  async reopenAiChapter(chapterId: string): Promise<AiChapterSubmissionDto> {
    try {
      const res = await axiosClient.post<AiChapterSubmissionDto>(
        `/chapters/${chapterId}/ai-submission/reopen`,
      );
      return res.data;
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.submissionFailed'));
    }
  },

  /** POST /api/chapters/{chapterId}/ai-review/approve-all — Producer duyệt mọi trang còn chờ của chương đã nộp (BR-06). */
  async approveAllAiPages(chapterId: string): Promise<AiPageReviewStateDto[]> {
    try {
      const res = await axiosClient.post<AiPageReviewStateDto[]>(
        `/chapters/${chapterId}/ai-review/approve-all`,
      );
      return res.data || [];
    } catch (e) {
      throw toError(e, translate('errors.services.aiImage.reviewFailed'));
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
