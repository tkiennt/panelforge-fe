import { describe, it, expect } from 'vitest';
import {
  calculateMonthOverMonthGrowth,
  getLeadingSeries,
  groupRevenueByMonth,
  calculateSeriesShares,
  groupRevenueByLanguage,
  summarizeSeriesRevenue,
  type SeriesMonthlyRecord,
} from './revenue';

describe('producer revenue lib (revenue.ts)', () => {
  describe('calculateMonthOverMonthGrowth', () => {
    it('calculates positive growth percentage correctly', () => {
      const growth = calculateMonthOverMonthGrowth(15000000, 10000000);
      expect(growth).not.toBeNull();
      expect(growth?.percent).toBe(50);
      expect(growth?.isPositive).toBe(true);
      expect(growth?.formatted).toBe('+50%');
    });

    it('calculates negative growth percentage correctly (negative values)', () => {
      const growth = calculateMonthOverMonthGrowth(7500000, 10000000);
      expect(growth).not.toBeNull();
      expect(growth?.percent).toBe(-25);
      expect(growth?.isPositive).toBe(false);
      expect(growth?.formatted).toBe('-25%');
    });

    it('handles previous month zero with positive current month', () => {
      const growth = calculateMonthOverMonthGrowth(5000000, 0);
      expect(growth).not.toBeNull();
      expect(growth?.percent).toBe(100);
      expect(growth?.isPositive).toBe(true);
      expect(growth?.formatted).toBe('+100%');
    });

    it('returns null when both previous and current are zero or negative', () => {
      expect(calculateMonthOverMonthGrowth(0, 0)).toBeNull();
      expect(calculateMonthOverMonthGrowth(-1000, 0)).toBeNull();
    });
  });

  describe('getLeadingSeries', () => {
    it('identifies the leading series and calculates share of month total', () => {
      const items = [
        { title: 'Series A', amountVnd: 5000000 },
        { title: 'Series B', amountVnd: 12000000 },
        { title: 'Series C', amountVnd: 3000000 },
      ];
      const leading = getLeadingSeries(items, 20000000);
      expect(leading).not.toBeNull();
      expect(leading?.title).toBe('Series B');
      expect(leading?.amountVnd).toBe(12000000);
      expect(leading?.percent).toBe(60);
    });

    it('returns null when items list is empty', () => {
      expect(getLeadingSeries([], 10000000)).toBeNull();
    });

    it('handles zero revenue series properly', () => {
      const items = [{ title: 'Series Alpha', amountVnd: 0 }];
      const leading = getLeadingSeries(items, 0);
      expect(leading).not.toBeNull();
      expect(leading?.title).toBe('Series Alpha');
      expect(leading?.amountVnd).toBe(0);
      expect(leading?.percent).toBe(0);
    });
  });

  describe('groupRevenueByMonth', () => {
    it('groups records by month and series for stacked charts', () => {
      const records: SeriesMonthlyRecord[] = [
        { seriesId: 's1', seriesTitle: 'Series 1', month: 'T10', revenueVnd: 5000000 },
        { seriesId: 's2', seriesTitle: 'Series 2', month: 'T10', revenueVnd: 3000000 },
        { seriesId: 's1', seriesTitle: 'Series 1', month: 'T11', revenueVnd: 8000000 },
        { seriesId: 's2', seriesTitle: 'Series 2', month: 'T11', revenueVnd: 6000000 },
      ];
      const monthKeys = ['T10', 'T11', 'T12'];

      const result = groupRevenueByMonth(records, monthKeys);
      expect(result).toHaveLength(3);

      expect(result[0].month).toBe('T10');
      expect(result[0].seriesAmounts['s1']).toBe(5000000);
      expect(result[0].seriesAmounts['s2']).toBe(3000000);
      expect(result[0].totalVnd).toBe(8000000);

      expect(result[1].month).toBe('T11');
      expect(result[1].seriesAmounts['s1']).toBe(8000000);
      expect(result[1].seriesAmounts['s2']).toBe(6000000);
      expect(result[1].totalVnd).toBe(14000000);

      expect(result[2].month).toBe('T12');
      expect(result[2].totalVnd).toBe(0);
    });
  });

  describe('calculateSeriesShares', () => {
    it('calculates percentage shares for series', () => {
      const items = [
        { seriesId: 's1', seriesTitle: 'Series 1', amountVnd: 6000000 },
        { seriesId: 's2', seriesTitle: 'Series 2', amountVnd: 4000000 },
      ];
      const shares = calculateSeriesShares(items);
      expect(shares).toHaveLength(2);
      expect(shares[0].percent).toBe(60);
      expect(shares[1].percent).toBe(40);
    });
  });

  describe('groupRevenueByLanguage', () => {
    it('groups by language and sorts in standard order (vi -> en -> ja -> ko)', () => {
      const records = [
        {
          language: 'en',
          seriesTitle: 'Series A',
          monthAmountVnd: 3000000,
          periodAmountVnd: 10000000,
        },
        {
          language: 'ko',
          seriesTitle: 'Series B',
          monthAmountVnd: 1000000,
          periodAmountVnd: 3000000,
        },
        {
          language: 'vi',
          seriesTitle: 'Series A',
          monthAmountVnd: 6000000,
          periodAmountVnd: 20000000,
        },
        {
          language: 'ja',
          seriesTitle: 'Series C',
          monthAmountVnd: 2000000,
          periodAmountVnd: 5000000,
        },
      ];

      const result = groupRevenueByLanguage(records);
      expect(result.map((r) => r.language)).toEqual(['vi', 'en', 'ja', 'ko']);
      expect(result[0].language).toBe('vi');
      expect(result[0].monthAmountVnd).toBe(6000000);
      expect(result[0].totalPeriodVnd).toBe(20000000);
      expect(result[0].percent).toBe(50); // 6M / 12M = 50%
    });
  });

  describe('summarizeSeriesRevenue', () => {
    it('calculates average per chapter and sets null when no published chapters', () => {
      const seriesList = [
        { seriesId: 's1', seriesTitle: 'Series 1' },
        { seriesId: 's2', seriesTitle: 'Series 2' },
      ];
      const revenueMap = { s1: 10000000, s2: 5000000 };
      const publishedChaptersMap = { s1: 5, s2: 0 };
      const readsMap = { s1: 25000, s2: 1200 };

      const summary = summarizeSeriesRevenue(
        seriesList,
        revenueMap,
        publishedChaptersMap,
        readsMap,
      );

      expect(summary).toHaveLength(2);
      expect(summary[0].seriesId).toBe('s1');
      expect(summary[0].averagePerChapterVnd).toBe(2000000);
      expect(summary[0].reads).toBe(25000);

      expect(summary[1].seriesId).toBe('s2');
      expect(summary[1].averagePerChapterVnd).toBeNull();
      expect(summary[1].reads).toBe(1200);
    });
  });
});
