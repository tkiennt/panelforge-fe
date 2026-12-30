// src/services/chapter.service.ts
import axiosClient from '../api/axiosClient';
import { translate } from '@/lib/i18n';
import type { NarrationMode, ScriptLineKind, ScriptLineRefInput } from './scriptLine.service';
import type { ChapterCastBlockerDto } from './chapterCast.service';
import type { SfxSizeLevel } from './font.service';
import { getServiceErrorMessage } from '@/lib/api-error';

export interface ScriptTreeCast {
  entryId: string;
  revisionId: string;
}

export interface ScriptTreeLine {
  id?: string | null;
  kind: ScriptLineKind;
  speakerLabel?: string | null;
  text?: string | null;
  refs?: ScriptLineRefInput[] | null;
  /** Gợi ý SFX của Writer, chỉ dòng Sfx (TASK-14.11). */
  sfx?: ScriptLineSfxHint | null;
  /** Ngoại lệ trần thuật theo từng dòng (BR-15, TASK-436 / TASK-442). */
  narrationMode?: NarrationMode | null;
}

/** Font và bậc cỡ Writer chọn cho dòng SFX; Letterer dùng làm mặc định khi đặt chữ. */
export interface ScriptLineSfxHint {
  fontFamily?: string | null;
  sizeLevel?: SfxSizeLevel | null;
}

export interface ScriptTreePanel {
  id?: string | null;
  number: number;
  direction?: string | null;
  castRevisions?: ScriptTreeCast[] | null;
  lines?: ScriptTreeLine[] | null;
}

export interface ScriptTreePage {
  id?: string | null;
  number: number;
  panels?: ScriptTreePanel[] | null;
}

export interface ChapterScriptBody {
  expectedRevisionId?: string | null;
  pages?: ScriptTreePage[] | null;
}

/** D9c (SCR-42): payload tự động lưu bản nháp kịch bản (PUT /api/chapters/{chapterId}/script/working-copy). */
export interface ScriptWorkingCopyBody {
  baseVersionId?: string | null;
  pages?: ScriptTreePage[] | null;
}

/** D9c: kết quả tự động lưu bản nháp (không tạo ScriptVersion). */
export interface ScriptWorkingCopySummaryDto {
  baseVersionId: string | null;
  lineCount: number;
  contentHash: string;
  updatedAt: string;
}

/** D9c: bản nháp tự lưu của chương (GET /api/chapters/{chapterId}/script/working-copy, 204 = không có). */
export interface ScriptWorkingCopyDraftDto {
  baseVersionId: string | null;
  isBaseOutdated: boolean;
  writerUserId: string;
  lineCount: number;
  updatedAt: string;
  pages: ScriptTreePage[];
}

export interface SaveChapterScriptResult {
  revisionId: string;
  versionNumber: number;
  created: boolean;
  warnings: string[];
}

export interface SubmitChapterScriptResult {
  revisionId: string;
  versionNumber: number;
  created: boolean;
  warnings: string[];
  chapter: ChapterDto;
}

export type ChapterStatus =
  'PreProduction' | 'InProduction' | 'ChapterApproved' | 'HandedOffAndPublished' | 'Archived';

/** Gate 1 không giao việc (2026-12-09): Producer giao người và hạn trên lưới sau khi bắt đầu. */
export interface StartChapterProductionRequest {
  /** Q26: id bản kịch bản Producer đang xem. Backend trả 409 SCRIPT_VERSION_OUTDATED nếu Writer đã nộp bản mới. */
  expectedSubmittedVersionId?: string | null;
  /** WQ3/MK-8: bắt buộc khi còn chương số nhỏ hơn chưa khoá kịch bản, tối đa 500 ký tự. */
  reason?: string;
}

/** Chi tiết đi kèm 409 SCRIPT_VERSION_OUTDATED (Q26). */
export interface ScriptVersionOutdatedDetails {
  expectedSubmittedVersionId: string;
  currentSubmittedVersionId: string | null;
  currentVersionNumber: number | null;
}

/** Mục Series Bible đổi phiên bản giữa lúc Writer gửi duyệt và Gate 1 (D2). */
export interface ManifestBibleChangeDto {
  bibleEntryId: string;
  entryName: string;
  panelId: string | null;
  submittedRevisionId: string | null;
  currentRevisionId: string | null;
}

/** Chi tiết đi kèm 409 SCRIPT_MANIFEST_OUTDATED (D2). */
export interface ScriptManifestOutdatedDetails {
  scriptVersionId?: string | null;
  changes?: ManifestBibleChangeDto[] | null;
}

export interface StartChapterProductionResultDto {
  chapter: ChapterDto;
}

