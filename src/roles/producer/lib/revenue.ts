/**
 * Helper tính toán và gom nhóm doanh thu cho Producer (P04 Doanh thu studio & P09 Doanh thu series).
 */

export interface SeriesMonthlyRecord {
  seriesId: string;
  seriesTitle: string;
  month: string; // e.g. "T6", "T7", "T11" or "2026-11"
  revenueVnd: number;
}

export interface MonthlyChartPoint {
  month: string;
  seriesAmounts: Record<string, number>;
  totalVnd: number;
}

export interface SeriesShareItem {
  seriesId: string;
  seriesTitle: string;
  amountVnd: number;
  percent: number;
}

export interface LanguageRevenueItem {
  language: string;
  monthAmountVnd: number;
  totalPeriodVnd: number;
  percent: number;
  seriesTitles: string[];
}

export interface SeriesRevenueSummaryItem {
  seriesId: string;
  seriesTitle: string;
  publishedChapters: number;
  reads: number;
  revenueVnd: number;
  averagePerChapterVnd: number | null;
}

export interface MonthOverMonthGrowth {
  percent: number;
  isPositive: boolean;
  formatted: string;
}

export interface LeadingSeriesResult {
  title: string;
  amountVnd: number;
  percent: number;
}

/**
 * Tính phần trăm tăng/giảm so với tháng trước kể cả số âm.
 * @param currentVnd Doanh thu tháng hiện tại
 * @param previousVnd Doanh thu tháng trước
 */
export function calculateMonthOverMonthGrowth(
  currentVnd: number,
  previousVnd: number,
): MonthOverMonthGrowth | null {
  if (previousVnd <= 0) {
    if (currentVnd > 0) {
      return { percent: 100, isPositive: true, formatted: '+100%' };
    }
    return null;
  }

  const rawPercent = Math.round(((currentVnd - previousVnd) / previousVnd) * 100);
  const isPositive = rawPercent >= 0;
  const formatted = `${isPositive ? '+' : ''}${rawPercent}%`;

  return {
    percent: rawPercent,
    isPositive,
    formatted,
  };
}

/**
 * Tìm series dẫn đầu doanh thu trong tháng hiện tại.
 */
export function getLeadingSeries(
  items: Array<{ title: string; amountVnd: number }>,
  totalMonthVnd: number,
): LeadingSeriesResult | null {
  if (!items || items.length === 0) return null;

  let topItem = items[0];
  for (let i = 1; i < items.length; i++) {
    if (items[i].amountVnd > topItem.amountVnd) {
      topItem = items[i];
    }
  }

  if (topItem.amountVnd <= 0 && totalMonthVnd <= 0) {
    return {
      title: topItem.title,
      amountVnd: 0,
      percent: 0,
    };
  }

  const percent = totalMonthVnd > 0 ? Math.round((topItem.amountVnd / totalMonthVnd) * 100) : 0;

  return {
    title: topItem.title,
    amountVnd: topItem.amountVnd,
    percent,
  };
}

/**
 * Gom doanh thu theo tháng và series cho biểu đồ cột chồng (StackedBarChart).
 */
export function groupRevenueByMonth(
  records: SeriesMonthlyRecord[],
  monthKeys: string[],
): MonthlyChartPoint[] {
  return monthKeys.map((month) => {
    const monthRecords = records.filter((r) => r.month === month);
    const seriesAmounts: Record<string, number> = {};
    let totalVnd = 0;

    monthRecords.forEach((r) => {
      seriesAmounts[r.seriesId] = (seriesAmounts[r.seriesId] || 0) + r.revenueVnd;
      totalVnd += r.revenueVnd;
    });

    return {
      month,
      seriesAmounts,
      totalVnd,
    };
  });
}

/**
 * Tính tỷ trọng doanh thu theo series cho một tháng cụ thể.
 */
export function calculateSeriesShares(
  seriesItems: Array<{ seriesId: string; seriesTitle: string; amountVnd: number }>,
): SeriesShareItem[] {
  const total = seriesItems.reduce((acc, curr) => acc + curr.amountVnd, 0);

  return seriesItems.map((item) => {
    const percent = total > 0 ? Math.round((item.amountVnd / total) * 100) : 0;
    return {
      seriesId: item.seriesId,
      seriesTitle: item.seriesTitle,
      amountVnd: item.amountVnd,
      percent,
    };
  });
}

/**
 * Gom doanh thu theo ngôn ngữ.
 * Thứ tự chuẩn: vi -> en -> ja -> ko
 */
export function groupRevenueByLanguage(
  records: Array<{
    language: string;
    seriesTitle: string;
    monthAmountVnd: number;
    periodAmountVnd: number;
  }>,
): LanguageRevenueItem[] {
  const langOrder = ['vi', 'en', 'ja', 'ko'];
  const langMap = new Map<
    string,
    { monthVnd: number; totalVnd: number; seriesSet: Set<string> }
  >();

  records.forEach((r) => {
    const existing = langMap.get(r.language) || {
      monthVnd: 0,
      totalVnd: 0,
      seriesSet: new Set<string>(),
    };
    existing.monthVnd += r.monthAmountVnd;
    existing.totalVnd += r.periodAmountVnd;
    if (r.seriesTitle) {
      existing.seriesSet.add(r.seriesTitle);
    }
    langMap.set(r.language, existing);
  });

  const totalMonth = Array.from(langMap.values()).reduce((a, b) => a + b.monthVnd, 0);

  const result: LanguageRevenueItem[] = [];
  langMap.forEach((val, lang) => {
    if (val.totalVnd > 0 || val.monthVnd > 0) {
      const percent = totalMonth > 0 ? Math.round((val.monthVnd / totalMonth) * 100) : 0;
      result.push({
        language: lang,
        monthAmountVnd: val.monthVnd,
        totalPeriodVnd: val.totalVnd,
        percent,
        seriesTitles: Array.from(val.seriesSet),
      });
    }
  });

  result.sort((a, b) => {
    const idxA = langOrder.indexOf(a.language);
    const idxB = langOrder.indexOf(b.language);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.language.localeCompare(b.language);
  });

  return result;
}

/**
 * Gom doanh thu theo series cho bảng tổng hợp.
 */
export function summarizeSeriesRevenue(
  seriesList: Array<{ seriesId: string; seriesTitle: string }>,
  revenueMap: Record<string, number>,
  publishedChaptersMap: Record<string, number>,
  readsMap: Record<string, number>,
): SeriesRevenueSummaryItem[] {
  return seriesList.map((s) => {
    const published = publishedChaptersMap[s.seriesId] ?? 0;
    const reads = readsMap[s.seriesId] ?? 0;
    const rev = revenueMap[s.seriesId] ?? 0;
    const avg = published > 0 ? Math.round(rev / published) : null;

    return {
      seriesId: s.seriesId,
      seriesTitle: s.seriesTitle,
      publishedChapters: published,
      reads,
      revenueVnd: rev,
      averagePerChapterVnd: avg,
    };
  });
}
