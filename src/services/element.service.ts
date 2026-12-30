// src/services/element.service.ts
import axiosClient from '../api/axiosClient';
import { translate } from '@/lib/i18n';
import { getServiceErrorMessage } from '@/lib/api-error';

export const IMAGE_LAYER_TYPES = [
  'BACKGROUND',
  'CHARACTER_INSTANCE',
  'PROP',
  'EFFECT',
  'ARTWORK_LAYER',
] as const;

export type ImageLayerType = (typeof IMAGE_LAYER_TYPES)[number];

export const LAYER_LABELS: Record<string, string> = {
  get BACKGROUND() {
    return translate('errors.services.element.layerBackground');
  },
  get CHARACTER_INSTANCE() {
    return translate('errors.services.element.layerCharacter');
  },
  get PROP() {
    return translate('errors.services.element.layerProp');
  },
  get EFFECT() {
    return translate('errors.services.element.layerEffect');
  },
  get ARTWORK_LAYER() {
    return translate('errors.services.element.layerArtwork');
  },
  get SPEECH_BALLOON() {
    return translate('errors.services.element.layerSpeech');
  },
  get THOUGHT_BALLOON() {
    return translate('errors.services.element.layerThought');
  },
  get NARRATION_BOX() {
    return translate('errors.services.element.layerNarration');
  },
  get SOUND_EFFECT() {
    return translate('errors.services.element.layerSfx');
  },
  get KEY_ARTWORK_REGION() {
    return translate('errors.services.element.layerKeyArt');
  },
};

export interface ElementWarningDto {
  elementId: string;
  code: string; // TEXT_OVERFLOW | READING_ORDER_MISMATCH | OVERLAPS_KEY_ARTWORK_REGION
  message: string;
  relatedElementId?: string | null;
  acknowledged?: boolean;
  acknowledgedReason?: string | null;
}

export interface ElementSnapshotDto {
  elementId: string;
  elementType: string; // 'SPEECH_BALLOON' | 'THOUGHT_BALLOON' | 'NARRATION_BOX' | 'SOUND_EFFECT' | 'KEY_ARTWORK_REGION' | 'CHARACTER_INSTANCE' | 'BACKGROUND' | 'PROP' | 'EFFECT' | 'ARTWORK_LAYER'
  zIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  content?: string | null;
  assetId?: string | null;
  isRemoved: boolean;
  version?: number; // BR-11: version từng element (bắt đầu 1, tăng 1 mỗi thay đổi)
  scriptLineId?: string | null;
  speakerId?: string | null;
  renderedText?: string | null;
  currentLineText?: string | null;
  isStale?: boolean;
  readingOrder?: number | null;
  overflowAcknowledgedReason?: string | null;
  panelId?: string | null;
  rotation?: number;
  bibleEntryId?: string | null;
  /** Kiểu chữ Letterer chọn; null = mặc định theo loại element. */
  style?: TextStyleDto | null;
  /** Bản dịch theo từng ngôn ngữ (BR-34): { vi: '...', en: '...' } */
  texts?: Record<string, string> | null;
}

/** Khớp TextStyle.cs (Backend): font trong danh sách cho phép, cỡ 14–160px, màu #RRGGBB. */
export interface TextStyleDto {
  fontFamily: string;
  fontSize: number;
  bold?: boolean;
  italic?: boolean;
  align?: 'center' | 'left' | 'right';
  color?: string;
  strokeColor?: string | null;
  strokeWidth?: number;
  lineHeight?: number;
  preset?: string | null;
  // Hình bóng chứa chữ (BE TextStyle). null/thiếu = mặc định theo loại element (balloonRender.defaultAppearance)
  balloonShape?: 'none' | 'oval' | 'cloud' | 'spiky' | 'box' | null;
  fillColor?: string | null; // #RRGGBB
  fillOpacity?: number | null; // 0..1
  borderColor?: string | null; // #RRGGBB
  borderWidth?: number | null; // px trang, 0 = không viền
  /** Chóp đuôi bóng: px trang tính từ góc trên-trái của bóng (có thể âm). null = đuôi mặc định. */
  tailX?: number | null;
  tailY?: number | null;
  /** Plan 14 §3.1: dáng chữ SFX (BE TextStyle). null = chữ thẳng; công thức ở lib/lettering/sfxWarp. */
  warp?: 'none' | 'arc' | 'arch' | 'wave' | 'bulge' | 'flag' | 'rise' | null;
  warpAmount?: number | null; // -1..1
  skew?: number | null; // -30..30 độ
  outerStrokeColor?: string | null; // viền ngoài thứ hai
  outerStrokeWidth?: number | null; // 0..16px
  textOpacity?: number | null; // 0..1, 0 + viền = chữ rỗng ruột
  letterSpacing?: number | null; // -0.1..0.5 em
  taper?: number | null; // -1..1
}

