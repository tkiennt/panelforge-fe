import { describe, expect, it, vi } from 'vitest';
import axiosClient from '@/api/axiosClient';
import { studioRevenueService } from './studioRevenue.service';

vi.mock('@/api/axiosClient', () => ({ default: { get: vi.fn() } }));

describe('Producer studio sales', () => {
  it('shares the request and sums across languages and the UTC year boundary', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-01-16T00:00:00Z'));
      const sale = {
        seriesId: 's',
        title: 'Moon',
        language: 'vi',
        year: 2026,
        month: 1,
        amount: 1500,
      };
      vi.mocked(axiosClient.get).mockResolvedValueOnce({
        data: [
          sale,
          { ...sale, language: 'en', amount: 300 },
          { ...sale, year: 2025, month: 12, amount: 200 },
        ],
      });
      const [monthly, languages] = await Promise.all([
        studioRevenueService.getStudioRevenueMonthly('ws', 2),
        studioRevenueService.getStudioRevenueLanguages('ws'),
      ]);
      expect(axiosClient.get).toHaveBeenCalledTimes(1);
      expect(monthly.months).toEqual(['T12', 'T1']);
      expect(monthly.seriesBreakdown[0].monthlyAmounts).toEqual([200, 1800]);
      expect(languages.languages[0]).toMatchObject({
        code: 'vi',
        monthAmountVnd: 1500,
        totalAmountVnd: 1700,
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