/** D12: vòng đời kịch bản Draft ↔ InReview → Frozen. */
export type ScriptStatus = 'Draft' | 'InReview' | 'Frozen';

export interface ChapterDto {
  id: string;
  seriesId: string;
  chapterNumber: number;
  title?: string | null;
  targetReleaseDate?: string | null; // ISO Date "YYYY-MM-DD"
  versionVector: number;
  createdAt: string;
  updatedAt?: string | null;
  createdBy?: string | null;
  pagesCount: number;
  status?: ChapterStatus;
  publishedAt?: string | null;
  outline?: string | null;
  coverUrl?: string | null;
  isScriptFrozen?: boolean;
  scriptFrozenAt?: string | null;
  scriptFrozenById?: string | null;
  scriptReopenStatus?: 'None' | 'Requested' | 'Approved' | 'Rejected';
  scriptReopenReason?: string | null;
  scriptReopenRequestedById?: string | null;
  scriptReopenRequestedAt?: string | null;
  scriptContentHash?: string | null;
  scriptStatus?: ScriptStatus;
  scriptSubmittedAt?: string | null;
  /** Phiên bản đã gửi duyệt (push) gần nhất và lần trước — để so sánh từng dòng. */
  lastSubmittedVersionId?: string | null;
  previousSubmittedVersionId?: string | null;
  /** D1: Producer đã bàn giao chương cho Publisher (ChapterHandedOff). */
  isHandedOff?: boolean;
  handedOffAt?: string | null;
  handedOffById?: string | null;
  frozenScriptVersionId?: string | null;
  previousFrozenScriptVersionId?: string | null;
  /** PG-3 (spec V3 §14): số trang mục tiêu, 1–100, mặc định 20. */
  targetPageCount?: number;
}

export interface ReadinessResolutionTargetDto {
  workspace: string;
  section?: string | null;
  resourceId?: string | null;
}

export interface ReadinessIssueDto {
  code: string;
  severity: 'BLOCKING' | 'WARNING' | 'INFO';
  message: string;
  resourceType?: string | null;
  resourceId?: string | null;
  versionId?: string | null;
  resolutionTarget?: ReadinessResolutionTargetDto | null;
}

export interface ReadinessCheckDto {
  code: string;
  group: 'SCRIPT' | 'BIBLE' | 'SETUP' | string;
  label: string;
  passed: boolean;
  mandatory: boolean;
  statusText: string;
  reason?: string | null;
  resourceType?: string | null;
  resourceId?: string | null;
  resolutionTarget?: ReadinessResolutionTargetDto | null;
}

export interface ChapterScriptSummaryDto {
  latestVersionId?: string | null;
  latestVersionNumber?: number | null;
  approvedVersionId?: string | null;
  approvedVersionNumber?: number | null;
  productionVersionId?: string | null;
  productionVersionNumber?: number | null;
  scriptStatus: ScriptStatus | string;
  isScriptFrozen: boolean;
  hasUnpushedDraftChanges: boolean;
  pageCount: number;
  panelCount: number;
  lineCount: number;
  unresolvedCommentsCount: number;
  openScriptCommentCount?: number;
  openFindingsCount: number;
  lastUpdatedAt?: string | null;
}

export interface BibleCategoryCountDto {
  category: string;
  required: number;
  ready: number;
  missing: number;
}

export interface ChapterBibleSummaryDto {
  requiredTotal: number;
  readyCount: number;
  missingDefinitionCount: number;
  missingArtCount: number;
  pendingApprovalCount: number;
  reworkCount: number;
  crowdOptionalCount: number;
  nonVisualReadyCount: number;
  /** BSC D2 (plan 42): dòng tóm tắt Gate 1. */
  entityCount?: number;
  inheritedCount?: number;
  blockingCount?: number;
  otherEntryCount?: number;
  byCategory: BibleCategoryCountDto[];
}

export interface StageProgressBreakdownDto {
  stageId: string;
  stageName: string;
  stageOrder: number;
  totalTasks: number;
  approvedTasks: number;
  submittedTasks: number;
  inProgressTasks: number;
  reworkTasks: number;
  unassignedTasks: number;
}

export interface ChapterProductionProgressDto {
  totalTasks: number;
  approvedTasks: number;
  submittedTasks: number;
  inProgressTasks: number;
  reworkTasks: number;
  unassignedTasks: number;
  overdueTasks: number;
  taskProgressPercent: number;
  totalPages: number;
  completedPages: number;
  pageProgressPercent: number;
  totalPanels: number;
  approvedPanels: number;
  panelProgressPercent: number;
  stages: StageProgressBreakdownDto[];
}

