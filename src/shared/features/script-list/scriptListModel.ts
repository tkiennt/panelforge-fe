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
