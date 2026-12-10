import type { ChapterDto } from '@/services/chapter.service';

export type ChapterSortKey = 'number' | 'title' | 'status' | 'date';
export type SortDirection = 'asc' | 'desc';
export interface ChapterSort {
  key: ChapterSortKey;
  direction: SortDirection;
}

/** Target release date when set, otherwise the last update. */
export const getRowDate = (c: ChapterDto): { value: string | null; isDeadline: boolean } => {
  if (c.targetReleaseDate) return { value: c.targetReleaseDate, isDeadline: true };
  return { value: c.updatedAt || c.createdAt || null, isDeadline: false };
};

export const matchesChapterSearch = (c: ChapterDto, query: string): boolean => {
  const q = query.toLowerCase().trim();
  if (!q) return true;
  return (
    String(c.chapterNumber).includes(q) ||
    (c.title || '').toLowerCase().includes(q) ||
    (c.outline || '').toLowerCase().includes(q)
  );
};

const time = (value: string | null) => (value ? new Date(value).getTime() || 0 : 0);

export const sortChapters = (
  chapters: ChapterDto[],
  sort: ChapterSort,
  lang: string,
  statusRank: (c: ChapterDto) => number,
): ChapterDto[] => {
  const dir = sort.direction === 'asc' ? 1 : -1;
  const byNumber = (a: ChapterDto, b: ChapterDto) =>
    (a.chapterNumber || 0) - (b.chapterNumber || 0);
  const compare = (a: ChapterDto, b: ChapterDto): number => {
    switch (sort.key) {
      case 'title':
        return (a.title || '').localeCompare(b.title || '', lang, { sensitivity: 'base' });
      case 'status':
        return statusRank(a) - statusRank(b);
      case 'date':
        return time(getRowDate(a).value) - time(getRowDate(b).value);
      default:
        return byNumber(a, b);
    }
  };
  // Ties fall back to chapter number ascending so equal rows keep a stable, readable order.
  return [...chapters].sort((a, b) => compare(a, b) * dir || byNumber(a, b));
};

/** Chapter status order used by the status column: earlier workflow stages first. */
export const CHAPTER_STATUS_RANK: Record<string, number> = {
  PreProduction: 0,
  InProduction: 1,
  ChapterApproved: 3,
  HandedOffAndPublished: 4,
};
export const chapterStatusRank = (c: ChapterDto) => CHAPTER_STATUS_RANK[String(c.status)] ?? 1;
