import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PublisherRevenueView } from './PublisherRevenueView';
import { monetizationService } from '@/services/payment.service';

vi.mock('@/services/payment.service', () => ({
  monetizationService: { getPublisherRevenue: vi.fn(), getRevenueTimeseries: vi.fn() },
}));

vi.mock('@/services/publisher.service', () => ({
  publisherService: { getWorkspaces: vi.fn().mockResolvedValue([]) },
}));

describe('PublisherRevenueView trend charts (BR-32)', () => {
  beforeEach(() => {
    vi.mocked(monetizationService.getPublisherRevenue).mockResolvedValue({
      summary: { totalRevenueVnd: 0, chapterRevenueVnd: 0, pendingCount: 0, totalViews: 0 },
      series: [],
    });
    vi.mocked(monetizationService.getRevenueTimeseries).mockResolvedValue({
      granularity: 'Day',
      from: '2026-10-30T00:00:00Z',
      to: '2026-11-29T00:00:00Z',
      points: [
        { periodStart: '2026-11-27T00:00:00Z', views: 4, uniqueReaders: 2, revenueVnd: 0 },
        { periodStart: '2026-11-28T00:00:00Z', views: 9, uniqueReaders: 5, revenueVnd: 6000 },
      ],
    });
  });

  it('shows reads and revenue over time as two separate charts', async () => {
    render(
      <MemoryRouter>
        <PublisherRevenueView />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('img', { name: /Lượt đọc theo thời gian|Reads over time/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: /Doanh thu theo thời gian|Revenue over time/ }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(monetizationService.getRevenueTimeseries).toHaveBeenCalledWith(
        expect.objectContaining({ granularity: 'Day', workspaceId: undefined }),
      ),
    );
  });

  it('excludes package sales and calculates RPM from editions only', async () => {
    vi.mocked(monetizationService.getPublisherRevenue).mockResolvedValue({
      summary: {
        totalRevenueVnd: 170000,
        chapterRevenueVnd: 0,
        pendingCount: 0,
        totalViews: 0,
        studioPackageRevenueVnd: 100000,
        studioResourcesRevenueVnd: 70000,
      },
      series: [
        {
          seriesId: 's',
          seriesTitle: 'Moon',
          workspaceId: 'w',
          workspaceName: 'Studio',
          totalRevenueVnd: 170000,
          chapterRevenueVnd: 12000,
          pendingCount: 0,
          chapterUnlocks: 1,
          totalViews: 200,
          uniqueReaders: 90,
        },
      ],
    });
    render(
      <MemoryRouter>
        <PublisherRevenueView />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/60[.,]000/)).toBeInTheDocument();
    expect(screen.queryByText(/170[.,]000|100[.,]000|70[.,]000/)).not.toBeInTheDocument();
  });

  it('GAP-06: tách doanh thu theo ấn bản ngôn ngữ, gồm ấn bản dịch', async () => {
    vi.mocked(monetizationService.getPublisherRevenue).mockResolvedValue({
      summary: { totalRevenueVnd: 30000, chapterRevenueVnd: 30000, pendingCount: 0, totalViews: 0 },
      series: [],
      byLanguage: [
        { language: 'vi', currency: 'VND', revenueAmount: 10000, chapterUnlocks: 1, views: 5 },
        { language: 'ja', currency: 'VND', revenueAmount: 20000, chapterUnlocks: 2, views: 3 },
      ],
    });
    render(
      <MemoryRouter>
        <PublisherRevenueView />
      </MemoryRouter>,
    );

    const list = await screen.findByTestId('publisher-revenue-by-language');
    expect(list).toHaveTextContent('Tiếng Nhật');
    expect(list).toHaveTextContent(/20[.,]000/);
  });
});
