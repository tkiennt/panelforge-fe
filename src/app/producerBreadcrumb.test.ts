import { describe, expect, it } from 'vitest';
import { getProducerBreadcrumb } from './producerBreadcrumb';

const mockT = (key: string, defaultVal?: string) => {
  const dictionary: Record<string, string> = {
    'navigation.producer.schedule': 'Lịch',
    'navigation.producer.people': 'Nhân sự',
    'navigation.producer.revenue': 'Doanh thu',
    'navigation.producer.studioSettings': 'Cài đặt studio',
    'navigation.producer.seriesBible': 'Series Bible',
    'navigation.seriesHeader.tabs.scriptPool': 'Kho kịch bản',
    'navigation.seriesHeader.tabs.story': 'Cốt truyện',
    'navigation.producer.chapterProduction': 'Sản xuất chương',
    'navigation.producer.noChapters': 'Chưa có chương',
    'navigation.breadcrumbs.activeSeries': 'Active Series',
    'navigation.breadcrumbs.scriptReview': 'Duyệt kịch bản',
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

    it('schedule › "Lịch"', () => {
      expect(
        getProducerBreadcrumb({
          pathname: `/workspaces/${workspaceId}/schedule`,
          workspaceId,
          t: mockT,
        }),
      ).toEqual([{ label: 'Lịch', current: true }]);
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

    it('series bible: › ‹Series› (link) › "Series Bible"', () => {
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
        { label: 'Series Bible', current: true },
      ]);
    });

    it('series crew: › ‹Series› (link) › "Nhân sự"', () => {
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
        { label: 'Nhân sự', current: true },
      ]);
    });

    it.each([
      ['script-pool', 'Kho kịch bản'],
      ['story', 'Cốt truyện'],
    ])('series header tab %s: › ‹Series› (link) › tab label (RDS-V01)', (tab, label) => {
      expect(
        getProducerBreadcrumb({
          pathname: `/workspaces/${workspaceId}/series/${seriesId}/${tab}`,
          workspaceId,
          seriesId,
          seriesTitle,
          t: mockT,
        }),
      ).toEqual([
        { label: seriesTitle, href: `/workspaces/${workspaceId}/series/${seriesId}/overview` },
        { label, current: true },
      ]);
    });

    it('series revenue: › ‹Series› (link) › "Doanh thu"', () => {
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
        { label: 'Doanh thu', current: true },
      ]);
    });

    it('production: › ‹Series› (link) › "Sản xuất chương"', () => {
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
    });

    it('script review: production crumb links back to the script tab of the chapter', () => {
      expect(
        getProducerBreadcrumb({
          pathname: `/workspaces/${workspaceId}/series/${seriesId}/chapters/ch-12/script/review`,
          workspaceId,
          seriesId,
          seriesTitle,
          t: mockT,
          chapterId: 'ch-12',
          chapterNumber: 12,
        }),
      ).toEqual([
        { label: seriesTitle, href: `/workspaces/${workspaceId}/series/${seriesId}/overview` },
        {
          label: 'Sản xuất chương',
          href: `/workspaces/${workspaceId}/series/${seriesId}/production?chapter=ch-12&tab=script`,
        },
        { label: 'Ch.12 · Duyệt kịch bản', current: true },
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
          chapterId: 'ch-12',
          chapterNumber: 12,
          tab: 'pipeline',
          hasChapters: true,
        }),
      ).toEqual([
        { label: seriesTitle, href: `/workspaces/${workspaceId}/series/${seriesId}/overview` },
        {
          label: 'Sản xuất chương',
          href: `/workspaces/${workspaceId}/series/${seriesId}/production?chapter=ch-12`,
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