export interface ChapterReadinessDto {
  chapterId: string;
  seriesId: string;
  chapterNumber: number;
  chapterTitle: string;
  chapterStatus: ChapterStatus | string;
  targetReleaseDate?: string | null;
  isHandedOff: boolean;
  evaluatedScriptVersionId?: string | null;
  status: 'NOT_READY' | 'READY' | 'STARTED';
  canStartProduction: boolean;
  checks: ReadinessCheckDto[];
  blockers: ReadinessIssueDto[];
  warnings: ReadinessIssueDto[];
  summary: {
    required: number;
    passed: number;
    remaining: number;
  };
  script: ChapterScriptSummaryDto;
  bible: ChapterBibleSummaryDto;
  production: ChapterProductionProgressDto;
  evaluatedAt: string;
}

export interface ScriptVersionRowRef {
  entryId: string;
  surfaceText: string;
}

export interface ScriptVersionRowCast {
  entryId: string;
  revisionId: string;
}

/** Một hàng kịch bản theo thứ tự đọc; `key` ổn định giữa các phiên bản. */
export interface ScriptVersionRow {
  key: string;
  /** page · panel · Action · Dialogue · Thought · Narration · Sfx */
  type: string;
  page: number;
  panel: number;
  label?: string | null;
  text: string;
  refs?: ScriptVersionRowRef[] | null;
  castRevisions?: ScriptVersionRowCast[] | null;
  entityId?: string | null;
  boundingBox?: string | null;
  sfx?: ScriptLineSfxHint | null;
  narrationMode?: NarrationMode | null;
}

/** Lưu = commit, gửi duyệt = push (`submittedAt`). */
export interface ScriptVersionSummaryDto {
  id: string;
  versionNumber: number;
  message: string;
  authorUserId: string;
  authorName?: string | null;
  createdAt: string;
  lineCount: number;
  contentHash: string;
  submittedAt?: string | null;
  source?: 'Save' | 'Restore' | 'Import';
  restoredFromVersionNumber?: number | null;
  /** VER-2: góp ý còn chờ Writer gắn với bản này. */
  openCommentCount?: number;
  /** VER-2: góp ý đóng "Đã sửa" trong bản này. */
  resolvedCommentCount?: number;
}

export interface ScriptVersionDetailDto {
  version: ScriptVersionSummaryDto;
  rows: ScriptVersionRow[];
}

export interface ScriptWorkingCopyDto {
  contentHash: string;
  lineCount: number;
  rows: ScriptVersionRow[];
}

export type ScriptCommentResolution = 'Fixed' | 'Kept';

/** D12: góp ý theo dòng trên kịch bản (Editor / Producer), không đổi trạng thái kịch bản. */
export interface ScriptCommentDto {
  scriptVersionId: string;
  scriptVersionNumber: number;
  resolvedInVersionId?: string | null;
  resolvedInVersionNumber?: number | null;
  status: 'Open' | 'Reopened' | 'Resolved' | 'Withdrawn' | 'UnresolvedAtFreeze';
  reopenCount: number;
  reopenReason?: string | null;
  reopenedAt?: string | null;
  previousResolution?: ScriptCommentResolution | null;
  previousResolutionReply?: string | null;
  id: string;
  chapterId: string;
  scriptLineId?: string | null;
  quotedText?: string | null;
  body: string;
  authorUserId: string;
  authorName?: string | null;
  createdAt: string;
  updatedAt?: string | null;
  resolvedAt?: string | null;
  resolvedById?: string | null;
  isResolved?: boolean;
  resolution?: ScriptCommentResolution | null;
  resolutionReply?: string | null;
  withdrawnAt?: string | null;
  isLineDeleted?: boolean;
}

export interface CloseScriptCommentRequest {
  resolution: ScriptCommentResolution;
  reply?: string | null;
}

export interface AddScriptCommentRequest {
  scriptLineId?: string | null;
  quotedText?: string | null;
  body: string;
}

export interface PagedResult<T> {
  items: T[];
  totalCount: number;
  pageIndex: number;
  pageSize: number;
  totalPages: number;
}

export interface CreateChapterRequest {
  chapterNumber: number;
  title?: string | null;
  targetReleaseDate?: string | null; // YYYY-MM-DD
  outline?: string | null;
  /** PG-3: 1–100, bỏ trống thì BE lấy 20. */
  targetPageCount?: number | null;
}

