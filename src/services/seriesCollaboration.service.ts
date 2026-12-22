import axiosClient from '../api/axiosClient';
import { translate } from '@/lib/i18n';
import type { ReadingDirection } from './aiAgents.service';
import type { ScriptVersionRow } from './chapter.service';

/** Spec V3 §15: Writer đề nghị hợp tác một Series viết riêng với một Studio. */
export type SeriesCollaborationStatus = 'Pending' | 'Active' | 'Declined' | 'Withdrawn';

export interface SeriesCollaborationSampleDto {
  chapterId: string;
  chapterNumber: number;
  chapterTitle?: string | null;
  scriptVersionId: string;
}

export interface SeriesCollaborationDto {
  id: string;
  sourceSeriesId: string;
  seriesTitle: string;
  studioWorkspaceId: string;
  studioName: string;
  proposedByUserId: string;
  proposedByName: string;
  status: SeriesCollaborationStatus;
  message?: string | null;
  termsAcceptedAt?: string | null;
  declineReason?: string | null;
  createdAt: string;
  respondedAt?: string | null;
  importChapterCount: number | null;
  importBibleEntryCount: number | null;
  samples: SeriesCollaborationSampleDto[];
  /** COL-04: Series phía Studio, có khi `Active`. */
  studioSeriesId?: string | null;
}

export interface ProposeCollaborationRequest {
  producerEmail: string;
  sampleChapterIds: string[];
  termsAccepted: boolean;
  message?: string;
  studioWorkspaceId?: string;
}

export interface CollaborationSampleDto {
  collaborationId: string;
  chapterId: string;
  chapterNumber: number;
  chapterTitle?: string | null;
  scriptVersionId: string;
  versionNumber: number;
  rows: ScriptVersionRow[];
}

export interface StudioChapterDto {
  chapterId: string;
  chapterNumber: number;
  title: string | null;
  state: 'NoScript' | 'Ready' | 'InStudio';
  studioChapterId: string | null;
}

export interface SendToStudioResult {
  studioSeriesId: string;
  studioChapterId: string;
  versionNumber: number;
}

/** Lỗi API giữ `status`, `code` và `details` (400 nhiều Studio trả `[{id, name}]`). */
export class CollaborationRequestError extends Error {
  readonly status?: number;
  readonly code?: string;
  readonly details?: unknown;

  constructor(message: string, status?: number, code?: string, details?: unknown) {
    super(message);
    this.name = 'CollaborationRequestError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const toError = (error: unknown, fallbackKey: string): CollaborationRequestError => {
  const response = (error as { response?: { status?: number; data?: unknown } })?.response;
  const data = (response?.data ?? {}) as {
    message?: string;
    error?: string;
    code?: string;
    details?: unknown;
  };
  return new CollaborationRequestError(
    data.message || data.error || translate(fallbackKey),
    response?.status,
    data.code,
    data.details,
  );
};

const call = async <T>(request: () => Promise<{ data: T }>, fallbackKey: string): Promise<T> => {
  try {
    return (await request()).data;
  } catch (error) {
    throw toError(error, fallbackKey);
  }
};

const FAILED = 'errors.services.collaboration.failed';

export const seriesCollaborationService = {
  propose: (seriesId: string, body: ProposeCollaborationRequest) =>
    call<SeriesCollaborationDto>(
      () => axiosClient.post(`/series/${seriesId}/collaborations`, body),
      'errors.services.collaboration.proposeFailed',
    ),

  mine: () =>
    call<SeriesCollaborationDto[]>(() => axiosClient.get('/series-collaborations/mine'), FAILED),

  inbox: (workspaceId: string) =>
    call<SeriesCollaborationDto[]>(
      () => axiosClient.get(`/workspaces/${workspaceId}/collaborations`),
      FAILED,
    ),

  withdraw: (id: string) =>
    call<SeriesCollaborationDto>(
      () => axiosClient.post(`/series-collaborations/${id}/withdraw`),
      FAILED,
    ),

  accept: (id: string, readingDirection: ReadingDirection) =>
    call<SeriesCollaborationDto>(
      () => axiosClient.post(`/series-collaborations/${id}/accept`, { readingDirection }),
      FAILED,
    ),

  decline: (id: string, reason: string) =>
    call<SeriesCollaborationDto>(
      () => axiosClient.post(`/series-collaborations/${id}/decline`, { reason }),
      FAILED,
    ),

  getSample: (id: string, chapterId: string) =>
    call<CollaborationSampleDto>(
      () => axiosClient.get(`/series-collaborations/${id}/samples/${chapterId}`),
      FAILED,
    ),

  studioChapters: (sourceSeriesId: string) =>
    call<StudioChapterDto[]>(
      () => axiosClient.get(`/series/${sourceSeriesId}/studio-chapters`),
      FAILED,
    ),

  sendToStudio: (sourceSeriesId: string, chapterId: string) =>
    call<SendToStudioResult>(
      () => axiosClient.post(`/series/${sourceSeriesId}/chapters/${chapterId}/send-to-studio`),
      FAILED,
    ),
};
