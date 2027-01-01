// src/services/chapter-edition.service.ts
import axiosClient from '../api/axiosClient';
import { translate } from '@/lib/i18n';
import { getAiQuotaError, workConflictText } from '@/lib/api-error';

export interface OpenEditionItem {
  languageCode: string;
  assigneeUserId: string;
  dueDate: string | null;
}

/** Lỗi của một ngôn ngữ khi mở nhiều ấn bản (`OpenEditionError` của BE). */
export interface OpenEditionLanguageError {
  languageCode: string;
  code: string;
  error: string;
}

export class OpenEditionsError extends Error {
  constructor(
    message: string,
    readonly errors: OpenEditionLanguageError[],
  ) {
    super(message);
    this.name = 'OpenEditionsError';
  }
}

export type EditionStatus = 'Draft' | 'InReview' | 'EditorApproved' | 'Approved' | 'Published';

export interface ChapterEditionDto {
  id: string;
  chapterId: string;
  languageCode: string;
  status: EditionStatus;
  isPaid: boolean;
  priceVnd: number;
  freePreviewPages: number;
  currentSnapshotId?: string | null;
  translatorUserId?: string | null;
  translatorName?: string | null;
  approvedAt?: string | null;
  approvedById?: string | null;
  approvedByName?: string | null;
  publishedAt?: string | null;
  version: number;
  createdAt: string;
  updatedAt?: string | null;
  /** D4: Publisher đã chốt Free/Trả phí (Producer chỉ xem). */
  isMonetizationConfigured?: boolean;
  isPricingConfigured?: boolean | null;
  /** BR-34: false = Producer chưa mở ấn bản dịch (rẽ nhánh từ bản gốc). */
  isOpened?: boolean;
  openedAt?: string | null;
  /** Hạn nộp bản dịch Producer đặt khi giao (UTC). */
  dueDate?: string | null;
  assigneeUserId?: string | null;
  assigneeName?: string | null;
  baseSnapshotId?: string | null;
  isSourceOutdated?: boolean;
  lastReviewComment?: string | null;
  /** Ấn bản là ngôn ngữ gốc của Series (phát hành cùng chương). */
  isOriginal?: boolean;
  /** IMP-6.1: Producer đã bàn giao ấn bản này cho Publisher. */
  isHandedOver?: boolean;
  handedOverAt?: string | null;
  /** IMP-6.2: lần Publisher trả lại gần nhất (xoá khi bàn giao lại). */
  sentBackAt?: string | null;
  sendBackReason?: string | null;
}

export interface TextStyleDto {
  [key: string]: unknown;
}

/** Bóng chữ trên lớp bản dịch. sourceElementId null = bóng thêm mới ở bản dịch. */
export type TranslationDisposition = 'Pending' | 'Translated' | 'KeepOriginal' | 'NotApplicable';

export interface TranslationElementDto {
  elementId: string;
  sourceElementId?: string | null;
  elementType: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  zIndex: number;
  text?: string | null;
  style?: TextStyleDto | null;
  scriptLineId?: string | null;
  sourceText?: string | null;
  isSourceChanged: boolean;
  overflowAckReason?: string | null;
  version: number;
  disposition?: TranslationDisposition;
  dispositionReason?: string | null;
  providerUsed?: 'Gemini' | 'OpenAI' | null;
  isFallbackUsed?: boolean | null;
  isHumanEdited?: boolean | null;
  /** SFX giữ gốc: chú thích nhỏ ≤ 40 ký tự; toạ độ px trang (tâm cạnh trên), null = ngay dưới SFX. */
  gloss?: string | null;
  glossX?: number | null;
  glossY?: number | null;
}

export interface TranslationSourceElementDto {
  elementId: string;
  elementType: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  zIndex: number;
  text?: string | null;
  style?: TextStyleDto | null;
  scriptLineId?: string | null;
  speakerId?: string | null;
}

