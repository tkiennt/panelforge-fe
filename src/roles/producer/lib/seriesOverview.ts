import type { TaskGridDto } from '@/types/pipeline';
import type { ProducerChapterInfo } from './chapterProduction';

export interface InProgressKpiResult {
  inProgressCount: number;
  preProductionCount: number;
  productionCount: number;
  postProductionCount: number;
}

export function calculateInProgressKpi(chapters: ProducerChapterInfo[]): InProgressKpiResult {
  let preProductionCount = 0;
  let productionCount = 0;
  let postProductionCount = 0;

  for (const c of chapters) {
    if (c.phase === 'preProduction') preProductionCount++;
    else if (c.phase === 'production') productionCount++;
    else if (c.phase === 'postProduction') postProductionCount++;
  }

  const inProgressCount = preProductionCount + productionCount + postProductionCount;

  return {
    inProgressCount,
    preProductionCount,
    productionCount,
    postProductionCount,
  };
}

export function selectPagesDoneChapter(
  chapters: ProducerChapterInfo[],
): ProducerChapterInfo | null {
  const inProd = chapters.find((c) => c.phase === 'production');
  if (inProd) return inProd;
  const inPost = chapters.find((c) => c.phase === 'postProduction');
  if (inPost) return inPost;
  return null;
}

export interface PagesDoneKpiResult {
  chapterNumber: number | null;
  donePages: number | null;
  totalPages: number | null;
  percent: number | null;
}

export function calculatePagesDoneKpi(
  targetChapter: ProducerChapterInfo | null,
  taskGrid?: Partial<TaskGridDto> | null,
): PagesDoneKpiResult {
  if (!targetChapter) {
    return {
      chapterNumber: null,
      donePages: null,
      totalPages: null,
      percent: null,
    };
  }

  const pages = taskGrid?.pages;
  const tasks = taskGrid?.tasks;

  if (!pages || !tasks) {
    return {
      chapterNumber: targetChapter.chapter.chapterNumber,
      donePages: null,
      totalPages: targetChapter.pageCount || null,
      percent: null,
    };
  }

  const totalPages = pages.length;
  if (totalPages === 0) {
    return {
      chapterNumber: targetChapter.chapter.chapterNumber,
      donePages: 0,
      totalPages: 0,
      percent: 0,
    };
  }

  let donePages = 0;
  for (const pg of pages) {
    const pageTasks = tasks.filter((t) => t.pageId === pg.id);
    const nonCancelledTasks = pageTasks.filter((t) => t.status !== 'Cancelled');
    if (nonCancelledTasks.length > 0 && nonCancelledTasks.every((t) => t.status === 'Approved')) {
      donePages++;
    }
  }

  const percent = totalPages > 0 ? Math.round((donePages / totalPages) * 100) : 0;

  return {
    chapterNumber: targetChapter.chapter.chapterNumber,
    donePages,
    totalPages,
    percent,
  };
}

export interface OpenCrKpiResult {
  openCount: number;
  disputedCount: number | null;
  hasDisputedData: boolean;
}

export function calculateOpenCrKpi(
  chapters: ProducerChapterInfo[],
  disputedCount?: number | null,
): OpenCrKpiResult {
  let openCount = 0;
  for (const c of chapters) {
    if (c.reviewStats?.openChangeRequests != null) {
      openCount += c.reviewStats.openChangeRequests;
    }
  }

  const hasDisputedData = disputedCount != null && Number.isFinite(disputedCount);

  return {
    openCount,
    disputedCount: hasDisputedData ? (disputedCount as number) : null,
    hasDisputedData,
  };
}

export interface ReaderKpiResult {
  latestChapterNumber: number | null;
  views: number | null;
  prevChapterNumber: number | null;
  percentChange: number | null;
  isPositive: boolean;
}

export function calculateReaderKpi(
  publishedChapters: ProducerChapterInfo[],
  viewsByChapterMap: Map<string | number, number>,
): ReaderKpiResult {
  const sorted = [...publishedChapters].sort(
    (a, b) => b.chapter.chapterNumber - a.chapter.chapterNumber,
  );

  const latest = sorted[0];
  if (!latest) {
    return {
      latestChapterNumber: null,
      views: null,
      prevChapterNumber: null,
      percentChange: null,
      isPositive: false,
    };
  }

  const latestViews =
    viewsByChapterMap.get(latest.chapter.id) ?? viewsByChapterMap.get(latest.chapter.chapterNumber);

  if (latestViews == null) {
    return {
      latestChapterNumber: latest.chapter.chapterNumber,
      views: null,
      prevChapterNumber: null,
      percentChange: null,
      isPositive: false,
    };
  }

  const prev = sorted[1];
  let percentChange: number | null = null;
  let isPositive = false;
  let prevChapterNumber: number | null = null;

  if (prev) {
    const prevViews =
      viewsByChapterMap.get(prev.chapter.id) ?? viewsByChapterMap.get(prev.chapter.chapterNumber);

    if (prevViews != null && prevViews > 0) {
      const diff = latestViews - prevViews;
      percentChange = Math.round((diff / prevViews) * 100);
      isPositive = diff >= 0;
      prevChapterNumber = prev.chapter.chapterNumber;
    }
  }

  return {
    latestChapterNumber: latest.chapter.chapterNumber,
    views: latestViews,
    prevChapterNumber,
    percentChange,
    isPositive,
  };
}

export interface RecentPublishedChartItem {
  chapterId: string;
  chapterNumber: number;
  label: string;
  views: number;
  revenue?: number;
}

export function getRecentPublishedChaptersForChart(
  publishedChapters: ProducerChapterInfo[],
  statsMap: Map<string | number, { views: number; revenue?: number }>,
  limit = 10,
): RecentPublishedChartItem[] {
  const sortedAsc = [...publishedChapters].sort(
    (a, b) => a.chapter.chapterNumber - b.chapter.chapterNumber,
  );

  const sliced = sortedAsc.slice(Math.max(0, sortedAsc.length - limit));

  return sliced.map((c) => {
    const stats = statsMap.get(c.chapter.id) ?? statsMap.get(c.chapter.chapterNumber);
    return {
      chapterId: c.chapter.id,
      chapterNumber: c.chapter.chapterNumber,
      label: `Ch.${c.chapter.chapterNumber}`,
      views: stats?.views ?? 0,
      revenue: stats?.revenue,
    };
  });
}

export function formatReadingDirection(
  direction?: string | number | null,
): { key: string; defaultVi: string; defaultEn: string } | null {
  if (direction == null) return null;

  const dirStr = String(direction).trim().toLowerCase();
  if (dirStr === 'righttoleft' || dirStr === '1') {
    return {
      key: 'producer.readingDirection.rightToLeft',
      defaultVi: 'đọc phải sang trái',
      defaultEn: 'right to left',
    };
  }
  if (dirStr === 'lefttoright' || dirStr === '0') {
    return {
      key: 'producer.readingDirection.leftToRight',
      defaultVi: 'đọc trái sang phải',
      defaultEn: 'left to right',
    };
  }
  if (dirStr === 'vertical' || dirStr === '2') {
    return {
      key: 'producer.readingDirection.vertical',
      defaultVi: 'cuộn dọc',
      defaultEn: 'vertical scroll',
    };
  }

  return null;
}
