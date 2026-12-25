import { beforeEach, describe, expect, it, vi } from 'vitest';
import { chapterService, type ChapterDto, type PagedResult } from '@/services/chapter.service';
import { allChaptersQueryKey, fetchAllChapters } from './fetchAllChapters';

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getChaptersBySeries: vi.fn(),
  },
}));

const ch = (id: string, chapterNumber: number): ChapterDto => ({
  id,
  seriesId: 's1',
  chapterNumber,
  title: `Ch ${chapterNumber}`,
  versionVector: 1,
  createdAt: '2026-01-01T00:00:00Z',
  pagesCount: 10,
});

const paged = (
  items: ChapterDto[],
  pageIndex: number,
  totalPages: number,
): PagedResult<ChapterDto> => ({
  items,
  totalCount: totalPages * 100,
  pageIndex,
  pageSize: 100,
  totalPages,
});

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe('fetchAllChapters', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('builds the shared query key under ["series", seriesId, "chapters"]', () => {
    expect(allChaptersQueryKey('s1')).toEqual(['series', 's1', 'chapters', 'all']);
  });

  it('fetches once for single-page and zero-page results', async () => {
    const items = [ch('c1', 1)];
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValueOnce(paged(items, 1, 1));
    await expect(fetchAllChapters('s1')).resolves.toEqual(items);
    expect(chapterService.getChaptersBySeries).toHaveBeenCalledTimes(1);
    expect(chapterService.getChaptersBySeries).toHaveBeenCalledWith('s1', 1, 100);

    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValueOnce(paged([], 1, 0));
    await expect(fetchAllChapters('s1')).resolves.toEqual([]);
    expect(chapterService.getChaptersBySeries).toHaveBeenCalledTimes(2);
  });

  it('returns plain arrays directly for test mocks', async () => {
    const items = [ch('c1', 1), ch('c2', 2)];
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValueOnce(items as never);
    await expect(fetchAllChapters('s1')).resolves.toEqual(items);
    expect(chapterService.getChaptersBySeries).toHaveBeenCalledTimes(1);
  });

  it('fetches remaining pages in parallel and preserves page order', async () => {
    const p2 = deferred<PagedResult<ChapterDto>>();
    const p3 = deferred<PagedResult<ChapterDto>>();

    vi.mocked(chapterService.getChaptersBySeries).mockImplementation((_id, page) => {
      if (page === 1) return Promise.resolve(paged([ch('c1', 1)], 1, 3));
      if (page === 2) return p2.promise;
      return p3.promise;
    });

    const resultPromise = fetchAllChapters('s1');
    await vi.waitFor(() => {
      expect(chapterService.getChaptersBySeries).toHaveBeenCalledTimes(3);
    });
    expect(chapterService.getChaptersBySeries).toHaveBeenNthCalledWith(2, 's1', 2, 100);
    expect(chapterService.getChaptersBySeries).toHaveBeenNthCalledWith(3, 's1', 3, 100);

    p3.resolve(paged([ch('c3', 3)], 3, 3));
    p2.resolve(paged([ch('c2', 2)], 2, 3));

    const result = await resultPromise;
    expect(result.map((c) => c.id)).toEqual(['c1', 'c2', 'c3']);
  });

  it('rejects the whole call when any remaining page fails', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockImplementation((_id, page) => {
      if (page === 1) return Promise.resolve(paged([ch('c1', 1)], 1, 3));
      if (page === 2) return Promise.reject(new Error('page 2 failed'));
      return Promise.resolve(paged([ch('c3', 3)], 3, 3));
    });

    await expect(fetchAllChapters('s1')).rejects.toThrow('page 2 failed');
  });
});
