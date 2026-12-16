/**
 * Helper thuần tính breadcrumb cho vai Producer theo ROUTES_V2 §2.4:
 * mọi mắt xích trừ mắt cuối đều là link, tab dùng đúng nhãn của tab.
 */
import {
  buildChapterProductionUrl,
  buildSeriesOverviewUrl,
  buildSeriesPath,
  type ProductionTab,
} from './routePaths';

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
  chapterId?: string | null;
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
  postproduction: 'Bàn giao',
  languages: 'Đa ngôn ngữ',
};

export function getProducerBreadcrumb({
  pathname,
  workspaceId,
  seriesId,
  seriesTitle,
  t,
  chapterId,
  chapterNumber,
  tab,
  hasChapters,
}: GetProducerBreadcrumbParams): BreadcrumbItem[] {
  const path = (pathname.split('?')[0] || '').replace(/\/+$/, '');
  const title = seriesTitle?.trim() || t('navigation.breadcrumbs.activeSeries', 'Active Series');

  if (seriesId && path.includes(`/series/${seriesId}`)) {
    const seriesPrefix = workspaceId ? buildSeriesPath(workspaceId, seriesId) : undefined;
    const seriesCrumb: BreadcrumbItem = {
      label: title,
      href: workspaceId ? buildSeriesOverviewUrl(workspaceId, seriesId) : undefined,
    };
    const productionLabel = t('navigation.producer.chapterProduction', 'Sản xuất chương');
    const productionCrumb = (productionTab?: ProductionTab): BreadcrumbItem => ({
      label: productionLabel,
      href:
        workspaceId && seriesId
          ? buildChapterProductionUrl(workspaceId, seriesId, {
              chapterId: chapterId ?? undefined,
              tab: productionTab,
            })
          : undefined,
    });
    const chapterPrefix =
      chapterNumber !== undefined && chapterNumber !== null ? `Ch.${chapterNumber} · ` : '';
    const leaf = (label: string): BreadcrumbItem => ({ label, current: true });

    if (
      path.endsWith('/overview') ||
      path.endsWith('/dashboard') ||
      (seriesPrefix && path === seriesPrefix)
    ) {
      return [leaf(title)];
    }

    if (path.endsWith('/script-pool')) {
      return [seriesCrumb, leaf(t('navigation.seriesHeader.tabs.scriptPool'))];
    }
    if (path.endsWith('/story')) {
      return [seriesCrumb, leaf(t('navigation.seriesHeader.tabs.story'))];
    }
    if (path.includes('/bible')) {
      return [seriesCrumb, leaf(t('navigation.producer.seriesBible', 'Series Bible'))];
    }
    if (path.endsWith('/crew')) {
      return [seriesCrumb, leaf(t('navigation.producer.people', 'Nhân sự'))];
    }
    if (path.endsWith('/revenue')) {
      return [seriesCrumb, leaf(t('navigation.producer.revenue', 'Doanh thu'))];
    }
    if (path.endsWith('/work')) {
      return [seriesCrumb, leaf(t('navigation.producer.taskBoard', 'Bảng việc'))];
    }

    if (path.endsWith('/script/review')) {
      return [
        seriesCrumb,
        productionCrumb('script'),
        leaf(`${chapterPrefix}${t('navigation.breadcrumbs.scriptReview', 'Duyệt kịch bản')}`),
      ];
    }
    if (/\/review\/[^/]+$/.test(path)) {
      return [
        seriesCrumb,
        productionCrumb('read'),
        leaf(`${chapterPrefix}${t('navigation.breadcrumbs.taskReview', 'Duyệt bài nộp')}`),
      ];
    }

    if (path.endsWith('/production')) {
      if (hasChapters === false) {
        return [
          seriesCrumb,
          productionCrumb(),
          leaf(t('navigation.producer.noChapters', 'Chưa có chương')),
        ];
      }
      if (chapterPrefix) {
        const resolvedTabKey = tab && TAB_NAME_MAP[tab] ? tab : 'pre';
        const tabLabel = t(
          `production.productionTabs.${resolvedTabKey}`,
          TAB_NAME_MAP[resolvedTabKey],
        );
        return [seriesCrumb, productionCrumb(), leaf(`${chapterPrefix}${tabLabel}`)];
      }
      return [seriesCrumb, leaf(productionLabel)];
    }

    return [leaf(title)];
  }

  if (path.endsWith('/schedule')) {
    return [{ label: t('navigation.producer.schedule', 'Lịch'), current: true }];
  }
  if (path.endsWith('/board')) {
    return [{ label: t('navigation.producer.taskBoard', 'Bảng việc'), current: true }];
  }
  if (path.endsWith('/members')) {
    return [{ label: t('navigation.producer.people', 'Nhân sự'), current: true }];
  }
  if (path.endsWith('/revenue')) {
    return [{ label: t('navigation.producer.revenue', 'Doanh thu'), current: true }];
  }
  if (path.endsWith('/settings')) {
    return [{ label: t('navigation.producer.studioSettings', 'Cài đặt studio'), current: true }];
  }

  return [];
}
