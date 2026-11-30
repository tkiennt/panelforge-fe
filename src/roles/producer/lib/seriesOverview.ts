import type { ChapterDto } from '@/services/chapter.service';
import type { TaskGridDto } from '@/types/pipeline';
import type { ProducerChapterInfo } from './chapterProduction';

export function isChapterTrulyPublished(chapter: ChapterDto, now: Date = new Date()): boolean {
  if (chapter.status !== 'HandedOffAndPublished') return false;
  if (!chapter.publishedAt) return false;
  const pubDate = new Date(chapter.publishedAt);
  if (isNaN(pubDate.getTime())) return false;
  return pubDate.getTime() <= now.getTime();
}

export function isChapterScheduledRelease(
  chapter: ChapterDto,
  now: Date | number = Date.now(),
): boolean {
  if (!chapter.publishedAt) return false;
  const pubTime = new Date(chapter.publishedAt).getTime();
  if (isNaN(pubTime)) return false;
  const nowTime = typeof now === 'number' ? now : now.getTime();
  return pubTime > nowTime;
}

export function isChapterPhaseUncertain(
  chapter: ChapterDto,
  isReviewStatsPendingOrError: boolean,
): boolean {
  if (!isReviewStatsPendingOrError) return false;
  return chapter.status === 'InProduction' && !chapter.isHandedOff;
}

export function normalizeOverviewChapters(
  computedChapters: ProducerChapterInfo[],
  now: Date = new Date(),
): ProducerChapterInfo[] {
  return computedChapters.map((c) => {
    if (c.phase === 'published' && !isChapterTrulyPublished(c.chapter, now)) {
      return {
        ...c,
        phase: 'postProduction' as const,
      };
    }
    return c;
  });
}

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
    const fallbackTotal = targetChapter.pageCount > 0 ? targetChapter.pageCount : null;
    return {
      chapterNumber: targetChapter.chapter.chapterNumber,
      donePages: null,
      totalPages: fallbackTotal,
      percent: null,
    };
  }

  const totalPages = pages.length;
  if (totalPages === 0) {
    return {
      chapterNumber: targetChapter.chapter.chapterNumber,
      donePages: null,
      totalPages: null,
      percent: null,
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

  const percent = totalPages > 0 ? Math.round((donePages / totalPages) * 100) : null;

  return {
    chapterNumber: targetChapter.chapter.chapterNumber,
    donePages,
    totalPages,
    percent,
  };
}

export interface OpenCrKpiResult {
  openCount: number | null;
  disputedCount: number | null;
  hasDisputedData: boolean;
}

export function calculateOpenCrKpi(
  chapters: ProducerChapterInfo[],
  disputedCount?: number | null,
): OpenCrKpiResult {
  const hasDisputedData = disputedCount != null && Number.isFinite(disputedCount);

  if (chapters.length === 0) {
    return {
      openCount: 0,
      disputedCount: hasDisputedData ? (disputedCount as number) : null,
      hasDisputedData,
    };
  }

  let hasAnyStats = false;
  let openCount = 0;
  for (const c of chapters) {
    if (c.reviewStats?.openChangeRequests != null) {
      hasAnyStats = true;
      openCount += c.reviewStats.openChangeRequests;
    }
  }

  return {
    openCount: hasAnyStats ? openCount : null,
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
  viewsByChapterMap: Map<string, number>,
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

  const latestViews = viewsByChapterMap.get(latest.chapter.id);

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
    const prevViews = viewsByChapterMap.get(prev.chapter.id);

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
}

export function getRecentPublishedChaptersForChart(
  publishedChapters: ProducerChapterInfo[],
  statsMap: Map<string, { views: number }>,
  limit = 10,
): RecentPublishedChartItem[] {
  const sortedAsc = [...publishedChapters].sort(
    (a, b) => a.chapter.chapterNumber - b.chapter.chapterNumber,
  );

  const sliced = sortedAsc.slice(Math.max(0, sortedAsc.length - limit));

  const items: RecentPublishedChartItem[] = [];
  for (const c of sliced) {
    const stats = statsMap.get(c.chapter.id);
    if (stats?.views != null) {
      items.push({
        chapterId: c.chapter.id,
        chapterNumber: c.chapter.chapterNumber,
        label: `Ch.${c.chapter.chapterNumber}`,
        views: stats.views,
      });
    }
  }

  return items;
}

export function formatReadingDirection(direction?: string | number | null): string | null {
  if (direction == null) return null;

  const dirStr = String(direction).trim().toLowerCase();
  if (dirStr === 'righttoleft' || dirStr === '0') {
    return 'producerOverview.readingDirection.rightToLeft';
  }
  if (dirStr === 'lefttoright' || dirStr === '1') {
    return 'producerOverview.readingDirection.leftToRight';
  }
  if (dirStr === 'vertical' || dirStr === '2') {
    return 'producerOverview.readingDirection.vertical';
  }

  return null;
}