export interface UpdateChapterRequest {
  /** Bắt buộc gửi giá trị hiện có: BE ghi đè tên và ngày phát hành, null là xoá. */
  title: string | null;
  targetReleaseDate: string | null; // YYYY-MM-DD
  incrementVersion?: boolean;
  outline?: string | null;
  /** `versionVector` của chương lúc mở form (BR-11): lệch thì BE trả 409 thay vì đè. */
  expectedChapterVersion?: number;
  /** SCR-43: số chương (tối đa 1 chữ số thập phân), chỉ đổi được khi PreProduction. */
  chapterNumber?: number;
  /** PG-3: chỉ đổi được trước Gate 1. */
  targetPageCount?: number;
}

/** N2 (spec V3 §5.1): PUT /chapters/{id} trả thêm các tuyến còn trỏ số chương cũ sau khi đổi số. */
export interface UpdateChapterResultDto extends ChapterDto {
  threadsPointingAtOldNumber?: { threadId: string; title: string }[];
}

export type ChapterReviewAction =
  'ProducerApproved' | 'ProducerReopened' | 'PublisherRejected' | 'PublisherPublished';

export interface ChapterReviewDto {
  id: string;
  chapterId: string;
  action: ChapterReviewAction;
  actorUserId: string;
  comment?: string | null;
  scheduledAt?: string | null;
  chapterVersion: number;
  createdAt: string;
}

/** Điều kiện cổng kiểm soát Producer trước khi duyệt chương (tất định, không LLM). */
export type ChapterLockGateCode =
  | 'NOT_IN_PRODUCTION'
  | 'NO_PAGES'
  | 'PAGE_COUNT_OFF_TARGET'
  | 'ASSIGNMENTS_NOT_APPROVED'
  | 'TASK_GRID_NOT_APPROVED'
  | 'OPEN_CHANGE_REQUESTS'
  | 'BLOCKING_FINDINGS'
  | 'IMPACT_FLAGS'
  | 'PAGES_WITHOUT_WORK'
  | 'SCRIPT_NOT_FROZEN'
  | 'PENDING_AI_SUGGESTIONS'
  | string;

export interface ChapterLockGateItem {
  code: ChapterLockGateCode;
  blocking: boolean;
  count: number;
  message: string;
}

export interface ChapterLockGateDto {
  chapterId: string;
  status: ChapterStatus;
  canApprove: boolean;
  items: ChapterLockGateItem[];
}

/** CF4 / 4.1: bản chụp bất biến của chương lúc Producer duyệt (append-only). */
export interface ChapterSnapshotDto {
  id: string;
  chapterId: string;
  snapshotNumber: number;
  chapterVersion: number;
  createdByUserId: string;
  createdByName?: string | null;
  manifestHash: string;
  /** Bản mới nhất = bản duyệt hiện hành (xem thử, xuất file, phát hành trỏ vào đây). */
  isLatest: boolean;
  createdAt: string;
}

export interface SnapshotPage {
  pageId: string;
  pageNumber: number;
  /** Version event stream canvas; -1 = trang chưa có event nào. */
  canvasStreamVersion: number;
  /** null = trang chưa có artwork cả trang lúc duyệt. */
  artworkReferenceId?: string | null;
  artworkSha256?: string | null;
}

export interface SnapshotManifest {
  chapterId: string;
  chapterVersion: number;
  pages: SnapshotPage[];
  scriptRevisionIds: string[];
  bibleRevisionIds: string[];
}

export interface ChapterSnapshotDetailDto {
  snapshot: ChapterSnapshotDto;
  manifest: SnapshotManifest;
  /** SHA-256 của manifest đang lưu vẫn khớp manifestHash (không bị sửa sau khi tạo). */
  hashVerified: boolean;
}

export interface ReopenChapterRequest {
  comment: string;
}

export interface PublishChapterRequest {
  publishAt?: string | null;
}

function extractError(error: any, defaultMsg: string): string {
  return getServiceErrorMessage(error, defaultMsg);
}