export interface ElementWarningDto {
  elementId: string;
  code: string;
  message: string;
  relatedElementId?: string | null;
  acknowledged?: boolean;
  acknowledgedReason?: string | null;
}

export interface TranslationWorkspacePageDto {
  pageId: string;
  pageNumber: number;
  widthPx: number;
  heightPx: number;
  sourceElements: TranslationSourceElementDto[];
  elements: TranslationElementDto[];
  warnings: ElementWarningDto[];
  untranslatedSourceElementIds: string[];
  /** Trang đủ điều kiện dịch, còn sửa được và người gọi được giao dịch. */
  canEdit: boolean;
  editLockReason?: EditionPageLockReason | null;
  /** IMP-8.5: bóng Editor yêu cầu sửa còn mở (đóng khi người dịch nộp lại trang). */
  balloonRequests?: EditionBalloonChangeRequestDto[] | null;
}

/** Bóng Editor yêu cầu sửa: elementId = bóng lớp bản dịch, sourceElementId = bóng gốc chưa có bản dịch. */
export interface EditionBalloonChangeRequestDto {
  id: string;
  pageId: string;
  elementId?: string | null;
  sourceElementId?: string | null;
  comment: string;
  requestedByUserId: string;
  requestedByName?: string | null;
  requestedAt: string;
}

/** Một bóng trong yêu cầu sửa: đúng một trong elementId / sourceElementId, comment bắt buộc. */
export interface EditionBalloonRequestItem {
  pageId: string;
  elementId?: string | null;
  sourceElementId?: string | null;
  comment: string;
}

export interface TranslationWorkspaceDto {
  edition: ChapterEditionDto;
  originalLanguage: string;
  canEdit: boolean;
  pages: TranslationWorkspacePageDto[];
}

export interface UpsertTranslationElementRequest {
  elementType: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  zIndex: number;
  text?: string | null;
  style?: TextStyleDto | null;
  overflowAckReason?: string | null;
  expectedVersion?: number | null;
  acceptanceToken?: string;
  disposition?: TranslationDisposition;
  dispositionReason?: string;
  /** null/bỏ trống = giữ chú thích cũ, '' = xoá. */
  gloss?: string | null;
  glossX?: number | null;
  glossY?: number | null;
}

export interface TranslationSuggestionDto {
  elementId: string;
  text: string;
  sourceText: string;
  acceptanceToken: string;
}

/** Plan 14 §3.5 (TASK-14.9): gợi ý AI cho SFX gốc. Không ghi gì cho tới khi Letterer bấm Dùng. */
export interface SfxSuggestionDto {
  provider: string;
  isFallbackUsed: boolean;
  sourceText: string;
  reading: string | null;
  meaning: string | null;
  options: { text: string; acceptanceToken: string }[];
  gloss: string | null;
}

export interface TranslationSuggestionBatchDto {
  provider: string;
  isFallbackUsed: boolean;
  elements: TranslationSuggestionDto[];
}

export interface EditionTaskDto {
  editionId: string;
  chapterId: string;
  chapterNumber: number;
  chapterTitle?: string | null;
  seriesId: string;
  seriesTitle: string;
  workspaceId: string;
  languageCode: string;
  originalLanguage: string;
  status: EditionStatus;
  openedAt?: string | null;
  isSourceOutdated: boolean;
  lastReviewComment?: string | null;
  pageCount: number;
  /** Người dùng là người phụ trách chính của ấn bản (nhận các trang chưa chia cho ai). */
  isLead: boolean;
  /** Số trang người dùng đang dịch (theo chia trang của Producer). */
  myPageNumbers: number[];
  dueDate?: string | null;
}

export interface ReopenEditionRequest {
  reason: string;
}

export type PageTranslationStatus =
  'NotStarted' | 'InProgress' | 'Submitted' | 'Approved' | 'ReworkRequired';

