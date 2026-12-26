import type { BibleDesignQueueItemDto } from '@/services/bible.service';

/** Số chương nhỏ nhất mà mục đang chặn; null khi không chặn chương nào. */
export const lowestBlockedChapter = (item: BibleDesignQueueItemDto): number | null =>
  item.waitingChapterNumbers?.length ? Math.min(...item.waitingChapterNumbers) : null;

const statusRank = (item: BibleDesignQueueItemDto) => {
  if (item.isPriorityRework || item.reviewStatus === 'ReworkRequired') return 0;
  if (item.reviewStatus === 'Draft') return 1;
  if (item.reviewStatus === 'ConceptSubmitted') return 2;
  return 3;
};

/** BSC-3 (plan 42), cùng luật với GetBibleDesignQueueQuery: chương nhỏ nhất trước (so số), không chặn thì cuối, rồi tới trạng thái. */
export const compareDesignQueueItems = (a: BibleDesignQueueItemDto, b: BibleDesignQueueItemDto) => {
  const chapterA = lowestBlockedChapter(a) ?? Number.POSITIVE_INFINITY;
  const chapterB = lowestBlockedChapter(b) ?? Number.POSITIVE_INFINITY;
  if (chapterA !== chapterB) return chapterA < chapterB ? -1 : 1;
  return statusRank(a) - statusRank(b);
};

/** 2 → "02", 12 → "12", 2.5 → "02.5". */
export const formatChapterNumber = (chapter: number) => {
  const [whole, fraction] = String(chapter).split('.');
  return fraction ? `${whole.padStart(2, '0')}.${fraction}` : whole.padStart(2, '0');
};
