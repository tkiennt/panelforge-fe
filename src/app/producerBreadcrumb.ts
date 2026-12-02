/**
 * Helper thuần tính breadcrumb cho vai Producer (và Administrator khi xem như Producer) theo §2.3.
 */

export interface BreadcrumbItem {
  label: string;
  href?: string;
  current?: boolean;
}

export interface GetProducerBreadcrumbParams {
  pathname: string;
  workspaceId?: string;
  seriesId?: string;
  seriesTitle?: string;
  t: (key: string, defaultValue?: string) => string;
  chapterNumber?: number | null;
  tab?: string | null;
  hasChapters?: boolean;
}

const TAB_NAME_MAP: Record<string, string> = {
  pre: 'Tiền sản xuất',
  script: 'Kịch bản',
  pipeline: 'Pipeline',
  grid: 'Lưới công đoạn',
  read: 'Đọc chương',
  postproduction: 'Hậu kỳ',
  languages: 'Đa ngôn ngữ',
};

export function getProducerBreadcrumb({
  pathname,
  workspaceId,
  seriesId,
  seriesTitle,
  t,
  chapterNumber,
  tab,
  hasChapters,
}: GetProducerBreadcrumbParams): BreadcrumbItem[] {
  const path = (pathname.split('?')[0] || '').replace(/\/+$/, '');
  const title = seriesTitle?.trim() || t('navigation.breadcrumbs.activeSeries', 'Active Series');

  // Trong series
  if (seriesId && path.includes(`/series/${seriesId}`)) {
    const seriesPrefix = workspaceId
      ? `/workspaces/${encodeURIComponent(workspaceId)}/series/${encodeURIComponent(seriesId)}`
      : undefined;
    const seriesOverviewUrl = seriesPrefix ? `${seriesPrefix}/overview` : undefined;

    // Series overview
    if (
      path.endsWith('/overview') ||
      path.endsWith('/dashboard') ||
      (seriesPrefix && path === seriesPrefix)
    ) {
      return [{ label: title, current: true }];
    }

    // Tài nguyên series: bible, crew, revenue, settings
    if (path.includes('/bible')) {
      return [
        { label: title, href: seriesOverviewUrl },
        { label: t('navigation.producer.resources', 'Tài nguyên') },
        { label: t('navigation.producer.seriesBible', 'Series Bible'), current: true },
      ];
    }

    if (path.includes('/crew')) {
      return [
        { label: title, href: seriesOverviewUrl },
        { label: t('navigation.producer.resources', 'Tài nguyên') },
        { label: t('navigation.producer.people', 'Nhân sự'), current: true },
      ];
    }

    if (path.includes('/revenue')) {
      return [
        { label: title, href: seriesOverviewUrl },
        { label: t('navigation.producer.resources', 'Tài nguyên') },
        { label: t('navigation.producer.revenue', 'Doanh thu'), current: true },
      ];
    }

    if (path.includes('/settings')) {
      return [
        { label: title, href: seriesOverviewUrl },
        { label: t('navigation.producer.resources', 'Tài nguyên') },
        { label: t('navigation.producer.storageAndAi', 'Lưu trữ & AI'), current: true },
      ];
    }

    if (path.endsWith('/work')) {
      return [
        { label: title, href: seriesOverviewUrl },
        { label: t('navigation.producer.taskBoard', 'Bảng việc'), current: true },
      ];
    }

    // Sản xuất: production / chapters
    if (path.includes('/production')) {
      const productionUrl = seriesPrefix ? `${seriesPrefix}/production` : undefined;

      if (hasChapters === false) {
        return [
          { label: title, href: seriesOverviewUrl },
          {
            label: t('navigation.producer.chapterProduction', 'Sản xuất chương'),
            href: productionUrl,
          },
          { label: t('navigation.producer.noChapters', 'Chưa có chương'), current: true },
        ];
      }

      if (chapterNumber !== undefined && chapterNumber !== null) {
        const resolvedTabKey = tab && TAB_NAME_MAP[tab] ? tab : 'pre';
        const tabLabel = t(`production.tabs.${resolvedTabKey}`, TAB_NAME_MAP[resolvedTabKey]);
        return [
          { label: title, href: seriesOverviewUrl },
          {
            label: t('navigation.producer.chapterProduction', 'Sản xuất chương'),
            href: productionUrl,
          },
          { label: `Ch.${chapterNumber} · ${tabLabel}`, current: true },
        ];
      }

      return [
        { label: title, href: seriesOverviewUrl },
        { label: t('navigation.producer.chapterProduction', 'Sản xuất chương'), current: true },
      ];
    }

    if (path.includes('/chapters')) {
      return [
        { label: title, href: seriesOverviewUrl },
        { label: t('navigation.producer.chapterProduction', 'Sản xuất chương'), current: true },
      ];
    }

    // Các đường dẫn khác trong series: giữ ‹Series›
    return [{ label: title, current: true }];
  }

  // Cấp Studio (ngoài series)
  if (path.endsWith('/schedule')) {
    return [{ label: t('navigation.producer.schedule', 'Lịch hạn'), current: true }];
  }

  if (path.endsWith('/board')) {
    return [{ label: t('navigation.producer.taskBoard', 'Bảng việc'), current: true }];
  }

  if (path.endsWith('/members')) {
    return [{ label: t('navigation.producer.people', 'Nhân sự'), current: true }];
  }

  if (path.endsWith('/revenue') || path.endsWith('/reader-stats')) {
    return [{ label: t('navigation.producer.revenue', 'Doanh thu'), current: true }];
  }

  if (path.endsWith('/settings')) {
    return [{ label: t('navigation.producer.studioSettings', 'Cài đặt studio'), current: true }];
  }

  // studio index/overview: chỉ switcher
  return [];
}
