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

/** Chương gốc đã duyệt khóa thì Producer mới mở được ấn bản dịch. */
export const canOpenEditionFor = (chapterStatus?: string | null) =>
  chapterStatus === 'ChapterApproved' || chapterStatus === 'HandedOffAndPublished';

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

/** Gom số trang liên tiếp: [1,2,3,7] → "1–3, 7". */
export const pageRanges = (numbers: number[]) => {
  const sorted = [...numbers].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    parts.push(j > i ? `${sorted[i]}–${sorted[j]}` : `${sorted[i]}`);
    i = j;
  }
  return parts.join(', ');
};
