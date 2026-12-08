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

  it('shows studio package and resource sales as platform revenue (D11, D12)', async () => {
    vi.mocked(monetizationService.getPublisherRevenue).mockResolvedValue({
      summary: {
        totalRevenueVnd: 170000,
        chapterRevenueVnd: 0,
        pendingCount: 0,
        totalViews: 0,
        studioPackageRevenueVnd: 100000,
        studioResourcesRevenueVnd: 70000,
      },
      series: [],
    });
    render(
      <MemoryRouter>
        <PublisherRevenueView />
      </MemoryRouter>,
    );

    const label = await screen.findByText(
      /Bán gói & tài nguyên Studio|Studio package & resource sales/,
    );
    const card = label.parentElement!;
    expect(card).toHaveTextContent(/170[.,]000/);
    expect(card).toHaveTextContent(/100[.,]000/);
    expect(card).toHaveTextContent(/70[.,]000/);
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