export interface PageSnapshotDto {
  pageId: string;
  version: number;
  pageNumber: number;
  elements: ElementSnapshotDto[];
  warnings?: ElementWarningDto[];
}

export interface AddElementRequest {
  elementType: string;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  content?: string;
  assetId?: string;
  scriptLineId?: string;
  clientElementId?: string | null;
  panelId?: string | null;
  rotation?: number;
  bibleEntryId?: string | null;
}

export interface AddElementResponse {
  elementId: string;
  pageId: string;
  elementType: string;
  scriptLineId?: string | null;
  speakerId?: string | null;
  panelId?: string | null;
  rotation?: number;
  bibleEntryId?: string | null;
  assetId?: string | null;
  replayed?: boolean;
}

export interface MoveElementRequest {
  newX: number;
  newY: number;
  newWidth: number;
  newHeight: number;
  expectedPageVersion?: number | null;
  expectedElementVersion?: number | null; // BR-11: khuyến nghị gửi version của element
  newRotation?: number | null;
  newZIndex?: number | null;
}

export interface UpdateElementTextRequest {
  content?: string;
  scriptLineId?: string;
  expectedElementVersion?: number | null;
  languageCode?: string;
}

export interface SetReadingOrderRequest {
  readingOrder?: number | null;
  expectedElementVersion?: number | null;
}

export interface AcknowledgeOverflowRequest {
  reason: string;
}

export interface ElementConflictErrorData {
  message: string;
  code?: string;
  conflict?: string; // 'ELEMENT_VERSION_CONFLICT'
}

function extractError(error: any, defaultMsg: string): any {
  const data = error.response?.data;
  let msg = defaultMsg;
  if (data?.conflict === 'ELEMENT_VERSION_CONFLICT') {
    msg = translate('errors.services.element.versionConflict');
  } else if (!error.response || data?.code || data?.error || data?.message) {
    msg = getServiceErrorMessage(error, defaultMsg);
  } else if (error.response?.status === 403 || data?.code === 'FORBIDDEN') {
    msg = translate('errors.services.element.forbidden');
  } else if (error.response?.status === 409) {
    msg = translate('errors.services.element.conflict');
  } else if (error.response?.status === 404) {
    msg = translate('errors.services.element.notFound');
  } else {
    msg = getServiceErrorMessage(error, defaultMsg);
  }
  const err: any = new Error(msg);
  // BR-12: chương đã duyệt/phát hành chỉ đọc cũng là 409 nhưng không phải xung đột phiên bản
  // BC-03: trang đã duyệt (PAGE_APPROVED) cũng là 409 nhưng phải mở lại trang, tải lại không giải quyết được
  // UHC-C1: trang đang chờ duyệt (PAGE_AWAITING_REVIEW) cũng vậy, phải trả trang về trước
  // Mã khác STALE_DATA là lý do cụ thể, tải lại không giải quyết được
  const stale = error.response?.status === 409 && (!data?.code || data.code === 'STALE_DATA');
  err.conflict = data?.conflict || (stale ? 'ELEMENT_VERSION_CONFLICT' : undefined);
  err.code =
    data?.code ||
    (error.response?.status === 403
      ? 'FORBIDDEN'
      : error.response?.status === 409
        ? 'CONFLICT'
        : undefined);
  err.status = error.response?.status;
  return err;
}

export const DEFAULT_ELEMENT_ID = '99999999-9999-9999-9999-999999999901';

export const isGuid = (val?: string): boolean => {
  if (!val) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
};

export const toValidPageGuid = (id?: string): string => {
  if (id && isGuid(id)) return id;
  return id || '';
};

export const toValidElementGuid = (id?: string): string => {
  if (id && isGuid(id)) return id;
  return '99999999-9999-9999-9999-' + Math.floor(Math.random() * 899999999999 + 100000000000);
};

