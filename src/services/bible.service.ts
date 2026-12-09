// src/services/bible.service.ts
import axiosClient from '../api/axiosClient';
import { translate } from '@/lib/i18n';
import type { BibleWorkCellDto } from '@/types/pipeline';

export type BibleCategory =
  'Character' | 'Location' | 'Prop' | 'Terminology' | 'StyleRule' | 'PlotFact' | number;

export type BiblePriority = 'Low' | 'Standard' | 'StrictCheck' | 'High' | 'CanonCritical' | number;

export type BibleRevisionEventType =
  | 'DesignStarted'
  | 'Created'
  | 'ConceptSubmitted'
  | 'ReworkRequested'
  | 'Endorsed'
  | 'Locked'
  | 'Superseded'
  /** BE 2026-11-17: Writer định nghĩa lại bản nháp v1 tạo từ stub (không phải bước duyệt). */
  | 'DraftOverwritten';

export interface BibleRevisionEventDto {
  id: string;
  type: BibleRevisionEventType;
  actorId: string | null;
  comment: string | null;
  imageUrl: string | null;
  eventHash: string;
  createdAt: string;
  conceptVersionNumber?: number | null;
  assetSha256?: string | null;
}

export type BibleReviewStatus = 'Draft' | 'ConceptSubmitted' | 'ReworkRequired' | 'CanonLocked';

export interface WriterEndorsementDto {
  endorsed: boolean;
  endorsedByName?: string | null;
  endorsedAt?: string | null;
  conceptVersion?: number | null;
}

export interface BibleEntryRevisionDto {
  id: string;
  bibleEntryId: string;
  versionNumber: number;
  summary: string;
  snapshotJson: string;
  contentHash: string;
  authorId?: string | null;
  artistUserId?: string | null;
  reviewStatus?: BibleReviewStatus;
  reworkFeedback?: string | null;
  associatedChapterId?: string | null;
  isInitialVersion: boolean;
  createdAt: string;
  isLocked?: boolean;
  lockedAt?: string | null;
  lockedById?: string | null;
  stageName?: string | null;
  age?: string | null;
  artistNotes?: string | null;
  referenceImageUrl?: string | null;
  conceptImageUrl?: string | null;
  events?: BibleRevisionEventDto[] | null;
  supersedesRevisionId?: string | null;
  currentConceptEventId?: string | null;
  currentConceptVersionNumber?: number | null;
  reworkRound?: number;
  writerEndorsement?: WriterEndorsementDto | null;
  /** TASK-44.6: người vẽ Editor giao riêng cho thời kỳ này, và hạn (yyyy-MM-dd). */
  assignedArtistUserId?: string | null;
  assignmentDueDate?: string | null;
}

export interface BibleEntryDto {
  id: string;
  seriesBibleId: string;
  category: BibleCategory;
  code: string;
  name: string;
  subtitle?: string | null;
  description: string;
  detailsJson: string;
  age?: string | null;
  artistNotes?: string | null;
  referenceImageUrl?: string | null;
  priority?: BiblePriority;
  strictCheck?: boolean;
  isActive?: boolean;
  effectiveRevision?: BibleEntryRevisionDto | null;
  pendingReviewRevision?: BibleEntryRevisionDto | null;
  isPanelStage?: boolean;
  createdAt: string;
  updatedAt?: string | null;
  isStub?: boolean;
  isCrowd?: boolean;
  aliases?: string[];
  latestDraftVersionNumber?: number | null;
  /** TASK-44.6: người vẽ Editor giao cho cả mục, và hạn (yyyy-MM-dd). */
  assignedArtistUserId?: string | null;
  assignmentDueDate?: string | null;
}

/** TASK-44.6: kết quả giao người vẽ thiết kế (cả mục khi `revisionId` null). */
export interface BibleDesignAssignmentDto {
  entryId: string;
  revisionId?: string | null;
  assignedArtistUserId?: string | null;
  assignedArtistName?: string | null;
  assignmentDueDate?: string | null;
  assignedById?: string | null;
  assignedAt?: string | null;
}

