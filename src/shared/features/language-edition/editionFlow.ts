import type { ChapterEditionDto, EditionStatus } from '@/services/chapter-edition.service';
import type { SurfaceTone } from '@/shared/ui';

/** BR-34: 6 bước của ấn bản dịch rẽ nhánh. "notOpened" = Producer chưa mở. */
export type EditionStep = 'notOpened' | EditionStatus;

export const EDITION_STEPS: EditionStep[] = [
  'notOpened',
  'Draft',
  'InReview',
  'EditorApproved',
  'Approved',
  'Published',
];

export const editionStep = (edition?: ChapterEditionDto | null): EditionStep =>
  !edition || (edition.isOpened === false && edition.status === 'Draft')
    ? 'notOpened'
    : edition.status;

export const EDITION_STEP_TONE: Record<EditionStep, SurfaceTone> = {
  notOpened: 'neutral',
  Draft: 'info',
  InReview: 'warning',
  EditorApproved: 'warning',
  Approved: 'success',
  Published: 'success',
};

/**
 * Chương đã vào sản xuất thì Producer bấm mở được ấn bản dịch; điều kiện Pencil đã duyệt cho mọi trang do BE kiểm
 * và báo lý do khi chưa đủ (QĐ 14, chốt lại 01/12).
 */
export const canOpenEditionFor = (chapterStatus?: string | null) =>
  Boolean(chapterStatus) && chapterStatus !== 'PreProduction';

export const buildTranslationDeskUrl = (
  workspaceId: string,
  seriesId: string,
  chapterId: string,
  lang: string,
) => `/workspaces/${workspaceId}/series/${seriesId}/chapters/${chapterId}/translate/${lang}`;

/** Quyết định 11: chỉ Letterer của Series được giao làm bản dịch. */
export const isTranslationAssigneeRole = (role?: string | null) =>
  (role ?? '').toLowerCase() === 'letterer';

export const editionPagesKey = (chapterId: string, lang: string) =>
  ['edition-pages', chapterId, lang] as const;