export const elementService = {
  /** `version`: dựng lại canvas tại version stream đó (bản Letter đã nộp); bỏ trống = hiện tại. */
  getPageSnapshot: async (
    pageId: string,
    includeRemoved = false,
    version?: number,
    lang?: string,
  ): Promise<PageSnapshotDto> => {
    const validPageId = toValidPageGuid(pageId);
    try {
      const params: Record<string, any> = { includeRemoved };
      if (version !== undefined) params.version = version;
      if (lang) params.lang = lang;
      const response = await axiosClient.get(`/pages/${validPageId}/elements`, {
        params,
      });
      return response.data;
    } catch (error: any) {
      console.warn('elementService.getPageSnapshot fallback:', error.message);
      return {
        pageId: validPageId,
        version: 1,
        pageNumber: 1,
        elements: [],
      };
    }
  },

  /** Như getPageSnapshot nhưng để lỗi đi ra ngoài (không trả snapshot rỗng giả). */
  fetchPageSnapshot: async (pageId: string): Promise<PageSnapshotDto> => {
    const response = await axiosClient.get(`/pages/${toValidPageGuid(pageId)}/elements`, {
      params: { includeRemoved: false },
    });
    return response.data;
  },

  addElement: async (pageId: string, request: AddElementRequest): Promise<AddElementResponse> => {
    const validPageId = toValidPageGuid(pageId);
    try {
      const response = await axiosClient.post(`/pages/${validPageId}/elements`, request);
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.element.addFailed'));
    }
  },

  moveElement: async (
    pageId: string,
    elementId: string,
    request: MoveElementRequest,
  ): Promise<{ message: string; elementVersion?: number }> => {
    const validPageId = toValidPageGuid(pageId);
    const validElemId = toValidElementGuid(elementId);
    try {
      const response = await axiosClient.put(
        `/pages/${validPageId}/elements/${validElemId}/position`,
        request,
      );
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.element.moveFailed'));
    }
  },

  updateElementText: async (
    pageId: string,
    elementId: string,
    request: UpdateElementTextRequest,
  ): Promise<{
    elementId: string;
    content?: string;
    scriptLineId?: string;
    speakerId?: string;
    /** Phiên bản thật sau khi lưu (BE mới); dùng cho lệnh kế tiếp thay vì tự +1. */
    elementVersion?: number;
  }> => {
    const validPageId = toValidPageGuid(pageId);
    const validElemId = toValidElementGuid(elementId);
    try {
      const response = await axiosClient.put(
        `/pages/${validPageId}/elements/${validElemId}/text`,
        request,
      );
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.element.updateTextFailed'));
    }
  },

  /** PUT /pages/{pageId}/elements/{elementId}/translations/{lang} — BR-34: cập nhật bản dịch */
  updateElementTranslation: async (
    pageId: string,
    elementId: string,
    lang: string,
    text: string,
    expectedVersion?: number,
  ): Promise<{ message: string; elementVersion?: number }> => {
    const validPageId = toValidPageGuid(pageId);
    const validElemId = toValidElementGuid(elementId);
    try {
      const response = await axiosClient.put(
        `/pages/${validPageId}/elements/${validElemId}/translations/${lang}`,
        { text, expectedVersion },
      );
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.element.updateTranslationFailed'));
    }
  },

  setReadingOrder: async (
    pageId: string,
    elementId: string,
    request: SetReadingOrderRequest,
  ): Promise<{ message: string; elementVersion?: number }> => {
    const validPageId = toValidPageGuid(pageId);
    const validElemId = toValidElementGuid(elementId);
    try {
      const response = await axiosClient.put(
        `/pages/${validPageId}/elements/${validElemId}/reading-order`,
        request,
      );
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.element.setReadingOrderFailed'));
    }
  },

  /** PUT /pages/{pageId}/elements/{elementId}/style — style null = về kiểu mặc định. */
  updateElementStyle: async (
    pageId: string,
    elementId: string,
    request: { style: TextStyleDto | null; expectedElementVersion?: number },
  ): Promise<{ message: string; elementVersion?: number }> => {
    const validPageId = toValidPageGuid(pageId);
    const validElemId = toValidElementGuid(elementId);
    try {
      const response = await axiosClient.put(
        `/pages/${validPageId}/elements/${validElemId}/style`,
        request,
      );
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.element.updateStyleFailed'));
    }
  },

  acknowledgeOverflow: async (
    pageId: string,
    elementId: string,
    request: AcknowledgeOverflowRequest,
  ): Promise<{ message: string; elementVersion?: number }> => {
    const validPageId = toValidPageGuid(pageId);
    const validElemId = toValidElementGuid(elementId);
    try {
      const response = await axiosClient.post(
        `/pages/${validPageId}/elements/${validElemId}/overflow-ack`,
        request,
      );
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.element.acknowledgeOverflowFailed'));
    }
  },

  removeElement: async (
    pageId: string,
    elementId: string,
    expectedElementVersion?: number | null,
    reason = 'USER_DELETE',
  ): Promise<{ message: string; elementId: string; canRestore: boolean }> => {
    const validPageId = toValidPageGuid(pageId);
    const validElemId = toValidElementGuid(elementId);
    try {
      const params: Record<string, any> = { reason };
      if (expectedElementVersion != null) {
        params.expectedElementVersion = expectedElementVersion;
      }
      const response = await axiosClient.delete(`/pages/${validPageId}/elements/${validElemId}`, {
        params,
      });
      return response.data;
    } catch (error) {
      throw extractError(error, translate('errors.services.element.removeFailed'));
    }
  },
};

export const updateElementTranslation = elementService.updateElementTranslation;