export interface BibleDesignAssignmentInput {
  entryId: string;
  /** Bỏ trống = giao cho cả mục. */
  revisionId?: string | null;
  /** null = bỏ giao. */
  artistUserId: string | null;
  dueDate?: string | null;
}

export interface SeriesBibleDto {
  id: string;
  seriesId: string;
  workspaceId: string;
  name: string;
  description?: string | null;
  version: number;
  entries: BibleEntryDto[];
}

export interface CreateBibleEntryRequest {
  category: BibleCategory;
  name: string;
  description: string;
  code?: string;
  subtitle?: string;
  detailsJson?: string;
  referenceImageUrl?: string;
  priority?: BiblePriority;
  strictCheck?: boolean;
  variantLabel?: string;
  stageName?: string;
  isCrowd?: boolean;
  age?: string;
  artistNotes?: string;
}

export interface DefineBibleEntryRequest {
  name: string;
  description: string;
  subtitle?: string;
  detailsJson?: string;
  referenceImageUrl?: string;
  priority?: BiblePriority;
  strictCheck?: boolean;
  code?: string;
  age?: string;
  artistNotes?: string;
  stageName?: string;
  variantLabel?: string;
}

export interface ConfirmBibleRevisionRequest {
  conceptEventId?: string;
}

export interface BibleConceptCommentDto {
  id: string;
  revisionId: string;
  conceptEventId: string;
  parentCommentId?: string | null;
  authorId: string;
  authorName?: string | null;
  authorDisplayName?: string | null;
  authorRole?: string | null;
  body: string;
  region?: string | null;
  resolvedAt?: string | null;
  resolvedBy?: string | null;
  createdAt: string;
  updatedAt?: string | null;
  replies: BibleConceptCommentDto[];
}

export interface CreateConceptCommentRequest {
  body: string;
  conceptEventId?: string;
  region?: string;
}

export interface ReplyConceptCommentRequest {
  body: string;
}

export interface BibleReferenceImageDto {
  url: string;
  sha256: string;
  contentType: string;
  sizeBytes: number;
}

export interface AddBibleEntryRevisionRequest {
  expectedVersionNumber?: number;
  summary: string;
  name: string;
  description: string;
  subtitle?: string;
  detailsJson?: string;
  referenceImageUrl?: string;
  priority?: BiblePriority;
  strictCheck?: boolean;
  variantLabel?: string;
  stageName?: string;
  age?: string;
  artistNotes?: string;
  /** Phiên bản gốc đang sửa (BE dùng để giữ đúng biến thể khi mục có nhiều biến thể). */
  targetRevisionId?: string;
}

export interface CreateBibleVariantRequest extends Omit<
  AddBibleEntryRevisionRequest,
  'summary' | 'name' | 'description'
> {
  summary?: string;
  name?: string;
  description?: string;
  chapterId?: string;
  bindTo?: 'chapter' | 'panel';
}

/** Producer thay thế bản đã khoá: nội dung mới + lý do; chương hiệu lực lấy theo bản bị thay. */
export type SupersedeBibleEntryRevisionRequest = Omit<
  AddBibleEntryRevisionRequest,
  'summary' | 'variantLabel' | 'stageName'
> & { reason: string };

function extractError(error: any, defaultMsg: string): any {
  const message = error.response?.data?.error || error.response?.data?.message || defaultMsg;
  const err: any = new Error(message);
  err.code =
    error.response?.data?.code || (error.response?.status === 409 ? 'CONFLICT' : undefined);
  err.status = error.response?.status;
  return err;
}