export const chapterService = {
  /**
   * Lấy danh sách chương của Series (Release Calendar) phân trang (GET /api/series/{seriesId}/chapters)
   */
  getChaptersBySeries: async (
    seriesId: string,
    pageIndex = 1,
    pageSize = 20,
    archived = false,
  ): Promise<PagedResult<ChapterDto>> => {
    try {
      const response = await axiosClient.get(`/series/${seriesId}/chapters`, {
        params: archived ? { pageIndex, pageSize, archived } : { pageIndex, pageSize },
      });
      return response.data;
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.chapter.getBySeriesFailed')));
    }
  },

  /**
   * Tạo chương mới kèm lịch phát hành mục tiêu (POST /api/series/{seriesId}/chapters) (UC-03)
   */
  createChapter: async (seriesId: string, data: CreateChapterRequest): Promise<ChapterDto> => {
    try {
      const response = await axiosClient.post(`/series/${seriesId}/chapters`, data);
      return response.data;
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.chapter.createFailed')));
    }
  },

  /**
   * Lấy chi tiết chương (GET /api/chapters/{chapterId})
   */
  getChapterById: async (chapterId: string): Promise<any> => {
    try {
      const response = await axiosClient.get(`/chapters/${chapterId}`);
      return response.data;
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.chapter.getByIdFailed')));
    }
  },

  /**
   * Cập nhật thông tin chương & lịch phát hành TargetReleaseDate (PUT /api/chapters/{chapterId})
   */
  updateChapter: async (
    chapterId: string,
    data: UpdateChapterRequest,
  ): Promise<UpdateChapterResultDto> => {
    try {
      const response = await axiosClient.put(`/chapters/${chapterId}`, data);
      return response.data;
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.chapter.updateFailed')),
      );
      err.status = error.response?.status;
      err.code =
        error.response?.data?.code || (error.response?.status === 409 ? 'CONFLICT' : undefined);
      throw err;
    }
  },

  /**
   * Xóa mềm chương (DELETE /api/chapters/{chapterId})
   */
  /** REL-11: lưu trữ chương đã có dữ liệu (POST /api/chapters/{id}/archive). */
  archiveChapter: async (chapterId: string): Promise<void> => {
    try {
      await axiosClient.post(`/chapters/${chapterId}/archive`);
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.chapter.archiveFailed')));
    }
  },

  /** REL-11: khôi phục chương đã lưu trữ (POST /api/chapters/{id}/restore). */
  restoreChapter: async (chapterId: string): Promise<void> => {
    try {
      await axiosClient.post(`/chapters/${chapterId}/restore`);
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.chapter.restoreFailed')));
    }
  },

  deleteChapter: async (chapterId: string): Promise<void> => {
    try {
      await axiosClient.delete(`/chapters/${chapterId}`);
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.chapter.deleteFailed')));
    }
  },

  /**
   * Producer kiểm tra checklist các điều kiện duyệt/khoá chương (GET /api/chapters/{chapterId}/lock-gate)
   */
  getChapterLockGate: async (chapterId: string): Promise<ChapterLockGateDto> => {
    try {
      const response = await axiosClient.get(`/chapters/${chapterId}/lock-gate`);
      return response.data;
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.chapter.getLockGateFailed')));
    }
  },

  /**
   * Producer duyệt chương hoàn tất sản xuất (POST /api/chapters/{chapterId}/approve)
   * Chuyển trạng thái từ InProduction -> Approved
   */
  approveChapter: async (chapterId: string): Promise<ChapterReviewDto> => {
    try {
      const response = await axiosClient.post(`/chapters/${chapterId}/approve`);
      return response.data;
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.chapter.approveFailed')));
    }
  },

  /**
   * Producer bàn giao chương đã duyệt cho Publisher phát hành (POST /api/chapters/{chapterId}/hand-off)
   * Chuyển trạng thái ChapterApproved -> HandedOff
   */
  handOffChapter: async (chapterId: string): Promise<ChapterReviewDto> => {
    try {
      const response = await axiosClient.post(`/chapters/${chapterId}/hand-off`);
      return response.data;
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.chapter.handOffFailed')));
    }
  },

  /**
   * Producer mở lại chương đã duyệt để sản xuất lại (POST /api/chapters/{chapterId}/reopen)
   * Chuyển trạng thái từ Approved -> InProduction
   */
  reopenChapter: async (chapterId: string, comment: string): Promise<ChapterReviewDto> => {
    try {
      const response = await axiosClient.post(`/chapters/${chapterId}/reopen`, { comment });
      return response.data;
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.chapter.reopenFailed')));
    }
  },

  /**
   * Publisher xuất bản / lên lịch ấn bản sau khi Producer bàn giao (POST /api/chapters/{chapterId}/publish)
   * Chuyển trạng thái từ Approved -> Published
   */
  publishChapter: async (
    chapterId: string,
    publishAt?: string | null,
  ): Promise<ChapterReviewDto> => {
    try {
      const payload: PublishChapterRequest = {};
      if (publishAt) {
        payload.publishAt = publishAt;
      }
      const response = await axiosClient.post(`/chapters/${chapterId}/publish`, payload);
      return response.data;
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.chapter.publishFailed')));
    }
  },

  /**
   * Lấy lịch sử các mốc phê duyệt/xuất bản của chương (GET /api/chapters/{chapterId}/reviews)
   */
  getChapterReviews: async (chapterId: string): Promise<ChapterReviewDto[]> => {
    try {
      const response = await axiosClient.get(`/chapters/${chapterId}/reviews`);
      return response.data;
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.chapter.getReviewsFailed')));
    }
  },

  /**
   * CF4 / 4.1: các bản chụp bất biến lúc Producer duyệt chương, mới nhất trước
   * (GET /api/chapters/{chapterId}/snapshots). Quyền: thành viên Workspace.
   */
  getSnapshots: async (chapterId: string): Promise<ChapterSnapshotDto[]> => {
    try {
      const response = await axiosClient.get(`/chapters/${chapterId}/snapshots`);
      return response.data ?? [];
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.chapter.getSnapshotsFailed')));
    }
  },

  /** Manifest của một snapshot kèm kết quả kiểm hash (GET /api/chapters/{chapterId}/snapshots/{snapshotId}). */
  getSnapshot: async (chapterId: string, snapshotId: string): Promise<ChapterSnapshotDetailDto> => {
    try {
      const response = await axiosClient.get(`/chapters/${chapterId}/snapshots/${snapshotId}`);
      return response.data;
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.chapter.getSnapshotFailed')));
    }
  },

  /**
   * Cập nhật đề cương chương (PUT /api/chapters/{chapterId}/outline)
   * Quyền: Producer hoặc Writer. Chương Approved/Published -> 409
   */
  updateOutline: async (
    chapterId: string,
    outline: string | null,
    expectedChapterVersion?: number,
  ): Promise<{ value: string | null }> => {
    try {
      const response = await axiosClient.put(`/chapters/${chapterId}/outline`, {
        outline,
        expectedChapterVersion: expectedChapterVersion ?? null,
      });
      return response.data;
    } catch (error) {
      throw new Error(
        extractError(error, translate('errors.services.chapter.updateOutlineFailed')),
      );
    }
  },

  /**
   * Kiểm tra rào chắn Series Bible theo Chương (Chapter-Scoped Bible Gate)
   */
  /**
   * Tải ảnh bìa riêng cho chương (PUT /api/chapters/{chapterId}/cover)
   * Multipart/form-data, field `file` (PNG/JPEG/WebP, <= 5 MB)
   * Trả về URL bìa mới: coverUrl
   */
  uploadChapterCover: async (chapterId: string, file: File): Promise<string | null> => {
    try {
      const form = new FormData();
      form.append('file', file);
      const response = await axiosClient.put(`/chapters/${chapterId}/cover`, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return response.data?.value ?? null;
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.chapter.uploadCoverFailed')));
    }
  },

  /** Alias setChapterCover tương tự seriesService.setCover */
  setChapterCover: async (chapterId: string, file: File): Promise<string | null> => {
    return chapterService.uploadChapterCover(chapterId, file);
  },

  /**
   * Xoá ảnh bìa riêng của chương (DELETE /api/chapters/{chapterId}/cover)
   */
  deleteChapterCover: async (chapterId: string): Promise<void> => {
    try {
      await axiosClient.delete(`/chapters/${chapterId}/cover`);
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.chapter.deleteCoverFailed')));
    }
  },

  /** D12: góp ý theo dòng của chương. */
  getScriptComments: async (chapterId: string): Promise<ScriptCommentDto[]> => {
    try {
      const response = await axiosClient.get(`/chapters/${chapterId}/script-comments`);
      return response.data ?? [];
    } catch (error) {
      throw new Error(
        extractError(error, translate('errors.services.chapter.getScriptCommentsFailed')),
      );
    }
  },

  addScriptComment: async (
    chapterId: string,
    data: AddScriptCommentRequest,
  ): Promise<ScriptCommentDto> => {
    try {
      const response = await axiosClient.post(`/chapters/${chapterId}/script-comments`, data);
      return response.data;
    } catch (error) {
      throw new Error(
        extractError(error, translate('errors.services.chapter.addScriptCommentFailed')),
      );
    }
  },

  /** B3 / BR-37: Writer đóng góp ý kịch bản (Fixed | Kept). */
  closeScriptComment: async (
    chapterId: string,
    commentId: string,
    data: CloseScriptCommentRequest,
  ): Promise<ScriptCommentDto> => {
    try {
      const response = await axiosClient.post<ScriptCommentDto>(
        `/chapters/${chapterId}/script-comments/${commentId}/close`,
        data,
      );
      return response.data;
    } catch (error) {
      throw new Error(
        extractError(
          error,
          translate(
            'errors.services.chapter.closeScriptCommentFailed',
            'Không thể đóng góp ý kịch bản.',
          ),
        ),
      );
    }
  },

  /** B3 / BR-38: Tác giả rút góp ý kịch bản. */
  reopenScriptComment: async (
    chapterId: string,
    commentId: string,
    reason: string,
  ): Promise<ScriptCommentDto> => {
    const response = await axiosClient.post<ScriptCommentDto>(
      `/chapters/${chapterId}/script-comments/${commentId}/reopen`,
      { reason },
    );
    return response.data;
  },

  withdrawScriptComment: async (
    chapterId: string,
    commentId: string,
  ): Promise<ScriptCommentDto> => {
    try {
      const response = await axiosClient.post<ScriptCommentDto>(
        `/chapters/${chapterId}/script-comments/${commentId}/withdraw`,
        {},
      );
      return response.data;
    } catch (error) {
      throw new Error(
        extractError(
          error,
          translate(
            'errors.services.chapter.withdrawScriptCommentFailed',
            'Không thể rút góp ý kịch bản.',
          ),
        ),
      );
    }
  },

  /** Tương thích ngược: resolve gọi close với resolution = 'Fixed' */
  resolveScriptComment: async (chapterId: string, commentId: string): Promise<ScriptCommentDto> => {
    return chapterService.closeScriptComment(chapterId, commentId, { resolution: 'Fixed' });
  },

  /** Phiên bản kịch bản, mới nhất trước. */
  getScriptVersions: async (chapterId: string): Promise<ScriptVersionSummaryDto[]> => {
    try {
      const response = await axiosClient.get(`/chapters/${chapterId}/script-versions`);
      return response.data ?? [];
    } catch (error) {
      throw Object.assign(
        new Error(
          extractError(error, translate('errors.services.chapter.getScriptVersionsFailed')),
        ),
        { status: (error as { response?: { status?: number } }).response?.status },
      );
    }
  },

  getScriptVersion: async (
    chapterId: string,
    versionId: string,
  ): Promise<ScriptVersionDetailDto> => {
    try {
      const response = await axiosClient.get(`/chapters/${chapterId}/script-versions/${versionId}`);
      return response.data;
    } catch (error) {
      throw new Error(
        extractError(error, translate('errors.services.chapter.getScriptVersionFailed')),
      );
    }
  },

  /** Kịch bản hiện tại (chưa commit). */
  getScriptWorkingCopy: async (chapterId: string): Promise<ScriptWorkingCopyDto> => {
    try {
      const response = await axiosClient.get(`/chapters/${chapterId}/script-versions/working-copy`);
      return response.data;
    } catch (error) {
      throw new Error(
        extractError(error, translate('errors.services.chapter.getScriptWorkingCopyFailed')),
      );
    }
  },

  /**
   * D9c (SCR-42): GET /api/chapters/{chapterId}/script/working-copy — lấy bản nháp tự lưu của chương (204 = null).
   */
  getScriptWorkingCopyDraft: async (
    chapterId: string,
  ): Promise<ScriptWorkingCopyDraftDto | null> => {
    try {
      const response = await axiosClient.get<ScriptWorkingCopyDraftDto>(
        `/chapters/${chapterId}/script/working-copy`,
      );
      if (response.status === 204 || !response.data) return null;
      return response.data;
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.chapter.getScriptWorkingCopyDraftFailed')),
      );
      err.status = error.response?.status;
      err.code = error.response?.data?.code;
      err.details = error.response?.data?.details;
      err.response = error.response;
      throw err;
    }
  },

  /**
   * D9c (SCR-42): PUT /api/chapters/{chapterId}/script/working-copy — tự động lưu nháp (không tạo ScriptVersion).
   * 409 = baseVersionId cũ hơn phiên bản mới nhất hoặc Writer khác đang giữ nháp còn hiệu lực.
   */
  saveScriptWorkingCopy: async (
    chapterId: string,
    body: ScriptWorkingCopyBody,
  ): Promise<ScriptWorkingCopySummaryDto> => {
    try {
      const response = await axiosClient.put<ScriptWorkingCopySummaryDto>(
        `/chapters/${chapterId}/script/working-copy`,
        body,
      );
      return response.data;
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.chapter.saveScriptWorkingCopyFailed')),
      );
      err.status = error.response?.status;
      err.code =
        error.response?.data?.code || (error.response?.status === 409 ? 'CONFLICT' : undefined);
      err.details = error.response?.data?.details;
      err.response = error.response;
      throw err;
    }
  },

  /**
   * D9c (SCR-42): DELETE /api/chapters/{chapterId}/script/working-copy — Writer bỏ bản nháp tự lưu.
   */
  discardScriptWorkingCopy: async (chapterId: string): Promise<boolean> => {
    try {
      const response = await axiosClient.delete<boolean>(
        `/chapters/${chapterId}/script/working-copy`,
      );
      return Boolean(response.data);
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.chapter.discardScriptWorkingCopyFailed')),
      );
      err.status = error.response?.status;
      err.code = error.response?.data?.code;
      err.details = error.response?.data?.details;
      err.response = error.response;
      throw err;
    }
  },

  /**
   * SCR-23: POST /api/chapters/{chapterId}/script-versions/{versionId}/restore — Writer khôi phục cả kịch bản theo ScriptVersion.
   * Tạo phiên bản mới ở đầu lịch sử (BR-08); 409 = lệch expectedRevisionId (BR-11) hoặc kịch bản Frozen.
   */
  restoreScriptVersion: async (
    chapterId: string,
    versionId: string,
    expectedRevisionId: string | null = null,
  ): Promise<SaveChapterScriptResult> => {
    try {
      const response = await axiosClient.post<SaveChapterScriptResult>(
        `/chapters/${chapterId}/script-versions/${versionId}/restore`,
        { expectedRevisionId },
      );
      return response.data;
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.chapter.restoreScriptVersionFailed')),
      );
      err.status = error.response?.status;
      err.code =
        error.response?.data?.code || (error.response?.status === 409 ? 'CONFLICT' : undefined);
      err.details = error.response?.data?.details;
      err.response = error.response;
      throw err;
    }
  },

  /**
   * SCR-14: PUT /api/chapters/{chapterId}/script — lưu cả cây Trang → Panel → dòng của chương trong một request
   */
  saveChapterScript: async (
    chapterId: string,
    body: ChapterScriptBody,
    message?: string,
  ): Promise<SaveChapterScriptResult> => {
    try {
      const response = await axiosClient.put(`/chapters/${chapterId}/script`, body, {
        params: message ? { message } : undefined,
      });
      return response.data;
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.chapter.saveScriptFailed')),
      );
      err.status = error.response?.status;
      err.code =
        error.response?.data?.code || (error.response?.status === 409 ? 'CONFLICT' : undefined);
      err.details = error.response?.data?.details;
      err.response = error.response;
      throw err;
    }
  },

  /**
   * SCR-14: POST /api/chapters/{chapterId}/script/submit — lưu cả kịch bản rồi gửi duyệt trong cùng một transaction
   */
  submitChapterScript: async (
    chapterId: string,
    body: ChapterScriptBody,
    message?: string,
  ): Promise<SubmitChapterScriptResult> => {
    try {
      const response = await axiosClient.post(`/chapters/${chapterId}/script/submit`, body, {
        params: message ? { message } : undefined,
      });
      return response.data;
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.chapter.submitScriptFailed')),
      );
      err.status = error.response?.status;
      err.code =
        error.response?.data?.code || (error.response?.status === 409 ? 'CONFLICT' : undefined);
      err.details = error.response?.data?.details;
      err.response = error.response;
      throw err;
    }
  },

  /** D12: chỉ Writer rút kịch bản về sửa (InReview → Draft). */
  recallScript: async (chapterId: string): Promise<ChapterDto> => {
    try {
      const response = await axiosClient.post(`/chapters/${chapterId}/recall-script`);
      return response.data;
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.chapter.recallScriptFailed')));
    }
  },

  /**
   * Gate 1 — Producer duyệt kịch bản và bắt đầu sản xuất (InReview / PreProduction → InProduction)
   * POST /api/chapters/{chapterId}/start-production
   */
  startProduction: async (
    chapterId: string,
    body: StartChapterProductionRequest,
  ): Promise<StartChapterProductionResultDto> => {
    try {
      const response = await axiosClient.post<StartChapterProductionResultDto>(
        `/chapters/${chapterId}/start-production`,
        body,
      );
      return response.data;
    } catch (error: any) {
      const msg = extractError(error, translate('errors.services.chapter.startProductionFailed'));
      const err: any = new Error(msg);
      err.status = error.response?.status;
      err.code = error.response?.data?.code;
      err.blockers = error.response?.data?.blockers;
      err.details = error.response?.data?.details;
      err.response = error.response;
      throw err;
    }
  },

  /**
   * GET /api/chapters/{chapterId}/readiness — Đánh giá tập trung Pre-production Readiness,
   * phiên bản kịch bản (Latest/Approved/Production), Series Bible phạm vi chương và tiến độ sản xuất.
   */
  getChapterReadiness: async (chapterId: string): Promise<ChapterReadinessDto> => {
    try {
      const response = await axiosClient.get<ChapterReadinessDto>(
        `/chapters/${chapterId}/readiness`,
      );
      return response.data;
    } catch (error) {
      throw new Error(extractError(error, 'Không thể tải trạng thái sẵn sàng của chương.'));
    }
  },
};
