import type { ChapterDto } from '@/services/chapter.service';

const isApprovedOrPublished = (c: ChapterDto) =>
  c.status === 'ChapterApproved' || c.status === 'HandedOffAndPublished';

export const isScriptWriting = (c: ChapterDto) =>
  !c.isScriptFrozen &&
  c.scriptStatus !== 'InReview' &&
  c.scriptStatus !== 'Frozen' &&
  !isApprovedOrPublished(c);

export const isScriptFrozen = (c: ChapterDto) => !!c.isScriptFrozen;
export { isApprovedOrPublished };

/**
 * Status shown on a row, in workflow order. A frozen script wins over the chapter status,
 * matching the chip the old chapter cards showed.
 */
export type ScriptRowStatus = 'preProduction' | 'inProgress' | 'frozen' | 'approved' | 'published';
const STATUS_ORDER: ScriptRowStatus[] = [
  'preProduction',
  'inProgress',
  'frozen',
  'approved',
  'published',
];

export const getRowStatus = (c: ChapterDto): ScriptRowStatus => {
  if (c.isScriptFrozen) return 'frozen';
  const status = String(c.status);
  if (status === 'ChapterApproved') return 'approved';
  if (status === 'HandedOffAndPublished') return 'published';
  if (status === 'PreProduction') return 'preProduction';
  return 'inProgress';
};

export const scriptStatusRank = (c: ChapterDto) => STATUS_ORDER.indexOf(getRowStatus(c));

/** PG-2 (spec V3 §14): trần số trang một chương; BE trả 409 CHAPTER_PAGE_LIMIT khi vượt. */
export const MAX_CHAPTER_PAGES = 100;
/** PG-3: số trang mục tiêu mặc định của chương mới. */
export const DEFAULT_TARGET_PAGE_COUNT = 20;

/** D9a (spec V3 §5.1): số chương dương, tối đa 1 chữ số thập phân (vd 2.5). Sai thì trả null. */
export const parseChapterNumber = (raw: string): number | null => {
  const value = raw.trim().replace(',', '.');
  if (!/^\d+(\.\d)?$/.test(value)) return null;
  const n = Number(value);
  return n > 0 ? n : null;
};