/** GET /api/chapters/{chapterId}/editions/{lang}/pages — trạng thái dịch từng trang. */
export interface PageTranslationStatusDto {
  pageId: string;
  pageNumber: number;
  status: PageTranslationStatus;
  submittedByUserId?: string | null;
  submittedByName?: string | null;
  submittedAt?: string | null;
  reviewedByUserId?: string | null;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
  reviewNote?: string | null;
  translatedBalloons: number;
  totalBalloons: number;
  isGate2Approved: boolean;
  hasStaleBalloons: boolean;
  hasHardOverflow: boolean;
  /** Người dịch của trang: người được chia trang, không thì người phụ trách chính. */
  assigneeUserId?: string | null;
  assigneeName?: string | null;
  /** true = trang chưa chia riêng, thuộc người phụ trách chính. */
  isLeadAssignee: boolean;
  hasMissingDialogueBalloons?: boolean;
}

/** Lý do trang chưa dịch được (BR-34); null = dịch được. */
/** aiSubmitted: series ảnh AI, chương đã nộp / bị trả — Editor bấm "Chỉnh sửa" để dịch tiếp (Plan 19 §6.7). */
export type EditionPageLockReason = 'waitingForPencil' | 'waitingForOriginalLetter' | 'aiSubmitted';

/** GET /api/chapters/{chapterId}/editions/readiness — dùng chung mọi ngôn ngữ, kể cả ấn bản chưa mở. */
export interface EditionReadinessDto {
  chapterId: string;
  pages: {
    pageId: string;
    pageNumber: number;
    lockReason?: EditionPageLockReason | null;
    /** Tên công đoạn Series mà trang đang chờ (Pencil hoặc Letter). */
    awaitingStageName?: string | null;
  }[];
}

/** Kết quả nộp / rút / duyệt một trang bản dịch. */
export interface PageTranslationReviewDto {
  id: string;
  editionId: string;
  chapterId: string;
  pageId: string;
  languageCode: string;
  status: PageTranslationStatus;
  submittedByUserId?: string | null;
  submittedByName?: string | null;
  submittedAt?: string | null;
  reviewedByUserId?: string | null;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
  reviewNote?: string | null;
}

/** Lỗi gọi API ấn bản kèm mã HTTP để màn hình phân biệt 404 (backend chưa có) / 409. */
export class EditionApiError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'EditionApiError';
    this.status = status;
  }
}

// Lỗi AI dùng mã chung: báo người dịch bằng i18n thay cho chuỗi BE
function extractError(err: any, defaultMsg: string): string {
  const code = err.response?.data?.code;
  const workConflict = workConflictText(err.response?.data);
  if (workConflict) return workConflict;
  if (code === 'AI_QUOTA_EXCEEDED')
    return getAiQuotaError(err.response?.data?.error || err.response?.data?.message).message;
  if (code === 'AI_TOKENS_EXHAUSTED') return translate('errors.AI_TOKENS_EXHAUSTED');
  if (code === 'AI_DISABLED') return translate('production.lettererTranslate.aiDisabled');
  if (code === 'AI_NOT_CONFIGURED') return translate('production.lettererTranslate.aiNotReady');
  if (code === 'AI_TIMEOUT') return translate('errors.services.aiAgents.timeout');
  if (code === 'AI_PROVIDERS_UNAVAILABLE' || code === 'AI_UNAVAILABLE')
    return translate('production.lettererTranslate.aiProvidersDown');
  const details = err.response?.data?.details;
  const msg = err.response?.data?.error || err.response?.data?.message || err.message || defaultMsg;
  if (Array.isArray(details) && details.length > 0) {
    return `${msg}: ${details.join(', ')}`;
  }
  return msg;
}

