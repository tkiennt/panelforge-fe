import { describe, expect, it } from 'vitest';
import { getProducerBreadcrumb } from './producerBreadcrumb';

const mockT = (key: string, defaultVal?: string) => {
  const dictionary: Record<string, string> = {
    'navigation.producer.schedule': 'Lịch hạn',
    'navigation.producer.people': 'Nhân sự',
    'navigation.producer.revenue': 'Doanh thu',
    'navigation.producer.studioSettings': 'Cài đặt studio',
    'navigation.producer.resources': 'Tài nguyên',
    'navigation.producer.seriesBible': 'Series Bible',
    'navigation.producer.storageAndAi': 'Lưu trữ & AI',
    'navigation.producer.chapterProduction': 'Sản xuất chương',
    'navigation.producer.noChapters': 'Chưa có chương',
    'navigation.breadcrumbs.activeSeries': 'Active Series',
  };
  return dictionary[key] || defaultVal || key;
};

describe('getProducerBreadcrumb (§2.3)', () => {
  const workspaceId = 'ws-1';
  const seriesId = 'ser-1';
  const seriesTitle = 'Manga Series X';

  describe('Cấp studio (ngoài series)', () => {
    it('studio index / overview: chỉ switcher (mảng rỗng)', () => {
      expect(
        getProducerBreadcrumb({
          pathname: `/workspaces/${workspaceId}`,
          workspaceId,
          t: mockT,
        }),
      ).toEqual([]);

      expect(
        getProducerBreadcrumb({
          pathname: `/workspaces/${workspaceId}/overview`,
          workspaceId,
          t: mockT,
        }),
      ).toEqual([]);
    });

    it('schedule › "Lịch hạn"', () => {
      expect(
        getProducerBreadcrumb({
          pathname: `/workspaces/${workspaceId}/schedule`,
          workspaceId,
          t: mockT,
        }),
      ).toEqual([{ label: 'Lịch hạn', current: true }]);
    });

    it('members › "Nhân sự"', () => {
      expect(
        getProducerBreadcrumb({
          pathname: `/workspaces/${workspaceId}/members`,
          workspaceId,
          t: mockT,
        }),
      ).toEqual([{ label: 'Nhân sự', current: true }]);
    });

    it('revenue › "Doanh thu"', () => {
      expect(
        getProducerBreadcrumb({
          pathname: `/workspaces/${workspaceId}/revenue`,
          workspaceId,
          t: mockT,
        }),
      ).toEqual([{ label: 'Doanh thu', current: true }]);

      expect(
        getProducerBreadcrumb({
          pathname: `/workspaces/${workspaceId}/reader-stats`,
          workspaceId,
          t: mockT,
        }),
      ).toEqual([{ label: 'Doanh thu', current: true }]);
    });

    it('settings › "Cài đặt studio"', () => {
      expect(
        getProducerBreadcrumb({
          pathname: `/workspaces/${workspaceId}/settings`,
          workspaceId,
          t: mockT,
        }),
      ).toEqual([{ label: 'Cài đặt studio', current: true }]);
    });
  });

  describe('Cấp series', () => {
    it('series overview: › ‹Series› (hiện tại)', () => {
      expect(
        getProducerBreadcrumb({
          pathname: `/workspaces/${workspaceId}/series/${seriesId}/overview`,
          workspaceId,
          seriesId,
          seriesTitle,
          t: mockT,
        }),
      ).toEqual([{ label: seriesTitle, current: true }]);

      expect(
        getProducerBreadcrumb({
          pathname: `/workspaces/${workspaceId}/series/${seriesId}/dashboard`,
          workspaceId,
          seriesId,
          seriesTitle,
          t: mockT,
        }),
      ).toEqual([{ label: seriesTitle, current: true }]);
    });

    it('series bible: › ‹Series› (link) › "Tài nguyên" › "Series Bible"', () => {
      expect(
        getProducerBreadcrumb({
          pathname: `/workspaces/${workspaceId}/series/${seriesId}/bible`,
          workspaceId,
          seriesId,
          seriesTitle,
          t: mockT,
        }),
      ).toEqual([
        { label: seriesTitle, href: `/workspaces/${workspaceId}/series/${seriesId}/overview` },
        { label: 'Tài nguyên' },
        { label: 'Series Bible', current: true },
      ]);
    });

    it('series crew: › ‹Series› (link) › "Tài nguyên" › "Nhân sự"', () => {
      expect(
        getProducerBreadcrumb({
          pathname: `/workspaces/${workspaceId}/series/${seriesId}/crew`,
          workspaceId,
          seriesId,
          seriesTitle,
          t: mockT,
        }),
      ).toEqual([
        { label: seriesTitle, href: `/workspaces/${workspaceId}/series/${seriesId}/overview` },
        { label: 'Tài nguyên' },
        { label: 'Nhân sự', current: true },
      ]);
    });

    it('series revenue: › ‹Series› (link) › "Tài nguyên" › "Doanh thu"', () => {
      expect(
        getProducerBreadcrumb({
          pathname: `/workspaces/${workspaceId}/series/${seriesId}/revenue`,
          workspaceId,
          seriesId,
          seriesTitle,
          t: mockT,
        }),
      ).toEqual([
        { label: seriesTitle, href: `/workspaces/${workspaceId}/series/${seriesId}/overview` },
        { label: 'Tài nguyên' },
        { label: 'Doanh thu', current: true },
      ]);
    });

    it('series settings: › ‹Series› (link) › "Tài nguyên" › "Lưu trữ & AI"', () => {
      expect(
        getProducerBreadcrumb({
          pathname: `/workspaces/${workspaceId}/series/${seriesId}/settings`,
          workspaceId,
          seriesId,
          seriesTitle,
          t: mockT,
        }),
      ).toEqual([
        { label: seriesTitle, href: `/workspaces/${workspaceId}/series/${seriesId}/overview` },
        { label: 'Tài nguyên' },
        { label: 'Lưu trữ & AI', current: true },
      ]);
    });

    it('production / chapters: › ‹Series› (link) › "Sản xuất chương"', () => {
      expect(
        getProducerBreadcrumb({
          pathname: `/workspaces/${workspaceId}/series/${seriesId}/production`,
          workspaceId,
          seriesId,
          seriesTitle,
          t: mockT,
        }),
      ).toEqual([
        { label: seriesTitle, href: `/workspaces/${workspaceId}/series/${seriesId}/overview` },
        { label: 'Sản xuất chương', current: true },
      ]);

      expect(
        getProducerBreadcrumb({
          pathname: `/workspaces/${workspaceId}/series/${seriesId}/chapters`,
          workspaceId,
          seriesId,
          seriesTitle,
          t: mockT,
        }),
      ).toEqual([
        { label: seriesTitle, href: `/workspaces/${workspaceId}/series/${seriesId}/overview` },
        { label: 'Sản xuất chương', current: true },
      ]);
    });

    it('production: hiển thị "Chưa có chương" khi hasChapters = false', () => {
      expect(
        getProducerBreadcrumb({
          pathname: `/workspaces/${workspaceId}/series/${seriesId}/production`,
          workspaceId,
          seriesId,
          seriesTitle,
          t: mockT,
          hasChapters: false,
        }),
      ).toEqual([
        { label: seriesTitle, href: `/workspaces/${workspaceId}/series/${seriesId}/overview` },
        {
          label: 'Sản xuất chương',
          href: `/workspaces/${workspaceId}/series/${seriesId}/production`,
        },
        { label: 'Chưa có chương', current: true },
      ]);
    });

    it('production: hiển thị "Ch.‹n› · ‹Tab›" khi có chapterNumber và tab', () => {
      expect(
        getProducerBreadcrumb({
          pathname: `/workspaces/${workspaceId}/series/${seriesId}/production`,
          workspaceId,
          seriesId,
          seriesTitle,
          t: mockT,
          chapterNumber: 12,
          tab: 'pipeline',
          hasChapters: true,
        }),
      ).toEqual([
        { label: seriesTitle, href: `/workspaces/${workspaceId}/series/${seriesId}/overview` },
        {
          label: 'Sản xuất chương',
          href: `/workspaces/${workspaceId}/series/${seriesId}/production`,
        },
        { label: 'Ch.12 · Pipeline', current: true },
      ]);

      expect(
        getProducerBreadcrumb({
          pathname: `/workspaces/${workspaceId}/series/${seriesId}/production`,
          workspaceId,
          seriesId,
          seriesTitle,
          t: mockT,
          chapterNumber: 12,
          tab: 'pre',
          hasChapters: true,
        }),
      ).toEqual([
        { label: seriesTitle, href: `/workspaces/${workspaceId}/series/${seriesId}/overview` },
        {
          label: 'Sản xuất chương',
          href: `/workspaces/${workspaceId}/series/${seriesId}/production`,
        },
        { label: 'Ch.12 · Tiền sản xuất', current: true },
      ]);
    });
  });
});