export const bibleService = {
  async getSeriesBible(seriesId: string): Promise<SeriesBibleDto> {
    try {
      const response = await axiosClient.get(`/series/${seriesId}/bible`);
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.getFailed'));
    }
  },

  /**
   * GET /api/series/{seriesId}/bible/at-chapter/{chapterNumber}
   * Lấy snapshot Series Bible có hiệu lực tại một chương cụ thể (BR-15).
   */
  async getBibleAtChapter(
    seriesId: string,
    chapterNumber: number,
    canonOnly = false,
  ): Promise<BibleEntryDto[]> {
    try {
      const response = await axiosClient.get<BibleEntryDto[]>(
        `/series/${seriesId}/bible/at-chapter/${chapterNumber}`,
        { params: canonOnly ? { canonOnly: true } : undefined },
      );
      return response.data ?? [];
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.getFailed'));
    }
  },

  async deleteRevision(seriesId: string, entryId: string, revisionId: string): Promise<void> {
    try {
      await axiosClient.delete(
        `/series/${seriesId}/bible/entries/${entryId}/revisions/${revisionId}`,
      );
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.deleteRevisionFailed'));
    }
  },

  /**
   * Producer tải ảnh reference sheet lên kho (POST /api/series/{seriesId}/bible/assets).
   * Trả về URL để gán vào referenceImageUrl của entry/revision.
   */
  async uploadReferenceImage(seriesId: string, file: File): Promise<BibleReferenceImageDto> {
    try {
      const formData = new FormData();
      formData.append('file', file);
      const response = await axiosClient.post(`/series/${seriesId}/bible/assets`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.uploadReferenceImageFailed'));
    }
  },

  /**
   * GET /api/panels/{panelId}/bible — mục Bible của các nhân vật nói trong Panel, bản canon đã khoá.
   * Dùng cho drawer tham chiếu trong task của Artist (UC-07 bước 1, BR-15).
   */
  async getPanelBible(panelId: string): Promise<BibleEntryDto[]> {
    try {
      const response = await axiosClient.get(`/panels/${panelId}/bible`);
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.getPanelBibleFailed'));
    }
  },

  async createBibleEntry(seriesId: string, data: CreateBibleEntryRequest): Promise<BibleEntryDto> {
    try {
      const response = await axiosClient.post(`/series/${seriesId}/bible/entries`, data);
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.createEntryFailed'));
    }
  },

  async addRevision(
    seriesId: string,
    entryId: string,
    data: AddBibleEntryRevisionRequest,
  ): Promise<BibleEntryRevisionDto> {
    try {
      const response = await axiosClient.post(
        `/series/${seriesId}/bible/entries/${entryId}/revisions`,
        data,
      );
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.addRevisionFailed'));
    }
  },

  /** Các chương có kịch bản dùng mục này (người nói hoặc @Tag) và đã đạt điều kiện Canon của Gate 1 chưa. */
  async getEntryUsages(seriesId: string, entryId: string): Promise<BibleEntryUsageDto[]> {
    try {
      const response = await axiosClient.get(`/series/${seriesId}/bible/entries/${entryId}/usages`);
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.getEntryUsagesFailed'));
    }
  },

  async getEntryHistory(seriesId: string, entryId: string): Promise<BibleEntryRevisionDto[]> {
    try {
      const response = await axiosClient.get(
        `/series/${seriesId}/bible/entries/${entryId}/history`,
      );
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.getEntryHistoryFailed'));
    }
  },

  /**
   * Producer thay thế một bản đã khoá (POST .../revisions/{revisionId}/supersede): tạo bản mới cùng chương, khoá luôn.
   * Bản cũ giữ nguyên trong lịch sử, không có thao tác mở khoá (V1.2).
   */
  async supersedeRevision(
    seriesId: string,
    entryId: string,
    revisionId: string,
    data: SupersedeBibleEntryRevisionRequest,
  ): Promise<BibleEntryRevisionDto> {
    try {
      const response = await axiosClient.post(
        `/series/${seriesId}/bible/entries/${entryId}/revisions/${revisionId}/supersede`,
        data,
      );
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.supersedeRevisionFailed'));
    }
  },

  /**
   * TASK-44.1: ô việc Bible của series (ArtistDesign, EditorLock, WriterComplete, GateBlock).
   * `mine=true` chỉ trả ô vai Series của người gọi làm được, không có GateBlock.
   */
  async getBibleWorkCells(seriesId: string, mine = false): Promise<BibleWorkCellDto[]> {
    try {
      const response = await axiosClient.get(`/series/${seriesId}/bible/work-cells`, {
        params: { mine },
      });
      return response.data ?? [];
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.getWorkCellsFailed'));
    }
  },

  /**
   * TASK-44.6: Editor giao (artistUserId null = bỏ giao) người vẽ cho cả mục hoặc một thời kỳ.
   * Một dòng thì gọi PUT riêng; nhiều dòng gọi POST /bible/assignments (lỗi một dòng thì không lưu dòng nào).
   */
  async assignDesign(
    seriesId: string,
    items: BibleDesignAssignmentInput[],
  ): Promise<BibleDesignAssignmentDto[]> {
    try {
      if (items.length === 1) {
        const [item] = items;
        const url = item.revisionId
          ? `/series/${seriesId}/bible/entries/${item.entryId}/revisions/${item.revisionId}/assignee`
          : `/series/${seriesId}/bible/entries/${item.entryId}/assignee`;
        const response = await axiosClient.put(url, {
          artistUserId: item.artistUserId,
          dueDate: item.dueDate || null,
        });
        return [response.data];
      }
      const response = await axiosClient.post(`/series/${seriesId}/bible/assignments`, {
        items: items.map((item) => ({
          entryId: item.entryId,
          revisionId: item.revisionId || null,
          artistUserId: item.artistUserId,
          dueDate: item.dueDate || null,
        })),
      });
      return response.data ?? [];
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.assignDesignFailed'));
    }
  },

  /**
   * Lấy hàng đợi thiết kế Series Bible cho Artist (các mục Draft hoặc ReworkRequired)
   */
  async getBibleDesignQueue(
    seriesId: string,
    options?: { includeCompleted?: boolean; assignedToMe?: boolean },
  ): Promise<BibleDesignQueueItemDto[]> {
    try {
      const url = `/series/${seriesId}/bible/design-queue`;
      const response = options
        ? await axiosClient.get(url, { params: options })
        : await axiosClient.get(url);
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.getDesignQueueFailed'));
    }
  },

  async startDesign(seriesId: string, entryId: string, revisionId: string): Promise<void> {
    try {
      await axiosClient.post(`/series/${seriesId}/bible/entries/${entryId}/revisions/${revisionId}/start-design`);
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.getDesignQueueFailed'));
    }
  },

  /**
   * Artist nộp bản vẽ Concept Art/Model Sheet
   */
  async submitConceptArt(
    seriesId: string,
    entryId: string,
    data: SubmitConceptArtRequest,
  ): Promise<BibleEntryRevisionDto> {
    try {
      const response = await axiosClient.post(
        `/series/${seriesId}/bible/entries/${entryId}/concept`,
        data,
      );
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.submitConceptArtFailed'));
    }
  },

  /**
   * V2.6 (Q20): Editor xác nhận bản vẽ Concept = khoá Canon (chỉ Editor; Editor khác Artist đã nộp).
   */
  async confirmRevision(
    seriesId: string,
    entryId: string,
    revisionId: string,
    data?: ConfirmBibleRevisionRequest,
  ): Promise<BibleEntryRevisionDto> {
    try {
      const response = await axiosClient.post(
        `/series/${seriesId}/bible/entries/${entryId}/revisions/${revisionId}/confirm`,
        data || {},
      );
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.confirmRevisionFailed'));
    }
  },

  /**
   * Writer xác nhận tạo hình (soft endorsement, non-blocking) trên bản ConceptSubmitted.
   */
  async endorseRevision(
    seriesId: string,
    revisionId: string,
    endorse = true,
  ): Promise<BibleEntryRevisionDto> {
    try {
      const response = await axiosClient.post(
        `/series/${seriesId}/bible/revisions/${revisionId}/endorse`,
        { endorse },
      );
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.endorseRevisionFailed'));
    }
  },

  /**
   * Tạo biến thể song song (New Variant) cho mục Bible mà không làm thay đổi bản CanonLocked hiện tại.
   */
  async createVariant(
    seriesId: string,
    entryId: string,
    data: CreateBibleVariantRequest,
  ): Promise<BibleEntryRevisionDto> {
    try {
      const response = await axiosClient.post(
        `/series/${seriesId}/bible/entries/${entryId}/variants`,
        data,
      );
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.createVariantFailed'));
    }
  },

  /**
   * Writer huỷ bản nháp thay thế (supersede) chưa khoá.
   */
  async cancelReplacement(seriesId: string, revisionId: string): Promise<void> {
    try {
      await axiosClient.delete(
        `/series/${seriesId}/bible/revisions/${revisionId}/cancel-replacement`,
      );
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.cancelReplacementFailed'));
    }
  },

  /**
   * Writer bật/tắt cờ Quần chúng cho mục Bible (BIB-13, 7A, Q19).
   */
  async setBibleEntryCrowd(
    seriesId: string,
    entryId: string,
    isCrowd: boolean,
  ): Promise<BibleEntryDto> {
    try {
      const response = await axiosClient.post(
        `/series/${seriesId}/bible/entries/${entryId}/crowd`,
        { isCrowd },
      );
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.setCrowdFailed'));
    }
  },

  /**
   * Writer viết định nghĩa cho mục nháp (IsStub) (BIB-13, 4A, Q19).
   */
  async defineBibleEntry(
    seriesId: string,
    entryId: string,
    data: DefineBibleEntryRequest,
  ): Promise<BibleEntryDto> {
    try {
      const response = await axiosClient.post(
        `/series/${seriesId}/bible/entries/${entryId}/define`,
        data,
      );
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.defineEntryFailed'));
    }
  },

  /**
   * Lấy danh sách góp ý và thảo luận của một revision (BIB-10).
   */
  async getConceptComments(
    seriesId: string,
    entryId: string,
    revisionId: string,
  ): Promise<BibleConceptCommentDto[]> {
    try {
      const response = await axiosClient.get(
        `/series/${seriesId}/bible/entries/${entryId}/revisions/${revisionId}/comments`,
      );
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.getConceptCommentsFailed'));
    }
  },

  /**
   * Thêm góp ý gốc cho một phiên bản ConceptArt (chỉ Writer và Editor).
   */
  async createConceptComment(
    seriesId: string,
    entryId: string,
    revisionId: string,
    data: CreateConceptCommentRequest,
  ): Promise<BibleConceptCommentDto> {
    try {
      const response = await axiosClient.post(
        `/series/${seriesId}/bible/entries/${entryId}/revisions/${revisionId}/comments`,
        data,
      );
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.createConceptCommentFailed'));
    }
  },

  /**
   * Trả lời góp ý (chỉ Writer, Editor, Artist).
   */
  async replyConceptComment(
    seriesId: string,
    entryId: string,
    revisionId: string,
    commentId: string,
    data: ReplyConceptCommentRequest,
  ): Promise<BibleConceptCommentDto> {
    try {
      const response = await axiosClient.post(
        `/series/${seriesId}/bible/entries/${entryId}/revisions/${revisionId}/comments/${commentId}/replies`,
        data,
      );
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.replyConceptCommentFailed'));
    }
  },

  /**
   * Đánh dấu góp ý đã được xử lý (chỉ Writer và Editor).
   */
  async resolveConceptComment(
    seriesId: string,
    entryId: string,
    revisionId: string,
    commentId: string,
    resolve: boolean = true,
  ): Promise<BibleConceptCommentDto> {
    try {
      const response = await axiosClient.post(
        `/series/${seriesId}/bible/entries/${entryId}/revisions/${revisionId}/comments/${commentId}/resolve?resolve=${resolve}`,
      );
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.resolveConceptCommentFailed'));
    }
  },

  /**
   * Writer/Editor yêu cầu sửa đổi thiết kế (Rework)
   */
  async requestReworkRevision(
    seriesId: string,
    entryId: string,
    revisionId: string,
    data: RequestReworkBibleRevisionRequest,
  ): Promise<BibleEntryRevisionDto> {
    try {
      const payload = {
        reason: data.reason || data.reworkReason || '',
        reworkReason: data.reworkReason || data.reason || '',
      };
      const response = await axiosClient.post(
        `/series/${seriesId}/bible/entries/${entryId}/revisions/${revisionId}/request-rework`,
        payload,
      );
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.requestReworkFailed'));
    }
  },

  /**
   * GET /api/series/{seriesId}/bible/glossary?lang={lang}
   * Bảng thuật ngữ dịch của Series cho một ngôn ngữ (BR-34, TASK-401). Mọi thành viên Series xem được.
   */
  async getGlossary(seriesId: string, lang: string): Promise<BibleGlossaryRowDto[]> {
    try {
      const response = await axiosClient.get<BibleGlossaryRowDto[]>(
        `/series/${seriesId}/bible/glossary`,
        { params: { lang } },
      );
      return response.data ?? [];
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.getGlossaryFailed'));
    }
  },

  /**
   * PUT /api/series/{seriesId}/bible/entries/{entryId}/glossary/{lang}
   * Producer, Writer, Editor chốt hoặc đổi thuật ngữ dịch. 409 khi hai người lưu cùng lúc.
   */
  async upsertGlossaryTerm(
    seriesId: string,
    entryId: string,
    lang: string,
    term: string,
  ): Promise<BibleGlossaryTermDto> {
    try {
      const response = await axiosClient.put<BibleGlossaryTermDto>(
        `/series/${seriesId}/bible/entries/${entryId}/glossary/${encodeURIComponent(lang)}`,
        { term },
      );
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.saveGlossaryTermFailed'));
    }
  },

  /**
   * DELETE /api/series/{seriesId}/bible/entries/{entryId}/glossary/{lang}
   * Producer, Writer, Editor bỏ thuật ngữ đã chốt (trả 204).
   */
  async deleteGlossaryTerm(seriesId: string, entryId: string, lang: string): Promise<void> {
    try {
      await axiosClient.delete(
        `/series/${seriesId}/bible/entries/${entryId}/glossary/${encodeURIComponent(lang)}`,
      );
    } catch (error) {
      throw extractError(error, translate('errors.services.bible.deleteGlossaryTermFailed'));
    }
  },
};

export const GLOSSARY_TERM_MAX_LENGTH = 200;

/** BE: BibleGlossaryRowDto (GetBibleGlossaryQuery). term === null nghĩa là mục chưa chốt. */
export interface BibleGlossaryRowDto {
  entryId: string;
  entryName: string;
  category: BibleCategory;
  languageCode: string;
  term: string | null;
  updatedAt: string | null;
}

/** BE: BibleGlossaryTermDto (UpsertBibleGlossaryTermCommand). */
export interface BibleGlossaryTermDto {
  entryId: string;
  entryName: string;
  category: BibleCategory;
  languageCode: string;
  term: string;
  updatedAt: string | null;
}

/** BE: BibleEntryUsageDto (GetBibleEntryUsagesQuery). */
export interface BibleEntryUsageDto {
  chapterId: string;
  chapterNumber: number;
  chapterTitle?: string | null;
  lineCount: number;
  isScriptFrozen: boolean;
  isCanonSatisfied: boolean;
}

export interface BibleDesignQueueItemDto {
  entryId: string;
  seriesId?: string;
  code: string;
  name: string;
  category: BibleCategory;
  revisionId: string;
  reviewStatus: BibleReviewStatus;
  reworkFeedback?: string | null;
  artistUserId?: string | null;
  referenceImageUrl?: string | null;
  variantLabel?: string | null;
  stageName?: string | null;
  versionNumber?: number;
  createdAt?: string;
  updatedAt: string;
  isStub?: boolean;
  isPriorityRework?: boolean;
  waitingChapterNumbers?: number[] | null;
  panelUsages?: { chapterNumber: number; pageNumber: number; panelNumber: number }[];
  assignedArtistUserId?: string | null;
  assignedArtistName?: string | null;
  assignmentDueDate?: string | null;
  assignedByName?: string | null;
  inheritsAssignment?: boolean;
  hasLockedCanon?: boolean;
  productionStarted?: boolean;
  /** TASK-44.8 (Q-c): hạn sớm nhất của các chương đang chờ mục/thời kỳ này (yyyy-MM-dd). */
  earliestWaitingDueDate?: string | null;
}

export interface SubmitConceptArtRequest {
  imageAssetUrl?: string;
  referenceImageUrl?: string;
  imageSha256?: string;
  assetSha256?: string;
  variantLabel?: string;
  note?: string;
  summary?: string;
  name?: string;
  description?: string;
  subtitle?: string;
  detailsJson?: string;
  expectedVersionNumber?: number;
  revisionId?: string;
}

export interface RequestReworkBibleRevisionRequest {
  reason?: string;
  reworkReason?: string;
}