export const chapterEditionService = {
  getChapterEditions: async (chapterId: string): Promise<ChapterEditionDto[]> => {
    try {
      const res = await axiosClient.get(`/chapters/${chapterId}/editions`);
      return res.data;
    } catch (err: any) {
      throw new Error(
        extractError(err, translate('errors.services.chapterEdition.getEditionsFailed')),
      );
    }
  },

  approveEdition: async (chapterId: string, lang: string): Promise<ChapterEditionDto> => {
    try {
      const res = await axiosClient.post(`/chapters/${chapterId}/editions/${lang}/approve`);
      return res.data;
    } catch (err: any) {
      throw new Error(extractError(err, translate('errors.services.chapterEdition.approveFailed')));
    }
  },

  /** IMP-6.1: Producer bàn giao một ấn bản cho Publisher; gọi lại khi đã bàn giao trả cùng kết quả. */
  handOverEdition: async (chapterId: string, lang: string): Promise<ChapterEditionDto> => {
    try {
      const res = await axiosClient.post(`/chapters/${chapterId}/editions/${lang}/hand-over`);
      return res.data;
    } catch (err: any) {
      throw new Error(
        extractError(err, translate('errors.services.chapterEdition.handOverFailed')),
      );
    }
  },

  /** IMP-6.2: Publisher trả lại ấn bản đã bàn giao, lý do bắt buộc. */
  sendBackEdition: async (
    chapterId: string,
    lang: string,
    reason: string,
  ): Promise<ChapterEditionDto> => {
    try {
      const res = await axiosClient.post(`/chapters/${chapterId}/editions/${lang}/send-back`, {
        reason,
      });
      return res.data;
    } catch (err: any) {
      throw new Error(
        extractError(err, translate('errors.services.chapterEdition.sendBackFailed')),
      );
    }
  },

  /** BR-34: Producer mở ấn bản dịch (chương gốc đã duyệt khóa) và giao cho Letterer/Writer/Artist. */
  openEdition: async (
    chapterId: string,
    lang: string,
    assigneeUserId: string,
    dueDate: string | null = null,
  ): Promise<ChapterEditionDto> => {
    try {
      const res = await axiosClient.post(`/chapters/${chapterId}/editions/${lang}/open`, {
        assigneeUserId,
        dueDate,
      });
      return res.data;
    } catch (err: any) {
      throw new Error(extractError(err, translate('errors.services.chapterEdition.openFailed')));
    }
  },

  /**
   * TASK-56.2 (Q49b): mở nhiều ấn bản dịch trong một lần, mỗi ngôn ngữ có người dịch và hạn riêng.
   * Tất cả hoặc không; lỗi theo ngôn ngữ nằm ở `OpenEditionsError.errors`.
   */
  openEditions: async (
    chapterId: string,
    editions: OpenEditionItem[],
  ): Promise<ChapterEditionDto[]> => {
    try {
      const res = await axiosClient.post(`/chapters/${chapterId}/editions/open`, { editions });
      return res.data;
    } catch (err: any) {
      const errors = err?.response?.data?.errors;
      throw new OpenEditionsError(
        extractError(err, translate('errors.services.chapterEdition.openFailed')),
        Array.isArray(errors) ? errors : [],
      );
    }
  },

  assignEdition: async (
    chapterId: string,
    lang: string,
    assigneeUserId: string,
    /** null = giữ hạn cũ. */
    dueDate: string | null = null,
  ): Promise<ChapterEditionDto> => {
    try {
      const res = await axiosClient.put(`/chapters/${chapterId}/editions/${lang}/assignee`, {
        assigneeUserId,
        dueDate,
      });
      return res.data;
    } catch (err: any) {
      throw new Error(extractError(err, translate('errors.services.chapterEdition.assignFailed')));
    }
  },

  /** Producer chia trang cho một Letterer; `assigneeUserId` null = trả trang về người phụ trách chính. */
  assignEditionPages: async (
    chapterId: string,
    lang: string,
    pageIds: string[],
    assigneeUserId: string | null,
  ): Promise<void> => {
    try {
      await axiosClient.put(`/chapters/${chapterId}/editions/${lang}/pages/assignee`, {
        pageIds,
        assigneeUserId,
      });
    } catch (err: any) {
      throw new Error(
        extractError(err, translate('errors.services.chapterEdition.assignPagesFailed')),
      );
    }
  },

  getTranslationWorkspace: async (
    chapterId: string,
    lang: string,
  ): Promise<TranslationWorkspaceDto> => {
    try {
      const res = await axiosClient.get(`/chapters/${chapterId}/editions/${lang}/workspace`);
      return res.data;
    } catch (err: any) {
      throw new Error(
        extractError(err, translate('errors.services.chapterEdition.workspaceFailed')),
      );
    }
  },

  getMyEditionTasks: async (): Promise<EditionTaskDto[]> => {
    try {
      const res = await axiosClient.get('/me/edition-tasks');
      return res.data;
    } catch (err: any) {
      throw new Error(extractError(err, translate('errors.services.chapterEdition.tasksFailed')));
    }
  },

  /** Tranh đã duyệt của trang (không chữ) → object URL; người gọi tự revoke. */
  getPageArtUrl: async (chapterId: string, pageId: string): Promise<string | null> => {
    try {
      const res = await axiosClient.get(`/chapters/${chapterId}/pages/${pageId}/edition-art`, {
        responseType: 'blob',
      });
      return URL.createObjectURL(res.data as Blob);
    } catch {
      return null; // trang chưa có tranh: màn dịch vẽ nền trống
    }
  },

  /** Tải blob tranh đã duyệt của trang: 404 trả null, lỗi khác để đi ra ngoài. */
  fetchPageArtBlob: async (chapterId: string, pageId: string): Promise<Blob | null> => {
    try {
      const res = await axiosClient.get(`/chapters/${chapterId}/pages/${pageId}/edition-art`, {
        responseType: 'blob',
      });
      return res.data as Blob;
    } catch (err: any) {
      if (err?.response?.status === 404) {
        return null;
      }
      throw err;
    }
  },

  /** Thêm (elementId rỗng) hoặc sửa bóng trên lớp bản dịch. 409 = người khác vừa sửa (BR-11). */
  saveTranslationElement: async (
    pageId: string,
    lang: string,
    elementId: string | null,
    req: UpsertTranslationElementRequest,
  ): Promise<TranslationElementDto> => {
    const url = `/pages/${pageId}/translations/${lang}/elements`;
    const res = elementId
      ? await axiosClient.put(`${url}/${elementId}`, req)
      : await axiosClient.post(url, req);
    return res.data;
  },

  removeTranslationElement: async (
    pageId: string,
    lang: string,
    elementId: string,
    expectedVersion?: number,
  ): Promise<void> => {
    await axiosClient.delete(`/pages/${pageId}/translations/${lang}/elements/${elementId}`, {
      params: expectedVersion != null ? { expectedVersion } : undefined,
    });
  },

  getEditionReadiness: async (chapterId: string): Promise<EditionReadinessDto> => {
    try {
      const res = await axiosClient.get(`/chapters/${chapterId}/editions/readiness`);
      return res.data;
    } catch (err: any) {
      throw new EditionApiError(
        extractError(err, translate('errors.services.chapterEdition.pagesFailed')),
        err?.response?.status,
      );
    }
  },

  getEditionPages: async (chapterId: string, lang: string): Promise<PageTranslationStatusDto[]> => {
    try {
      const res = await axiosClient.get(`/chapters/${chapterId}/editions/${lang}/pages`);
      return res.data ?? [];
    } catch (err: any) {
      throw new EditionApiError(
        extractError(err, translate('errors.services.chapterEdition.pagesFailed')),
        err?.response?.status,
      );
    }
  },

  requestTranslationBatch: async (
    chapterId: string,
    lang: string,
    pageId: string,
    elementIds?: string[],
  ): Promise<TranslationSuggestionBatchDto> => {
    try {
      const res = await axiosClient.post<TranslationSuggestionBatchDto>(
        `/chapters/${chapterId}/editions/${lang}/auto-translate`,
        { pageId, requestId: crypto.randomUUID(), elementIds },
      );
      return res.data;
    } catch (err: any) {
      throw new EditionApiError(
        extractError(err, translate('production.lettererTranslate.mtUnavailable')),
        err?.response?.status,
      );
    }
  },

  suggestTranslation: async (
    chapterId: string,
    lang: string,
    pageId: string,
    sourceElementId: string,
  ): Promise<TranslationSuggestionDto & { provider: string }> => {
    const result = await chapterEditionService.requestTranslationBatch(chapterId, lang, pageId, [
      sourceElementId,
    ]);
    if (!result.elements || result.elements.length === 0) {
      throw new EditionApiError(translate('production.lettererTranslate.mtUnavailable'), 502);
    }
    return { ...result.elements[0], provider: result.provider };
  },

  suggestSfx: async (
    chapterId: string,
    lang: string,
    pageId: string,
    sourceElementId: string,
  ): Promise<SfxSuggestionDto> => {
    try {
      const res = await axiosClient.post<SfxSuggestionDto>(
        `/chapters/${chapterId}/editions/${lang}/pages/${pageId}/suggestions/${sourceElementId}/sfx`,
      );
      return res.data;
    } catch (err: any) {
      throw new EditionApiError(
        extractError(err, translate('production.lettererTranslate.sfxAi.unavailable')),
        err?.response?.status,
      );
    }
  },

  submitEditionPage: async (
    chapterId: string,
    lang: string,
    pageId: string,
  ): Promise<PageTranslationReviewDto> => {
    try {
      const res = await axiosClient.post(
        `/chapters/${chapterId}/editions/${lang}/pages/${pageId}/submit`,
      );
      return res.data;
    } catch (err: any) {
      throw new EditionApiError(
        extractError(err, translate('errors.services.chapterEdition.submitPageFailed')),
        err?.response?.status,
      );
    }
  },

  reviewEditionPage: async (
    chapterId: string,
    lang: string,
    pageId: string,
    request: {
      action: 'Approve' | 'ReworkRequired';
      note?: string;
      /** Bắt buộc khi ReworkRequired (IMP-8.5): bóng của chính trang này. */
      balloons?: EditionBalloonRequestItem[];
    },
  ): Promise<void> => {
    try {
      await axiosClient.post(
        `/chapters/${chapterId}/editions/${lang}/pages/${pageId}/review`,
        request,
      );
    } catch (err: any) {
      throw new EditionApiError(
        extractError(err, translate('production.translationsTab.decisionFailed')),
        err?.response?.status,
      );
    }
  },

  recallEditionPage: async (
    chapterId: string,
    lang: string,
    pageId: string,
  ): Promise<PageTranslationReviewDto> => {
    try {
      const res = await axiosClient.post(
        `/chapters/${chapterId}/editions/${lang}/pages/${pageId}/recall`,
      );
      return res.data;
    } catch (err: any) {
      throw new EditionApiError(
        extractError(err, translate('errors.services.chapterEdition.recallPageFailed')),
        err?.response?.status,
      );
    }
  },

  reopenEdition: async (
    chapterId: string,
    lang: string,
    reqOrReason: string | ReopenEditionRequest,
  ): Promise<ChapterEditionDto> => {
    try {
      const reason = typeof reqOrReason === 'string' ? reqOrReason : reqOrReason.reason;
      const res = await axiosClient.post(`/chapters/${chapterId}/editions/${lang}/reopen`, {
        reason,
      });
      return res.data;
    } catch (err: any) {
      throw new Error(extractError(err, translate('errors.services.chapterEdition.reopenFailed')));
    }
  },
};
