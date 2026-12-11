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
 * Producer có thể mở ấn bản trước khi trang đủ điều kiện dịch.
 */
export const canOpenEditionFor = (chapterStatus?: string | null) =>
  Boolean(chapterStatus) && chapterStatus !== 'Archived';

export const buildTranslationDeskUrl = (
  workspaceId: string,
  seriesId: string,
  chapterId: string,
  lang: string,
) => `/workspaces/${workspaceId}/series/${seriesId}/chapters/${chapterId}/translate/${lang}`;

/**
 * Quyết định 11: chỉ Letterer của Series được giao làm bản dịch.
 * Series bật ảnh AI (Plan 19 §6.7): Editor dịch trước khi nộp chương, nên Editor cũng được giao.
 */
export const isTranslationAssigneeRole = (role?: string | null, aiSeries = false) => {
  const r = (role ?? '').toLowerCase();
  return r === 'letterer' || (aiSeries && r === 'editor');
};

export const editionPagesKey = (chapterId: string, lang: string) =>
  ['edition-pages', chapterId, lang] as const;
