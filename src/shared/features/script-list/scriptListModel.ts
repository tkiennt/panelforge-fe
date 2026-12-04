import type { ChapterDto } from '@/services/chapter.service';

export type ScriptStatusFilter = 'all' | 'in_progress' | 'frozen' | 'approved';
export type ScriptSortKey = 'number' | 'title' | 'status' | 'date';
export type SortDirection = 'asc' | 'desc';
export interface ScriptSort {
  key: ScriptSortKey;
  direction: SortDirection;
}

const isApprovedOrPublished = (c: ChapterDto) =>
  c.status === 'ChapterApproved' || c.status === 'HandedOffAndPublished';

const isWriting = (c: ChapterDto) =>
  !c.isScriptFrozen &&
  c.scriptStatus !== 'InReview' &&
  c.scriptStatus !== 'Frozen' &&
  !isApprovedOrPublished(c);

export const matchesStatusFilter = (c: ChapterDto, filter: ScriptStatusFilter): boolean => {
  if (filter === 'in_progress') return isWriting(c);
  if (filter === 'frozen') return !!c.isScriptFrozen;
  if (filter === 'approved') return isApprovedOrPublished(c);
  return true;
};

export const countByFilter = (chapters: ChapterDto[]): Record<ScriptStatusFilter, number> => ({
  all: chapters.length,
  in_progress: chapters.filter(isWriting).length,
  frozen: chapters.filter((c) => !!c.isScriptFrozen).length,
  approved: chapters.filter(isApprovedOrPublished).length,
});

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

/** Target release date when set, otherwise the last update. */
export const getRowDate = (c: ChapterDto): { value: string | null; isDeadline: boolean } => {
  if (c.targetReleaseDate) return { value: c.targetReleaseDate, isDeadline: true };
  return { value: c.updatedAt || c.createdAt || null, isDeadline: false };
};

const time = (value: string | null) => (value ? new Date(value).getTime() || 0 : 0);

export const sortChapters = (
  chapters: ChapterDto[],
  sort: ScriptSort,
  lang: string,
): ChapterDto[] => {
  const dir = sort.direction === 'asc' ? 1 : -1;
  const byNumber = (a: ChapterDto, b: ChapterDto) =>
    (a.chapterNumber || 0) - (b.chapterNumber || 0);
  const compare = (a: ChapterDto, b: ChapterDto): number => {
    switch (sort.key) {
      case 'title':
        return (a.title || '').localeCompare(b.title || '', lang, { sensitivity: 'base' });
      case 'status':
        return STATUS_ORDER.indexOf(getRowStatus(a)) - STATUS_ORDER.indexOf(getRowStatus(b));
      case 'date':
        return time(getRowDate(a).value) - time(getRowDate(b).value);
      default:
        return byNumber(a, b);
    }
  };
  // Ties fall back to chapter number ascending so equal rows keep a stable, readable order.
  return [...chapters].sort((a, b) => compare(a, b) * dir || byNumber(a, b));
};
