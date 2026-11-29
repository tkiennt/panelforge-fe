// src/services/chapter-edition.service.ts
import axiosClient from '../api/axiosClient';
import { translate } from '@/lib/i18n';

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
  /** BR-34: false = Producer chưa mở ấn bản dịch (rẽ nhánh từ bản gốc). */
  isOpened?: boolean;
  openedAt?: string | null;
  assigneeUserId?: string | null;
  assigneeName?: string | null;
  baseSnapshotId?: string | null;
  isSourceOutdated?: boolean;
  lastReviewComment?: string | null;
}

export interface TextStyleDto {
  [key: string]: unknown;
}

/** Bóng chữ trên lớp bản dịch. sourceElementId null = bóng thêm mới ở bản dịch. */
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
}

export interface ReviewEditionRequest {
  action: 'Approve' | 'RequestChange' | 1 | 2;
  comment?: string;
}

export interface ReopenEditionRequest {
  reason: string;
}

function extractError(err: any, defaultMsg: string): string {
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

  submitEditionTranslation: async (chapterId: string, lang: string): Promise<ChapterEditionDto> => {
    try {
      const res = await axiosClient.post(`/chapters/${chapterId}/editions/${lang}/submit`);
      return res.data;
    } catch (err: any) {
      throw new Error(extractError(err, translate('errors.services.chapterEdition.submitFailed')));
    }
  },

  reviewEdition: async (
    chapterId: string,
    lang: string,
    req: ReviewEditionRequest,
  ): Promise<ChapterEditionDto> => {
    try {
      const actionNumber = req.action === 'Approve' || req.action === 1 ? 1 : 2;
      const res = await axiosClient.post(`/chapters/${chapterId}/editions/${lang}/review`, {
        action: actionNumber,
        comment: req.comment,
      });
      return res.data;
    } catch (err: any) {
      throw new Error(extractError(err, translate('errors.services.chapterEdition.reviewFailed')));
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

  publishEdition: async (chapterId: string, lang: string): Promise<ChapterEditionDto> => {
    try {
      const res = await axiosClient.post(`/chapters/${chapterId}/editions/${lang}/publish`);
      return res.data;
    } catch (err: any) {
      throw new Error(extractError(err, translate('errors.services.chapterEdition.publishFailed')));
    }
  },

  /** BR-34: Producer mở ấn bản dịch (chương gốc đã duyệt khóa) và giao cho Letterer/Writer/Artist. */
  openEdition: async (
    chapterId: string,
    lang: string,
    assigneeUserId: string,
  ): Promise<ChapterEditionDto> => {
    try {
      const res = await axiosClient.post(`/chapters/${chapterId}/editions/${lang}/open`, {
        assigneeUserId,
      });
      return res.data;
    } catch (err: any) {
      throw new Error(extractError(err, translate('errors.services.chapterEdition.openFailed')));
    }
  },

  assignEdition: async (
    chapterId: string,
    lang: string,
    assigneeUserId: string,
  ): Promise<ChapterEditionDto> => {
    try {
      const res = await axiosClient.put(`/chapters/${chapterId}/editions/${lang}/assignee`, {
        assigneeUserId,
      });
      return res.data;
    } catch (err: any) {
      throw new Error(extractError(err, translate('errors.services.chapterEdition.assignFailed')));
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

  /**
   * Tải blob ảnh trang mà không nuốt lỗi server (404 trả về null = chưa có ảnh vẽ; lỗi khác ném ra ngoài).
   */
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

  /**
   * Tải URL blob ảnh trang mà không nuốt lỗi server (404 trả về null = chưa có ảnh vẽ; lỗi khác ném ra ngoài).
   */
  fetchPageArtUrl: async (chapterId: string, pageId: string): Promise<string | null> => {
    const blob = await chapterEditionService.fetchPageArtBlob(chapterId, pageId);
    return blob ? URL.createObjectURL(blob) : null;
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
