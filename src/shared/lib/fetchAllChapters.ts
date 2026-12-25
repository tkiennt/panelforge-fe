import { chapterService, type ChapterDto, type PagedResult } from '@/services/chapter.service';

const PAGE_SIZE = 100;

export const allChaptersQueryKey = (seriesId: string) =>
  ['series', seriesId, 'chapters', 'all'] as const;

const itemsOf = (res: PagedResult<ChapterDto> | ChapterDto[] | undefined): ChapterDto[] =>
  Array.isArray(res) ? res : (res?.items ?? []);

/** Tải đủ mọi trang chương của một Series (API giới hạn tối đa 100 chương/trang). */
export async function fetchAllChapters(seriesId: string): Promise<ChapterDto[]> {
  const first = (await chapterService.getChaptersBySeries(seriesId, 1, PAGE_SIZE)) as
    PagedResult<ChapterDto> | ChapterDto[];
  if (Array.isArray(first)) return first;

  const firstItems = first?.items ?? [];
  const totalPages =
    typeof first?.totalPages === 'number'
      ? first.totalPages
      : typeof first?.totalCount === 'number'
        ? Math.ceil(first.totalCount / (first.pageSize || PAGE_SIZE))
        : 1;
  if (!(totalPages > 1)) return firstItems;

  const pages = Array.from({ length: totalPages - 1 }, (_, i) => i + 2);
  const rest = await Promise.all(
    pages.map((page) => chapterService.getChaptersBySeries(seriesId, page, PAGE_SIZE)),
  );
  return [...firstItems, ...rest.flatMap(itemsOf)];
}
